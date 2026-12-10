/// Month-end parking papers, built on the phone: one car's bill for the
/// month, and the business's one-page summary of it. Mirrors the console's
/// `parking-month-pdf.ts`, with the same header as the invoices so a
/// customer who has had one recognises the other.
library;

import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../services/parking_month_statement.dart';
import 'date_display.dart';
import 'invoice_pdf.dart' show invoiceBusinessAddress;

const _ink = PdfColor.fromInt(0xFF12211F);
const _muted = PdfColor.fromInt(0xFF5B6B68);
const _brand = PdfColor.fromInt(0xFF0D9488);
const _due = PdfColor.fromInt(0xFF92400E);
const _ok = PdfColor.fromInt(0xFF166534);
const _rule = PdfColor.fromInt(0xFFE6E9E8);

class ParkingMonthPdfCopy {
  const ParkingMonthPdfCopy({
    required this.bill,
    required this.summary,
    required this.monthLabel,
    required this.billedTo,
    required this.vehicle,
    required this.period,
    required this.parkingLine,
    required this.priorUnpaid,
    this.discount = 'Discount',
    required this.paid,
    required this.balanceDue,
    required this.paidInFull,
    required this.stillParked,
    required this.left,
    required this.soFar,
    required this.carsOnLot,
    required this.billed,
    required this.collected,
    required this.owed,
    required this.whoOwes,
    required this.nobodyOwes,
    required this.daysLabel,
    required this.footer,
    this.car = 'Car',
    this.amount = 'Amount',
    this.to = 'to',
    this.registeredTo = 'registered to',
    this.monthTotal = 'Total for the month',
    this.carsLabel,
    this.activitiesTitle = 'Activities',
    this.activity = 'Activity',
    this.date = 'Date',
    this.parkingTitle = 'Parking',
    this.paidToward = 'Paid toward',
    this.paidWord = 'paid',
    this.dueWord = 'due',
    this.itemsLabel,
    this.locale = 'en',
    this.estimate = '',
    this.expensesTitle = 'Expenses you paid for the lot',
    this.lessExpenses = 'Less expenses',
    this.lessStaffExpenses = 'Less staff expenses',
    this.businessOwes = 'Business owes',
    this.noParkingBill = 'No parking bill',
    this.lotExpense = 'Lot expense',
    this.earlierExpenses = 'Expenses from earlier months',
    this.statement = 'STATEMENT',
    this.teamMember = 'Team member',
    this.cashHeld = 'Cash you hold for the business',
    this.youOwe = 'You owe the business',
    this.businessOwesYou = 'The business owes you',
    this.settled = 'Settled',
  });

  final String bill;
  final String summary;
  final String monthLabel;
  final String billedTo;
  final String vehicle;
  final String period;

  /// "Parking: 30 days × $15.00".
  final String Function(int days, String rate) parkingLine;
  final String priorUnpaid;

  /// "Discount": one line per discount that reached the bill.
  final String discount;
  final String paid;
  final String balanceDue;
  final String paidInFull;
  final String stillParked;
  final String left;
  final String soFar;
  final String carsOnLot;
  final String billed;
  final String collected;
  final String owed;
  final String whoOwes;
  final String nobodyOwes;
  final String Function(int days) daysLabel;
  final String footer;
  final String car;
  final String amount;
  final String to;
  final String registeredTo;
  final String monthTotal;

  /// "3 cars".
  final String Function(int cars)? carsLabel;
  final String activitiesTitle;
  final String activity;
  final String date;
  final String parkingTitle;
  final String paidToward;
  final String paidWord;
  final String dueWord;

  /// "4 items".
  final String Function(int items)? itemsLabel;

  /// The reader's locale tag, for how dates read ("Sep 1, 2026" in English).
  final String locale;

  /// When set, the paper is the whole-month estimate of a month still
  /// running: this line ("ESTIMATE — whole month, ...") runs under the
  /// header. Empty (the default) leaves the normal paper unchanged.
  final String estimate;

  /// Staff expenses (docs/STAFF_EXPENSE_CREDIT.md §5): the bill's section of
  /// this month's expenses and its "Less expenses" line; the summary's
  /// "Less staff expenses" line and "Business owes" section.
  final String expensesTitle;
  final String lessExpenses;
  final String lessStaffExpenses;
  final String businessOwes;
  final String noParkingBill;

