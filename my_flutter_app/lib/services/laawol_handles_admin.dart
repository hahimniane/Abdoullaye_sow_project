/// Laawol's own side of "Laawol gets my best price" (docs/LAAWOL_HANDLES.md
/// §4.8, §7): the six super-admin actions of `requestMessages`, the rows and
/// the detail they answer, and the settings document. Models are pure
/// (`test/laawol_handles_admin_test.dart`).
library;

import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';

import 'arrive_by.dart';
import 'laawol_handles.dart';
import 'package_request_service.dart' show RequestFailure, requestFailureFrom;
import 'package_requests.dart';
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

String _text(Object? value) => value == null ? '' : value.toString().trim();

int? _intOrNull(Object? value) {
  if (value is int) return value;
  if (value is num && value.isFinite) return value.truncate();
  return int.tryParse(_text(value));
}

int _int(Object? value) => _intOrNull(value) ?? 0;

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

List<Object?> _list(Object? value) =>
    value is List ? List<Object?>.of(value) : const [];

/// The four tabs, in order.
enum HandledTab {
  needsCall('needs_call'),
  ready('ready'),
  waiting('waiting'),
  sent('sent');

  const HandledTab(this.wire);

  final String wire;

  static HandledTab of(String value) => HandledTab.values.firstWhere(
    (t) => t.wire == value,
    orElse: () => HandledTab.waiting,
  );
}

class HandledCompanyCall {
  const HandledCompanyCall({
    required this.requestId,
    this.businessName = '',
    this.phoneE164 = '',
    this.reason = '',
  });

  factory HandledCompanyCall.fromMap(Object? value) {
    final m = _map(value);
    return HandledCompanyCall(
      requestId: _text(m['requestId']),
      businessName: _text(m['businessName']),
      phoneE164: _text(m['businessPhoneE164']),
      reason: _text(m['reason']),
    );
  }

  final String requestId;
  final String businessName;
  final String phoneE164;

  /// `no_price` or `best_price`.
  final String reason;
}

/// What reached the customer after Send; null before.
class HandledReach {
  const HandledReach({
    this.push = false,
    this.sms = false,
    this.whatsapp = false,
  });

  static HandledReach? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return HandledReach(
      push: m['push'] == true,
      sms: m['sms'] == true,
      whatsapp: m['whatsapp'] == true,
    );
  }

  final bool push;
  final bool sms;
  final bool whatsapp;

  bool get reached => push || sms || whatsapp;
}

class HandledRow {
  const HandledRow({
    required this.askId,
    this.code = '',
    this.createdAt,
    this.tab = HandledTab.waiting,
    this.priority = HandlingPriority.both,
    this.ready = false,
    this.air = false,
    this.destinationId = '',
    this.destinationName = '',
    this.customerName = '',
    this.customerPhone = '',
    this.deadline,
    this.extended = false,
    this.held = false,
    this.resultBusiness = '',
    this.resultCents,
    this.resultTag = HandlingPriority.both,
    this.sentAt,
    this.sentAuto = false,
    this.chosen = false,
    this.agreed = false,
    this.reach,
    this.companyCalls = const [],
    this.asked = 0,
    this.priced = 0,
    this.isFinal = 0,
  });

  factory HandledRow.fromMap(Object? value) {
    final m = _map(value);
    final destination = _map(m['destination']);
    final result = _map(m['result']);
    final counts = _map(m['counts']);
    return HandledRow(
      askId: _text(m['askId']),
      code: _text(m['code']),
      createdAt: handledTime(m['createdAtMs']),
      tab: HandledTab.of(_text(m['tab'])),
      priority: HandlingPriority.of(_text(m['priority'])),
      ready: m['ready'] == true,
      air: _text(m['shipMode']) == 'air',
      destinationId: _text(destination['id']),
      destinationName: _text(destination['name']),
      customerName: _text(m['customerName']),
      customerPhone: _text(m['customerPhoneE164']),
      deadline: handledTime(m['deadlineMs']),
      extended: m['extended'] == true,
      // The list sends booleans; the detail sends who held / agreed
      // ({byName, atMs}) or null in the same fields.
      held: m['held'] == true || m['held'] is Map,
      resultBusiness: _text(result['businessName']),
      resultCents: _intOrNull(result['totalCents']),
      resultTag: HandlingPriority.of(_text(result['tag'])),
      sentAt: handledTime(m['sentAtMs']),
      sentAuto: m['sentAuto'] == true,
      chosen: m['chosen'] == true,
      agreed: m['agreed'] == true || m['agreed'] is Map,
      reach: HandledReach.fromMap(m['reached']),
      companyCalls: [
        for (final c in _list(m['companyCalls'])) HandledCompanyCall.fromMap(c),
      ],
      asked: _int(counts['asked']),
      priced: _int(counts['priced']),
      isFinal: _int(counts['final']),
    );
  }

