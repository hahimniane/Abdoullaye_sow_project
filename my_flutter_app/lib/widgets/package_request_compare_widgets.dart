/// The pieces of the customer's "Send a package" form that read prices:
/// quantity steppers, the sort and filter chips, a business's row in the
/// comparison, and the 2-hour window chips. Words only through
/// `AppLocalizations`; the rules are in `package_request_compare.dart`.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/laawol_calls.dart' show LaawolCallSetup;
import '../services/package_form_clarity.dart';
import '../services/package_price_list.dart';
import '../services/package_request_compare.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'business_phone_widgets.dart';
import 'package_request_widgets.dart';

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/// A "YYYY-MM-DD" key as "Fri, Nov 7" ("ven. 7 nov."), else the key.
String compareDayText(String dayKey, String locale) {
  final day = requestDayFromKey(dayKey);
  return day == null ? dayKey : displayWeekdayMonthDay(day, locale);
}

/// What a row says about its total: "$212.00", "about $212.00",
/// the pieces priced and the pieces waiting for the business's price (two
/// lines), or that the business sends a price.
String comparisonTotalText(AppLocalizations l10n, ComparisonRow row) {
  final basket = row.basket;
  return switch (row.priceKind) {
    RowPriceKind.total => formatRequestCents(basket.totalCents ?? 0),
    RowPriceKind.about => l10n.spkRowAbout(
      formatRequestCents(basket.totalCents ?? 0),
    ),
    RowPriceKind.partial => _partialText(l10n, row),
    RowPriceKind.toQuote =>
      row.hasCar ? l10n.odrPriceOnRequest : l10n.spkRowToQuote,
  };
}

String _partialText(AppLocalizations l10n, ComparisonRow row) {
  final b = row.breakdown;
  return [
    if (b.priced.isNotEmpty)
      l10n.spkRowPriced(b.priced.map((e) => e.text).join(', ')),
    if (b.waiting.isNotEmpty)
      l10n.spkRowWaiting(b.waiting.map((e) => e.text).join(', ')),
  ].join('\n');
}

/// "Next flight: Fri, Nov 7" / "Next container: around Nov 22" / "Departure
/// date not confirmed"; null when the business named no departure.
String? departureText(
  AppLocalizations l10n,
  DepartureResult departure,
  String mode,
  String locale,
) {
  if (departure.source == 'unconfirmed') return l10n.spkDepartureUnconfirmed;
  final day = requestDayFromKey(departure.dateKey);
  if (day == null) return null;
  final when = departure.approximate
      ? l10n.spkAroundDate(displayMonthDay(day, locale))
      : displayWeekdayMonthDay(day, locale);
  return mode == 'air' ? l10n.spkNextFlight(when) : l10n.spkNextContainer(when);
}

/// Why a business cannot be chosen, in words.
String unavailableText(AppLocalizations l10n, String reason) =>
    switch (reason) {
      'bring_in_unavailable' => l10n.spkNoDropOff,
      'pickup_out_of_range' => l10n.spkErrPickupOutOfRange,
      'pickup_origin_missing' => l10n.spkErrPickupOrigin,
      _ => l10n.spkNoPickupThere,
    };

String sortLabel(AppLocalizations l10n, String sort) => switch (sort) {
  'price' => l10n.spkSortPrice,
  'rating' => l10n.spkSortRating,
  'soonest' => l10n.spkSortSoonest,
  _ => l10n.spkSortBest,
};

// ---------------------------------------------------------------------------
// Quantity.
// ---------------------------------------------------------------------------

/// "− 2 +": one more, one less.
class RequestQuantityStepper extends StatelessWidget {
  const RequestQuantityStepper({
    super.key,
    required this.quantity,
    required this.onChanged,
    required this.keyPrefix,
    this.max = requestMaxQuantity,
    this.enabled = true,
    this.large = false,
  });

  final int quantity;
  final ValueChanged<int> onChanged;
  final String keyPrefix;
  final int max;
  final bool enabled;

