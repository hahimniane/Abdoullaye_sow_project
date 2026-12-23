/// The first-open "how the app works" tour (app 1.0.52,
/// docs/designs/first-open-tour/BUILD.md): four picture cards, then two
/// spotlights over the real home screen.
///
/// The owner's rule: show it the VERY FIRST time someone opens the app -
/// never after an update, never after a reinstall or on a new phone for an
/// account that already used the app, never for staff, business owners or
/// admins. This file is the decision, kept pure ([decideFirstOpenTour],
/// [phoneUsedBefore]) and unit-tested; [FirstOpenTourService] only gathers
/// the facts and writes the done flags.
library;

import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The phone flag: set once the tour was seen, skipped, or found not needed.
const firstOpenTourPrefKey = 'first_open_tour_done';

/// Per account: this phone already wrote (or found) the done flag on
/// `users/{uid}.app_tour`, so it is not read or written again.
String firstOpenTourProfileSyncedKey(String uid) =>
    'first_open_tour_profile_synced_$uid';

/// The tour's version, saved with the done flag. Raise it only if a new
/// tour must be shown again to everyone.
const firstOpenTourVersion = 1;

/// The profile field: `users/{uid}.app_tour = {done, version, at}`.
const firstOpenTourProfileField = 'app_tour';

/// Anything older than this predates the tour (1.0.52 was built on
/// 12/23/2026): an install, a guest session or an account made before it
/// belongs to someone who already used an older app.
final firstOpenTourCutoff = DateTime.utc(2026, 12, 23);

/// Keys of ours that say nothing about an older version having run. Any key
/// a FRESH install writes before the customer home's first frame must be
/// listed here, or that fresh install would be taken for an old phone.
const firstOpenTourOwnPrefKeys = <String>{firstOpenTourPrefKey};

/// An update, told apart from a fresh install: the app was replaced well
/// after it was first installed. (Android: `lastUpdateTime` vs
/// `firstInstallTime`; iOS: the app bundle's date vs the Documents folder's.)
const firstOpenTourUpdateGap = Duration(hours: 1);

/// True when this phone ran an app from before the tour, from what older
/// versions leave behind:
/// - [otherPrefKeys]: any key the app saved (language, a draft, points,
///   printer, invite code ...). Older versions write none at launch, so a
///   fresh install has none when the home first shows.
/// - [installTime] before [cutoff]: installed before the tour existed.
/// - [updateTime] more than [firstOpenTourUpdateGap] after [installTime]:
///   the app was updated, so an older version ran first. (Once the tour code
///   has run, the phone flag decides instead, so a later update of a phone
///   that already saw the tour never matters here.)
/// - [guestSessionCreatedAt] before [cutoff]: a guest session (a package
///   sent without an account) made by an older version.
bool phoneUsedBefore({
  required bool otherPrefKeys,
  DateTime? installTime,
  DateTime? updateTime,
  DateTime? guestSessionCreatedAt,
  DateTime? cutoff,
}) {
  final before = cutoff ?? firstOpenTourCutoff;
  if (otherPrefKeys) return true;
  if (installTime != null && installTime.isBefore(before)) return true;
  if (installTime != null &&
      updateTime != null &&
      updateTime.difference(installTime) > firstOpenTourUpdateGap) {
    return true;
  }
  if (guestSessionCreatedAt != null && guestSessionCreatedAt.isBefore(before)) {
    return true;
  }
  return false;
}

/// What to do on this open.
@immutable
class TourDecision {
  const TourDecision({
    this.show = false,
    this.markPhone = false,
    this.markProfile = false,
  });

  /// Show the tour now. The done flags are written when it closes.
  final bool show;

  /// Set the phone flag now, silently.
  final bool markPhone;

  /// Write the done flag on the signed-in profile now, silently.
  final bool markProfile;

  @override
  bool operator ==(Object other) =>
      other is TourDecision &&
      other.show == show &&
      other.markPhone == markPhone &&
      other.markProfile == markProfile;

  @override
  int get hashCode => Object.hash(show, markPhone, markProfile);

  @override
  String toString() =>
      'TourDecision(show: $show, markPhone: $markPhone, '
      'markProfile: $markProfile)';
}

