import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/settings_screen.dart';
import 'package:my_flutter_app/services/account_deletion.dart';
import 'package:my_flutter_app/services/social_sign_in.dart';

class _Source implements SocialCredentialSource {
  _Source(this.result);
  final SocialCredential? result;
  final asked = <SocialProvider>[];

  @override
  Future<SocialCredential?> obtain(SocialProvider provider) async {
    asked.add(provider);
    return result;
  }
}

SocialCredential _social(SocialProvider p) => SocialCredential(
  provider: p,
  credential: p == SocialProvider.google
      ? GoogleAuthProvider.credential(idToken: 'tok')
      : OAuthProvider('apple.com').credential(idToken: 'tok'),
);

Widget _app(Widget child, {String locale = 'en'}) => MaterialApp(
  locale: Locale(locale),
  supportedLocales: const [Locale('en'), Locale('fr')],
  localizationsDelegates: const [
    AppLocalizations.delegate,
    GlobalMaterialLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
    GlobalCupertinoLocalizations.delegate,
  ],
  home: Scaffold(body: child),
);

void main() {
  group('accountDeletionProofFor', () {
    test('password account types its password', () {
      expect(
        accountDeletionProofFor(['password']),
        AccountDeletionProof.password,
      );
      expect(
        accountDeletionProofFor(['google.com', 'password']),
        AccountDeletionProof.password,
      );
    });

    test('Google and Apple accounts confirm with their own provider', () {
      expect(
        accountDeletionProofFor(['google.com']),
        AccountDeletionProof.google,
      );
      expect(
        accountDeletionProofFor(['apple.com']),
        AccountDeletionProof.apple,
      );
    });

    test('phone-only or provider-less accounts keep the phone behaviour', () {
      expect(accountDeletionProofFor(['phone']), AccountDeletionProof.phone);
      expect(accountDeletionProofFor(const []), AccountDeletionProof.phone);
    });
  });

  group('reauthenticateForDeletion', () {
    test(
      'a Google account is re-confirmed with Google, not a password',
      () async {
        final source = _Source(_social(SocialProvider.google));
        final used = <AuthCredential>[];
        await reauthenticateForDeletion(
          proof: AccountDeletionProof.google,
          email: 'a@b.com',
          password: '',
          reauthenticate: (c) async => used.add(c),
          source: source,
        );
        expect(source.asked, [SocialProvider.google]);
        expect(used.single.providerId, 'google.com');
      },
    );

    test('an Apple account is re-confirmed with Apple', () async {
      final source = _Source(_social(SocialProvider.apple));
      final used = <AuthCredential>[];
      await reauthenticateForDeletion(
        proof: AccountDeletionProof.apple,
        email: '',
        password: '',
        reauthenticate: (c) async => used.add(c),
        source: source,
      );
      expect(source.asked, [SocialProvider.apple]);
      expect(used.single.providerId, 'apple.com');
    });

    test('a password account uses the typed password', () async {
      final source = _Source(null);
      final used = <AuthCredential>[];
      await reauthenticateForDeletion(
        proof: AccountDeletionProof.password,
        email: 'a@b.com',
        password: 'secret',
        reauthenticate: (c) async => used.add(c),
        source: source,
      );
      expect(source.asked, isEmpty);
      expect(used.single.providerId, 'password');
    });

    test('a phone account reauthenticates with nothing', () async {
      final used = <AuthCredential>[];
      await reauthenticateForDeletion(
        proof: AccountDeletionProof.phone,
        email: '',
        password: '',
        reauthenticate: (c) async => used.add(c),
        source: _Source(null),
      );
      expect(used, isEmpty);
    });

    test('closing the Google sheet cancels without deleting', () async {
      final used = <AuthCredential>[];
      await expectLater(
        reauthenticateForDeletion(
          proof: AccountDeletionProof.google,
          email: '',
          password: '',
          reauthenticate: (c) async => used.add(c),
          source: _Source(null),
        ),
        throwsA(isA<AccountDeletionCancelled>()),
      );
      expect(used, isEmpty);
    });
  });

  group('DeleteAccountProofStep', () {
    Future<void> pump(
      WidgetTester tester,
      AccountDeletionProof proof, {
      String locale = 'en',
    }) async {
      await tester.pumpWidget(
        _app(
          DeleteAccountProofStep(
            proof: proof,
            passwordController: TextEditingController(),
          ),
          locale: locale,
        ),
      );
    }

    testWidgets('Google account sees a note and no password field', (
      tester,
    ) async {
      await pump(tester, AccountDeletionProof.google);
      expect(find.byKey(const Key('delete-account-password')), findsNothing);
      expect(
        find.text('You will be asked to confirm with your Google account.'),
        findsOneWidget,
      );
    });

    testWidgets('Apple account note renders in French', (tester) async {
      await pump(tester, AccountDeletionProof.apple, locale: 'fr');
      expect(find.byKey(const Key('delete-account-password')), findsNothing);
      expect(
        find.text('Vous devrez confirmer avec votre compte Apple.'),
        findsOneWidget,
      );
    });

    testWidgets('only a password account gets the password field', (
      tester,
    ) async {
      await pump(tester, AccountDeletionProof.password);
      expect(find.byKey(const Key('delete-account-password')), findsOneWidget);
      await pump(tester, AccountDeletionProof.phone);
      expect(find.byKey(const Key('delete-account-password')), findsNothing);
      expect(
        find.byKey(const Key('delete-account-proof-note')),
        findsOneWidget,
      );
    });
  });
}
