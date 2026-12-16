import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/country_catalog.dart';
import 'package:my_flutter_app/data/country_names_fr.dart';

void main() {
  test('the French table has exactly the catalog codes', () {
    final codes = {for (final c in CountryCatalog.all) c.displayCode};
    expect(countryNamesFr.keys.toSet().difference(codes), isEmpty);
    expect(codes.difference(countryNamesFr.keys.toSet()), isEmpty);
    expect(countryNamesFr.values.every((n) => n.trim().isNotEmpty), isTrue);
  });

  test('French shows French names, English and unknown codes fall back', () {
    const fr = Locale('fr');
    const en = Locale('en');
    expect(localizedCountryName('GN', 'Guinea', fr), 'Guinée');
    expect(localizedCountryName('ci', 'Ivory Coast', fr), 'Côte d’Ivoire');
    expect(localizedCountryName('US', 'United States', fr), 'États-Unis');
    expect(localizedCountryName('GN', 'Guinea', en), 'Guinea');
    expect(localizedCountryName('ZZ', 'Nowhere', fr), 'Nowhere');
    expect(localizedCountryName(null, 'Nowhere', fr), 'Nowhere');
    expect(localizedCountryNameById('guinea', 'Guinea', fr), 'Guinée');
    expect(localizedCountryNameById('', 'Guinea', fr), 'Guinée');
    expect(localizedCountryNameById('', 'Atlantis', fr), 'Atlantis');
  });

  test('search ignores accents and case', () {
    expect(foldForSearch('Côte d’Ivoire'), contains("cote d'ivoire"));
    expect(foldForSearch('États-Unis'), startsWith('etats'));
  });
}
