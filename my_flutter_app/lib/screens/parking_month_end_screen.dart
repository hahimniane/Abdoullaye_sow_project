import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuth;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../l10n/app_localizations.dart';
import '../models/parked_car.dart';
import '../providers/auth_provider.dart';
import '../services/business_activity_queries.dart';
import '../services/business_parking_entry.dart'
    show businessParkingReceivedViaValues;
import '../services/firestore_query_spec.dart';
import '../services/lot_ledger.dart' show lotDollarsToCents;
import '../services/parking_bill_payment.dart';
import '../services/parking_bill_payment_service.dart';
import '../services/parking_month_statement.dart';
import '../services/parking_lots.dart';
import '../services/parking_month_table.dart';
import '../services/parking_whatsapp.dart';
import '../services/staff_balances.dart';
import '../services/staff_expense_repayments.dart';
import '../services/staff_statement.dart';
import '../services/team_settle.dart';
import '../services/team_settle_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/business_permissions.dart';
import '../utils/date_display.dart';
import '../utils/parking_month_pdf.dart';
import '../widgets/app_back_button.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/parking_bill_payment_widgets.dart';
import '../widgets/parking_invoices_card.dart';
import '../widgets/parking_month_filter_bar.dart';
import '../widgets/team_settle_panel.dart';
import '../widgets/parking_whose_car.dart';
import '../widgets/parking_messages_section.dart'
    show parkingMessageIsProblem, parkingMessageStatusText;
import '../widgets/received_by_options.dart';
import 'parked_car_details_screen.dart';
import 'pdf_preview_screen.dart';

/// Settling the books for a month: every car that was on the lot that month,
/// what it ran up, what came in, and who still owes - each with its own bill
/// to send. Worked out live from the cars by
/// `services/parking_month_statement.dart`, which mirrors the server and the
/// console; payments are recorded on the car as always, oldest month first,
/// so a bill turns to paid by itself.
class ParkingMonthEndScreen extends StatefulWidget {
  const ParkingMonthEndScreen({
    super.key,
    required this.businessId,
    this.monthKey,
    this.balancesService = const StaffBalancesService(),
    this.billPaymentService = const ParkingBillPaymentService(),
    this.teamSettleService = const TeamSettleService(),
    this.parkingLots,
  });

  final String businessId;

  /// Overrides the live read of the business's parking lots (a widget test).
  final Stream<List<ParkingLot>>? parkingLots;

  /// Files, confirms, declines and undoes a team member's month settlement
  /// (docs/TEAM_SETTLE.md).
  final TeamSettleService teamSettleService;

  /// Records and undoes a payment on a customer's bill.
  final ParkingBillPaymentService billPaymentService;

  /// Staff balances, for the cash staff hold in "Business owes".
  final StaffBalancesService balancesService;

  /// "YYYY-MM"; the month just ended when absent.
  final String? monthKey;

  @override
  State<ParkingMonthEndScreen> createState() => _ParkingMonthEndScreenState();
}

class _ParkingMonthEndScreenState extends State<ParkingMonthEndScreen> {
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final List<StreamSubscription<Object?>> _subs = [];
  late String _monthKey = widget.monthKey ?? previousParkingMonthKey();
  /// The month's cars: [_stayDocs] (stays ending on or after the month
  /// starts) merged with [_unpaidDocs] (cars not paid up, which carries a
  /// car that left before the month still owing, docs/PARKING_CARRYOVER.md).
  List<DocumentSnapshot<Map<String, dynamic>>> _docs = const [];
  List<DocumentSnapshot<Map<String, dynamic>>> _stayDocs = const [];
  List<DocumentSnapshot<Map<String, dynamic>>> _unpaidDocs = const [];
  bool _staysAnswered = false;
  bool _unpaidAnswered = false;

  /// Ledger activities: those dated in the month, and older ones still
  /// unpaid, go on the same bills as the cars.
  List<Map<String, dynamic>> _activities = const [];

  /// The month's reads, replaced when the month changes. Exactly what the
  /// server's month-end job reads (`notifyParkingMonthEndFor`): the stays
  /// that end on or after the month starts, the activities dated in it, the
  /// older unsettled ones, and the rare undated ones. This screen used to
  /// listen to every parked car and every activity the lot ever had to bill
  /// one month.
  final List<StreamSubscription<Object?>> _monthSubs = [];
  String _subscribedMonth = '';

  /// This month's invoice WhatsApp rows by customer
  /// (docs/PARKING_INVOICES.md §3). A refused read just means no status on
  /// the cards.
  StreamSubscription<List<ParkingMessage>>? _invoiceSub;
  Map<String, ParkingMessage> _invoices = const {};

  /// This month's payments on customers' bills, by customer key, newest
  /// first (docs/PARKING_BILL_PAYMENTS.md). Grouped once per snapshot, not
  /// per build. A refused read just means no payments listed on the cards.
  Map<String, List<ParkingBillPayment>> _billPayments = const {};

  /// The month's team settlements ("I paid everything"), oldest first.
  List<SettlementRecord> _settlements = const [];

  /// Each team member's `users` document, for who may receive a settlement.
  Map<String, Map<String, dynamic>> _staffProfiles = const {};

  /// The search, the chips and the sort on the customer list.
  MonthTableFilter _filter = MonthTableFilter.empty;
  final _search = TextEditingController();
  List<Map<String, dynamic>> _inMonth = const [];
  List<Map<String, dynamic>> _unsettled = const [];
  List<Map<String, dynamic>> _undated = const [];
  Timer? _loadingSafety;

  /// The statement, worked out once per change of the rows or the month -
  /// not on every rebuild (a busy flag flipping used to re-run it).
  Object? _summaryKey;
  ParkingMonthSummary? _summaryCache;

  /// The business's parking lots, live (docs/PARKING_LOTS.md): with two or
  /// more, the list can be narrowed to one. Each customer's lots are worked
  /// out once per change of the bills or the lots, never per row.
  List<ParkingLot> _lots = const [];
  Object? _lotIdsKey;
  Map<String, Set<String>> _lotIdsByCustomer = const {};

  /// The team, for "Received by" when a whole bill is marked paid.
  List<({String id, String name})> _staff = const [];
  Map<String, dynamic> _business = const {};
  bool _loading = true;
  ParkingMonthView _view = ParkingMonthView.owing;
  String _busy = '';

  /// "Whole month (estimate)": the month still running, counted as of its
  /// last day. A read-only preview; back to "So far" whenever the month
  /// changes.
  bool _wholeMonth = false;

  /// Showing the estimate right now (only the unfinished current month has
  /// one).
  bool get _estimating => _wholeMonth && parkingMonthCanEstimate(_monthKey);

  /// Staff expenses that come off their parking bill
  /// (docs/STAFF_EXPENSE_CREDIT.md): every expense entry and every "Paid
  /// back" of the business - both sides are cumulative, so not per month.
  /// The links live on the business doc read below.
  List<Map<String, dynamic>> _expenseRows = const [];
  List<Map<String, dynamic>> _repaymentRows = const [];

  /// `lotExpenseLines`: only names each expense on the bill; a refused read
  /// leaves the expenses reading as their notes, never blocks the netting.
  List<Map<String, dynamic>> _expenseLineRows = const [];
  bool _expensesLoaded = false;
  bool _repaymentsLoaded = false;

  /// A read was refused (no ledger access, or rules not there yet): the
  /// bills show without expenses and a note says so - never a crash.
  bool _creditError = false;
  bool _creditTimedOut = false;
  Timer? _creditSafety;

  /// The cash each person holds today (Staff balances), for "Business owes"
  /// (owner, 2026-10-30). Fetched once per set of owed lines; loading always
  /// resolves (the service's timeout), and a failure shows expenses only.
  List<StaffBalanceRow>? _cashBalances;
  OwesCashState _cashState = OwesCashState.loading;
  int _cashKey = -1;
  int _cashGeneration = 0;

