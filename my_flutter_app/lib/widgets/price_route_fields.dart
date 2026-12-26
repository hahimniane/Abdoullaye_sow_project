import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/app_localizations.dart';
import '../services/box_sizes.dart';
import '../services/business_price_list.dart';
import '../services/package_price_list.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../utils/money_input.dart';
import 'lot_sheets.dart';
import 'package_request_widgets.dart';

/// A price-list refusal code (`PRICE_LIST_MESSAGES` key) in our words, or
/// null when this app has none for it.
String? priceListReasonText(
  AppLocalizations l10n,
  String code, [
  String unit = 'lb',
]) => switch (code) {
  'price_list_invalid' => l10n.pplErrPriceListInvalid,
  'country_unknown' => l10n.pplErrCountryUnknown,
  'mode_invalid' => l10n.pplErrModeInvalid,
  'too_many_routes' => l10n.pplErrTooManyRoutes,
  'too_many_items' => l10n.pplErrTooManyItems,
  'label_required' => l10n.pplErrLabelRequired,
  'label_too_long' => l10n.pplErrLabelTooLong,
  'label_duplicate' => l10n.pplErrLabelDuplicate,
  'category_invalid' => l10n.pplErrCategoryInvalid,
  'price_invalid' => l10n.pplErrPriceInvalid,
  'included_invalid' =>
    unit == 'kg' ? l10n.pplErrIncludedInvalidKg : l10n.pplErrIncludedInvalid,
  'per_lb_invalid' =>
    unit == 'kg' ? l10n.pplErrPerKgInvalid : l10n.pplErrPerLbInvalid,
  'departure_invalid' => l10n.pplErrDepartureInvalid,
  'item_unknown' => l10n.pplErrItemUnknown,
  'quantity_invalid' => l10n.pplErrQuantityInvalid,
  'weight_invalid' => l10n.pplErrWeightInvalid,
  'weight_kg_invalid' => l10n.pplErrWeightKgInvalid,
  'unit_invalid' => l10n.pplErrUnitInvalid,
  'box_size_invalid' => l10n.pplErrBoxSizeInvalid,
  'dims_invalid' => l10n.pplErrDimsInvalid,
  'box_sizes_sea_only' => l10n.pplErrBoxSizesSeaOnly,
  'box_price_invalid' => l10n.pplErrBoxPriceInvalid,
  _ => null,
};

/// A category's name in the app's language.
String priceCategoryLabel(BuildContext context, String id) =>
    priceCategoryOf(id)?.label(Localizations.localeOf(context).languageCode) ??
    id;

/// "Mon" / "lun." for a weekday key.
String _weekdayLabel(String day, String locale) => displayWeekdayShort(
  // 2026-01-05 is a Monday.
  DateTime(2026, 1, 5 + priceWeekDays.indexOf(day)),
  locale,
);

/// One route's price editor: the items with a fixed price, the box sizes
/// (Sea only), the price per pound or kilo with the unit, and the departure
/// days. Shared by the Price list (each country, Sea and Air) and the
/// Guinea -> USA route card (docs/GUINEA_TO_USA.md section 9.4), so both edit
/// prices the same way (the website's PriceRouteFields).
class PriceRouteFields extends StatelessWidget {
  const PriceRouteFields({
    super.key,
    required this.scope,
    required this.mode,
    required this.route,
    required this.unit,
    this.unitChanged = false,
    required this.canEdit,
    required this.enabled,
    required this.onEdit,
    required this.onUnit,
  });

  /// What the typed fields belong to (a country id): another scope or mode
  /// starts its fields afresh.
  final String scope;

  /// `sea` or `air`.
  final String mode;
  final PriceRouteDraft route;

  /// `lb` or `kg`.
  final String unit;

  /// The unit picked differs from the saved one: the notice says what the
  /// amounts now mean.
  final bool unitChanged;

