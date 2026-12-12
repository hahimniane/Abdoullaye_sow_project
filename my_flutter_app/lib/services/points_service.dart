import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';

import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

/// Laawol points (docs: owner design 2026-12-11). The server owns every
/// number; this file only reads `getMyPoints` and sends an invite code.

enum PointsLevel { bronze, silver, gold, diamond }

PointsLevel? parsePointsLevel(Object? raw) {
  switch (raw?.toString()) {
    case 'bronze':
      return PointsLevel.bronze;
    case 'silver':
      return PointsLevel.silver;
    case 'gold':
      return PointsLevel.gold;
    case 'diamond':
      return PointsLevel.diamond;
  }
  return null;
}

/// The level thresholds the program is defined with (docs: owner rules).
const pointsLevelMins = <PointsLevel, int>{
  PointsLevel.bronze: 0,
  PointsLevel.silver: 1000,
  PointsLevel.gold: 5000,
  PointsLevel.diamond: 15000,
};

/// The level a lifetime total sits in.
PointsLevel pointsLevelForLifetime(int lifetime) {
  var level = PointsLevel.bronze;
  for (final entry in pointsLevelMins.entries) {
    if (lifetime >= entry.value) level = entry.key;
  }
  return level;
}

/// The eight badges, in the order the screen shows them.
const pointsBadgeIds = <String>[
  'first_package',
  'first_barrel',
  'invited_friend',
  'first_car',
  'first_air',
  'both_ways',
  'packages_5',
  'packages_25',
];

class PointsBadge {
  const PointsBadge({required this.id, required this.unlockedAtMs});

  final String id;

  /// 0 = still locked.
  final int unlockedAtMs;

  bool get unlocked => unlockedAtMs > 0;

  DateTime? get unlockedAt =>
      unlocked ? DateTime.fromMillisecondsSinceEpoch(unlockedAtMs) : null;
}

class PointsEntry {
  const PointsEntry({
    required this.id,
    required this.kind,
    required this.reason,
    required this.points,
    required this.code,
    required this.businessName,
    required this.friendName,
    required this.createdAtMs,
  });

  final String id;

  /// welcome | profile | first_package | package | invite | review
  final String kind;

  /// delivered | price_up | price_down | payment_cancelled | delivery_undone | ''
  final String reason;
  final int points;
  final String code;
  final String businessName;
  final String friendName;
  final int createdAtMs;

  DateTime? get createdAt =>
      createdAtMs > 0 ? DateTime.fromMillisecondsSinceEpoch(createdAtMs) : null;
}

class PointsSummary {
  const PointsSummary({
    required this.lifetime,
    required this.available,
    required this.level,
    required this.min,
    required this.next,
    required this.nextMin,
    required this.toNext,
    required this.progress,
    required this.packages,
    required this.inviteCode,
    required this.inviteUrl,
    required this.invitedBy,
    required this.canUseInviteCode,
    required this.badges,
    required this.entries,
  });

  final int lifetime;
  final int available;
  final PointsLevel level;
  final int min;

  /// The next level, or null at the top.
  final PointsLevel? next;
  final int nextMin;
  final int toNext;

  /// 0..1 towards [next].
  final double progress;
  final int packages;
  final String inviteCode;
  final String inviteUrl;
  final bool invitedBy;
  final bool canUseInviteCode;
  final List<PointsBadge> badges;
  final List<PointsEntry> entries;

  int get unlockedBadges => badges.where((b) => b.unlocked).length;
  bool get hasInviteCode => inviteCode.isNotEmpty;
}

int _int(Object? v) {
  if (v is num) return v.toInt();
  return int.tryParse('${v ?? ''}') ?? 0;
}

String _text(Object? v) => (v ?? '').toString().trim();

/// The `getMyPoints` answer: null when points are off for this person
/// (`enabled: false`) or the answer is not understood - the screens then show
/// nothing at all about points.
PointsSummary? parsePointsSummary(Object? raw) {
  if (raw is! Map || raw['enabled'] != true) return null;
  final level = parsePointsLevel(raw['level']) ?? PointsLevel.bronze;
  final byId = <String, int>{};
  final rawBadges = raw['badges'];
  if (rawBadges is List) {
    for (final b in rawBadges) {
      if (b is Map) byId[_text(b['id'])] = _int(b['unlockedAtMs']);
    }
  }
  // Always the eight, in a fixed order; one the server omitted is locked.
  final badges = [
    for (final id in pointsBadgeIds)
      PointsBadge(id: id, unlockedAtMs: byId[id] ?? 0),
  ];
  final entries = <PointsEntry>[];
  final rawEntries = raw['entries'];
  if (rawEntries is List) {
    for (final e in rawEntries) {
      if (e is! Map) continue;
      entries.add(
        PointsEntry(
          id: _text(e['id']),
          kind: _text(e['kind']),
          reason: _text(e['reason']),
          points: _int(e['points']),
          code: _text(e['code']),
          businessName: _text(e['businessName']),
          friendName: _text(e['friendName']),
          createdAtMs: _int(e['createdAtMs']),
        ),
      );
    }
  }
  final progress = raw['progress'] is num
      ? (raw['progress'] as num).toDouble().clamp(0.0, 1.0)
      : 0.0;
  return PointsSummary(
    lifetime: _int(raw['lifetime']),
    available: _int(raw['available']),
    level: level,
    min: _int(raw['min']),
    next: parsePointsLevel(raw['next']),
    nextMin: _int(raw['nextMin']),
    toNext: _int(raw['toNext']),
    progress: progress,
    packages: _int(raw['packages']),
    inviteCode: _text(raw['inviteCode']),
    inviteUrl: _text(raw['inviteUrl']),
    invitedBy: raw['invitedBy'] == true,
    canUseInviteCode: raw['canUseInviteCode'] == true,
    badges: badges,
    entries: entries,
  );
}

/// Why the server refused an invite code.
enum PointsInviteFailureReason { invalid, ownCode, alreadySet, notNew, other }

PointsInviteFailureReason parsePointsInviteFailure(String? message) {
  final m = (message ?? '').toLowerCase();
  if (m.contains('invite_code_invalid')) {
    return PointsInviteFailureReason.invalid;
  }
  if (m.contains('invite_own_code')) return PointsInviteFailureReason.ownCode;
  if (m.contains('invite_already_set')) {
    return PointsInviteFailureReason.alreadySet;
  }
  if (m.contains('invite_not_new')) return PointsInviteFailureReason.notNew;
  return PointsInviteFailureReason.other;
}

class PointsInviteFailure implements Exception {
  const PointsInviteFailure(this.reason);
  final PointsInviteFailureReason reason;
}

abstract interface class PointsService {
  /// Null when points are off for this person.
  Future<PointsSummary?> fetch();

  /// The inviter's name. Throws [PointsInviteFailure].
  Future<String> useInviteCode(String code);
}

class CallablePointsService implements PointsService {
  const CallablePointsService({this.caller = callContainerCallable});

  final ContainerCallableCaller caller;

  @override
  Future<PointsSummary?> fetch() async =>
      parsePointsSummary(await caller('getMyPoints', const {}));

  @override
  Future<String> useInviteCode(String code) async {
    try {
      final data = await caller('usePointsInviteCode', {'code': code.trim()});
      return data is Map ? _text(data['inviterName']) : '';
    } on FirebaseFunctionsException catch (error) {
      throw PointsInviteFailure(parsePointsInviteFailure(error.message));
    }
  }
}
