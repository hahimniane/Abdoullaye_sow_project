import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/app_localizations.dart';
import '../services/package_per_kg.dart';
import '../services/package_requests.dart' show formatRequestCents;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_inside_picker.dart' show insideName;

// The price per kg and each device's price (docs/PRICE_PER_KG.md): the
// business's form and what the customer reads. Mirrors the website's
// per-kg-editor.tsx, per-kg.tsx and device-lines.tsx. Amounts and model
// names are never translated; every word comes from the ARB files.

/// The reader's language for amounts and kilos ("23,5 kg").
String _lang(BuildContext context) =>
    Localizations.localeOf(context).languageCode == 'fr' ? 'fr' : 'en';

/// "Phone", "2 × Tablet", "Phone or device" for an older single price.
String perKgDeviceText(AppLocalizations l10n, String id, int quantity) {
  if (id.isEmpty) return l10n.kgOlderDevices;
  return '${quantity > 1 ? '$quantity × ' : ''}${insideName(l10n, id)}';
}

/// The name of a device's price box: "Price for: Phone (iPhone 18 Pro Max)".
String perKgDeviceBoxLabel(AppLocalizations l10n, PerKgDeviceRow row) {
  final name = perKgDeviceText(l10n, row.id, row.quantity);
  return l10n.kgPriceFor(row.model.isEmpty ? name : '$name (${row.model})');
}

/// "$15 per kg. From 20 kg: $10 per kg."
String perKgSentence(AppLocalizations l10n, KgPrice price, String lang) {
  final lower = price.lower;
  return [
    '${l10n.kgEach(perKgMoney(price.cents))}.',
    if (lower != null)
      '${l10n.kgLowerLine(kgText(lower.fromTenths, lang), perKgMoney(lower.cents))}.',
  ].join(' ');
}

/// "$15 per kg", or "$15 per kg, from 20 kg: $10 per kg": the price where a
/// total would stand while nobody knows the weight.
String perKgShortText(AppLocalizations l10n, KgPrice price, String lang) =>
    perKgSentence(l10n, price, lang).replaceFirst(RegExp(r'\.$'), '');

/// The price where a total stands: the price per kg while nobody knows
/// the weight, else the total.
String perKgOrMoney(
  AppLocalizations l10n,
  PerKgOffer? perKg,
  int totalCents,
  String locale,
) => perKg != null && !perKg.weightKnown
    ? perKgShortText(l10n, perKg, locale.startsWith('fr') ? 'fr' : 'en')
    : formatRequestCents(totalCents);

/// "2.2 kg at $15", or just "19 kg" when the lower price's first kilo set
/// the amount.
String perKgWeightAtText(
  AppLocalizations l10n,
  KgPrice price,
  int tenths,
  String lang,
) {
  final rate = perKgCostOf(price, tenths).rateCents;
  return rate == null
      ? kgText(tenths, lang)
      : l10n.kgWeightAt(kgText(tenths, lang), perKgMoney(rate));
}

/// Figures and one decimal mark only, on a phone keyboard or pasted.
final _numbersOnly = TextInputFormatter.withFunction((oldValue, newValue) {
  final kept = kgNumbersOnly(newValue.text);
  if (kept == newValue.text) return newValue;
  return TextEditingValue(
    text: kept,
    selection: TextSelection.collapsed(offset: kept.length),
  );
});

/// One line: words on the left, an amount on the right.
class _AmountLine extends StatelessWidget {
  const _AmountLine({
    required this.label,
    required this.amount,
    this.strong = false,
    this.lineKey,
    this.normal,
    this.normalKey,
  });

  final String label;
  final String amount;
  final bool strong;
  final Key? lineKey;

