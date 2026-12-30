import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../services/arrive_by.dart';
import '../services/arrive_by_source.dart';
import '../services/eastern_clock.dart' show shopToday;
import '../services/package_asks.dart';
import '../services/package_bargain.dart';
import '../services/package_cars.dart';
import '../services/package_inside.dart' show InsideView;
import '../services/package_per_kg.dart';
import '../services/package_price_mode.dart';
import '../services/package_price_mode_source.dart';
import '../services/package_request_service.dart';
import '../services/estimate_row_price.dart';
import '../services/package_requests.dart';
import '../services/to_us_business_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/action_confirmation.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/box_size_widgets.dart';
import '../widgets/customer_language_tag.dart';
import '../widgets/day_picker.dart';
import '../widgets/package_ask_widgets.dart';
import '../widgets/package_bargain_widgets.dart';
import '../widgets/package_inside_picker.dart' show InsideStaffDetail;
import '../widgets/package_photo_ask_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/per_kg_widgets.dart';
import '../widgets/pay_now_widgets.dart';
import '../widgets/ship_mode_choice.dart' show RequestModeLabel;
import '../widgets/to_us_business_widgets.dart';
import 'request_messages_screen.dart';

/// Staff write the estimate for one request (§2 Estimates): a price per
/// piece (a barrel starts at the business's price), photos full screen, a
/// note, the History - and send it on WhatsApp, confirm on the customer's
/// behalf, or decline.
///
/// One person writes at a time: opening the screen takes the lock
/// (`startPackageEstimate`) and renews it every five minutes while it is
/// open; someone else's live lock leaves the screen read only, with a Take
/// over once it lapses. A version that moves under the editor (another
/// person sent one, the customer confirmed) asks for a refresh before
/// anything is sent.
class PackageEstimateScreen extends StatefulWidget {
  const PackageEstimateScreen({
    super.key,
    required this.businessId,
    required this.requestId,
    this.initial,
    this.service,
    this.myUid,
    this.nowMs,
    this.heartbeat = requestLockHeartbeat,
    this.onCall,
    this.canRefund,
    this.priceModes,
    this.toUsService = const FirebaseToUsBusinessService(),
    this.onOpenLink,
    this.arriveSource,
  });

  /// The saved "Arrives in about" (docs/ARRIVE_BY.md). Given, the drop-down
  /// is required before a price is sent; null (tests) leaves it optional.
  final ArriveSource? arriveSource;

  final String businessId;
  final String requestId;

  /// What the list already shows, so the screen draws at once.
  final PackageRequest? initial;
  final PackageRequestService? service;

  /// The signed-in person; read from the profile when null.
  final String? myUid;
  final int Function()? nowMs;
  final Duration heartbeat;
  final Future<void> Function(String phone)? onCall;

  /// Whether this person may refund a Pay now charge (the owner, an admin or
  /// staff who may void); read from the profile when null.
  final bool? canRefund;

  /// The business's Package price setting, which "One price for everything"
  /// starts from (docs/PRICE_CLARITY.md); off when null (tests).
  final PackagePriceModeSource? priceModes;

  /// Guinea -> USA: saves how the package reaches its receiver.
  final ToUsBusinessService toUsService;

  /// Opens the WhatsApp share link; the phone's own way when null.
  final Future<bool> Function(Uri uri)? onOpenLink;

  @override
  State<PackageEstimateScreen> createState() => _PackageEstimateScreenState();
}

enum _LockState { starting, mine, other, closed, failed }