  /// The big "− 2 +" under a picked picture tile (one question per screen):
  /// a white minus, the count, a filled plus, spread across the tile.
  final bool large;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (large) return _large(l10n);
    Widget button(IconData icon, String tip, String name, VoidCallback? tap) =>
        IconButton(
          key: Key('$keyPrefix:$name'),
          tooltip: tip,
          // 44 px to tap: compact leaves 40.
          visualDensity: const VisualDensity(horizontal: -1, vertical: -1),
          onPressed: tap,
          icon: Icon(icon, size: 20),
          color: AppColors.cobaltDeep,
          disabledColor: AppColors.rule,
        );
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        button(
          Icons.remove_circle_outline,
          l10n.spkOneLess,
          'minus',
          enabled && quantity > 0 ? () => onChanged(quantity - 1) : null,
        ),
        SizedBox(
          width: 26,
          child: Text(
            '$quantity',
            key: Key('$keyPrefix:qty'),
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: quantity > 0 ? AppColors.ink : AppColors.muted,
            ),
          ),
        ),
        button(
          Icons.add_circle_outline,
          l10n.spkOneMore,
          'plus',
          enabled && quantity < max ? () => onChanged(quantity + 1) : null,
        ),
      ],
    );
  }

  Widget _large(AppLocalizations l10n) {
    Widget button(String name, String tip, bool filled, VoidCallback? tap) {
      final on = tap != null;
      return Tooltip(
        message: tip,
        child: Material(
          color: filled
              ? (on ? AppColors.cobalt : AppColors.rule)
              : AppColors.paper,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            side: filled
                ? BorderSide.none
                : BorderSide(color: on ? AppColors.cobalt : AppColors.rule),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            key: Key('$keyPrefix:$name'),
            onTap: tap,
            child: SizedBox(
              width: 44,
              height: 44,
              child: Icon(
                filled ? Icons.add : Icons.remove,
                size: 24,
                color: filled
                    ? Colors.white
                    : (on ? AppColors.cobalt : AppColors.rule),
              ),
            ),
          ),
        ),
      );
    }

    return Row(
      children: [
        button(
          'minus',
          l10n.spkOneLess,
          false,
          enabled && quantity > 0 ? () => onChanged(quantity - 1) : null,
        ),
        Expanded(
          child: Text(
            '$quantity',
            key: Key('$keyPrefix:qty'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: AppColors.cobalt,
            ),
          ),
        ),
        button(
          'plus',
          l10n.spkOneMore,
          true,
          enabled && quantity < max ? () => onChanged(quantity + 1) : null,
        ),
      ],
    );
  }
}

/// One thing to add: its name, what its price covers, a stepper.
class RequestCatalogRow extends StatelessWidget {
  const RequestCatalogRow({
    super.key,
    required this.title,
    required this.quantity,
    required this.onChanged,
    required this.keyPrefix,
    this.note,
    this.max = requestMaxQuantity,
    this.leading,
  });

  final String title;
  final String? note;
  final int quantity;
  final ValueChanged<int> onChanged;
  final String keyPrefix;
  final int max;

