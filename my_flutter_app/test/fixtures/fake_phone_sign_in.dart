import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/phone_sign_in_screen.dart';
import 'package:my_flutter_app/services/phone_accounts.dart';

/// A [PhoneSignInClient] for widget tests (it stands in for AuthProvider):
/// records every call and answers as told.
class FakePhoneSignIn implements PhoneSignInClient {
  final requests = <PhoneCodeRequest>[];
  final verified = <String>[];

  /// Thrown by the next requestCode (then cleared).
  Object? requestError;

  /// When set, requestCode waits for it.
  Completer<void>? requestGate;
  PhoneLoginChallenge challenge = const PhoneLoginChallenge(
    challengeId: 'c1',
    lastTwo: '00',
  );

  /// What codeStatus answers (the next ones, then the last repeats).
  final statuses = <WhatsAppDelivery>[];
  int statusPolls = 0;

  @override
  Future<WhatsAppDelivery> codeStatus(String challengeId) async {
    statusPolls += 1;
    if (statuses.isEmpty) return WhatsAppDelivery.pending;
    return statuses.length > 1 ? statuses.removeAt(0) : statuses.first;
  }

  Object? verifyError;
  PhoneCodeVerified verifyAnswer = const PhoneCodeVerified(
    customToken: 'token',
    uid: 'u1',
  );

  int smsStarts = 0;
  String? smsPhone;
  ValueChanged<PhoneVerificationSession>? smsCodeSent;
  final smsCodes = <String>[];
  bool Function()? smsShouldComplete;
  Future<void> Function()? smsOnSignedIn;
  ValueChanged<Object>? smsOnFailed;

  /// When set, completeSmsSignIn waits for it (then throws [smsCompleteError]).
  Completer<void>? smsCompleteGate;
  Object? smsCompleteError;

  @override
  Future<PhoneLoginChallenge> requestCode(PhoneCodeRequest request) async {
    requests.add(request);
    final gate = requestGate;
    if (gate != null) await gate.future;
    final error = requestError;
    if (error != null) {
      requestError = null;
      throw error;
    }
    return challenge;
  }

  @override
  Future<PhoneCodeVerified> verifyCode({
    required PhoneCodeRequest request,
    required String challengeId,
    required String code,
  }) async {
    verified.add('$challengeId:$code');
    final error = verifyError;
    if (error != null) throw error;
    return verifyAnswer;
  }

  @override
  Future<void> startSmsSignIn({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onSignedIn,
    required ValueChanged<Object> onFailed,
    required bool Function() shouldCompleteAutomaticSignIn,
    int? resendToken,
  }) async {
    smsStarts += 1;
    smsPhone = phoneNumber;
    smsCodeSent = onCodeSent;
    smsShouldComplete = shouldCompleteAutomaticSignIn;
    smsOnSignedIn = onSignedIn;
    smsOnFailed = onFailed;
  }

  @override
  Future<void> completeSmsSignIn({
    required String verificationId,
    required String smsCode,
  }) async {
    smsCodes.add('$verificationId:$smsCode');
    final gate = smsCompleteGate;
    if (gate != null) await gate.future;
    final error = smsCompleteError;
    if (error != null) throw error;
  }
}