  void _askCash(int owesCents) {
    if (owesCents == _cashKey) return;
    _cashKey = owesCents;
    final generation = ++_cashGeneration;
    // Never setState during build.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || generation != _cashGeneration) return;
      setState(() => _cashState = OwesCashState.loading);
      List<StaffBalanceRow>? balances;
      try {
        balances = (await widget.balancesService.load(widget.businessId)).staff;
      } catch (_) {
        balances = null;
      }
      if (!mounted || generation != _cashGeneration) return;
      setState(() {
        _cashBalances = balances;
        _cashState =
            balances == null ? OwesCashState.failed : OwesCashState.ready;
      });
    });
  }

  /// The cash each team member held for the business at the END of the month
  /// (`staff_statement_cash`), for their statement (docs/PARKING_INVOICES.md
  /// §6). Asked only when some bill belongs to a team member; loading always
  /// resolves (the service's timeout) and a failure shows their bills as
  /// before, with a note - never half a statement.
  Map<String, int> _statementCash = const {};
  OwesCashState _statementCashState = OwesCashState.none;
  String _statementCashKey = '';
  int _statementCashGeneration = 0;

  void _askStatementCash(bool needed) {
    final paid = _billPayments.values.fold<int>(0, (s, l) => s + l.length);
    final key = needed ? '${widget.businessId}|$_monthKey|$paid' : '';
    if (key == _statementCashKey) return;
    _statementCashKey = key;
    final generation = ++_statementCashGeneration;
    // Never setState during build.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || generation != _statementCashGeneration) return;
      if (!needed) {
        setState(() {
          _statementCash = const {};
          _statementCashState = OwesCashState.none;
        });
        return;
      }
      setState(() => _statementCashState = OwesCashState.loading);
      Map<String, int>? held;
      try {
        held = await widget.balancesService.loadStatementCash(
          widget.businessId,
          _monthKey,
        );
      } catch (_) {
        held = null;
      }
      if (!mounted || generation != _statementCashGeneration) return;
      setState(() {
        _statementCash = held ?? const {};
        _statementCashState = held == null
            ? OwesCashState.failed
            : OwesCashState.ready;
      });
    });
  }

  /// The month with team members' statements in: their first bill is their
  /// statement (all their bills as one, the cash line, "owes the business"),
  /// their other bills are marked as included, and the lists, tabs and totals
  /// follow. Worked out once per change, not per build.
  Object? _statementKey;
  ParkingMonthSummary? _statementCache;

  ParkingMonthSummary _statementSummary(ParkingMonthSummary base) {
    if (_statementCashState != OwesCashState.ready || !_creditReady) {
      return base;
    }
    final key = (base, _statementCash, _expenseRows, _repaymentRows, _staff);
    if (_statementCache != null && key == _statementKey) {
      return _statementCache!;
    }
    _statementKey = key;
    final links = _business['staffParkingLinks'];
    final input = ParkingMonthStaffExpenses(
      entries: _expenseRows,
      repayments: _repaymentRows,
      lines: _expenseLineRows,
      links: links is Map ? links.cast<String, dynamic>() : const {},
      staffNames: {for (final s in _staff) s.id: s.name},
    );
    final result = staffStatements(
      base.customers,
      monthKey: _monthKey,
      entries: parkingMonthCreditEntries(input, _monthKey),
      repayments: _repaymentRows,
      lines: _expenseLineRows,
      staffNames: input.staffNames,
      held: _statementCash,
    );
    return _statementCache = summaryWithStatements(base, result);
  }

  bool get _creditReady =>
      _expensesLoaded && _repaymentsLoaded && !_creditError;
  bool get _creditPending =>
      !_creditError && !_creditTimedOut && !_creditReady;

  @override
  void initState() {
    super.initState();
    _subscribeMonth();
    _subscribeStaffExpenses();
    _subs.add(
      _db
          .collection('users')
          .where('businessId', isEqualTo: widget.businessId)
          .snapshots()
          .listen((snap) {
            if (!mounted) return;
            setState(() {
              _staffProfiles = {for (final d in snap.docs) d.id: d.data()};
              _staff = [
                for (final d in snap.docs)
                  (
                    id: d.id,
                    name:
                        (d.data()['fullName'] ??
                                d.data()['name'] ??
                                d.data()['email'] ??
                                '')
                            .toString(),
                  ),
              ].where((s) => s.name.isNotEmpty).toList();
            });
          }, onError: (_) {}),
    );
    _subs.add(
      _db.collection('businesses').doc(widget.businessId).snapshots().listen((
        doc,
      ) {
        if (mounted) setState(() => _business = doc.data() ?? const {});
      }, onError: (_) {}),
    );
    // A refused or failed read leaves no lots: the screen is then a one-lot
    // business's, with nothing to pick.
    try {
      _subs.add(
        (widget.parkingLots ?? ParkingLotsService().watchLots(widget.businessId))
            .listen((lots) {
              if (mounted) setState(() => _lots = lots);
            }, onError: (_) {}),
      );
    } catch (_) {}
  }

  /// The lots each customer's cars stand in, by customer key.
  Map<String, Set<String>> _customerLots(ParkingMonthSummary summary) {
    final key = (summary, _lots, _docs);
    if (key == _lotIdsKey) return _lotIdsByCustomer;
    _lotIdsKey = key;
    if (_lots.length < 2) return _lotIdsByCustomer = const {};
    final carById = {for (final d in _docs) d.id: d.data()};
    return _lotIdsByCustomer = {
      for (final customer in summary.customers)
        customer.key: {
          for (final car in customer.cars)
            parkingLotIdOf(carById[car.id], widget.businessId),
          for (final car in customer.olderCars)
            parkingLotIdOf(carById[car.id], widget.businessId),
        },
    };
  }

  /// One query each, equality only. The spinner waits for them so a bill
  /// never shows its pre-expense total first - but never longer than the
  /// safety timer; a refused read means no netting and a note.
  void _subscribeStaffExpenses() {
    _creditSafety = Timer(const Duration(seconds: 20), () {
      if (mounted && _creditPending) setState(() => _creditTimedOut = true);
    });
    List<Map<String, dynamic>> rows(QuerySnapshot<Map<String, dynamic>> snap) =>
        [for (final d in snap.docs) {...d.data(), 'id': d.id}];
    void refused(Object _) {
      if (mounted) setState(() => _creditError = true);
    }

    _subs.add(
      lotExpenseEntriesAllSpec(widget.businessId)
          .build(_db)
          .snapshots()
          .listen((snap) {
            if (!mounted) return;
            setState(() {
              _expenseRows = rows(snap);
              _expensesLoaded = true;
            });
          }, onError: refused),
    );
    _subs.add(
      staffExpenseRepaymentsSpec(widget.businessId)
          .build(_db)
          .snapshots()
          .listen((snap) {
            if (!mounted) return;
            setState(() {
              _repaymentRows = rows(snap);
              _repaymentsLoaded = true;
            });
          }, onError: refused),
    );
    _subs.add(
      lotExpenseLinesSpec(widget.businessId)
          .build(_db)
          .snapshots()
          .listen((snap) {
            if (!mounted) return;
            setState(() => _expenseLineRows = rows(snap));
          }, onError: (_) {}),
    );
  }

  /// (Re)reads the month on screen. A no-op when it is already the one read.
  void _subscribeMonth() {
    final monthKey = _monthKey;
    if (monthKey == _subscribedMonth) return;
    _subscribedMonth = monthKey;
    for (final s in _monthSubs) {
      s.cancel();
    }
    _monthSubs.clear();
    _subscribeInvoices(monthKey);
    _billPayments = const {};
    _settlements = const [];
    final days = parkingMonthDays(monthKey);
    if (days == null) {
      _docs = _stayDocs = _unpaidDocs = const [];
      _inMonth = _unsettled = _undated = const [];
      _activities = const [];
      _loading = false;
      return;
    }
    const dayMs = 24 * 60 * 60 * 1000;
    final startMs = days.first * dayMs;
    final endMs = (days.last + 1) * dayMs;
    final id = widget.businessId;
    _loading = true;
    _staysAnswered = _unpaidAnswered = false;
    _stayDocs = _unpaidDocs = _docs = const [];
    _loadingSafety?.cancel();
    // The spinner always resolves, even if a read never answers.
    _loadingSafety = Timer(const Duration(seconds: 20), () {
      if (mounted && _loading) setState(() => _loading = false);
    });
    List<Map<String, dynamic>> rows(QuerySnapshot<Map<String, dynamic>> snap) =>
        [for (final d in snap.docs) {...d.data(), 'id': d.id}];
    // The summary waits for both car reads (an error counts as an answer, the
    // safety timer covers a read that never comes) so the bill never shows
    // without the cars carried in from before.
    void mergeCars() {
      _docs = mergeById<DocumentSnapshot<Map<String, dynamic>>>(
        [_stayDocs, _unpaidDocs],
        (doc) => doc.id,
      );
      _loading = !(_staysAnswered && _unpaidAnswered);
    }

    void mergeActivities() {
      _activities = mergeById<Map<String, dynamic>>(
        [_inMonth, _unsettled, _undated],
        (row) => '${row['id'] ?? ''}',
      );
    }

    _monthSubs.add(
      parkedCarsEndingFromSpec(id, startMs).build(_db).snapshots().listen(
        (snap) {
          if (!mounted) return;
          setState(() {
            _stayDocs = snap.docs;
            _staysAnswered = true;
            mergeCars();
          });
        },
        onError: (_) {
          if (!mounted) return;
          setState(() {
            _staysAnswered = true;
            mergeCars();
          });
        },
      ),
    );
    _monthSubs.add(
      parkedCarsUnpaidCarriedSpec(id).build(_db).snapshots().listen(
        (snap) {
          if (!mounted) return;
          setState(() {
            _unpaidDocs = snap.docs;
            _unpaidAnswered = true;
            mergeCars();
          });
        },
        onError: (_) {
          if (!mounted) return;
          setState(() {
            _unpaidAnswered = true;
            mergeCars();
          });
        },
      ),
    );
    _monthSubs.add(
      lotActivitiesBetweenSpec(
        id,
        Timestamp.fromMillisecondsSinceEpoch(startMs),
        Timestamp.fromMillisecondsSinceEpoch(endMs),
      ).build(_db).snapshots().listen((snap) {
        if (!mounted) return;
        setState(() {
          _inMonth = rows(snap);
          mergeActivities();
        });
      }, onError: (_) {}),
    );
    _monthSubs.add(
      lotActivitiesUnsettledSpec(id).build(_db).snapshots().listen((snap) {
        if (!mounted) return;
        setState(() {
          _unsettled = rows(snap);
          mergeActivities();
        });
      }, onError: (_) {}),
    );
    _monthSubs.add(
      lotActivitiesUndatedSpec(id).build(_db).snapshots().listen((snap) {
        if (!mounted) return;
        setState(() {
          _undated = rows(snap);
          mergeActivities();
        });
      }, onError: (_) {}),
    );
    _monthSubs.add(
      parkingBillPaymentsSpec(id, monthKey).build(_db).snapshots().listen(
        (snap) {
          if (!mounted) return;
          setState(
            () => _billPayments = billPaymentsByCustomer([
              for (final d in snap.docs)
                ParkingBillPayment.fromMap(d.id, d.data()),
            ]),
          );
        },
        // A refused read must not break the screen: no payments listed.
        onError: (_) {
          if (mounted && _billPayments.isNotEmpty) {
            setState(() => _billPayments = const {});
          }
        },
      ),
    );
    // "I paid everything" (docs/TEAM_SETTLE.md): a refused read just means no
    // settlements are listed.
    _monthSubs.add(
      staffMonthSettlementsSpec(id, monthKey).build(_db).snapshots().listen(
        (snap) {
          if (!mounted) return;
          setState(
            () => _settlements = settlementRecords([
              for (final d in snap.docs) {...d.data(), 'id': d.id},
            ]),
          );
        },
        onError: (_) {
          if (mounted && _settlements.isNotEmpty) {
            setState(() => _settlements = const []);
          }
        },
      ),
    );
  }

  void _subscribeInvoices(String monthKey) {
    _invoiceSub?.cancel();
    _invoiceSub = null;
    _invoices = const {};
    if (parkingMonthDays(monthKey) == null) return;
    try {
      _invoiceSub =
          parkingInvoiceMessagesStream(
            businessId: widget.businessId,
            monthKey: monthKey,
          ).listen(
            (rows) {
              if (!mounted) return;
              setState(() => _invoices = parkingInvoiceStatusByCustomer(rows));
            },
            onError: (Object error) {
              debugPrint('Parking invoice rows read failed: $error');
              if (mounted && _invoices.isNotEmpty) {
                setState(() => _invoices = const {});
              }
            },
          );
    } catch (error) {
      debugPrint('Parking invoice rows read failed: $error');
    }
  }

  void _showMonth(String monthKey) {
    setState(() {
      _monthKey = monthKey;
      _wholeMonth = false;
    });
    _subscribeMonth();
    // The reads above reset the month's rows; show that now.
    if (mounted) setState(() {});
  }

  ParkingMonthSummary _summary() {
    final estimating = _estimating;
    final ready = _creditReady;
    final links = _business['staffParkingLinks'];
    final key = (
      _docs,
      _activities,
      _monthKey,
      estimating,
      ready,
      _expenseRows,
      _repaymentRows,
      _expenseLineRows,
      links,
      _staff,
    );
    final cached = _summaryCache;
    if (cached != null && key == _summaryKey) return cached;
    _summaryKey = key;
    return _summaryCache = parkingMonthSummary(
      [
        for (final d in _docs) {...?d.data(), 'id': d.id},
      ],
      _monthKey,
      parkingMonthAsOf(_monthKey, estimating),
      _activities,
      ready
          ? ParkingMonthStaffExpenses(
              entries: _expenseRows,
              repayments: _repaymentRows,
              lines: _expenseLineRows,
              links: links is Map ? links.cast<String, dynamic>() : const {},
              staffNames: {for (final s in _staff) s.id: s.name},
            )
          : null,
    );
  }

  /// This month's "Paid back" rows still standing, newest first.
  List<StaffExpenseRepayment> _monthRepayments() {
    final list = [
      for (final row in _repaymentRows)
        StaffExpenseRepayment.fromMap('${row['id'] ?? ''}', row),
    ].where((r) => !r.voided && r.month == _monthKey).toList()
      ..sort((a, b) {
        final at = a.paidAt?.millisecondsSinceEpoch ?? 0;
        final bt = b.paidAt?.millisecondsSinceEpoch ?? 0;
        return bt.compareTo(at);
      });
    return list;
  }

  Future<void> _paidBack(ParkingMonthStaffOwed row) async {
    // Prefilled with what the business really owes now (the expenses, less
    // the cash they hold); the cap stays the expenses owed.
    final owedNow = _cashState == OwesCashState.ready
        ? businessOwesWithCash([row], _cashBalances).lines.first.owedNowCents
        : row.owedCents;
    await showLotSheet<bool>(
      context,
      StaffRepaymentSheet(
        businessId: widget.businessId,
        owed: row,
        prefillCents: owedNow < row.owedCents ? owedNow : row.owedCents,
        staff: _staff,
        currentUid: FirebaseAuth.instance.currentUser?.uid ?? '',
      ),
    );
  }

  Future<void> _voidRepayment(StaffExpenseRepayment repayment) async {
    final l10n = AppLocalizations.of(context)!;
    final name = _staff.where((s) => s.id == repayment.staffId).firstOrNull?.name;
    final confirmed = await confirmVoidStaffRepayment(
      context,
      amount: parkingMoney(repayment.amountCents),
      name: name == null || name.isEmpty ? '—' : name,
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = 'void:${repayment.id}');
    try {
      await const StaffExpenseRepaymentService().voidRepayment(
        businessId: widget.businessId,
        repaymentId: repayment.id,
      );
      if (mounted) showSuccessSnackBar(context, l10n.pmeRepaymentVoided);
    } on StaffRepaymentFailure catch (failure) {
      if (mounted) {
        showErrorSnackBar(context, staffRepaymentRefusalText(l10n, failure));
      }
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// Undoes a whole payment on a customer's bill after asking: it comes off
  /// every car and job it paid and stays on file as "Undone".
  Future<void> _undoBillPayment(ParkingBillPayment payment) async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmUndoBillPayment(
      context,
      amount: parkingMoney(payment.amountCents),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = 'undo:${payment.id}');
    try {
      await widget.billPaymentService.undo(
        businessId: widget.businessId,
        billPaymentId: payment.id,
      );
      if (mounted) showSuccessSnackBar(context, l10n.pmeBillPaymentUndoDone);
    } on ParkingBillPaymentFailure catch (failure) {
      if (mounted) {
        showErrorSnackBar(
          context,
          parkingBillPaymentFailureText(l10n, failure),
        );
      }
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// The month's last day as the reader reads a date ("Oct 31, 2026").
  String _lastDayLabel() =>
      displayDay(parkingMonthLastDayKey(_monthKey), dateLocaleOf(context));

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    for (final s in _monthSubs) {
      s.cancel();
    }
    _invoiceSub?.cancel();
    _loadingSafety?.cancel();
    _creditSafety?.cancel();
    _search.dispose();
    super.dispose();
  }

  String get _businessName =>
      (_business['name'] ?? _business['businessName'] ?? '').toString();

  ParkingMonthPdfCopy _copy(AppLocalizations l10n, String locale) =>
      ParkingMonthPdfCopy(
        bill: l10n.pmePdfBill,
        summary: l10n.pmePdfSummary,
        monthLabel: parkingMonthLabel(_monthKey, locale),
        billedTo: l10n.invPdfBilledTo,
        vehicle: l10n.pmePdfVehicle,
        period: l10n.pmePdfPeriod,
        parkingLine: (days, rate) => l10n.pmeParkingLine(days, rate),
        priorUnpaid: l10n.pmeFromBefore,
        discount: l10n.rcrDiscountWord,
        paid: l10n.invPdfPaid,
        balanceDue: l10n.invPdfBalanceDue,
        paidInFull: l10n.invPdfPaidInFull,
        stillParked: l10n.pmeStillParked,
        left: l10n.pmeLeft,
        soFar: l10n.pmeSoFar,
        carsOnLot: l10n.pmeCarsOnLot,
        billed: l10n.pmeBilled,
        collected: l10n.pmeCollected,
        owed: l10n.pmeStillOwed,
        whoOwes: l10n.pmeWhoOwes,
        nobodyOwes: l10n.pmeNobodyOwes,
        daysLabel: (d) => l10n.pmeDays(d),
        footer: l10n.invPdfFooter,
        car: l10n.pmeCar,
        amount: l10n.pmeAmount,
        to: l10n.pmeTo,
        registeredTo: l10n.pmeRegisteredTo,
        monthTotal: l10n.pmeMonthTotal,
        carsLabel: (n) => l10n.pmeCars(n),
        itemsLabel: (n) => l10n.pmeItems(n),
        activitiesTitle: l10n.pmeActivities,
        activity: l10n.pmeActivity,
        date: l10n.pmeDate,
        parkingTitle: l10n.pmeParking,
        paidToward: l10n.pmePaidToward,
        paidWord: l10n.pmePaidWord,
        dueWord: l10n.pmeDueWord,
        locale: locale,
        estimate: _estimating ? l10n.pmeEstimateHeader(_lastDayLabel()) : '',
        expensesTitle: l10n.pmeExpensesTitle,
        lessExpenses: l10n.pmeLessExpenses,
        lessStaffExpenses: l10n.pmeLessStaffExpenses,
        businessOwes: l10n.pmeBusinessOwes,
        noParkingBill: l10n.pmeNoParkingBill,
        lotExpense: l10n.pmeLotExpense,
        earlierExpenses: l10n.pmeEarlierExpenses,
        statement: l10n.pmePdfStatementTitle,
        teamMember: l10n.pmePdfTeamMember,
        cashHeld: l10n.pmePdfCashHeld,
        youOwe: l10n.pmePdfYouOwe,
        businessOwesYou: l10n.pmePdfBusinessOwesYou,
        settled: l10n.pmeSettled,
      );

  Future<void> _run(String key, Future<void> Function() work) async {
    if (_busy.isNotEmpty) return;
    final l10n = AppLocalizations.of(context)!;
    setState(() => _busy = key);
    try {
      await work();
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.pmePdfFailed);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _shareSummary(ParkingMonthSummary summary) async {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toLanguageTag();
    await _run('summary', () async {
      final bytes = await buildParkingMonthSummaryPdf(
        business: {..._business, 'name': _businessName},
        summary: parkingMonthSummaryForPdf(summary),
        copy: _copy(l10n, locale),
      );
      if (!mounted) return;
      await openPdfPreview(
        context,
        bytes: bytes,
        fileName: parkingMonthFileName(
          'parking-month-end',
          _monthKey,
          '',
          _businessName,
        ),
        title: '${l10n.pmeTitle} — ${parkingMonthLabel(_monthKey, locale)}',
      );
    });
  }

  Future<void> _customerActions(ParkingMonthCustomer customer) async {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toLanguageTag();
    final estimating = _estimating;
    // A team member's card merges their bills into one statement; a payment
    // is always recorded on the customer's own bill.
    final own =
        _summary().customers.where((c) => c.key == customer.key).firstOrNull ??
        customer;
    final action = await pickLotOption<String>(
      context,
      title: customer.customerName.isEmpty
          ? l10n.pmePdfBill
          : customer.customerName,
      options: parkingMonthCustomerOptions(
        l10n,
        customer,
        estimate: estimating,
        payable: own,
      ),
    );
    if (action == null || !mounted) return;
    switch (action) {
      // Never collect for days that have not happened yet.
      case 'settle' || 'record' || 'open' when estimating:
        return;
      case 'settle':
        await showLotSheet<bool>(
          context,
          _SettleSheet(
            customer: own,
            monthLabel: parkingMonthLabel(_monthKey, locale),
            staff: _staff,
          ),
        );
      case 'record':
        await showLotSheet<bool>(
          context,
          BillPaymentSheet(
            businessId: widget.businessId,
            monthKey: _monthKey,
            monthLabel: parkingMonthLabel(_monthKey, locale),
            customer: own,
            staff: _staff,
            service: widget.billPaymentService,
          ),
        );
      case 'pdf':
        await _run(customer.key, () async {
          final bytes = await buildParkingMonthBillPdf(
            business: {..._business, 'name': _businessName},
            customer: customer,
            copy: _copy(l10n, locale),
          );
          if (!mounted) return;
          await openPdfPreview(
            context,
            bytes: bytes,
            fileName: parkingMonthFileName(
              'parking-bill',
              _monthKey,
              customer.customerName,
              _businessName,
            ),
            title: customer.customerName.isEmpty
                ? l10n.pmePdfBill
                : customer.customerName,
          );
        });
      case 'text':
        // The bill text mirrors the server byte for byte; an estimate only
        // gets its one-line marker on top, and a linked staff member's bill
        // its expenses (added here, never in the shared builder).
        var text = parkingMonthTextWithExpenses(
          parkingMonthCustomerText(customer, _businessName),
          customer,
          title: l10n.pmeExpensesTitle,
          less: l10n.pmeLessExpenses,
          lotExpense: l10n.pmeLotExpense,
          earlier: l10n.pmeEarlierExpenses,
        );
        // A team member's statement: the cash they hold, then what they owe
        // the business (or what it owes them) instead of "Balance due".
        if (customer.statementOwesCents != null) {
          text = parkingMonthStatementText(
            text,
            customer,
            statement: l10n.pmeStatement,
            cashHeld: l10n.pmePdfCashHeld,
            youOwe: l10n.pmePdfYouOwe,
            businessOwesYou: l10n.pmePdfBusinessOwesYou,
            settled: l10n.pmeSettled,
          );
        }
        await SharePlus.instance.share(
          ShareParams(
            text: estimating
                ? parkingMonthEstimateText(
                    l10n.pmeEstimateHeader(_lastDayLabel()),
                    text,
                  )
                : text,
          ),
        );
      case 'open':
        // A customer with several cars: say which one the payment is for.
        // Cars carried in from before the month are openable too.
        final openable = [
          for (final b in customer.olderCars)
            (id: b.id, vehicle: b.vehicle, vin: b.vinNumber, due: b.dueCents),
          for (final b in customer.cars)
            (id: b.id, vehicle: b.vehicle, vin: b.vinNumber, due: b.dueCents),
        ];
        if (openable.isEmpty) return;
        var carId = openable.first.id;
        if (openable.length > 1) {
          final picked = await pickLotOption<String>(
            context,
            title: l10n.pmePickCar,
            options: [
              for (final b in openable)
                LotOption(
                  b.id,
                  b.vehicle.isEmpty ? b.vin : b.vehicle,
                  detail: parkingMoney(b.due),
                ),
            ],
          );
          if (picked == null || !mounted) return;
          carId = picked;
        }
        final doc = _docs.where((d) => d.id == carId).firstOrNull;
        if (doc == null || !mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) =>
                ParkedCarDetailsScreen(parkedCar: ParkedCar.fromFirestore(doc)),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toLanguageTag();
    final base = _summary();
    // Team members' statements need the cash they hold at the month's end.
    final teamBills =
        _creditReady &&
        !_loading &&
        base.customers.any((c) => statementMemberOf(c).isNotEmpty);
    _askStatementCash(teamBills);
    final summary = _statementSummary(base);
    final thisMonth = shiftParkingMonthKey(previousParkingMonthKey(), 1);
    // "Business owes" and Paid back: the owner, or staff with the ledger.
    final canSettleStaff = Provider.of<AuthProvider>(context)
        .hasBusinessPermission(BusinessPermission.ledger);
    final monthRepayments =
        canSettleStaff ? _monthRepayments() : const <StaffExpenseRepayment>[];
    final showOwes = canSettleStaff &&
        _creditReady &&
        (summary.businessOwes.isNotEmpty || monthRepayments.isNotEmpty);
    final creditUnavailable =
        _creditError || (_creditTimedOut && !_creditReady);
    // "Send invoices": the owner (or a platform admin) only, with the switch
    // on, for the month just ended (the card hides itself otherwise).
    final auth = Provider.of<AuthProvider>(context);
    final parkingWhatsApp = _business['parkingWhatsApp'];
    final invoicesCard = ParkingInvoicesCard(
      businessId: widget.businessId,
      monthKey: _monthKey,
      switchOn: parkingWhatsApp is Map && parkingWhatsApp['enabled'] == true,
      canSend: auth.isBusinessOwner || auth.isAdmin,
      staffNames: {for (final s in _staff) s.id: s.name},
    );
    if (showOwes && summary.businessOwes.isNotEmpty) {
      _askCash(summary.businessOwesCents);
    }
    final owes = showOwes
        ? ParkingMonthBusinessOwes(
            summary: summary,
            cashState: summary.businessOwes.isEmpty
                ? OwesCashState.none
                : _cashState,
            balances: _cashBalances,
            repayments: monthRepayments,
            staffNames: {for (final s in _staff) s.id: s.name},
            busyKey: _busy,
            // Never pay back against the estimate.
            onPaidBack: _estimating ? null : _paidBack,
            onVoid: _voidRepayment,
          )
        : null;

    // "I paid everything" (docs/TEAM_SETTLE.md): who may receive the money,
    // and the settlements waiting for the signed-in person to confirm.
    final myUid = FirebaseAuth.instance.currentUser?.uid ?? '';
    final isSettleReceiver = auth.isBusinessOwner || auth.isAdmin;
    final staffNames = {for (final s in _staff) s.id: s.name};
    final settleReceivers = settleReceiversOf(
      people: _staff,
      profiles: _staffProfiles,
      ownerUid: '${_business['ownerUid'] ?? ''}',
      ownerFallbackName: l10n.pmeTsOwnerName,
    );
    final waiting = settlementsWaitingFor(
      _settlements,
      uid: myUid,
      isReceiver: isSettleReceiver,
    );
    // The search, the chips and the sort act on the view on screen.
    final customerLots = _customerLots(summary);
    final tableContext = MonthTableContext(
      invoiceFailed: (c) {
        final invoice = _invoices[c.key];
        return invoice != null && parkingMessageIsProblem(invoice);
      },
      lotIdsOf: (c) => customerLots[c.key] ?? const <String>{},
    );
    final counts = monthTableCounts(
      parkingMonthListed(summary, _view),
      tableContext,
    );
    final filterBar = ParkingMonthFilterBar(
      filter: _filter,
      counts: counts,
      controller: _search,
      lots: _lots,
      onChanged: (next) => setState(() => _filter = next),
    );

    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          Container(
            decoration: BoxDecoration(
              color: AppColors.paper,
              border: Border(
                bottom: BorderSide(
                  color: AppColors.rule.withValues(alpha: 0.8),
                ),
              ),
            ),
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  4,
                  4,
                  AppSpacing.lg,
                  AppSpacing.md,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        const AppBackButton(),
                        Expanded(
                          child: Text(
                            l10n.pmeTitle,
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w700,
                              height: 1.1,
                              letterSpacing: -0.4,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                        IconButton(
                          key: const Key('month-end-share-summary'),
                          tooltip: l10n.pmeShareMonth,
                          onPressed: _busy.isNotEmpty || _loading
                              ? null
                              : () => _shareSummary(summary),
                          icon: _busy == 'summary'
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.picture_as_pdf_outlined),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        IconButton(
                          key: const Key('month-end-previous'),
                          tooltip: l10n.pmePreviousMonth,
                          onPressed: () => _showMonth(
                            shiftParkingMonthKey(_monthKey, -1),
                          ),
                          icon: const Icon(Icons.chevron_left),
                        ),
                        SizedBox(
                          width: 180,
                          child: Text(
                            parkingMonthLabel(_monthKey, locale),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                        IconButton(
                          key: const Key('month-end-next'),
                          tooltip: l10n.pmeNextMonth,
                          onPressed: _monthKey.compareTo(thisMonth) >= 0
                              ? null
                              : () => _showMonth(
                                  shiftParkingMonthKey(_monthKey, 1),
                                ),
                          icon: const Icon(Icons.chevron_right),
                        ),
                      ],
                    ),
                    ParkingMonthEstimateBar(
                      monthKey: _monthKey,
                      wholeMonth: _wholeMonth,
                      onChanged: (whole) =>
                          setState(() => _wholeMonth = whole),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      children: [
                        _Stat(
                          label: l10n.pmeCarsOnLot,
                          value: '${summary.carsOnLot}',
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        _Stat(
                          label: l10n.pmeBilled,
                          value: parkingMoney(summary.billedCents),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      children: [
                        _Stat(
                          label: l10n.pmeCollected,
                          value: parkingMoney(summary.collectedCents),
                          tone: AppColors.sage,
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        _Stat(
                          label: l10n.pmeStillOwed,
                          value: parkingMoney(summary.dueCents),
                          tone: summary.dueCents > 0 ? AppColors.warn : null,
                        ),
                      ],
                    ),
                    if (_statementCashState == OwesCashState.loading) ...[
                      const SizedBox(height: 6),
                      Text(
                        l10n.pmeCashHeldLoading,
                        key: const Key('month-end-statement-cash-loading'),
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          color: AppColors.muted,
                        ),
                      ),
                    ],
                    if (_statementCashState == OwesCashState.failed) ...[
                      const SizedBox(height: 6),
                      Text(
                        l10n.pmeCashHeldFailed,
                        key: const Key('month-end-statement-cash-failed'),
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          color: AppColors.muted,
                        ),
                      ),
                    ],
                    if (creditUnavailable) ...[
                      const SizedBox(height: 6),
                      Text(
                        l10n.pmeExpensesUnavailable,
                        key: const Key('month-end-expenses-unavailable'),
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          color: AppColors.muted,
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.md),
                    ParkingMonthViewTabs(
                      summary: summary,
                      view: _view,
                      onChanged: (view) => setState(() => _view = view),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: _loading || _creditPending
                ? const Center(child: CircularProgressIndicator())
                : ParkingMonthCustomerList(
                    summary: summary,
                    view: _view,
                    busyKey: _busy,
                    onTap: _customerActions,
                    invoices: _invoices,
                    billPayments: _billPayments,
                    staffNames: staffNames,
                    onUndoPayment: _undoBillPayment,
                    filter: _filter,
                    tableContext: tableContext,
                    cardFooter: (customer) =>
                        customer.statementStaffId.isEmpty ||
                            customer.statementOwesCents == null
                        ? null
                        : TeamSettlePanel(
                            businessId: widget.businessId,
                            monthKey: _monthKey,
                            staffId: customer.statementStaffId,
                            staffName: customer.customerName,
                            owesCents: customer.statementOwesCents!,
                            parkingJobsCents: customer.dueCents,
                            expenseCents: customer.expenseCreditCents,
                            cashHeldCents: customer.cashHeldCents ?? 0,
                            settlements: settlementsOf(
                              _settlements,
                              customer.statementStaffId,
                            ),
                            receivers: settleReceivers,
                            names: staffNames,
                            myUid: myUid,
                            isReceiver: isSettleReceiver,
                            estimating: _estimating,
                            service: widget.teamSettleService,
                          ),
                    leading: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TeamSettleWaitingCard(
                          businessId: widget.businessId,
                          waiting: waiting,
                          names: staffNames,
                          service: widget.teamSettleService,
                        ),
                        invoicesCard,
                        ?owes,
                        filterBar,
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

/// The month's summary as its PDF lists it: a team member is listed by what
/// their statement says they owe (as their card does), and their other bills
/// - included in it - are not listed twice. Unchanged without statements.
ParkingMonthSummary parkingMonthSummaryForPdf(ParkingMonthSummary summary) {
  if (!summary.customers.any((c) => c.statementOwesCents != null)) {
    return summary;
  }
  ParkingMonthCustomer shown(ParkingMonthCustomer c) =>
      c.statementOwesCents == null
      ? c
      : c.withStatement(
          cashHeldCents: c.cashHeldCents,
          statementOwesCents: c.statementOwesCents,
          statementStaffId: c.statementStaffId,
          dueCents: c.statementOwesCents! > 0 ? c.statementOwesCents! : 0,
        );
  final customers = [
    for (final c in summary.customers)
      if (c.includedInStatementOf.isEmpty) shown(c),
  ];
  return ParkingMonthSummary(
    monthKey: summary.monthKey,
    carsOnLot: summary.carsOnLot,
    carsOwing: summary.carsOwing,
    activitiesInMonth: summary.activitiesInMonth,
    customers: customers,
    customersOwing: customers.where(cardOwes).toList(),
    customersPaid: customers.where(cardPaid).toList(),
    billedCents: summary.billedCents,
    collectedCents: summary.collectedCents,
    owedCents: summary.owedCents,
    olderOwedCents: summary.olderOwedCents,
    dueCents: summary.dueCents,
    owing: summary.owing,
    bills: summary.bills,
    carried: summary.carried,
    expenseCreditCents: summary.expenseCreditCents,
    businessOwes: summary.businessOwes,
    businessOwesCents: summary.businessOwesCents,
  );
}

/// What a customer's card offers: the bill as a PDF or text, and - only for
/// real numbers, never for the whole-month estimate - the ways to record a
/// payment ("Mark all paid", open the car).
List<LotOption<String>> parkingMonthCustomerOptions(
  AppLocalizations l10n,
  ParkingMonthCustomer customer, {
  bool estimate = false,
  // The customer's own bill, when [customer] is a team member's statement
  // (their bills merged): payments are recorded on it.
  ParkingMonthCustomer? payable,
}) {
  final bill = payable ?? customer;
  return [
    LotOption('pdf', l10n.pmeSharePdf),
    LotOption('text', l10n.pmeSendText),
    if (!estimate &&
        bill.dueCents > 0 &&
        monthBillPaymentPlan(bill).items.isNotEmpty)
      LotOption('settle', l10n.pmeMarkAllPaid),
    // One typed amount, split oldest first (docs/PARKING_BILL_PAYMENTS.md).
    if (!estimate && billPaymentPlan(bill, 1).payableCents > 0)
      LotOption('record', l10n.pmeRecordPayment),
    if (!estimate &&
        (customer.cars.isNotEmpty || customer.olderCars.isNotEmpty))
      LotOption('open', l10n.pmeOpenCar),
  ];
}

/// A shared bill marked as the estimate: the marker line, a blank line, then
/// the bill text exactly as the server would send it.
String parkingMonthEstimateText(String header, String billText) =>
    '$header\n\n$billText';

/// "So far" / "Whole month (estimate)", shown only for the month still
/// running (`parkingMonthCanEstimate`), with what the estimate means under
/// it. Nothing for any other month.
class ParkingMonthEstimateBar extends StatelessWidget {
  const ParkingMonthEstimateBar({
    super.key,
    required this.monthKey,
    required this.wholeMonth,
    required this.onChanged,
    this.now,
  });

  final String monthKey;
  final bool wholeMonth;
  final ValueChanged<bool> onChanged;

  /// The clock, for tests; the real one when null.
  final DateTime? now;

  @override
  Widget build(BuildContext context) {
    if (!parkingMonthCanEstimate(monthKey, now)) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final lastDay = displayDay(
      parkingMonthLastDayKey(monthKey),
      dateLocaleOf(context),
    );
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SegmentedButton<bool>(
            key: const Key('month-end-estimate-mode'),
            segments: [
              ButtonSegment(
                value: false,
                label: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(l10n.pmeModeSoFar, maxLines: 1),
                ),
              ),
              ButtonSegment(
                value: true,
                label: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(l10n.pmeModeWholeMonth, maxLines: 1),
                ),
              ),
            ],
            selected: {wholeMonth},
            showSelectedIcon: false,
            onSelectionChanged: (set) => onChanged(set.first),
            style: const ButtonStyle(visualDensity: VisualDensity.compact),
          ),
          if (wholeMonth) ...[
            const SizedBox(height: 6),
            Text(
              l10n.pmeEstimateNote(lastDay),
              key: const Key('month-end-estimate-note'),
              style: const TextStyle(
                fontSize: 12,
                height: 1.3,
                color: AppColors.warn,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Which customers the month end lists: who still owes, who has paid for
/// the month, everyone. The split itself is the statement's
/// (`customersOwing` / `customersPaid`), shared with the console and server.
enum ParkingMonthView { owing, paid, all }

List<ParkingMonthCustomer> parkingMonthListed(
  ParkingMonthSummary summary,
  ParkingMonthView view,
) => switch (view) {
  ParkingMonthView.owing => summary.customersOwing,
  ParkingMonthView.paid => summary.customersPaid,
  ParkingMonthView.all => summary.customers,
};

/// The three views, in order: Who owes · Paid · Everyone, each with its count.
class ParkingMonthViewTabs extends StatelessWidget {
  const ParkingMonthViewTabs({
    super.key,
    required this.summary,
    required this.view,
    required this.onChanged,
  });

  final ParkingMonthSummary summary;
  final ParkingMonthView view;
  final ValueChanged<ParkingMonthView> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tabs = [
      (
        ParkingMonthView.owing,
        l10n.pmeWhoOwesCount(summary.customersOwing.length),
      ),
      (ParkingMonthView.paid, l10n.pmePaidCount(summary.customersPaid.length)),
      (ParkingMonthView.all, l10n.pmeEveryoneCount(summary.customers.length)),
    ];
    return Row(
      children: [
        for (var i = 0; i < tabs.length; i++) ...[
          if (i > 0) const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: _Tab(
              key: Key('month-end-tab-${tabs[i].$1.name}'),
              label: tabs[i].$2,
              selected: view == tabs[i].$1,
              onTap: () => onChanged(tabs[i].$1),
            ),
          ),
        ],
      ],
    );
  }
}

/// One card per customer (grouped by phone), their cars underneath - the
/// same card in every view - or what the empty view means.
class ParkingMonthCustomerList extends StatelessWidget {
  const ParkingMonthCustomerList({
    super.key,
    required this.summary,
    required this.view,
    required this.onTap,
    this.busyKey = '',
    this.leading,
    this.invoices = const {},
    this.billPayments = const {},
    this.staffNames = const {},
    this.onUndoPayment,
    this.filter,
    this.tableContext = const MonthTableContext(),
    this.cardFooter,
  });

  /// The search, chips and sort over the view on screen. Null lists the view
  /// as the statement has it.
  final MonthTableFilter? filter;
  final MonthTableContext tableContext;

  /// Shown at the foot of a customer's card (the team settlement panel).
  final Widget? Function(ParkingMonthCustomer customer)? cardFooter;

  final ParkingMonthSummary summary;
  final ParkingMonthView view;
  final ValueChanged<ParkingMonthCustomer> onTap;
  final String busyKey;

  /// The month's payments on each customer's bill (by
  /// `ParkingMonthCustomer.key`), newest first; [staffNames] says who
  /// received them. Null [onUndoPayment] hides Undo.
  final Map<String, List<ParkingBillPayment>> billPayments;
  final Map<String, String> staffNames;
  final ValueChanged<ParkingBillPayment>? onUndoPayment;

  /// The month's invoice WhatsApp row of each customer (by
  /// `ParkingMonthCustomer.key`): shown as that card's invoice status.
  final Map<String, ParkingMessage> invoices;

  /// Shown above the customers in every view ("Business owes").
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final f = filter;
    final listed = f == null
        ? parkingMonthListed(summary, view)
        : monthTableRows(parkingMonthListed(summary, view), f, tableContext);
    final empty = listed.isEmpty
        ? LotEmptyState(
            icon: Icons.event_available_outlined,
            title: summary.customers.isEmpty
                ? l10n.pmeNoCars
                : f != null && f.narrowed
                ? l10n.pmeFltNoMatch
                : view == ParkingMonthView.paid
                ? l10n.pmeNobodyPaid
                : l10n.pmeNobodyOwes,
          )
        : null;
    if (empty != null && leading == null) return empty;
    final head = leading == null ? 0 : 1;
    return ListView.builder(
      key: const Key('month-end-list'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        40,
      ),
      itemCount: head + (empty != null ? 1 : listed.length),
      itemBuilder: (_, i) {
        if (i < head) return leading!;
        if (empty != null) return empty;
        final customer = listed[i - head];
        return _CustomerTile(
          customer: customer,
          busy: busyKey.isNotEmpty && busyKey == customer.key,
          invoice: invoices[customer.key],
          payments: billPayments[customer.key] ?? const [],
          staffNames: staffNames,
          busyKey: busyKey,
          onUndoPayment: onUndoPayment,
          footer: cardFooter?.call(customer),
          onTap: () => onTap(customer),
        );
      },
    );
  }
}

/// A linked staff member's bill as text: the shared text (which mirrors the
/// server byte for byte) with this month's expenses listed before the totals
/// and "Less expenses" just above the balance - added here, so the shared
/// builder stays the server's. Unchanged when nothing came off.
String parkingMonthTextWithExpenses(
  String text,
  ParkingMonthCustomer c, {
  required String title,
  required String less,
  required String lotExpense,
  required String earlier,
}) {
  if (c.expenseCreditCents <= 0) return text;
  final lines = text.split('\n');
  // The totals are the last block; its last line is the balance.
  final totalsStart = lines.lastIndexOf('');
  if (totalsStart < 0 || lines.length < 2) return text;
  final balance = lines.removeLast();
  // This month's expenses, then the earlier months' part of the credit, so
  // the lines add up to "Less expenses".
  final expenses = [
    if (c.expenseLines.isNotEmpty || c.earlierExpenseCents > 0) ...[
      title,
      for (final e in c.expenseLines)
        '${[
          if (e.date.isNotEmpty) dayLabel(e.date),
          e.label.isEmpty ? lotExpense : e.label,
          if (e.staffName.isNotEmpty) e.staffName,
        ].join(' · ')} — ${parkingMoney(e.amountCents)}',
      if (c.earlierExpenseCents > 0)
        '$earlier — ${parkingMoney(c.earlierExpenseCents)}',
      '',
    ],
  ];
  lines
    ..insertAll(totalsStart + 1, expenses)
    ..add('$less — -${parkingMoney(c.expenseCreditCents)}')
    ..add(balance);
  return lines.join('\n');
}

/// A team member's statement as text: the bill text with its expenses
/// ([parkingMonthTextWithExpenses]), then the cash they hold and what they
/// owe the business - or what it owes them - in place of "Balance due".
String parkingMonthStatementText(
  String text,
  ParkingMonthCustomer c, {
  required String statement,
  required String cashHeld,
  required String youOwe,
  required String businessOwesYou,
  required String settled,
}) {
  final owes = c.statementOwesCents;
  if (owes == null) return text;
  final lines = text.split('\n');
  if (lines.length < 2) return text;
  // The last line is the (parking and jobs) balance: the statement replaces it.
  lines.removeLast();
  if (lines.isNotEmpty) {
    lines[0] = lines[0].replaceFirst(' — Monthly bill,', ' — $statement,');
  }
  final cash = c.cashHeldCents ?? 0;
  if (cash != 0) {
    lines.add('$cashHeld — ${cash > 0 ? '+' : '-'}${parkingMoney(cash.abs())}');
  }
  lines.add(
    owes > 0
        ? '$youOwe: ${parkingMoney(owes)}'
        : owes < 0
        ? '$businessOwesYou: ${parkingMoney(-owes)}'
        : settled,
  );
  return lines.join('\n');
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value, this.tone});

  final String label;
  final String value;
  final Color? tone;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.sm,
        ),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label.toUpperCase(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.5,
                color: AppColors.muted,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value,
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: tone ?? AppColors.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableScale(
      scale: 0.96,
      onTap: onTap,
      child: AnimatedContainer(
        duration: AppMotion.press,
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? AppColors.cobalt : AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(
            color: selected ? AppColors.cobalt : AppColors.rule,
          ),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 6),
        // Three to a row on a phone: a long French label shrinks to fit
        // rather than wrapping out of the 36pt pill.
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            label,
            maxLines: 1,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: selected ? Colors.white : AppColors.muted,
            ),
          ),
        ),
      ),
    );
  }
}

/// One customer's card. What is left to collect leads; lines already paid
/// fold away under one toggle so a paid car never looks owed. The bill itself
/// (PDF, text) still lists everything.
class _CustomerTile extends StatefulWidget {
  const _CustomerTile({
    required this.customer,
    required this.busy,
    required this.onTap,
    this.invoice,
    this.payments = const [],
    this.staffNames = const {},
    this.busyKey = '',
    this.onUndoPayment,
    this.footer,
  });

  final ParkingMonthCustomer customer;
  final bool busy;
  final VoidCallback onTap;

  /// Below the payments: a team member's month settlement.
  final Widget? footer;

  /// "Payments on this bill": this customer's, newest first.
  final List<ParkingBillPayment> payments;
  final Map<String, String> staffNames;
  final String busyKey;
  final ValueChanged<ParkingBillPayment>? onUndoPayment;

  /// This month's invoice message to the customer, when one exists.
  final ParkingMessage? invoice;

  @override
  State<_CustomerTile> createState() => _CustomerTileState();
}

class _CustomerTileState extends State<_CustomerTile> {
  bool _showPaid = false;
  bool _showExpenses = false;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final customer = widget.customer;
    final busy = widget.busy;
    final onTap = widget.onTap;
    // A team member's card is their statement (staff_statement.dart): what
    // they owe the business after expenses and the cash they hold; their
    // other bills say which statement they are in.
    final statementOwes = customer.statementOwesCents;
    final includedIn = customer.includedInStatementOf;
    final owes = statementOwes != null
        ? statementOwes > 0
        : customer.dueCents > 0;
    final paidLines =
        customer.cars.where((b) => b.dueCents <= 0).length +
        [
          ...customer.activities,
          ...customer.olderActivities,
        ].where((a) => a.dueCents <= 0).length;
    return PressableScale(
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      scale: 0.985,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          border: Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        customer.customerName.isEmpty
                            ? '—'
                            : customer.customerName,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: AppColors.ink,
                        ),
                      ),
                      // A team member's own cars (key `staff:{uid}`).
                      if (customer.forStaffId.isNotEmpty ||
                          customer.statementStaffId.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 2, bottom: 2),
                          child: ParkingTeamTagChip(
                            text: l10n.parkingWhoseCarTeamMember,
                          ),
                        ),
                      Text(
                        [
                          customer.customerPhone,
                          if (customer.cars.isNotEmpty ||
                              customer.olderCars.isNotEmpty)
                            l10n.pmeCars(
                              customer.cars.length + customer.olderCars.length,
                            ),
                          if (customer.activities.length +
                                  customer.olderActivities.length >
                              0)
                            l10n.pmeActivitiesCount(
                              customer.activities.length +
                                  customer.olderActivities.length,
                            ),
                        ].where((p) => p.isNotEmpty).join(' · '),
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
                if (busy)
                  const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                else if (includedIn.isNotEmpty)
                  Flexible(
                    child: Text(
                      l10n.pmeIncludedInStatement(includedIn),
                      key: const Key('month-end-included-in-statement'),
                      textAlign: TextAlign.end,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.muted,
                      ),
                    ),
                  )
                else if (statementOwes != null)
                  Column(
                    key: const Key('month-end-statement-total'),
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        statementOwes > 0
                            ? l10n.pmeOwesBusiness
                            : statementOwes < 0
                            ? l10n.pmeBusinessOwesThem
                            : l10n.pmeSettled,
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppColors.muted,
                        ),
                      ),
                      if (statementOwes != 0)
                        Text(
                          parkingMoney(statementOwes.abs()),
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            fontFeatures: const [FontFeature.tabularFigures()],
                            color: owes ? AppColors.warn : AppColors.sage,
                          ),
                        ),
                    ],
                  )
                else
                  Text(
                    owes ? parkingMoney(customer.dueCents) : l10n.invStatusPaid,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      fontFeatures: const [FontFeature.tabularFigures()],
                      color: owes ? AppColors.warn : AppColors.sage,
                    ),
                  ),
              ],
            ),
            // What the statement adds up: parking and jobs, less expenses,
            // plus the cash held.
            if (statementOwes != null && includedIn.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  [
                    l10n.pmeStatementParkingAndJobs(
                      parkingMoney(customer.dueBeforeExpensesCents),
                    ),
                    if (customer.expenseCreditCents > 0)
                      l10n.pmeStatementExpenses(
                        parkingMoney(customer.expenseCreditCents),
                      ),
                    if ((customer.cashHeldCents ?? 0) != 0)
                      l10n.pmeStatementCash(
                        '${customer.cashHeldCents! > 0 ? '+' : '−'}'
                        '${parkingMoney(customer.cashHeldCents!.abs())}',
                      ),
                  ].join(' '),
                  key: const Key('month-end-statement-line'),
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
              ),
            if (widget.invoice case final invoice?)
              _InvoiceStatus(customer: customer, invoice: invoice),
            const Divider(height: 16),
            for (var i = 0; i < customer.cars.length; i++)
              if (customer.cars[i].dueCents > 0 || _showPaid)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              customer.cars[i].vehicle.isEmpty
                                  ? l10n.pmeCar
                                  : customer.cars[i].vehicle,
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: AppColors.ink,
                              ),
                            ),
                            // One line per run of days at one rate
                            // (docs/PARKING_RATE_CHANGE.md); a car never
                            // re-priced has the one line it always had.
                            for (var g = 0;
                                g <
                                    (customer.cars[i].rateLines.isEmpty
                                        ? 1
                                        : customer.cars[i].rateLines.length);
                                g++)
                              Text(
                                [
                                  if (customer.cars[i].rateLines.isEmpty) ...[
                                    '${displayDay(customer.cars[i].periodFrom, dateLocaleOf(context))} '
                                        '${l10n.pmeTo} '
                                        '${displayDay(customer.cars[i].periodTo, dateLocaleOf(context))}',
                                    l10n.pmeParkingLine(
                                      customer.cars[i].days,
                                      parkingMoney(
                                        customer.cars[i].dayRateCents,
                                      ),
                                    ),
                                  ] else ...[
                                    '${displayDay(customer.cars[i].rateLines[g].fromDayKey, dateLocaleOf(context))} '
                                        '${l10n.pmeTo} '
                                        '${displayDay(customer.cars[i].rateLines[g].toDayKey, dateLocaleOf(context))}',
                                    l10n.pmeParkingLine(
                                      customer.cars[i].rateLines[g].days,
                                      parkingMoney(
                                        customer.cars[i].rateLines[g].rateCents,
                                      ),
                                    ),
                                    if (customer.cars[i].rateLines.length > 1)
                                      parkingMoney(
                                        customer.cars[i].rateLines[g].cents,
                                      ),
                                  ],
                                  if (g == 0 &&
                                      customer.registeredTo[i].isNotEmpty)
                                    '${l10n.pmeRegisteredTo} ${customer.registeredTo[i]}',
                                ].join(' · '),
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppColors.muted,
                                ),
                              ),
                          ],
                        ),
                      ),
                      _Amount(
                        amount: customer.cars[i].monthCents,
                        paid: customer.cars[i].monthPaidCents,
                        due: customer.cars[i].dueCents,
                      ),
                    ],
                  ),
                ),
            // Cars that left before the month and still owe: "unpaid from
            // before", the whole stay, what is still due (PARKING_CARRYOVER).
            for (var i = 0; i < customer.olderCars.length; i++)
              Padding(
                key: Key('month-end-carried-${customer.olderCars[i].id}'),
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            customer.olderCars[i].vehicle.isEmpty
                                ? l10n.pmeCar
                                : customer.olderCars[i].vehicle,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.ink,
                            ),
                          ),
                          Text(
                            [
                              '${displayDay(customer.olderCars[i].periodFrom, dateLocaleOf(context))} → '
                                  '${displayDay(customer.olderCars[i].periodTo, dateLocaleOf(context))}',
                              l10n.pmeFromBefore.toLowerCase(),
                              if (customer.olderCars[i].vinNumber.isNotEmpty)
                                'VIN ${customer.olderCars[i].vinNumber}',
                              if (customer.olderCarsRegisteredTo[i].isNotEmpty)
                                '${l10n.pmeRegisteredTo} ${customer.olderCarsRegisteredTo[i]}',
                            ].join(' · '),
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    _Amount(
                      // Before the discount; the discount lines are listed
                      // with the bill's others below.
                      amount: customer.olderCars[i].dueCents +
                          customer.olderCars[i].discountCents,
                      paid: 0,
                      due: customer.olderCars[i].dueCents,
                    ),
                  ],
                ),
              ),
            for (final a in [
              ...customer.activities,
              ...customer.olderActivities,
            ])
              if (a.dueCents > 0 || _showPaid)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${a.label}${a.vehicle.isNotEmpty ? ' · ${a.vehicle}' : ''}',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: AppColors.ink,
                              ),
                            ),
                            Text(
                              [
                                displayDay(a.date, dateLocaleOf(context)),
                                if (a.prior) l10n.pmeFromBefore.toLowerCase(),
                              ].join(' · '),
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppColors.muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      _Amount(
                        amount: a.prior ? a.dueCents : a.feeCents,
                        paid: a.paidCents,
                        due: a.dueCents,
                      ),
                    ],
                  ),
                ),
            if (paidLines > 0)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: const Key('month-end-toggle-paid'),
                  style: TextButton.styleFrom(
                    padding: EdgeInsets.zero,
                    minimumSize: const Size(0, 32),
                    foregroundColor: AppColors.muted,
                  ),
                  onPressed: () => setState(() => _showPaid = !_showPaid),
                  icon: Icon(
                    _showPaid ? Icons.expand_less : Icons.expand_more,
                    size: 18,
                  ),
                  label: Text(l10n.pmeAlreadyPaid(paidLines)),
                ),
              ),
            if (customer.priorUnpaidCents + customer.priorDiscountCents > 0 ||
                customer.monthPaidCents > 0)
              Text(
                [
                  // The discount shows after "from before", so what was owed
                  // from before is its full amount (the due never changes).
                  if (customer.priorUnpaidCents + customer.priorDiscountCents >
                      0)
                    '+ ${parkingMoney(customer.priorUnpaidCents + customer.priorDiscountCents)} ${l10n.pmeFromBefore.toLowerCase()}',
                  if (customer.monthPaidCents > 0)
                    '${l10n.invPdfPaid} ${parkingMoney(customer.monthPaidCents)}',
                  if (customer.monthPaidCents > 0 &&
                      customer.paidVia.isNotEmpty)
                    customer.paidVia
                        .map((m) => parkingMethodLabel(l10n, m))
                        .join(', '),
                ].join(' · '),
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            for (final d in customer.discounts)
              Text(
                '${d.reason.isEmpty ? l10n.rcrDiscountWord : l10n.rcrDiscountLine(d.reason)} '
                '−${parkingMoney(d.amountCents)}',
                key: const Key('month-end-discount-line'),
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            if (customer.expenseCreditCents > 0)
              _ExpenseCredit(
                customer: customer,
                open: _showExpenses,
                onToggle: () => setState(() => _showExpenses = !_showExpenses),
              ),
            // The cash a team member holds for the business, as of the end
            // of the month (their statement's last line before the total).
            if (statementOwes != null &&
                includedIn.isEmpty &&
                (customer.cashHeldCents ?? 0) != 0)
              Padding(
                key: const Key('month-end-cash-held'),
                padding: const EdgeInsets.only(top: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            l10n.pmeCashHeldTitle,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.ink,
                            ),
                          ),
                          Text(
                            l10n.pmeCashHeldNote,
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Text(
                      '${customer.cashHeldCents! > 0 ? '+' : '-'}'
                      '${parkingMoney(customer.cashHeldCents!.abs())}',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        fontFeatures: const [FontFeature.tabularFigures()],
                        color: customer.cashHeldCents! > 0
                            ? AppColors.warn
                            : AppColors.sage,
                      ),
                    ),
                  ],
                ),
              ),
            if (widget.payments.isNotEmpty)
              ParkingBillPaymentsSection(
                payments: widget.payments,
                staffNames: widget.staffNames,
                busyKey: widget.busyKey,
                onUndo: widget.onUndoPayment,
              ),
            ?widget.footer,
          ],
        ),
      ),
    );
  }
}

