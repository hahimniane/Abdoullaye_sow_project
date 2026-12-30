import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/box_sizes.dart';
import '../services/request_check.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_inside_picker.dart' show insideIcon;

/// The check before Send (docs/AI_REQUEST_CHECK.md §8): at most 2 short
/// questions, each answered with one big button (a picture and a few
/// words), and "Send anyway" always there. It takes the place of the Send
/// button. The questions arrive already in the reader's language.
class RequestCheckCard extends StatelessWidget {
  const RequestCheckCard({
    super.key,
    required this.questions,
    required this.onAnswer,
    required this.onSendAnyway,
    this.busy = false,
    this.photos = const [],
  });

  final List<CheckQuestion> questions;
  final void Function(CheckQuestion question, CheckChoice choice) onAnswer;
  final VoidCallback onSendAnyway;

  /// The shrunk photos the check was sent (docs/AI_REQUEST_CHECK.md §10.6):
  /// a question with a `photoIndex` shows that one small.
  final List<Uint8List> photos;

  /// The request is going: nothing can be tapped twice.
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final blocking = questions.any((q) => q.blocking);
    return Container(
      key: const Key('request-ai-check'),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.mist,
        border: Border.all(color: AppColors.cobalt),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              blocking ? l10n.rqrFixTitle : l10n.rqcTitle,
              key: Key(
                blocking
                    ? 'request-ai-check-fix-title'
                    : 'request-ai-check-title',
              ),
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: blocking ? AppColors.errorRed : AppColors.ink,
              ),
            ),
          ),
          for (final q in questions) ...[
            const SizedBox(height: AppSpacing.lg),
            _QuestionBlock(
              question: q,
              photo: switch (q.photoIndex) {
                final i? when i < photos.length => photos[i],
                _ => null,
              },
              enabled: !busy,
              onAnswer: (choice) => onAnswer(q, choice),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          if (checkBlocks(questions))
            Text(
              l10n.rqcMustAnswer,
              key: const Key('request-ai-check-must-answer'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w500,
                color: AppColors.muted,
              ),
            )
          else
            SizedBox(
              height: 52,
              child: OutlinedButton(
                key: const Key('request-ai-check-send-anyway'),
                onPressed: busy ? null : onSendAnyway,
                style: OutlinedButton.styleFrom(
                  backgroundColor: AppColors.paper,
                  foregroundColor: AppColors.cobalt,
                  side: const BorderSide(color: AppColors.cobalt),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                  ),
                ),
                child: busy
                    ? Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Flexible(
                            child: Text(
                              l10n.prqSending,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      )
                    : Text(
                        l10n.rqcSendAnyway,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
              ),
            ),
        ],
      ),
    );
  }
}

/// One question: a small red bar when it must be answered before Send, the
/// photo it is about (small, first: pictures before words), the words and
/// the big answers.
class _QuestionBlock extends StatelessWidget {
  const _QuestionBlock({
    required this.question,
    required this.photo,
    required this.enabled,
    required this.onAnswer,
  });

