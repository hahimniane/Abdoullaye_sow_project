/// Staff statements for parking businesses (docs/PARKING_INVOICES.md §6).
///
/// A TEAM MEMBER (a person whose own cars are team cars - month-end customer
/// key `staff:{uid}` - and/or who is linked to a parking customer through
/// `staffParkingLinks`) gets ONE statement for the month, and Month end shows
/// the very same numbers as the WhatsApp statement:
///
///   parking + lot jobs of the month (plus anything unpaid from before)
///   - the lot expenses they paid that are not yet credited (cumulative to
///     the end of the month, so a September expense counts in October)
///   + the cash they hold for the business at the END of the month
///   = what they owe the business (negative: the business owes them)
///
/// Pure: no Firebase, no clock. An exact mirror of
/// `functions/staff_statement.js` and the console's `staff-statement.ts`;
/// `functions/test/fixtures/staff-statement-cases.json` is run by all three.
/// The cash itself comes from the server (`staff_statement_cash`): it needs
/// every payment and handover, not only the month's cars.
library;

import 'parking_month_statement.dart';
import 'staff_expense_credit.dart';

String _text(Object? v, [int max = 200]) {
  final t = (v ?? '').toString().trim();
  return t.length > max ? t.substring(0, max) : t;
}

/// One team member's statement for the month.
class StaffStatement {
  const StaffStatement({
    required this.staffId,
    required this.name,
    required this.key,
    required this.customerKeys,
    required this.monthKey,
    required this.parkingJobsCents,
    required this.expenseCents,
    required this.expenseLines,
    required this.earlierExpenseCents,
    this.coveredCents = 0,
    required this.cashHeldCents,
    required this.owesCents,
    required this.stillParked,
    required this.customer,
  });

  final String staffId;
  final String name;

  /// The card that carries the statement (their own cars' card first).
  final String key;
  final List<String> customerKeys;
  final String monthKey;

  /// Parking and lot jobs: this month plus what was unpaid from before.
  final int parkingJobsCents;

  /// Their lot expenses not yet credited (all of them, to the month's end).
  final int expenseCents;
  final List<ParkingMonthExpenseLine> expenseLines;
  final int earlierExpenseCents;

  /// Older unpaid items paid by earlier months' expenses: off "from before"
  /// and off the expenses alike (docs/PARKING_INVOICES.md §6.1). The
  /// figures above are after it.
  final int coveredCents;

  /// The cash they hold for the business at the month's end (signed).
  final int cashHeldCents;

  /// Parking and jobs - expenses + cash held. Negative: the business owes
  /// them.
  final int owesCents;
  final bool stillParked;

  /// All of the person's bills as one month-end customer, carrying the
  /// statement's money.
  final ParkingMonthCustomer customer;
}

/// The statements, and which month-end customers belong to one.
class StaffStatements {
  const StaffStatements({required this.statements, required this.customerKeys});

  final List<StaffStatement> statements;

  /// Every month-end customer key that belongs to a statement, to its staff
  /// id: those customers are NOT invoiced, and only the first of a member's
  /// bills carries the figures.
  final Map<String, String> customerKeys;
}

/// The team member a month-end customer is billed under: the member whose
/// own cars they are (`staff:{uid}`), or the ONE member linked to them. A
/// customer linked to several members stays a customer.
String statementMemberOf(ParkingMonthCustomer customer) {
  final key = _text(customer.key, 200);
  if (key.startsWith('staff:')) return key.substring(6);
  final ids = customer.linkedStaffIds.where((id) => id.isNotEmpty).toList();
  return ids.length == 1 ? _text(ids.first, 128) : '';
}

