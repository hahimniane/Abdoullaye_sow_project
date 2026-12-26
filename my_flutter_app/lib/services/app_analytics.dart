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
    // The app's own words show in recordings (owner 12/22: everything was
    // black, so nobody could see which button people were stuck on). What
    // people type, every number and every email stay hidden: [replayTextMask].
    ..maskAllTexts = true
    ..textMaskPolicy = replayTextMask
    // Photos stay hidden: package photos and driver ID cards are pictures.
    ..maskAllImages = true
    ..maskAllPlatformViews = true;
  return config;
}

final _hideNumbers = PostHogTextMaskPolicies.digits();
final _email = RegExp(r'[\w.+-]+@[\w-]+\.[\w.-]+');
final _digit = RegExp(r'[0-9]');

/// What a recording may show of one piece of text: anything typed into a
/// field is hidden whole, and so is a label with an email address; elsewhere
/// numbers (phones, prices, codes) are hidden and the words around them show.
PostHogTextMask replayTextMask(String text, Widget widget) {
  if (widget is EditableText) return const PostHogTextMask.all();
  if (_email.hasMatch(text)) return const PostHogTextMask.all();
  if (!_digit.hasMatch(text)) return const PostHogTextMask.none();
  return _hideNumbers(text, widget);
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
  static const labelPrintFailed = 'label_print_failed';

  /// Send a package: the way chosen on the handoff screen (`choice`).
  static const handoffTapped = 'handoff_tapped';

  /// Send a package: the WhatsApp help line tapped (`step`).
  static const requestHelpTapped = 'request_help_tapped';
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
const _allowedChoices = {'bring_in', 'collect'};
const _allowedSteps = {'where', 'items', 'handoff', 'pickup'};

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
  keep('choice', _allowedChoices);
  keep('step', _allowedSteps);
  return out;
}

/// The `user_kind` super property: which side of the app a signed-in person
/// is on, so the dashboards can split customers from business staff
/// (owner 12/22). Only these three words, never who the person is: no id,
/// name, phone or email. Business owners (and full-access staff) count as
/// `staff`, the business side; Laawol's own admins as `admin`. Null when
/// nobody is signed in, or for a guest session (no account yet).
String? analyticsUserKind({
  required bool signedIn,
  required bool anonymous,
  required bool isAdmin,
  required bool isBusinessOwner,
  required bool isStaff,
}) {
  if (!signedIn || anonymous) return null;
  if (isAdmin) return 'admin';
  if (isBusinessOwner || isStaff) return 'staff';
  return 'customer';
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

  /// A label print run that failed (owner 12/22): the developer reads the
  /// printer log in PostHog instead of asking the owner to copy it. Fixed
  /// keys only; [log] is the printer's technical log with codes and nearby
  /// device names already taken out (label_printer.dart redactPrintReport)
  /// and is cut to 4000 characters here too. Fire and forget.
  static void captureLabelPrintFailed({
    required String model,
    required String failure,
    required int printed,
    required int requested,
    required String log,
  }) {
    final props = <String, Object>{
      'model': model,
      'failure': failure,
      'printed': printed,
      'requested': requested,
      'log': log.length <= 4000 ? log : log.substring(log.length - 4000),
    };
    testSink?.call(AnalyticsEvent.labelPrintFailed, props);
    if (!_started) return;
    unawaited(
      Posthog()
          .capture(
            eventName: AnalyticsEvent.labelPrintFailed,
            properties: props,
          )
          .catchError((_) {}),
    );
  }

  static bool _started = false;

  /// True once PostHog is running in this app.
  static bool get started => _started;

  static String? _userKind;

  /// The `user_kind` last set ([analyticsUserKind]); tests read it.
  @visibleForTesting
  static String? get userKind => _userKind;

  @visibleForTesting
  static void resetUserKindForTest() => _userKind = null;

  /// Puts `user_kind` on every later event (a PostHog super property), or
  /// takes it off when [kind] is null. Only a change reaches PostHog; never
  /// waits and never throws. Kept until PostHog starts, then sent.
  static void setUserKind(String? kind) {
    if (kind == _userKind) return;
    _userKind = kind;
    if (_started) _sendUserKind();
  }

  static void _sendUserKind() {
    final kind = _userKind;
    final call = kind == null
        ? Posthog().unregister('user_kind')
        : Posthog().register('user_kind', kind);
    unawaited(call.catchError((_) {}));
  }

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
    // The role may have loaded first.
    if (_userKind != null) _sendUserKind();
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
