import 'package:firebase_auth/firebase_auth.dart';

import 'social_sign_in.dart';

/// How a person proves who they are before their account is deleted: with
/// the sign-in method the account actually uses.
enum AccountDeletionProof {
  /// An email + password account.
  password,

  /// Signed in with Google: Google confirms it again.
  google,

  /// Signed in with Apple: Apple confirms it again.
  apple,

  /// A phone-only account (or anything else without a password): the
  /// server's own recent-sign-in check is the proof.
  phone,
}

/// The proof an account needs, from its Firebase provider ids
/// (`user.providerData[].providerId`). A password provider wins, because
/// that account has a password to type; then Google, then Apple.
AccountDeletionProof accountDeletionProofFor(Iterable<String> providerIds) {
  final ids = providerIds.toSet();
  if (ids.contains('password')) return AccountDeletionProof.password;
  if (ids.contains('google.com')) return AccountDeletionProof.google;
  if (ids.contains('apple.com')) return AccountDeletionProof.apple;
  return AccountDeletionProof.phone;
}

/// The person closed the Google/Apple sheet: nothing is deleted and the
/// screen stays quiet.
class AccountDeletionCancelled implements Exception {
  const AccountDeletionCancelled();
}

/// Re-confirms the signed-in person with the method they signed in with.
/// [reauthenticate] is `user.reauthenticateWithCredential`; [source] gets a
/// fresh Google/Apple credential. Throws [AccountDeletionCancelled] when the
/// Google/Apple sheet is closed; Firebase refusals pass through.
Future<void> reauthenticateForDeletion({
  required AccountDeletionProof proof,
  required String email,
  required String password,
  required Future<void> Function(AuthCredential credential) reauthenticate,
  required SocialCredentialSource source,
}) async {
  switch (proof) {
    case AccountDeletionProof.password:
      await reauthenticate(
        EmailAuthProvider.credential(email: email, password: password),
      );
    case AccountDeletionProof.google:
    case AccountDeletionProof.apple:
      final social = await source.obtain(
        proof == AccountDeletionProof.google
            ? SocialProvider.google
            : SocialProvider.apple,
      );
      if (social == null) throw const AccountDeletionCancelled();
      await reauthenticate(social.credential);
    case AccountDeletionProof.phone:
      break;
  }
}