  final String askId;
  final String code;
  final DateTime? createdAt;
  final HandledTab tab;
  final HandlingPriority priority;
  final bool ready;
  final bool air;
  final String destinationId;
  final String destinationName;
  final String customerName;
  final String customerPhone;
  final DateTime? deadline;
  final bool extended;
  final bool held;
  final String resultBusiness;
  final int? resultCents;
  final HandlingPriority resultTag;
  final DateTime? sentAt;
  final bool sentAuto;
  final bool chosen;
  final bool agreed;
  final HandledReach? reach;
  final List<HandledCompanyCall> companyCalls;
  final int asked;
  final int priced;
  final int isFinal;

  bool get sent => sentAt != null;
}

/// The rows of one tab, in the order the server sent them.
List<HandledRow> rowsOfTab(Iterable<HandledRow> rows, HandledTab tab) => [
  for (final r in rows)
    if (r.tab == tab) r,
];

class HandledCompany {
  const HandledCompany({
    required this.requestId,
    this.code = '',
    this.businessName = '',
    this.phoneE164 = '',
    this.state = 'waiting',
    this.totalCents,
    this.bestAnswer = '',
    this.bestPriceCents,
    this.bestAsked = false,
    this.isFinal = false,
    this.transit,
    this.canMeet,
    this.isResult = false,
  });

  factory HandledCompany.fromMap(Object? value) {
    final m = _map(value);
    final best = m['bestPrice'] is Map ? _map(m['bestPrice']) : null;
    return HandledCompany(
      requestId: _text(m['requestId']),
      code: _text(m['code']),
      businessName: _text(m['businessName']),
      phoneE164: _text(m['businessPhoneE164']),
      state: _text(m['state']),
      totalCents: _intOrNull(m['totalCents']),
      bestAnswer: _text(best?['answer']),
      bestPriceCents: _intOrNull(best?['priceCents']),
      bestAsked: best != null,
      isFinal: m['final'] == true,
      transit: Transit.read(m['transit']),
      canMeet: CanMeet.read(m['canMeet']),
      isResult: m['isResult'] == true,
    );
  }

  final String requestId;
  final String code;
  final String businessName;
  final String phoneE164;

  /// `waiting` | `priced` | `declined` | `no_answer`.
  final String state;
  final int? totalCents;
  final String bestAnswer;
  final int? bestPriceCents;
  final bool bestAsked;
  final bool isFinal;
  final Transit? transit;
  final CanMeet? canMeet;
  final bool isResult;

  bool get hasFinalPrice => isFinal && totalCents != null;
}

class HandledWhy {
  const HandledWhy({
    this.code = '',
    this.of = 0,
    this.days = 0,
    this.percent = 0,
    this.date = '',
  });

  factory HandledWhy.fromMap(Object? value) {
    final m = _map(value);
    return HandledWhy(
      code: _text(m['code']),
      of: _int(m['of']),
      days: _int(m['days']),
      percent: _int(m['percent']),
      date: _text(m['date']),
    );
  }

  /// `cheapest` | `fastest` | `faster_for_more` | `only_price` |
  /// `meets_date`.
  final String code;
  final int of;
  final int days;
  final int percent;
  final String date;
}

class HandledDetail {
  const HandledDetail({
    required this.row,
    this.receiverName = '',
    this.receiverPhone = '',
    this.pieces = const [],
    this.neededBy,
    this.pickupAddress = '',
    this.sentByName = '',
    this.heldByName = '',
    this.agreedByName = '',
    this.agreedAt,
    this.companies = const [],
    this.resultRequestId = '',
    this.why,
  });

  factory HandledDetail.fromResponse(Object? data) {
    final m = _map(data);
    final ask = _map(m['ask']);
    final receiver = _map(ask['receiver']);
    final result = m['result'] is Map ? _map(m['result']) : null;
    return HandledDetail(
      row: HandledRow.fromMap(ask),
      receiverName: _text(receiver['name']),
      receiverPhone: _text(receiver['phoneE164']),
      pieces: [for (final p in _list(ask['pieces'])) RequestPiece.fromMap(p)],
      neededBy: NeededBy.read(ask['neededBy']),
      pickupAddress: _text(ask['pickupAddress']),
      sentByName: _text(_map(ask['sentBy'])['name']),
      heldByName: _text(_map(ask['held'])['byName']),
      agreedByName: _text(_map(ask['agreed'])['byName']),
      agreedAt: handledTime(_map(ask['agreed'])['atMs']),
      companies: [
        for (final c in _list(m['companies'])) HandledCompany.fromMap(c),
      ],
      resultRequestId: _text(result?['requestId']),
      why: result?['why'] is Map ? HandledWhy.fromMap(result!['why']) : null,
    );
  }