/// The rule, pure.
///
/// - [hasBusinessDashboardAccess] (staff, business owners, admins): never.
/// - [signedIn] means a real account (not a guest session).
///   [profileDone] is what `users/{uid}.app_tour.done` says: true, false,
///   or null when it could not be read.
/// - [accountCreatedAt] before [cutoff]: the account used an older app.
/// - [phoneDone]: this phone saw (or skipped) the tour.
/// - [usedBefore]: [phoneUsedBefore].
TourDecision decideFirstOpenTour({
  required bool hasBusinessDashboardAccess,
  required bool phoneDone,
  required bool usedBefore,
  required bool signedIn,
  bool? profileDone,
  bool profileSynced = false,
  DateTime? accountCreatedAt,
  DateTime? cutoff,
}) {
  final before = cutoff ?? firstOpenTourCutoff;
  if (hasBusinessDashboardAccess) {
    // A business phone is not a new customer's phone.
    return TourDecision(markPhone: !phoneDone);
  }
  if (signedIn && profileDone == true) {
    // Seen on another phone, or before a reinstall.
    return TourDecision(markPhone: !phoneDone);
  }
  final oldAccount =
      signedIn && accountCreatedAt != null && accountCreatedAt.isBefore(before);
  if (phoneDone || usedBefore || oldAccount) {
    // A guest who finished the tour and then signed in carries it to the
    // account, so a new phone or a reinstall never shows it again.
    return TourDecision(
      markPhone: !phoneDone,
      markProfile: signedIn && !profileSynced,
    );
  }
  if (signedIn && profileDone == null) {
    // The profile could not be read: maybe it says done. Ask next time
    // rather than show it twice.
    return const TourDecision();
  }
  return const TourDecision(show: true);
}

/// Who is looking at the home, as the tour needs to know it.
@immutable
class TourAccount {
  const TourAccount({
    this.hasBusinessDashboardAccess = false,
    this.uid,
    this.accountCreatedAt,
    this.guestSessionCreatedAt,
  });

  /// Staff, business owner or admin.
  final bool hasBusinessDashboardAccess;

  /// A real (not guest) account; null when signed out or a guest session.
  final String? uid;

  /// When the account was made (Firebase Auth `metadata.creationTime`).
  final DateTime? accountCreatedAt;

  /// When this phone's guest session was made, for a guest session.
  final DateTime? guestSessionCreatedAt;

  bool get signedIn => uid != null && uid!.isNotEmpty;
}

/// The done flag on `users/{uid}`, behind an interface so tests never touch
/// Firebase.
abstract class TourProfileStore {
  /// `users/{uid}.app_tour.done`; null when it cannot be read.
  Future<bool?> isDone(String uid);

  /// Writes `users/{uid}.app_tour`; false when refused or offline.
  Future<bool> markDone(String uid);
}

/// The real profile, in Firestore.
class FirestoreTourProfileStore implements TourProfileStore {
  FirestoreTourProfileStore({FirebaseFirestore? firestore})
    : _firestore = firestore;

  final FirebaseFirestore? _firestore;

  DocumentReference<Map<String, dynamic>> _doc(String uid) =>
      (_firestore ?? FirebaseFirestore.instance).collection('users').doc(uid);

  @override
  Future<bool?> isDone(String uid) async {
    try {
      final snap = await _doc(uid).get().timeout(const Duration(seconds: 8));
      final tour = snap.data()?[firstOpenTourProfileField];
      return tour is Map && tour['done'] == true;
    } catch (error) {
      debugPrint('Tour flag unreadable: $error');
      return null;
    }
  }

  @override
  Future<bool> markDone(String uid) async {
    try {
      await _doc(uid)
          .set({
            firstOpenTourProfileField: {
              'done': true,
              'version': firstOpenTourVersion,
              'at': FieldValue.serverTimestamp(),
            },
          }, SetOptions(merge: true))
          .timeout(const Duration(seconds: 8));
      return true;
    } catch (error) {
      // The phone flag still holds. (Security rules that do not list
      // `app_tour` refuse this write: see docs/designs/first-open-tour.)
      debugPrint('Tour flag not saved on the profile: $error');
      return false;
    }
  }
}

/// When the app was installed and last updated, null when unknown.
typedef TourInstallTimes = ({DateTime? installed, DateTime? updated});

Future<TourInstallTimes> _platformInstallTimes() async {
  try {
    final info = await PackageInfo.fromPlatform().timeout(
      const Duration(seconds: 3),
    );
    return (installed: info.installTime, updated: info.updateTime);
  } catch (_) {
    return (installed: null, updated: null);
  }
}

