import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../models/guest_tracking_result.dart';
import '../services/phone_accounts.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'guest_tracking_lookup.dart'
    show guestTrackingServiceLabel, guestTrackingStageLabel;
import 'package_request_widgets.dart' show requestStatusLabel;
import 'to_us_request_block.dart' show ToUsRouteBadge;

/// A tracking stage in the tracking page's own words; a package request in
/// the request's.
String myShipmentStageText(AppLocalizations l10n, MyShipmentItem item) {
  if (item.isPackageRequest) {
    return requestStatusLabel(l10n, item.requestStatus, forCustomer: true);
  }
  // A parked car is Parked / Left / Cancelled, never "Booked".
  final parking = item.isParking ? _parkingStateText(l10n, item) : null;
  if (parking != null) return parking;
  final stage = item.stageValue;
  if (stage == null) return '';
  return guestTrackingStageLabel(
    l10n,
    item.serviceType ?? GuestTrackingServiceType.barrel,
    stage,
    air: item.air,
  );
}

String? _parkingStateText(AppLocalizations l10n, MyShipmentItem item) {
  return switch (item.parkingState) {
    'parked' => l10n.phaParkingStateParked,
    'left' => l10n.phaParkingStateLeft,
    'cancelled' => l10n.phaParkingStateCancelled,
    'voided' => l10n.phaParkingStateVoided,
    _ => null,
  };
}

/// The card's title: a parked car is the car ("2018 Toyota RAV4"); anything
/// else, its service.
String myShipmentServiceText(AppLocalizations l10n, MyShipmentItem item) {
  if (item.isPackageRequest) return l10n.phaServicePackageRequest;
  if (item.isParking && item.vehicleLabel.isNotEmpty) return item.vehicleLabel;
  final service = item.serviceType;
  return service == null
      ? l10n.guestTrackingServiceLabel
      : guestTrackingServiceLabel(l10n, service, air: item.air);
}

/// One phone-account record (a package, a request, a parked car) as a card:
/// shared by "My packages" and "My activity".
class MyShipmentCard extends StatelessWidget {
  const MyShipmentCard({
    super.key,
    required this.item,
    required this.reporting,
    required this.onNotMine,
    this.onRate,
    this.pointsOn = false,
    this.onOpen,
    this.showBusiness = false,
    this.showComing = false,
  });

  /// Names the business on the card (a flat list, where there is no
  /// business header above it).
  final bool showBusiness;

  /// Marks a receiver's row "Coming to you" (a flat list, where there is no
  /// section title above it).
  final bool showComing;

  /// Opens the rating; null when this card cannot be rated.
  final VoidCallback? onRate;

  /// Laawol points are on: the rate button says what it earns.
  final bool pointsOn;

  final MyShipmentItem item;
  final bool reporting;
  final VoidCallback onNotMine;

