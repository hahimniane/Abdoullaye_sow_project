import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/request_speech.dart';
import '../theme/app_colors.dart';

/// "Listen" at the top right of a Send-a-package question screen
/// (docs/designs/send-one-question/BUILD.md point 5): one tap reads [text]
/// aloud in the app's language, a second tap stops it. Leaving the screen
/// stops it too.
class RequestListenButton extends StatefulWidget {
  const RequestListenButton({super.key, required this.text, this.speaker});

  /// The question and its choices, already in the app's language.
  final String text;

  /// The voice; the phone's own when null.
  final RequestSpeaker? speaker;

  @override
  State<RequestListenButton> createState() => _RequestListenButtonState();
}

class _RequestListenButtonState extends State<RequestListenButton> {
  bool _talking = false;

  /// The read this button started last: an old one ending never turns the
  /// button off while a newer one plays.
  int _ticket = 0;

  RequestSpeaker get _speaker => widget.speaker ?? RequestSpeaker.shared;

  void _tap() {
    if (_talking) {
      _ticket++;
      setState(() => _talking = false);
      _speaker.stop();
      return;
    }
    final ticket = ++_ticket;
    final language = Localizations.localeOf(context).languageCode;
    setState(() => _talking = true);
    _speaker.speak(
      widget.text,
      languageTag: speechLanguageTag(language),
      onDone: () {
        if (!mounted || ticket != _ticket) return;
        setState(() => _talking = false);
      },
    );
  }

  @override
  void dispose() {
    if (_talking) {
      _ticket++;
      _speaker.stop();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final on = _talking;
    final label = on ? l10n.sqsStop : l10n.sqsListen;
    final color = on ? const Color(0xFF7A4B00) : AppColors.ink;
    return Semantics(
      button: true,
      label: label,
      child: ExcludeSemantics(
        child: Material(
          color: on ? const Color(0xFFFFF4E0) : AppColors.paper,
          shape: StadiumBorder(
            side: BorderSide(
              color: on ? AppColors.saffron : AppColors.rule,
              width: on ? 2 : 1,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            key: const Key('request-listen'),
            onTap: _tap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      on ? Icons.stop_rounded : Icons.volume_up_rounded,
                      size: 20,
                      color: color,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      label,
                      key: const Key('request-listen-label'),
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: color,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
