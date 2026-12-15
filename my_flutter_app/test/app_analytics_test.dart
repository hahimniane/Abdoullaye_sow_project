import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/app_analytics.dart';

void main() {
  group('appAnalyticsAllowed', () {
    test('only release phone builds send anything', () {
      for (final platform in [TargetPlatform.iOS, TargetPlatform.android]) {
        expect(
          appAnalyticsAllowed(
              isWeb: false,
              platform: platform,
              isDebug: false,
              usesEmulators: false),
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
      }) =>
          appAnalyticsAllowed(
              isWeb: isWeb,
              platform: platform,
              isDebug: isDebug,
              usesEmulators: usesEmulators);

      expect(allowed(isDebug: true), isFalse);
      // The simulator check switch only lifts the debug rule.
      expect(
        appAnalyticsAllowed(
            isWeb: false,
            platform: TargetPlatform.iOS,
            isDebug: true,
            usesEmulators: false,
            forcedInDebug: true),
        isTrue,
      );
      expect(
        appAnalyticsAllowed(
            isWeb: false,
            platform: TargetPlatform.iOS,
            isDebug: true,
            usesEmulators: true,
            forcedInDebug: true),
        isFalse,
      );
      expect(allowed(usesEmulators: true), isFalse);
      expect(allowed(isWeb: true), isFalse);
      expect(allowed(platform: TargetPlatform.macOS), isFalse);
      expect(allowed(platform: TargetPlatform.windows), isFalse);
    });
  });

  test('recordings hide every text and image, and record sessions', () {
    final config = appAnalyticsConfig();
    expect(config.sessionReplay, isTrue);
    expect(config.sessionReplayConfig.maskAllTexts, isTrue);
    expect(config.sessionReplayConfig.maskAllImages, isTrue);
    expect(config.sessionReplayConfig.maskAllPlatformViews, isTrue);
    expect(config.host, appAnalyticsHost);
  });
}
