import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/request_speech.dart';

/// Listen plays the owner's own recorded voice (owner 2026-12-23).
class _Player implements VoiceClipPlayer {
  final played = <String>[];
  @override
  Future<void> play(String assetPath) async => played.add(assetPath);
  @override
  Future<void> stop() async {}
}

class _Phone implements RequestSpeaker {
  final said = <String>[];
  @override
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  }) async {
    said.add('$languageTag:$text');
    onDone?.call();
  }

  @override
  Future<void> stop() async {}
}

const VoiceManifest _manifest = {
  'en': {
    'What are you sending?': 'en/01.mp3',
    'Tap a picture.': 'en/02.mp3',
    'Barrel.': 'en/04.mp3',
  },
  'fr': {'Qu’envoyez-vous ?': 'fr/01.mp3'},
};

void main() {
  test('sentences keep their marks, French spaced ones too', () {
    expect(speechSentences('What are you sending? Tap a picture. Barrel.'), [
      'What are you sending?',
      'Tap a picture.',
      'Barrel.',
    ]);
    expect(speechSentences('Qu’envoyez-vous ? Baril.'), [
      'Qu’envoyez-vous ?',
      'Baril.',
    ]);
  });

  test('recorded clips in order; a business item name is skipped', () {
    final text = speechText([
      'What are you sending?',
      'Tap a picture.',
      'Barrel',
      'Mattress king',
    ]);
    expect(recordedClipsFor(text, 'en-US', _manifest), [
      'en/01.mp3',
      'en/02.mp3',
      'en/04.mp3',
    ]);
    expect(recordedClipsFor('Qu’envoyez-vous ?', 'fr-FR', _manifest), [
      'fr/01.mp3',
    ]);
  });

  test('no recording for the question: the phone voice reads it all', () {
    expect(recordedClipsFor('Where is it? Barrel.', 'en-US', _manifest), null);
    expect(recordedClipsFor('What are you sending?', 'en-US', const {}), null);
  });

  test('speaker plays the clips, else falls back; onDone always runs', () async {
    final player = _Player();
    final phone = _Phone();
    final speaker = RecordedVoiceSpeaker(
      fallback: phone,
      player: player,
      manifest: () async => _manifest,
    );
    var done = 0;
    await speaker.speak(
      'What are you sending? Barrel.',
      languageTag: 'en-US',
      onDone: () => done++,
    );
    expect(player.played, ['en/01.mp3', 'en/04.mp3']);
    expect(phone.said, isEmpty);
    expect(done, 1);

    await speaker.speak(
      'Where is it?',
      languageTag: 'en-US',
      onDone: () => done++,
    );
    expect(phone.said, ['en-US:Where is it?']);
    expect(done, 2);
  });

  test('stop ends a reading at once and calls onDone once', () async {
    final gate = Completer<void>();
    final player = _SlowPlayer(gate);
    final speaker = RecordedVoiceSpeaker(
      fallback: _Phone(),
      player: player,
      manifest: () async => _manifest,
    );
    var done = 0;
    unawaited(
      speaker.speak(
        'What are you sending? Barrel.',
        languageTag: 'en-US',
        onDone: () => done++,
      ),
    );
    await Future<void>.delayed(Duration.zero);
    await speaker.stop();
    gate.complete();
    await Future<void>.delayed(Duration.zero);
    expect(done, 1);
    expect(player.played, ['en/01.mp3']);
  });
}

class _SlowPlayer implements VoiceClipPlayer {
  _SlowPlayer(this.gate);
  final Completer<void> gate;
  final played = <String>[];
  @override
  Future<void> play(String assetPath) {
    played.add(assetPath);
    return gate.future;
  }

  @override
  Future<void> stop() async {}
}