/// Gathers the facts, asks [decideFirstOpenTour], and writes the flags.
/// Every failure is quiet: no storage or no network never shows the tour by
/// mistake to a known account, and never blocks the home.
class FirstOpenTourService {
  FirstOpenTourService({
    TourProfileStore? profiles,
    Future<SharedPreferences> Function()? preferences,
    Future<TourInstallTimes> Function()? installTimes,
    DateTime? cutoff,
  }) : _profiles = profiles,
       _preferences = preferences ?? SharedPreferences.getInstance,
       _installTimes = installTimes ?? _platformInstallTimes,
       cutoff = cutoff ?? firstOpenTourCutoff;

  static final FirstOpenTourService shared = FirstOpenTourService();

  final TourProfileStore? _profiles;
  final Future<SharedPreferences> Function() _preferences;
  final Future<TourInstallTimes> Function() _installTimes;
  final DateTime cutoff;

  TourProfileStore get profiles => _profiles ?? FirestoreTourProfileStore();

  Future<SharedPreferences?> _prefs() async {
    try {
      return await _preferences().timeout(const Duration(seconds: 3));
    } catch (error) {
      debugPrint('Tour: no phone storage: $error');
      return null;
    }
  }

  /// Decides for [account] and writes what the decision says; true when
  /// the tour should be shown now.
  Future<bool> shouldShow(TourAccount account) async {
    final prefs = await _prefs();
    // No storage: the flag could never be kept, so it would show on every
    // open. Never show it then.
    if (prefs == null) return false;
    final phoneDone = prefs.getBool(firstOpenTourPrefKey) == true;
    final uid = account.uid;
    final signedIn = account.signedIn;
    final synced =
        signedIn && prefs.getBool(firstOpenTourProfileSyncedKey(uid!)) == true;

    var usedBefore = false;
    if (!phoneDone && !account.hasBusinessDashboardAccess) {
      final otherKeys = prefs.getKeys().any(
        (k) =>
            !firstOpenTourOwnPrefKeys.contains(k) &&
            !k.startsWith('first_open_tour_'),
      );
      final times = otherKeys
          ? (installed: null, updated: null)
          : await _installTimes();
      usedBefore = phoneUsedBefore(
        otherPrefKeys: otherKeys,
        installTime: times.installed,
        updateTime: times.updated,
        guestSessionCreatedAt: account.guestSessionCreatedAt,
        cutoff: cutoff,
      );
    }

    // The profile is read only when it can change the answer: a phone that
    // is about to show the tour to a signed-in person.
    bool? profileDone;
    final oldAccount =
        account.accountCreatedAt != null &&
        account.accountCreatedAt!.isBefore(cutoff);
    if (signedIn &&
        !account.hasBusinessDashboardAccess &&
        !phoneDone &&
        !usedBefore &&
        !oldAccount) {
      profileDone = await profiles.isDone(uid!);
    }

    final decision = decideFirstOpenTour(
      hasBusinessDashboardAccess: account.hasBusinessDashboardAccess,
      phoneDone: phoneDone,
      usedBefore: usedBefore,
      signedIn: signedIn,
      profileDone: profileDone,
      profileSynced: synced || profileDone == true,
      accountCreatedAt: account.accountCreatedAt,
      cutoff: cutoff,
    );
    if (decision.markPhone) await _markPhone(prefs);
    if (signedIn && profileDone == true && !synced) {
      await _setSynced(prefs, uid!);
    }
    if (decision.markProfile) await _markProfile(prefs, uid!);
    return decision.show;
  }

  /// The tour closed (finished, skipped or backed out of): never again on
  /// this phone, nor for [uid] on any phone.
  Future<void> markDone({String? uid}) async {
    final prefs = await _prefs();
    if (prefs != null) await _markPhone(prefs);
    if (uid != null && uid.isNotEmpty) {
      if (prefs == null) {
        await profiles.markDone(uid);
      } else {
        await _markProfile(prefs, uid);
      }
    }
  }

  Future<void> _markPhone(SharedPreferences prefs) async {
    try {
      await prefs.setBool(firstOpenTourPrefKey, true);
    } catch (error) {
      debugPrint('Tour flag not saved on the phone: $error');
    }
  }

  Future<void> _markProfile(SharedPreferences prefs, String uid) async {
    if (await profiles.markDone(uid)) await _setSynced(prefs, uid);
  }

  Future<void> _setSynced(SharedPreferences prefs, String uid) async {
    try {
      await prefs.setBool(firstOpenTourProfileSyncedKey(uid), true);
    } catch (_) {}
  }
}