class _PackageEstimateScreenState extends State<PackageEstimateScreen> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();
  StreamSubscription<PackageRequest?>? _sub;
  Timer? _heartbeat;
  Timer? _ticker;

  PackageRequest? _request;
  Object? _loadError;
  _LockState _lock = _LockState.starting;
  RequestLock? _otherLock;
  bool _lockLost = false;
  bool _sent = false;

  /// The version the inputs were written against.
  int _baseVersion = 0;
  bool _stale = false;
  bool _started = false;

  /// An ask child: what similar packages usually go for.
  AskUsualRange? _usual;

  final Map<String, TextEditingController> _prices = {};

  /// docs/PRICE_CLARITY.md: lines given away, a quoted line's normal price,
  /// and one price for everything.
  Set<String> _free = {};
  final Map<String, TextEditingController> _normals = {};

  /// A quoted line of several ("3 × Large box"): typed per box or for the
  /// whole line (estimate_row_price.dart).
  final Map<String, RowPriceMode> _rowModes = {};
  bool _oneTotal = false;
  bool _oneTotalTouched = false;

  /// docs/PRICE_PER_KG.md: by air, what goes on the scale is priced per kg
  /// and each device has its own price beside it.
  bool _kgOn = true;
  bool _kgLowerOn = false;
  bool _kgRemember = true;
  final _kgPrice = TextEditingController();
  final _kgFrom = TextEditingController();
  final _kgLower = TextEditingController();
  final Map<String, TextEditingController> _kgDevices = {};

  /// Each device's normal price: a discount on that device.
  final Map<String, TextEditingController> _kgNormals = {};
  String _kgError = '';

  /// "Only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md): on
  /// unless the last discount was sent without it.
  bool _forAll = true;

  /// docs/REQUEST_FIXES.md: lines the business cannot take, and why a
  /// higher price is higher.
  Set<String> _declined = {};
  String _raiseReason = '';
  final _raiseText = TextEditingController();
  final _total = TextEditingController();
  StreamSubscription<String>? _modeSub;
  final _pickupFee = TextEditingController();
  final _note = TextEditingController();

  /// "Arrives in about" and "Can it arrive by...?" (docs/ARRIVE_BY.md).
  Transit? _transit;
  CanMeet? _canMeet;
  bool _canMeetTouched = false;
  bool _transitError = false;
  bool _arriveOpened = false;
  String _scheduleDate = '';
  String _scheduleWindow = '';
  Set<String> _missing = {};
  Set<String> _invalid = {};
  Set<String> _zero = {};
  Set<String> _normalBelow = {};
  Set<String> _errors = {};
  String _busy = '';

  /// '' / 'resend' / 'refund': a Pay now action running.
  String _payBusy = '';

  // "Ask for a photo": a call running, when asking again opens, and what
  // the last ask answered.
  bool _photoAskBusy = false;
  int _photoRetryAtMs = 0;
  RequestPhotoAsked? _photoAnswer;

  bool get _canRefund {
    final given = widget.canRefund;
    if (given != null) return given;
    try {
      final auth = Provider.of<AuthProvider>(context, listen: false);
      return canRefundPayNow(
        isStaff: auth.isStaff,
        permissions: auth.businessPermissions,
      );
    } catch (_) {
      // No profile above (a widget test): the full view.
      return true;
    }
  }

  int get _now =>
      (widget.nowMs ?? () => DateTime.now().millisecondsSinceEpoch)();

  String get _myUid {
    final given = widget.myUid;
    if (given != null) return given;
    try {
      return Provider.of<AuthProvider>(context, listen: false).user?.uid ?? '';
    } catch (_) {
      return '';
    }
  }

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    if (initial != null) _adopt(initial, first: true);
    _sub = _service
        .watchRequest(widget.requestId)
        .listen(
          _onRequest,
          onError: (Object error) {
            if (!mounted) return;
            setState(() => _loadError = error);
          },
        );
    // Re-reads the clock now and then, so a lapsed lock offers Take over.
    _ticker = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && _lock == _LockState.other) setState(() {});
    });
    // "One price for everything" starts from the business's setting until a
    // person sent a price or flipped it.
    _modeSub = widget.priceModes?.watch(widget.businessId).listen((mode) {
      if (!mounted || _oneTotalTouched) return;
      setState(() => _oneTotal = mode == packagePriceModePackage);
    }, onError: (Object _) {});
  }

  @override
  void dispose() {
    _sub?.cancel();
    _modeSub?.cancel();
    _heartbeat?.cancel();
    _ticker?.cancel();
    if (_lock == _LockState.mine && !_sent) {
      // Let the next person in at once rather than in fifteen minutes.
      unawaited(
        _service
            .releaseEstimate(
              businessId: widget.businessId,
              requestId: widget.requestId,
            )
            .catchError((Object _) {}),
      );
    }
    for (final c in _prices.values) {
      c.dispose();
    }
    for (final c in _normals.values) {
      c.dispose();
    }
    _total.dispose();
    _kgPrice.dispose();
    _kgFrom.dispose();
    _kgLower.dispose();
    for (final c in [..._kgDevices.values, ..._kgNormals.values]) {
      c.dispose();
    }
    _raiseText.dispose();
    _pickupFee.dispose();
    _note.dispose();
    super.dispose();
  }

  void _onRequest(PackageRequest? request) {
    if (!mounted || request == null) return;
    final first = _request == null;
    setState(() {
      if (first) {
        _adopt(request, first: true);
      } else {
        final moved = request.version != _baseVersion;
        _request = request;
        if (_lock == _LockState.mine && moved) _stale = true;
        final lock = request.lock;
        if (_lock == _LockState.mine &&
            lock != null &&
            lock.uid != _myUid &&
            lock.isLive(_now)) {
          _lockLost = true;
          _lock = _LockState.other;
          _otherLock = lock;
          _heartbeat?.cancel();
        }
        if (_isClosed(request)) _lock = _LockState.closed;
      }
    });
    if (!_started) unawaited(_start());
  }

  /// Fills the inputs from [request]: on open, and on Refresh.
  void _adopt(PackageRequest request, {bool first = false}) {
    _request = request;
    _baseVersion = request.version;
    _stale = false;
    final prefill = estimatePrefill(request);
    for (final piece in request.pieces) {
      (_prices[piece.id] ??= TextEditingController()).text =
          prefill[piece.id] ?? '';
    }
    final estimate = request.estimate;
    final sentByPerson = estimate != null && !estimate.auto;
    _free = sentByPerson ? {...estimate.freeIds} : {};
    _declined = estimate == null ? {} : {...estimate.declinedIds};
    // A refused line was stored at $0: its field opens empty.
    for (final id in _declined) {
      _prices[id]?.text = '';
    }
    _raiseReason = '';
    _raiseText.text = '';
    _forAll = estimateForAllDefault(request);
    for (final piece in request.pieces) {
      final normal = sentByPerson ? estimate.normalCentsById[piece.id] : null;
      (_normals[piece.id] ??= TextEditingController()).text = normal == null
          ? ''
          : requestCentsToInput(normal);
    }
    // A line of several opens per box when what is saved divides evenly.
    _rowModes.clear();
    for (final piece in request.pieces) {
      final several = _several(request, piece);
      if (several <= 1) continue;
      final opened = rowDraftFromTotals([
        _prices[piece.id]!.text,
        _normals[piece.id]!.text,
      ], several);
      _rowModes[piece.id] = opened.mode;
      _prices[piece.id]!.text = opened.typed[0];
      _normals[piece.id]!.text = opened.typed[1];
    }
    if (sentByPerson) {
      _oneTotal = estimate.oneTotal && request.pieces.length > 1;
      _oneTotalTouched = true;
    }
    _total.text = sentByPerson && estimate.oneTotal
        ? requestCentsToInput(
            estimate.totalCents - (estimate.pickupFeeCents ?? 0),
          )
        : '';
    _pickupFee.text = estimate?.pickupFeeCents == null
        ? ''
        : requestCentsToInput(estimate!.pickupFeeCents!);
    _note.text = estimate?.note ?? '';
    _openArrive(request);
    // The price per kg sent before, else per kg with empty boxes (typed
    // the way every reader can read back: "12.50").
    final kg = openPerKgDraft(request, 'en');
    _kgOn = kg.on;
    _kgLowerOn = kg.lowerOn;
    _kgRemember = kg.remember;
    _kgPrice.text = kg.price;
    _kgFrom.text = kg.from;
    _kgLower.text = kg.lowerPrice;
    for (final row in perKgScope(request).deviceRows) {
      (_kgDevices[row.key] ??= TextEditingController()).text =
          kg.devices[row.key] ?? '';
      (_kgNormals[row.key] ??= TextEditingController()).text =
          kg.normals[row.key] ?? '';
    }
    _kgError = '';
    _scheduleDate =
        estimate?.pickupSchedule?.date ?? request.pickup?.date ?? '';
    _scheduleWindow =
        estimate?.pickupSchedule?.window ?? request.pickup?.window ?? '';
    _missing = {};
    _invalid = {};
    _zero = {};
    _normalBelow = {};
    _errors = {};
    if (_isClosed(request)) _lock = _LockState.closed;
  }

  /// Nothing to write: closed, a card order, or an ask that ended.
  bool _isClosed(PackageRequest request) =>
      !request.isOpen ||
      request.isCardOrder ||
      (request.ask != null &&
          !isOpenAskChild(request) &&
          !isChosenAskChild(request));

  Future<void> _start({bool takeover = false}) async {
    final request = _request;
    if (request == null) return;
    _started = true;
    if (_isClosed(request)) {
      setState(() => _lock = _LockState.closed);
      return;
    }
    try {
      final grant = await _service.startEstimate(
        businessId: widget.businessId,
        requestId: widget.requestId,
        takeover: takeover,
      );
      if (!mounted) return;
      setState(() {
        _lock = _LockState.mine;
        _lockLost = false;
        _otherLock = null;
        _usual = grant.usualRange;
        // The price remembered for this route, unless one was sent or
        // typed.
        final saved = grant.perKgPrice;
        if (saved != null && _kgPrice.text.trim().isEmpty) {
          final draft = _kgDraft.withPrice(saved, 'en');
          _kgPrice.text = draft.price;
          _kgLowerOn = draft.lowerOn;
          _kgFrom.text = draft.from;
          _kgLower.text = draft.lowerPrice;
        }
        if (grant.version != _baseVersion) _stale = true;
      });
      _heartbeat?.cancel();
      _heartbeat = Timer.periodic(widget.heartbeat, (_) => _renew());
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      final refusal = failure.refusal;
      setState(() {
        if (refusal.has('estimate_locked')) {
          _lock = _LockState.other;
          _otherLock = RequestLock(
            uid: '',
            name: refusal.lockedByName,
            untilMs: refusal.untilMs ?? 0,
          );
        } else if (refusal.has('request_closed') || refusal.has('card_order')) {
          _lock = _LockState.closed;
        } else {
          _lock = _LockState.failed;
          _errors = {...refusal.reasons};
        }
      });
      if (_lock == _LockState.failed) {
        showErrorSnackBar(
          context,
          requestRefusalText(AppLocalizations.of(context)!, refusal),
        );
      }
    }
  }

  Future<void> _renew() async {
    if (_lock != _LockState.mine) return;
    try {
      await _service.startEstimate(
        businessId: widget.businessId,
        requestId: widget.requestId,
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      if (failure.refusal.has('estimate_locked')) {
        setState(() {
          _lock = _LockState.other;
          _lockLost = true;
          _otherLock = RequestLock(
            uid: '',
            name: failure.refusal.lockedByName,
            untilMs: failure.refusal.untilMs ?? 0,
          );
        });
        _heartbeat?.cancel();
      }
    } catch (_) {
      // Offline for a moment: the next beat tries again.
    }
  }

  Future<void> _takeOver() async {
    if (_busy.isNotEmpty) return;
    setState(() => _busy = 'takeover');
    try {
      await _start(takeover: true);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  void _refresh() {
    final request = _request;
    if (request == null) return;
    setState(() => _adopt(request));
  }

  Future<void> _pickScheduleDay() async {
    final today = requestToday(DateTime.fromMillisecondsSinceEpoch(_now));
    final picked = await pickCalendarDay(
      context,
      initial: requestDayFromKey(_scheduleDate) ?? today,
      first: today,
      last: requestLastPlannedDay(today),
    );
    if (picked == null || !mounted) return;
    setState(() => _scheduleDate = requestDayKey(picked));
  }

  /// How many boxes a line the business prices itself holds (1 for any
  /// other line).
  int _several(PackageRequest request, RequestPiece piece) =>
      quotedRowQuantity(piece, requestListCents(request, piece));

  /// What is typed in [fields], as whole-line totals: a per-box price times
  /// its count. The check, the total and the payload all read these.
  Map<String, String> _lineTotals(
    PackageRequest request,
    Map<String, TextEditingController> fields,
  ) {
    final several = {
      for (final piece in request.pieces) piece.id: _several(request, piece),
    };
    return {
      for (final e in fields.entries)
        e.key: rowTotalText(
          e.value.text,
          _rowModes[e.key] ?? RowPriceMode.each,
          several[e.key] ?? 1,
        ),
    };
  }

  /// The pieces a price per kg can cover (none when it cannot be given).
  PerKgScope _kgScope(PackageRequest request) =>
      perKgScope(request, declined: _declined);

  /// The price per kg is offered and chosen.
  bool _kgActive(PackageRequest request) => _kgOn && _kgScope(request).offered;

  /// The boxes as they stand.
  PerKgDraft get _kgDraft => PerKgDraft(
    on: _kgOn,
    price: _kgPrice.text,
    lowerOn: _kgLowerOn,
    from: _kgFrom.text,
    lowerPrice: _kgLower.text,
    devices: {for (final e in _kgDevices.entries) e.key: e.value.text},
    normals: {for (final e in _kgNormals.entries) e.key: e.value.text},
    remember: _kgRemember,
  );

  /// The price per kg as typed, with its first problem.
  ({PerKgOffer? perKg, String error})? _kgRead(PackageRequest request) =>
      _kgActive(request) ? readPerKgDraft(_kgDraft, _kgScope(request)) : null;

  /// The total the estimate would have: with a price per kg, the kilos
  /// (for the customer's weight, else 10 kg), the devices and the rest.
  int? _formTotal(PackageRequest request, EstimateCheck check) {
    if (!_kgActive(request)) return check.ok ? check.totalCents : null;
    final perKg = _kgRead(request)?.perKg;
    if (perKg == null || !check.ok) return null;
    return perKgFormTotal(perKg, check.totalCents);
  }

  /// What is typed, checked as the server will (docs/PRICE_CLARITY.md).
  EstimateCheck _check(PackageRequest request) => checkEstimate(
    request: request,
    inputs: _lineTotals(request, _prices),
    pickupFee: _pickupFee.text,
    note: _note.text,
    scheduleDate: _scheduleDate,
    scheduleWindow: _scheduleWindow,
    now: DateTime.fromMillisecondsSinceEpoch(_now),
    freeIds: _free,
    normalInputs: _lineTotals(request, _normals),
    oneTotal: _oneTotal && request.pieces.length > 1,
    totalInput: _total.text,
    declinedIds: _declined,
    perKgIds: _kgActive(request) ? _kgScope(request).coveredIds : const {},
  );

  /// The new total is above the last one sent: it needs a reason. A price
  /// per kg against one price is another kind of offer, not a raise; two
  /// prices per kg compare at every weight (the server's raiseDecision).
  bool _raising(PackageRequest request, EstimateCheck check) {
    if (!check.ok) return false;
    final last = storedPerKg(request);
    if (!_kgActive(request)) {
      return last == null &&
          estimateIsRaise(
            request: request,
            newTotalCents: check.totalCents,
            declinedIds: _declined,
          );
    }
    final now = _kgRead(request)?.perKg;
    final total = _formTotal(request, check);
    final lastTotal = request.estimate?.totalCents ?? 0;
    if (last == null || now == null || total == null || lastTotal <= 0) {
      return false;
    }
    return !perKgNeverHigher(
      before: last,
      beforeTotalCents: lastTotal,
      after: now,
      afterTotalCents: total,
    );
  }

  EstimateRaise get _raise =>
      EstimateRaise(reason: _raiseReason, text: _raiseText.text);

  String _arriveMode(PackageRequest r) => r.travelsByAir ? 'air' : 'sea';

  DateTime get _today => dayOnly(shopToday(DateTime.now()));

  /// The last price's choice, else the business's saved default for this
  /// country and mode; "Can it arrive" starts from the math.
  void _openArrive(PackageRequest request) {
    if (_arriveOpened) return;
    _arriveOpened = true;
    final mode = _arriveMode(request);
    _canMeetTouched = request.canMeet != null;
    _canMeet = request.canMeet;
    _transit = snapToOption(request.transit, mode);
    if (_transit != null) {
      _guessCanMeet();
      return;
    }
    final source = widget.arriveSource;
    if (source == null) return;
    final key = transitDefaultKey(
      request.toUsBiz != null ? 'US' : request.destinationCountryId,
      mode,
    );
    source
        .defaultFor(widget.businessId, key)
        .then((saved) {
          final snapped = snapToOption(saved, mode);
          if (!mounted || _transit != null || snapped == null) return;
          setState(() {
            _transit = snapped;
            _guessCanMeet();
          });
        })
        .catchError((Object _) {});
  }

  /// Yes / Maybe / Too late from the math, until the business picks.
  void _guessCanMeet() {
    final request = _request;
    final needed = request?.neededBy;
    final transit = _transit;
    if (request == null || needed == null || transit == null) return;
    if (_canMeetTouched) return;
    _canMeet = canMeet(
      start: arriveStart(request),
      transit: transit,
      needed: needed.date,
    );
  }

  DateTime arriveStart(PackageRequest request) =>
      arrivalStart(plannedDate: request.plannedDate, today: _today);

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty || _lock != _LockState.mine) return;
    if (_stale) return;
    final kg = _kgRead(request);
    if (kg != null && kg.error.isNotEmpty) {
      AppHaptics.refuse();
      setState(() => _kgError = kg.error);
      showErrorSnackBar(
        context,
        perKgErrorText(l10n, kg.error) ?? l10n.prqErrGeneric,
      );
      return;
    }
    if (widget.arriveSource != null && _transit == null) {
      AppHaptics.refuse();
      setState(() => _transitError = true);
      showErrorSnackBar(context, l10n.abArrivesRequired);
      return;
    }
    final check = _check(request);
    if (!check.ok) {
      AppHaptics.refuse();
      setState(() {
        _missing = check.missing;
        _invalid = check.invalid;
        _zero = check.zero;
        _normalBelow = check.normalBelow;
        _errors = check.reasons.toSet();
      });
      final words = _clarityRefusalText(l10n, check.reasons);
      if (words != null) showErrorSnackBar(context, words);
      return;
    }
    // A higher price says why (docs/REQUEST_FIXES.md §2).
    final raising = _raising(request, check);
    final raiseProblem = raising ? estimateRaiseProblem(_raise) : null;
    if (raiseProblem != null) {
      AppHaptics.refuse();
      setState(() => _errors = {raiseProblem});
      showErrorSnackBar(
        context,
        _clarityRefusalText(l10n, [raiseProblem]) ?? l10n.prqErrGeneric,
      );
      return;
    }
    final schedule = request.isCollect && _scheduleDate.isNotEmpty
        ? RequestSchedule(date: _scheduleDate, window: _scheduleWindow)
        : null;
    setState(() {
      _busy = 'send';
      _errors = {};
      _missing = {};
      _invalid = {};
      _zero = {};
      _normalBelow = {};
      _kgError = '';
    });
    try {
      final sent = await _service.sendEstimate(
        sendEstimatePayload(
          businessId: widget.businessId,
          request: request,
          baseVersion: _baseVersion,
          check: check,
          note: _note.text,
          pickupSchedule: schedule,
          // The tick only shows (and counts) when a discount is shown; the
          // server keeps it only then too.
          forAll: _forAll && estimateDiscountPreview(request, check) != null,
          raise: raising ? _raise : null,
          transit: _transit,
          canMeet: request.neededBy == null ? null : _canMeet,
          perKg: kg?.perKg == null
              ? null
              : perKgPayload(kg!.perKg!, remember: _kgRemember),
        ),
      );
      if (!mounted) return;
      _sent = true;
      _lock = _LockState.starting;
      _heartbeat?.cancel();
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        sent.reconfirmRequired
            ? l10n.prqEstimateReconfirm
            : sent.priceDropped
            ? l10n.prqEstimatePriceDropped
            : l10n.prqEstimateSentDone,
      );
      Navigator.of(context).maybePop();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// The business answers a customer's "better price" ask
  /// (docs/ASK_DISCOUNT.md): yes, a counter price, or "my best price". The
  /// request document then carries the answer and the new total.
  Future<void> _answerBargain(String answer, int? cents) async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    setState(() => _busy = 'bargain');
    try {
      await _service.answerBetterPrice(
        answerBetterPricePayload(
          businessId: widget.businessId,
          requestId: request.id,
          answer: answer,
          cents: cents,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.brgAnswerSent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  void _onRefusal(RequestRefusal refusal) {
    final l10n = AppLocalizations.of(context)!;
    setState(() {
      if (refusal.has('estimate_stale') || refusal.has('estimate_changed')) {
        _stale = true;
      } else if (refusal.has('estimate_locked')) {
        _lock = _LockState.other;
        _lockLost = true;
        _otherLock = RequestLock(
          uid: '',
          name: refusal.lockedByName,
          untilMs: refusal.untilMs ?? 0,
        );
        _heartbeat?.cancel();
      } else if (refusal.has('request_closed') ||
          refusal.has('card_order') ||
          refusal.has('ask_closed')) {
        _lock = _LockState.closed;
      }
      _errors = {...refusal.reasons};
      _kgError = refusal.reasons.firstWhere(
        (code) => code.startsWith('per_kg_'),
        orElse: () => '',
      );
    });
    showErrorSnackBar(
      context,
      _clarityRefusalText(l10n, refusal.reasons) ??
          requestRefusalText(l10n, refusal),
    );
  }

  /// The price-clarity refusals (docs/PRICE_CLARITY.md), in words.
  String? _clarityRefusalText(AppLocalizations l10n, Iterable<String> codes) {
    for (final code in codes) {
      final words = perKgErrorText(l10n, code);
      if (words != null) return words;
    }
    if (codes.contains('estimate_all_declined')) return l10n.rfxNoneTaken;
    if (codes.contains('decline_after_agreed')) {
      return l10n.rfxDeclineAfterAgreed;
    }
    if (codes.contains('raise_reason_required')) {
      return l10n.rfxRaiseErrRequired;
    }
    if (codes.contains('raise_reason_invalid')) return l10n.rfxRaiseErrInvalid;
    if (codes.contains('piece_price_required')) return l10n.pclErrPieceRequired;
    if (codes.contains('total_required')) return l10n.pclErrTotalRequired;
    if (codes.contains('normal_price_below')) return l10n.pclErrNormalBelow;
    return null;
  }

  Future<void> _agreedByPhone() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final ok = await confirmMajorAction(
      context,
      title: l10n.prqAgreedByPhoneTitle,
      message: l10n.prqAgreedByPhoneMessage(
        request.version,
        formatRequestCents(request.totalCents ?? 0),
      ),
      confirmLabel: l10n.prqAgreedByPhone,
      icon: Icons.phone_in_talk_outlined,
    );
    if (!ok || !mounted) return;
    setState(() => _busy = 'phone');
    try {
      await _service.confirmByPhone(
        businessId: widget.businessId,
        requestId: request.id,
        version: request.version,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqAgreedDone);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _decline() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final asking = isOpenAskChild(request);
    final reason = await askRequestReason(
      context,
      title: asking ? l10n.askNotForUsTitle : l10n.prqDeclineTitle,
      message: asking ? l10n.askNotForUsMessage : l10n.prqDeclineMessage,
      confirmLabel: asking ? l10n.askNotForUs : l10n.prqDecline,
      required: !asking,
    );
    if (reason == null || !mounted) return;
    setState(() => _busy = 'decline');
    try {
      await _service.decline(
        businessId: widget.businessId,
        requestId: request.id,
        reason: reason,
      );
      if (!mounted) return;
      _sent = true;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqDeclined);
      Navigator.of(context).maybePop();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _askQuestion() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final text = await askCustomerQuestion(context);
    if (text == null || text.trim().isEmpty || !mounted) return;
    setState(() => _busy = 'question');
    try {
      await _service.askQuestion(
        askQuestionPayload(
          businessId: widget.businessId,
          requestId: request.id,
          text: text,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.askQuestionSentDone);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Ask about this item" (docs/REQUEST_FIXES.md §1): ready questions to
  /// tap, optional words. The answer comes back on the line.
  Future<void> _askAboutItem(RequestPiece piece) async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final asked = await askAboutRequestItem(
      context,
      itemName: piece.description.isNotEmpty
          ? piece.description
          : requestPieceKindLabel(l10n, piece.kind),
    );
    if (asked == null || !mounted) return;
    setState(() => _busy = 'question');
    try {
      await _service.askQuestion(
        itemQuestionPayload(
          businessId: widget.businessId,
          requestId: request.id,
          pieceId: piece.id,
          asks: asked.asks,
          text: asked.text,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.rfxQuestionSent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Ask for a photo": a note (optional, 200 characters), then the ask.
  /// The estimate can still be sent without it.
  Future<void> _askForPhoto() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _photoAskBusy) return;
    final note = await askRequestReason(
      context,
      title: l10n.prqAskPhotoTitle,
      message: l10n.prqAskPhotoLead,
      confirmLabel: l10n.prqAskPhotoSend,
      required: false,
      destructive: false,
      maxLength: 200,
      label: l10n.prqAskPhotoNoteField,
    );
    if (note == null || !mounted) return;
    setState(() => _photoAskBusy = true);
    try {
      final answer = await _service.askForPhoto(
        businessId: widget.businessId,
        requestId: widget.requestId,
        note: note,
      );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() {
        _photoAnswer = answer;
        if (answer.retryAtMs > 0) _photoRetryAtMs = answer.retryAtMs;
      });
      showSuccessSnackBar(
        context,
        answer.whatsappSent
            ? l10n.prqAskPhotoSentWhatsapp
            : l10n.prqAskPhotoNotSent,
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      final retryAt = failure.refusal.retryAtMs;
      if (retryAt != null && retryAt > 0) {
        setState(() => _photoRetryAtMs = retryAt);
      }
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _photoAskBusy = false);
    }
  }

  Future<void> _resendLink() async {
    final l10n = AppLocalizations.of(context)!;
    if (_payBusy.isNotEmpty) return;
    setState(() => _payBusy = 'resend');
    try {
      await _service.payResend(
        businessId: widget.businessId,
        requestId: widget.requestId,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.payNowResent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _payBusy = '');
    }
  }

  Future<void> _refund(int suggestedCents) async {
    final l10n = AppLocalizations.of(context)!;
    final payNow = _request?.payNow;
    final max = payNowRefundableCents(payNow);
    if (_payBusy.isNotEmpty || max <= 0) return;
    final choice = await showPayNowRefundDialog(
      context,
      maxCents: max,
      suggestedCents: suggestedCents,
    );
    if (choice == null || !mounted) return;
    setState(() => _payBusy = 'refund');
    try {
      await _service.payRefund(
        businessId: widget.businessId,
        requestId: widget.requestId,
        amountCents: choice.cents,
        reason: choice.reason,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        l10n.payNowRefundDone(formatRequestCents(choice.cents)),
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _payBusy = '');
    }
  }

  Future<void> _call(String phone) async {
    final call = widget.onCall;
    if (call != null) return call(phone);
    await launchUrl(Uri(scheme: 'tel', path: phone));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(
            title: request == null || request.code.isEmpty
                ? l10n.prqEstimateTitle
                : l10n.prqDetailTitle(request.code),
            subtitle: request != null && request.ask != null
                ? null
                : request?.senderName,
            // How it travels, as big as the code beside it.
            trailing: request == null
                ? null
                : RequestModeLabel(air: request.travelsByAir, fontSize: 18),
          ),
          Expanded(
            child: request == null
                ? (_loadError != null
                      ? Center(
                          child: RequestLoadFailed(
                            message: requestErrorText(l10n, _loadError!),
                            onRetry: () {
                              _sub?.cancel();
                              setState(() => _loadError = null);
                              _sub = _service
                                  .watchRequest(widget.requestId)
                                  .listen(
                                    _onRequest,
                                    onError: (Object e) {
                                      if (mounted) {
                                        setState(() => _loadError = e);
                                      }
                                    },
                                  );
                            },
                          ),
                        )
                      : const Center(child: CircularProgressIndicator()))
                : _content(l10n, request),
          ),
        ],
      ),
    );
  }

  Widget _content(AppLocalizations l10n, PackageRequest request) {
    final locale = dateLocaleOf(context);
    final editing = _lock == _LockState.mine && !_stale;
    final other = _otherLock;
    final lapsed = other != null && !other.isLive(_now);
    final kgScope = _kgScope(request);
    final kgActive = _kgActive(request);
    final oneTotal = _oneTotal && request.pieces.length > 1 && !kgActive;
    return ListView(
      key: const Key('estimate-screen'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      children: [
        if (_lock == _LockState.mine)
          RequestBanner(
            key: const Key('estimate-lock-mine'),
            text: l10n.prqLockMine,
            icon: Icons.edit_note,
          ),
        if (_lock == _LockState.other && other != null)
          RequestBanner(
            key: const Key('estimate-lock-other'),
            text: lapsed
                ? l10n.prqLockLapsed(other.name)
                : [
                    if (_lockLost) l10n.prqLockLost,
                    l10n.prqLockOther(
                      other.name,
                      displayTime(
                        DateTime.fromMillisecondsSinceEpoch(other.untilMs),
                        locale,
                      ),
                    ),
                  ].join(' '),
            icon: Icons.lock_outline,
            color: AppColors.warn,
            action: lapsed
                ? FilledButton(
                    key: const Key('estimate-take-over'),
                    onPressed: _busy.isEmpty ? _takeOver : null,
                    child: Text(l10n.prqTakeOver),
                  )
                : null,
          ),
        if (_lock == _LockState.closed)
          RequestBanner(
            key: const Key('estimate-closed'),
            text: request.isCardOrder && request.isOpen
                ? l10n.prqErrCardOrder
                : l10n.prqClosed,
            icon: Icons.lock_outline,
            color: AppColors.muted,
          ),
        if (_stale && _lock == _LockState.mine)
          RequestBanner(
            key: const Key('estimate-stale'),
            text: l10n.prqStaleBanner,
            icon: Icons.update,
            color: AppColors.warn,
            action: OutlinedButton(
              key: const Key('estimate-refresh'),
              onPressed: _refresh,
              child: Text(l10n.prqRefresh),
            ),
          ),
        if (request.ask != null && !isChosenAskChild(request)) ...[
          _AskFacts(request: request, locale: locale),
          if (isOpenAskChild(request) && _usual != null)
            _UsualBox(usual: _usual!),
          // Questions about one item show on that item's line.
          if (isOpenAskChild(request) &&
              request.ask!.questions.any((q) => q.pieceId.isEmpty))
            AskQuestionsBlock(
              questions: [
                for (final q in request.ask!.questions)
                  if (q.pieceId.isEmpty) q,
              ],
              languageCode: locale,
            ),
        ] else
          _CustomerFacts(request: request, locale: locale, onCall: _call),
        // Guinea -> USA: picked up or mailed on, and the drop-off address
        // to share (docs/GUINEA_TO_USA.md section 9.3).
        ToUsBizStaffCard(
          businessId: widget.businessId,
          request: request,
          service: widget.toUsService,
          openLink: widget.onOpenLink ?? openToUsWhatsApp,
        ),
        if (!isOpenAskChild(request))
          StaffPhotoAskCard(
            request: request,
            locale: locale,
            nowMs: _now,
            busy: _photoAskBusy,
            retryAtMs: _photoRetryAtMs,
            answer: _photoAnswer,
            onAsk: _askForPhoto,
          ),
        if (request.ask != null &&
            !isOpenAskChild(request) &&
            !isChosenAskChild(request))
          AskOutcomeCard(request: request),
        if (request.bargain.bargain != null && request.totalCents != null)
          BargainBusinessCard(
            bargain: request.bargain.bargain,
            totalCents: request.totalCents!,
            busy: _busy.isNotEmpty,
            onAnswer: _answerBargain,
          ),
        // Voice and typed messages with the customer (docs/REQUEST_VOICE.md).
        if (request.messages.showsTalk)
          RequestTalkButton(
            forBusiness: true,
            unread: request.messages.unreadForBusiness,
            onTap: () => openRequestMessages(
              context,
              requestId: request.id,
              asCustomer: false,
              businessId: widget.businessId,
              customerLanguage: request.customerLanguage,
              service: _service,
            ),
          ),
        BusinessPayNowSection(
          request: request,
          canRefund: _canRefund,
          busy: _payBusy,
          onResend: _resendLink,
          onRefund: _refund,
        ),
        RequestSectionTitle(l10n.prqPiecesFromCustomer),
        // docs/PRICE_PER_KG.md: by air, a price per kg or one price.
        if (kgScope.offered)
          PerKgModeSwitch(
            perKg: _kgOn,
            enabled: editing && _busy.isEmpty,
            onChanged: (on) => setState(() {
              _kgOn = on;
              _kgError = '';
            }),
          ),
        if (request.pieces.length > 1 && !kgActive)
          _OneTotalSwitch(
            value: _oneTotal,
            enabled: editing && _busy.isEmpty,
            onChanged: (on) => setState(() {
              _oneTotal = on;
              _oneTotalTouched = true;
              _errors = {..._errors}..remove('total_required');
            }),
          ),
        for (final piece in request.pieces)
          _PiecePriceRow(
            piece: piece,
            controller: _prices[piece.id] ??= TextEditingController(),
            enabled: editing && _busy.isEmpty,
            service: _service,
            declined: _declined.contains(piece.id),
            onDeclined:
                editing && _busy.isEmpty && requestMayDeclineLines(request)
                ? (on) => setState(() {
                    _declined = {..._declined};
                    on ? _declined.add(piece.id) : _declined.remove(piece.id);
                    _missing = {..._missing}..remove(piece.id);
                    _zero = {..._zero}..remove(piece.id);
                    _invalid = {..._invalid}..remove(piece.id);
                    _errors = {..._errors}..remove('estimate_all_declined');
                  })
                : null,
            questions: requestQuestionsAbout(request, piece.id),
            languageCode: locale,
            onAsk:
                _busy.isEmpty &&
                    requestMayAskAbout(
                      request,
                      piece.id,
                      limit: askQuestionsPerBusiness,
                    )
                ? () => _askAboutItem(piece)
                : null,
            listCents: requestListCents(request, piece),
            oneTotal: oneTotal,
            perKgTag: kgActive && kgScope.coveredIds.contains(piece.id)
                ? (kgScope.weighedIds.contains(piece.id)
                      ? l10n.kgPricedByWeight
                      : l10n.kgPricedBelow)
                : null,
            several: _several(request, piece),
            mode: _rowModes[piece.id] ?? RowPriceMode.each,
            onMode: (mode) => setState(() => _rowModes[piece.id] = mode),
            free: _free.contains(piece.id),
            onFree: (on) => setState(() {
              _free = {..._free};
              on ? _free.add(piece.id) : _free.remove(piece.id);
              _zero = {..._zero}..remove(piece.id);
              _missing = {..._missing}..remove(piece.id);
            }),
            normalController: _normals[piece.id] ??= TextEditingController(),
            normalError: _normalBelow.contains(piece.id)
                ? l10n.pclErrNormalBelow
                : _invalid.contains('normal:${piece.id}')
                ? l10n.prqPriceInvalid
                : null,
            error: _missing.contains(piece.id) || _zero.contains(piece.id)
                ? (_zero.contains(piece.id)
                      ? l10n.pclErrPieceRequired
                      : l10n.prqPriceRequired)
                : _invalid.contains(piece.id)
                ? l10n.prqPriceInvalid
                : null,
          ),
        if (_declined.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Text(
              _declined.length >= request.pieces.length
                  ? l10n.rfxNoneTaken
                  : l10n.rfxTakenOf(
                      request.pieces.length - _declined.length,
                      request.pieces.length,
                    ),
              key: const Key('estimate-taken'),
              style: TextStyle(
                fontSize: 13,
                height: 1.3,
                fontWeight: _declined.length >= request.pieces.length
                    ? FontWeight.w600
                    : FontWeight.w400,
                color: _declined.length >= request.pieces.length
                    ? AppColors.errorRed
                    : AppColors.muted,
              ),
            ),
          ),
        if (kgActive)
          PerKgEditor(
            scope: kgScope,
            price: _kgPrice,
            from: _kgFrom,
            lowerPrice: _kgLower,
            devices: {
              for (final row in kgScope.deviceRows)
                row.key: _kgDevices[row.key] ??= TextEditingController(),
            },
            normals: {
              for (final row in kgScope.deviceRows)
                row.key: _kgNormals[row.key] ??= TextEditingController(),
            },
            lowerOn: _kgLowerOn,
            remember: _kgRemember,
            enabled: editing && _busy.isEmpty,
            draft: () => _kgDraft,
            onLowerOn: (on) => setState(() {
              _kgLowerOn = on;
              _kgError = '';
            }),
            onRemember: (on) => setState(() => _kgRemember = on),
            error: _kgError.isEmpty ? null : perKgErrorText(l10n, _kgError),
          ),
        if (kgActive)
          ListenableBuilder(
            listenable: Listenable.merge([
              _kgPrice,
              _kgFrom,
              _kgLower,
              ..._kgDevices.values,
              ..._prices.values,
              _pickupFee,
            ]),
            builder: (context, _) {
              final check = _check(request);
              final unknown = kgScope.tenths == null;
              // While nobody knows the weight and nothing else is priced,
              // the example above already says it.
              if (unknown && check.ok && check.totalCents == 0) {
                return const SizedBox.shrink();
              }
              final total = _formTotal(request, check);
              return Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        unknown
                            ? l10n.kgTotalIf(
                                kgText(
                                  perKgExampleTenths,
                                  Localizations.localeOf(context).languageCode,
                                ),
                              )
                            : l10n.kgEstimatedTotal,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                    Text(
                      total == null ? '—' : formatRequestCents(total),
                      key: const Key('per-kg-form-total'),
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: AppColors.cobaltDeep,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        if (oneTotal && _declined.length < request.pieces.length)
          _TotalRow(
            controller: _total,
            enabled: editing && _busy.isEmpty,
            error:
                _errors.contains('total_required') || _missing.contains('total')
                ? l10n.pclErrTotalRequired
                : _invalid.contains('total')
                ? l10n.prqPriceInvalid
                : null,
          ),
        ListenableBuilder(
          listenable: Listenable.merge([
            _total,
            ..._prices.values,
            ..._normals.values,
          ]),
          builder: (context, _) {
            final preview = estimateDiscountPreview(request, _check(request));
            if (preview == null) return const SizedBox.shrink();
            return Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.pclPreviewDiscount(
                      formatRequestCents(preview.normalCents),
                      formatRequestCents(preview.itemsCents),
                      formatRequestCents(preview.savedCents),
                    ),
                    key: const Key('estimate-discount-preview'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.sage,
                    ),
                  ),
                  // Only when there is a discount: a tick that sends
                  // `forAll`, on by default (docs/DISCOUNT_FOR_EVERYTHING.md).
                  CheckboxListTile(
                    key: const Key('estimate-for-all'),
                    value: _forAll,
                    onChanged: editing && _busy.isEmpty
                        ? (on) => setState(() => _forAll = on ?? false)
                        : null,
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    title: Text(
                      l10n.dfeOnlyIfAll,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                    subtitle: Text(
                      l10n.dfeOnlyIfAllHint,
                      style: const TextStyle(
                        fontSize: 12.5,
                        height: 1.3,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
        if (request.isCollect) ...[
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const Key('estimate-pickup-fee'),
            controller: _pickupFee,
            enabled: editing && _busy.isEmpty,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
            ],
            decoration: InputDecoration(
              labelText: l10n.prqPickupFeeField,
              prefixText: r'$ ',
              errorText: _errors.contains('pickup_fee_invalid')
                  ? l10n.prqErrPickupFee
                  : null,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          OutlinedButton.icon(
            key: const Key('estimate-schedule-day'),
            onPressed: editing ? _pickScheduleDay : null,
            icon: const Icon(Icons.event_outlined, size: 18),
            label: Text(
              _scheduleDate.isEmpty
                  ? l10n.prqPickupScheduleDay
                  : _scheduleWindow.isEmpty
                  ? requestDayText(_scheduleDate, locale)
                  : l10n.prqDayWindow(
                      requestDayText(_scheduleDate, locale),
                      requestWindowLabel(l10n, _scheduleWindow),
                    ),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: 6,
            children: [
              for (final w in requestPickupWindows)
                ChoiceChip(
                  key: Key('estimate-window:$w'),
                  label: Text(requestWindowLabel(l10n, w)),
                  selected: _scheduleWindow == w,
                  onSelected: editing
                      ? (_) => setState(() => _scheduleWindow = w)
                      : null,
                ),
            ],
          ),
          if (_errors.contains('pickup_schedule_invalid'))
            Padding(
              key: const Key('estimate-schedule-error'),
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.prqErrPickupSchedule,
                style: const TextStyle(fontSize: 12, color: AppColors.errorRed),
              ),
            ),
        ],
        if (editing)
          ListenableBuilder(
            listenable: Listenable.merge([
              _total,
              _pickupFee,
              ..._prices.values,
              _kgPrice,
              _kgFrom,
              _kgLower,
              ..._kgDevices.values,
            ]),
            builder: (context, _) {
              final check = _check(request);
              if (!_raising(request, check)) return const SizedBox.shrink();
              final last = storedPerKg(request);
              return _RaiseBox(
                // Per kg, the last price is its price per kg, not a total
                // for an example weight.
                lastTotal: last != null && last.tenths == null
                    ? perKgShortText(
                        l10n,
                        last,
                        Localizations.localeOf(context).languageCode,
                      )
                    : formatRequestCents(request.estimate!.totalCents),
                reason: _raiseReason,
                text: _raiseText,
                enabled: _busy.isEmpty,
                error: _errors.contains('raise_reason_required')
                    ? l10n.rfxRaiseErrRequired
                    : _errors.contains('raise_reason_invalid')
                    ? l10n.rfxRaiseErrInvalid
                    : null,
                onReason: (value) => setState(() {
                  _raiseReason = value;
                  _errors = {..._errors}
                    ..remove('raise_reason_required')
                    ..remove('raise_reason_invalid');
                }),
              );
            },
          ),
        const SizedBox(height: AppSpacing.md),
        if (request.isOpen && !request.isCardOrder)
          ArriveInAboutField(
            mode: _arriveMode(request),
            transit: _transit,
            today: _today,
            neededBy: request.neededBy,
            canMeetValue: _canMeet,
            enabled: editing && _busy.isEmpty,
            showError: _transitError,
            onTransit: (t) => setState(() {
              _transit = t;
              _transitError = false;
              _guessCanMeet();
            }),
            onCanMeet: (c) => setState(() {
              _canMeet = c;
              _canMeetTouched = true;
            }),
          ),
        const SizedBox(height: AppSpacing.md),
        TextField(
          key: const Key('estimate-note'),
          controller: _note,
          enabled: editing && _busy.isEmpty,
          maxLength: requestMaxNote,
          minLines: 1,
          maxLines: 3,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(
            labelText: l10n.prqNoteToCustomer,
            counterText: '',
            errorText: _errors.contains('text_too_long')
                ? l10n.prqErrTextTooLong
                : null,
          ),
        ),
        if (_errors.contains('estimate_piece_missing'))
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.prqErrPieceMissing,
              style: const TextStyle(fontSize: 12, color: AppColors.errorRed),
            ),
          ),
        const SizedBox(height: AppSpacing.lg),
        if (request.isOpen && !request.isCardOrder)
          RequestPrimaryButton(
            key: const Key('estimate-send'),
            label: isOpenAskChild(request)
                ? (askListPriceSent(request) || request.estimate != null
                      ? l10n.askChangeMyPrice
                      : l10n.askSendPrice)
                : l10n.prqSendEstimate,
            busyLabel: l10n.prqSending,
            busy: _busy == 'send',
            onTap: editing && _busy.isEmpty ? _send : null,
          ),
        if (isOpenAskChild(request)) ...[
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Text(
              '${l10n.askNeverSee} ${l10n.askHeld48} ${l10n.rfxCorrectNote}',
              key: const Key('ask-private-note'),
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.3,
                color: AppColors.muted,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: OutlinedButton.icon(
              key: const Key('ask-ask-question'),
              onPressed:
                  _busy.isEmpty &&
                      request.ask!.questions.length < askQuestionsPerBusiness
                  ? _askQuestion
                  : null,
              icon: const Icon(Icons.chat_bubble_outline, size: 18),
              label: Text(l10n.askAskQuestion),
            ),
          ),
        ],
        if (request.status == requestStatusEstimateSent &&
            request.estimate != null &&
            !isOpenAskChild(request) &&
            !request.contactSealed)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: OutlinedButton.icon(
              key: const Key('estimate-agreed-by-phone'),
              onPressed: _busy.isEmpty ? _agreedByPhone : null,
              icon: _busy == 'phone'
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.phone_in_talk_outlined, size: 18),
              label: Text(l10n.prqAgreedByPhone),
            ),
          ),
        if ((request.status == requestStatusNew ||
                request.status == requestStatusEstimateSent) &&
            !request.isCardOrder)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: TextButton(
              key: const Key('estimate-decline'),
              style: TextButton.styleFrom(foregroundColor: AppColors.errorRed),
              onPressed: _busy.isEmpty ? _decline : null,
              child: _busy == 'decline'
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(
                      isOpenAskChild(request)
                          ? l10n.askNotForUs
                          : l10n.prqDecline,
                    ),
            ),
          ),
        RequestSectionTitle(l10n.lotHistory),
        _History(request: request, locale: locale),
      ],
    );
  }
}

/// An ask child: the area, who it is open to, never a name or a number.
class _AskFacts extends StatelessWidget {
  const _AskFacts({required this.request, required this.locale});

  final PackageRequest request;
  final String locale;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // On an ask the day is asked once the customer has chosen: no day yet
    // is the normal case, not something to flag.
    final when = request.isCollect && request.handoffDay.isNotEmpty
        ? l10n.prqCollectOn(
            requestDayText(request.handoffDay, locale),
            requestWindowLabel(l10n, request.handoffWindow),
          )
        : '';
    return RequestCard(
      key: const Key('ask-facts'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  request.isCollect ? l10n.prqBizCollect : l10n.prqBizBringIn,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              // A closed ask says how it ended in its own card below:
              // "Customer said no" beside it would say something else.
              if (isOpenAskChild(request))
                RequestStatusPill(status: request.status),
            ],
          ),
          if (when.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                when,
                key: const Key('estimate-when'),
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          const SizedBox(height: 6),
          AskOpenBlock(request: request),
        ],
      ),
    );
  }
}

/// "Similar packages go for $40 to $65" for a business writing an ask price.
class _UsualBox extends StatelessWidget {
  const _UsualBox({required this.usual});

  final AskUsualRange usual;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('ask-usual-box'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.parchment,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.askUsualTitle,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.askUsualRange(
              formatRequestCents(usual.lowCents),
              formatRequestCents(usual.highCents),
            ),
            key: const Key('ask-usual-range'),
            style: const TextStyle(fontSize: 14, color: AppColors.ink),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.askUsualNote,
            style: const TextStyle(fontSize: 12, color: AppColors.muted),
          ),
        ],
      ),
    );
  }
}

class _CustomerFacts extends StatelessWidget {
  const _CustomerFacts({
    required this.request,
    required this.locale,
    required this.onCall,
  });

  final PackageRequest request;
  final String locale;
  final ValueChanged<String> onCall;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final when = request.isCollect
        ? (request.handoffDay.isEmpty
              ? l10n.prqNoDay
              : l10n.prqCollectOn(
                  requestDayText(request.handoffDay, locale),
                  requestWindowLabel(l10n, request.handoffWindow),
                ))
        : (request.plannedDate.isEmpty
              // Guinea -> USA asks for no day: nothing is missing.
              ? (request.toUsBiz != null ? '' : l10n.prqNoDay)
              : l10n.prqBringsItOn(
                  requestDayText(request.plannedDate, locale),
                ));
    final where = request.isCollect
        ? request.pickup?.address ?? ''
        : request.location?.title ?? '';
    TextStyle muted() =>
        const TextStyle(fontSize: 13, height: 1.35, color: AppColors.muted);
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          NeedsByLine(
            neededBy: request.neededBy,
            today: dayOnly(shopToday(DateTime.now())),
          ),
          // The status drops under the name when large text fills the line.
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: AppSpacing.sm,
              runSpacing: 4,
              children: [
                Text(
                  request.senderName,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                RequestStatusPill(status: request.status),
              ],
            ),
          ),
          if (request.senderPhone.isNotEmpty && !request.contactSealed)
            InkWell(
              key: const Key('estimate-call-customer'),
              onTap: () => onCall(request.senderPhone),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.phone_outlined,
                      size: 14,
                      color: AppColors.cobaltDeep,
                    ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        request.senderPhone,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.cobaltDeep,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (request.receiverName.isNotEmpty)
            Text(
              '→ ${[request.receiverName, if (!request.contactSealed) request.receiverPhone, localizedCountryNameById(request.destinationCountryId, request.destinationCountryName, Localizations.localeOf(context))].where((s) => s.isNotEmpty).join(' · ')}',
              style: muted(),
            ),
          CustomerLanguageTag(
            language: request.customerLanguage,
            padding: const EdgeInsets.symmetric(vertical: 4),
          ),
          if (request.contactSealed) const RequestContactLockLine(),
          const SizedBox(height: 4),
          Text(
            [when, where].where((s) => s.isNotEmpty).join(' · '),
            key: const Key('estimate-when'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          RequestPickupNote(request: request),
          RequestListChangeLine(request: request),
          if (request.whatsappUnreachable)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: RequestBadge(
                key: const Key('estimate-unreachable'),
                icon: Icons.phone_disabled_outlined,
                label: request.contactSealed
                    ? l10n.rctNotReachableYet
                    : l10n.prqNotReachable,
                color: AppColors.errorRed,
              ),
            ),
        ],
      ),
    );
  }
}