  /// The normal price, crossed out before [amount] (a discount).
  final String? normal;
  final Key? normalKey;

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(
      fontSize: strong ? 16 : 15,
      height: 1.3,
      fontWeight: strong ? FontWeight.w700 : FontWeight.w500,
      color: AppColors.ink,
    );
    return Padding(
      key: lineKey,
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(child: Text(label, style: style)),
          const SizedBox(width: AppSpacing.sm),
          if (normal != null) ...[
            Text(
              normal!,
              key: normalKey,
              style: style.copyWith(
                color: AppColors.muted,
                decoration: TextDecoration.lineThrough,
              ),
            ),
            const SizedBox(width: 6),
          ],
          Text(amount, style: style.copyWith(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}

/// Each device and its price.
class PerKgDeviceLines extends StatelessWidget {
  const PerKgDeviceLines({super.key, required this.price});

  final PerKgOffer price;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final lines = perKgDeviceLines(price);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < lines.length; i++)
          _AmountLine(
            lineKey: Key('per-kg-device:$i'),
            label: perKgDeviceText(l10n, lines[i].id, lines[i].quantity),
            amount: perKgMoney(lines[i].cents),
            normal: lines[i].normalCents == null
                ? null
                : perKgMoney(lines[i].normalCents!),
            normalKey: Key('per-kg-device-normal:$i'),
          ),
      ],
    );
  }
}

/// "The company weighs your bag…": once on a page with a price per kg.
class PerKgWeighNote extends StatelessWidget {
  const PerKgWeighNote({super.key, required this.known});

  /// The customer gave the weight: the price is final after weighing.
  final bool known;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Row(
        children: [
          const Icon(Icons.scale_outlined, size: 24, color: AppColors.cobalt),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              known ? l10n.kgWeighKnown : l10n.kgWeighUnknown,
              key: const Key('per-kg-weigh-note'),
              style: const TextStyle(
                fontSize: 14,
                height: 1.35,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// What the customer reads of a price per kg: the price of a kilo, big;
/// the lower price; then the total for their weight, or for 10 and 25 kg
/// while nobody knows it; each device's own line.
class PerKgOfferBlock extends StatelessWidget {
  const PerKgOfferBlock({super.key, required this.price});

  final PerKgOffer price;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final lang = _lang(context);
    final lower = price.lower;
    final tenths = price.tenths;
    final other = price.otherCents;
    return Container(
      key: const Key('per-kg-offer'),
      width: double.infinity,
      margin: const EdgeInsets.only(top: AppSpacing.sm),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            spacing: 6,
            children: [
              Text(
                perKgMoney(price.cents),
                key: const Key('per-kg-each'),
                style: const TextStyle(
                  fontSize: 26,
                  height: 1.1,
                  fontWeight: FontWeight.w800,
                  color: AppColors.cobaltDeep,
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(bottom: 2),
                child: Text(
                  l10n.kgPerKg,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          if (lower != null)
            Row(
              children: [
                const Icon(
                  Icons.trending_down,
                  size: 20,
                  color: AppColors.sage,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    l10n.kgLowerLine(
                      kgText(lower.fromTenths, lang),
                      perKgMoney(lower.cents),
                    ),
                    key: const Key('per-kg-lower'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.sage,
                    ),
                  ),
                ),
              ],
            )
          else
            Text(
              l10n.kgSameAnyWeight,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          const SizedBox(height: AppSpacing.sm),
          if (tenths == null) ...[
            for (final example in const [
              perKgExampleTenths,
              perKgSecondExampleTenths,
            ])
              _AmountLine(
                lineKey: Key('per-kg-example:$example'),
                label: l10n.kgIfItIs(kgText(example, lang)),
                amount: perKgMoney(price.totalAt(example)),
              ),
            if (price.devices.isNotEmpty) ...[
              const Divider(height: AppSpacing.md, color: AppColors.rule),
              PerKgDeviceLines(price: price),
            ],
            if (price.fixedCents > 0)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  price.devicesCents > 0 && other <= 0
                      ? (price.devices.length > 1
                            ? l10n.kgIncludeDevices(
                                perKgMoney(price.fixedCents),
                              )
                            : l10n.kgIncludeDevice(
                                perKgMoney(price.fixedCents),
                              ))
                      : l10n.kgIncludeFixed(perKgMoney(price.fixedCents)),
                  key: const Key('per-kg-includes'),
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.3,
                    color: AppColors.muted,
                  ),
                ),
              ),
          ] else ...[
            _AmountLine(
              lineKey: const Key('per-kg-weight-line'),
              label: perKgWeightAtText(l10n, price, tenths, lang),
              amount: perKgMoney(perKgCostOf(price, tenths).cents),
            ),
            PerKgDeviceLines(price: price),
            if (other > 0)
              _AmountLine(label: l10n.kgOtherItems, amount: perKgMoney(other)),
            const Divider(height: AppSpacing.md, color: AppColors.rule),
            _AmountLine(
              lineKey: const Key('per-kg-total'),
              label: l10n.kgTotalForYourWeight,
              amount: perKgMoney(price.totalAt(tenths)),
              strong: true,
            ),
          ],
        ],
      ),
    );
  }
}

/// A big money or kilo box: "$ [15] per kg".
class _KgField extends StatelessWidget {
  const _KgField({
    required this.fieldKey,
    required this.controller,
    required this.label,
    required this.enabled,
    this.prefix,
    this.suffix,
    this.big = false,
  });

  final Key fieldKey;
  final TextEditingController controller;
  final String label;
  final bool enabled;
  final String? prefix;
  final String? suffix;
  final bool big;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: TextField(
        key: fieldKey,
        controller: controller,
        enabled: enabled,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        inputFormatters: [_numbersOnly, LengthLimitingTextInputFormatter(9)],
        style: TextStyle(
          fontSize: big ? 22 : 18,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
        decoration: InputDecoration(
          // Model names make long labels: they wrap, never cut.
          label: Text(label, maxLines: 3, softWrap: true),
          prefixText: prefix,
          suffixText: suffix,
          constraints: const BoxConstraints(minHeight: 56),
        ),
      ),
    );
  }
}

/// The form's boxes for a price per kg. The screen keeps the controllers;
/// [draft] reads them as they stand.
class PerKgEditor extends StatelessWidget {
  const PerKgEditor({
    super.key,
    required this.scope,
    required this.price,
    required this.from,
    required this.lowerPrice,
    required this.devices,
    this.normals = const {},
    required this.lowerOn,
    required this.remember,
    required this.enabled,
    required this.draft,
    required this.onLowerOn,
    required this.onRemember,
    this.error,
    this.showPreview = true,
    this.showRemember = true,
  });