/// "Invoice: Delivered" under a customer's name: how the month's WhatsApp
/// invoice to them went (sent / delivered / read / failed ...).
class _InvoiceStatus extends StatelessWidget {
  const _InvoiceStatus({required this.customer, required this.invoice});

  final ParkingMonthCustomer customer;
  final ParkingMessage invoice;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final problem = parkingMessageIsProblem(invoice);
    final sent = invoice.status == ParkingMessageStatus.sent;
    final color = problem
        ? AppColors.errorRed
        : sent
        ? AppColors.sage
        : AppColors.muted;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(
        key: Key('month-end-invoice-${customer.key}'),
        children: [
          Icon(
            problem ? Icons.error_outline : Icons.receipt_long_outlined,
            size: 15,
            color: color,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              l10n.parkingInvCustomerStatus(
                parkingMessageStatusText(l10n, invoice),
              ),
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// "Less expenses −$X" on a linked staff member's card, with this month's
/// expenses under one toggle.
class _ExpenseCredit extends StatelessWidget {
  const _ExpenseCredit({
    required this.customer,
    required this.open,
    required this.onToggle,
  });

  final ParkingMonthCustomer customer;
  final bool open;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    const small = TextStyle(fontSize: 12, color: AppColors.muted);
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.pmeLessExpensesAmount(
              parkingMoney(customer.expenseCreditCents),
            ),
            key: const Key('month-end-less-expenses'),
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              fontFeatures: [FontFeature.tabularFigures()],
              color: AppColors.sage,
            ),
          ),
          if (customer.expenseLines.isNotEmpty)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                key: const Key('month-end-toggle-expenses'),
                style: TextButton.styleFrom(
                  padding: EdgeInsets.zero,
                  minimumSize: const Size(0, 32),
                  foregroundColor: AppColors.muted,
                ),
                onPressed: onToggle,
                icon: Icon(open ? Icons.expand_less : Icons.expand_more, size: 18),
                label: Text(
                  l10n.pmeExpenseLinesCount(customer.expenseLines.length),
                ),
              ),
            ),
          if (open)
            for (final e in customer.expenseLines)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        [
                          e.label.isEmpty ? l10n.pmeLotExpense : e.label,
                          if (e.staffName.isNotEmpty) e.staffName,
                          if (e.date.isNotEmpty)
                            displayDay(e.date, dateLocaleOf(context)),
                        ].join(' · '),
                        style: small,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Text(
                      parkingMoney(e.amountCents),
                      style: small.copyWith(
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ),
          // The earlier months' part of the credit, so the lines add up to
          // "Less expenses"; shown by itself when there is nothing this month.
          if (customer.earlierExpenseCents > 0 &&
              (open || customer.expenseLines.isEmpty))
            Padding(
              key: const Key('month-end-earlier-expenses'),
              padding: const EdgeInsets.only(bottom: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: Text(l10n.pmeEarlierExpenses, style: small)),
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    parkingMoney(customer.earlierExpenseCents),
                    style: small.copyWith(
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Refusals of the Paid back actions in the reader's words
/// (docs/STAFF_EXPENSE_CREDIT.md §4).
String staffRepaymentRefusalText(
  AppLocalizations l10n,
  StaffRepaymentFailure failure,
) {
  if (failure.offline) return l10n.lotCouldNotSave;
  return switch (failure.reason) {
    'repayment_amount_invalid' => l10n.pmeRefusalRepaymentAmountInvalid,
    'repayment_exceeds_credit' => l10n.pmeRefusalRepaymentExceedsCredit,
    'repayment_not_found' => l10n.pmeRefusalRepaymentNotFound,
    'repayment_voided' => l10n.pmeRefusalRepaymentVoided,
    'repayment_method_invalid' => l10n.pmeRefusalRepaymentMethodInvalid,
    'repayment_date_invalid' => l10n.pmeRefusalRepaymentDateInvalid,
    'link_customer_invalid' => l10n.pmeRefusalLinkCustomerInvalid,
    'staff_action_invalid' => l10n.pmeRefusalStaffActionInvalid,
    'staff_not_member' => l10n.pmeRefusalStaffNotMember,
    _ => l10n.lotCouldNotSave,
  };
}

/// "Void this payment?" - it then counts as not paid back; nothing is
/// deleted.
Future<bool?> confirmVoidStaffRepayment(
  BuildContext context, {
  required String amount,
  required String name,
}) {
  final l10n = AppLocalizations.of(context)!;
  return showDialog<bool>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: Text(l10n.pmeVoidRepaymentTitle),
      content: Text(l10n.pmeVoidRepaymentBody(amount, name)),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(dialogContext).pop(false),
          child: Text(l10n.cancel),
        ),
        TextButton(
          key: const Key('month-end-void-confirm'),
          style: TextButton.styleFrom(foregroundColor: AppColors.errorRed),
          onPressed: () => Navigator.of(dialogContext).pop(true),
          child: Text(l10n.lotVoid),
        ),
      ],
    ),
  );
}

