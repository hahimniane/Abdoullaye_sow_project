/// "Listen" on the Send-a-package question screens
/// (docs/designs/send-one-question/BUILD.md point 5): the phone reads the
/// screen's question and its choices aloud, in the app's language. Most
/// customers do not read well; this is the same question, heard.
///
/// The screens talk to [RequestSpeaker], never to the plugin, so a widget
/// test hands in a fake and no platform channel is touched.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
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

  /// The phone's own voice, made on first use.
  static RequestSpeaker get shared => _shared ??= FlutterTtsSpeaker();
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