ParkingMonthCustomer _mergedBill(
  List<ParkingMonthCustomer> bills,
  String name,
  int cashHeldCents,
  int owesCents,
  String staffId,
  int expenseCents,
  List<ParkingMonthExpenseLine> expenseLines,
  int earlierCents,
) {
  final first = bills.first;
  int sum(int Function(ParkingMonthCustomer) f) =>
      bills.fold(0, (s, b) => s + f(b));
  List<T> all<T>(List<T> Function(ParkingMonthCustomer) f) => [
    for (final b in bills) ...f(b),
  ];
  final due = sum((b) => b.dueBeforeExpensesCents);
  final monthCents = sum((b) => b.monthCents);
  final phone = bills
      .map((b) => b.customerPhone)
      .firstWhere((p) => p.trim().isNotEmpty, orElse: () => '');
  return ParkingMonthCustomer(
    key: first.key,
    monthKey: first.monthKey,
    customerName: name.isNotEmpty ? name : first.customerName,
    customerPhone: phone,
    customerEmail: first.customerEmail,
    cars: all((b) => b.cars),
    registeredTo: all((b) => b.registeredTo),
    activities: all((b) => b.activities),
    olderActivities: all((b) => b.olderActivities),
    activityRegisteredTo: all((b) => b.activityRegisteredTo),
    olderRegisteredTo: all((b) => b.olderRegisteredTo),
    monthCents: monthCents,
    monthPaidCents: sum((b) => b.monthPaidCents),
    monthUnpaidCents: sum((b) => b.monthUnpaidCents),
    priorUnpaidCents: sum((b) => b.priorUnpaidCents),
    dueCents: due,
    owes: due > 0,
    paid: parkingMonthCustomerPaid(monthCents: monthCents, dueCents: due),
    paidVia: [
      for (final via in {for (final b in bills) ...b.paidVia}) via,
    ],
    partialMonth: bills.any((b) => b.partialMonth),
    forStaffId: first.forStaffId,
    dueBeforeExpensesCents: due,
    expenseCreditCents: expenseCents,
    expenseLines: expenseLines,
    earlierExpenseCents: earlierCents,
    olderCars: all((b) => b.olderCars),
    olderCarsRegisteredTo: all((b) => b.olderCarsRegisteredTo),
    linkedStaffIds: [staffId],
    cashHeldCents: cashHeldCents,
    statementOwesCents: owesCents,
    statementStaffId: staffId,
  );
}

