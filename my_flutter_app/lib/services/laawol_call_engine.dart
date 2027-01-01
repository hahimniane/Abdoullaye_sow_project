/// The internet call itself (docs/LAAWOL_CALLS.md "Libraries"): behind
/// [LaawolCallEngine] so the calling screen is tested with a fake
/// (`test/fixtures/fake_laawol_calls.dart`). The real one is Twilio Voice
/// (`twilio_voice`), outgoing calls only: no incoming calls, no PushKit or
/// FCM registration with Twilio.
library;

import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:twilio_voice/twilio_voice.dart';

/// Whether this phone can place a Laawol call. `twilio_voice` needs
/// Android 8 (API 26); the app still installs on Android 7
/// (`tools:overrideLibrary` in AndroidManifest.xml), so there Call free is
/// hidden and today's number + WhatsApp show instead. Read once at startup.
abstract final class LaawolCallSupport {
  static bool _canCall = true;

  /// False on an Android device older than 8, or one without Android's call
  /// system (some Wi-Fi tablets): Call free is hidden there.
  static bool get deviceCanCall => _canCall;

  @visibleForTesting
  static set deviceCanCall(bool value) => _canCall = value;

  /// Android 8 is API 26.
  static bool sdkCanCall(int? sdkInt) => sdkInt == null || sdkInt >= 26;

  static Future<void> load({
    TargetPlatform? platform,
    MethodChannel channel =
        const MethodChannel('com.laawoldigital.app/device'),
  }) async {
    if ((platform ?? defaultTargetPlatform) != TargetPlatform.android ||
        kIsWeb) {
      _canCall = true;
      return;
    }
    _canCall = false;
    try {
      final sdk = await channel.invokeMethod<int>('sdkInt');
      // An older build's bridge answers nothing: no call, to be safe.
      if (sdk == null || !sdkCanCall(sdk)) return;
      final callService = await channel.invokeMethod<bool>('hasCallService');
      _canCall = callService == true;
    } catch (_) {
      _canCall = false;
    }
  }
}

/// What happens to a call while it runs.
enum LaawolCallEngineEvent {
  /// The company's phone is ringing.
  ringing,

  /// They picked up (or Twilio bridged the call).
  connected,

  /// The call is over (either side hung up, or it never connected).
  ended,

  /// The SDK could not place it.
  failed,
}

/// Places one outgoing internet call at a time.
abstract interface class LaawolCallEngine {
  /// Events of the call placed by [connect].
  Stream<LaawolCallEngineEvent> get events;

  /// Places the call with the server's access [token]; [params] reach the
  /// TwiML webhook (`callId`). Throws when it cannot be placed.
  Future<void> connect({
    required String token,
    required Map<String, String> params,
  });

  Future<void> setMuted(bool muted);

  Future<void> setSpeaker(bool on);

  Future<void> hangUp();

  Future<void> dispose();
}

/// `twilio_voice` behind [LaawolCallEngine].
///
/// Android places calls through the plugin's ConnectionService: it needs a
/// registered phone account and the phone-call permissions, asked here on
/// the first call. iOS uses CallKit for the call it places; nothing is
/// registered for incoming calls (no device token is ever given to Twilio
/// on iOS; on Android the plugin requires one with the access token, and
/// the token has no incoming grant, so nothing can ring this phone).
class TwilioVoiceCallEngine implements LaawolCallEngine {
  TwilioVoiceCallEngine();

  final StreamController<LaawolCallEngineEvent> _events =
      StreamController<LaawolCallEngineEvent>.broadcast();
  StreamSubscription<CallEvent>? _sub;

  TwilioVoicePlatform get _voice => TwilioVoicePlatform.instance;

  @override
  Stream<LaawolCallEngineEvent> get events => _events.stream;

  void _listen() {
    _sub ??= _voice.callEventsListener.listen(
      (event) {
        final mapped = switch (event) {
          CallEvent.ringing => LaawolCallEngineEvent.ringing,
          CallEvent.connected ||
          CallEvent.answer ||
          CallEvent.reconnected => LaawolCallEngineEvent.connected,
          CallEvent.callEnded ||
          CallEvent.declined ||
          CallEvent.missedCall => LaawolCallEngineEvent.ended,
          _ => null,
        };
        if (mapped != null && !_events.isClosed) _events.add(mapped);
      },
      onError: (Object _) {
        if (!_events.isClosed) _events.add(LaawolCallEngineEvent.failed);
      },
    );
  }

  Future<void> _androidReady() async {
    await _voice.requestReadPhoneStatePermission();
    await _voice.requestReadPhoneNumbersPermission();
    await _voice.requestCallPhonePermission();
    await _voice.requestManageOwnCallsPermission();
    if (!await _voice.hasRegisteredPhoneAccount()) {
      await _voice.registerPhoneAccount();
    }
  }

  @override
  Future<void> connect({
    required String token,
    required Map<String, String> params,
  }) async {
    _listen();
    if (Platform.isAndroid) {
      await _androidReady();
      // The Android plugin keeps the access token only with a device token.
      final device = await FirebaseMessaging.instance.getToken().timeout(
        const Duration(seconds: 5),
        onTimeout: () => null,
      );
      final saved = await _voice
          .setTokens(accessToken: token, deviceToken: device ?? 'none')
          .timeout(const Duration(seconds: 5), onTimeout: () => false);
      if (saved != true) throw StateError('twilio tokens');
    } else {
      // iOS keeps the token at once; with no VoIP device token it never
      // answers the call, so it is not awaited past a moment.
      await _voice
          .setTokens(accessToken: token)
          .timeout(const Duration(seconds: 2), onTimeout: () => null);
    }
    if (Platform.isAndroid) {
      final placed = await _voice.call.connect(extraOptions: params);
      if (placed != true) throw StateError('twilio connect');
      return;
    }
    // iOS: the plugin starts the call through CallKit, which needs a
    // non-empty handle ("To"), and it never answers the connect request,
    // so waiting on it would end a ringing call at the time limit. The
    // call's own events (ringing, connected, ended) drive the screen.
    unawaited(
      _voice.call
          .connect(extraOptions: {'To': 'Laawol', ...params})
          .catchError((Object _) => null),
    );
  }

  @override
  Future<void> setMuted(bool muted) async {
    await _voice.call.toggleMute(muted);
  }

  @override
  Future<void> setSpeaker(bool on) async {
    await _voice.call.toggleSpeaker(on);
  }

  @override
  Future<void> hangUp() async {
    await _voice.call.hangUp();
  }

  @override
  Future<void> dispose() async {
    await _sub?.cancel();
    _sub = null;
    await _events.close();
  }
}
