/// Whether a Firebase auth event for [eventUid] may keep the profile that is
/// already loaded for [loadedProfileUid].
///
/// Signing in runs two things at once: `authenticate()` loads the account's
/// profile (role, business, permissions) itself, and Firebase's
/// `authStateChanges` stream announces the same sign-in a moment later. The
/// announcement used to wipe the profile `authenticate()` had just loaded and
/// start over, so a screen reading the role in that gap saw "no role" and sent
/// a staff member to the customer pages. An event for the account whose
/// profile is already loaded is only a reason to refresh it, never to throw it
/// away. A different account, or a sign-out, always starts clean.
bool authEventKeepsLoadedProfile({
  required String? loadedProfileUid,
  required String? eventUid,
}) {
  if (eventUid == null || eventUid.isEmpty) return false;
  return loadedProfileUid == eventUid;
}

/// Whether a session with no profile loaded is something to stop for when the
/// app opens.
///
/// A guest (anonymous) session never has a profile: it belongs to a customer
/// who sent a request or a booking without an account. It is kept on the phone
/// and comes back the next time the app opens, so stopping for it left that
/// customer on the opening screen, asked to verify an email they never gave.
/// A guest goes on to the customer screens like anyone signed out. Every other
/// account without a profile is still reported, so an invited staff member is
/// never shown customer screens by mistake.
bool profileGapStopsStartup({required bool anonymous}) => !anonymous;

/// Whether a profile lookup that just finished should open the business
/// screens (owner report 2026-12-26: a business owner signed in with a phone
/// code from a customer screen - My activity, a tracking page - and stayed on
/// the customer home, because those screens return where they started).
///
/// True when the account had no business access before the lookup and has it
/// now, after the app has opened. The opening itself is routed by the splash
/// screen, so it never counts. The root router then switches to the business
/// screens unless the screen already went there itself.
bool lookupOpensBusinessSide({
  required bool initializing,
  required bool hadBusinessAccess,
  required bool hasBusinessAccess,
}) => !initializing && !hadBusinessAccess && hasBusinessAccess;

/// How long to wait before reading a signed-in account's profile again after
/// the lookup failed (a weak network, a cold server), or null to stop trying.
/// Without it the app showed the customer screens to a business account until
/// it was closed and opened again. Returning to the app also tries again.
Duration? profileRetryDelay(int attempt) {
  const delays = [
    Duration(seconds: 5),
    Duration(seconds: 15),
    Duration(seconds: 30),
    Duration(seconds: 60),
  ];
  if (attempt < 0 || attempt >= delays.length) return null;
  return delays[attempt];
}