/// Older bills paid by older expenses (owner 2026-12-06,
/// docs/PARKING_INVOICES.md §6.1): a member's expenses from earlier months
/// pay their oldest unpaid items first, so those items drop off the
/// statement instead of showing as "unpaid from before" with the same
/// expenses taken off again. [coverCents] (at most what is unpaid from
/// before) is spread oldest first over the cars that left before the month,
/// the earlier days of cars still on the bill and the older lot jobs - by
/// day, a car's earlier days at the month's start, the order the bill's
/// payments use. Fully covered lines go; a part covered one keeps what is
/// left. Pure; mirrors the server and the console.
ParkingMonthCustomer coverOlderItems(
  ParkingMonthCustomer bill,
  int coverCents,
) {
  var left = coverCents < 0 ? 0 : coverCents;
  if (left > bill.priorUnpaidCents) left = bill.priorUnpaidCents;
  final covered = left;
  if (covered <= 0) return bill;
  int nonNeg(int v) => v < 0 ? 0 : v;
  final items = <({int kind, int index, String dayKey, int amount})>[
    for (var i = 0; i < bill.olderCars.length; i++)
      (
        kind: 0,
        index: i,
        dayKey: bill.olderCars[i].periodFrom,
        amount: nonNeg(bill.olderCars[i].dueCents),
      ),
    for (var i = 0; i < bill.cars.length; i++)
      (
        kind: 1,
        index: i,
        dayKey: bill.cars[i].periodFrom,
        amount:
            nonNeg(bill.cars[i].priorUnpaidCents) <
                nonNeg(bill.cars[i].dueCents)
            ? nonNeg(bill.cars[i].priorUnpaidCents)
            : nonNeg(bill.cars[i].dueCents),
      ),
    for (var i = 0; i < bill.olderActivities.length; i++)
      (
        kind: 2,
        index: i,
        dayKey: bill.olderActivities[i].date,
        amount: nonNeg(bill.olderActivities[i].dueCents),
      ),
  ].where((x) => x.amount > 0).toList();
  // A stable sort keeps the order above within a day.
  final order = [for (var i = 0; i < items.length; i++) i]
    ..sort((a, b) {
      final byDay = items[a].dayKey.compareTo(items[b].dayKey);
      return byDay != 0 ? byDay : a.compareTo(b);
    });
  final take = [<int, int>{}, <int, int>{}, <int, int>{}];
  for (final i in order) {
    if (left <= 0) break;
    final part = items[i].amount < left ? items[i].amount : left;
    left -= part;
    take[items[i].kind][items[i].index] = part;
  }
  final olderCars = <ParkingCarriedCar>[];
  final olderCarsTo = <String>[];
  for (var i = 0; i < bill.olderCars.length; i++) {
    final c = bill.olderCars[i];
    final due = nonNeg(c.dueCents) - (take[0][i] ?? 0);
    if (take[0].containsKey(i) && due <= 0) continue;
    olderCars.add(
      take[0].containsKey(i)
          ? ParkingCarriedCar(
              id: c.id,
              monthKey: c.monthKey,
              periodFrom: c.periodFrom,
              periodTo: c.periodTo,
              days: c.days,
              accruedCents: c.accruedCents,
              dueCents: due,
              discountCents: c.discountCents,
              discounts: c.discounts,
              customerName: c.customerName,
              customerPhone: c.customerPhone,
              customerEmail: c.customerEmail,
              vehicle: c.vehicle,
              vinNumber: c.vinNumber,
              trackingCode: c.trackingCode,
              forStaffId: c.forStaffId,
              paymentMethod: c.paymentMethod,
              recordable: c.recordable,
            )
          : c,
    );
    olderCarsTo.add(
      i < bill.olderCarsRegisteredTo.length
          ? bill.olderCarsRegisteredTo[i]
          : '',
    );
  }
  final older = <ParkingMonthActivity>[];
  final olderTo = <String>[];
  for (var i = 0; i < bill.olderActivities.length; i++) {
    final a = bill.olderActivities[i];
    final due = nonNeg(a.dueCents) - (take[2][i] ?? 0);
    if (take[2].containsKey(i) && due <= 0) continue;
    older.add(
      take[2].containsKey(i)
          ? ParkingMonthActivity(
              id: a.id,
              monthKey: a.monthKey,
              date: a.date,
              label: a.label,
              feeCents: a.feeCents,
              paidCents: a.paidCents,
              dueCents: due,
              prior: a.prior,
              customerName: a.customerName,
              customerPhone: a.customerPhone,
              customerEmail: a.customerEmail,
              vehicle: a.vehicle,
              vinNumber: a.vinNumber,
              forStaffId: a.forStaffId,
              paidVia: a.paidVia,
            )
          : a,
    );
    olderTo.add(
      i < bill.olderRegisteredTo.length ? bill.olderRegisteredTo[i] : '',
    );
  }
  final cars = [
    for (var i = 0; i < bill.cars.length; i++)
      if (take[1].containsKey(i))
        ParkingMonthBill(
          id: bill.cars[i].id,
          monthKey: bill.cars[i].monthKey,
          periodFrom: bill.cars[i].periodFrom,
          periodTo: bill.cars[i].periodTo,
          days: bill.cars[i].days,
          dayRateCents: bill.cars[i].dayRateCents,
          monthCents: bill.cars[i].monthCents,
          monthPaidCents: bill.cars[i].monthPaidCents,
          monthDiscountCents: bill.cars[i].monthDiscountCents,
          monthUnpaidCents: bill.cars[i].monthUnpaidCents,
          priorUnpaidCents: bill.cars[i].priorUnpaidCents - take[1][i]!,
          dueCents: nonNeg(bill.cars[i].dueCents) - take[1][i]!,
          owes: bill.cars[i].owes,
          stillParked: bill.cars[i].stillParked,
          partialMonth: bill.cars[i].partialMonth,
          customerName: bill.cars[i].customerName,
          customerPhone: bill.cars[i].customerPhone,
          customerEmail: bill.cars[i].customerEmail,
          vehicle: bill.cars[i].vehicle,
          vinNumber: bill.cars[i].vinNumber,
          trackingCode: bill.cars[i].trackingCode,
          forStaffId: bill.cars[i].forStaffId,
          paymentMethod: bill.cars[i].paymentMethod,
          paidVia: bill.cars[i].paidVia,
          recordable: bill.cars[i].recordable,
          rateLines: bill.cars[i].rateLines,
          priorDiscountCents: bill.cars[i].priorDiscountCents,
          discounts: bill.cars[i].discounts,
        )
      else
        bill.cars[i],
  ];
  final due = bill.dueBeforeExpensesCents - covered;
  return ParkingMonthCustomer(
    key: bill.key,
    monthKey: bill.monthKey,
    customerName: bill.customerName,
    customerPhone: bill.customerPhone,
    customerEmail: bill.customerEmail,
    cars: cars,
    registeredTo: bill.registeredTo,
    activities: bill.activities,
    olderActivities: older,
    activityRegisteredTo: bill.activityRegisteredTo,
    olderRegisteredTo: olderTo,
    monthCents: bill.monthCents,
    monthPaidCents: bill.monthPaidCents,
    monthDiscountCents: bill.monthDiscountCents,
    monthUnpaidCents: bill.monthUnpaidCents,
    priorUnpaidCents: bill.priorUnpaidCents - covered,
    dueCents: due,
    owes: due > 0,
    paid: parkingMonthCustomerPaid(monthCents: bill.monthCents, dueCents: due),
    paidVia: bill.paidVia,
    partialMonth: bill.partialMonth,
    forStaffId: bill.forStaffId,
    dueBeforeExpensesCents: due,
    expenseCreditCents: bill.expenseCreditCents,
    expenseLines: bill.expenseLines,
    earlierExpenseCents: bill.earlierExpenseCents,
    linkedStaffIds: bill.linkedStaffIds,
    olderCars: olderCars,
    olderCarsRegisteredTo: olderCarsTo,
    cashHeldCents: bill.cashHeldCents,
    statementOwesCents: bill.statementOwesCents,
    statementStaffId: bill.statementStaffId,
    includedInStatementOf: bill.includedInStatementOf,
  );
}

