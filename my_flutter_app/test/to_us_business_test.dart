import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/business_price_list.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_business.dart';

/// Mirrors the console half of admin_web/src/lib/to-us-route.test.ts.
const _stored = <String, dynamic>{
  'direction': 'to_us',
  'originCountryId': 'guinea',
  'originCountryName': 'Guinea',
  'startedBy': 'receiver',
  'payer': 'sender',
  'sender': {'name': 'Mamadou', 'phoneE164': '+224620000000'},
  'receiver': {
    'name': 'Awa',
    'address': {
      'street': '12 Main St',
      'apartment': 'Apt 4B',
      'city': 'Phoenix',
      'state': 'az',
      'zip': '85001',
    },
  },
  'toUs': {
    'arrival': {'city': 'New York', 'state': 'NY'},
    'dropoff': {
      'label': 'Kaloum office',
      'address': 'Rue KA-020',
      'phoneE164': '+224620000000',
    },
    'receiverOutsideArrivalState': true,
    'handover': {'mode': 'mail', 'mailCents': 2500, 'byName': 'Staff'},
    'handoverWish': 'mail',
    'dropoffMessage': {'status': 'switched_off'},
  },
};

void main() {
  group('a stored request', () {
    test('staff read a to_us request, and nothing from any other', () {
      final view = PackageRequest.fromMap('r1', _stored).toUsBiz!;
      expect(view.originId, 'guinea');
      expect(view.receiverStarted, isTrue);
      expect(view.receiverPays, isFalse);
      expect(view.receiverPlace, 'Phoenix, AZ');
      expect(view.receiverAddress, '12 Main St, Apt 4B, Phoenix, AZ 85001');
      expect(view.livesFar, isTrue);
      expect(view.wish, 'mail');
      expect(view.arrivalCity, 'New York');
      expect(view.handover.mode, toUsBizMail);
      expect(view.handover.mailCents, 2500);
      expect(view.mustTellSender, isTrue);
      expect(
        PackageRequest.fromMap('r2', const {'status': 'new'}).toUsBiz,
        isNull,
      );
    });

    test('a half-written request reads as undecided, never a crash', () {
      final view = ToUsBizRequest.from(const {
        'direction': 'to_us',
        'toUs': 'broken',
        'receiver': null,
      })!;
      expect(view.handover.mode, toUsBizUndecided);
      expect(view.handover.mailCents, isNull);
      expect(view.receiverPlace, '');
      expect(view.receiverAddress, '');
      expect(view.wish, '');
      expect(view.mustTellSender, isFalse);
    });

    test('the sender is told only while Laawol sends nothing', () {
      ToUsBizRequest view(String status) => ToUsBizRequest.from({
        ..._stored,
        'toUs': {
          ..._stored['toUs'] as Map,
          'dropoffMessage': {'status': status},
        },
      })!;
      expect(view('switched_off').mustTellSender, isTrue);
      for (final s in ['not_needed', 'queued', 'no_phone', 'closed', '']) {
        expect(view(s).mustTellSender, isFalse, reason: s);
      }
    });

    test('the share text says the place once, in both languages', () {
      expect(
        toUsBizShareText(
          office: 'Kaloum office',
          address: 'Rue KA-020, Kaloum, Conakry',
          code: 'R-K7M4P',
          french: false,
        ),
        'Bring the package to Kaloum office, Rue KA-020, Kaloum, Conakry. '
        'Request R-K7M4P.\n'
        'Apportez le colis à Kaloum office, Rue KA-020, Kaloum, Conakry. '
        'Demande R-K7M4P.',
      );
      expect(
        toUsBizShareText(
          office: 'Kaloum',
          address: 'Kaloum',
          code: '',
          french: true,
        ),
        'Apportez le colis à Kaloum.\nBring the package to Kaloum.',
      );
    });

    test('the WhatsApp link goes to the number, or lets WhatsApp ask', () {
      expect(
        '${toUsBizWhatsAppLink('+224 620 00 00 00', 'Hi & bye')}',
        'https://wa.me/224620000000?text=Hi%20%26%20bye',
      );
      expect('${toUsBizWhatsAppLink('', 'Hi')}', 'https://wa.me/?text=Hi');
    });
  });

  group('the hand-over', () {
    Map<String, Object?>? payload(String mode, String price) =>
        toUsBizHandoverPayload(
          businessId: 'b',
          requestId: 'r',
          draft: ToUsBizHandoverDraft(mode: mode, mailPrice: price),
        ).payload;
    String error(String mode, String price) => toUsBizHandoverPayload(
      businessId: 'b',
      requestId: 'r',
      draft: ToUsBizHandoverDraft(mode: mode, mailPrice: price),
    ).error;

    test('pick up or mail it on; the price is optional and in cents', () {
      final base = {
        'action': 'to_us_handover',
        'businessId': 'b',
        'requestId': 'r',
      };
      expect(payload('pickup', '12'), {...base, 'mode': 'pickup'});
      expect(payload('mail', ''), {...base, 'mode': 'mail'});
      expect(payload('mail', '25')!['mailCents'], 2500);
      expect(payload('mail', '25,50')!['mailCents'], 2550);
      expect(payload('mail', '10000')!['mailCents'], 1000000);
      expect(error('mail', 'abc'), 'mail_price_invalid');
      expect(error('mail', '20000'), 'mail_price_invalid');
      expect(error('mail', '-5'), 'mail_price_invalid');
      expect(error('undecided', ''), 'handover_invalid');
    });

    test('starts from the wish while undecided, else from what was saved', () {
      const undecided = ToUsBizHandover();
      const pickup = ToUsBizHandover(mode: toUsBizPickup);
      const mail = ToUsBizHandover(mode: toUsBizMail, mailCents: 2550);
      final wished = ToUsBizHandoverDraft.of(undecided, wish: 'mail');
      expect(wished.mode, toUsBizMail);
      expect(wished.differsFrom(undecided), isTrue, reason: 'Save shows');
      expect(ToUsBizHandoverDraft.of(pickup, wish: 'mail').mode, toUsBizPickup);
      expect(ToUsBizHandoverDraft.of(undecided).mode, toUsBizUndecided);
      final saved = ToUsBizHandoverDraft.of(mail);
      expect(saved.mailPrice, '25.50');
      expect(saved.differsFrom(mail), isFalse);
      expect(
        const ToUsBizHandoverDraft(
          mode: toUsBizMail,
          mailPrice: '30',
        ).differsFrom(mail),
        isTrue,
      );
    });
  });

  group('the route settings', () {
    const full = ToUsBizRouteDraft(
      on: true,
      label: ' Kaloum ',
      address: 'Rue',
      phone: '+224 620 00 00 00',
      arrivalCity: 'New York',
      arrivalState: 'NY',
    );

    test('read the stored route; none reads as off', () {
      final route = ToUsBizRoute.fromRoutes({
        'guinea': {
          'on': true,
          'dropoff': {
            'label': 'Kaloum',
            'address': 'Rue',
            'phoneE164': '+224620000000',
            'hours': {
              'mon': {'open': true, 'from': '09:00', 'to': '17:00'},
            },
          },
          'arrival': {'city': 'New York', 'state': 'ny'},
          'weightUnit': 'kg',
          'air': {
            'items': [],
            'perLbCents': {'general': 900},
            'unit': 'kg',
          },
          'updatedByLaawol': true,
        },
      });
      expect(route.draft.on, isTrue);
      expect(route.draft.arrivalState, 'NY');
      expect(route.draft.unit, 'kg');
      expect(route.draft.hours.day('mon').to, '17:00');
      expect(route.draft.air.rates['general'], '9');
      expect(route.hasPrices, isTrue);
      expect(route.updatedByLaawol, isTrue);
      expect(route.wasSetUp, isTrue);

      final none = ToUsBizRoute.fromRoutes(null);
      expect(none.draft.on, isFalse);
      expect(none.wasSetUp, isFalse);
      expect(none.hasPrices, isFalse);
      expect(none.draft.hours.anyOpen, isFalse);
      expect(none.draft.hours.day('mon').from, '09:00');
    });

    test('say what is missing before it can be on', () {
      const off = ToUsBizRouteDraft();
      expect(toUsBizRouteProblems(off), isEmpty);
      expect(toUsBizRouteProblems(off.copyWith(on: true)), [
        'dropoff_address_required',
        'arrival_city_required',
        'arrival_state_invalid',
      ]);
      expect(toUsBizRouteProblems(off.copyWith(phone: '123')), [
        'dropoff_phone_invalid',
      ]);
      expect(
        toUsBizRouteProblems(full),
        isEmpty,
        reason: 'no price list is fine: the business prices each request',
      );
      expect(
        toUsBizRouteProblems(
          full.copyWith(air: const PriceRouteDraft(rates: {'general': 'x'})),
        ),
        ['per_lb_invalid'],
      );
      expect(
        toUsBizRouteProblems(
          full.copyWith(
            hours: toUsBizClosedWeek().withDay(
              'mon',
              const RequestDayHours(open: true, from: '18:00', to: '09:00'),
            ),
          ),
        ),
        ['hours_invalid'],
      );
    });

    test('the payload: trimmed, no hours when all closed, prices optional', () {
      expect(toUsBizRoutePayload('b', full), {
        'action': 'to_us_route',
        'businessId': 'b',
        'originCountryId': 'guinea',
        'on': true,
        'dropoff': {
          'label': 'Kaloum',
          'address': 'Rue',
          'phoneE164': '+224620000000',
        },
        'arrival': {'city': 'New York', 'state': 'NY'},
        'weightUnit': 'lb',
        'air': {'items': <Object?>[], 'perLbCents': <String, Object?>{}},
      });
      final priced = toUsBizRoutePayload(
        'b',
        full.copyWith(air: const PriceRouteDraft(rates: {'general': '9'})),
      );
      expect((priced['air'] as Map)['perLbCents'], {'general': 900});
      expect((priced['air'] as Map).containsKey('boxPricesCents'), isFalse);
    });

    test('changed only when something typed differs', () {
      expect(toUsBizRouteChanged(full, full.copyWith()), isFalse);
      expect(toUsBizRouteChanged(full, full.copyWith(on: false)), isTrue);
      expect(
        toUsBizRouteChanged(full, full.copyWith(phone: '+224620000000')),
        isFalse,
      );
    });
  });
}
