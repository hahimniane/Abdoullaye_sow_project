import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/page_videos.dart';
import 'package:my_flutter_app/widgets/page_video.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// A player with no platform behind it: [advance] moves the clip on.
class FakePageVideoController extends ChangeNotifier
    implements PageVideoController {
  FakePageVideoController(this.url, {this.failInit = false});

  final Uri url;
  final bool failInit;
  bool initialized = false;
  bool playing = false;
  double volume = 0;
  bool looping = true;
  bool disposed = false;
  Duration _position = Duration.zero;

  void advance(Duration by) {
    _position += by;
    notifyListeners();
  }

  @override
  Future<void> initialize() async {
    if (failInit) throw Exception('no video');
    initialized = true;
  }

  @override
  Future<void> play() async => playing = true;

  @override
  Future<void> setVolume(double v) async => volume = v;

  @override
  Future<void> setLooping(bool l) async => looping = l;

  @override
  bool get isInitialized => initialized;

  @override
  bool get hasStarted => initialized && _position > Duration.zero;

  @override
  bool get hasError => false;

  @override
  Duration get position => _position;

  @override
  Duration get duration => const Duration(seconds: 9);

  @override
  Size get size => const Size(720, 1280);

  @override
  Widget buildView() => const ColoredBox(color: Colors.black);

  @override
  Future<void> dispose() async {
    disposed = true;
    super.dispose();
  }
}

String _manifestWith(String pageId, {int v = 1}) => jsonEncode({
  'version': 1,
  'clips': {
    pageId: {
      'v': v,
      'app': {'en': 'app/$pageId-en.mp4', 'fr': 'app/$pageId-fr.mp4'},
      'seconds': 9,
    },
  },
});

