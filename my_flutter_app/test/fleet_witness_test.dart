import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/fleet.dart';
import 'package:my_flutter_app/widgets/fleet_widgets.dart';

/// A driver's witness (docs/FLEET.md section 19): the app's rule against the
/// shared cases the server and the website also run.
typedef J = Map<String, dynamic>;

final J fixture =
    jsonDecode(
          File(
            'functions/test/fixtures/fleet-witness-cases.json',
          ).readAsStringSync(),
        )
        as J;

void main() {
  test('offers the server\'s pick lists', () {
    expect(fleetWitnessRelations, fixture['relations']);
    expect(fleetWitnessIdTypes, fixture['idTypes']);
  });

  for (final c in fixture['cases'] as List) {
    final cs = c as J;
    test(cs['name'] as String, () {
      final ctx = cs['ctx'] as J;
      final decision = fleetWitnessDecision(
        cs['raw'],
        sent: cs.containsKey('raw'),
        adding: ctx['adding'] as bool,
        driverPhone: ctx['driverPhone'] as String,
        hasWitness: ctx['hasWitness'] as bool,
      );
      expect(decision.toJson(), cs['expect']);
    });
  }

  test('a saved witness reads back the same', () {
    final saved = (fixture['cases'] as List)
        .map((c) => (c as J)['expect'] as J)
        .firstWhere((e) => e['action'] == 'save')['witness'];
    expect(FleetWitness.fromRaw(saved).toMap(), saved);
    final driver = FleetDriver.fromMap('d1', {'name': 'A', 'witness': saved});
    expect(driver.hasWitness, isTrue);
    expect(driver.witness.addressLine, contains('Bronx'));
    expect(FleetDriver.fromMap('d2', const {'name': 'B'}).hasWitness, isFalse);
  });

  test('the save request carries the witness only when one is passed', () {
    final without = FleetRequests.driverSave('b1', name: 'A');
    expect(((without['driver']) as Map).containsKey('witness'), isFalse);
    final withOne = FleetRequests.driverSave(
      'b1',
      name: 'A',
      witness: const FleetWitness(name: 'W').toMap(),
    );
    expect(((withOne['driver']) as Map)['witness'], isA<Map>());
  });

  test('every word of the witness reads in English and in French', () {
    final en = lookupAppLocalizations(const Locale('en'));
    final fr = lookupAppLocalizations(const Locale('fr'));
    for (final r in fleetWitnessRelations) {
      expect(fleetWitnessRelationText(en, r), isNotEmpty, reason: r);
      expect(fleetWitnessRelationText(fr, r), isNotEmpty, reason: r);
    }
    for (final k in fleetWitnessIdTypes) {
      expect(fleetWitnessIdTypeText(en, k), isNotEmpty, reason: k);
      expect(fleetWitnessIdTypeText(fr, k), isNotEmpty, reason: k);
      expect(
        fleetWitnessIdTypeText(fr, k),
        isNot(fleetWitnessIdTypeText(en, k)),
        reason: k,
      );
    }
    // Each missing part has its own sentence, different in the two languages.
    final sentences = <String>{};
    for (final part in [
      'name',
      'phone',
      'relation',
      'address',
      'idType',
      'idNumber',
    ]) {
      final d = FleetWitnessDecision.required([part]);
      final e = fleetWitnessRefusalText(en, d);
      expect(fleetWitnessRefusalText(fr, d), isNot(e), reason: part);
      sentences.add(e);
    }
    expect(sentences, hasLength(6));
    const same = FleetWitnessDecision.same();
    expect(
      fleetWitnessRefusalText(en, same),
      "The witness cannot be the driver. Enter another person's phone number.",
    );
    expect(
      fleetWitnessRefusalText(fr, same),
      'Le témoin ne peut pas être le chauffeur. Saisissez le numéro d’une autre personne.',
    );
    for (final reason in ['fleet_witness_required', 'fleet_witness_same']) {
      expect(fleetRefusalReasons, contains(reason));
      final f = FleetFailure(code: 'invalid-argument', reason: reason);
      expect(fleetRefusalText(en, f), isNot(en.fltErrUnknown));
      expect(fleetRefusalText(fr, f), isNot(fleetRefusalText(en, f)));
    }
  });
}
