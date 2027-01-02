/// The super admin's log of calls through Laawol (docs/LAAWOL_HANDLES.md
/// Part B, §12-§13): rows of `listLaawolCalls {scope: "all"}`, the pure
/// words-free decisions of the screen, and "Mark followed up". Tested in
/// `test/laawol_call_log_test.dart`.
library;

import 'dart:async';

import 'eastern_clock.dart';
import 'laawol_handles.dart' show handledTime;
import 'package_request_service.dart' show RequestFailure, requestFailureFrom;
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

String _text(Object? value) => value == null ? '' : value.toString().trim();

int? _intOrNull(Object? value) {
  if (value is int) return value;
  if (value is num && value.isFinite) return value.truncate();
  return int.tryParse(_text(value));
}

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

List<Object?> _list(Object? value) =>
    value is List ? List<Object?>.of(value) : const [];

/// The server's note limit.
const callNoteMax = 300;

/// The server's widest date range, in days.
const callRangeMaxDays = 31;

class CallParty {
  const CallParty({this.name = '', this.staffName = '', this.kind = ''});

  factory CallParty.fromMap(Object? value) {
    final m = _map(value);
    return CallParty(
      name: _text(m['name']),
      staffName: _text(m['staffName']),
      kind: _text(m['kind']),
    );
  }

  final String name;
  final String staffName;
  final String kind;

  /// "Keren (Yao)".
  String get shown => staffName.isEmpty ? name : '$name ($staffName)';
}

class CallFollowUp {
  const CallFollowUp({this.byName = '', this.note = '', this.at});

  static CallFollowUp? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return CallFollowUp(
      byName: _text(m['byName']),
      note: _text(m['note']),
      at: handledTime(m['atMs']),
    );
  }

  final String byName;
  final String note;
  final DateTime? at;
}

class CallLogRow {
  const CallLogRow({
    required this.rowId,
    this.tap = false,
    this.at,
    this.toCustomer = false,
    this.from = const CallParty(),
    this.to = const CallParty(),
    this.customerName = '',
    this.customerPhone = '',
    this.businessId = '',
    this.businessName = '',
    this.outcome = '',
    this.tapKind = '',
    this.talkSeconds,
    this.ringSeconds,
    this.requestCode = '',
    this.askToken = '',
    this.voiceMessage = false,
    this.needsFollowUp = false,
    this.followUp,
  });

  factory CallLogRow.fromMap(Object? value) {
    final m = _map(value);
    final customer = _map(m['customer']);
    return CallLogRow(
      rowId: _text(m['rowId']),
      tap: _text(m['kind']) == 'tap',
      at: handledTime(m['atMs']),
      toCustomer: _text(m['direction']) == 'to_customer',
      from: CallParty.fromMap(m['from']),
      to: CallParty.fromMap(m['to']),
      customerName: _text(customer['name']),
      customerPhone: _text(customer['phoneE164']),
      businessId: _text(m['businessId']),
      businessName: _text(m['businessName']),
      outcome: _text(m['outcome']),
      tapKind: _text(m['tapKind']),
      talkSeconds: _intOrNull(m['talkSeconds']),
      ringSeconds: _intOrNull(m['ringSeconds']),
      requestCode: _text(m['requestCode']),
      askToken: _text(m['askToken']),
      voiceMessage: m['voiceMessage'] == true,
      needsFollowUp: m['needsFollowUp'] == true,
      followUp: CallFollowUp.fromMap(m['followUp']),
    );
  }

  final String rowId;
  final bool tap;
  final DateTime? at;
  final bool toCustomer;
  final CallParty from;
  final CallParty to;
  final String customerName;
  final String customerPhone;
  final String businessId;
  final String businessName;

  /// `answered`, `fallback_answered`, `busy`, `failed`, `missed`,
  /// `ringing`, '' for a tap.
  final String outcome;

  /// `number`, `whatsapp`, `tel`, '' for a call.
  final String tapKind;
  final int? talkSeconds;
  final int? ringSeconds;
  final String requestCode;
  final String askToken;
  final bool voiceMessage;
  final bool needsFollowUp;
  final CallFollowUp? followUp;

  bool get answered => outcome == 'answered' || outcome == 'fallback_answered';

  /// "Mariama D. → Keren".
  String get who => '${from.shown} → ${to.shown}';
}

/// Talk time as "3:07"; null when unknown.
String? callTalkText(int? seconds) {
  if (seconds == null || seconds < 0) return null;
  return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
}

class CallTotals {
  const CallTotals({
    this.today = 0,
    this.week = 0,
    this.answeredPercent,
    this.talkMinutes = 0,
  });

  factory CallTotals.fromMap(Object? value) {
    final m = _map(value);
    final percent = m['answeredPercent'];
    return CallTotals(
      today: _intOrNull(m['today']) ?? 0,
      week: _intOrNull(m['week']) ?? 0,
      answeredPercent: percent is num && percent.isFinite
          ? percent.round()
          : null,
      talkMinutes: _intOrNull(m['talkMinutes']) ?? 0,
    );
  }

  final int today;
  final int week;
  final int? answeredPercent;
  final int talkMinutes;
}

enum CallDirection { all, customerCalled, companyCalled }

enum CallOutcomeFilter { all, answered, missed }

