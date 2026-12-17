import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations_en.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/models/guest_tracking_result.dart';
import 'package:my_flutter_app/services/phone_accounts.dart';
import 'package:my_flutter_app/widgets/guest_tracking_lookup.dart';
import 'package:my_flutter_app/widgets/my_shipment_card.dart';

/// Owner 2026-12-17: the website tracking page reads "Waiting for a
/// container / In the container / At sea / Ready for pickup", and flight
/// words for a package sent by air; the app still said "Booked" and "In
/// transit". The app now uses the same words, in English and in French.
void main() {
  final en = AppLocalizationsEn();
  final fr = AppLocalizationsFr();
  const container = GuestTrackingServiceType.container;

  test('a package by sea reads the website tracking page words', () {
    expect(
      guestTrackingStageLabel(en, container, GuestTrackingStage.booked),
      'In the container',
    );
    expect(
      guestTrackingStageLabel(en, container, GuestTrackingStage.inTransit),
      'At sea',
    );
    expect(
      guestTrackingStageLabel(en, container, GuestTrackingStage.arrived),
      'Ready for pickup',
    );
    expect(
      guestTrackingStageLabel(en, container, GuestTrackingStage.delivered),
      'Delivered',
    );
    expect(
      guestTrackingStageLabel(fr, container, GuestTrackingStage.booked),
      'Dans le conteneur',
    );
    expect(
      guestTrackingStageLabel(fr, container, GuestTrackingStage.inTransit),
      'En mer',
    );
    // The same words as the website, so the two never drift apart.
    final web = File(
      '../admin_web/src/lib/guest-tracking.ts',
    ).readAsStringSync();
    expect(web, contains('label: "In the container"'));
    expect(web, contains('label: "At sea"'));
    expect(web, contains('label: "Booked on a flight"'));
    expect(web, contains('label: "In the air"'));
    final french = File(
      '../admin_web/src/lib/french-dom.ts',
    ).readAsStringSync();
    expect(french, contains('"In the container": "Dans le conteneur"'));
    expect(french, contains('"At sea": "En mer"'));
    expect(french, contains('"In the air": "En vol"'));
  });

  test('a package that flies never reads container or sea', () {
    for (final l10n in [en, fr]) {
      for (final stage in [
        GuestTrackingStage.waitingContainer,
        GuestTrackingStage.booked,
        GuestTrackingStage.inTransit,
        GuestTrackingStage.arrived,
        GuestTrackingStage.delivered,
      ]) {
        final text = guestTrackingStageLabel(l10n, container, stage, air: true);
        expect(
          text,
          isNot(
            matches(
              RegExp(
                r'container|conteneur|sea\b|\bmer\b|transit',
                caseSensitive: false,
              ),
            ),
          ),
          reason: '$stage reads "$text"',
        );
      }
      expect(
        guestTrackingServiceLabel(l10n, container, air: true),
        isNot(matches(RegExp('contain|conteneur', caseSensitive: false))),
      );
    }
    expect(
      guestTrackingStageLabel(
        en,
        container,
        GuestTrackingStage.waitingContainer,
        air: true,
      ),
      'Received, waiting for a flight',
    );
    expect(
      guestTrackingStageLabel(
        en,
        container,
        GuestTrackingStage.booked,
        air: true,
      ),
      'Booked on a flight',
    );
    expect(
      guestTrackingStageLabel(
        en,
        container,
        GuestTrackingStage.inTransit,
        air: true,
      ),
      'In the air',
    );
    expect(guestTrackingServiceLabel(en, container, air: true), 'Air shipment');
    expect(
      guestTrackingServiceLabel(fr, container, air: true),
      'Envoi par avion',
    );
    expect(guestTrackingServiceLabel(en, container), 'Container shipment');
  });

  test('other services keep their own words, air or not', () {
    const barrel = GuestTrackingServiceType.barrel;
    expect(
      guestTrackingStageLabel(en, barrel, GuestTrackingStage.booked),
      'Booked',
    );
    expect(
      guestTrackingStageLabel(
        en,
        barrel,
        GuestTrackingStage.inTransit,
        air: true,
      ),
      'In transit',
    );
    expect(guestTrackingServiceLabel(en, barrel, air: true), 'Barrel shipping');
  });

  test('the tracking answer carries the air mode for packages only', () {
    GuestTrackingRecord record(Map<String, dynamic> more) =>
        GuestTrackingRecord.fromMap({
          'trackingCode': 'CL-K7M4P2',
          'service': 'container',
          'stage': 'waiting_container',
          'updatedAtMs': 1,
          ...more,
        });
    expect(record({'mode': 'air'}).air, isTrue);
    // An older server names the mode only on a flight that has left.
    expect(
      record({
        'stage': 'in_transit',
        'shipping': {'mode': 'air'},
      }).air,
      isTrue,
    );
    expect(record({}).air, isFalse);
    expect(record({'mode': 'boat'}).air, isFalse);
    expect(
      record({'service': 'barrel', 'stage': 'booked', 'mode': 'air'}).air,
      isFalse,
    );
  });

  test('My activity rows use the same words', () {
    final sea = MyShipmentItem.fromCallable({
      'key': 'containerLines/a1',
      'service': 'container',
      'stage': 'in_transit',
      'trackingCode': 'CL-K7M4P2',
    })!;
    expect(sea.air, isFalse);
    expect(myShipmentStageText(en, sea), 'At sea');
    expect(myShipmentStageText(fr, sea), 'En mer');
    final flying = MyShipmentItem.fromCallable({
      'key': 'containerLines/a2',
      'service': 'container',
      'stage': 'in_transit',
      'trackingCode': 'CL-K7M4P3',
      'mode': 'air',
    })!;
    expect(flying.air, isTrue);
    expect(flying.copyWithReviewed().air, isTrue);
    expect(myShipmentStageText(en, flying), 'In the air');
    expect(myShipmentServiceText(en, flying), 'Air shipment');
  });
}
