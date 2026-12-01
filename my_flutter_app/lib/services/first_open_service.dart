import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Sends the first open to the server; answers when the server has it.
typedef FirstOpenSender = Future<void> Function(Map<String, Object> data);

/// Tells the server, once, that this install was opened for the first time
/// (docs/APP_DOWNLOADS.md): the owner asked to hear about new downloads, and
/// the stores say nothing about one.
///
/// Only a random number and what the phone runs is sent: no name, no number,
/// no account. Someone who updates is not new and sends nothing.
class FirstOpenService {
  FirstOpenService({
    Future<SharedPreferences> Function()? preferences,
    Future<PackageInfo> Function()? packageInfo,
    FirstOpenSender? send,
    DateTime Function()? now,
    TargetPlatform? platform,
    bool web = kIsWeb,
  }) : _preferences = preferences ?? SharedPreferences.getInstance,
       _packageInfo = packageInfo ?? PackageInfo.fromPlatform,
       _send = send ?? _callServer,
       _now = now ?? DateTime.now,
       _platform = platform ?? defaultTargetPlatform,
       _web = web;

  final Future<SharedPreferences> Function() _preferences;
  final Future<PackageInfo> Function() _packageInfo;
  final FirstOpenSender _send;
  final DateTime Function() _now;
  final TargetPlatform _platform;
  final bool _web;

  /// `pending:<number>` until the server has it, then `done`.
  static const stateKey = 'first_open_v1';
  static const _done = 'done';
  static const _pending = 'pending:';

  static const _stores = {
    TargetPlatform.iOS: ('ios', 'com.apple'),
    TargetPlatform.android: ('android', 'com.android.vending'),
  };

  /// Never throws, and never holds the app back: call it unawaited. A phone
  /// with no connection tries again at the next start.
  Future<void> run({required String languageCode}) async {
    final store = _stores[_platform];
    if (_web || store == null) return;
    try {
      final prefs = await _preferences();
      var state = prefs.getString(stateKey);
      if (state == _done) return;
      // Read before anything else waits: what an earlier version saved is how
      // an update is told from a new install, and the rest of the app starts
      // saving its own things meanwhile.
      final hasSavedData = prefs.getKeys().isNotEmpty;
      final info = await _packageInfo();
      if (state == null) {
        final isNew =
            info.installerStore == store.$2 &&
            isNewInstall(
              hasSavedData: hasSavedData,
              installed: info.installTime,
              updated: info.updateTime,
              now: _now(),
            );
        state = isNew ? '$_pending${_randomId()}' : _done;
        await prefs.setString(stateKey, state);
      }
      if (!state.startsWith(_pending)) return;
      await _send({
        'action': 'first_open',
        'installId': state.substring(_pending.length),
        'platform': store.$1,
        'store': store.$2,
        'version': info.version,
        'build': info.buildNumber,
        'language': languageCode,
      });
      await prefs.setString(stateKey, _done);
    } catch (error) {
      debugPrint('First open not sent: $error');
    }
  }

  static Future<void> _callServer(Map<String, Object> data) => FirebaseFunctions
      .instance
      .httpsCallable(
        'resolveSignInIdentifier',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 20)),
      )
      .call(data);

  static String _randomId() {
    final random = Random.secure();
    return List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }
}

/// Whether this start is a new install, rather than an update of an app that
/// was already there. Pure.
///
/// An earlier version leaves something saved, or a much older install date.
/// A date that cannot be read decides nothing.
bool isNewInstall({
  required bool hasSavedData,
  required DateTime? installed,
  required DateTime? updated,
  required DateTime now,
}) {
  if (hasSavedData) return false;
  if (installed != null && now.difference(installed).inDays >= 3) return false;
  if (installed != null &&
      updated != null &&
      updated.difference(installed).inHours >= 1) {
    return false;
  }
  return true;
}
