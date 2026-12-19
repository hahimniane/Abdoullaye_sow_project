import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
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
///   the web build and desktop send nothing, so tests never count as visitors;
/// - nor do Google's own test phones: after every Android upload Play installs
///   the app on robots that tap every button (2026-12-16: 13 of the first 21
///   "phones" were those, and 11 "people" had opened Forgot password).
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
  bool isStoreTestDevice = false,
}) {
  if (isWeb || usesEmulators || isStoreTestDevice) return false;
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

/// The app's own small bridge to the phone (android MainActivity.kt).
const deviceChannel = MethodChannel('com.laawoldigital.app/device');

/// Whether this phone is one of Google's test robots (Firebase Test Lab, which
/// also runs Play's pre-launch report). Android only; anything that cannot
/// answer - an iPhone, an older build's bridge, an error - is a real phone.
Future<bool> isStoreTestDevice({
  TargetPlatform? platform,
  MethodChannel channel = deviceChannel,
}) async {
  if ((platform ?? defaultTargetPlatform) != TargetPlatform.android) {
    return false;
  }
  try {
    return await channel.invokeMethod<bool>('isStoreTestDevice') ?? false;
  } catch (_) {
    return false;
  }
}

/// The only events and properties the app's own captures may carry. No
/// phone number, name, code, address or price is ever an allowed value.
abstract final class AnalyticsEvent {
  static const signInCodeSent = 'Sign-in code sent';
  static const signInCodeFailed = 'Sign-in code failed';
  static const signedIn = 'Signed in';
  static const packageRequestSent = 'Package request sent';
}

const _allowedChannels = {'sms', 'whatsapp'};
const _allowedModes = {'sea', 'air'};
const _allowedReasons = {
  'invalid_number',
  'rate_limited',
  'offline',
  'timeout',
  'whatsapp_unavailable',
  'wrong_code',
  'expired_code',
  'too_many_attempts',
  'not_allowed',
  'other',
};

/// Keeps only the known property keys with known values; anything else
/// (a number, a name, free text) is dropped before it can leave the phone.
Map<String, Object> sanitizeAnalyticsProps(Map<String, Object?> props) {
  final out = <String, Object>{};
  void keep(String key, Set<String> allowed) {
    final value = props[key];
    if (value is String && allowed.contains(value)) out[key] = value;
  }

  keep('channel', _allowedChannels);
  keep('mode', _allowedModes);
  keep('reason', _allowedReasons);
  return out;
}

class AppAnalytics {
  AppAnalytics._();

  /// Tests read what would be sent here (nothing is sent when PostHog is
  /// off, which is every test).
  @visibleForTesting
  static void Function(String name, Map<String, Object> props)? testSink;

  /// A screen name for PostHog (e.g. "Customer sign-in"). Fixed words only.
  static void screen(String name) {
    testSink?.call('\$screen', {'name': name});
    if (!_started) return;
    unawaited(Posthog().screen(screenName: name).catchError((_) {}));
  }

  /// An event with [sanitizeAnalyticsProps]-cleaned properties. A no-op
  /// when PostHog is off (debug builds, emulators, store test phones).
  static void capture(String event, [Map<String, Object?> props = const {}]) {
    final clean = sanitizeAnalyticsProps(props);
    testSink?.call(event, clean);
    if (!_started) return;
    unawaited(
      Posthog().capture(eventName: event, properties: clean).catchError((_) {}),
    );
  }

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
    // Asked only when everything else allows it: one question to the phone.
    if (await isStoreTestDevice()) return;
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
  static Widget wrap(Widget app) => _started ? PostHogWidget(child: app) : app;
}