/// Whether "Business owes" knows the cash staff hold today (Staff balances).
/// [none]: not asked, so lines read as the expenses owed with no status line.
enum OwesCashState { none, loading, ready, failed }

/// "Business owes": the staff the business still owes for lot expenses they
/// paid themselves - not linked to a parking bill, or owed more than their
/// bill - each with Paid back, and this month's paid-back amounts with Void.
/// Shown to the owner and staff with the ledger only.
class ParkingMonthBusinessOwes extends StatelessWidget {
  const ParkingMonthBusinessOwes({
    super.key,
    required this.summary,
    this.cashState = OwesCashState.none,
    this.balances,
    required this.repayments,
    required this.staffNames,
    required this.onPaidBack,
    required this.onVoid,
    this.busyKey = '',
  });

  final ParkingMonthSummary summary;

  /// Whether the cash staff hold (Staff balances, as of today) is known; with
  /// [OwesCashState.none] no status line shows and lines read as the
  /// expenses owed.
  final OwesCashState cashState;
  final List<StaffBalanceRow>? balances;

  /// This month's repayments still standing.
  final List<StaffExpenseRepayment> repayments;
  final Map<String, String> staffNames;

  /// Null hides Paid back (the whole-month estimate).
  final ValueChanged<ParkingMonthStaffOwed>? onPaidBack;
  final ValueChanged<StaffExpenseRepayment> onVoid;
  final String busyKey;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String named(String id) {
      final n = staffNames[id] ?? '';
      return n.isEmpty ? '—' : n;
    }

