import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/widgets/ship_mode_choice.dart';

/// docs/REQUEST_REMINDERS.md §3 (owner 12/30/2026): every request a
/// business sees says how it travels, big, with a picture - SEA (ship, deep
/// blue) or AIR (plane, orange) - so a company that ships both ways never
/// misreads it.

PackageRequest _req(Map<String, dynamic> extra) =>
    PackageRequest.fromMap('r1', {'businessId': 'b1', 'code': 'R-1', ...extra});

Future<void> _pump(WidgetTester tester, Widget child, Locale locale) =>
    tester.pumpWidget(
      MaterialApp(
        locale: locale,
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(body: Center(child: child)),
      ),
    );

void main() {
  group('how a request travels', () {
    test('air when the customer chose air', () {
      expect(_req({'shipMode': 'air'}).travelsByAir, isTrue);
    });
    test('sea when the customer chose sea', () {
      expect(_req({'shipMode': 'sea'}).travelsByAir, isFalse);
    });
    test('missing (a request from before price lists) reads as sea', () {
      expect(_req({}).travelsByAir, isFalse);
      expect(_req({'shipMode': ''}).travelsByAir, isFalse);
    });
    test('Guinea -> USA (direction to_us) always flies', () {
      expect(_req({'direction': 'to_us'}).travelsByAir, isTrue);
      expect(
        _req({'direction': 'to_us', 'shipMode': 'sea'}).travelsByAir,
        isTrue,
      );
    });
  });

  for (final (locale, sea, air) in const [
    (Locale('en'), 'SEA', 'AIR'),
    (Locale('fr'), 'MER', 'AVION'),
  ]) {
    testWidgets('SEA label: ship, deep blue, bold uppercase ($locale)', (
      tester,
    ) async {
      await _pump(tester, const RequestModeLabel(air: false), locale);
      expect(find.byKey(const Key('request-mode-label:sea')), findsOneWidget);
      final text = tester.widget<Text>(find.text(sea));
      expect(text.style?.color, const Color(0xFF1D4ED8));
      expect(text.style?.fontWeight, FontWeight.w800);
      expect(text.style!.fontSize, greaterThanOrEqualTo(13));
      final icon = tester.widget<Icon>(find.byType(Icon));
      expect(icon.icon, Icons.directions_boat);
      final box = tester.widget<Container>(
        find.byKey(const Key('request-mode-label:sea')),
      );
      expect((box.decoration! as BoxDecoration).color, const Color(0xFFDBEAFE));
      expect(find.text(air), findsNothing);
    });

    testWidgets('AIR label: plane, orange, bold uppercase ($locale)', (
      tester,
    ) async {
      await _pump(tester, const RequestModeLabel(air: true), locale);
      expect(find.byKey(const Key('request-mode-label:air')), findsOneWidget);
      final text = tester.widget<Text>(find.text(air));
      expect(text.style?.color, const Color(0xFFC2410C));
      expect(text.style?.fontWeight, FontWeight.w800);
      final icon = tester.widget<Icon>(find.byType(Icon));
      expect(icon.icon, Icons.flight);
      final box = tester.widget<Container>(
        find.byKey(const Key('request-mode-label:air')),
      );
      expect((box.decoration! as BoxDecoration).color, const Color(0xFFFFEDD5));
      expect(find.text(sea), findsNothing);
    });
  }

  testWidgets('a bigger label for a page header', (tester) async {
    await _pump(
      tester,
      const RequestModeLabel(air: true, fontSize: 18),
      const Locale('en'),
    );
    expect(tester.widget<Text>(find.text('AIR')).style?.fontSize, 18);
    expect(tester.widget<Icon>(find.byType(Icon)).size, 22);
  });
}
