// "Didn't send" (docs/UNSENT_REQUESTS.md §3): when a form's answers are
// saved, and what goes with them. testWidgets gives the fake clock.
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/request_draft_saver.dart';

void main() {
  late List<Map<String, Object?>> sent;
  var ids = 0;

  RequestDraftSaver saver({Future<void> Function()? fail}) {
    sent = [];
    ids = 0;
    return RequestDraftSaver(
      form: requestDraftFormToUs,
      send: (p) async {
        sent.add(p);
        if (fail != null) await fail();
      },
      appVersion: () async => '1.0.53+91',
      platform: 'android',
      newId: () => 'draft_${++ids}_abcdefghijklmnop',
    );
  }

  Map<String, Object?> fieldsOf(int i) =>
      sent[i]['fields']! as Map<String, Object?>;

  void type(
    RequestDraftSaver s,
    Map<String, String> fields, {
    String step = 'guinea',
  }) => s.update(step: step, fields: fields, lang: 'fr');

  testWidgets('saves 4 s after the last keystroke, once', (t) async {
    final s = saver();
    type(s, {});
    type(s, {'senderName': 'M'});
    await t.pump(const Duration(seconds: 3));
    type(s, {'senderName': 'Mamadou'});
    await t.pump(const Duration(seconds: 3));
    expect(sent, isEmpty);
    await t.pump(const Duration(seconds: 1));
    expect(sent.single, {
      'draftId': 'draft_1_abcdefghijklmnop',
      'form': 'to_us',
      'source': 'app',
      'platform': 'android',
      'appVersion': '1.0.53+91',
      'lang': 'fr',
      'step': 'guinea',
      'fields': {'senderName': 'Mamadou'},
      'errors': <Object?>[],
    });
    await t.pump(const Duration(seconds: 10));
    expect(sent, hasLength(1));
    s.dispose();
  });

  testWidgets('nothing before something is typed or a step passed', (t) async {
    final s = saver();
    type(s, {'toCountry': 'guinea'}, step: 'where');
    // A tap on the first step is not typing; the app's own prefill neither.
    type(s, {'toCountry': 'guinea', 'shipMode': 'sea'}, step: 'where');
    s.absorb();
    type(s, {'toCountry': 'guinea', 'senderName': 'Awa'}, step: 'where');
    s.background();
    s.refused(const ['mode_required']);
    await t.pump(const Duration(seconds: 10));
    expect(sent, isEmpty);
    s.dispose();
    await t.pump();
    expect(sent, isEmpty);
  });

  testWidgets('a step change saves at once, forward and back; a cleared box '
      'is sent empty', (t) async {
    final s = saver();
    type(s, {}, step: 'who');
    type(s, {'startedBy': 'sender'});
    await t.pump();
    expect(sent.single['step'], 'guinea');
    type(s, {'startedBy': 'sender', 'senderName': 'A'});
    type(s, {'startedBy': 'sender', 'senderName': 'A'}, step: 'who');
    await t.pump();
    expect(sent.last['step'], 'who');
    type(s, {'startedBy': 'sender'}, step: 'guinea');
    await t.pump();
    expect(fieldsOf(2), {'startedBy': 'sender', 'senderName': ''});
    s.dispose();
  });

  testWidgets('a refusal saves its codes, each only once', (t) async {
    final s = saver();
    type(s, {}, step: 'who');
    type(s, {});
    s.refused(const ['sender_name_required', 'sender_phone_invalid']);
    await t.pump();
    expect(sent.last['errors'], [
      {
        'step': 'guinea',
        'codes': ['sender_name_required', 'sender_phone_invalid'],
      },
    ]);
    type(s, {}, step: 'usa');
    await t.pump();
    expect(sent.last['errors'], isEmpty);
    s.dispose();
  });

  testWidgets('leaving the app or the form saves what changed', (t) async {
    final s = saver();
    type(s, {});
    type(s, {'senderName': 'Ma'});
    s.background();
    await t.pump();
    expect(sent, hasLength(1));
    s.background();
    await t.pump();
    expect(sent, hasLength(1));
    type(s, {'senderName': 'Mam'});
    s.dispose();
    await t.pump();
    expect(fieldsOf(1), {'senderName': 'Mam'});
  });

  testWidgets('after a send: a new id and nothing more', (t) async {
    final s = saver();
    type(s, {});
    type(s, {'senderName': 'Ma'});
    s.sent();
    expect(s.draftId, 'draft_2_abcdefghijklmnop');
    type(s, {'senderName': 'Ma'});
    s.dispose();
    await t.pump(const Duration(seconds: 10));
    expect(sent, isEmpty);
  });

  testWidgets('a failed save is silent; long values are cut', (t) async {
    final s = saver(fail: () async => throw StateError('offline'));
    type(s, {});
    type(s, {'note': 'x' * 900});
    await t.pump(const Duration(seconds: 4));
    expect((fieldsOf(0)['note']! as String).length, 500);
    expect(t.takeException(), isNull);
    s.dispose();
  });

  test('a phone is kept as composed and as typed', () {
    expect(
      requestDraftPhoneFields('sender', '+224620000000', (
        raw: '620 00 00 00',
        iso: 'GN',
      )),
      {
        'senderPhone': '+224620000000',
        'senderPhoneRaw': '620 00 00 00',
        'senderCountry': 'GN',
      },
    );
    // Filled in by the app: read from the number.
    expect(requestDraftPhoneFields('receiver', '+224621234567', null), {
      'receiverPhone': '+224621234567',
      'receiverPhoneRaw': '621234567',
      'receiverCountry': 'GN',
    });
    expect(requestDraftPhoneFields('sender', '', null), isEmpty);
  });
}