/// Each team member's statement for the month.
///
/// [customers] are the month's customers AFTER staff expenses were netted
/// (`parkingMonthSummary(...).customers`). [entries] are `lotExpenseEntries`
/// rows with standing payers and `spentAtMs`
/// ([parkingMonthCreditEntries]); [held] is `{staffId: cash held at the
/// month's end}`.
StaffStatements staffStatements(
  List<ParkingMonthCustomer> customers, {
  required String monthKey,
  Iterable<Map<String, dynamic>> entries = const [],
  Iterable<Map<String, dynamic>> repayments = const [],
  Iterable<Map<String, dynamic>> lines = const [],
  Map<String, String> staffNames = const {},
  Map<String, int> held = const {},
}) {
  final credits = staffCredits(entries, repayments, monthKey);
  final labels = expenseLineLabels(lines);
  final byMember = <String, List<ParkingMonthCustomer>>{};
  final customerKeys = <String, String>{};
  for (final customer in customers) {
    final staffId = statementMemberOf(customer);
    if (staffId.isEmpty) continue;
    byMember.putIfAbsent(staffId, () => []).add(customer);
    customerKeys[_text(customer.key, 200)] = staffId;
  }
  String dayOf(int ms) {
    if (ms <= 0) return '';
    final day = parkingDayNumber(
      DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true),
    );
    return day == null
        ? ''
        : DateTime.fromMillisecondsSinceEpoch(
            day * 24 * 60 * 60 * 1000,
            isUtc: true,
          ).toIso8601String().substring(0, 10);
  }

  final statements = <StaffStatement>[];
  byMember.forEach((staffId, found) {
    // The card that carries the statement: their own cars first.
    final bills = [...found]
      ..sort((a, b) {
        final own = (a.key.startsWith('staff:') ? 0 : 1).compareTo(
          b.key.startsWith('staff:') ? 0 : 1,
        );
        return own != 0 ? own : a.key.compareTo(b.key);
      });
    var name = _text(staffNames[staffId], 120);
    if (name.isEmpty) {
      final own = bills.where((b) => b.key.startsWith('staff:'));
      name = _text(
        own.isNotEmpty ? own.first.customerName : bills.first.customerName,
        120,
      );
    }
    final parkingJobsBefore = bills.fold<int>(
      0,
      (s, b) => s + b.dueBeforeExpensesCents,
    );
    final credit = credits[staffId]?.creditCents ?? 0;
    final expenseLines = [
      for (final line in monthExpenseLines(entries, monthKey, [
        staffId,
      ], labels))
        ParkingMonthExpenseLine(
          id: line.id,
          date: dayOf(line.spentAtMs),
          label: line.label,
          amountCents: line.amountCents,
          staffId: staffId,
          staffName: name,
        ),
    ];
    // Earlier months' expenses pay the oldest unpaid items first: those
    // drop off, and the same amount comes off "from before" and the
    // expenses alike, so what they owe does not change (§6.1).
    final earlierCredit = earlierExpenseCents(
      credit,
      expenseLines.map((l) => l.amountCents),
    );
    final prior = bills.fold<int>(0, (s, b) => s + b.priorUnpaidCents);
    var covered = earlierCredit < prior ? earlierCredit : prior;
    if (covered < 0) covered = 0;
    final parkingJobs = parkingJobsBefore - covered;
    final expense = credit - covered;
    final earlier = earlierCredit - covered;
    final cash = held[staffId] ?? 0;
    final owes = parkingJobs - expense + cash;
    final merged = coverOlderItems(
      _mergedBill(
        bills,
        name,
        cash,
        owes,
        staffId,
        expense,
        expenseLines,
        earlier,
      ),
      covered,
    );
    statements.add(
      StaffStatement(
        staffId: staffId,
        name: name,
        key: _text(bills.first.key, 200),
        customerKeys: [for (final b in bills) _text(b.key, 200)],
        monthKey: monthKey,
        parkingJobsCents: parkingJobs,
        expenseCents: expense,
        expenseLines: expenseLines,
        earlierExpenseCents: earlier,
        coveredCents: covered,
        cashHeldCents: cash,
        owesCents: owes,
        stillParked: merged.cars.any((b) => b.stillParked),
        customer: merged,
      ),
    );
  });
  statements.sort((a, b) {
    final byName = a.name.compareTo(b.name);
    return byName != 0 ? byName : a.staffId.compareTo(b.staffId);
  });
  return StaffStatements(statements: statements, customerKeys: customerKeys);
}