  /// Opens the record's tracking page; null when the card does not open one.
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final stage = myShipmentStageText(l10n, item);
    final created = item.createdAt;
    final updated = item.updatedAt;
    final muted = Theme.of(
      context,
    ).textTheme.bodySmall?.copyWith(color: AppColors.lightMuted, height: 1.35);
    final shipping = item.shipping;
    final radius = BorderRadius.circular(AppSpacing.radiusMd);
    final named = item.isParking && item.vehicleLabel.isNotEmpty;
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: radius,
        border: Border.all(color: AppColors.rule),
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          key: onOpen == null ? null : Key('my-package-open:${item.key}'),
          borderRadius: radius,
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        myShipmentServiceText(l10n, item),
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                    if (stage.isNotEmpty) ...[
                      const SizedBox(width: AppSpacing.sm),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.mist.withValues(alpha: 0.6),
                          borderRadius: BorderRadius.circular(
                            AppSpacing.radiusSm,
                          ),
                        ),
                        child: Text(
                          stage,
                          key: const Key('my-package-stage'),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppColors.cobaltDeep,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                if (showBusiness && item.businessName.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    item.businessName,
                    key: const Key('my-package-business'),
                    style: muted,
                  ),
                ],
                if (item.toUsOriginId.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  ToUsRouteBadge(originId: item.toUsOriginId),
                ],
                if (showComing && item.isReceiver) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.phaSectionComingToYou,
                    key: const Key('my-package-coming'),
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.cobalt,
                    ),
                  ),
                ],
                if (item.trackingCode.isNotEmpty && named) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.phaParkingLine(item.trackingCode),
                    key: const Key('my-package-parking-line'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.2,
                      color: AppColors.cobaltDeep,
                    ),
                  ),
                ] else if (item.trackingCode.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  SelectableText(
                    item.trackingCode,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.2,
                      color: AppColors.cobaltDeep,
                    ),
                  ),
                ],
                if (item.pieceCount > 0) ...[
                  const SizedBox(height: 4),
                  Text(l10n.pcsPieceCount(item.pieceCount), style: muted),
                ],
                if (item.parts.length > 1)
                  for (final part in item.parts)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        [
                          part.trackingCode,
                          if (part.stage != null)
                            guestTrackingStageLabel(
                              l10n,
                              item.serviceType ??
                                  GuestTrackingServiceType.container,
                              part.stage!,
                              air: item.air,
                            ),
                          if (part.pieceCount > 0)
                            l10n.pcsPieceCount(part.pieceCount),
                        ].join(' · '),
                        style: muted,
                      ),
                    ),
                if (shipping != null) ...[
                  const SizedBox(height: 4),
                  if (shipping.shippingLine.isNotEmpty)
                    Text(
                      '${l10n.guestTrackingShippingLine}: ${shipping.shippingLine}',
                      style: muted,
                    ),
                  if (shipping.containerNumber.isNotEmpty)
                    Text(
                      '${l10n.guestTrackingContainerNumber}: '
                      '${shipping.containerNumber}',
                      style: muted,
                    ),
                  if (shipping.bookingNumber.isNotEmpty)
                    Text(
                      '${l10n.guestTrackingBookingNumber}: ${shipping.bookingNumber}',
                      style: muted,
                    ),
                ],
                if (item.sentToSelf) ...[
                  const SizedBox(height: 4),
                  Text(l10n.phaSentToSelf, style: muted),
                ],
                if (onRate != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  OutlinedButton.icon(
                    key: ValueKey('my-package-rate:${item.key}'),
                    onPressed: onRate,
                    icon: const Icon(Icons.star_outline_rounded, size: 18),
                    label: Text(l10n.rateCompanyButton),
                  ),
                  if (pointsOn)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        l10n.rateCompanyPoints,
                        key: const Key('my-package-rate-points'),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: AppColors.cobalt,
                        ),
                      ),
                    ),
                ] else if (item.ratedCompany) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    key: const Key('my-package-rated'),
                    children: [
                      const Icon(
                        Icons.check_circle_outline,
                        size: 16,
                        color: AppColors.sage,
                      ),
                      const SizedBox(width: 6),
                      Text(l10n.rateCompanyDone, style: muted),
                    ],
                  ),
                ],
                const SizedBox(height: 4),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        [
                          if (created != null)
                            l10n.phaRecordedOn(displayDate(created, locale)),
                          if (updated != null &&
                              (created == null || updated.isAfter(created)))
                            l10n.phaUpdatedOn(displayDateTime(updated, locale)),
                        ].join(' · '),
                        style: muted,
                      ),
                    ),
                    if (reporting)
                      const Padding(
                        padding: EdgeInsets.all(AppSpacing.sm),
                        child: SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      )
                    else if (item.canReportNotMine)
                      TextButton(
                        key: ValueKey('my-package-not-mine:${item.key}'),
                        onPressed: onNotMine,
                        style: TextButton.styleFrom(
                          foregroundColor: AppColors.muted,
                          visualDensity: VisualDensity.compact,
                        ),
                        child: Text(l10n.phaNotMine),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
