import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'points_service.dart';

/// What this phone last celebrated for one person: the newest history entry
/// it showed and the badges it already congratulated.
class PointsCelebrationMemory {
  const PointsCelebrationMemory({
    required this.lastEntryMs,
    required this.badgeIds,
  });

  final int lastEntryMs;
  final Set<String> badgeIds;
}

/// What to show now: one "points arrived" pop-up, then one per new badge.
class PointsCelebration {
  const PointsCelebration({
    required this.earned,
    required this.earnedEntries,
    required this.reachedLevel,
    required this.newBadgeIds,
  });

  /// The sum of the new positive entries; 0 = no Earned pop-up.
  final int earned;
  final List<PointsEntry> earnedEntries;

  /// Set only when the new entries moved the person up a level.
  final PointsLevel? reachedLevel;
  final List<String> newBadgeIds;

  bool get isEmpty => earned <= 0 && newBadgeIds.isEmpty;
}

int _newestEntryMs(PointsSummary s) =>
    s.entries.fold<int>(0, (m, e) => e.createdAtMs > m ? e.createdAtMs : m);

Set<String> _unlockedIds(PointsSummary s) => {
  for (final b in s.badges)
    if (b.unlocked) b.id,
};

/// How long after joining the welcome gift may still be cheered on a phone
/// that has never shown it.
const Duration welcomeFreshFor = Duration(days: 2);

/// What this phone remembers after seeing [s].
PointsCelebrationMemory memoryFor(PointsSummary s) => PointsCelebrationMemory(
  lastEntryMs: _newestEntryMs(s),
  badgeIds: _unlockedIds(s),
);

/// Pure: what to celebrate for [s] given what was celebrated before.
///
/// [last] null = first time on this phone for this person: old history is
/// never celebrated, except a history that is only the welcome gift (and the
/// profile bonus) given in the last [welcomeFreshFor], which is celebrated
/// once, summed. An older gift is never cheered again: the phone's memory
/// can be lost (reinstall, new phone, cleared data) and the owner saw
/// "+100 Welcome" after every update (2026-12-23). Negative entries never
/// celebrate; they still move the remembered position forward.
PointsCelebration? planCelebration(
  PointsSummary s,
  PointsCelebrationMemory? last, {
  int? nowMs,
}) {
  final List<PointsEntry> fresh;
  final List<String> badges;
  if (last == null) {
    // The very first read of a brand-new account holds only the welcome gift
    // and, when the name/country already exist, the profile bonus: both are
    // celebrated once, together.
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final oldest = now - welcomeFreshFor.inMilliseconds;
    final onlyGifts =
        s.entries.isNotEmpty &&
        s.entries.every(
          (e) =>
              (e.kind == 'welcome' || e.kind == 'profile') &&
              e.points > 0 &&
              e.createdAtMs > 0 &&
              e.createdAtMs >= oldest,
        );
    fresh = onlyGifts ? s.entries : const [];
    badges = const [];
  } else {
    fresh = [
      for (final e in s.entries)
        if (e.createdAtMs > last.lastEntryMs) e,
    ];
    badges = [
      for (final b in s.badges)
        if (b.unlocked && !last.badgeIds.contains(b.id)) b.id,
    ];
  }
  final positive = fresh.where((e) => e.points > 0).toList()
    ..sort((a, b) => a.createdAtMs.compareTo(b.createdAtMs));
  final earned = positive.fold<int>(0, (sum, e) => sum + e.points);
  PointsLevel? reached;
  if (earned > 0 && last != null) {
    final delta = fresh.fold<int>(0, (sum, e) => sum + e.points);
    final before = pointsLevelForLifetime(s.lifetime - delta);
    if (s.level.index > before.index) reached = s.level;
  }
  final plan = PointsCelebration(
    earned: earned,
    earnedEntries: positive,
    reachedLevel: reached,
    newBadgeIds: badges,
  );
  return plan.isEmpty ? null : plan;
}

/// Tells the Points flow to read again (a `{type: points}` push arrived while
/// the app is open); the pop-up then shows from the fresh answer.
final ValueNotifier<int> pointsRefreshSignal = ValueNotifier<int>(0);

/// True for the data of a Laawol points push.
bool isPointsPush(Map<String, dynamic> data) => data['type'] == 'points';

/// Called by the push service for every foreground message.
void notePointsPush(Map<String, dynamic> data) {
  if (isPointsPush(data)) pointsRefreshSignal.value++;
}

String? _firebaseUid() {
  try {
    return FirebaseAuth.instance.currentUser?.uid;
  } catch (_) {
    return null;
  }
}

/// Remembers per person (SharedPreferences) what was celebrated. Checks run
/// one at a time, so the home card and the Points page loading together
/// never show the same pop-up twice.
class PointsCelebrator {
  PointsCelebrator({String? Function()? uid}) : _uid = uid ?? _firebaseUid;

  static final PointsCelebrator shared = PointsCelebrator();

  final String? Function() _uid;
  Future<void> _queue = Future<void>.value();

  static String _entryKey(String uid) => 'points_celebrated_entry_ms_$uid';
  static String _badgeKey(String uid) => 'points_celebrated_badges_$uid';

  /// What to celebrate now for [s]; the answer is remembered at once.
  Future<PointsCelebration?> check(PointsSummary s) {
    final done = Completer<PointsCelebration?>();
    _queue = _queue.then((_) async {
      try {
        done.complete(await _check(s));
      } catch (_) {
        done.complete(null);
      }
    });
    return done.future;
  }

  Future<PointsCelebration?> _check(PointsSummary s) async {
    final uid = _uid();
    if (uid == null || uid.isEmpty) return null;
    final prefs = await SharedPreferences.getInstance();
    final seen = prefs.containsKey(_entryKey(uid));
    final last = seen
        ? PointsCelebrationMemory(
            lastEntryMs: prefs.getInt(_entryKey(uid)) ?? 0,
            badgeIds: (prefs.getStringList(_badgeKey(uid)) ?? const []).toSet(),
          )
        : null;
    final plan = planCelebration(s, last);
    final now = memoryFor(s);
    // Never move backwards (a stale answer must not re-arm old pop-ups).
    final entryMs = last == null || now.lastEntryMs > last.lastEntryMs
        ? now.lastEntryMs
        : last.lastEntryMs;
    await prefs.setInt(_entryKey(uid), entryMs);
    await prefs.setStringList(
      _badgeKey(uid),
      {...?last?.badgeIds, ...now.badgeIds}.toList(),
    );
    return plan;
  }
}
