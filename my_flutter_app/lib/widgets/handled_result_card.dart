/// The one price of a request Laawol handles (docs/LAAWOL_HANDLES.md §6):
/// why it was picked, the company, the price, how long it takes, Accept.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/arrive_by.dart';
import '../services/laawol_handles.dart';
import '../services/package_asks.dart';
import '../services/package_per_kg.dart' show perKgMoney;
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'package_ask_widgets.dart';
import 'package_request_widgets.dart';
import 'per_kg_widgets.dart';

String handledTagText(AppLocalizations l10n, HandlingPriority tag) =>
    switch (tag) {
      HandlingPriority.price => l10n.lhTagPrice,
      HandlingPriority.fast => l10n.lhTagFast,
      HandlingPriority.both => l10n.lhTagBoth,
    };

class HandledResultCard extends StatelessWidget {
  const HandledResultCard({
    super.key,
    required this.offer,
    required this.tag,
    required this.onAccept,
    this.neededBy,
  });

  final AskOffer offer;
  final HandlingPriority tag;

  /// Null while the price cannot be accepted.
  final VoidCallback? onAccept;
  final NeededBy? neededBy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final transit = offer.transit;
    final perKg = offer.perKg;
    final leftOut = askLeftOutText(l10n, offer);
    final declined = [
      for (final d in offer.declined)
        d.description.isNotEmpty
            ? d.description
            : requestPieceKindLabel(l10n, d.kind),
    ].join(', ');
    return Container(
      key: const Key('handled-result'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.cobalt, width: 1.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              key: const Key('handled-tag'),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              decoration: BoxDecoration(
                color: AppColors.mist,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                handledTagText(l10n, tag),
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w800,
                  color: AppColors.cobalt,
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            askOfferName(l10n, offer),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            perKg != null
                ? l10n.kgEach(perKgMoney(perKg.cents))
                : formatRequestCents(offer.totalCents ?? 0),
            key: const Key('handled-price'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 36,
              height: 1.15,
              fontWeight: FontWeight.w800,
              color: AppColors.cobaltDeep,
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
          if (perKg != null) PerKgOfferBlock(price: perKg),
          if (transit != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.lhArrivesAbout(transit.minDays, transit.maxDays),
              key: const Key('handled-arrives-about'),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 15, color: AppColors.ink),
            ),
          ],
          if (neededBy != null && offer.canMeet == CanMeet.yes) ...[
            const SizedBox(height: 4),
            Text(
              l10n.lhArrivesBy(
                displayDate(neededBy!.date, dateLocaleOf(context)),
              ),
              key: const Key('handled-arrives-by'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.sage,
              ),
            ),
          ],
          // A price that is not for everything always says so.
          for (final line in [
            if (leftOut.isNotEmpty) leftOut,
            if (offer.partial)
              l10n.rfxTakes(offer.takesCount, offer.takesOf, declined),
            if (offer.note.isNotEmpty) offer.note,
          ])
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                line,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  color: AppColors.ink,
                ),
              ),
            ),
          if (onAccept != null) ...[
            const SizedBox(height: AppSpacing.lg),
            RequestPrimaryButton(
              key: const Key('handled-accept'),
              label: l10n.lhAccept,
              onTap: onAccept,
            ),
          ],
        ],
      ),
    );
  }
}
