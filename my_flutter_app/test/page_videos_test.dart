import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/page_videos.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _manifest = {
  'version': 1,
  'clips': {
    'send_where': {
      'v': 2,
      'app': {'en': 'app/send_where-en.mp4', 'fr': 'app/send_where-fr.mp4'},
      'web': {'en': 'web/send_where-en.mp4'},
      'seconds': 9,
    },
    'tracking': {
      'v': 1,
      'web': {'en': 'web/tracking-en.mp4'},
    },
  },
};

void main() {
  group('manifest', () {
    test('parses clips, versions and paths', () {
      final m = PageVideoManifest.parse(_manifest)!;
      expect(m.version, 1);
      expect(m.clips.keys, containsAll(['send_where', 'tracking']));
      expect(m.clips['send_where']!.v, 2);
      expect(m.clips['send_where']!.seconds, 9);
    });

    test('app clip URL is absolute under customer.laawoldigital.com', () {
      final m = PageVideoManifest.parse(_manifest)!;
      expect(
        m.appClipUrl('send_where', 'fr').toString(),
        'https://customer.laawoldigital.com/page-videos/app/send_where-fr.mp4',
      );
      expect(
        pageVideoClipUrl(m, 'send_where', 'web', 'en').toString(),
        'https://customer.laawoldigital.com/page-videos/web/send_where-en.mp4',
      );
    });

    test('a missing page, platform or language gives no clip', () {
      final m = PageVideoManifest.parse(_manifest)!;
      expect(m.appClipUrl('home', 'en'), isNull);
      expect(m.appClipUrl('tracking', 'en'), isNull); // web only
      expect(pageVideoClipUrl(m, 'send_where', 'web', 'fr'), isNull);
      expect(pageVideoClipUrl(null, 'send_where', 'app', 'en'), isNull);
    });

    test('bad clips and unsafe paths are left out', () {
      final m = PageVideoManifest.parse({
        'clips': {
          'a': {
            'v': 0,
            'app': {'en': 'a.mp4'},
          },
          'b': {
            'v': 1.5,
            'app': {'en': 'b.mp4'},
          },
          'c': {
            'app': {'en': 'c.mp4'},
          },
          'd': {
            'v': 1,
            'app': {'en': '../secret.mp4', 'fr': 'https://evil.example/x.mp4'},
          },
          'e': {
            'v': 1,
            'app': {'en': '/abs.mp4', 'fr': 'ok/e.mp4'},
          },
          'Bad-Id': {
            'v': 1,
            'app': {'en': 'x.mp4'},
          },
          'f': 'nope',
        },
      })!;
      expect(m.clips.keys, unorderedEquals(['d', 'e']));
      expect(m.appClipUrl('d', 'en'), isNull);
      expect(m.appClipUrl('d', 'fr'), isNull);
      expect(m.appClipUrl('e', 'en'), isNull);
      expect(m.appClipUrl('e', 'fr'), isNotNull);
    });

    test('not a manifest at all', () {
      expect(PageVideoManifest.parse(null), isNull);
      expect(PageVideoManifest.parse([1, 2]), isNull);
      expect(PageVideoManifest.parse({'version': 1}), isNull);
      expect(PageVideoManifest.parseBody('<html>'), isNull);
      expect(PageVideoManifest.parseBody(''), isNull);
      expect(PageVideoManifest.parseBody(jsonEncode(_manifest)), isNotNull);
    });

    test('safe paths', () {
      expect(isSafePageVideoPath('app/home-en.mp4'), isTrue);
      expect(isSafePageVideoPath('app//x.mp4'), isFalse);
      expect(isSafePageVideoPath('app/./x.mp4'), isFalse);
      expect(isSafePageVideoPath(r'app\x.mp4'), isFalse);
      expect(isSafePageVideoPath('app/x y.mp4'), isFalse);
    });
  });

  test('language: fr is fr, anything else en', () {
    expect(pageVideoLanguage(const Locale('fr')), 'fr');
    expect(pageVideoLanguage(const Locale('fr', 'CA')), 'fr');
    expect(pageVideoLanguage(const Locale('en')), 'en');
    expect(pageVideoLanguage(const Locale('pt')), 'en');
    expect(pageVideoLanguage(null), 'en');
  });

  test('opens by itself when never seen or the version is newer', () {
    expect(shouldAutoOpenPageVideo(clipV: 1), isTrue);
    expect(shouldAutoOpenPageVideo(clipV: 1, seenV: 1), isFalse);
    expect(shouldAutoOpenPageVideo(clipV: 2, seenV: 1), isTrue);
    expect(shouldAutoOpenPageVideo(clipV: 1, seenV: 3), isFalse);
  });

  test('audience: wait until known, never for business accounts', () {
    bool? who({
      bool initializing = false,
      bool signedIn = true,
      bool anonymous = false,
      bool profileLoaded = true,
      bool business = false,
    }) => pageVideoAudienceFrom(
      initializing: initializing,
      signedIn: signedIn,
      anonymous: anonymous,
      profileLoaded: profileLoaded,
      hasBusinessDashboardAccess: business,
    );
    expect(who(initializing: true), isNull);
    expect(who(profileLoaded: false), isNull);
    expect(who(), isTrue);
    expect(who(business: true), isFalse);
    expect(who(signedIn: false, profileLoaded: false), isTrue);
    expect(who(anonymous: true, profileLoaded: false), isTrue);
  });

  group('service', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    test('manifest fetched once per run, a failure is kept', () async {
      var calls = 0;
      final failing = PageVideoService(
        fetchManifest: () async {
          calls++;
          throw Exception('offline');
        },
      );
      expect(await failing.manifest(), isNull);
      expect(await failing.manifest(), isNull);
      expect(calls, 1);
      expect(failing.manifestDone, isTrue);

      var okCalls = 0;
      final ok = PageVideoService(
        fetchManifest: () async {
          okCalls++;
          return jsonEncode(_manifest);
        },
      );
      expect(ok.loadedManifest, isNull);
      final m = await ok.manifest();
      await ok.manifest();
      expect(okCalls, 1);
      expect(m!.clips['send_where']!.v, 2);
      expect(ok.loadedManifest, same(m));
    });

    test('seen flags: page_video_seen_<id> = v, restored on failure', () async {
      final service = PageVideoService(fetchManifest: () async => null);
      expect(await service.seenVersion('home'), isNull);
      expect(await service.markSeen('home', 2), isNull);
      expect(await service.seenVersion('home'), 2);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getInt('page_video_seen_home'), 2);

      // A newer clip that failed to start puts the old one back.
      expect(await service.markSeen('home', 3), 2);
      await service.restoreSeen('home', 2);
      expect(prefs.getInt('page_video_seen_home'), 2);

      await service.restoreSeen('home', null);
      expect(prefs.containsKey('page_video_seen_home'), isFalse);
      expect(pageVideoSeenKey('send_where'), 'page_video_seen_send_where');
    });

    test('no phone storage: nothing is remembered', () async {
      final service = PageVideoService(
        fetchManifest: () async => null,
        preferences: () async => throw Exception('no storage'),
      );
      expect(await service.canRemember(), isFalse);
      expect(await service.seenVersion('home'), isNull);
      expect(await service.markSeen('home', 1), isNull);
    });

    test('holds', () {
      final service = PageVideoService(fetchManifest: () async => null);
      final a = Object();
      final b = Object();
      expect(service.held, isFalse);
      service.hold(a);
      service.hold(b);
      service.release(a);
      expect(service.held, isTrue);
      service.release(b);
      expect(service.held, isFalse);
    });
  });
}
