/// "Listen" on the Send-a-package question screens
/// (docs/designs/send-one-question/BUILD.md point 5): the phone reads the
/// screen's question and its choices aloud, in the app's language. Most
/// customers do not read well; this is the same question, heard.
///
/// The screens talk to [RequestSpeaker], never to the plugin, so a widget
/// test hands in a fake and no platform channel is touched.
library;

import 'dart:async';

import 'dart:convert';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_tts/flutter_tts.dart';

/// The voice the phone speaks [languageCode] in: `en-US`, or `fr-FR` for
/// French.
String speechLanguageTag(String languageCode) =>
    languageCode == 'fr' ? 'fr-FR' : 'en-US';

/// The words a question screen reads aloud: the question, its one line and
/// each choice, as sentences. Empty parts are left out; a part that already
/// ends a sentence keeps its own mark.
String speechText(Iterable<String> parts) {
  final out = <String>[];
  for (final raw in parts) {
    final part = raw.trim();
    if (part.isEmpty) continue;
    final ends = RegExp(r'[.?!:]$').hasMatch(part);
    out.add(ends ? part : '$part.');
  }
  return out.join(' ');
}

/// Reads text aloud. One at a time: a new [speak] ends the one before.
abstract class RequestSpeaker {
  /// Starts reading [text] in [languageTag] (`en-US`, `fr-FR`). [onDone]
  /// runs once when it ends by itself, is stopped, or fails.
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  });

  Future<void> stop();

  /// The owner's own recorded voice, with the phone's voice when a screen
  /// has no recording; made on first use.
  static RequestSpeaker get shared => _shared ??= RecordedVoiceSpeaker(
    fallback: FlutterTtsSpeaker(),
  );
  static RequestSpeaker? _shared;
}

/// The phone's own text-to-speech (`flutter_tts`).
class FlutterTtsSpeaker implements RequestSpeaker {
  FlutterTts? _tts;
  VoidCallback? _onDone;

  Future<FlutterTts> _engine() async {
    final existing = _tts;
    if (existing != null) return existing;
    final tts = FlutterTts();
    _tts = tts;
    void done() {
      final cb = _onDone;
      _onDone = null;
      cb?.call();
    }

    tts
      ..setCompletionHandler(done)
      ..setCancelHandler(done)
      ..setErrorHandler((_) => done());
    try {
      // Heard with the ring switch on silent too: the customer asked for it.
      await tts.setSharedInstance(true);
      await tts.setIosAudioCategory(
        IosTextToSpeechAudioCategory.playback,
        [IosTextToSpeechAudioCategoryOptions.duckOthers],
        IosTextToSpeechAudioMode.spokenAudio,
      );
    } catch (_) {
      // Android has neither: nothing to set.
    }
    return tts;
  }

  @override
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  }) async {
    final tts = await _engine();
    final before = _onDone;
    _onDone = null;
    before?.call();
    try {
      await tts.stop();
      await tts.setLanguage(languageTag);
      // A little slower than normal (0.5 on both platforms).
      await tts.setSpeechRate(0.45);
      _onDone = onDone;
      await tts.speak(text);
    } catch (_) {
      final cb = _onDone;
      _onDone = null;
      cb?.call();
    }
  }

  @override
  Future<void> stop() async {
    final tts = _tts;
    final cb = _onDone;
    _onDone = null;
    if (tts != null) {
      try {
        await tts.stop();
      } catch (_) {
        // Nothing was playing.
      }
    }
    cb?.call();
  }
}


/// The sentences of [text] as [speechText] wrote them, each with its mark.
List<String> speechSentences(String text) => [
  for (final m in RegExp(r'[^.?!:]+[.?!:]').allMatches(text))
    if (m.group(0)!.trim().isNotEmpty) m.group(0)!.trim(),
];

/// Recorded clip for each sentence: `{"en": {"Barrel.": "en/04.mp3"}}`,
/// paths inside `assets/voice/`.
typedef VoiceManifest = Map<String, Map<String, String>>;