  /// docs/BUSINESS_REQUEST_SIMPLE.md: the estimate screen shows "The
  /// customer reads" and "Remember my price" under More options instead
  /// ([PerKgReadsPreview], [PerKgRememberTick]).
  final bool showPreview;
  final bool showRemember;

  final PerKgScope scope;
  final TextEditingController price;
  final TextEditingController from;
  final TextEditingController lowerPrice;

  /// By [PerKgDeviceRow.key].
  final Map<String, TextEditingController> devices;

  /// Each device's "Normal price ($, optional)", by [PerKgDeviceRow.key]:
  /// the customer sees it crossed out beside the price.
  final Map<String, TextEditingController> normals;
  final bool lowerOn;
  final bool remember;
  final bool enabled;
  final PerKgDraft Function() draft;
  final ValueChanged<bool> onLowerOn;
  final ValueChanged<bool> onRemember;

  /// The words for the last refusal, or null.
  final String? error;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final lang = _lang(context);
    final tenths = scope.tenths;
    // A Material, not a coloured box: the switch and the tick paint their
    // ink on it.
    return Padding(
      key: const Key('per-kg-editor'),
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: AppColors.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          side: const BorderSide(color: AppColors.rule),
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: AppSpacing.sm,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  const Icon(
                    Icons.scale_outlined,
                    size: 20,
                    color: AppColors.cobalt,
                  ),
                  Text(
                    l10n.kgWeightGiven,
                    style: const TextStyle(
                      fontSize: 14,
                      color: AppColors.muted,
                    ),
                  ),
                  Container(
                    key: const Key('per-kg-weight-pill'),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: tenths == null
                          ? AppColors.parchment
                          : AppColors.mist,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      tenths == null
                          ? l10n.kgWeightUnknown
                          : kgText(tenths, lang),
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              _KgField(
                fieldKey: const Key('per-kg-price'),
                controller: price,
                label: l10n.kgYourPrice,
                enabled: enabled,
                prefix: r'$ ',
                suffix: l10n.kgPerKg,
                big: true,
              ),
              // "12 kg × $10.00 = $120.00" once the weight is known.
              if (tenths != null)
                ListenableBuilder(
                  listenable: Listenable.merge([price, from, lowerPrice]),
                  builder: (context, _) {
                    final kilos = readPerKgDraft(
                      draft(),
                      PerKgScope(
                        weighedIds: scope.weighedIds,
                        deviceIds: const [],
                        tenths: tenths,
                      ),
                    ).perKg;
                    if (kilos == null) return const SizedBox.shrink();
                    final cost = perKgCostOf(kilos, tenths);
                    final rate = cost.rateCents;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.md),
                      child: Text(
                        rate == null
                            ? '${kgText(tenths, lang)} = ${perKgMoney(cost.cents)}'
                            : '${kgText(tenths, lang)} × ${perKgMoney(rate)} = '
                                  '${perKgMoney(cost.cents)}',
                        key: const Key('per-kg-weight-sum'),
                        textAlign: TextAlign.end,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.ink,
                        ),
                      ),
                    );
                  },
                ),
              for (final row in scope.deviceRows) ...[
                _KgField(
                  fieldKey: Key('per-kg-device-price:${row.key}'),
                  controller: devices[row.key]!,
                  label: perKgDeviceBoxLabel(l10n, row),
                  enabled: enabled,
                  prefix: r'$ ',
                ),
                // What it usually costs: a discount on this device.
                if (normals[row.key] case final normal?)
                  _KgField(
                    fieldKey: Key('per-kg-device-normal:${row.key}'),
                    controller: normal,
                    label: l10n.pclNormalPrice,
                    enabled: enabled,
                    prefix: r'$ ',
                  ),
              ],
              SwitchListTile.adaptive(
                key: const Key('per-kg-lower-switch'),
                contentPadding: EdgeInsets.zero,
                value: lowerOn,
                onChanged: enabled ? onLowerOn : null,
                title: Text(
                  l10n.kgLowerSwitch,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              if (lowerOn)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: _KgField(
                        fieldKey: const Key('per-kg-lower-from'),
                        controller: from,
                        label: l10n.kgFrom,
                        enabled: enabled,
                        suffix: 'kg',
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: _KgField(
                        fieldKey: const Key('per-kg-lower-price'),
                        controller: lowerPrice,
                        label: l10n.kgModePerKg,
                        enabled: enabled,
                        prefix: r'$ ',
                      ),
                    ),
                  ],
                ),
              if (showPreview)
                PerKgReadsPreview(
                  scope: scope,
                  price: price,
                  from: from,
                  lowerPrice: lowerPrice,
                  devices: devices,
                  normals: normals,
                  draft: draft,
                ),
              if (showRemember)
                PerKgRememberTick(
                  remember: remember,
                  enabled: enabled,
                  onRemember: onRemember,
                ),
              if (error != null)
                Text(
                  error!,
                  key: const Key('per-kg-error'),
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppColors.errorRed,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// "The customer reads": the sentence and the amounts the customer will see
/// for the price per kg as typed.
class PerKgReadsPreview extends StatelessWidget {
  const PerKgReadsPreview({
    super.key,
    required this.scope,
    required this.price,
    required this.from,
    required this.lowerPrice,
    required this.devices,
    required this.draft,
    this.normals = const {},
  });

  final PerKgScope scope;
  final TextEditingController price;
  final TextEditingController from;
  final TextEditingController lowerPrice;
  final Map<String, TextEditingController> devices;
  final Map<String, TextEditingController> normals;
  final PerKgDraft Function() draft;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final lang = _lang(context);
    final tenths = scope.tenths;
    return ListenableBuilder(
      listenable: Listenable.merge([
        price,
        from,
        lowerPrice,
        ...devices.values,
        ...normals.values,
      ]),
      builder: (context, _) {
        final now = draft();
        // The sentence follows the price per kg alone: a device's box
        // may still be empty.
        final kilos = readPerKgDraft(
          now,
          PerKgScope(
            weighedIds: scope.weighedIds,
            deviceIds: scope.deviceIds,
            tenths: tenths,
          ),
        ).perKg;
        if (kilos == null) return const SizedBox.shrink();
        final full = readPerKgDraft(now, scope).perKg;
        String at(int t) =>
            '${kgText(t, lang)} = ${perKgMoney(perKgCostOf(kilos, t).cents)}';
        return Container(
          key: const Key('per-kg-reads'),
          width: double.infinity,
          margin: const EdgeInsets.only(top: AppSpacing.sm),
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            color: AppColors.mist,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.kgCustomerReads,
                style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
              ),
              const SizedBox(height: 2),
              Text(
                perKgSentence(l10n, kilos, lang),
                key: const Key('per-kg-sentence'),
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
              const SizedBox(height: 4),
              if (tenths == null)
                Text(
                  l10n.kgExample(
                    at(perKgExampleTenths),
                    at(perKgSecondExampleTenths),
                  ),
                  key: const Key('per-kg-example'),
                  style: const TextStyle(fontSize: 14, color: AppColors.ink),
                )
              else
                _AmountLine(
                  lineKey: const Key('per-kg-weight-line'),
                  label: perKgWeightAtText(l10n, kilos, tenths, lang),
                  amount: perKgMoney(perKgCostOf(kilos, tenths).cents),
                ),
              if (full != null) PerKgDeviceLines(price: full),
            ],
          ),
        );
      },
    );
  }
}