  /// An expense with no line name and no note.
  final String lotExpense;

  /// The earlier months' part of the expenses taken off the bill.
  final String earlierExpenses;

  /// A team member's statement (docs/PARKING_INVOICES.md §6): its title, the
  /// label over their name, the cash they hold, and the last row.
  final String statement;
  final String teamMember;
  final String cashHeld;
  final String youOwe;
  final String businessOwesYou;
  final String settled;
}

String _t(Object? v) => (v ?? '').toString().trim();

Future<pw.Widget> _header(
  Map<String, dynamic> business,
  String kind,
  String title,
  String sub, {
  String estimate = '',
}) async {
  final name = _t(business['name']).isEmpty ? 'Laawol Digital' : _t(business['name']);
  final logoUrl = _t(business['logoUrl']).isNotEmpty
      ? _t(business['logoUrl'])
      : _t(business['profileImageUrl']);
  pw.ImageProvider? logo;
  if (logoUrl.startsWith('https://')) {
    try {
      logo = await networkImage(logoUrl);
    } catch (_) {
      logo = null;
    }
  }
  final address = invoiceBusinessAddress(business);
  final contact = [_t(business['phone']), _t(business['email'])]
      .where((p) => p.isNotEmpty)
      .join('  |  ');
  return pw.Column(children: [
    pw.Row(
      crossAxisAlignment: pw.CrossAxisAlignment.start,
      children: [
        if (logo != null)
          pw.Container(
            width: 44,
            height: 44,
            margin: const pw.EdgeInsets.only(right: 12),
            child: pw.ClipRRect(
              horizontalRadius: 8,
              verticalRadius: 8,
              child: pw.Image(logo, fit: pw.BoxFit.cover),
            ),
          ),
        pw.Expanded(
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text(name,
                  style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: _ink)),
              if (address.isNotEmpty)
                pw.Text(address, style: const pw.TextStyle(fontSize: 9, color: _muted)),
              if (contact.isNotEmpty)
                pw.Text(contact, style: const pw.TextStyle(fontSize: 9, color: _muted)),
            ],
          ),
        ),
        pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.end,
          children: [
            pw.Text(kind,
                style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold, color: _brand)),
            pw.Text(title,
                style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold, color: _ink)),
            if (sub.isNotEmpty)
              pw.Text(sub, style: const pw.TextStyle(fontSize: 10, color: _muted)),
          ],
        ),
      ],
    ),
    pw.Container(
      margin: const pw.EdgeInsets.symmetric(vertical: 12),
      height: 1.5,
      color: _brand,
    ),
    if (estimate.isNotEmpty)
      pw.Padding(
        padding: const pw.EdgeInsets.only(bottom: 10),
        child: pw.Align(
          alignment: pw.Alignment.centerLeft,
          // The built-in Helvetica has no em dash; a hyphen reads the same.
          child: pw.Text(estimate.replaceAll('—', '-'),
              style: pw.TextStyle(
                  fontSize: 10, fontWeight: pw.FontWeight.bold, color: _due)),
        ),
      ),
  ]);
}

pw.Widget _row(String label, String value, {bool bold = false, PdfColor? color}) {
  final style = pw.TextStyle(
    fontSize: bold ? 12 : 10.5,
    fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal,
    color: color ?? (bold ? _ink : _muted),
  );
  return pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 4),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [pw.Text(label, style: style), pw.Text(value, style: style)],
    ),
  );
}

pw.Widget _label(String text) => pw.Text(text.toUpperCase(),
    style: pw.TextStyle(fontSize: 8, color: _muted, fontWeight: pw.FontWeight.bold));

pw.Widget _footer(String text) => pw.Center(
      child: pw.Text(text, style: const pw.TextStyle(fontSize: 8, color: _muted)),
    );

