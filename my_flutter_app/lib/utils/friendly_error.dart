import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_core/firebase_core.dart';

import '../l10n/app_localizations.dart';

/// What to tell a customer when an action failed: a short sentence in their
/// language, never the raw exception text (English, and sometimes a stack of
/// internals). Log the raw error with `debugPrint` where it is caught.
///
/// [fallback] is the screen's own specific sentence; without it the generic
/// "Something went wrong" is used.
String friendlyErrorText(
  AppLocalizations l10n,
  Object error, {
  String? fallback,
}) {
  final code = _code(error);
  if (const {
    'unavailable',
    'deadline-exceeded',
    'network-request-failed',
    'network',
  }.contains(code)) {
    return l10n.friendlyErrorNetwork;
  }
  if (const {'permission-denied', 'unauthenticated'}.contains(code)) {
    return l10n.friendlyErrorPermission;
  }
  return fallback ?? l10n.genericError;
}

String _code(Object error) {
  if (error is FirebaseFunctionsException) return error.code.toLowerCase();
  if (error is FirebaseException) return error.code.toLowerCase();
  final text = error.toString().toLowerCase();
  if (text.contains('network-request-failed') ||
      text.contains('socketexception')) {
    return 'network';
  }
  return '';
}