/// "Remember my price for this route".
class PerKgRememberTick extends StatelessWidget {
  const PerKgRememberTick({
    super.key,
    required this.remember,
    required this.enabled,
    required this.onRemember,
  });

  final bool remember;
  final bool enabled;
  final ValueChanged<bool> onRemember;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return CheckboxListTile(
      key: const Key('per-kg-remember'),
      value: remember,
      onChanged: enabled ? (on) => onRemember(on ?? false) : null,
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      title: Text(l10n.kgRemember),
    );
  }
}

/// "Price per kg" / "One price": two big buttons.
class PerKgModeSwitch extends StatelessWidget {
  const PerKgModeSwitch({
    super.key,
    required this.perKg,
    required this.enabled,
    required this.onChanged,
  });

  final bool perKg;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Semantics(
      label: l10n.kgModeQuestion,
      child: Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
        child: SizedBox(
          width: double.infinity,
          child: SegmentedButton<bool>(
            key: const Key('per-kg-mode'),
            showSelectedIcon: false,
            style: const ButtonStyle(
              minimumSize: WidgetStatePropertyAll(Size(0, 48)),
            ),
            segments: [
              ButtonSegment(
                value: true,
                icon: const Icon(Icons.scale_outlined),
                label: Text(l10n.kgModePerKg),
              ),
              ButtonSegment(
                value: false,
                icon: const Icon(Icons.sell_outlined),
                label: Text(l10n.kgModeOne),
              ),
            ],
            selected: {perKg},
            onSelectionChanged: enabled
                ? (picked) => onChanged(picked.first)
                : null,
          ),
        ),
      ),
    );
  }
}

/// A refusal code of the price per kg in words, or null for another code.
String? perKgErrorText(AppLocalizations l10n, String code) => switch (code) {
  'per_kg_unavailable' => l10n.kgErrUnavailable,
  'per_kg_invalid' => l10n.kgErrPrice,
  'per_kg_lower_invalid' => l10n.kgErrLower,
  'per_kg_lower_not_lower' => l10n.kgErrLowerNotLower,
  'per_kg_devices_required' => l10n.kgErrDevices,
  'normal_price_below' => l10n.pclErrNormalBelow,
  _ => null,
};