Future<Uint8List> buildParkingMonthBillPdf({
  required Map<String, dynamic> business,
  required ParkingMonthCustomer customer,
  required ParkingMonthPdfCopy copy,
}) async {
  final c = customer;
  final items = c.cars.length + c.activities.length;
  // A team member's STATEMENT (staff_statement.dart) instead of a bill.
  final isStatement = c.statementOwesCents != null;
  final head = await _header(
      business, isStatement ? copy.statement : copy.bill, copy.monthLabel,
      copy.itemsLabel?.call(items) ?? '',
      estimate: copy.estimate);
  String standing(int paid, int due) => [
        if (paid > 0) '${parkingMoney(paid)} ${copy.paidWord}',
        if (due > 0) '${parkingMoney(due)} ${copy.dueWord}',
      ].join(' · ');
  pw.Widget text(String t, {bool bold = false, pw.TextAlign align = pw.TextAlign.left, double size = 10}) =>
      pw.Padding(
        padding: const pw.EdgeInsets.symmetric(vertical: 6),
        child: pw.Text(t,
            textAlign: align,
            style: pw.TextStyle(
                fontSize: size, color: _ink, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal)),
      );
  pw.Widget itemCell(String title, String sub) => pw.Padding(
        padding: const pw.EdgeInsets.symmetric(vertical: 6),
        child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          pw.Text(title, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold, color: _ink)),
          if (sub.isNotEmpty) pw.Text(sub, style: const pw.TextStyle(fontSize: 8.5, color: _muted)),
        ]),
      );
  pw.Widget headCell(String t, {bool right = false}) => pw.Padding(
        padding: const pw.EdgeInsets.only(bottom: 6),
        child: right ? pw.Align(alignment: pw.Alignment.centerRight, child: _label(t)) : _label(t),
      );
  pw.Widget table(List<pw.TableRow> rows) => pw.Table(
        columnWidths: const {
          0: pw.FlexColumnWidth(3.2),
          1: pw.FlexColumnWidth(2.4),
          2: pw.FlexColumnWidth(1.4),
          3: pw.FlexColumnWidth(1.3),
        },
        border: const pw.TableBorder(
          horizontalInside: pw.BorderSide(color: _rule, width: 0.5),
          bottom: pw.BorderSide(color: _rule, width: 0.5),
        ),
        children: rows,
      );
  pw.Widget sectionTitle(String t) => pw.Padding(
        padding: const pw.EdgeInsets.only(top: 12, bottom: 4),
        child: pw.Text(t, style: pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold, color: _brand)),
      );
  String sub(List<String> parts) => parts.where((p) => p.isNotEmpty).join('  ·  ');
  // One row per run of days at one rate (docs/PARKING_RATE_CHANGE.md): the
  // car's details sit on the first row, the later rows carry only the dates,
  // the days x rate and the amount. A car never re-priced is one row.
  List<pw.TableRow> carRows(int i) {
    final b = c.cars[i];
    final lines = b.rateLines.isEmpty
        ? [
            ParkingRateSegment(
              fromDayKey: b.periodFrom,
              toDayKey: b.periodTo,
              days: b.days,
              rateCents: b.dayRateCents,
              cents: b.monthCents,
            ),
          ]
        : b.rateLines;
    final before = b.priorUnpaidCents + b.priorDiscountCents;
    return [
      for (var g = 0; g < lines.length; g++)
        pw.TableRow(children: [
          g == 0
              ? itemCell(
                  b.vehicle.isEmpty ? copy.car : b.vehicle,
                  sub([
                    if (b.vinNumber.isNotEmpty) 'VIN ${b.vinNumber}',
                    if (c.registeredTo[i].isNotEmpty) '${copy.registeredTo} ${c.registeredTo[i]}',
                    b.stillParked ? copy.stillParked : copy.left,
                    if (before > 0)
                      '+ ${parkingMoney(before)} ${copy.priorUnpaid.toLowerCase()}',
                    standing(b.monthPaidCents,
                        b.monthUnpaidCents + b.priorUnpaidCents),
                  ]),
                )
              : text(''),
          text('${displayDay(lines[g].fromDayKey, copy.locale)} ${copy.to} '
              '${displayDay(lines[g].toDayKey, copy.locale)}'),
          text('${lines[g].days} × ${parkingMoney(lines[g].rateCents)}', align: pw.TextAlign.right),
          text(parkingMoney(lines[g].cents), bold: true, align: pw.TextAlign.right),
        ]),
    ];
  }
  String actTitle(ParkingMonthActivity a) =>
      '${a.label}${a.vehicle.isNotEmpty ? ' · ${a.vehicle}' : ''}';

  final doc = pw.Document(title: '${copy.bill} ${copy.monthLabel}');
  doc.addPage(pw.MultiPage(
    pageFormat: PdfPageFormat.letter,
    margin: const pw.EdgeInsets.all(48),
    footer: (_) => _footer(copy.footer),
    build: (_) => [
      head,
      _label(isStatement ? copy.teamMember : copy.billedTo),
      pw.SizedBox(height: 4),
      pw.Text(c.customerName.isEmpty ? '—' : c.customerName,
          style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold, color: _ink)),
      if ([c.customerPhone, c.customerEmail].any((p) => p.isNotEmpty))
        pw.Text([c.customerPhone, c.customerEmail].where((p) => p.isNotEmpty).join('  |  '),
            style: const pw.TextStyle(fontSize: 9.5, color: _muted)),
      if (c.cars.isNotEmpty) ...[
        sectionTitle(copy.parkingTitle),
        table([
          pw.TableRow(children: [
            headCell(copy.car),
            headCell(copy.period),
            headCell('×', right: true),
            headCell(copy.amount, right: true),
          ]),
          for (var i = 0; i < c.cars.length; i++)
            ...carRows(i),
        ]),
      ],
      if (c.activities.isNotEmpty) ...[
        sectionTitle(copy.activitiesTitle),
        table([
          pw.TableRow(children: [
            headCell(copy.activity),
            headCell(copy.date),
            headCell(''),
            headCell(copy.amount, right: true),
          ]),
          for (var i = 0; i < c.activities.length; i++)
            pw.TableRow(children: [
              itemCell(actTitle(c.activities[i]), sub([
                if (c.activities[i].vinNumber.isNotEmpty) 'VIN ${c.activities[i].vinNumber}',
                if (c.activityRegisteredTo[i].isNotEmpty) '${copy.registeredTo} ${c.activityRegisteredTo[i]}',
                standing(c.activities[i].paidCents, c.activities[i].dueCents),
              ])),
              text(displayDay(c.activities[i].date, copy.locale)),
              text(''),
              text(parkingMoney(c.activities[i].feeCents), bold: true, align: pw.TextAlign.right),
            ]),
        ]),
      ],
      if (c.olderCars.isNotEmpty || c.olderActivities.isNotEmpty) ...[
        sectionTitle(copy.priorUnpaid),
        table([
          pw.TableRow(children: [
            headCell(copy.activity),
            headCell(copy.date),
            headCell(''),
            headCell(copy.amount, right: true),
          ]),
          // Cars that left before the month still owing come first
          // (docs/PARKING_CARRYOVER.md): the whole stay, what is still due.
          for (var i = 0; i < c.olderCars.length; i++)
            pw.TableRow(children: [
              itemCell(
                c.olderCars[i].vehicle.isEmpty ? copy.car : c.olderCars[i].vehicle,
                sub([
                  copy.parkingTitle,
                  if (c.olderCars[i].vinNumber.isNotEmpty) 'VIN ${c.olderCars[i].vinNumber}',
                  if (c.olderCarsRegisteredTo[i].isNotEmpty) '${copy.registeredTo} ${c.olderCarsRegisteredTo[i]}',
                  // The amount is before the discount; the discount is under it.
                  for (final d in carriedDiscountLines(c.olderCars[i]))
                    '${copy.discount}${d.reason.isEmpty ? '' : ' — ${d.reason}'} -${parkingMoney(d.amountCents)}',
                ]),
              ),
              text('${displayDay(c.olderCars[i].periodFrom, copy.locale)} ${copy.to} '
                  '${displayDay(c.olderCars[i].periodTo, copy.locale)}'),
              text(''),
              text(parkingMoney(c.olderCars[i].dueCents + c.olderCars[i].discountCents), bold: true, align: pw.TextAlign.right),
            ]),
          for (var i = 0; i < c.olderActivities.length; i++)
            pw.TableRow(children: [
              itemCell(actTitle(c.olderActivities[i]), sub([
                if (c.olderActivities[i].vinNumber.isNotEmpty) 'VIN ${c.olderActivities[i].vinNumber}',
                if (c.olderRegisteredTo[i].isNotEmpty) '${copy.registeredTo} ${c.olderRegisteredTo[i]}',
                standing(c.olderActivities[i].paidCents, c.olderActivities[i].dueCents),
              ])),
              text(displayDay(c.olderActivities[i].date, copy.locale)),
              text(''),
              text(parkingMoney(c.olderActivities[i].dueCents), bold: true, align: pw.TextAlign.right),
            ]),
        ]),
      ],
      if (c.expenseCreditCents > 0 &&
          (c.expenseLines.isNotEmpty || c.earlierExpenseCents > 0)) ...[
        sectionTitle(copy.expensesTitle),
        table([
          pw.TableRow(children: [
            headCell(copy.activity),
            headCell(copy.date),
            headCell(''),
            headCell(copy.amount, right: true),
          ]),
          for (final e in c.expenseLines)
            pw.TableRow(children: [
              itemCell(e.label.isEmpty ? copy.lotExpense : e.label, e.staffName),
              text(e.date.isEmpty ? '' : displayDay(e.date, copy.locale)),
              text(''),
              text(parkingMoney(e.amountCents), bold: true, align: pw.TextAlign.right),
            ]),
          // The earlier months' part of the credit, so the lines add up to
          // "Less expenses".
          if (c.earlierExpenseCents > 0)
            pw.TableRow(children: [
              itemCell(copy.earlierExpenses, ''),
              text(''),
              text(''),
              text(parkingMoney(c.earlierExpenseCents), bold: true, align: pw.TextAlign.right),
            ]),
        ]),
      ],
      pw.SizedBox(height: 10),
      _row(copy.monthTotal, parkingMoney(c.monthCents), color: _ink),
      if (c.priorUnpaidCents + c.priorDiscountCents > 0)
        _row(copy.priorUnpaid, parkingMoney(c.priorUnpaidCents + c.priorDiscountCents), color: _due),
      // Which item each payment went toward, not just a lump sum.
      for (final b in c.cars)
        if (b.monthPaidCents > 0)
          _row('${copy.paidToward} ${b.vehicle.isEmpty ? copy.car : b.vehicle}',
              '-${parkingMoney(b.monthPaidCents)}', color: _ok),
      for (final a in c.activities)
        if (a.paidCents > 0)
          _row('${copy.paidToward} ${actTitle(a)} (${displayDay(a.date, copy.locale)})', '-${parkingMoney(a.paidCents)}', color: _ok),
      // Each discount that reached the bill, with its reason, after
      // "Unpaid from before" (the due is unchanged).
      for (final d in c.discounts)
        _row('${copy.discount}${d.reason.isEmpty ? '' : ' — ${d.reason}'}',
            '-${parkingMoney(d.amountCents)}', color: _ok),
      if (c.expenseCreditCents > 0)
        _row(copy.lessExpenses, '-${parkingMoney(c.expenseCreditCents)}', color: _ok),
      if (isStatement && (c.cashHeldCents ?? 0) != 0)
        _row(
            copy.cashHeld,
            '${c.cashHeldCents! > 0 ? '+' : '-'}'
            '${parkingMoney(c.cashHeldCents!.abs())}',
            color: _ink),
      pw.Container(height: 1.2, color: _ink, margin: const pw.EdgeInsets.symmetric(vertical: 6)),
      if (isStatement)
        (c.statementOwesCents! > 0
            ? _row(copy.youOwe, parkingMoney(c.statementOwesCents!),
                bold: true, color: _due)
            : c.statementOwesCents! < 0
                ? _row(copy.businessOwesYou,
                    parkingMoney(-c.statementOwesCents!),
                    bold: true, color: _ok)
                : _row(copy.settled, parkingMoney(0), bold: true, color: _ok))
      else if (c.dueCents > 0)
        _row(copy.balanceDue, parkingMoney(c.dueCents), bold: true, color: _due)
      else
        _row(copy.paidInFull, parkingMoney(0), bold: true, color: _ok),
    ],
  ));
  return doc.save();
}