/// Reads `assets/voice/manifest.json`; empty when it is missing.
Future<VoiceManifest> loadVoiceManifest() async {
  try {
    final raw = jsonDecode(
      await rootBundle.loadString('assets/voice/manifest.json'),
    );
    return {
      for (final lang in (raw as Map).entries)
        '${lang.key}': {
          for (final e in (lang.value as Map).entries) '${e.key}': '${e.value}',
        },
    };
  } catch (_) {
    return const {};
  }
}

/// The clips to play for [text] in [languageTag], in order, or null when
/// the first sentence (the question) has no recording: then the phone's
/// voice reads it all, never two voices taking turns on the question.
/// A later sentence with no clip (a business's own item name) is skipped;
/// its picture and name are on the screen.
List<String>? recordedClipsFor(
  String text,
  String languageTag,
  VoiceManifest manifest,
) {
  final lang = languageTag.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  final clips = manifest[lang];
  if (clips == null || clips.isEmpty) return null;
  final sentences = speechSentences(text);
  if (sentences.isEmpty || clips[sentences.first] == null) return null;
  return [
    for (final s in sentences)
      if (clips[s] != null) clips[s]!,
  ];
}

/// Plays one clip and finishes when it ends or is stopped.
abstract class VoiceClipPlayer {
  Future<void> play(String assetPath);
  Future<void> stop();
}

/// `audioplayers`, heard with the ring switch on silent like the phone
/// voice (the customer asked for it).
class AudioVoiceClipPlayer implements VoiceClipPlayer {
  AudioPlayer? _player;
  Completer<void>? _playing;

  @override
  Future<void> play(String assetPath) async {
    final player = _player ??= AudioPlayer()
      ..onPlayerComplete.listen((_) => _finish());
    await player.setAudioContext(
      AudioContextConfig(
        focus: AudioContextConfigFocus.duckOthers,
        respectSilence: false,
      ).build(),
    );
    _finish();
    final done = _playing = Completer<void>();
    await player.play(AssetSource('voice/$assetPath'));
    return done.future.timeout(const Duration(seconds: 20), onTimeout: () {});
  }

  void _finish() {
    final p = _playing;
    _playing = null;
    if (p != null && !p.isCompleted) p.complete();
  }

  @override
  Future<void> stop() async {
    try {
      await _player?.stop();
    } catch (_) {}
    _finish();
  }
}

/// The owner's recorded voice (owner 2026-12-23: "why we couldn't use my
/// voice"): every fixed sentence of the question screens was recorded once
/// in English and French; anything without a recording falls back to
/// [fallback].
class RecordedVoiceSpeaker implements RequestSpeaker {
  RecordedVoiceSpeaker({
    required this.fallback,
    VoiceClipPlayer? player,
    Future<VoiceManifest> Function()? manifest,
  }) : _player = player ?? AudioVoiceClipPlayer(),
       _manifestLoader = manifest ?? loadVoiceManifest;

  final RequestSpeaker fallback;
  final VoiceClipPlayer _player;
  final Future<VoiceManifest> Function() _manifestLoader;
  Future<VoiceManifest>? _manifest;
  int _run = 0;
  VoidCallback? _onDone;

  void _done() {
    final cb = _onDone;
    _onDone = null;
    cb?.call();
  }

  @override
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  }) async {
    await stop();
    final run = ++_run;
    final clips = recordedClipsFor(
      text,
      languageTag,
      await (_manifest ??= _manifestLoader()),
    );
    if (run != _run) {
      onDone?.call();
      return;
    }
    if (clips == null) {
      await fallback.speak(text, languageTag: languageTag, onDone: onDone);
      return;
    }
    _onDone = onDone;
    try {
      for (final clip in clips) {
        if (run != _run) return;
        await _player.play(clip);
      }
    } catch (_) {
      // A clip that cannot play ends the reading, never hangs the button.
    }
    if (run == _run) _done();
  }

  @override
  Future<void> stop() async {
    _run++;
    await _player.stop();
    await fallback.stop();
    _done();
  }
}
