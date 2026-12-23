import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/app_analytics.dart';
import 'package:posthog_flutter/posthog_flutter.dart';

void main() {
  sanitizerTests();
  group('recording mask', _replayMask);
  // Owner 12/22: the dashboards split customers from business staff.
  test('a failed label print goes out with fixed keys, log cut to 4000', () {
    final sent = <(String, Map<String, Object>)>[];
    AppAnalytics.testSink = (name, props) => sent.add((name, props));
    addTearDown(() => AppAnalytics.testSink = null);
    AppAnalytics.captureLabelPrintFailed(
      model: 'Phomemo M421 (raster, 864-dot rows)',
      failure: 'noCompletion',
      printed: 1,
      requested: 3,
      log: 'x' * 5000,
    );
    expect(sent, hasLength(1));
    final (name, props) = sent.single;
    expect(name, 'label_print_failed');
    expect(props.keys, {'model', 'failure', 'printed', 'requested', 'log'});
    expect(props['printed'], 1);
    expect(props['requested'], 3);
    expect((props['log']! as String).length, 4000);
  });

  group('user_kind', () {
    String? kind({
      bool signedIn = true,
      bool anonymous = false,
      bool isAdmin = false,
      bool isBusinessOwner = false,
      bool isStaff = false,
    }) => analyticsUserKind(
      signedIn: signedIn,
      anonymous: anonymous,
      isAdmin: isAdmin,
      isBusinessOwner: isBusinessOwner,
      isStaff: isStaff,
    );

    test('one of three words for a signed-in account', () {
      expect(kind(), 'customer');
      expect(kind(isStaff: true), 'staff');
      expect(kind(isBusinessOwner: true), 'staff');
      expect(kind(isAdmin: true), 'admin');
      expect(kind(isAdmin: true, isBusinessOwner: true), 'admin');
    });

    test('nobody signed in, or a guest session: no kind', () {
      expect(kind(signedIn: false), isNull);
      expect(kind(anonymous: true), isNull);
      expect(kind(signedIn: false, isStaff: true), isNull);
    });

    test('set and cleared without PostHog running (tests, debug)', () {
      AppAnalytics.resetUserKindForTest();
      addTearDown(AppAnalytics.resetUserKindForTest);
      expect(AppAnalytics.started, isFalse);
      AppAnalytics.setUserKind('staff');
      expect(AppAnalytics.userKind, 'staff');
      AppAnalytics.setUserKind('staff');
      AppAnalytics.setUserKind(null);
      expect(AppAnalytics.userKind, isNull);
    });
  });
  group('appAnalyticsAllowed', () {
    test('only release phone builds send anything', () {
      for (final platform in [TargetPlatform.iOS, TargetPlatform.android]) {
        expect(
          appAnalyticsAllowed(
            isWeb: false,
            platform: platform,
            isDebug: false,
            usesEmulators: false,
          ),
          isTrue,
        );
      }
    });

    test('debug, emulators, web and desktop send nothing', () {
      bool allowed({
        bool isWeb = false,
        TargetPlatform platform = TargetPlatform.iOS,
        bool isDebug = false,
        bool usesEmulators = false,
      }) => appAnalyticsAllowed(
        isWeb: isWeb,
        platform: platform,
        isDebug: isDebug,
        usesEmulators: usesEmulators,
      );

      expect(allowed(isDebug: true), isFalse);
      // The simulator check switch only lifts the debug rule.
      expect(
        appAnalyticsAllowed(
          isWeb: false,
          platform: TargetPlatform.iOS,
          isDebug: true,
          usesEmulators: false,
          forcedInDebug: true,
        ),
        isTrue,
      );
      expect(
        appAnalyticsAllowed(
          isWeb: false,
          platform: TargetPlatform.iOS,
          isDebug: true,
          usesEmulators: true,
          forcedInDebug: true,
        ),
        isFalse,
      );
      expect(allowed(usesEmulators: true), isFalse);
      expect(allowed(isWeb: true), isFalse);
      expect(allowed(platform: TargetPlatform.macOS), isFalse);
      expect(allowed(platform: TargetPlatform.windows), isFalse);
    });
  });

  // 2026-12-16: 13 of the first 21 "phones" were Google's test robots.
  group('Google\'s test phones', () {
    TestWidgetsFlutterBinding.ensureInitialized();
    const channel = MethodChannel('test/device');
    void answer(Future<Object?> Function(MethodCall call)? handler) =>
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, handler);
    tearDown(() => answer(null));

    test('send nothing', () {
      expect(
        appAnalyticsAllowed(
          isWeb: false,
          platform: TargetPlatform.android,
          isDebug: false,
          usesEmulators: false,
          isStoreTestDevice: true,
        ),
        isFalse,
      );
    });

    test('are what the phone says they are, on Android only', () async {
      final asked = <String>[];
      answer((call) async {
        asked.add(call.method);
        return true;
      });
      expect(
        await isStoreTestDevice(
          platform: TargetPlatform.android,
          channel: channel,
        ),
        isTrue,
      );
      expect(asked, ['isStoreTestDevice']);
      // An iPhone is never asked.
      expect(
        await isStoreTestDevice(platform: TargetPlatform.iOS, channel: channel),
        isFalse,
      );
      expect(asked.length, 1);
      answer((call) async => false);
      expect(
        await isStoreTestDevice(
          platform: TargetPlatform.android,
          channel: channel,
        ),
        isFalse,
      );
    });

    test('a phone that cannot answer is a real phone', () async {
      // No bridge at all (an older native side).
      expect(
        await isStoreTestDevice(
          platform: TargetPlatform.android,
          channel: channel,
        ),
        isFalse,
      );
      answer((call) async => throw PlatformException(code: 'boom'));
      expect(
        await isStoreTestDevice(
          platform: TargetPlatform.android,
          channel: channel,
        ),
        isFalse,
      );
      answer((call) async => null);
      expect(
        await isStoreTestDevice(
          platform: TargetPlatform.android,
          channel: channel,
        ),
        isFalse,
      );
    });
  });

  test('recordings show the app\'s words but hide typing, numbers, emails '
      'and photos', () {
    final config = appAnalyticsConfig();
    expect(config.sessionReplay, isTrue);
    expect(config.sessionReplayConfig.textMaskPolicy, isNotNull);
    expect(config.sessionReplayConfig.maskAllImages, isTrue);
    expect(config.sessionReplayConfig.maskAllPlatformViews, isTrue);
    expect(config.host, appAnalyticsHost);
  });
}