void main() {
  late List<FakePageVideoController> made;
  late bool failInit;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    made = [];
    failInit = false;
  });

  PageVideoController factory(Uri url) {
    final c = FakePageVideoController(url, failInit: failInit);
    made.add(c);
    return c;
  }

  Widget app({
    required PageVideoService service,
    String pageId = PageVideoIds.home,
    bool? audience = true,
    Locale locale = const Locale('en'),
  }) => MaterialApp(
    locale: locale,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      body: Column(
        children: [
          PageVideoButton(
            pageId: pageId,
            service: service,
            controllerFactory: factory,
            audience: (_) => audience,
          ),
          const Text('page'),
        ],
      ),
    ),
  );

  Future<void> frames(WidgetTester tester, [int n = 10]) async {
    for (var i = 0; i < n; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<int?> seen(String id) async =>
      (await SharedPreferences.getInstance()).getInt(pageVideoSeenKey(id));

  final sheet = find.byKey(const Key('page-video-sheet'));
  final pill = find.byKey(const Key('page-video-watch-how'));

  testWidgets('no pill and no pop-up when the manifest lacks the clip', (
    tester,
  ) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith('tracking'),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);
    expect(pill, findsNothing);
    expect(sheet, findsNothing);
    expect(made, isEmpty);
  });

  testWidgets('no pill when the manifest fails', (tester) async {
    final service = PageVideoService(
      fetchManifest: () async => throw Exception('offline'),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);
    expect(pill, findsNothing);
    expect(sheet, findsNothing);
  });

  testWidgets('opens once by itself, marked seen on open, then the pill', (
    tester,
  ) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home, v: 3),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);

    expect(sheet, findsOneWidget);
    expect(await seen(PageVideoIds.home), 3);
    expect(find.text('How this page works'), findsOneWidget);
    expect(find.text('Got it'), findsOneWidget);
    expect(find.byTooltip('Close'), findsOneWidget);
    final c = made.single;
    expect(
      c.url.toString(),
      'https://customer.laawoldigital.com/page-videos/app/home-en.mp4',
    );
    expect(c.playing, isTrue);
    expect(c.volume, 1, reason: 'the app plays with sound');
    expect(c.looping, isFalse);

    c.advance(const Duration(seconds: 4));
    await tester.pump();
    expect(find.text('0:04'), findsOneWidget);
    expect(find.text('0:09'), findsOneWidget);

    // Past the start time it stays open (nothing closes by itself).
    await tester.pump(const Duration(seconds: 7));
    expect(sheet, findsOneWidget);

    await tester.tap(find.byKey(const Key('page-video-got-it')));
    await frames(tester);
    expect(sheet, findsNothing);
    expect(c.disposed, isTrue);
    expect(pill, findsOneWidget);

    // A second visit: the pill, no pop-up.
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app(service: service));
    await frames(tester, 30);
    expect(sheet, findsNothing);
    expect(made, hasLength(1));
    expect(pill, findsOneWidget);

    // The pill plays it again, any time.
    await tester.tap(pill);
    await frames(tester);
    expect(sheet, findsOneWidget);
    expect(made, hasLength(2));
    made.last.advance(const Duration(seconds: 1));
    await tester.pump();
    await tester.tap(find.byKey(const Key('page-video-close')));
    await frames(tester);
    expect(sheet, findsNothing);
  });

  testWidgets('a newer clip version opens by itself again', (tester) async {
    SharedPreferences.setMockInitialValues({
      pageVideoSeenKey(PageVideoIds.home): 1,
    });
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home, v: 2),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);
    expect(sheet, findsOneWidget);
    expect(await seen(PageVideoIds.home), 2);
    made.single.advance(const Duration(seconds: 1));
    await tester.tap(find.byKey(const Key('page-video-got-it')));
    await frames(tester);
  });

  testWidgets('not started within 6 s: closes and the page is not seen', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      pageVideoSeenKey(PageVideoIds.home): 1,
    });
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home, v: 2),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);
    expect(sheet, findsOneWidget);

    // The clip never moves.
    await tester.pump(const Duration(seconds: 6));
    await frames(tester);
    expect(sheet, findsNothing);
    expect(await seen(PageVideoIds.home), 1, reason: 'the old version stays');
    expect(made.single.disposed, isTrue);
  });

  testWidgets('a clip that fails to load never opens and is not seen', (
    tester,
  ) async {
    failInit = true;
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home),
    );
    await tester.pumpWidget(app(service: service));
    await frames(tester);
    expect(sheet, findsNothing);
    expect(await seen(PageVideoIds.home), isNull);
    expect(made.single.disposed, isTrue);
    // The pill still offers it.
    expect(pill, findsOneWidget);
  });

  testWidgets('never for business accounts; waits while the role is unknown', (
    tester,
  ) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home),
    );
    await tester.pumpWidget(app(service: service, audience: false));
    await frames(tester, 30);
    expect(pill, findsNothing);
    expect(sheet, findsNothing);

    await tester.pumpWidget(app(service: service, audience: null));
    await frames(tester, 30);
    expect(pill, findsNothing);
    expect(sheet, findsNothing);
    expect(await seen(PageVideoIds.home), isNull);
  });

  testWidgets('waits for the first-open tour, then opens', (tester) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home),
    );
    final tour = Object();
    service.hold(tour);
    await tester.pumpWidget(app(service: service));
    await frames(tester, 30);
    expect(sheet, findsNothing);
    expect(pill, findsOneWidget);
    expect(await seen(PageVideoIds.home), isNull);

    service.release(tour);
    await tester.pump(const Duration(seconds: 1));
    await frames(tester);
    expect(sheet, findsOneWidget);
    expect(await seen(PageVideoIds.home), 1);
    made.single.advance(const Duration(seconds: 1));
    await tester.tap(find.byKey(const Key('page-video-got-it')));
    await frames(tester);
  });

  testWidgets('not under another page: opens once it is back in front', (
    tester,
  ) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.home),
    );
    final nav = GlobalKey<NavigatorState>();
    await tester.pumpWidget(
      MaterialApp(
        navigatorKey: nav,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(body: Text('base')),
      ),
    );
    // A sign-in page on top of the page with the clip.
    nav.currentState!.push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          body: PageVideoButton(
            pageId: PageVideoIds.home,
            service: service,
            controllerFactory: factory,
            audience: (_) => true,
          ),
        ),
      ),
    );
    nav.currentState!.push(
      MaterialPageRoute<void>(
        builder: (_) => const Scaffold(body: Text('sign in')),
      ),
    );
    await frames(tester, 30);
    expect(sheet, findsNothing);
    expect(made, isEmpty);

    // Back to the page: now it opens.
    nav.currentState!.pop();
    await tester.pump(const Duration(seconds: 1));
    await frames(tester);
    expect(sheet, findsOneWidget);
    made.single.advance(const Duration(seconds: 1));
    await tester.tap(find.byKey(const Key('page-video-got-it')));
    await frames(tester);
  });

  testWidgets('French: the French clip and words', (tester) async {
    final service = PageVideoService(
      fetchManifest: () async => _manifestWith(PageVideoIds.tracking),
    );
    await tester.pumpWidget(
      app(
        service: service,
        pageId: PageVideoIds.tracking,
        locale: const Locale('fr'),
      ),
    );
    await frames(tester);
    expect(sheet, findsOneWidget);
    expect(made.single.url.path, '/page-videos/app/tracking-fr.mp4');
    expect(find.text('Comment marche cette page'), findsOneWidget);
    expect(find.text("J'ai compris"), findsOneWidget);
    expect(find.byTooltip('Fermer'), findsOneWidget);
    made.single.advance(const Duration(seconds: 1));
    await tester.tap(find.byKey(const Key('page-video-got-it')));
    await frames(tester);
    expect(find.text('Voir comment'), findsOneWidget);
  });

  testWidgets('pill is 44 px tall', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: Center(child: WatchHowPill(onTap: () {})),
        ),
      ),
    );
    expect(tester.getSize(find.byType(WatchHowPill)).height, 44);
    expect(find.text('Watch how'), findsOneWidget);
  });

  test('times read m:ss', () {
    expect(pageVideoTime(Duration.zero), '0:00');
    expect(pageVideoTime(const Duration(milliseconds: 4900)), '0:04');
    expect(pageVideoTime(const Duration(seconds: 75)), '1:15');
  });
}