  final CheckQuestion question;
  final Uint8List? photo;
  final bool enabled;
  final ValueChanged<CheckChoice> onAnswer;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final picture = photo;
    final body = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (picture != null) ...[
              Semantics(
                image: true,
                label: l10n.rqrPhotoLabel,
                child: ClipRRect(
                  key: Key('request-ai-check-photo:${question.id}'),
                  borderRadius: BorderRadius.circular(8),
                  child: Image.memory(
                    picture,
                    width: 64,
                    height: 64,
                    fit: BoxFit.cover,
                    gaplessPlayback: true,
                    errorBuilder: (_, _, _) => const SizedBox(
                      width: 64,
                      height: 64,
                      child: ColoredBox(color: AppColors.parchment),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
            ],
            Expanded(
              child: Text(
                question.text,
                key: Key('request-ai-check-question:${question.id}'),
                style: _questionStyle,
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        CheckChoices(question: question, enabled: enabled, onAnswer: onAnswer),
      ],
    );
    if (!question.blocking) return body;
    return Container(
      key: Key('request-ai-check-blocking:${question.id}'),
      padding: const EdgeInsets.only(left: AppSpacing.md),
      decoration: const BoxDecoration(
        border: Border(left: BorderSide(color: AppColors.errorRed, width: 4)),
      ),
      child: body,
    );
  }
}

/// Send waits for the ready check (at most 12 s): a picture and "Checking
/// your request...", in the place of the Send button.
class RequestCheckingPanel extends StatelessWidget {
  const RequestCheckingPanel({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('request-ai-checking'),
      constraints: const BoxConstraints(minHeight: 56),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.mist,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: Semantics(
        liveRegion: true,
        child: Row(
          children: [
            const Icon(
              Icons.manage_search_rounded,
              size: 40,
              color: AppColors.cobalt,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text(
                l10n.rqrChecking,
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(strokeWidth: 3),
            ),
          ],
        ),
      ),
    );
  }
}

/// The lines the check moved to the right picture (docs/AI_REQUEST_CHECK.md
/// §10.8): one row each, the new picture, the sentence and Undo.
class RequestAutoFixList extends StatelessWidget {
  const RequestAutoFixList({
    super.key,
    required this.fixes,
    required this.onUndo,
    this.busy = false,
  });

  final List<CheckAutoFix> fixes;
  final ValueChanged<CheckAutoFix> onUndo;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      key: const Key('request-ai-fixes'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final fix in fixes)
          Container(
            key: Key('request-ai-fix:${fix.itemId}'),
            margin: const EdgeInsets.only(bottom: AppSpacing.sm),
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.sm,
            ),
            decoration: BoxDecoration(
              color: AppColors.paper,
              border: Border.all(color: AppColors.sage, width: 2),
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            ),
            child: Row(
              children: [
                _ChoicePicture(action: CheckAction.setKind(fix.to)),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      fix.text.isEmpty ? l10n.rqfMoved : fix.text,
                      style: _choiceStyle,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                SizedBox(
                  height: 48,
                  child: TextButton(
                    key: Key('request-ai-fix-undo:${fix.itemId}'),
                    onPressed: busy ? null : () => onUndo(fix),
                    style: TextButton.styleFrom(
                      foregroundColor: AppColors.cobalt,
                      minimumSize: const Size(64, 48),
                    ),
                    child: Text(
                      l10n.rqfUndo,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// "Is this a phone?" right under the words typed for Other, while the form
/// is filled in (docs/AI_REQUEST_CHECK.md §9): the same big buttons.
class ElectronicsQuestionCard extends StatelessWidget {
  const ElectronicsQuestionCard({
    super.key,
    required this.question,
    required this.onAnswer,
    this.enabled = true,
  });

  final CheckQuestion question;
  final ValueChanged<CheckChoice> onAnswer;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: Key('request-electronics-question:${question.itemId}'),
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.mist,
        border: Border.all(color: AppColors.cobalt),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            liveRegion: true,
            child: Text(question.text, style: _questionStyle),
          ),
          const SizedBox(height: AppSpacing.md),
          CheckChoices(
            question: question,
            enabled: enabled,
            onAnswer: onAnswer,
          ),
        ],
      ),
    );
  }
}

const _questionStyle = TextStyle(
  fontSize: 19,
  height: 1.3,
  fontWeight: FontWeight.w700,
  color: AppColors.ink,
);

const _choiceStyle = TextStyle(
  fontSize: 15,
  height: 1.2,
  fontWeight: FontWeight.w600,
  color: AppColors.ink,
);

/// The answers side by side (two to a row). One per row on a narrow phone, or
/// when an answer would need more than two lines in half the width: an answer
/// is never cut.
class CheckChoices extends StatelessWidget {
  const CheckChoices({
    super.key,
    required this.question,
    required this.enabled,
    required this.onAnswer,
  });

  final CheckQuestion question;
  final bool enabled;
  final ValueChanged<CheckChoice> onAnswer;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, box) {
        const gap = AppSpacing.md;
        final half = (box.maxWidth - gap) / 2;
        final columns =
            box.maxWidth >= 280 &&
                question.choices.every(
                  (c) => _ChoiceButton.fits(context, c, half),
                )
            ? 2
            : 1;
        final width = (box.maxWidth - (columns - 1) * gap) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (var i = 0; i < question.choices.length; i++)
              SizedBox(
                width: width,
                child: _ChoiceButton(
                  key: Key('request-ai-check-choice:${question.id}:$i'),
                  choice: question.choices[i],
                  onTap: enabled ? () => onAnswer(question.choices[i]) : null,
                ),
              ),
          ],
        );
      },
    );
  }
}

class _ChoiceButton extends StatelessWidget {
  const _ChoiceButton({super.key, required this.choice, required this.onTap});

  final CheckChoice choice;
  final VoidCallback? onTap;

  static const _pictureWidth = 32.0;

  /// The words go whole on two lines of a button this wide, no word broken.
  static bool fits(BuildContext context, CheckChoice choice, double width) {
    final room = math.max(
      0.0,
      width - 2 * AppSpacing.md - _pictureWidth - AppSpacing.sm,
    );
    final painter = TextPainter(
      text: TextSpan(
        text: choice.label,
        style: DefaultTextStyle.of(context).style.merge(_choiceStyle),
      ),
      maxLines: 2,
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
      locale: Localizations.maybeLocaleOf(context),
    )..layout(maxWidth: room);
    final whole =
        !painter.didExceedMaxLines && painter.minIntrinsicWidth <= room;
    painter.dispose();
    return whole;
  }

  @override
  Widget build(BuildContext context) {
    final fix = !choice.action.isKeep;
    return Material(
      color: AppColors.paper,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(
          color: fix ? AppColors.cobalt : AppColors.rule,
          width: 2,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.sm,
            ),
            child: Row(
              children: [
                _ChoicePicture(action: choice.action),
                const SizedBox(width: AppSpacing.sm),
                Expanded(child: Text(choice.label, style: _choiceStyle)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The picture on an answer: the picture it moves the item to, a pencil to
/// write, a cross for "No".
class _ChoicePicture extends StatelessWidget {
  const _ChoicePicture({required this.action});

  final CheckAction action;

  @override
  Widget build(BuildContext context) {
    if (action.type == 'set_kind' &&
        (action.kind == 'barrel' || action.kind == 'box')) {
      return Image.asset(
        boxSizeAsset(action.kind == 'barrel' ? 'barrel' : 'medium'),
        width: _ChoiceButton._pictureWidth,
        height: 32,
        fit: BoxFit.contain,
        excludeFromSemantics: true,
      );
    }
    final icon = switch (action.type) {
      'set_kind' when action.kind == 'car' => Icons.directions_car_filled,
      'set_kind' => insideIcon(action.kind),
      'focus_field' => Icons.edit_outlined,
      _ => Icons.close,
    };
    return Icon(
      icon,
      size: 28,
      color: action.isKeep ? AppColors.muted : AppColors.cobalt,
    );
  }
}