void _replayMask() {
  final label = RichText(text: const TextSpan(text: 'x'));
  final field = EditableText(
    controller: TextEditingController(),
    focusNode: FocusNode(),
    style: const TextStyle(),
    cursorColor: const Color(0xFF000000),
    backgroundCursorColor: const Color(0xFF000000),
  );
  test('a label shows whole', () {
    expect(
      replayTextMask('How does the package get there?', label),
      isA<PostHogTextMaskNone>(),
    );
  });
  test('typing is hidden whole, even plain words', () {
    expect(replayTextMask('Mamadou Diallo', field), isA<PostHogTextMaskAll>());
  });
  test('numbers in a label are hidden, the words around them show', () {
    final mask = replayTextMask('Call +1 646 555 0123 now', label);
    expect(mask, isNot(isA<PostHogTextMaskNone>()));
    expect(mask, isNot(isA<PostHogTextMaskAll>()));
  });
  test('an email in a label hides the label', () {
    expect(
      replayTextMask('Signed in as fatou@example.com', label),
      isA<PostHogTextMaskAll>(),
    );
  });
}

void sanitizerTests() {
  test('event properties keep only known words, never numbers or names', () {
    expect(
      sanitizeAnalyticsProps({
        'channel': 'sms',
        'reason': 'timeout',
        'mode': 'air',
        'phone': '+17185550100',
        'name': 'Amadou',
      }),
      {'channel': 'sms', 'reason': 'timeout', 'mode': 'air'},
    );
    expect(sanitizeAnalyticsProps({'channel': '+17185550100'}), isEmpty);
    expect(sanitizeAnalyticsProps({'mode': '123456'}), isEmpty);
  });
}
