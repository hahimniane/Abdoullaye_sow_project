import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/ship_mode_choice.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

// "How should it travel?" (docs/SHIP_MODE_CHOICE.md): two big photo buttons,
// the way out when a mode is not offered there, and the last look before
// sending. Mirrors the website's `.pkr-travel*`, `.pkr-gap` and `.pkr-review`.
// Most customers do not read well: the picture is the choice.

/// Sea ("Bateau") and Air ("Avion"), as a customer's language says the
/// thing in the picture.
String travelWord(AppLocalizations l10n, String mode) =>
    mode == 'air' ? l10n.smcWordAir : l10n.smcWordSea;

/// The question and its two photo buttons, one above the other. Nothing is
/// chosen in advance; one tap answers (the screen moves on). [wanted] gets a
/// green ring and tick.
class TravelModeQuestion extends StatelessWidget {
  const TravelModeQuestion({
    super.key,
    required this.wanted,
    required this.onTap,
  });

  /// `sea`, `air`, or '' while nothing is chosen.
  final String wanted;
  final ValueChanged<String> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      key: const Key('request-travel'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final mode in const ['sea', 'air']) ...[
          _TravelButton(
            mode: mode,
            chosen: wanted == mode,
            word: travelWord(l10n, mode),
            hint: mode == 'air' ? l10n.smcAirHint : l10n.smcSeaHint,
            onTap: () => onTap(mode),
          ),
          if (mode == 'sea') const SizedBox(height: AppSpacing.sm),
        ],
      ],
    );
  }
}

class _TravelButton extends StatelessWidget {
  const _TravelButton({
    required this.mode,
    required this.chosen,
    required this.word,
    required this.hint,
    required this.onTap,
  });

  final String mode;
  final bool chosen;
  final String word;
  final String hint;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(AppSpacing.radiusMd);
    return Semantics(
      button: true,
      selected: chosen,
      label: word,
      child: ExcludeSemantics(
        child: Material(
          color: AppColors.paper,
          elevation: 3,
          shadowColor: Colors.black38,
          borderRadius: radius,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            key: Key('request-mode:$mode'),
            onTap: onTap,
            child: DecoratedBox(
              position: DecorationPosition.foreground,
              decoration: BoxDecoration(
                borderRadius: radius,
                border: chosen
                    ? Border.all(color: AppColors.sage, width: 3)
                    : null,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Stack(
                    children: [
                      AspectRatio(
                        aspectRatio: 1000 / 400,
                        child: Image.asset(
                          mode == 'air'
                              ? 'assets/images/travel-air.jpg'
                              : 'assets/images/travel-sea.jpg',
                          fit: BoxFit.cover,
                          excludeFromSemantics: true,
                        ),
                      ),
                      if (chosen)
                        Positioned(
                          top: 8,
                          right: 8,
                          child: Container(
                            key: Key('request-mode-tick:$mode'),
                            width: 36,
                            height: 36,
                            decoration: const BoxDecoration(
                              color: AppColors.sage,
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.check,
                              color: Colors.white,
                              size: 24,
                            ),
                          ),
                        ),
                    ],
                  ),
                  Container(
                    color: AppColors.cobaltDeep,
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                      vertical: 12,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                word,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 24,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                              Text(
                                hint,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: Colors.white70,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Icon(
                          Icons.chevron_right,
                          color: Colors.white,
                          size: 30,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The mode nobody offers to this country: "We are still vetting businesses
/// that ..." and only real ways out (a nearby country, or the other mode).
/// [countryName] and the nearby names are already in the customer's language.
class ModeGapBlock extends StatelessWidget {
  const ModeGapBlock({
    super.key,
    required this.gap,
    required this.countryName,
    required this.nearbyName,
    required this.onNearby,
    required this.onOtherMode,
  });

  final ModeGap gap;
  final String countryName;
  final String Function(NearbyCountry country) nearbyName;
  final ValueChanged<String> onNearby;
  final ValueChanged<String> onOtherMode;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final air = gap.mode == 'air';
    ButtonStyle style() => OutlinedButton.styleFrom(
      minimumSize: const Size.fromHeight(48),
      alignment: Alignment.centerLeft,
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: 10,
      ),
    );
    return Container(
      key: const Key('request-mode-gap'),
      margin: const EdgeInsets.only(top: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.parchment,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            air ? l10n.smcGapAir(countryName) : l10n.smcGapSea(countryName),
            style: const TextStyle(
              fontSize: 15,
              height: 1.35,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          if (gap.nearby.isNotEmpty || gap.otherMode.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              l10n.smcOtherWay,
              style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
            ),
          ],
          for (final near in gap.nearby) ...[
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton(
              key: Key('request-gap-nearby:${near.id}'),
              style: style(),
              onPressed: () => onNearby(near.id),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    air
                        ? l10n.smcNearbyAir(nearbyName(near))
                        : l10n.smcNearbySea(nearbyName(near)),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(
                    l10n.smcNearbyNote(nearbyName(near)),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.muted,
                    ),
                  ),
                ],
              ),
            ),
          ],
          if (gap.otherMode.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton(
              key: const Key('request-gap-other'),
              style: style(),
              onPressed: () => onOtherMode(gap.otherMode),
              child: Text(
                gap.otherMode == 'air'
                    ? l10n.smcOtherModeAir(countryName)
                    : l10n.smcOtherModeSea(countryName),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// One row of "Check your request": a small label, the answer, and Change.
class LastLookRow {
  const LastLookRow({
    required this.id,
    required this.label,
    required this.value,
    this.icon,
    this.onChange,
  });

  final String id;
  final String label;
  final String value;
  final IconData? icon;

  /// Goes back to that part of the form; null shows no Change.
  final VoidCallback? onChange;
}

/// "Check your request" on the last part of the form
/// (docs/SHIP_MODE_CHOICE.md section 3): each answer with its own Change.
class RequestLastLook extends StatelessWidget {
  const RequestLastLook({super.key, required this.rows});

  final List<LastLookRow> rows;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('request-last-look'),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.smcReviewTitle,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              color: AppColors.ink,
            ),
          ),
          for (final row in rows)
            Padding(
              key: Key('last-look-row:${row.id}'),
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          row.label,
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppColors.muted,
                          ),
                        ),
                        Row(
                          children: [
                            if (row.icon != null) ...[
                              Icon(row.icon, size: 18, color: AppColors.ink),
                              const SizedBox(width: 6),
                            ],
                            Expanded(
                              child: Text(
                                row.value,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.ink,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (row.onChange != null)
                    TextButton(
                      key: Key('last-look-change:${row.id}'),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(64, 48),
                      ),
                      onPressed: row.onChange,
                      child: Text(l10n.smcChange),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
