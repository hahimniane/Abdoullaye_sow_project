import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/car_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_cars.dart';
import 'package:my_flutter_app/widgets/request_car_card.dart';

/// 12/30 tester: a saved form brought back turned a listed car (Toyota
/// Corolla) into "Other (type it)" on the website, which decided before its
/// car list had loaded. The app's card must decide only once the list is in:
/// a restored listed make and model stay the listed choices, a typed one is
/// "Other" with its words.
Widget _card(BasketCar car, {Future<void> Function()? loader}) => MaterialApp(
  locale: const Locale('en'),
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: Scaffold(
    body: SingleChildScrollView(
      child: RequestCarCard(
        index: 0,
        car: car,
        vinController: TextEditingController(),
        onChanged: (_) {},
        onRemove: () {},
        catalogLoader: loader,
      ),
    ),
  ),
);

void main() {
  const corolla = BasketCar(make: 'Toyota', model: 'Corolla', year: '2015');

  // First in the file: the catalog is not loaded yet, as after a restart.
  testWidgets('a restored Toyota Corolla stays listed when the list loads after', (
    tester,
  ) async {
    expect(CarCatalog.instance.isLoaded, isFalse);
    final gate = Completer<void>();
    await tester.pumpWidget(_card(corolla, loader: () => gate.future));
    await tester.pump();
    await tester.runAsync(() => CarCatalog.instance.load());
    gate.complete();
    await tester.pump();
    await tester.pump();

    expect(
      find.byKey(const ValueKey('request-car-make:0:Toyota')),
      findsOneWidget,
    );
    expect(
      find.byKey(const ValueKey('request-car-model:0:Toyota:Corolla')),
      findsOneWidget,
    );
    expect(find.byKey(const Key('request-car-make-text:0')), findsNothing);
    expect(find.byKey(const Key('request-car-model-text:0')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('with the list already in: listed stays listed, typed is Other', (
    tester,
  ) async {
    await tester.runAsync(() => CarCatalog.instance.load());
    await tester.pumpWidget(
      _card(const BasketCar(make: 'toyota', model: 'corolla', year: '2015')),
    );
    await tester.pump();
    expect(
      find.byKey(const ValueKey('request-car-model:0:Toyota:Corolla')),
      findsOneWidget,
      reason: 'case does not matter',
    );
    expect(find.byKey(const Key('request-car-make-text:0')), findsNothing);

    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(
      _card(const BasketCar(make: 'Lada', model: 'Niva', year: '1990')),
    );
    await tester.pump();
    expect(find.byKey(const Key('request-car-make-text:0')), findsOneWidget);
    expect(find.byKey(const Key('request-car-model-text:0')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