/// What the Month end list shows for each customer once the statements are
/// known: the member's FIRST bill becomes their statement (all their bills as
/// one, with the cash line and "owes the business"); their other bills are
/// marked as included in it; everyone else is untouched.
List<ParkingMonthCustomer> statementCards(
  List<ParkingMonthCustomer> customers,
  StaffStatements result,
) {
  final byStaff = {for (final s in result.statements) s.staffId: s};
  return [
    for (final c in customers)
      () {
        final staffId = result.customerKeys[c.key];
        final statement = staffId == null ? null : byStaff[staffId];
        if (statement == null) return c;
        if (statement.key != c.key) {
          return c.withStatement(includedInStatementOf: statement.name);
        }
        return statement.customer;
      }(),
  ];
}

/// Whether a card is on Month end's "Who owes" list: a statement by what the
/// member owes, a customer as before.
bool cardOwes(ParkingMonthCustomer card) {
  if (card.includedInStatementOf.isNotEmpty) return false;
  final owes = card.statementOwesCents;
  return owes != null ? owes > 0 : card.owes;
}

/// Whether a card is on the "Paid" list: a statement once nothing is owed, a
/// customer as before.
bool cardPaid(ParkingMonthCustomer card) {
  if (card.includedInStatementOf.isNotEmpty) return false;
  final owes = card.statementOwesCents;
  return owes != null ? owes <= 0 : card.paid;
}

/// Whether Month end needs the cash at all: some bill belongs to a team
/// member.
bool hasTeamBills(Iterable<ParkingMonthCustomer> customers) =>
    customers.any((c) => statementMemberOf(c).isNotEmpty);

/// The `staff_statement_cash` answer's `held`, normalised:
/// `{staffId: whole cents}` (an odd answer reads as nobody holding anything).
Map<String, int> staffStatementCashFrom(Object? value) {
  final held = value is Map ? value['held'] : null;
  final out = <String, int>{};
  if (held is! Map) return out;
  held.forEach((id, cents) {
    final n = num.tryParse('$cents');
    if ('$id'.isNotEmpty && n != null && n.isFinite) {
      out['$id'] = n.round();
    }
  });
  return out;
}

/// The month as Month end lists it once the statements are known: a team
/// member's first bill is their statement, their other bills are marked as
/// included, and the lists and the "Still owed" total follow. [base] comes
/// back untouched when nobody has a statement.
ParkingMonthSummary summaryWithStatements(
  ParkingMonthSummary base,
  StaffStatements result,
) {
  if (result.statements.isEmpty) return base;
  final cards = statementCards(base.customers, result);
  final owing = cards.where(cardOwes).toList();
  return ParkingMonthSummary(
    monthKey: base.monthKey,
    carsOnLot: base.carsOnLot,
    carsOwing: base.carsOwing,
    activitiesInMonth: base.activitiesInMonth,
    customers: cards,
    customersOwing: owing,
    customersPaid: cards.where(cardPaid).toList(),
    billedCents: base.billedCents,
    collectedCents: base.collectedCents,
    owedCents: base.owedCents,
    olderOwedCents: base.olderOwedCents,
    dueCents: owing.fold(0, (s, c) => s + (c.statementOwesCents ?? c.dueCents)),
    owing: base.owing,
    bills: base.bills,
    carried: base.carried,
    expenseCreditCents: base.expenseCreditCents,
    businessOwes: base.businessOwes,
    businessOwesCents: base.businessOwesCents,
  );
}
