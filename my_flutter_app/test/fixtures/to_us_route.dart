import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_route.dart';

/// The server's answer for Guinea -> USA (functions/to_us_route.js
/// `publicOption`), as the website's tests hold it.

Map<String, Object?> toUsRow({
  String id = 'biz-keetah',
  String name = 'Keetah Wayz',
  bool hidden = false,
  String city = 'New York',
  String state = 'NY',
  int phoneCents = 2500,
}) => {
  'direction': 'to_us',
  'businessId': id,
  'businessName': hidden ? '' : name,
  'companyHidden': hidden,
  'slug': hidden ? '' : 'keetah-wayz',
  'origin': {
    'id': 'guinea',
    'name': 'Guinea',
    'nameFr': 'Guinée',
    'city': 'Conakry',
  },
  'country': {'id': 'united-states', 'name': 'United States'},
  'dropoff': hidden
      ? {'id': '', 'label': '', 'address': '', 'phoneE164': '', 'hours': null}
      : {
          'id': 'conakry',
          'label': 'Kaloum office',
          'address': 'Rue KA-020, Kaloum',
          'phoneE164': '+224620000000',
          'hours': RequestWeekHours.standard().toMap(),
        },
  'arrival': {'city': city, 'state': state},
  'routes': {
    'sea': null,
    'air': {
      'items': [
        {
          'id': 'phone',
          'label': 'Phone',
          'categoryId': 'electronics',
          'priceCents': phoneCents,
        },
      ],
      'perLbCents': {'general': 900},
      'boxPricesCents': <String, Object?>{},
    },
  },
  'departures': {
    'air': {'dateKey': '', 'source': 'none'},
  },
  'rating': 4.8,
  'reviewCount': 12,
  'coversLoss': false,
  'timeZone': 'Africa/Conakry',
};

Map<String, Object?> toUsRaw([List<Map<String, Object?>>? rows]) => {
  'direction': 'to_us',
  'business': null,
  'origins': [
    {'id': 'guinea', 'name': 'Guinea', 'nameFr': 'Guinée', 'city': 'Conakry'},
  ],
  'options': rows ?? [toUsRow()],
};

ToUsAnswer toUsAnswer([List<Map<String, Object?>>? rows]) =>
    ToUsAnswer.fromResponse(toUsRaw(rows));
