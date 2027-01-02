/// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §6-§7): the three
/// picture questions of the send form. One tap answers and moves on. The
/// words and pictures match the website's `laawol-handles-choice.tsx`.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/laawol_handles.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// One big picture button: a picture, a few big words, one small line, and a
/// green ring and tick on the chosen one.
class HandledChoiceButton extends StatelessWidget {
  const HandledChoiceButton({
    super.key,
    required this.picture,
    required this.word,
    required this.line,
    required this.chosen,
    required this.onTap,
    required this.inkKey,
    this.tickKey,
  });

  final Widget picture;
  final String word;
  final String line;
  final bool chosen;
  final VoidCallback onTap;
  final Key inkKey;
  final Key? tickKey;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(AppSpacing.radiusMd);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Semantics(
        button: true,
        selected: chosen,
        label: '$word. $line',
        child: ExcludeSemantics(
          child: Material(
            color: AppColors.paper,
            elevation: 3,
            shadowColor: Colors.black38,
            borderRadius: radius,
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              key: inkKey,
              onTap: onTap,
              child: Container(
                foregroundDecoration: BoxDecoration(
                  borderRadius: radius,
                  border: Border.all(
                    color: chosen ? AppColors.sage : AppColors.rule,
                    width: chosen ? 3 : 1,
                  ),
                ),
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Row(
                  children: [
                    SizedBox(width: 84, height: 64, child: picture),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            word,
                            style: const TextStyle(
                              fontSize: 18,
                              height: 1.2,
                              fontWeight: FontWeight.w800,
                              color: AppColors.ink,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            line,
                            style: const TextStyle(
                              fontSize: 14,
                              height: 1.3,
                              color: AppColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (chosen) ...[
                      const SizedBox(width: AppSpacing.sm),
                      Icon(
                        Icons.check_circle,
                        key: tickKey,
                        color: AppColors.sage,
                        size: 24,
                      ),
                    ],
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

/// A small price card with a "$" on it.
class _PriceCard extends StatelessWidget {
  const _PriceCard({this.width = 44, this.height = 56});

  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => Container(
    width: width,
    height: height,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: AppColors.mist,
      borderRadius: BorderRadius.circular(8),
      border: Border.all(color: AppColors.cobalt, width: 1.5),
    ),
    child: Text(
      r'$',
      textScaler: TextScaler.noScaling,
      style: TextStyle(
        fontSize: width * 0.55,
        fontWeight: FontWeight.w800,
        color: AppColors.cobalt,
      ),
    ),
  );
}

/// One price card with a green check: Laawol picks.
class _OnePricePicture extends StatelessWidget {
  const _OnePricePicture();

  @override
  Widget build(BuildContext context) => const Stack(
    alignment: Alignment.center,
    children: [
      _PriceCard(width: 50, height: 62),
      Positioned(
        right: 6,
        bottom: 0,
        child: CircleAvatar(
          radius: 13,
          backgroundColor: AppColors.sage,
          child: Icon(Icons.check, size: 18, color: Colors.white),
        ),
      ),
    ],
  );
}

/// Three price cards: the customer compares.
class _ThreePricesPicture extends StatelessWidget {
  const _ThreePricesPicture();

  @override
  Widget build(BuildContext context) => const Row(
    mainAxisAlignment: MainAxisAlignment.spaceBetween,
    children: [
      _PriceCard(width: 25, height: 40),
      _PriceCard(width: 25, height: 52),
      _PriceCard(width: 25, height: 40),
    ],
  );
}

class _IconPicture extends StatelessWidget {
  const _IconPicture(this.icons);

  final List<IconData> icons;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.mist,
      borderRadius: BorderRadius.circular(10),
    ),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (final icon in icons)
          Icon(
            icon,
            size: icons.length > 1 ? 32 : 40,
            color: AppColors.cobalt,
          ),
      ],
    ),
  );
}

/// "How do you want your price?": Laawol is pre-selected.
class HandledHowQuestion extends StatelessWidget {
  const HandledHowQuestion({
    super.key,
    required this.chosen,
    required this.onTap,
  });

  /// True = Laawol, false = compare, null = not answered yet.
  final bool? chosen;
  final ValueChanged<bool> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: [
        HandledChoiceButton(
          inkKey: const Key('handled-how:laawol'),
          tickKey: const Key('handled-how-tick:laawol'),
          picture: const _OnePricePicture(),
          word: l10n.lhLaawol,
          line: l10n.lhLaawolLine,
          chosen: chosen ?? true,
          onTap: () => onTap(true),
        ),
        HandledChoiceButton(
          inkKey: const Key('handled-how:compare'),
          tickKey: const Key('handled-how-tick:compare'),
          picture: const _ThreePricesPicture(),
          word: l10n.lhCompare,
          line: l10n.lhCompareLine,
          chosen: chosen == false,
          onTap: () => onTap(false),
        ),
      ],
    );
  }
}

/// "What matters most?": Both is pre-selected.
class HandledPriorityQuestion extends StatelessWidget {
  const HandledPriorityQuestion({
    super.key,
    required this.chosen,
    required this.onTap,
  });

  final HandlingPriority chosen;
  final ValueChanged<HandlingPriority> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: [
        for (final (priority, icons, word, line) in [
          (
            HandlingPriority.both,
            [Icons.attach_money, Icons.schedule],
            l10n.lhBoth,
            l10n.lhBothLine,
          ),
          (
            HandlingPriority.price,
            [Icons.savings_outlined],
            l10n.lhPrice,
            l10n.lhPriceLine,
          ),
          (
            HandlingPriority.fast,
            [Icons.bolt],
            l10n.lhFast,
            l10n.lhFastLine,
          ),
        ])
          HandledChoiceButton(
            inkKey: Key('handled-priority:${priority.name}'),
            tickKey: Key('handled-priority-tick:${priority.name}'),
            picture: _IconPicture(icons),
            word: word,
            line: line,
            chosen: chosen == priority,
            onTap: () => onTap(priority),
          ),
      ],
    );
  }
}