  /// Whether this person may change prices at all; [enabled] is false while
  /// a save runs.
  final bool canEdit;
  final bool enabled;
  final void Function(PriceRouteDraft Function(PriceRouteDraft route) change)
  onEdit;
  final ValueChanged<String> onUnit;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _itemsSection(context, l10n, enabled),
        // Box sizes are Sea only (the server refuses them on Air).
        if (mode == 'sea') _boxSizesSection(context, l10n, enabled),
        _perLbSection(context, l10n, enabled),
        _departureSection(context, l10n, enabled, dateLocaleOf(context)),
      ],
    );
  }

  Future<void> _openItem(BuildContext context, int? index) async {
    final result = await showPriceItemSheet(
      context,
      initial: index == null ? null : route.items[index],
      unit: unit,
    );
    if (result == null || !context.mounted) return;
    if (result is PriceItemRemoved) {
      if (index == null) return;
      onEdit((r) => r.copyWith(items: [...r.items]..removeAt(index)));
    } else if (result is PriceItemDraft) {
      onEdit((r) {
        final items = [...r.items];
        if (index == null) {
          items.add(result);
        } else {
          items[index] = result;
        }
        return r.copyWith(items: items);
      });
    }
  }

  Future<void> _pickAnchor(BuildContext context) async {
    final today = DateTime.now();
    final initial = parseDayKey(route.anchorDate) ?? today;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(today.year - 1),
      lastDate: DateTime(today.year + 3),
    );
    if (picked == null || !context.mounted) return;
    onEdit(
      (r) => r.copyWith(
        anchorDate:
            '${picked.year.toString().padLeft(4, '0')}-'
            '${picked.month.toString().padLeft(2, '0')}-'
            '${picked.day.toString().padLeft(2, '0')}',
      ),
    );
  }

  Widget _itemsSection(BuildContext context, AppLocalizations l10n, bool edit) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(l10n.pplItemsTitle),
        Text(
          l10n.pplItemsHint,
          style: const TextStyle(
            fontSize: 12.5,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        if (route.items.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
            child: Text(
              l10n.pplNoItems,
              key: const Key('ppl-no-items'),
              style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
            ),
          ),
        for (var i = 0; i < route.items.length; i++)
          _ItemTile(
            key: ValueKey('ppl-item:$i'),
            item: route.items[i],
            unit: unit,
            onTap: edit ? () => _openItem(context, i) : null,
          ),
        if (canEdit)
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: const Key('ppl-add-item'),
              onPressed: edit ? () => _openItem(context, null) : null,
              icon: const Icon(Icons.add, size: 18),
              label: Text(l10n.pplAddItem),
            ),
          ),
      ],
    );
  }

  Widget _boxSizesSection(
    BuildContext context,
    AppLocalizations l10n,
    bool edit,
  ) {
    final language = Localizations.localeOf(context).languageCode;
    Widget picture(String id) => SizedBox(
      width: 56,
      height: 42,
      child: Image.asset(
        boxSizeAsset(id),
        fit: BoxFit.contain,
        excludeFromSemantics: true,
        errorBuilder: (_, _, _) =>
            const Icon(Icons.inventory_2_outlined, color: AppColors.muted),
      ),
    );
    return Column(
      key: const Key('ppl-box-sizes'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(l10n.boxSizesTitle),
        Text(
          l10n.boxSizesHint,
          style: const TextStyle(
            fontSize: 12.5,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        RequestCard(
          child: Column(
            children: [
              for (final id in boxPricedIds)
                _RateRow(
                  key: ValueKey('ppl-box:$scope:$id'),
                  fieldKey: ValueKey('ppl-box-field:$scope:$id'),
                  label: boxSizeName(id, language),
                  subtitle: boxSizeExample(id, language),
                  leading: picture(id),
                  suffix: '',
                  initial: route.boxPrices[id] ?? '',
                  enabled: edit,
                  onChanged: (text) => onEdit(
                    (r) => r.copyWith(boxPrices: {...r.boxPrices, id: text}),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  children: [
                    picture(boxSizeXl),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Text(
                        l10n.boxSizesXlQuote,
                        key: const Key('ppl-box-xl'),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.muted,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _perLbSection(BuildContext context, AppLocalizations l10n, bool edit) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(
          unit == 'kg' ? l10n.pplPerKgTitle : l10n.pplPerLbTitle,
        ),
        Text(
          l10n.pplPerLbHint,
          style: const TextStyle(
            fontSize: 12.5,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        _unitChoice(context, l10n, edit),
        RequestCard(
          child: Column(
            children: [
              for (final category in priceCategories)
                _RateRow(
                  key: ValueKey('ppl-rate:$scope:$mode:${category.id}'),
                  fieldKey: ValueKey(
                    'ppl-rate-field:$scope:$mode:${category.id}',
                  ),
                  label: priceCategoryLabel(context, category.id),
                  initial: route.rates[category.id] ?? '',
                  suffix: '/$unit',
                  enabled: edit,
                  onChanged: (text) => onEdit(
                    (r) => r.copyWith(rates: {...r.rates, category.id: text}),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }

  /// The one "Price list unit" choice, beside the first by-weight rate (as in
  /// the console): the whole list is per lb or per kg. Changing it keeps the
  /// amounts and changes what they mean, so the owner is told once.
  Widget _unitChoice(BuildContext context, AppLocalizations l10n, bool edit) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              l10n.pplUnitTitle,
              style: const TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
            for (final choice in weightUnits)
              ChoiceChip(
                key: ValueKey('ppl-unit:$choice'),
                label: Text(
                  choice == 'kg' ? l10n.pplUnitPerKg : l10n.pplUnitPerLb,
                ),
                selected: unit == choice,
                onSelected: edit ? (_) => onUnit(choice) : null,
              ),
          ],
        ),
        if (unitChanged)
          RequestBanner(
            key: const Key('ppl-unit-changed'),
            text: unit == 'kg' ? l10n.pplUnitChangedKg : l10n.pplUnitChangedLb,
            icon: Icons.info_outline,
            color: AppColors.warn,
          ),
        const SizedBox(height: AppSpacing.sm),
      ],
    );
  }

  Widget _departureSection(
    BuildContext context,
    AppLocalizations l10n,
    bool edit,
    String locale,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(l10n.pplDepartureTitle),
        Text(
          l10n.pplDepartureHint,
          style: const TextStyle(
            fontSize: 12.5,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final day in priceWeekDays)
              FilterChip(
                key: ValueKey('ppl-day:$day'),
                label: Text(_weekdayLabel(day, locale)),
                selected: route.weekdays.contains(day),
                onSelected: edit
                    ? (on) => onEdit(
                        (r) => r.copyWith(
                          weekdays: on
                              ? {...r.weekdays, day}
                              : ({...r.weekdays}..remove(day)),
                        ),
                      )
                    : null,
              ),
          ],
        ),
        if (route.weekdays.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              // The label gives way first: "Toutes les 12 semaines" between
              // two 48 px buttons does not fit a 320 px phone beside it.
              Expanded(
                child: Text(
                  l10n.pplRepeat,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
              IconButton(
                key: const Key('ppl-weeks-less'),
                onPressed: edit && route.everyWeeks > 1
                    ? () => onEdit(
                        (r) => r.copyWith(everyWeeks: r.everyWeeks - 1),
                      )
                    : null,
                icon: const Icon(Icons.remove_circle_outline),
              ),
              Flexible(
                flex: 3,
                child: Text(
                  route.everyWeeks == 1
                      ? l10n.pplEveryWeek
                      : l10n.pplEveryNWeeks(route.everyWeeks),
                  key: const Key('ppl-weeks'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              IconButton(
                key: const Key('ppl-weeks-more'),
                onPressed: edit && route.everyWeeks < PriceLimit.everyWeeks
                    ? () => onEdit(
                        (r) => r.copyWith(everyWeeks: r.everyWeeks + 1),
                      )
                    : null,
                icon: const Icon(Icons.add_circle_outline),
              ),
            ],
          ),
          if (route.everyWeeks > 1)
            LotPickerField(
              key: const Key('ppl-anchor'),
              label: l10n.pplAnchorDate,
              value: route.anchorDate.isEmpty
                  ? null
                  : displayDay(route.anchorDate, locale),
              placeholder: l10n.pplPickDate,
              onTap: edit ? () => _pickAnchor(context) : () {},
            ),
          if (route.everyWeeks > 1)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.pplAnchorHint,
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            ),
        ],
      ],
    );
  }
}

/// One item of a route: its name, price and what the price covers.
class _ItemTile extends StatelessWidget {
  const _ItemTile({
    super.key,
    required this.item,
    required this.unit,
    required this.onTap,
  });

  final PriceItemDraft item;
  final String unit;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final cents = readItemCents(item.price);
    final covers = item.includedLb.trim();
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: PressableScale(
        scale: 0.985,
        onTap: onTap == null
            ? null
            : () {
                AppHaptics.selection();
                onTap!();
              },
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            color: AppColors.paper,
            borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
            border: Border.all(color: AppColors.rule),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.label.isEmpty ? '-' : item.label,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                    Text(
                      [
                        priceCategoryLabel(context, item.categoryId),
                        if (covers.isNotEmpty)
                          unit == 'kg'
                              ? l10n.pplItemCoversUpToKg(covers)
                              : l10n.pplItemCoversUpTo(covers),
                      ].join(' · '),
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
              Text(
                cents == null ? item.price : formatPriceCents(cents),
                key: const Key('ppl-item-price-text'),
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: AppColors.cobaltDeep,
                ),
              ),
              if (onTap != null)
                const Icon(
                  Icons.chevron_right,
                  size: 18,
                  color: AppColors.muted,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One category's price per pound.
class _RateRow extends StatefulWidget {
  const _RateRow({
    super.key,
    required this.fieldKey,
    required this.label,
    required this.initial,
    required this.enabled,
    required this.onChanged,
    this.suffix = '/lb',
    this.leading,
    this.subtitle,
  });

  final Key fieldKey;
  final String label;

  /// What follows the number: "/lb" for a rate, nothing for a box price.
  final String suffix;
  final Widget? leading;
  final String? subtitle;
  final String initial;
  final bool enabled;
  final ValueChanged<String> onChanged;

  @override
  State<_RateRow> createState() => _RateRowState();
}

class _RateRowState extends State<_RateRow> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initial,
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          if (widget.leading != null) ...[
            widget.leading!,
            const SizedBox(width: AppSpacing.md),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.label,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                if (widget.subtitle != null)
                  Text(
                    widget.subtitle!,
                    style: const TextStyle(
                      fontSize: 11.5,
                      height: 1.25,
                      color: AppColors.muted,
                    ),
                  ),
              ],
            ),
          ),
          SizedBox(
            width: 128,
            child: TextField(
              key: widget.fieldKey,
              controller: _controller,
              enabled: widget.enabled,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
              ],
              onChanged: widget.onChanged,
              decoration: InputDecoration(
                prefixText: r'$ ',
                suffixText: widget.suffix.isEmpty ? null : widget.suffix,
                isDense: true,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Dollars for cents ("$40", "$12.50").
String formatPriceCents(int cents) => cents % 100 == 0
    ? '\$${cents ~/ 100}'
    : '\$${(cents / 100).toStringAsFixed(2)}';

/// The cents a typed price reads as, or null.
int? readItemCents(String text) {
  final cents = readMoneyInput(text).cents;
  return cents != null && cents > 0 ? cents : null;
}

// ---------------------------------------------------------------------------
// The item sheet.
// ---------------------------------------------------------------------------

/// What the item sheet answers when "Remove" was tapped.
class PriceItemRemoved {
  const PriceItemRemoved();
}

/// Adds ([initial] null) or edits one item; answers the [PriceItemDraft],
/// a [PriceItemRemoved], or null when dismissed.
Future<Object?> showPriceItemSheet(
  BuildContext context, {
  PriceItemDraft? initial,
  String unit = 'lb',
}) => showLotSheet<Object?>(context, _ItemSheet(initial: initial, unit: unit));

class _ItemSheet extends StatefulWidget {
  const _ItemSheet({this.initial, this.unit = 'lb'});

  final PriceItemDraft? initial;

  /// The list's unit: what "Covers up to" is in.
  final String unit;

  @override
  State<_ItemSheet> createState() => _ItemSheetState();
}

class _ItemSheetState extends State<_ItemSheet> {
  late final TextEditingController _name = TextEditingController(
    text: widget.initial?.label ?? '',
  );
  late final TextEditingController _price = TextEditingController(
    text: widget.initial?.price ?? '',
  );
  late final TextEditingController _covers = TextEditingController(
    text: widget.initial?.includedLb ?? '',
  );
  late String _category = widget.initial?.categoryId ?? 'general';
  String _error = '';

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _covers.dispose();
    super.dispose();
  }

  PriceItemDraft get _draft => PriceItemDraft(
    id: widget.initial?.id ?? '',
    label: _name.text.trim(),
    categoryId: _category,
    price: _price.text.trim(),
    includedLb: _covers.text.trim(),
  );

  Future<void> _pickCategory() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.pplItemCategory,
      selected: _category,
      options: [
        for (final c in priceCategories)
          LotOption(c.id, priceCategoryLabel(context, c.id)),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() {
      _category = picked;
      _error = '';
    });
  }

  void _done() {
    final l10n = AppLocalizations.of(context)!;
    final errors = validateRoute({
      'items': [_draft.toPayload()],
    }, unit: widget.unit).errors;
    if (errors.isNotEmpty) {
      AppHaptics.refuse();
      setState(
        () => _error =
            priceListReasonText(l10n, errors.first, widget.unit) ??
            l10n.prqErrGeneric,
      );
      return;
    }
    Navigator.of(context).pop(_draft);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    void clear(String _) {
      if (_error.isNotEmpty) setState(() => _error = '');
    }

    return LotSheetShell(
      title: widget.initial == null ? l10n.pplNewItem : l10n.pplEditItem,
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error.isNotEmpty) ...[
            RequestBanner(
              key: const Key('ppl-item-error'),
              text: _error,
              icon: Icons.error_outline,
              color: AppColors.errorRed,
            ),
          ],
          LotSheetButton(
            key: const Key('ppl-item-done'),
            label: l10n.pplItemDone,
            onTap: _done,
          ),
          if (widget.initial != null)
            TextButton(
              key: const Key('ppl-item-remove'),
              style: TextButton.styleFrom(foregroundColor: AppColors.errorRed),
              onPressed: () =>
                  Navigator.of(context).pop(const PriceItemRemoved()),
              child: Text(l10n.pplRemoveItem),
            ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            key: const Key('ppl-item-name'),
            controller: _name,
            textCapitalization: TextCapitalization.sentences,
            maxLength: PriceLimit.label,
            onChanged: clear,
            decoration: InputDecoration(
              labelText: l10n.pplItemName,
              hintText: l10n.pplItemNameHint,
              counterText: '',
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: const Key('ppl-item-category'),
            label: l10n.pplItemCategory,
            value: priceCategoryLabel(context, _category),
            placeholder: l10n.pplItemCategory,
            onTap: _pickCategory,
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('ppl-item-price'),
            controller: _price,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
            ],
            onChanged: clear,
            decoration: InputDecoration(
              labelText: l10n.pplItemPrice,
              prefixText: r'$ ',
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('ppl-item-covers'),
            controller: _covers,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
            ],
            onChanged: clear,
            decoration: InputDecoration(
              labelText: widget.unit == 'kg'
                  ? l10n.pplItemCoversKg
                  : l10n.pplItemCovers,
              suffixText: widget.unit,
              helperText: widget.unit == 'kg'
                  ? l10n.pplItemCoversHintKg
                  : l10n.pplItemCoversHint,
              helperMaxLines: 3,
            ),
          ),
        ],
      ),
    );
  }
}