  final HandledRow row;
  final String receiverName;
  final String receiverPhone;
  final List<RequestPiece> pieces;
  final NeededBy? neededBy;
  final String pickupAddress;
  final String sentByName;
  final String heldByName;
  final String agreedByName;
  final DateTime? agreedAt;
  final List<HandledCompany> companies;
  final String resultRequestId;
  final HandledWhy? why;
}

/// `platformConfig/laawolHandles`.
class HandledSettings {
  const HandledSettings({
    this.enabled = false,
    this.autoSend = false,
    this.bothDays = 7,
    this.bothPercent = 10,
    this.windowHours = 24,
    this.fastWindowHours = 6,
    this.whatsappOn = false,
    this.callPhoneE164 = '',
  });

  factory HandledSettings.fromMap(Object? value) {
    final m = _map(value);
    return HandledSettings(
      enabled: m['enabled'] == true,
      autoSend: m['autoSend'] == true,
      bothDays: _intOrNull(m['bothDays']) ?? 7,
      bothPercent: _intOrNull(m['bothPercent']) ?? 10,
      windowHours: _intOrNull(m['windowHours']) ?? 24,
      fastWindowHours: _intOrNull(m['fastWindowHours']) ?? 6,
      whatsappOn: m['whatsappOn'] == true,
      callPhoneE164: _text(m['callPhoneE164']),
    );
  }

  final bool enabled;
  final bool autoSend;
  final int bothDays;
  final int bothPercent;
  final int windowHours;
  final int fastWindowHours;
  final bool whatsappOn;
  final String callPhoneE164;

  Map<String, Object?> toMap() => {
    'enabled': enabled,
    'autoSend': autoSend,
    'bothDays': bothDays,
    'bothPercent': bothPercent,
    'windowHours': windowHours,
    'fastWindowHours': fastWindowHours,
    'whatsappOn': whatsappOn,
    'callPhoneE164': callPhoneE164,
  };

  /// The same limits the server checks; false = "Check the settings."
  bool get valid =>
      bothDays >= 1 &&
      bothDays <= 60 &&
      bothPercent >= 0 &&
      bothPercent <= 50 &&
      windowHours >= 1 &&
      windowHours <= 72 &&
      fastWindowHours >= 1 &&
      fastWindowHours <= 24 &&
      fastWindowHours <= windowHours &&
      (callPhoneE164.isEmpty ||
          RegExp(r'^\+[1-9]\d{7,14}$').hasMatch(callPhoneE164));
}

abstract class LaawolHandlesAdminApi {
  Future<List<HandledRow>> list();
  Future<HandledDetail> detail(String askId);

  /// Sends the computed price; answers what reached the customer.
  Future<HandledReach?> send(String askId);
  Future<void> hold(String askId, bool hold);
  Future<void> agreed(String askId, String requestId);
  Future<HandledSettings> settings();
  Future<HandledSettings> saveSettings(HandledSettings settings);
}

class FirebaseLaawolHandlesAdminApi implements LaawolHandlesAdminApi {
  FirebaseLaawolHandlesAdminApi({
    ContainerCallableCaller? caller,
    Future<Map<String, dynamic>?> Function()? readConfig,
  }) : _caller = caller ?? callContainerCallable,
       _readConfig = readConfig ?? _readDoc;

  final ContainerCallableCaller _caller;
  final Future<Map<String, dynamic>?> Function() _readConfig;

  static Future<Map<String, dynamic>?> _readDoc() async =>
      (await FirebaseFirestore.instance
              .collection('platformConfig')
              .doc('laawolHandles')
              .get())
          .data();

  Future<Map<String, dynamic>> _call(Map<String, Object?> payload) async {
    try {
      return _map(
        await _caller(
          'requestMessages',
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
  Future<List<HandledRow>> list() async => [
    for (final r in _list(
      (await _call({'action': 'adminHandledList'}))['asks'],
    ))
      HandledRow.fromMap(r),
  ];

  @override
  Future<HandledDetail> detail(String askId) async =>
      HandledDetail.fromResponse(
        await _call({'action': 'adminHandledDetail', 'askId': askId}),
      );

  @override
  Future<HandledReach?> send(String askId) async => HandledReach.fromMap(
    (await _call({'action': 'adminHandledSend', 'askId': askId}))['told'],
  );

  @override
  Future<void> hold(String askId, bool hold) async {
    await _call({'action': 'adminHandledHold', 'askId': askId, 'hold': hold});
  }

  @override
  Future<void> agreed(String askId, String requestId) async {
    await _call({
      'action': 'adminHandledAgreed',
      'askId': askId,
      'requestId': requestId,
    });
  }

  @override
  Future<HandledSettings> settings() async => HandledSettings.fromMap(
    await _readConfig().timeout(const Duration(seconds: 20)),
  );

  @override
  Future<HandledSettings> saveSettings(HandledSettings settings) async =>
      HandledSettings.fromMap(
        (await _call({
          'action': 'adminHandledSettings',
          'settings': settings.toMap(),
        }))['settings'],
      );
}