    const muted = TextStyle(fontSize: 12, color: AppColors.muted);
    final withCash = businessOwesWithCash(
      summary.businessOwes,
      cashState == OwesCashState.ready ? balances : null,
    );
    const amountStyle = TextStyle(
      fontSize: 13,
      fontWeight: FontWeight.w700,
      fontFeatures: [FontFeature.tabularFigures()],
      color: AppColors.ink,
    );
    return Container(
      key: const Key('month-end-business-owes'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.pmeBusinessOwes,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  if (withCash.owedNowCents > 0)
                    Text(
                      parkingMoney(withCash.owedNowCents),
                      key: const Key('month-end-owes-total'),
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        fontFeatures: [FontFeature.tabularFigures()],
                        color: AppColors.ink,
                      ),
                    ),
                  if (withCash.holdsCents > 0)
                    Text(
                      l10n.pmeOwesStaffHold(parkingMoney(withCash.holdsCents)),
                      key: const Key('month-end-owes-staff-hold'),
                      style: muted,
                    ),
                ],
              ),
            ],
          ),
          Text(l10n.pmeBusinessOwesHint, style: muted),
          if (cashState != OwesCashState.none &&
              summary.businessOwes.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                switch (cashState) {
                  OwesCashState.loading => l10n.pmeOwesCashChecking,
                  OwesCashState.failed => l10n.pmeOwesCashFailed,
                  _ => l10n.pmeOwesCashAsOf,
                },
                key: const Key('month-end-owes-cash-status'),
                style: muted,
              ),
            ),
          const Divider(height: 16),
          if (summary.businessOwes.isEmpty)
            Text(l10n.pmeBusinessOwesNone, style: muted),
          for (final cash in withCash.lines)
            Padding(
              key: Key('month-end-owes-${cash.line.staffId}'),
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          cash.line.staffName.isEmpty
                              ? '—'
                              : cash.line.staffName,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.ink,
                          ),
                        ),
                        Text(
                          cash.line.customerKey.isEmpty
                              ? l10n.pmeNoParkingBill
                              : (cash.line.customerName.isEmpty
                                    ? '—'
                                    : cash.line.customerName),
                          style: muted,
                        ),
                        if (cash.known)
                          Text(
                            l10n.pmeOwesCashLine(
                              parkingMoney(cash.expenseOwedCents),
                              parkingMoney(cash.heldCents),
                            ),
                            key: Key('month-end-owes-cash-${cash.line.staffId}'),
                            style: muted,
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        parkingMoney(
                          cash.holdsCents > 0
                              ? cash.holdsCents
                              : cash.owedNowCents,
                        ),
                        style: amountStyle,
                      ),
                      Text(
                        cash.holdsCents > 0
                            ? l10n.pmeOwesHolds
                            : (cash.owedNowCents > 0
                                  ? l10n.pmeOwesOwed
                                  : l10n.pmeOwesSettledUp),
                        key: Key('month-end-owes-kind-${cash.line.staffId}'),
                        style: muted,
                      ),
                      if (onPaidBack != null && cash.canPayBack)
                        TextButton(
                          key: Key('month-end-paid-back-${cash.line.staffId}'),
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                            minimumSize: const Size(0, 32),
                            foregroundColor: AppColors.cobalt,
                          ),
                          onPressed: busyKey.isNotEmpty
                              ? null
                              : () => onPaidBack!(cash.line),
                          child: Text(l10n.pmePaidBack),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          if (repayments.isNotEmpty) ...[
            const Divider(height: 16),
            Text(
              l10n.pmeRepaymentsThisMonth.toUpperCase(),
              style: const TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.5,
                color: AppColors.muted,
              ),
            ),
            const SizedBox(height: 4),
            for (final r in repayments)
              Padding(
                key: Key('month-end-repayment-${r.id}'),
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        [
                          named(r.staffId),
                          if (r.paidAt != null)
                            displayDate(r.paidAt!, dateLocaleOf(context)),
                          parkingMethodLabel(l10n, r.method),
                          if (r.givenByStaffId.isNotEmpty)
                            l10n.pmeGivenByName(named(r.givenByStaffId)),
                        ].join(' · '),
                        style: muted,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    // Amount over its Void, so a long French label never
                    // squeezes the row.
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          parkingMoney(r.amountCents),
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            fontFeatures: [FontFeature.tabularFigures()],
                            color: AppColors.ink,
                          ),
                        ),
                        busyKey == 'void:${r.id}'
                            ? const Padding(
                                padding: EdgeInsets.all(8),
                                child: SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                ),
                              )
                            : TextButton(
                                key: Key('month-end-void-${r.id}'),
                                style: TextButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                  ),
                                  minimumSize: const Size(0, 32),
                                  foregroundColor: AppColors.errorRed,
                                ),
                                onPressed: busyKey.isNotEmpty
                                    ? null
                                    : () => onVoid(r),
                                child: Text(l10n.lotVoid),
                              ),
                      ],
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// "Paid back": the money given back to a staff member for their expenses -
/// at most what the business owes them as shown, how, who gave it (the
/// signed-in person by default) and a note - through
/// `updateLotExpenseEntry({action: "record_staff_repayment"})`.
class StaffRepaymentSheet extends StatefulWidget {
  const StaffRepaymentSheet({
    super.key,
    required this.businessId,
    required this.owed,
    required this.staff,
    required this.currentUid,
    this.service = const StaffExpenseRepaymentService(),
    this.prefillCents,
  });

