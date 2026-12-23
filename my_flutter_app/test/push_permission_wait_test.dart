import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/push_notification_service.dart';

/// The first-open tour waits for the iPhone's "Allow notifications?"
/// question: on the simulator (12/23) the first card opened under it.

const _denied = NotificationSettings(
  alert: AppleNotificationSetting.disabled,
  announcement: AppleNotificationSetting.disabled,
  authorizationStatus: AuthorizationStatus.denied,
  badge: AppleNotificationSetting.disabled,
  carPlay: AppleNotificationSetting.disabled,
  lockScreen: AppleNotificationSetting.disabled,
  notificationCenter: AppleNotificationSetting.disabled,
  showPreviews: AppleShowPreviewSetting.never,
  timeSensitive: AppleNotificationSetting.disabled,
  criticalAlert: AppleNotificationSetting.disabled,
  sound: AppleNotificationSetting.disabled,
  providesAppNotificationSettings: AppleNotificationSetting.disabled,
);

class _AskingMessaging extends Fake implements FirebaseMessaging {
  final answer = Completer<NotificationSettings>();

  @override
  Future<NotificationSettings> requestPermission({
    bool alert = true,
    bool announcement = false,
    bool badge = true,
    bool carPlay = false,
    bool criticalAlert = false,
    bool provisional = false,
    bool sound = true,
    bool providesAppNotificationSettings = false,
  }) => answer.future;
}

class _NoLocal extends Fake implements FlutterLocalNotificationsPlugin {}

class _NoFirestore extends Fake implements FirebaseFirestore {}

class _NoAuth extends Fake implements FirebaseAuth {}

void main() {
  test('with no question open, the wait ends at once', () async {
    var done = false;
    unawaited(
      PushNotificationService.waitForPermissionAsk().then((_) {
        done = true;
      }),
    );
    await Future<void>.delayed(Duration.zero);
    expect(done, isTrue);
  });

  test('the wait lasts until the question is answered', () async {
    final messaging = _AskingMessaging();
    final service = PushNotificationService(
      messaging: messaging,
      firestore: _NoFirestore(),
      auth: _NoAuth(),
      localNotifications: _NoLocal(),
    );
    final asking = service.requestPermissionAndRegister();
    var waited = false;
    unawaited(
      PushNotificationService.waitForPermissionAsk().then((_) {
        waited = true;
      }),
    );
    await Future<void>.delayed(const Duration(milliseconds: 10));
    expect(waited, isFalse, reason: 'the question is still on screen');

    messaging.answer.complete(_denied);
    final settings = await asking;
    expect(settings.authorizationStatus, AuthorizationStatus.denied);
    await Future<void>.delayed(Duration.zero);
    expect(waited, isTrue);

    // Afterwards nothing is open: a later wait ends at once.
    var again = false;
    unawaited(
      PushNotificationService.waitForPermissionAsk().then((_) {
        again = true;
      }),
    );
    await Future<void>.delayed(Duration.zero);
    expect(again, isTrue);
  });
}
