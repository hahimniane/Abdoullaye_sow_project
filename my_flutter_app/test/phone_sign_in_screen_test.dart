import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/phone_sign_in_screen.dart';
import 'package:my_flutter_app/screens/phone_verification_screen.dart';
import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuthException;
import 'package:my_flutter_app/services/app_analytics.dart';
import 'package:my_flutter_app/services/phone_accounts.dart';

import 'fixtures/fake_phone_sign_in.dart';

PhoneAccountFailure _refusal(String reason, {int? attemptsLeft}) =>
    PhoneAccountFailure(
      PhoneAccountRefusal(
        code: 'failed-precondition',
        reason: reason,
        attemptsLeft: attemptsLeft,
      ),
    );

/// A Guinea number: not +1, so WhatsApp goes first.
const _gn = '+224622123456';

const _delegates = [
  AppLocalizations.delegate,
  GlobalMaterialLocalizations.delegate,
  GlobalWidgetsLocalizations.delegate,
  GlobalCupertinoLocalizations.delegate,
];

/// Opens the screen from a home button so its pop result can be read.
Future<List<PhoneSignInOutcome?>> _open(
  WidgetTester tester,
  FakePhoneSignIn client, {
  PhoneCodeRequest? request,
  Locale locale = const Locale('en'),
}) async {
  final results = <PhoneSignInOutcome?>[];
  await tester.pumpWidget(
    MaterialApp(
      locale: locale,
      supportedLocales: const [Locale('en'), Locale('fr')],
      localizationsDelegates: _delegates,
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () async {
              results.add(
                await Navigator.of(context).push<PhoneSignInOutcome>(
                  MaterialPageRoute(
                    builder: (_) =>
                        PhoneSignInScreen(request: request, client: client),
                  ),
                ),
              );
            },
            child: const Text('open'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return results;
}

Future<void> _enterNumber(
  WidgetTester tester, [
  String national = '7185550100',
]) async {
  await tester.enterText(
    find.byKey(const Key('phone-sign-in-number')),
    national,
  );
  await tester.pump();
}

Future<void> _tapPrimary(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('phone-sign-in-primary')));
  await tester.pump();
}

void main() {
  testWidgets('a typed number gets a WhatsApp code and signs in', (
    tester,
  ) async {
    final client = FakePhoneSignIn();
    final results = await _open(tester, client);

    await _enterNumber(tester, _gn);
    expect(find.text('Send the code on WhatsApp'), findsOneWidget);
    expect(find.text('Send it by text instead'), findsOneWidget);
    await _tapPrimary(tester);
    await tester.pump();

    final request = client.requests.single as TypedPhoneCodeRequest;
    expect(request.phone, _gn);
    expect(find.textContaining('ending in ••00'), findsOneWidget);
    // The resend waits: a counter, not a spinner.
    expect(find.text('Resend code in 30s'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);

    await tester.enterText(
      find.byKey(const Key('phone-sign-in-code')),
      '123456',
    );
    await _tapPrimary(tester);
    await tester.pumpAndSettle();

    expect(client.verified, ['c1:123456']);
    expect(results.single?.signedIn, isTrue);
    expect(find.byType(PhoneSignInScreen), findsNothing);
  });

  testWidgets('resend opens after 30 s and sends again', (tester) async {
    final client = FakePhoneSignIn();
    await _open(tester, client);
    await _enterNumber(tester, _gn);
    await _tapPrimary(tester);
    await tester.pump();

    final resend = find.byKey(const Key('phone-sign-in-resend'));
    expect(tester.widget<TextButton>(resend).onPressed, isNull);
    await tester.pump(const Duration(seconds: 12));
    expect(find.text('Resend code in 18s'), findsOneWidget);
    await tester.pump(const Duration(seconds: 18));
    expect(find.text('Resend code'), findsOneWidget);
    expect(tester.widget<TextButton>(resend).onPressed, isNotNull);

    await tester.tap(resend);
    await tester.pump();
    expect(client.requests, hasLength(2));
    expect(find.text('Resend code in 30s'), findsOneWidget);
  });

  testWidgets('a wrong code says how many tries are left; double taps send '
      'once', (tester) async {
    final client = FakePhoneSignIn()..requestGate = Completer<void>();
    await _open(tester, client);
    await _enterNumber(tester, _gn);
    await _tapPrimary(tester);
    await _tapPrimary(tester);
    expect(client.requests, hasLength(1));
    expect(find.text('Sending code...'), findsOneWidget);
    client.requestGate!.complete();
    await tester.pump();
    await tester.pump();

    client.verifyError = _refusal(
      PhoneRefusalReason.codeWrong,
      attemptsLeft: 4,
    );
    await tester.enterText(
      find.byKey(const Key('phone-sign-in-code')),
      '000000',
    );
    await _tapPrimary(tester);
    await tester.pump();
    expect(find.text("That code isn't right. 4 tries left."), findsOneWidget);
    expect(find.byType(PhoneSignInScreen), findsOneWidget);

    client.verifyError = _refusal(PhoneRefusalReason.codeExpired);
    await _tapPrimary(tester);
    await tester.pump();
    expect(
      find.text('That code has expired. Ask for a new one.'),
      findsOneWidget,
    );
    // A dead code: resend at once.
    expect(
      tester
          .widget<TextButton>(find.byKey(const Key('phone-sign-in-resend')))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets('WhatsApp unavailable texts the typed number instead', (
    tester,
  ) async {
    final client = FakePhoneSignIn()
      ..requestError = _refusal(PhoneRefusalReason.whatsappUnavailable);
    final results = await _open(tester, client);
    await _enterNumber(tester, _gn);
    await _tapPrimary(tester);
    await tester.pump();

    expect(client.smsStarts, 1);
    expect(client.smsPhone, _gn);
    expect(find.byKey(const Key('phone-sign-in-note')), findsOneWidget);

    client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
    await tester.pump();
    expect(find.textContaining(_gn), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('phone-sign-in-code')),
      '654321',
    );
    await _tapPrimary(tester);
    await tester.pumpAndSettle();
    expect(client.smsCodes, ['v1:654321']);
    expect(results.single?.signedIn, isTrue);
  });

  testWidgets('"Send it by text instead" texts the typed number', (
    tester,
  ) async {
    final client = FakePhoneSignIn();
    await _open(tester, client);
    await _enterNumber(tester, _gn);
    await tester.tap(find.byKey(const Key('phone-sign-in-text-instead')));
    await tester.pump();
    expect(client.requests, isEmpty);
    expect(client.smsStarts, 1);
    expect(client.smsPhone, _gn);
  });

  testWidgets('a refused number stays on its field with our words', (
    tester,
  ) async {
    final client = FakePhoneSignIn()
      ..requestError = _refusal(PhoneRefusalReason.needsCountryCode);
    await _open(tester, client);
    await _enterNumber(tester, _gn);
    await _tapPrimary(tester);
    await tester.pump();
    expect(find.byKey(const Key('phone-sign-in-number')), findsOneWidget);
    expect(find.textContaining('country code'), findsWidgets);
    expect(find.textContaining('Add your country code'), findsOneWidget);
  });

  testWidgets('from a tracking link: the code goes to the record\'s number, '
      'and text asks for the full number', (tester) async {
    final client = FakePhoneSignIn()
      ..challenge = const PhoneLoginChallenge(challengeId: 'c2', lastTwo: '35');
    await _open(
      tester,
      client,
      request: const TrackingPhoneCodeRequest(
        trackingCode: 'CL-K7M4P2',
        role: 'receiver',
        lastTwo: '35',
      ),
    );

    final request = client.requests.single as TrackingPhoneCodeRequest;
    expect(request.role, 'receiver');
    expect(find.textContaining('ending in ••35'), findsOneWidget);
    expect(find.byKey(const Key('phone-sign-in-number')), findsNothing);

    await tester.tap(find.byKey(const Key('phone-sign-in-text-instead')));
    await tester.pump();
    expect(find.byKey(const Key('phone-sign-in-number')), findsOneWidget);
    expect(find.textContaining('enter your full phone number'), findsOneWidget);
    expect(find.text('Send the code by text'), findsOneWidget);
    expect(client.smsStarts, 0);

    await _enterNumber(tester, '7185550123');
    await _tapPrimary(tester);
    expect(client.smsStarts, 1);
    expect(client.smsPhone, '+17185550123');
  });

  group('text first for +1, WhatsApp first elsewhere', () {
    test('defaultCodeChannel decides on the number, then the country', () {
      expect(defaultCodeChannel(e164: '+17185550100'), CodeChannel.sms);
      expect(defaultCodeChannel(e164: '+14165550100'), CodeChannel.sms);
      expect(defaultCodeChannel(e164: '+224622123456'), CodeChannel.whatsapp);
      expect(defaultCodeChannel(e164: '+221771234567'), CodeChannel.whatsapp);
      expect(defaultCodeChannel(e164: '+33612345678'), CodeChannel.whatsapp);
      // Before a number: the selected country's calling code.
      expect(defaultCodeChannel(callingCode: '1'), CodeChannel.sms);
      expect(defaultCodeChannel(callingCode: '+1'), CodeChannel.sms);
      expect(defaultCodeChannel(callingCode: '224'), CodeChannel.whatsapp);
      // The number wins over the country.
      expect(
        defaultCodeChannel(e164: '+224622123456', callingCode: '1'),
        CodeChannel.whatsapp,
      );
      // Nothing known: WhatsApp.
      expect(defaultCodeChannel(), CodeChannel.whatsapp);
    });

    testWidgets('a +1 number is texted first; WhatsApp is the other button', (
      tester,
    ) async {
      final events = <String>[];
      AppAnalytics.testSink = (name, props) => events.add('$name $props');
      addTearDown(() => AppAnalytics.testSink = null);
      final client = FakePhoneSignIn();
      final results = await _open(tester, client);
      expect(find.text('Send the code by text'), findsOneWidget);
      expect(find.text('Send it on WhatsApp instead'), findsOneWidget);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump();
      expect(client.requests, isEmpty);
      expect(client.smsStarts, 1);
      expect(client.smsPhone, '+17185550100');
      client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '654321',
      );
      await _tapPrimary(tester);
      await tester.pumpAndSettle();
      expect(results.single?.signedIn, isTrue);
      expect(events, contains('\$screen {name: Customer sign-in}'));
      expect(events, contains('Sign-in code sent {channel: sms}'));
      expect(events, contains('Signed in {channel: sms}'));
      // Never a number or a code in an event.
      expect(events.join(), isNot(contains('7185550100')));
      expect(events.join(), isNot(contains('654321')));
    });

    testWidgets('"Send it on WhatsApp instead" sends a WhatsApp code', (
      tester,
    ) async {
      final client = FakePhoneSignIn();
      await _open(tester, client);
      await _enterNumber(tester);
      await tester.tap(find.byKey(const Key('phone-sign-in-whatsapp-instead')));
      await tester.pump();
      await tester.pump();
      expect(client.smsStarts, 0);
      expect(
        (client.requests.single as TypedPhoneCodeRequest).phone,
        '+17185550100',
      );
      expect(find.textContaining('on WhatsApp'), findsWidgets);
    });
  });

  group('one sign-in at a time, no error after success', () {
    testWidgets('typed code while the auto-check signs in: no error, one '
        'sign-in', (tester) async {
      final client = FakePhoneSignIn();
      final results = await _open(tester, client);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump();
      client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
      await tester.pump();

      // Android's auto-check starts first ...
      expect(client.smsShouldComplete!(), isTrue);
      await tester.pump();
      // ... so a typed code and the keyboard's done are ignored.
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '123456',
      );
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pump();
      expect(client.smsCodes, isEmpty);

      await client.smsOnSignedIn!();
      await tester.pumpAndSettle();
      expect(results.single?.signedIn, isTrue);
      expect(find.byKey(const Key('phone-sign-in-error')), findsNothing);
    });

    testWidgets('the auto-check stands down while a typed code is checked', (
      tester,
    ) async {
      final client = FakePhoneSignIn()..smsCompleteGate = Completer<void>();
      final results = await _open(tester, client);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump();
      client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '123456',
      );
      await _tapPrimary(tester);
      await _tapPrimary(tester);
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pump();
      expect(client.smsCodes, ['v1:123456']);
      // The auto-check would be a second sign-in on the same code.
      expect(client.smsShouldComplete!(), isFalse);

      client.smsCompleteGate!.complete();
      await tester.pumpAndSettle();
      expect(results.single?.signedIn, isTrue);
    });

    testWidgets('an error that arrives after the sign-in is never shown', (
      tester,
    ) async {
      // The regression: the typed check failed "expired" a moment AFTER the
      // sign-in had succeeded another way, and the person saw the error.
      final client = FakePhoneSignIn()
        ..smsCompleteGate = Completer<void>()
        ..smsCompleteError = FirebaseAuthException(code: 'session-expired');
      final results = await _open(tester, client);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump();
      client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '123456',
      );
      await _tapPrimary(tester);
      await tester.pump();
      // Signed in by the other path while the typed check is pending.
      await client.smsOnSignedIn!();
      client.smsCompleteGate!.complete();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byKey(const Key('phone-sign-in-error')), findsNothing);
      expect(find.textContaining('expired'), findsNothing);
      await tester.pumpAndSettle();
      expect(results.single?.signedIn, isTrue);
    });
  });

  group('no endless spinner', () {
    testWidgets('a code that never gets sent ends with a message and the '
        'other way', (tester) async {
      final client = FakePhoneSignIn()..requestGate = Completer<void>();
      await _open(tester, client);
      await _enterNumber(tester, _gn);
      await _tapPrimary(tester);
      await tester.pump();
      expect(find.text('Sending code...'), findsOneWidget);
      await tester.pump(const Duration(seconds: 61));
      expect(
        find.text('This is taking too long. Try the other way.'),
        findsOneWidget,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      // The other way is one tap away.
      await tester.tap(find.byKey(const Key('phone-sign-in-text-instead')));
      await tester.pump();
      expect(client.smsStarts, 1);
    });

    testWidgets('a text that never arrives ends the same way', (tester) async {
      final client = FakePhoneSignIn();
      await _open(tester, client);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump(const Duration(seconds: 61));
      expect(
        find.text('This is taking too long. Try the other way.'),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('phone-sign-in-whatsapp-instead')));
      await tester.pump();
      expect(client.requests, hasLength(1));
    });

    testWidgets('a check that never answers ends, and back works again', (
      tester,
    ) async {
      final client = FakePhoneSignIn()..smsCompleteGate = Completer<void>();
      await _open(tester, client);
      await _enterNumber(tester);
      await _tapPrimary(tester);
      await tester.pump();
      client.smsCodeSent!(const PhoneVerificationSession(verificationId: 'v1'));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '123456',
      );
      await _tapPrimary(tester);
      await tester.pump();
      expect(find.byType(CircularProgressIndicator), findsWidgets);
      await tester.pump(const Duration(seconds: 61));
      expect(
        find.text('This is taking too long. Try the other way.'),
        findsOneWidget,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(
        find.byKey(const Key('phone-sign-in-whatsapp-instead')),
        findsOneWidget,
      );
    });
  });

  group('WhatsApp delivery status and the newest code', () {
    testWidgets('failed moves a typed number to the text at once', (
      tester,
    ) async {
      final client = FakePhoneSignIn()
        ..statuses.addAll([WhatsAppDelivery.sent, WhatsAppDelivery.failed]);
      await _open(tester, client);
      await _enterNumber(tester, _gn);
      await _tapPrimary(tester);
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));
      expect(client.smsStarts, 0);
      await tester.pump(const Duration(seconds: 3));
      expect(client.statusPolls, 2);
      expect(client.smsStarts, 1);
      expect(client.smsPhone, _gn);
      expect(find.byKey(const Key('phone-sign-in-note')), findsOneWidget);
    });

    testWidgets('delivered stops the asking; pending asks for 45 s only', (
      tester,
    ) async {
      final client = FakePhoneSignIn()
        ..statuses.add(WhatsAppDelivery.delivered);
      await _open(tester, client);
      await _enterNumber(tester, _gn);
      await _tapPrimary(tester);
      await tester.pump();
      await tester.pump(const Duration(seconds: 30));
      expect(client.statusPolls, 1);
      expect(client.smsStarts, 0);

      final other = FakePhoneSignIn();
      await tester.pumpWidget(const SizedBox());
      await _open(tester, other);
      await _enterNumber(tester, _gn);
      await _tapPrimary(tester);
      await tester.pump();
      await tester.pump(const Duration(seconds: 120));
      expect(other.statusPolls, 15);
      expect(other.smsStarts, 0);
    });

    testWidgets('a resend uses the newest challenge and says so', (
      tester,
    ) async {
      final client = FakePhoneSignIn();
      await _open(tester, client);
      await _enterNumber(tester, _gn);
      await _tapPrimary(tester);
      await tester.pump();
      expect(find.text('Use the newest code.'), findsNothing);
      await tester.pump(const Duration(seconds: 31));
      client.challenge = const PhoneLoginChallenge(
        challengeId: 'c9',
        lastTwo: '56',
      );
      await tester.tap(find.byKey(const Key('phone-sign-in-resend')));
      await tester.pump();
      await tester.pump();
      expect(find.text('Use the newest code.'), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('phone-sign-in-code')),
        '123456',
      );
      await _tapPrimary(tester);
      await tester.pumpAndSettle();
      expect(client.verified, ['c9:123456']);
    });

    test(
      'parseWhatsAppDelivery reads the status, anything else is pending',
      () {
        expect(
          parseWhatsAppDelivery({
            'whatsappStatus': 'failed',
            'errorCode': 131026,
          }),
          WhatsAppDelivery.failed,
        );
        expect(
          parseWhatsAppDelivery({'whatsappStatus': 'read'}),
          WhatsAppDelivery.read,
        );
        expect(parseWhatsAppDelivery(null), WhatsAppDelivery.pending);
        expect(parseWhatsAppDelivery({'x': 1}), WhatsAppDelivery.pending);
        expect(codeStatusPayload('abc'), {
          'action': 'codeStatus',
          'challengeId': 'abc',
        });
      },
    );
  });

  testWidgets('French copy', (tester) async {
    final client = FakePhoneSignIn();
    await _open(tester, client, locale: const Locale('fr'));
    await _enterNumber(tester, _gn);
    expect(find.text('Envoyer le code sur WhatsApp'), findsOneWidget);
    expect(find.text('Recevoir le code par SMS'), findsOneWidget);
    await _enterNumber(tester, '+17185550100');
    expect(find.text('Recevoir le code sur WhatsApp'), findsOneWidget);
  });

  testWidgets('phone verification offers WhatsApp and syncs after the link', (
    tester,
  ) async {
    final signIn = FakePhoneSignIn()
      ..verifyAnswer = const PhoneCodeVerified(linked: true, merged: true);
    final verification = _LinkingVerificationClient();
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        supportedLocales: const [Locale('en'), Locale('fr')],
        localizationsDelegates: _delegates,
        home: PhoneVerificationScreen(
          client: verification,
          whatsAppClient: signIn,
        ),
      ),
    );
    await tester.pump();
    await tester.enterText(
      find.byKey(const Key('phone-verification-number')),
      '7185550100',
    );
    await tester.pump();
    await tester.tap(find.byKey(const Key('phone-verification-whatsapp')));
    await tester.pumpAndSettle();

    final request = signIn.requests.single as LinkPhoneCodeRequest;
    expect(request.phone, '+17185550100');
    // Link mode: WhatsApp only (the screen underneath is the text path).
    expect(find.byKey(const Key('phone-sign-in-text-instead')), findsNothing);

    await tester.enterText(
      find.byKey(const Key('phone-sign-in-code')),
      '112233',
    );
    await tester.tap(find.byKey(const Key('phone-sign-in-primary')));
    await tester.pumpAndSettle();

    expect(verification.syncCalls, 1);
    expect(verification.smsStarts, 0);
    expect(find.byKey(const Key('phone-verification-done')), findsOneWidget);
  });

  testWidgets('without a WhatsApp client a test fake shows no alternative', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        supportedLocales: const [Locale('en'), Locale('fr')],
        localizationsDelegates: _delegates,
        home: PhoneVerificationScreen(client: _LinkingVerificationClient()),
      ),
    );
    await tester.pump();
    expect(find.byKey(const Key('phone-verification-whatsapp')), findsNothing);
  });
}

/// A verification client whose profile sync succeeds once the number is
/// linked (by the WhatsApp code, here).
class _LinkingVerificationClient implements PhoneVerificationClient {
  @override
  String? customerPhone = '+17185550100';

  @override
  String? linkedPhoneNumber;

  @override
  bool phoneVerified = false;

  int syncCalls = 0;
  int smsStarts = 0;

  @override
  Future<void> startPhoneVerification({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onVerificationCompleted,
    required ValueChanged<Object> onVerificationFailed,
    required bool Function() shouldCompleteAutomaticVerification,
    int? resendToken,
  }) async {
    smsStarts += 1;
  }

  @override
  Future<void> completePhoneVerification({
    required String verificationId,
    required String smsCode,
  }) async {}

  @override
  Future<void> syncLinkedPhoneVerification() async {
    syncCalls += 1;
    linkedPhoneNumber = customerPhone;
    phoneVerified = true;
  }
}