/// docs/PRICE_CLARITY.md: "One price for everything" (more than one line).
class _OneTotalSwitch extends StatelessWidget {
  const _OneTotalSwitch({
    required this.value,
    required this.enabled,
    required this.onChanged,
  });

  final bool value;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      child: SwitchListTile.adaptive(
        key: const Key('estimate-one-total'),
        contentPadding: EdgeInsets.zero,
        value: value,
        onChanged: enabled ? onChanged : null,
        title: Text(
          l10n.pclOneTotal,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        subtitle: Text(l10n.pclOneTotalHelp),
      ),
    );
  }
}

/// The one price, shared equally between the lines on the receipt.
class _TotalRow extends StatelessWidget {
  const _TotalRow({
    required this.controller,
    required this.enabled,
    this.error,
  });

  final TextEditingController controller;
  final bool enabled;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.pclPriceForEverything,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                Text(
                  l10n.pclSharedEqually,
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          SizedBox(
            width: 112,
            child: _MoneyField(
              fieldKey: const Key('estimate-total'),
              controller: controller,
              enabled: enabled,
              label: l10n.prqPriceField,
              error: error,
            ),
          ),
        ],
      ),
    );
  }
}

class _MoneyField extends StatelessWidget {
  const _MoneyField({
    required this.fieldKey,
    required this.controller,
    required this.enabled,
    required this.label,
    this.error,
  });

