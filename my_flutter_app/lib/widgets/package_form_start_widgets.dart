import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_form_start.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';

// The start of "Send a package" (services/package_form_start.dart): big flag
// buttons for the countries businesses ship to, a smaller "Another country"
// row under them, the chosen country standing alone with "Change", and the
// small pictures beside Barrel, Boxes, Car and Something else. Mirrors the
// website's `.pkr-country*` and `ItemPicture`. Most customers do not read
// well: the flag and the picture carry the choice; every target is 44 px+.

/// The big country buttons, two to a row. One tap picks the country (the
/// form moves on). [selectedId] gets a green ring and tick.
class RequestCountryButtons extends StatelessWidget {
  const RequestCountryButtons({
    super.key,
    required this.countries,
    required this.selectedId,
    required this.onTap,
  });

  final List<StartCountry> countries;
  final String selectedId;
  final ValueChanged<String> onTap;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        const gap = AppSpacing.sm;
        final width = (constraints.maxWidth - gap) / 2;
        return Wrap(
          key: const Key('request-country-buttons'),
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final c in countries)
              SizedBox(
                width: width,
                child: _CountryButton(
                  country: c,
                  chosen: c.id == selectedId,
                  onTap: () => onTap(c.id),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _CountryButton extends StatelessWidget {
  const _CountryButton({
    required this.country,
    required this.chosen,
    required this.onTap,
  });

  final StartCountry country;
  final bool chosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(AppSpacing.radiusMd);
    return Semantics(
      button: true,
      selected: chosen,
      label: country.name,
      child: ExcludeSemantics(
        child: Material(
          color: AppColors.paper,
          elevation: 2,
          shadowColor: Colors.black26,
          borderRadius: radius,
          child: InkWell(
            key: Key('request-country:${country.id}'),
            borderRadius: radius,
            onTap: onTap,
            child: AnimatedContainer(
              duration: AppMotion.press,
              constraints: const BoxConstraints(minHeight: 72),
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.md,
                AppSpacing.sm,
                AppSpacing.sm,
                AppSpacing.sm,
              ),
              decoration: BoxDecoration(
                borderRadius: radius,
                border: Border.all(
                  color: chosen ? AppColors.sage : AppColors.hairline,
                  width: chosen ? 3 : 1,
                ),
              ),
              child: Row(
                children: [
                  _Flag(country.flag, size: 32),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      country.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 16,
                        height: 1.2,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                  if (chosen)
                    _Tick(key: Key('request-country-tick:${country.id}')),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "Another country": smaller than the buttons, under them. Opens the
/// searchable sheet with every country (the full catalog).
class RequestAnotherCountryRow extends StatelessWidget {
  const RequestAnotherCountryRow({super.key, required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Semantics(
      button: true,
      label: l10n.pfsAnotherCountry,
      child: ExcludeSemantics(
        child: PressableScale(
          onTap: onTap,
          scale: 0.99,
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.lg,
              vertical: AppSpacing.sm,
            ),
            decoration: BoxDecoration(
              color: AppColors.parchment,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              border: Border.all(color: AppColors.rule),
            ),
            child: Row(
              children: [
                const Icon(Icons.public, size: 22, color: AppColors.muted),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(
                    l10n.pfsAnotherCountry,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const Icon(
                  Icons.chevron_right,
                  size: 22,
                  color: AppColors.muted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The chosen country, alone: flag, name, green tick and "Change" (null
/// [onChange] when there is nothing else to choose).
class RequestChosenCountry extends StatelessWidget {
  const RequestChosenCountry({
    super.key,
    required this.country,
    required this.onChange,
  });

  final StartCountry country;
  final VoidCallback? onChange;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('request-country-chosen'),
      constraints: const BoxConstraints(minHeight: 72),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.sm,
        AppSpacing.xs,
        AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.sage, width: 2),
      ),
      child: Row(
        children: [
          _Flag(country.flag, size: 32),
          const SizedBox(width: AppSpacing.sm),
          // Name and tick take the room; "Change" sits at the right edge.
          Expanded(
            child: Row(
              children: [
                Flexible(
                  child: Text(
                    country.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 17,
                      height: 1.2,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                const _Tick(key: Key('request-country-chosen-tick')),
              ],
            ),
          ),
          if (onChange != null)
            Semantics(
              button: true,
              label: l10n.pfsChangeCountry,
              child: ExcludeSemantics(
                child: TextButton(
                  key: const Key('request-country-change'),
                  onPressed: onChange,
                  style: TextButton.styleFrom(
                    minimumSize: const Size(64, 48),
                    foregroundColor: AppColors.cobalt,
                    textStyle: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  child: Text(l10n.change),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _Flag extends StatelessWidget {
  const _Flag(this.flag, {required this.size});

  final String flag;
  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size + 6,
      child: flag.isEmpty
          ? Icon(Icons.place_outlined, size: size * 0.8, color: AppColors.muted)
          : Text(
              flag,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: size, height: 1.1),
            ),
    );
  }
}

class _Tick extends StatelessWidget {
  const _Tick({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 26,
      height: 26,
      decoration: const BoxDecoration(
        color: AppColors.sage,
        shape: BoxShape.circle,
      ),
      child: const Icon(Icons.check, color: Colors.white, size: 18),
    );
  }
}

/// A small picture of one kind of thing on the items part: a drawing from
/// `assets/` ([asset]) or, where the app has no drawing, an icon ([icon]).
class RequestItemPicture extends StatelessWidget {
  const RequestItemPicture({super.key, this.asset, this.icon, this.size = 52})
    : assert(asset != null || icon != null);

  final String? asset;
  final IconData? icon;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.hairline),
      ),
      child: asset != null
          ? Image.asset(asset!, fit: BoxFit.contain, excludeFromSemantics: true)
          : Icon(icon, size: size * 0.6, color: AppColors.cobalt),
    );
  }
}
