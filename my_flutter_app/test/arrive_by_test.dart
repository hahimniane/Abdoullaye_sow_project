import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/arrive_by.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';

void main() {
  final today = DateTime.utc(2026, 12, 22);

  test('neededBy reads only real dates and a known reason', () {
    expect(NeededBy.read(null), isNull);
    expect(NeededBy.read({'date': '2026-02-30'}), isNull);
    expect(NeededBy.read({'date': 'soon'}), isNull);
    final n = NeededBy.read({'date': '2026-12-31', 'reason': 'x'})!;
    expect(n.reason, 'date');
    expect(n.toJson(), {'date': '2026-12-31', 'reason': 'date'});
    expect(NeededBy.read({'date': '2027-03-09', 'reason': 'korite'})!.reason,
        'korite');
  });

  test('range is today to today + 365', () {
    expect(neededByInRange(today, today), isTrue);
    expect(neededByInRange(DateTime.utc(2026, 12, 21), today), isFalse);
    expect(neededByInRange(DateTime.utc(2027, 12, 22), today), isTrue);
    expect(neededByInRange(DateTime.utc(2027, 12, 23), today), isFalse);
  });

  test('holiday table: Before New Year rolls, past holidays are not offered',
      () {
    expect(newYearChoice(today).date, DateTime.utc(2026, 12, 31));
    expect(newYearChoice(DateTime.utc(2027, 1, 2)).date,
        DateTime.utc(2027, 12, 31));
    expect(holidayChoice('korite', today)!.date, DateTime.utc(2027, 3, 9));
    expect(holidayChoice('tabaski', today)!.date, DateTime.utc(2027, 5, 16));
    expect(holidayChoice('korite', DateTime.utc(2027, 3, 10)), isNull);
    expect(neededByChips(today).map((c) => c.reason),
        ['new_year', 'korite', 'tabaski']);
    expect(neededByChips(DateTime.utc(2027, 6, 1)).map((c) => c.reason),
        ['new_year']);
  });

  test('too-soon warnings', () {
    TooSoon w(String m, int days) => tooSoonWarning(
        mode: m, needed: today.add(Duration(days: days)), today: today);
    expect(w('sea', 41), TooSoon.sea);
    expect(w('sea', 42), TooSoon.none);
    expect(w('air', 4), TooSoon.air);
    expect(w('air', 5), TooSoon.none);
    expect(tooSoonWarning(mode: 'sea', needed: null, today: today),
        TooSoon.none);
  });

  test('canMeet math', () {
    const t = Transit(minDays: 5, maxDays: 7);
    final needed = today.add(const Duration(days: 9));
    expect(canMeet(start: today, transit: t, needed: needed), CanMeet.yes);
    expect(
        canMeet(
            start: today.add(const Duration(days: 3)),
            transit: t,
            needed: needed),
        CanMeet.maybe);
    expect(
        canMeet(
            start: today.add(const Duration(days: 5)),
            transit: t,
            needed: needed),
        CanMeet.no);
  });

  test('arrival range text is month first, year only when it differs', () {
    const t = Transit(minDays: 6, maxDays: 11);
    expect(arrivalRangeText(today, t, today), '12/28 – 01/02/2027');
    expect(arrivalStart(plannedDate: '2026-12-24', today: today),
        DateTime.utc(2026, 12, 24));
    expect(arrivalStart(plannedDate: '', today: today), today);
  });

  test('transit validation and options', () {
    expect(Transit.read({'minDays': 3, 'maxDays': 5}),
        const Transit(minDays: 3, maxDays: 5));
    expect(Transit.read({'minDays': 0, 'maxDays': 5}), isNull);
    expect(Transit.read({'minDays': 6, 'maxDays': 5}), isNull);
    expect(Transit.read({'minDays': 3, 'maxDays': 121}), isNull);
    expect(Transit.read({'minDays': 2.5, 'maxDays': 5}), isNull);
    expect(Transit.read(null), isNull);
    expect(transitOptionsFor('sea').first, const Transit(minDays: 21, maxDays: 28));
    expect(transitOptionsFor('air').length, 5);
    expect(transitUnits(const Transit(minDays: 28, maxDays: 42), 'sea').from, 4);
    expect(transitUnits(const Transit(minDays: 14, maxDays: 21), 'air').weeks, isFalse);
    expect(snapToOption(const Transit(minDays: 5, maxDays: 7), 'air'),
        isNotNull);
    expect(snapToOption(const Transit(minDays: 5, maxDays: 7), 'sea'), isNull);
    expect(transitDefaultKey('gn', 'air'), 'GN_air');
  });

  test('needs-by count words', () {
    expect(needsByCount(DateTime.utc(2026, 12, 31), today).days, 9);
    expect(needsByCount(today, today).when, NeedsByWhen.today);
    expect(needsByCount(DateTime.utc(2026, 12, 23), today).when,
        NeedsByWhen.oneDay);
    expect(needsByCount(DateTime.utc(2026, 12, 20), today).when,
        NeedsByWhen.late);
  });

  test('neededBy rides the request and the ask only when set', () {
    const bare = RequestDraft(
      businessId: 'b',
      destinationCountryId: 'GN',
      handoff: requestHandoffBringIn,
    );
    final withDate = RequestDraft(
      businessId: 'b',
      destinationCountryId: 'GN',
      handoff: requestHandoffBringIn,
      neededBy: NeededBy(date: DateTime.utc(2026, 12, 31), reason: 'new_year'),
    );
    expect(submitRequestPayload(bare).containsKey('neededBy'), isFalse);
    expect(submitRequestPayload(withDate)['neededBy'],
        {'date': '2026-12-31', 'reason': 'new_year'});
    expect(submitAskAllPayload(bare).containsKey('neededBy'), isFalse);
    expect(submitAskAllPayload(withDate)['neededBy'],
        {'date': '2026-12-31', 'reason': 'new_year'});
  });
}