Future<Uint8List> buildParkingMonthSummaryPdf({
  required Map<String, dynamic> business,
  required ParkingMonthSummary summary,
  required ParkingMonthPdfCopy copy,
}) async {
  final s = summary;
  final head = await _header(business, copy.summary, copy.monthLabel, '',
      estimate: copy.estimate);
  pw.Widget stat(String label, String value, PdfColor color) => pw.Expanded(
        child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          _label(label),
          pw.SizedBox(height: 4),
          pw.Text(value,
              style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold, color: color)),
        ]),
      );
  final doc = pw.Document(title: '${copy.summary} ${copy.monthLabel}');
  doc.addPage(pw.MultiPage(
    pageFormat: PdfPageFormat.letter,
    margin: const pw.EdgeInsets.all(48),
    footer: (_) => _footer(copy.footer),
    build: (_) => [
      head,
      pw.Row(children: [
        stat(copy.carsOnLot, '${s.carsOnLot}', _ink),
        stat(copy.billed, parkingMoney(s.billedCents), _ink),
        stat(copy.collected, parkingMoney(s.collectedCents), _ok),
        stat(copy.owed, parkingMoney(s.dueCents), s.dueCents > 0 ? _due : _ink),
      ]),
      if (s.expenseCreditCents > 0) ...[
        pw.SizedBox(height: 8),
        _row(copy.lessStaffExpenses, '-${parkingMoney(s.expenseCreditCents)}', color: _ok),
      ],
      pw.SizedBox(height: 20),
      _label('${copy.whoOwes} (${s.customersOwing.length})'),
      pw.Container(height: 1, color: _rule, margin: const pw.EdgeInsets.symmetric(vertical: 6)),
      if (s.customersOwing.isEmpty)
        pw.Text(copy.nobodyOwes, style: const pw.TextStyle(fontSize: 10.5, color: _ink)),
      for (final b in s.customersOwing)
        pw.Container(
          padding: const pw.EdgeInsets.symmetric(vertical: 5),
          decoration: const pw.BoxDecoration(
            border: pw.Border(bottom: pw.BorderSide(color: _rule, width: 0.5)),
          ),
          child: pw.Row(children: [
            pw.SizedBox(
              width: 140,
              child: pw.Text(b.customerName.isEmpty ? '—' : b.customerName,
                  style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold, color: _ink)),
            ),
            pw.Expanded(
              child: pw.Text(
                '${b.customerPhone}${b.customerPhone.isNotEmpty ? ' · ' : ''}${[...b.olderCars.map((car) => car.vehicle), ...b.cars.map((car) => car.vehicle), ...b.activities.map((x) => x.label), ...b.olderActivities.map((x) => x.label)].join(', ')}',
                maxLines: 1,
                overflow: pw.TextOverflow.clip,
                style: const pw.TextStyle(fontSize: 9, color: _muted),
              ),
            ),
            pw.Text(parkingMoney(b.dueCents),
                style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold, color: _due)),
          ]),
        ),
      if (s.businessOwes.isNotEmpty) ...[
        pw.SizedBox(height: 20),
        _label('${copy.businessOwes} (${s.businessOwes.length})'),
        pw.Container(height: 1, color: _rule, margin: const pw.EdgeInsets.symmetric(vertical: 6)),
        for (final o in s.businessOwes)
          pw.Container(
            padding: const pw.EdgeInsets.symmetric(vertical: 5),
            decoration: const pw.BoxDecoration(
              border: pw.Border(bottom: pw.BorderSide(color: _rule, width: 0.5)),
            ),
            child: pw.Row(children: [
              pw.SizedBox(
                width: 140,
                child: pw.Text(o.staffName.isEmpty ? '—' : o.staffName,
                    style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold, color: _ink)),
              ),
              pw.Expanded(
                child: pw.Text(
                  o.customerKey.isEmpty
                      ? copy.noParkingBill
                      : (o.customerName.isEmpty ? '—' : o.customerName),
                  maxLines: 1,
                  overflow: pw.TextOverflow.clip,
                  style: const pw.TextStyle(fontSize: 9, color: _muted),
                ),
              ),
              pw.Text(parkingMoney(o.owedCents),
                  style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold, color: _ink)),
            ]),
          ),
        _row(copy.businessOwes, parkingMoney(s.businessOwesCents), bold: true),
      ],
    ],
  ));
  return doc.save();
}

String parkingMonthFileName(String kind, String monthKey, String who, String business) {
  String slug(String v) => v
      .replaceAll(RegExp(r'[^A-Za-z0-9]+'), '-')
      .replaceAll(RegExp(r'^-|-$'), '')
      .toLowerCase();
  return [kind, monthKey, slug(who), slug(business)].where((p) => p.isNotEmpty).join('-');
}

