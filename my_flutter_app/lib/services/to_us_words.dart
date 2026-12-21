import 'dart:ui' show Locale;

import '../l10n/app_localizations.dart';
import 'to_us_route.dart';

/// Guinea -> USA by air: the sentences built from data, shared by the form,
/// the "Request sent" page and the request's page. Both languages, from the
/// app's strings (`toUsForm*`).

String _lang(AppLocalizations l10n) =>
    l10n.localeName.startsWith('fr') ? 'fr' : 'en';

/// A start country as the customer reads it.
String toUsOriginName(AppLocalizations l10n, ToUsOrigin? origin) =>
    origin?.nameIn(_lang(l10n)) ?? '';

/// A row of "What's inside?".
String toUsContentName(AppLocalizations l10n, String id) => switch (id) {
  'box' => l10n.toUsFormBox,
  'bag' => l10n.toUsFormBag,
  'clothes' => l10n.insClothes,
  'food' => l10n.toUsFormFood,
  'documents' => l10n.toUsFormDocuments,
  'phone' => l10n.insPhone,
  'laptop' => l10n.insLaptop,
  'tablet' => l10n.insTablet,
  'electronics' => l10n.insElectronics,
  _ => l10n.insOther,
};

ToUsContentWords toUsContentWords(AppLocalizations l10n) => (
  label: (id) => toUsContentName(l10n, id),
  condition: (c) => c == 'new' ? l10n.insStateNew : l10n.insStateUsed,
  about: l10n.toUsFormAboutKgSmall,
  unknownWeight: l10n.toUsFormWeightUnknown,
  lang: _lang(l10n),
);

/// "About 23 kg", "Weight not known", or '' (electronics alone).
String toUsWeightLine(AppLocalizations l10n, ToUsContents contents) {
  if (contents.saysWeightUnknown) return l10n.toUsFormWeightUnknown;
  final kg = contents.weightText(_lang(l10n));
  return kg.isEmpty ? '' : l10n.toUsFormAboutKg(kg);
}

/// The company's name, or "A company" while a guest may not know it yet.
String toUsCompany(AppLocalizations l10n, ToUsOption option) =>
    option.companyHidden ? l10n.toUsFormACompany : option.businessName;

/// "Guinea → USA".
String toUsRouteText(AppLocalizations l10n, String originName) =>
    l10n.toUsFormRoute(originName.isEmpty ? '?' : originName);

/// The two answers far from the arrival city, said to whoever fills the
/// form ([reader]: the side they are on).
({String title, String line}) toUsWishCard(
  AppLocalizations l10n,
  String wish,
  String city,
  String reader,
) {
  final me = reader != toUsSender;
  return wish == toUsPickup
      ? (
          title: me
              ? l10n.toUsFormWishPickupMe(city)
              : l10n.toUsFormWishPickupThem(city),
          line: l10n.toUsFormWishPickupLine,
        )
      : (
          title: me ? l10n.toUsFormWishMailMe : l10n.toUsFormWishMailThem,
          line: me ? l10n.toUsFormWishMailPayMe : l10n.toUsFormWishMailPayThem,
        );
}

/// The receiver's wish in one line on the last look, or ''.
String toUsWishLine(
  AppLocalizations l10n,
  String wish, {
  required String arrivalCity,
  required String receiverPlace,
}) => switch (wish) {
  toUsPickup => l10n.toUsFormWishPickup(arrivalCity),
  toUsMail => l10n.toUsFormWishMail(receiverPlace),
  _ => '',
};

/// The words the share button puts in the person's own WhatsApp: both
/// languages, the reader's first (the person in Guinea may read either).
String toUsShareText(
  AppLocalizations l10n, {
  required String office,
  required String address,
  required String city,
  required String code,
}) {
  final place = toUsFullOfficeText(office, address, city);
  String one(AppLocalizations l) => code.isEmpty
      ? l.toUsFormShareText(place)
      : l.toUsFormShareTextCode(place, code);
  final french = _lang(l10n) == 'fr';
  final other = lookupAppLocalizations(Locale(french ? 'en' : 'fr'));
  return '${one(l10n)}\n${one(other)}';
}

/// One mark of the line on the request's page: its words and, for a package
/// that is mailed on, where to.
({String label, String sub}) toUsMarkText(
  AppLocalizations l10n,
  ToUsMark mark,
  ToUsView view,
) {
  final city = view.arrival.city.isEmpty ? 'New York' : view.arrival.city;
  return switch (mark) {
    ToUsMark.sent => (label: l10n.prqSentTitle, sub: ''),
    ToUsMark.office => (
      label: l10n.toUsFormMarkOffice(
        view.originCity.isEmpty ? 'Conakry' : view.originCity,
      ),
      sub: '',
    ),
    ToUsMark.plane => (label: l10n.toUsFormMarkPlane, sub: ''),
    ToUsMark.arrived => (label: l10n.toUsFormMarkArrived(city), sub: ''),
    ToUsMark.end when view.mailed => (
      label: view.startedBy == toUsReceiver
          ? l10n.toUsFormMarkMailedYou
          : l10n.toUsFormMarkMailedThem,
      sub: toUsPlaceText(view.receiverCity, view.receiverState),
    ),
    ToUsMark.end => (label: l10n.toUsFormMarkPickedUp(city), sub: ''),
  };
}
