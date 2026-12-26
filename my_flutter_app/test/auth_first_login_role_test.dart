import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/providers/auth_profile_gate.dart';

/// Regression: on a first login (seen on Android) a staff member landed on the
/// customer screens and only a second login showed the right ones. The late
/// `authStateChanges` event for the account `authenticate()` had just loaded
/// wiped its profile, and the login screen read the role in that gap.
void main() {
  group('authEventKeepsLoadedProfile', () {
    test('keeps the profile of the account that is already loaded', () {
      expect(
        authEventKeepsLoadedProfile(
          loadedProfileUid: 'staff-1',
          eventUid: 'staff-1',
        ),
        isTrue,
      );
    });

    test('starts clean for a different account', () {
      expect(
        authEventKeepsLoadedProfile(
          loadedProfileUid: 'staff-1',
          eventUid: 'customer-2',
        ),
        isFalse,
      );
    });

    test('starts clean when nothing is loaded yet', () {
      expect(
        authEventKeepsLoadedProfile(
          loadedProfileUid: null,
          eventUid: 'staff-1',
        ),
        isFalse,
      );
    });

    test('a sign-out event never keeps a profile', () {
      for (final eventUid in <String?>[null, '']) {
        expect(
          authEventKeepsLoadedProfile(
            loadedProfileUid: 'staff-1',
            eventUid: eventUid,
          ),
          isFalse,
        );
      }
    });
  });

  group('profileGapStopsStartup', () {
    test('a guest who sent a request is never held on the opening screen', () {
      expect(profileGapStopsStartup(anonymous: true), isFalse);
    });

    test('a real account with no profile is still reported', () {
      expect(profileGapStopsStartup(anonymous: false), isTrue);
    });
  });

  group('AuthProvider uses the gate', () {
    final source = File('lib/providers/auth_provider.dart').readAsStringSync();

    test('a guest session with no profile raises no startup issue', () {
      final lookup = source.substring(
        source.indexOf('Future<void> _checkUserRoleOnce()'),
        source.indexOf('Future<void> sendCurrentUserEmailVerification()'),
      );
      // Both ways a profile can be absent - not there, or not readable - ask
      // the gate before stopping the app on its opening screen.
      expect(
        RegExp(
          r'if \(profileGapStopsStartup\(anonymous: signedInUser\.isAnonymous\)\) \{\s*'
          r'_initializationIssue = AuthInitializationIssue\.profileMissing;',
        ).hasMatch(lookup),
        isTrue,
      );
      expect(
        RegExp(
          r'if \(profileGapStopsStartup\(anonymous: signedInUser\.isAnonymous\)\) \{\s*'
          r'_initializationIssue = AuthInitializationIssue\.profileUnavailable;',
        ).hasMatch(lookup),
        isTrue,
      );
      expect(
        'AuthInitializationIssue.profileMissing;'.allMatches(lookup).length,
        1,
      );
      expect(
        'AuthInitializationIssue.profileUnavailable;'.allMatches(lookup).length,
        1,
      );
    });

    test('a late sign-in event does not wipe a loaded profile', () {
      final handler = source.substring(
        source.indexOf('Future<void> _onAuthStateChanged'),
        source.indexOf('int _authEventGeneration'),
      );
      expect(handler, contains('authEventKeepsLoadedProfile('));
      expect(
        RegExp(
          r'if \(!authEventKeepsLoadedProfile\([^)]*\)\) \{\s*_clearProfileState\(\);',
        ).hasMatch(handler),
        isTrue,
        reason:
            'the profile may only be cleared when the event is for a '
            'different account than the one already loaded',
      );
    });

    test('the loaded account is remembered and forgotten with the profile', () {
      expect(source, contains('String? _profileUid;'));
      expect(source, contains('_profileUid = signedInUser.uid;'));
      final clear = source.substring(
        source.indexOf('void _clearProfileState()'),
        source.indexOf('List<String> _stringList'),
      );
      expect(clear, contains('_profileUid = null;'));
    });

    test('a failed refresh does not downgrade a loaded account', () {
      final start = source.indexOf(
        "debugPrint('❌ Error checking user role: \$e');",
      );
      final catchBlock = source.substring(
        start,
        source.indexOf('} finally {', start),
      );
      expect(catchBlock, contains('_profileUid != _auth.currentUser?.uid'));
    });

    test('invitation activation looks again before giving up', () {
      expect(source, contains('for (var attempt = 0; attempt < 2; attempt++)'));
      expect(source, contains("httpsCallable('acceptAccessInvitation')"));
      expect(source, contains('if (userDoc.exists) break;'));
    });
  });

  // Owner report 2026-12-26: a business owner who signed in with a phone code
  // from a customer page stayed on the customer home.
  group('lookupOpensBusinessSide', () {
    test('a lookup that brings business access opens the business side', () {
      expect(
        lookupOpensBusinessSide(
          initializing: false,
          hadBusinessAccess: false,
          hasBusinessAccess: true,
        ),
        isTrue,
      );
    });

    test('the opening is routed by the splash screen, never here', () {
      expect(
        lookupOpensBusinessSide(
          initializing: true,
          hadBusinessAccess: false,
          hasBusinessAccess: true,
        ),
        isFalse,
      );
    });

    test('a refresh of a business account does nothing', () {
      expect(
        lookupOpensBusinessSide(
          initializing: false,
          hadBusinessAccess: true,
          hasBusinessAccess: true,
        ),
        isFalse,
      );
    });

    test('a customer stays a customer', () {
      expect(
        lookupOpensBusinessSide(
          initializing: false,
          hadBusinessAccess: false,
          hasBusinessAccess: false,
        ),
        isFalse,
      );
    });
  });

  group('profileRetryDelay', () {
    test('tries four times, further apart, then stops', () {
      final delays = [for (var i = 0; i < 6; i++) profileRetryDelay(i)];
      expect(delays.take(4).every((d) => d != null), isTrue);
      expect(delays[4], isNull);
      expect(delays[5], isNull);
      for (var i = 1; i < 4; i++) {
        expect(delays[i]! > delays[i - 1]!, isTrue);
      }
      expect(profileRetryDelay(-1), isNull);
    });

    test('a failed lookup schedules a retry; coming back tries again', () {
      final source = File(
        'lib/providers/auth_provider.dart',
      ).readAsStringSync();
      expect(source, contains('lookupFailed = true;'));
      expect(source, contains('_scheduleProfileRetry(signedInUser.uid)'));
      expect(source, contains('Future<void> retryProfileIfMissing()'));
      final router = File(
        'lib/widgets/business_access_router.dart',
      ).readAsStringSync();
      expect(router, contains('retryProfileIfMissing()'));
    });
  });
}
