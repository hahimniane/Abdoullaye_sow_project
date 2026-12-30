import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Alerts for new package requests (functions/request_ring.js).
///
/// Since 12/30/2026 (docs/REQUEST_REMINDERS.md §1) a new request is a normal
/// notification, not a ring: a short, soft "ding" of about one second, played
/// once, on its own Android channel `package_requests`, so it never sounds
/// like a phone call. The reminders every 20 minutes until a price is sent
/// use the same channel and sound, and the same tag (`request-<id>`), so each
/// one replaces the last on the phone. The server still sends a data-only
/// `ring_stop` push once somebody opens the request. This class is the
/// phone's side:
/// - the Android channels (the new one; the old ringing one stays for
///   phones that already have it),
/// - the ding inside the app while it is open (Android: once per new
///   request; on iPhone the system already plays the push sound),
/// - the "New request" bar goes away on `ring_stop`, on a tap, or after one
///   minute.

/// The channel new requests and their reminders use. Must match
/// ANDROID_CHANNEL / ANDROID_SOUND on the server. Normal (high) importance so
/// it shows like a message; the sound plays once, never insistent.
const packageRequestsChannel = AndroidNotificationChannel(
  'package_requests',
  'Package requests',
  description:
      'A short sound for a new package request and for its price reminders.',
  importance: Importance.high,
  sound: RawResourceAndroidNotificationSound(requestDingSound),
  playSound: true,
  enableVibration: true,
);

/// The short sound's name: res/raw/request_ding.ogg (Android),
/// request_ding.caf (iPhone), assets/sounds/request_ding.mp3 (in the app).
const requestDingSound = 'request_ding';

/// The in-app copy of the short sound.
const requestDingAsset = 'sounds/request_ding.mp3';

/// The ringing channel used until 12/30/2026 (7 s ringtone). Channel sounds
/// cannot change once a phone has the channel, so a new channel took over;
/// this one is still created for pushes an old server path may send.
const requestRingChannel = AndroidNotificationChannel(
  'new_request_ring',
  'New requests',
  description: 'Rings when a customer sends a new package request.',
  importance: Importance.max,
  sound: RawResourceAndroidNotificationSound('new_request'),
  playSound: true,
  enableVibration: true,
);

/// How long the ringing bar stays inside the open app at most.
const requestRingInAppLimit = Duration(seconds: 60);

/// The in-app ding plays once, never on a loop.
const requestRingReleaseMode = ReleaseMode.stop;

/// A ringing request, as the push carried it.
@immutable
class RingingRequest {
  const RingingRequest({
    required this.requestId,
    required this.businessId,
    required this.title,
    required this.body,
    required this.data,
  });

  final String requestId;
  final String businessId;
  final String title;
  final String body;
  final Map<String, dynamic> data;
}

/// Whether a push is a ringing request alert.
bool isRingPush(Map<String, dynamic> data) =>
    data['ring']?.toString() == '1' &&
    (data['requestId']?.toString() ?? '').isNotEmpty;

/// Whether a push tells the phone to stop ringing.
bool isRingStopPush(Map<String, dynamic> data) =>
    data['type']?.toString() == 'ring_stop';

/// The notification tag the server used until 12/30/2026
/// (request_ring.js ringTag).
String ringTagFor(String requestId) {
  final clean = requestId.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '');
  final tag = 'req_$clean';
  return tag.length > 60 ? tag.substring(0, 60) : tag;
}

/// The tag of a request's notification since 12/30/2026: the new-request
/// push and every reminder share it, so the newest replaces the last
/// (Android `tag`, iOS `apns-collapse-id`; docs/REQUEST_REMINDERS.md §2).
String requestNotificationTag(String requestId) => 'request-$requestId';

