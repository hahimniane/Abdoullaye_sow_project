import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/whatsapp_waiting.dart';
import 'package:my_flutter_app/widgets/app_bottom_nav.dart';
import 'package:my_flutter_app/widgets/whatsapp_waiting_widgets.dart';

class _Feed implements WhatsAppWaitingFeed {
  _Feed();
  final business = StreamController<int>.broadcast(sync: true);
  final laawol = StreamController<int>.broadcast(sync: true);
  String? asked;

  @override
  Stream<int> businessWaiting(String businessId) {
    asked = businessId;
    return business.stream;
  }

  @override
  Stream<int> laawolWaiting() => laawol.stream;
}

Widget _wrap(Widget child, {Locale locale = const Locale('en')}) => MaterialApp(
  locale: locale,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: Scaffold(body: Center(child: child)),
);

void main() {
  test('badge text hides at 0 and caps at 9+', () {
    expect(waitingBadgeText(0), '');
    expect(waitingBadgeText(-3), '');
    expect(waitingBadgeText(1), '1');
    expect(waitingBadgeText(9), '9');
    expect(waitingBadgeText(10), '9+');
    expect(waitingBadgeText(250), '9+');
  });

  test('a missing or odd counter field is 0', () {
    expect(waitingCountFrom(null), 0);
    expect(waitingCountFrom('4'), 0);
    expect(waitingCountFrom(-2), 0);
    expect(waitingCountFrom(3), 3);
    expect(waitingCountFrom(3.0), 3);
  });

  testWidgets('business badge follows the live counter', (tester) async {
    final feed = _Feed();
    await tester.pumpWidget(
      _wrap(
        WhatsAppWaitingBadge(
          scope: WhatsAppWaitingScope.business,
          businessId: 'biz1',
          feed: feed,
        ),
      ),
    );
    expect(feed.asked, 'biz1');
    expect(find.byKey(const Key('whatsapp-waiting-badge')), findsNothing);
    feed.business.add(3);
    await tester.pump();
    expect(find.text('3'), findsOneWidget);
    feed.business.add(12);
    await tester.pump();
    expect(find.text('9+'), findsOneWidget);
    feed.business.add(0);
    await tester.pump();
    expect(find.byKey(const Key('whatsapp-waiting-badge')), findsNothing);
  });

  testWidgets('admin scope reads the Laawol counter', (tester) async {
    final feed = _Feed();
    await tester.pumpWidget(
      _wrap(
        WhatsAppWaitingBadge(scope: WhatsAppWaitingScope.laawol, feed: feed),
      ),
    );
    feed.business.add(5);
    feed.laawol.add(2);
    await tester.pump();
    expect(find.text('2'), findsOneWidget);
    expect(find.text('5'), findsNothing);
  });

  testWidgets('no business id means no badge and no read', (tester) async {
    final feed = _Feed();
    await tester.pumpWidget(
      _wrap(
        WhatsAppWaitingBadge(scope: WhatsAppWaitingScope.business, feed: feed),
      ),
    );
    expect(feed.asked, isNull);
    expect(find.byKey(const Key('whatsapp-waiting-badge')), findsNothing);
  });

  testWidgets('tab bar draws the badge over the Support icon', (tester) async {
    final feed = _Feed();
    await tester.pumpWidget(
      _wrap(
        AppBottomNav(
          currentIndex: 0,
          onTap: (_) {},
          items: [
            const AppBottomNavItem(icon: Icons.home, label: 'Home'),
            AppBottomNavItem(
              icon: Icons.support_agent,
              label: 'Support',
              badge: WhatsAppWaitingBadge(
                scope: WhatsAppWaitingScope.business,
                businessId: 'b',
                feed: feed,
              ),
            ),
          ],
        ),
      ),
    );
    feed.business.add(4);
    await tester.pump();
    expect(find.text('4'), findsOneWidget);
  });

  testWidgets('card shows the sentence in English and French and opens', (
    tester,
  ) async {
    for (final entry in {
      const Locale('en'): '2 customers waiting for your reply',
      const Locale('fr'): '2 clients attendent votre réponse',
    }.entries) {
      final feed = _Feed();
      var opened = 0;
      await tester.pumpWidget(
        _wrap(
          WhatsAppWaitingCard(
            businessId: 'b',
            feed: feed,
            onOpen: () => opened++,
          ),
          locale: entry.key,
        ),
      );
      expect(find.byKey(const Key('whatsapp-waiting-card')), findsNothing);
      feed.business.add(2);
      await tester.pump();
      expect(find.text(entry.value), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const Key('whatsapp-waiting-card'))).height,
        greaterThanOrEqualTo(44),
      );
      await tester.tap(find.byKey(const Key('whatsapp-waiting-card')));
      expect(opened, 1);
      feed.business.add(0);
      await tester.pump();
      expect(find.byKey(const Key('whatsapp-waiting-card')), findsNothing);
    }
  });
}