  final Key fieldKey;
  final TextEditingController controller;
  final bool enabled;
  final String label;
  final String? error;

  @override
  Widget build(BuildContext context) => TextField(
    key: fieldKey,
    controller: controller,
    enabled: enabled,
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
    decoration: InputDecoration(
      // Long labels ("Normal price ($, optional)") wrap on a small phone,
      // never cut to "..." (owner 12/22).
      label: Text(label, maxLines: 3, softWrap: true),
      isDense: true,
      errorText: error,
      errorMaxLines: 4,
    ),
  );
}

class _PiecePriceRow extends StatelessWidget {
  const _PiecePriceRow({
    required this.piece,
    required this.controller,
    required this.enabled,
    required this.service,
    required this.normalController,
    required this.onFree,
    this.listCents,
    this.oneTotal = false,
    this.free = false,
    this.error,
    this.normalError,
    this.several = 1,
    this.mode = RowPriceMode.each,
    this.onMode,
    this.declined = false,
    this.onDeclined,
    this.questions = const [],
    this.languageCode = 'en',
    this.onAsk,
    this.perKgTag,
  });

  /// docs/PRICE_PER_KG.md: "Priced by weight" / "Priced below" when the
  /// price per kg prices this piece; then it has no price box here.
  final String? perKgTag;

