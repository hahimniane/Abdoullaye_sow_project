// The phones to pick from (docs/PACKAGE_INSIDE.md, "Which phone").
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/phone_catalog.dart';

List<String> _models(PhoneBrand b) => [for (final g in b.groups) ...g.models];

/// The Dart list written the way the website's reads once its spaces and line
/// breaks are gone.
String _asWebsite() => [
  for (final b in phoneBrands)
    [
      b.id,
      b.name,
      b.prefix,
      for (final g in b.groups) ...[g.name, ...g.models],
    ].join('|'),
].join('\n');

void main() {
  test('every phone reads back to itself, fits, and is there once', () {
    final seen = <String>{};
    for (final b in phoneBrands) {
      expect(readPhone(b.name), (brand: b.id, model: '', typed: false));
      for (final m in _models(b)) {
        final words = phoneWords(b, m);
        expect(words.length, lessThanOrEqualTo(insideMaxModel), reason: words);
        expect(seen.add(phoneKey(words)), isTrue, reason: 'twice: $words');
        expect(readPhone(words), (
          brand: b.id,
          model: m,
          typed: false,
        ), reason: words);
      }
    }
  });

  test('the list has the size it was written with', () {
    expect(phoneBrands, hasLength(12));
    expect(phoneBrands.fold<int>(0, (n, b) => n + _models(b).length), 351);
  });

  test('typed words find their phone, others stay as typed', () {
    expect(readPhone('iphone 13'), (
      brand: 'apple',
      model: 'iPhone 13',
      typed: false,
    ));
    expect(readPhone('Galaxy S24 Ultra'), (
      brand: 'samsung',
      model: 'Galaxy S24 Ultra',
      typed: false,
    ));
    expect(readPhone('samsung s24'), (
      brand: 'samsung',
      model: '',
      typed: true,
    ));
    expect(readPhone('aifone'), (
      brand: otherPhoneBrand,
      model: '',
      typed: true,
    ));
    expect(readPhone('  '), (brand: '', model: '', typed: false));
  });

  test('the same brands, groups, models and order as the website', () {
    final file = File('../admin_web/src/lib/phone-catalog.ts');
    if (!file.existsSync()) return;
    final source = file.readAsStringSync();
    final start = source.indexOf('PHONE_BRANDS');
    final list = source.substring(start, source.indexOf('\n];', start));
    final website = [
      for (final b in list.split(RegExp(r'\bid:')).skip(1))
        [for (final m in RegExp(r'"([^"]*)"').allMatches(b)) m[1]!].join('|'),
    ].join('\n');
    expect(_asWebsite(), website);
  });
}