  /// A small picture of the thing, before its name (the barrel).
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      padding: const EdgeInsets.fromLTRB(AppSpacing.md, 6, 6, 6),
      decoration: BoxDecoration(
        color: quantity > 0 ? AppColors.mist : AppColors.parchment,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(
          color: quantity > 0 ? AppColors.cobalt : AppColors.rule,
          width: quantity > 0 ? 1.5 : 1,
        ),
      ),
      child: Row(
        children: [
          if (leading != null) ...[
            leading!,
            const SizedBox(width: AppSpacing.md),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                if (note != null && note!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      note!,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.3,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          RequestQuantityStepper(
            keyPrefix: keyPrefix,
            quantity: quantity,
            onChanged: onChanged,
            max: max,
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Sort and filters.
// ---------------------------------------------------------------------------

/// A pill the customer taps to switch a sort or a filter.
class RequestPill extends StatelessWidget {
  const RequestPill({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableScale(
      scale: 0.97,
      onTap: onTap,
      child: AnimatedContainer(
        duration: AppMotion.press,
        constraints: const BoxConstraints(minHeight: 44),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? AppColors.mist : AppColors.parchment,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(
            color: selected ? AppColors.cobalt : AppColors.rule,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: selected ? AppColors.cobaltDeep : AppColors.ink,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The sorts and filters above the comparison: only those with data behind
/// them ([tools]), and nothing at all when there is nothing to choose.
class RequestCompareControls extends StatelessWidget {
  const RequestCompareControls({
    super.key,
    required this.sort,
    required this.filters,
    required this.onSort,
    required this.onFilters,
    this.tools = const CompareTools(
      sorts: priceSorts,
      picksUp: true,
      paysBack: true,
      rated: true,
    ),
  });

  /// What is worth offering for the rows on screen.
  final CompareTools tools;

  final String sort;
  final CompareFilters filters;
  final ValueChanged<String> onSort;
  final ValueChanged<CompareFilters> onFilters;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final s in tools.sorts)
              RequestPill(
                key: Key('request-sort:$s'),
                label: sortLabel(l10n, s),
                selected: sort == s,
                onTap: () => onSort(s),
              ),
          ],
        ),
        if (tools.anyFilter) ...[
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              if (tools.picksUp)
                RequestPill(
                  key: const Key('request-filter:picksUp'),
                  label: l10n.spkFilterPicksUp,
                  selected: filters.picksUp,
                  onTap: () =>
                      onFilters(filters.copyWith(picksUp: !filters.picksUp)),
                ),
              if (tools.paysBack)
                RequestPill(
                  key: const Key('request-filter:paysBack'),
                  label: l10n.spkFilterPaysBack,
                  selected: filters.paysBack,
                  onTap: () =>
                      onFilters(filters.copyWith(paysBack: !filters.paysBack)),
                ),
              if (tools.rated)
                RequestPill(
                  key: const Key('request-filter:rated'),
                  label: l10n.spkFilterRated,
                  selected: filters.rated,
                  onTap: () =>
                      onFilters(filters.copyWith(rated: !filters.rated)),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// A business in the comparison.
// ---------------------------------------------------------------------------

class RequestComparisonCard extends StatelessWidget {
  const RequestComparisonCard({
    super.key,
    required this.row,
    required this.selected,
    required this.onTap,
    required this.locale,
    this.showRadio = true,
    this.tickBox = false,
    this.collecting = false,
    this.showPhone = false,
    this.openLink,
    this.calls,
  });

  /// Calls through Laawol (docs/LAAWOL_CALLS.md): with the server's
  /// `callsEnabled`, the row offers "Need an answer now?" with Call free,
  /// WhatsApp and Their number; null or off keeps today's line.
  final LaawolCallSetup? calls;

  /// The company's number with Call and WhatsApp, when the row has one
  /// (docs/BUSINESS_NUMBERS.md): the form passes whether the customer is
  /// signed in to an account, so a guest sees none even if a number came.
  final bool showPhone;

  /// Opens Call / WhatsApp outside the app; tests set it.
  final Future<bool> Function(Uri uri)? openLink;

  /// The customer chose "Collect from me": the row says where the business
  /// collects instead of where it is.
  final bool collecting;

  final ComparisonRow row;
  final bool selected;
  final VoidCallback onTap;
  final String locale;
  final bool showRadio;

  /// A tick box instead of a radio: the customer may ask several businesses
  /// (docs/ASK_BUSINESSES.md §8.1). [selected] then means ticked.
  final bool tickBox;

  /// Where the business is ("Bronx, NY"), or where it collects when the
  /// customer chose "Collect from me"; null when it says neither.
  String? _placeLine(AppLocalizations l10n) {
    final option = row.option;
    if (collecting) {
      final areas = option.collectAreas.trim();
      if (areas.isNotEmpty) return l10n.prqCollectAreas(areas);
    }
    final place = option.area.text;
    return place.isEmpty ? null : place;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final option = row.option;
    final departure = departureText(l10n, row.departure, row.mode, locale);
    final fee = row.pickupFeeCents;
    final enabled = row.available;
    final muted = enabled ? AppColors.ink : AppColors.muted;
    return Opacity(
      opacity: enabled ? 1 : 0.6,
      child: PressableScale(
        onTap: enabled ? onTap : null,
        scale: 0.99,
        child: AnimatedContainer(
          duration: AppMotion.press,
          margin: const EdgeInsets.only(bottom: AppSpacing.sm),
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            color: selected ? AppColors.mist : AppColors.parchment,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            border: Border.all(
              color: selected ? AppColors.cobalt : AppColors.rule,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (tickBox && enabled) ...[
                    Semantics(
                      checked: selected,
                      label: l10n.askTickLabel(option.businessName),
                      child: ExcludeSemantics(
                        child: Icon(
                          selected
                              ? Icons.check_box
                              : Icons.check_box_outline_blank,
                          key: Key('request-tick:${option.businessId}'),
                          size: 22,
                          color: selected ? AppColors.cobalt : AppColors.muted,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                  ] else if (showRadio && !tickBox) ...[
                    // The chosen business is a filled check, never a bare
                    // dot: the state reads at a glance.
                    Semantics(
                      selected: selected,
                      child: ExcludeSemantics(
                        child: Icon(
                          selected
                              ? Icons.check_circle
                              : Icons.radio_button_unchecked,
                          key: Key('request-check:${option.businessId}'),
                          size: 22,
                          color: selected ? AppColors.cobalt : AppColors.muted,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          option.businessName,
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            color: muted,
                          ),
                        ),
                        if (_placeLine(l10n) case final String place)
                          Text(
                            place,
                            key: Key('request-row-area:${option.businessId}'),
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: AppColors.muted,
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (enabled && row.priceKind != RowPriceKind.partial) ...[
                    const SizedBox(width: AppSpacing.sm),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          // Some items still unpriced: what is shown is not
                          // the full price (docs/PRICE_CLARITY.md section 4).
                          if (row.priceKind == RowPriceKind.partial)
                            Text(
                              l10n.pclKnownSoFar,
                              key: Key(
                                'request-row-known:${option.businessId}',
                              ),
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppColors.muted,
                              ),
                            ),
                          Text(
                            comparisonTotalText(l10n, row),
                            key: Key('request-row-total:${option.businessId}'),
                            textAlign: TextAlign.end,
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w700,
                              color: AppColors.cobaltDeep,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
              // Its own taps: Call or WhatsApp never ticks the row.
              if (showPhone && enabled)
                BusinessContactActions(
                  keyId: option.businessId,
                  businessId: option.businessId,
                  phone: option.businessPhone,
                  e164: option.businessPhoneE164,
                  businessName: option.businessName,
                  calls: calls,
                  compact: true,
                  openLink: openLink,
                ),
              if (row.carsLeftOut > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    l10n.odrPackagesOnly,
                    key: Key('request-row-no-cars:${option.businessId}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.warn,
                    ),
                  ),
                ),
              if (row.packagesLeftOut > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    l10n.odrShipsCarsOnly,
                    key: Key('request-row-cars-only:${option.businessId}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.warn,
                    ),
                  ),
                ),
              if (enabled && row.priceKind == RowPriceKind.partial)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      comparisonTotalText(l10n, row),
                      key: Key('request-row-total:${option.businessId}'),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.cobaltDeep,
                      ),
                    ),
                  ),
                ),
              if (enabled && (fee != null || row.feePending))
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: Text(
                      fee != null
                          ? l10n.spkPickupIncluded(formatRequestCents(fee))
                          : l10n.spkPickupFeePending,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
                ),
              // An option with no data behind it (no ratings yet) says nothing.
              if (option.hasRating) ...[
                const SizedBox(height: 4),
                Text(
                  l10n.spkRating(
                    option.rating!.toStringAsFixed(1),
                    '${option.reviewCount}',
                  ),
                  key: Key('request-row-rating:${option.businessId}'),
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AppColors.muted,
                  ),
                ),
              ],
              if (tickBox && enabled && option.askSlow)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    l10n.askSlowTag,
                    key: Key('request-row-slow:${option.businessId}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.warn,
                    ),
                  ),
                ),
              if (departure != null)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    departure,
                    key: Key('request-row-departure:${option.businessId}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.muted,
                    ),
                  ),
                ),
              if (!enabled)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    unavailableText(l10n, row.unavailableReason),
                    key: Key('request-row-unavailable:${option.businessId}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.errorRed,
                    ),
                  ),
                )
              else if (option.coversLoss)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      if (option.coversLoss)
                        RequestBadge(
                          icon: Icons.verified_user_outlined,
                          label: l10n.spkFilterPaysBack,
                          color: AppColors.sage,
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Windows.
// ---------------------------------------------------------------------------

/// The 2-hour windows of a day, one tap each.
class RequestWindowChips extends StatelessWidget {
  const RequestWindowChips({
    super.key,
    required this.windows,
    required this.selected,
    required this.onChanged,
    required this.keyPrefix,
    required this.languageCode,
  });

  final List<RequestTimeWindow> windows;

  /// `requestWindowKey` of the chosen window, or ''.
  final String selected;
  final ValueChanged<RequestTimeWindow> onChanged;
  final String keyPrefix;
  final String languageCode;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: AppSpacing.sm,
      runSpacing: AppSpacing.sm,
      children: [
        for (final w in windows)
          RequestPill(
            key: Key('$keyPrefix:${requestWindowKey(w)}'),
            label:
                requestWindowShortText(w.from, w.to, languageCode) ??
                requestWindowKey(w),
            selected: selected == requestWindowKey(w),
            onTap: () => onChanged(w),
          ),
      ],
    );
  }
}
