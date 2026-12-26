import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/estimate_display.dart';
import '../services/package_requests.dart' show formatRequestCents;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

// What the customer sees of a price (docs/PRICE_CLARITY.md): a Free line, a
// crossed-out normal price when there is a real one, and one total that
// hides the line prices. Mirrors admin_web price-clarity.tsx.

const _crossed = TextStyle(
  decoration: TextDecoration.lineThrough,
  color: AppColors.muted,
);

/// One line's price cell: "In the total", Free, or the price with its
/// crossed-out normal price.
class LinePriceText extends StatelessWidget {
  const LinePriceText({
    super.key,
    required this.clarity,
    required this.id,
    required this.cents,
    this.style,
  });

  final Clarity? clarity;
  final String id;
  final int? cents;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final line = clarity?.lineOf(id);
    final base = style ?? DefaultTextStyle.of(context).style;
    if (clarity?.oneTotal == true) {
      return Text(l10n.pclInTheTotal, style: base, textAlign: TextAlign.end);
    }
    if (line?.free == true) {
      return _priceWithNormal(
        line!.normalCents,
        l10n.pclFree,
        base.copyWith(fontWeight: FontWeight.w700),
        base,
      );
    }
    if (cents == null) {
      return Text(
        l10n.pclBusinessWillPrice,
        style: base,
        textAlign: TextAlign.end,
      );
    }
    return _priceWithNormal(
      line?.normalCents,
      formatRequestCents(cents!),
      base,
      base,
    );
  }
}

Widget _priceWithNormal(
  int? normal,
  String price,
  TextStyle priceStyle,
  TextStyle base,
) {
  if (normal == null) {
    return Text(price, style: priceStyle, textAlign: TextAlign.end);
  }
  return Text.rich(
    TextSpan(
      children: [
        TextSpan(text: formatRequestCents(normal), style: base.merge(_crossed)),
        const TextSpan(text: ' '),
        TextSpan(text: price, style: priceStyle),
      ],
    ),
    textAlign: TextAlign.end,
  );
}

/// The "Price for everything" row of a one-total estimate.
class PriceForEverythingRow extends StatelessWidget {
  const PriceForEverythingRow({super.key, required this.clarity, this.style});

  final Clarity clarity;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final base =
        style ??
        const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(child: Text(l10n.pclPriceForEverything, style: base)),
          const SizedBox(width: AppSpacing.sm),
          Flexible(
            child: _priceWithNormal(
              clarity.normalItemsCents,
              formatRequestCents(clarity.itemsCents),
              base,
              base.copyWith(fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}

/// The "You save $X" row under a total. Nothing when nothing is saved.
class YouSaveRow extends StatelessWidget {
  const YouSaveRow({super.key, required this.clarity});

  final Clarity? clarity;

  @override
  Widget build(BuildContext context) {
    final saved = clarity?.savedCents ?? 0;
    if (saved <= 0) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    const style = TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w700,
      color: AppColors.cobaltDeep,
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(child: Text(l10n.pclYouSave, style: style)),
          const SizedBox(width: AppSpacing.sm),
          Text(
            formatRequestCents(saved),
            key: const Key('request-you-save'),
            style: style,
          ),
        ],
      ),
    );
  }
}

/// Under an offer's total: the crossed-out normal total and what is saved.
class SavingNote extends StatelessWidget {
  const SavingNote({
    super.key,
    required this.clarity,
    required this.totalCents,
  });

  final Clarity? clarity;
  final int? totalCents;

  @override
  Widget build(BuildContext context) {
    final saved = clarity?.savedCents ?? 0;
    if (saved <= 0 || totalCents == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    const base = TextStyle(fontSize: 12, color: AppColors.muted);
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: formatRequestCents(totalCents! + saved),
            style: base.merge(_crossed),
          ),
          TextSpan(text: ' ${l10n.pclYouSave} '),
          TextSpan(
            text: formatRequestCents(saved),
            style: base.copyWith(
              fontWeight: FontWeight.w700,
              color: AppColors.cobaltDeep,
            ),
          ),
        ],
      ),
      style: base,
      textAlign: TextAlign.end,
    );
  }
}

/// Under a discounted price that holds only while everything is sent
/// (docs/DISCOUNT_FOR_EVERYTHING.md): "This price is for everything on your
/// list." Nothing otherwise.
class ForAllNote extends StatelessWidget {
  const ForAllNote({super.key, required this.clarity});

  final Clarity? clarity;

  @override
  Widget build(BuildContext context) {
    if (clarity == null || !clarity!.forAll || clarity!.savedCents <= 0) {
      return const SizedBox.shrink();
    }
    return Text(
      AppLocalizations.of(context)!.dfeForAllLine,
      key: const Key('for-all-note'),
      textAlign: TextAlign.end,
      style: const TextStyle(fontSize: 12, color: AppColors.muted),
    );
  }
}