/// Removes the request's notification, under the new tag (`request-<id>`,
/// or the [tag] a `ring_stop` push carries) and the old one (`req_<id>`) so
/// notifications from before 12/30/2026 clear too. Works in the background
/// isolate too.
Future<void> cancelRingNotification(
  FlutterLocalNotificationsPlugin plugin,
  String requestId, {
  String? tag,
}) async {
  if (defaultTargetPlatform != TargetPlatform.android) return;
  // A notification FCM showed itself has id 0 and the push's tag.
  for (final tag in {
    if (tag != null && tag.isNotEmpty) tag,
    requestNotificationTag(requestId),
    ringTagFor(requestId),
  }) {
    try {
      await plugin.cancel(id: 0, tag: tag);
    } catch (error) {
      debugPrint('Request notification not cancelled: $error');
    }
  }
}

class RequestRinger {
  RequestRinger({
    FirebaseFunctions? functions,
    FlutterLocalNotificationsPlugin? notifications,
    AudioPlayer Function()? playerFactory,
  }) : _functions = functions,
       _notifications = notifications ?? FlutterLocalNotificationsPlugin(),
       _playerFactory = playerFactory ?? AudioPlayer.new;

  static RequestRinger instance = RequestRinger();

  final FirebaseFunctions? _functions;
  final FlutterLocalNotificationsPlugin _notifications;
  final AudioPlayer Function() _playerFactory;

  /// The requests ringing in the app now, oldest first (empty when quiet).
  /// The ring banner listens to it.
  final ValueNotifier<List<RingingRequest>> ringing = ValueNotifier(const []);

  /// The newest ringing request (null when quiet).
  RingingRequest? get current =>
      ringing.value.isEmpty ? null : ringing.value.last;

  AudioPlayer? _player;
  final Map<String, Timer> _limits = {};

  /// A ringing push arrived while the app is open. Several can ring at once:
  /// each bar stays until it is opened, stopped elsewhere, or a minute passed.
  /// The short ding plays once for each new request.
  Future<void> start(RingingRequest ring) async {
    final isNew = ringing.value.every((r) => r.requestId != ring.requestId);
    ringing.value = [
      ...ringing.value.where((r) => r.requestId != ring.requestId),
      ring,
    ];
    _limits.remove(ring.requestId)?.cancel();
    _limits[ring.requestId] = Timer(
      requestRingInAppLimit,
      () => unawaited(dismiss(ring.requestId)),
    );
    // On iPhone the push itself already plays the ding (the app lets it
    // play its sound in the foreground); a second sound would play over it.
    if (!isNew || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      _player ??= _playerFactory();
      await _player!.setReleaseMode(requestRingReleaseMode);
      await _player!.play(AssetSource(requestDingAsset));
    } catch (error) {
      debugPrint('In-app request sound failed: $error');
    }
  }

  /// One request stops ringing here; the sound stops with the last one.
  Future<void> dismiss(String requestId) async {
    _limits.remove(requestId)?.cancel();
    final kept = ringing.value.where((r) => r.requestId != requestId).toList();
    if (kept.length == ringing.value.length) return;
    ringing.value = kept;
    if (kept.isEmpty) await _stopSound();
  }

  Future<void> _stopSound() async {
    try {
      await _player?.stop();
    } catch (_) {}
  }

  /// Quiet on this phone only, every ringing request.
  Future<void> silence() async {
    for (final timer in _limits.values) {
      timer.cancel();
    }
    _limits.clear();
    ringing.value = const [];
    await _stopSound();
  }

  /// `ring_stop` arrived: somebody opened that request.
  Future<void> onStopPush(Map<String, dynamic> data) async {
    final requestId = data['requestId']?.toString() ?? '';
    if (requestId.isEmpty) return;
    await dismiss(requestId);
    await cancelRingNotification(
      _notifications,
      requestId,
      tag: data['tag']?.toString(),
    );
  }

  /// This person opened the request: quiet here and on every other phone.
  Future<void> opened({
    required String businessId,
    required String requestId,
  }) async {
    await dismiss(requestId);
    await cancelRingNotification(_notifications, requestId);
    if (businessId.isEmpty || requestId.isEmpty) return;
    try {
      await (_functions ?? FirebaseFunctions.instance)
          .httpsCallable('stopPackageRequestRing')
          .call({'businessId': businessId, 'requestId': requestId});
    } catch (error) {
      // Best-effort: the other phones' bars go away on their own after a
      // minute (the sound already played once).
      debugPrint('Ring stop not sent: $error');
    }
  }
}