  /// docs/REQUEST_FIXES.md: "We cannot take this" (null = not offered),
  /// the questions asked about this item, and "Ask about this item"
  /// (null = not offered now).
  final bool declined;
  final ValueChanged<bool>? onDeclined;
  final List<RequestAskQuestion> questions;
  final String languageCode;
  final VoidCallback? onAsk;

  /// How many boxes this quoted line holds; above one it is priced "Each"
  /// or "All N together" ([mode]).
  final int several;
  final RowPriceMode mode;
  final ValueChanged<RowPriceMode>? onMode;

  final RequestPiece piece;
  final TextEditingController controller;
  final bool enabled;
  final PackageRequestService service;
  final String? error;

  /// The business's own price-list price for this line; null = quoted.
  final int? listCents;
  final bool oneTotal;
  final bool free;
  final ValueChanged<bool> onFree;
  final TextEditingController normalController;
  final String? normalError;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final byKg = perKgTag != null;
    final many = several > 1 && !byKg;
    final each = mode == RowPriceMode.each;
    if (declined) {
      // A refused line: its name, and the way back.
      return RequestCard(
        key: Key('estimate-declined:${piece.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              piece.description.isNotEmpty
                  ? piece.description
                  : requestPieceKindLabel(l10n, piece.kind),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.muted,
                decoration: TextDecoration.lineThrough,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              l10n.rfxNotTakenByYou,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
            if (onDeclined != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: OutlinedButton(
                  key: Key('estimate-undo-decline:${piece.id}'),
                  onPressed: () => onDeclined!(false),
                  child: Text(l10n.rfxUndo),
                ),
              ),
          ],
        ),
      );
    }
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                requestPieceKindIcon(piece.kind),
                size: 18,
                color: AppColors.cobaltDeep,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      requestPieceKindLabel(l10n, piece.kind),
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.muted,
                      ),
                    ),
                    // Air: what is inside, a line each, in the reader's own
                    // language (the description is in the customer's).
                    if (InsideView.from(piece.inside) case final inside?)
                      InsideStaffDetail(
                        key: Key('estimate-inside:${piece.id}'),
                        inside: inside,
                      )
                    else if (piece.description.isNotEmpty)
                      Text(
                        piece.description,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.ink,
                        ),
                      ),
                    if (piece.car case final car?)
                      Text(
                        carDetailLines(car, carWords(l10n)).join(' · '),
                        key: Key('estimate-car:${piece.id}'),
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.muted,
                        ),
                      ),
                    if (piece.sizeIn != null)
                      Text(
                        piece.sizeIn!.text,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.muted,
                        ),
                      ),
                    const SizedBox(height: 4),
                    if (byKg)
                      Text(
                        perKgTag!,
                        key: Key('estimate-per-kg-tag:${piece.id}'),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: AppColors.sage,
                        ),
                      )
                    else
                      _PriceTag(listCents: listCents, pieceId: piece.id),
                  ],
                ),
              ),
              // A line of several has its price under the choice below.
              if (!byKg && !oneTotal && !(many && !free)) ...[
                const SizedBox(width: AppSpacing.sm),
                SizedBox(
                  width: 112,
                  child: free
                      ? Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: Text(
                            l10n.pclFree,
                            key: Key('estimate-free-label:${piece.id}'),
                            textAlign: TextAlign.end,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppColors.sage,
                            ),
                          ),
                        )
                      : _MoneyField(
                          fieldKey: Key('estimate-price:${piece.id}'),
                          controller: controller,
                          enabled: enabled,
                          label: l10n.prqPriceField,
                          error: error,
                        ),
                ),
              ],
            ],
          ),
          if (many) ...[
            const SizedBox(height: AppSpacing.sm),
            SegmentedButton<RowPriceMode>(
              key: Key('estimate-row-mode:${piece.id}'),
              showSelectedIcon: false,
              segments: [
                ButtonSegment(
                  value: RowPriceMode.each,
                  label: Text(l10n.pclRowEach),
                ),
                ButtonSegment(
                  value: RowPriceMode.all,
                  label: Text(l10n.pclRowAll(several)),
                ),
              ],
              selected: {mode},
              onSelectionChanged: enabled && onMode != null
                  ? (picked) => onMode!(picked.first)
                  : null,
            ),
            if (!oneTotal && !free) ...[
              const SizedBox(height: AppSpacing.sm),
              _MoneyField(
                fieldKey: Key('estimate-price:${piece.id}'),
                controller: controller,
                enabled: enabled,
                label: each
                    ? l10n.pclPriceForOne
                    : l10n.pclPriceForAll(several),
                error: error,
              ),
              ListenableBuilder(
                listenable: controller,
                builder: (context, _) {
                  final sum = rowSum(controller.text, mode, several);
                  if (sum == null) return const SizedBox.shrink();
                  return Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      '$several × ${formatRequestCents(sum.eachCents)} = '
                      '${formatRequestCents(sum.totalCents)}',
                      key: Key('estimate-row-sum:${piece.id}'),
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppColors.ink,
                      ),
                    ),
                  );
                },
              ),
            ],
          ],
          if (!byKg && (!oneTotal || listCents == null))
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs),
              child: Wrap(
                alignment: WrapAlignment.end,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: AppSpacing.md,
                runSpacing: AppSpacing.xs,
                children: [
                  if (!oneTotal)
                    InkWell(
                      key: Key('estimate-free:${piece.id}'),
                      onTap: enabled ? () => onFree(!free) : null,
                      borderRadius: BorderRadius.circular(8),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Checkbox(
                            value: free,
                            onChanged: enabled
                                ? (on) => onFree(on ?? false)
                                : null,
                            visualDensity: VisualDensity.compact,
                          ),
                          Text(l10n.pclFree),
                          const SizedBox(width: 6),
                        ],
                      ),
                    ),
                  if (listCents == null)
                    // Full width: at 190 px "Normal price ($, optional)"
                    // was cut to "Normal price ($, ..." (owner 12/19).
                    SizedBox(
                      width: double.infinity,
                      child: _MoneyField(
                        fieldKey: Key('estimate-normal:${piece.id}'),
                        controller: normalController,
                        enabled: enabled,
                        label: !many
                            ? l10n.pclNormalPrice
                            : each
                            ? l10n.pclNormalForOne
                            : l10n.pclNormalForAll(several),
                        error: normalError,
                      ),
                    ),
                ],
              ),
            ),
          if (free && error != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                error!,
                style: const TextStyle(color: AppColors.errorRed, fontSize: 12),
              ),
            ),
          if (piece.isSizedBox) ...[
            const SizedBox(height: AppSpacing.sm),
            BoxPieceDetail(piece: piece),
          ],
          if (piece.photoPaths.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (var i = 0; i < piece.photoPaths.length; i++)
                  RequestPhotoThumb(
                    key: Key('estimate-photo:${piece.id}:$i'),
                    path: piece.photoPaths[i],
                    service: service,
                    onTap: () => showRequestPhotos(
                      context,
                      paths: piece.photoPaths,
                      service: service,
                      initial: i,
                    ),
                  ),
              ],
            ),
          ],
          if (piece.said.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                l10n.rfxCustomerSays(piece.said),
                key: Key('estimate-said:${piece.id}'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.cobaltDeep,
                ),
              ),
            ),
          if (questions.isNotEmpty)
            ItemQuestionLines(questions: questions, languageCode: languageCode),
          if (onAsk != null || onDeclined != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.xs,
                children: [
                  if (onAsk != null)
                    OutlinedButton.icon(
                      key: Key('estimate-ask-item:${piece.id}'),
                      onPressed: onAsk,
                      icon: const Icon(Icons.chat_bubble_outline, size: 18),
                      label: Text(l10n.rfxAskAboutItem),
                    ),
                  if (onDeclined != null)
                    OutlinedButton(
                      key: Key('estimate-decline-item:${piece.id}'),
                      onPressed: () => onDeclined!(true),
                      child: Text(l10n.rfxCannotTake),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// A price above the last one sent: why (docs/REQUEST_FIXES.md §2). A list
/// to pick from, and words (needed for "Another reason").
class _RaiseBox extends StatelessWidget {
  const _RaiseBox({
    required this.lastTotal,
    required this.reason,
    required this.text,
    required this.onReason,
    this.enabled = true,
    this.error,
  });

  final String lastTotal;
  final String reason;
  final TextEditingController text;
  final ValueChanged<String> onReason;
  final bool enabled;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String label(String code) => switch (code) {
      'more_items' => l10n.rfxRaiseMoreItems,
      'bigger' => l10n.rfxRaiseBigger,
      'typo' => l10n.rfxRaiseTypo,
      _ => l10n.rfxRaiseOther,
    };
    return Container(
      key: const Key('estimate-raise'),
      margin: const EdgeInsets.only(top: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.warn.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.warn),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.rfxRaiseTitle(lastTotal),
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.rfxRaiseLede,
            style: const TextStyle(
              fontSize: 13,
              height: 1.3,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: const Key('estimate-raise-reason'),
            initialValue: reason.isEmpty ? null : reason,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.rfxRaiseWhy,
              errorText: error,
              errorMaxLines: 3,
            ),
            hint: Text(l10n.rfxRaiseChoose),
            items: [
              for (final code in requestRaiseReasons)
                DropdownMenuItem(value: code, child: Text(label(code))),
            ],
            onChanged: enabled ? (value) => onReason(value ?? '') : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const Key('estimate-raise-text'),
            controller: text,
            enabled: enabled,
            maxLength: requestRaiseTextMax,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: reason == 'other'
                  ? l10n.rfxRaiseSayWhy
                  : l10n.rfxRaiseDetails,
              counterText: '',
            ),
          ),
        ],
      ),
    );
  }
}

