import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/container_manifest.dart'
    show containerShipModeAir, containerShipModeSea, containerShipModeOf;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';

/// "Ships by: Sea · Air" at the top of a package form (docs/AIR_PACKAGES.md
/// §7), shown only to a business that ships by air
/// (`businesses/{id}.shipsByAir`). Sea is the form as it always was; Air
/// adds the proof section (photos, what is inside, weight, declared value).
/// The same words and icons as the container form's Sea / Air choice.
class ShipModeChoice extends StatelessWidget {
  const ShipModeChoice({
    super.key,
    required this.value,
    required this.onChanged,
    this.enabled = true,
  });

  /// "sea" or "air".
  final String value;
  final ValueChanged<String> onChanged;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          l10n.shipsByLabel,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.2,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        SegmentedButton<String>(
          key: const Key('ship-mode-choice'),
          segments: [
            ButtonSegment(
              value: containerShipModeSea,
              label: Text(l10n.airModeSea, key: const Key('ship-mode-sea')),
              icon: const Icon(Icons.directions_boat_outlined, size: 18),
            ),
            ButtonSegment(
              value: containerShipModeAir,
              label: Text(l10n.airModeAir, key: const Key('ship-mode-air')),
              icon: const Icon(Icons.flight, size: 18),
            ),
          ],
          selected: {containerShipModeOf(value)},
          showSelectedIcon: false,
          onSelectionChanged: !enabled
              ? null
              : (picked) {
                  AppHaptics.selection();
                  onChanged(picked.first);
                },
        ),
      ],
    );
  }
}

/// The small "Air" badge with a plane on a package marked to fly.
class AirPackageBadge extends StatelessWidget {
  const AirPackageBadge({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('air-package-badge'),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: AppColors.mist,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.flight, size: 12, color: AppColors.cobaltDeep),
          const SizedBox(width: 3),
          Text(
            l10n.shipsByAirBadge,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: AppColors.cobaltDeep,
            ),
          ),
        ],
      ),
    );
  }
}

/// The SEA label's colors (docs/REQUEST_REMINDERS.md §3): deep blue on
/// light blue. The website console uses the same.
const requestModeSeaInk = Color(0xFF1D4ED8);
const requestModeSeaFill = Color(0xFFDBEAFE);

/// The AIR label's colors: orange on light orange.
const requestModeAirInk = Color(0xFFC2410C);
const requestModeAirFill = Color(0xFFFFEDD5);

/// The big SEA / AIR label every request shows the business
/// (docs/REQUEST_REMINDERS.md §3, owner 12/30/2026): a company that ships
/// both ways must never misread how a request travels. A ship or a plane,
/// one bold uppercase word, its own color, at least as big as the request's
/// code. Business screens only; customers' screens do not show it.
class RequestModeLabel extends StatelessWidget {
  const RequestModeLabel({super.key, required this.air, this.fontSize = 14});

  /// True for AIR (plane, orange), false for SEA (ship, blue): pass
  /// `PackageRequest.travelsByAir`.
  final bool air;

  /// The word's size; the icon and padding follow it. Match or beat the
  /// size of the request code next to it.
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ink = air ? requestModeAirInk : requestModeSeaInk;
    final fill = air ? requestModeAirFill : requestModeSeaFill;
    final word = air ? l10n.rmlAir : l10n.rmlSea;
    return Container(
      key: Key('request-mode-label:${air ? 'air' : 'sea'}'),
      padding: EdgeInsets.symmetric(
        horizontal: fontSize * 0.7,
        vertical: fontSize * 0.25,
      ),
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: ink.withValues(alpha: 0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            air ? Icons.flight : Icons.directions_boat,
            size: fontSize + 4,
            color: ink,
          ),
          SizedBox(width: fontSize * 0.35),
          Text(
            word.toUpperCase(),
            maxLines: 1,
            style: TextStyle(
              fontSize: fontSize,
              height: 1.1,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.6,
              color: ink,
            ),
          ),
        ],
      ),
    );
  }
}