/// "Are your things ready to send?"
class HandledReadyQuestion extends StatelessWidget {
  const HandledReadyQuestion({
    super.key,
    required this.chosen,
    required this.onTap,
  });

  final bool? chosen;
  final ValueChanged<bool> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: [
        HandledChoiceButton(
          inkKey: const Key('handled-ready:yes'),
          picture: const _IconPicture([Icons.inventory_2, Icons.check_circle]),
          word: l10n.lhReadyYes,
          line: l10n.lhReadyYesLine,
          chosen: chosen == true,
          onTap: () => onTap(true),
        ),
        HandledChoiceButton(
          inkKey: const Key('handled-ready:no'),
          picture: const _IconPicture([Icons.sell_outlined]),
          word: l10n.lhReadyNo,
          line: l10n.lhReadyNoLine,
          chosen: chosen == false,
          onTap: () => onTap(false),
        ),
      ],
    );
  }
}

/// "Weekend: your price by Monday 6:00 PM.", only when the answer time
/// crosses a closed day; nothing otherwise.
class HandledWeekendLine extends StatelessWidget {
  const HandledWeekendLine({
    super.key,
    required this.config,
    required this.priority,
    required this.now,
  });

  final LaawolHandlesConfig config;
  final HandlingPriority priority;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final answer = config.answerBy(now, priority);
    if (answer.paused.isEmpty) return const SizedBox.shrink();
    final time = handledDayTimeText(
      answer.deadline,
      Localizations.localeOf(context).languageCode,
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Row(
        key: const Key('handled-weekend'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.event_busy, size: 20, color: AppColors.warn),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              answer.paused == 'holiday'
                  ? l10n.lhHolidayBy(time)
                  : l10n.lhWeekendBy(time),
              style: const TextStyle(
                fontSize: 15,
                height: 1.35,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
