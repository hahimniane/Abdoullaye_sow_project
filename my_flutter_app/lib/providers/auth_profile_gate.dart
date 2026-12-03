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
