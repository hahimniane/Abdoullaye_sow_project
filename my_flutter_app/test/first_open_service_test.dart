import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/first_open_service.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final now = DateTime(2026, 12, 20, 12);
  late List<Map<String, Object>> sent;
  var offline = false;

  PackageInfo info({
    String? store = 'com.apple',
    DateTime? installed,
    DateTime? updated,
  }) => PackageInfo(
    appName: 'Laawol',
    packageName: 'com.laawoldigital.app',
    version: '1.0.35',
    buildNumber: '72',
    installerStore: store,
    installTime: installed ?? now,
    updateTime: updated ?? now,
  );

  Future<void> start({
    PackageInfo? package,
    TargetPlatform platform = TargetPlatform.iOS,
    bool web = false,
    String language = 'fr',
  }) => FirstOpenService(
    packageInfo: () async => package ?? info(),
    send: (data) async {
      if (offline) throw StateError('offline');
      sent.add(data);
    },
    now: () => now,
    platform: platform,
    web: web,
  ).run(languageCode: language);

  setUp(() {
    sent = [];
    offline = false;
    SharedPreferences.setMockInitialValues({});
  });

  test('a new install is told once, with nothing about the person', () async {
    await start();
    await start();
    expect(sent, hasLength(1));
    expect(sent.single.keys, [
      'action',
      'installId',
      'platform',
      'store',
      'version',
      'build',
      'language',
    ]);
    expect(sent.single['action'], 'first_open');
    expect(sent.single['platform'], 'ios');
    expect(sent.single['language'], 'fr');
    expect(sent.single['installId'], matches(RegExp(r'^[0-9a-f]{32}$')));
  });

  test('a phone with no connection tries again, with the same number', () async {
    offline = true;
    await start();
    final prefs = await SharedPreferences.getInstance();
    final number = prefs.getString(FirstOpenService.stateKey)!.split(':').last;
    offline = false;
    // By now the rest of the app has saved things: still the same new install.
    await prefs.setString('language_code', 'fr');
    await start();
    expect(sent.single['installId'], number);
    await start();
    expect(sent, hasLength(1));
  });

  test('someone who updates is not a new download', () async {
    SharedPreferences.setMockInitialValues({'language_code': 'fr'});
    await start();
    expect(sent, isEmpty);
    // Nothing saved by the old version, but it was installed long ago, or
    // well before this version.
    for (final package in [
      info(installed: now.subtract(const Duration(days: 40))),
      info(installed: now.subtract(const Duration(hours: 30))),
    ]) {
      SharedPreferences.setMockInitialValues({});
      await start(package: package);
      await start(package: package);
    }
    expect(sent, isEmpty);
  });

  test(
    'only the stores count: no TestFlight, cable, emulator or web',
    () async {
      for (final store in [
        'com.apple.testflight',
        'com.apple.simulator',
        null,
      ]) {
        SharedPreferences.setMockInitialValues({});
        await start(package: info(store: store));
      }
      SharedPreferences.setMockInitialValues({});
      await start(web: true);
      await start(platform: TargetPlatform.macOS);
      await start(platform: TargetPlatform.android);
      expect(sent, isEmpty);
      SharedPreferences.setMockInitialValues({});
      await start(
        package: info(store: 'com.android.vending'),
        platform: TargetPlatform.android,
        language: 'en',
      );
      expect(sent.single['platform'], 'android');
      expect(sent.single['store'], 'com.android.vending');
    },
  );

  test('a phone that cannot read its own details starts normally', () async {
    await FirstOpenService(
      packageInfo: () => throw StateError('no info'),
      send: (data) async => sent.add(data),
      platform: TargetPlatform.iOS,
      web: false,
    ).run(languageCode: 'en');
    expect(sent, isEmpty);
  });

  group('isNewInstall', () {
    bool isNew({bool saved = false, DateTime? installed, DateTime? updated}) =>
        isNewInstall(
          hasSavedData: saved,
          installed: installed,
          updated: updated,
          now: now,
        );
    test('dates that cannot be read decide nothing', () {
      expect(isNew(), isTrue);
      expect(isNew(saved: true), isFalse);
    });
    test('a bundle built before it was installed is still a new install', () {
      expect(
        isNew(installed: now, updated: now.subtract(const Duration(days: 9))),
        isTrue,
      );
    });
  });
}