  final String businessId;
  final ParkingMonthStaffOwed owed;

  /// What the amount starts as (what the business really owes now, after the
  /// cash they hold); the cap stays [owed]. Null: all of it.
  final int? prefillCents;
  final List<({String id, String name})> staff;
  final String currentUid;
  final StaffExpenseRepaymentService service;

  @override
  State<StaffRepaymentSheet> createState() => _StaffRepaymentSheetState();
}

class _StaffRepaymentSheetState extends State<StaffRepaymentSheet> {
  late final _amount = TextEditingController(
    text: ((widget.prefillCents ?? widget.owed.owedCents) / 100)
        .toStringAsFixed(2),
  );
  final _note = TextEditingController();
  String _method = 'cash';
  late String _by = widget.currentUid;
  bool _busy = false;
  String _error = '';
  bool _amountWrong = false;

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  String _byName(AppLocalizations l10n) {
    if (_by.isEmpty) return '';
    final name = widget.staff.where((s) => s.id == _by).firstOrNull?.name;
    if (name != null && name.isNotEmpty) return name;
    return _by == widget.currentUid ? l10n.you : '—';
  }

  Future<void> _pickMethod() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.invPayMethod,
      selected: _method,
      options: [
        for (final m in staffRepaymentMethods) LotOption(m, parkingMethodLabel(l10n, m)),
      ],
    );
    if (picked != null && mounted) setState(() => _method = picked);
  }

  Future<void> _pickBy() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.pmePaidBackGivenBy,
      selected: _by,
      options: [for (final s in widget.staff) LotOption(s.id, s.name)],
    );
    if (picked != null && mounted) {
      setState(() {
        _by = picked;
        _error = '';
      });
    }
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    final cents = lotDollarsToCents(_amount.text) ?? 0;
    final owed = widget.owed.owedCents;
    if (cents <= 0 || cents > owed) {
      AppHaptics.refuse();
      setState(() {
        _amountWrong = true;
        _error = l10n.pmePaidBackAmountInvalid(parkingMoney(owed));
      });
      return;
    }
    if (_by.isEmpty) {
      AppHaptics.refuse();
      setState(() => _error = l10n.pmePaidBackSayWho);
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
      _amountWrong = false;
    });
    try {
      await widget.service.record(
        businessId: widget.businessId,
        staffId: widget.owed.staffId,
        amountCents: cents,
        method: _method,
        givenByStaffId: _by,
        note: _note.text,
      );
      if (!mounted) return;
      AppHaptics.commit();
      Navigator.of(context).pop(true);
      showSuccessSnackBar(context, l10n.pmePaidBackDone(parkingMoney(cents)));
    } on StaffRepaymentFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = staffRepaymentRefusalText(l10n, failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final owed = parkingMoney(widget.owed.owedCents);
    final name = widget.owed.staffName.isEmpty ? '—' : widget.owed.staffName;
    final cents = lotDollarsToCents(_amount.text) ?? 0;
    return LotSheetShell(
      title: l10n.pmePaidBack,
      subtitle: l10n.pmePaidBackSubtitle(name, owed),
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error.isNotEmpty) ...[
            Text(
              _error,
              key: const Key('month-end-paid-back-error'),
              style: const TextStyle(fontSize: 12.5, color: AppColors.errorRed),
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            key: const Key('month-end-paid-back-save'),
            label: l10n.pmeRecordTotal(parkingMoney(cents)),
            busy: _busy,
            tone: LotTone.good,
            onTap: _save,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.pmePaidBackHint,
            style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('month-end-paid-back-amount'),
            controller: _amount,
            enabled: !_busy,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) => setState(() => _amountWrong = false),
            decoration: InputDecoration(
              labelText: l10n.pmePaidBackAmount,
              prefixText: r'$ ',
              errorText: _amountWrong
                  ? l10n.pmePaidBackAmountInvalid(owed)
                  : null,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            label: l10n.invPayMethod,
            value: parkingMethodLabel(l10n, _method),
            placeholder: l10n.invPayMethod,
            onTap: _busy ? () {} : _pickMethod,
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: const Key('month-end-paid-back-by'),
            label: l10n.pmePaidBackGivenBy,
            value: _byName(l10n).isEmpty ? null : _byName(l10n),
            placeholder: l10n.pmePaidBackWho,
            onTap: _busy ? () {} : _pickBy,
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            controller: _note,
            enabled: !_busy,
            decoration: InputDecoration(labelText: l10n.invPayNote),
          ),
        ],
      ),
    );
  }
}