class CallFilters {
  const CallFilters({
    this.businessId = '',
    this.direction = CallDirection.all,
    this.outcome = CallOutcomeFilter.all,
    this.needsFollowUp = false,
  });

  final String businessId;
  final CallDirection direction;
  final CallOutcomeFilter outcome;
  final bool needsFollowUp;

  CallFilters copyWith({
    String? businessId,
    CallDirection? direction,
    CallOutcomeFilter? outcome,
    bool? needsFollowUp,
  }) => CallFilters(
    businessId: businessId ?? this.businessId,
    direction: direction ?? this.direction,
    outcome: outcome ?? this.outcome,
    needsFollowUp: needsFollowUp ?? this.needsFollowUp,
  );
}

/// The rows on screen. A tap is neither answered nor missed.
List<CallLogRow> filterCallRows(
  Iterable<CallLogRow> rows,
  CallFilters filters,
) => [
  for (final r in rows)
    if ((filters.businessId.isEmpty || r.businessId == filters.businessId) &&
        (filters.direction == CallDirection.all ||
            r.toCustomer ==
                (filters.direction == CallDirection.companyCalled)) &&
        (filters.outcome == CallOutcomeFilter.all ||
            (!r.tap &&
                r.outcome != 'ringing' &&
                r.answered ==
                    (filters.outcome == CallOutcomeFilter.answered))) &&
        (!filters.needsFollowUp || r.needsFollowUp))
      r,
];

/// The companies in the rows, by name, for the drop-down.
List<({String id, String name})> companiesInRows(Iterable<CallLogRow> rows) {
  final seen = <String, String>{};
  for (final r in rows) {
    if (r.businessId.isEmpty) continue;
    seen.putIfAbsent(r.businessId, () => r.businessName);
  }
  return [for (final e in seen.entries) (id: e.key, name: e.value)]
    ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
}

/// Whether [from]..[to] (both days counted) is wider than the server takes:
/// the screen then says "Up to 31 days at a time." (it is never cut
/// silently).
bool callRangeTooLong(DateTime from, DateTime to) {
  final first = DateTime.utc(from.year, from.month, from.day);
  final last = DateTime.utc(to.year, to.month, to.day);
  return last.difference(first).inDays + 1 > callRangeMaxDays;
}

/// From New York midnight of [from] to the end of New York's day [to]; a
/// range wider than the server takes keeps its end.
({int fromMs, int toMs}) callRangeMs(DateTime from, DateTime to) {
  var first = DateTime.utc(from.year, from.month, from.day);
  final last = DateTime.utc(to.year, to.month, to.day);
  final oldest = DateTime.utc(
    last.year,
    last.month,
    last.day - (callRangeMaxDays - 1),
  );
  if (first.isBefore(oldest)) first = oldest;
  final end = easternMidnightUtc(
    DateTime.utc(last.year, last.month, last.day + 1),
  );
  return (
    fromMs: easternMidnightUtc(first).millisecondsSinceEpoch,
    toMs: end.millisecondsSinceEpoch - 1,
  );
}

class CallLogPage {
  const CallLogPage({this.rows = const [], this.totals = const CallTotals()});

  final List<CallLogRow> rows;
  final CallTotals totals;
}

abstract class LaawolCallLogApi {
  Future<CallLogPage> list({
    required int fromMs,
    required int toMs,
    bool needsFollowUp = false,
    bool showTests = false,
  });

  Future<CallFollowUp> followUp(String rowId, String note);
}

class FirebaseLaawolCallLogApi implements LaawolCallLogApi {
  FirebaseLaawolCallLogApi({ContainerCallableCaller? caller})
    : _caller = caller ?? callContainerCallable;

  final ContainerCallableCaller _caller;

  Future<Map<String, dynamic>> _call(Map<String, Object?> payload) async {
    try {
      return _map(
        await _caller(
          'listLaawolCalls',
          payload,
        ).timeout(const Duration(seconds: 30)),
      );
    } on RequestFailure {
      rethrow;
    } catch (error) {
      throw requestFailureFrom(error);
    }
  }

  @override
  Future<CallLogPage> list({
    required int fromMs,
    required int toMs,
    bool needsFollowUp = false,
    bool showTests = false,
  }) async {
    final rows = <CallLogRow>[];
    var totals = const CallTotals();
    Object? cursor;
    // At most five pages: the server caps a range at 1,000 rows.
    for (var page = 0; page < 5; page++) {
      final data = await _call({
        'scope': 'all',
        'fromMs': fromMs,
        'toMs': toMs,
        if (needsFollowUp) 'needsFollowUp': true,
        if (showTests) 'showTests': true,
        'cursor': ?cursor,
      });
      rows.addAll([for (final r in _list(data['rows'])) CallLogRow.fromMap(r)]);
      if (page == 0) totals = CallTotals.fromMap(data['totals']);
      cursor = _intOrNull(data['nextCursor']);
      if (cursor == null) break;
    }
    return CallLogPage(rows: rows, totals: totals);
  }

  @override
  Future<CallFollowUp> followUp(String rowId, String note) async {
    final data = await _call({
      'action': 'follow_up',
      'rowId': rowId,
      if (note.trim().isNotEmpty) 'note': note.trim(),
    });
    return CallFollowUp.fromMap(data['followUp']) ?? const CallFollowUp();
  }
}