/// "From your price list · $50" or the highlighted "Needs your price".
class _PriceTag extends StatelessWidget {
  const _PriceTag({required this.listCents, required this.pieceId});

  final int? listCents;
  final String pieceId;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final cents = listCents;
    final quoted = cents == null;
    return Container(
      key: Key(
        quoted ? 'estimate-needs-price:$pieceId' : 'estimate-list:$pieceId',
      ),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: quoted ? const Color(0xFFFFF4E0) : AppColors.mist,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        quoted
            ? l10n.pclNeedsPrice
            : l10n.pclFromList(formatRequestCents(cents)),
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: quoted ? AppColors.warn : AppColors.cobalt,
        ),
      ),
    );
  }
}

class _History extends StatelessWidget {
  const _History({required this.request, required this.locale});

  final PackageRequest request;
  final String locale;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final entries = request.history.reversed.toList();
    if (entries.isEmpty) {
      return Text(
        l10n.lotNoHistory,
        style: const TextStyle(fontSize: 13, color: AppColors.muted),
      );
    }
    return Column(
      key: const Key('estimate-history'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final entry in entries)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  requestHistoryText(l10n, entry),
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                Text(
                  [
                    if (entry.byName.isNotEmpty) entry.byName,
                    if (entry.at != null) displayDateTime(entry.at!, locale),
                  ].join(' · '),
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
                if (entry.reason.isNotEmpty)
                  Text(
                    l10n.prqReason(entry.reason),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.ink,
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
