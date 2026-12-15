import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:posthog_flutter/posthog_flutter.dart';

/// App visits and session recordings in PostHog (owner, 2026-12-15: "make
/// sure it has the recording session").
///
/// Same PostHog project as the website (laawoldigital.com/assets/analytics.js),
/// so one dashboard shows both. Privacy, as on the website:
/// - every text and every image is hidden in recordings, so no name, phone
///   number, address or price ever leaves the phone; password and card
///   fields are always hidden by PostHog itself;
/// - the customer is never identified: no account id, name or phone is sent;
/// - only real store builds on a phone. Debug builds, the local emulators,
///   the web build and desktop send nothing, so tests never count as visitors.
const appAnalyticsToken = 'phc_kjjJXnWkVGk8bTQ9oLikoDxN59iNBi3rpAzJ2NnCSgqB';
const appAnalyticsHost = 'https://us.i.posthog.com';

/// `--dart-define=POSTHOG_IN_DEBUG=true` turns it on in a debug build, only to
/// check a recording from the simulator before a store build.
const posthogInDebug = bool.fromEnvironment('POSTHOG_IN_DEBUG');

/// Whether this build may send app visits and recordings at all.
bool appAnalyticsAllowed({
  required bool isWeb,
  required TargetPlatform platform,
  required bool isDebug,
  required bool usesEmulators,
  bool forcedInDebug = false,
}) {
  if (isWeb || usesEmulators) return false;
  if (isDebug && !forcedInDebug) return false;
  return platform == TargetPlatform.iOS || platform == TargetPlatform.android;
}

/// The PostHog settings for the app; kept apart so the privacy choices are
/// tested.
PostHogConfig appAnalyticsConfig() {
  final config = PostHogConfig(appAnalyticsToken)
    ..host = appAnalyticsHost
    ..captureApplicationLifecycleEvents = true
    // Nobody is identified, so no person profiles are made.
    ..personProfiles = PostHogPersonProfiles.identifiedOnly
    ..sessionReplay = true;
  config.sessionReplayConfig
    ..maskAllTexts = true
    ..maskAllImages = true
    ..maskAllPlatformViews = true;
  return config;
}

class AppAnalytics {
  AppAnalytics._();

  static bool _started = false;

  /// True once PostHog is running in this app.
  static bool get started => _started;

  /// Starts PostHog when this build is allowed to; otherwise does nothing.
  static Future<void> start({required bool usesEmulators}) async {
    if (_started) return;
    if (!appAnalyticsAllowed(
      isWeb: kIsWeb,
      platform: defaultTargetPlatform,
      isDebug: kDebugMode,
      usesEmulators: usesEmulators,
      forcedInDebug: posthogInDebug,
    )) {
      return;
    }
    await Posthog().setup(appAnalyticsConfig());
    _started = true;
  }

  /// Screen names for PostHog (only named routes, e.g. "/staff-home").
  /// One observer for the app's life: MaterialApp rebuilds on a language
  /// change and must not get a fresh one each time.
  static final PosthogObserver _observer = PosthogObserver();
  static List<NavigatorObserver> get navigatorObservers =>
      _started ? [_observer] : const [];

  /// Wraps the app so screens can be recorded; a no-op when PostHog is off.
  static Widget wrap(Widget app) =>
      _started ? PostHogWidget(child: app) : app;
}
