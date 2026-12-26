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
          RequestPhotoButton(
            inkKey: Key('request-mode:$mode'),
            tickKey: Key('request-mode-tick:$mode'),
            asset: mode == 'air'
                ? 'assets/images/travel-air.jpg'
                : 'assets/images/travel-sea.jpg',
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

/// A photo that is a button (owner, 12/16: "the photos should show as a
/// button so that it's not confusing"): a raised block with the photo on
/// top, a dark bar with one big word, a short hint and an arrow, and a
/// green ring and tick on the chosen one. Sea / Air and, since 1.0.51,
/// "I drop it off" / "They pick it up".
class RequestPhotoButton extends StatelessWidget {
  const RequestPhotoButton({
    super.key,
    required this.inkKey,
    required this.tickKey,
    required this.asset,
    required this.chosen,
    required this.word,
    required this.hint,
    required this.onTap,
    this.aspectRatio = 1000 / 400,
    this.alignment = Alignment.center,
  });

  /// The key of the tap surface (tests and the walkthrough tap it).
  final Key inkKey;
  final Key tickKey;
  final String asset;
  final bool chosen;
  final String word;
  final String hint;
  final VoidCallback onTap;

  /// The photo's frame, width over height.
  final double aspectRatio;

  /// Which part of the photo stays in the frame.
  final Alignment alignment;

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
            key: inkKey,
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
                        aspectRatio: aspectRatio,
                        child: Image.asset(
                          asset,
                          fit: BoxFit.cover,
                          alignment: alignment,
                          excludeFromSemantics: true,
                        ),
                      ),
                      if (chosen)
                        Positioned(
                          top: 8,
                          right: 8,
                          child: Container(
                            key: tickKey,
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

/// The mode nobody offers to this country: the ways to send it today, under
/// the "We're working on it" bell (docs/COUNTRY_WAITLIST.md "One missing
/// way", 12/21): the other way to the same country first, then the nearby
/// countries the picked way reaches. Nothing when there is no way out.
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
    if (gap.nearby.isEmpty && gap.otherMode.isEmpty) {
      return const SizedBox.shrink(key: Key('request-mode-gap'));
    }
    Widget way(
      Key key,
      String mode,
      String title,
      String note,
      VoidCallback onTap,
    ) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: OutlinedButton(
        key: key,
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(56),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: 10,
          ),
        ),
        onPressed: onTap,
        child: Row(
          children: [
            Icon(
              mode == 'air'
                  ? Icons.flight_rounded
                  : Icons.directions_boat_filled_rounded,
              size: 24,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  if (note.isNotEmpty)
                    Text(
                      note,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.muted,
                      ),
                    ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, size: 22),
          ],
        ),
      ),
    );
    return Padding(
      key: const Key('request-mode-gap'),
      padding: const EdgeInsets.only(top: AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.smcOtherWayToday,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 15, color: AppColors.muted),
          ),
          if (gap.otherMode.isNotEmpty)
            way(
              const Key('request-gap-other'),
              gap.otherMode,
              gap.otherMode == 'air'
                  ? l10n.smcOtherModeAir(countryName)
                  : l10n.smcOtherModeSea(countryName),
              '',
              () => onOtherMode(gap.otherMode),
            ),
          for (final near in gap.nearby)
            way(
              Key('request-gap-nearby:${near.id}'),
              gap.mode,
              gap.mode == 'air'
                  ? l10n.smcNearbyAir(nearbyName(near))
                  : l10n.smcNearbySea(nearbyName(near)),
              l10n.smcNearbyNote(nearbyName(near)),
              () => onNearby(near.id),
            ),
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