/// An item's amount, with what was paid toward it and what is still due.
class _Amount extends StatelessWidget {
  const _Amount({required this.amount, required this.paid, required this.due});

  final int amount;
  final int paid;
  final int due;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    const small = TextStyle(
      fontSize: 11,
      fontFeatures: [FontFeature.tabularFigures()],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(
          parkingMoney(amount),
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            fontFeatures: [FontFeature.tabularFigures()],
            color: AppColors.ink,
          ),
        ),
        if (paid > 0)
          Text(
            '${parkingMoney(paid)} ${l10n.pmePaidWord}',
            style: small.copyWith(color: AppColors.sage),
          ),
        Text(
          due > 0
              ? '${parkingMoney(due)} ${l10n.pmeDueWord}'
              : l10n.pmePaidInFull,
          style: small.copyWith(
            color: due > 0 ? AppColors.warn : AppColors.sage,
          ),
        ),
      ],
    );
  }
}

/// "Mark all paid": every line of the bill through the payment it already
/// takes, with the same details any payment needs - how it was paid and who
/// received it (required). Lines go one after another; a line that fails is
/// named and the rest still go through.
class _SettleSheet extends StatefulWidget {
  const _SettleSheet({
    required this.customer,
    required this.monthLabel,
    required this.staff,
  });

  final ParkingMonthCustomer customer;
  final String monthLabel;
  final List<({String id, String name})> staff;

  @override
  State<_SettleSheet> createState() => _SettleSheetState();
}

class _SettleSheetState extends State<_SettleSheet> {
  String _via = 'cash';
  late String _by =
      widget.staff
          .where((s) => s.id == (FirebaseAuth.instance.currentUser?.uid ?? ''))
          .firstOrNull
          ?.id ??
      '';
  late final _note = TextEditingController(
    text: 'Month end — ${widget.monthLabel}',
  );
  bool _busy = false;
  String _progress = '';
  String _error = '';
  List<({String key, String label, String reason})> _failed = const [];

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickVia() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.invPayMethod,
      selected: _via,
      options: [
        for (final m in businessParkingReceivedViaValues)
          LotOption(m, parkingMethodLabel(l10n, m)),
      ],
    );
    if (picked != null && mounted) setState(() => _via = picked);
  }

  Future<void> _pickBy() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.lotReceivedBy,
      selected: _by,
      options: receivedByOptions(l10n, [
        for (final s in widget.staff) LotOption(s.id, s.name),
      ]),
    );
    if (picked != null && mounted) {
      setState(() {
        _by = picked;
        _error = '';
      });
    }
  }

  Future<void> _run() async {
    final l10n = AppLocalizations.of(context)!;
    if (_by.isEmpty) {
      AppHaptics.refuse();
      setState(() => _error = l10n.pmeSayWhoReceived);
      return;
    }
    final plan = monthBillPaymentPlan(widget.customer);
    final retry = _failed.isEmpty ? null : {for (final f in _failed) f.key};
    final items = [
      for (final x in plan.items)
        if (retry == null || retry.contains('${x.kind}:${x.id}')) x,
    ];
    final failed = <({String key, String label, String reason})>[];
    var recorded = 0;
    setState(() {
      _busy = true;
      _error = '';
    });
    for (var i = 0; i < items.length; i++) {
      final x = items[i];
      if (mounted) {
        setState(
          () => _progress = l10n.pmeRecordingProgress(i + 1, items.length),
        );
      }
      try {
        await FirebaseFunctions.instance
            .httpsCallable(
              x.kind == 'car'
                  ? 'recordBusinessParkingPartialPayment'
                  : 'recordLotActivityInstalment',
            )
            .call<Object?>({
              if (x.kind == 'car') 'entryId': x.id else 'activityId': x.id,
              'amountCents': x.amountCents,
              'receivedVia': _via,
              'receivedByStaffId': _by,
              'note': _note.text.trim(),
            });
        recorded += x.amountCents;
      } on FirebaseFunctionsException catch (error) {
        failed.add((
          key: '${x.kind}:${x.id}',
          label: x.label,
          reason: error.message ?? l10n.lotCouldNotSave,
        ));
      } catch (_) {
        failed.add((
          key: '${x.kind}:${x.id}',
          label: x.label,
          reason: l10n.lotCouldNotSave,
        ));
      }
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _progress = '';
      _failed = failed;
    });
    if (failed.isEmpty) {
      AppHaptics.commit();
      Navigator.of(context).pop(true);
      showSuccessSnackBar(
        context,
        l10n.pmeRecordedAll(parkingMoney(recorded), items.length),
      );
    } else {
      AppHaptics.refuse();
      setState(
        () => _error = l10n.pmeSomeFailed(
          items.length - failed.length,
          items.length,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final plan = monthBillPaymentPlan(widget.customer);
    final retry = _failed.isEmpty ? null : {for (final f in _failed) f.key};
    final byName = _by.isEmpty
        ? null
        : receivedByName(
            l10n,
            _by,
            widget.staff.where((s) => s.id == _by).firstOrNull?.name ?? '',
          );
    return LotSheetShell(
      title: l10n.pmeMarkAllPaid,
      subtitle: '${widget.customer.customerName} · ${widget.monthLabel}',
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error.isNotEmpty) ...[
            Text(
              [
                _error,
                for (final f in _failed) '• ${f.label} — ${f.reason}',
              ].join('\n'),
              style: const TextStyle(fontSize: 12.5, color: AppColors.errorRed),
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            key: const Key('month-end-settle'),
            label: retry == null
                ? l10n.pmeRecordTotal(parkingMoney(plan.totalCents))
                : l10n.pmeTryAgain(_failed.length),
            busy: _busy,
            busyLabel: _progress,
            tone: LotTone.good,
            onTap: _run,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.pmeSettleHint,
            style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
          ),
          const SizedBox(height: AppSpacing.md),
          for (final x in plan.items)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${x.kind == 'car' ? l10n.pmeParking : l10n.pmeActivity} · ${x.label}',
                      style: TextStyle(
                        fontSize: 13,
                        color:
                            retry != null &&
                                !retry.contains('${x.kind}:${x.id}')
                            ? AppColors.muted
                            : AppColors.ink,
                        decoration:
                            retry != null &&
                                !retry.contains('${x.kind}:${x.id}')
                            ? TextDecoration.lineThrough
                            : null,
                      ),
                    ),
                  ),
                  Text(
                    parkingMoney(x.amountCents),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          for (final x in plan.skipped)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text(
                '${l10n.pmeParking} · ${x.label} — ${l10n.pmeNotIncluded}',
                style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
              ),
            ),
          const Divider(height: 18),
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.pmeTotalToRecord,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Text(
                parkingMoney(plan.totalCents),
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            label: l10n.invPayMethod,
            value: parkingMethodLabel(l10n, _via),
            placeholder: l10n.invPayMethod,
            onTap: _busy ? () {} : _pickVia,
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: const Key('month-end-received-by'),
            label: l10n.lotReceivedBy,
            value: byName,
            placeholder: l10n.pmeWhoTookIt,
            onTap: _busy ? () {} : _pickBy,
            error: _error.isNotEmpty && _by.isEmpty
                ? l10n.pmeSayWhoReceived
                : null,
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            controller: _note,
            enabled: !_busy,
            decoration: InputDecoration(labelText: l10n.invPayNote),
          ),
        ],
      ),
    );
  }
}
