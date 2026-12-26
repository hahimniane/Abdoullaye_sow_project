import 'dart:async';

import 'package:flutter/material.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../models/guest_tracking_result.dart';
import '../services/guest_tracking_service.dart';
import '../services/package_requests.dart';
import '../services/to_us_route.dart';
import '../services/to_us_words.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_request_widgets.dart';
import 'to_us_widgets.dart';

/// The customer's page of a Guinea -> USA request (docs/GUINEA_TO_USA.md
/// §9.5; admin_web/src/components/to-us-estimate-block.tsx): flags, plane and
/// the business; the line from "Request sent" to "Picked up in New York" (or
/// "Mailed to you"); the drop-off photos; where it arrives, who pays and the
/// air price; where to bring it. Family in the USA who started it can send
/// the address on WhatsApp. Never Pay now.
class ToUsRequestBlock extends StatefulWidget {
  const ToUsRequestBlock({
    super.key,
    required this.request,
    required this.view,
    this.tracking,
    this.onOpenLink,
  });

  final PackageRequest request;
  final ToUsView view;

  /// Where a received package is; the public lookup when null.
  final GuestTrackingLookupService? tracking;
  final ToUsLinkOpener? onOpenLink;

  @override
  State<ToUsRequestBlock> createState() => _ToUsRequestBlockState();
}

class _ToUsRequestBlockState extends State<ToUsRequestBlock> {
  String _asked = '';
  GuestTrackingStage? _stage;
  List<String> _photos = const [];

  bool get _received => widget.request.status == requestStatusReceived;

  @override
  void initState() {
    super.initState();
    unawaited(_track());
  }

  @override
  void didUpdateWidget(ToUsRequestBlock old) {
    super.didUpdateWidget(old);
    unawaited(_track());
  }

  /// The package's stage and drop-off photos, from the lookup of its code.
  /// Never blocks the page: without an answer, the line stays on what the
  /// request itself says.
  Future<void> _track() async {
    final code = _received ? widget.request.trackingCode : '';
    if (code.isEmpty || code == _asked) return;
    _asked = code;
    try {
      final found = await (widget.tracking ?? FirebaseGuestTrackingService())
          .lookup(code)
          .timeout(const Duration(seconds: 10));
      final record = found.record;
      if (!mounted || record == null || code != _asked) return;
      setState(() {
        _stage = record.stage;
        _photos = record.dropoffPhotos;
      });
    } catch (_) {
      // The line stays on what the request says.
    }
  }

  static String _wire(GuestTrackingStage? stage) => switch (stage) {
    GuestTrackingStage.waitingContainer => 'waiting_container',
    GuestTrackingStage.booked => 'booked',
    GuestTrackingStage.inTransit => 'in_transit',
    GuestTrackingStage.arrived => 'arrived',
    GuestTrackingStage.delivered => 'delivered',
    _ => '',
  };

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final request = widget.request;
    final view = widget.view;
    final marks = toUsTimeline(received: _received, stage: _wire(_stage));
    final payer = view.payer == toUsReceiver
        ? request.receiverName.isEmpty
              ? l10n.toUsFormTheReceiver
              : request.receiverName
        : request.senderName.isEmpty
        ? l10n.toUsFormTheSender
        : request.senderName;
    final total = request.estimate == null ? null : request.totalCents;
    final office = view.dropoff.address.isNotEmpty;
    return Column(
      key: const Key('to-us-block'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: AppSpacing.md),
        RequestCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  ToUsFlag(view.originCode, size: 28),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: AppSpacing.sm),
                    child: Icon(
                      Icons.flight_takeoff,
                      size: 22,
                      color: AppColors.cobalt,
                    ),
                  ),
                  const ToUsFlag('US', size: 28),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Text(
                      view.companyHidden || request.businessName.isEmpty
                          ? l10n.toUsFormACompany
                          : request.businessName,
                      style: const TextStyle(
                        fontSize: 16,
                        height: 1.25,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              ToUsRouteBadge(view: view),
              const SizedBox(height: AppSpacing.md),
              for (final mark in marks) _mark(l10n, mark),
            ],
          ),
        ),
        RequestCard(
          color: AppColors.mist,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (view.arrival.city.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.place_outlined,
                        size: 22,
                        color: AppColors.cobalt,
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(
                        child: Text(
                          l10n.toUsFormArrives(view.arrival.city),
                          key: const Key('to-us-arrives'),
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              _fact('pays', l10n.toUsFormWhoPays, payer),
              if (view.mailed)
                _fact(
                  'mailing',
                  l10n.toUsFormMailing,
                  [
                    l10n.toUsFormMailingPayer,
                    if ((view.mailCents ?? 0) > 0)
                      formatRequestCents(view.mailCents!),
                  ].join(' '),
                ),
              _fact(
                'price',
                l10n.toUsFormAirPrice,
                total == null
                    ? l10n.toUsFormPriceComing
                    : formatRequestCents(total),
              ),
            ],
          ),
        ),
        if (request.isOpen && !_received && office)
          ToUsOfficeCard(
            title: l10n.toUsFormWhereToBring,
            dropoff: view.dropoff,
            originCity: view.originCity,
            onOpenLink: widget.onOpenLink,
          ),
        if (request.isOpen &&
            office &&
            view.startedBy == toUsReceiver &&
            !view.dropoffMessageSent)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: ToUsLinkButton(
              key: const Key('to-us-share'),
              primary: true,
              icon: Icons.chat_outlined,
              label: l10n.toUsFormShare,
              onTap: () => openToUsLinkOrSay(
                context,
                '${toUsWhatsAppLink('', toUsShareText(l10n, office: view.dropoff.label, address: view.dropoff.address, city: view.originCity, code: request.code))}',
                widget.onOpenLink,
              ),
            ),
          ),
        Text(
          l10n.toUsFormPayBusiness,
          key: const Key('to-us-pay-business'),
          style: const TextStyle(fontSize: 14, color: AppColors.muted),
        ),
      ],
    );
  }

  Widget _fact(String id, String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
        Text(
          value,
          key: Key('to-us-fact:$id'),
          style: const TextStyle(
            fontSize: 15.5,
            height: 1.3,
            fontWeight: FontWeight.w700,
            color: AppColors.ink,
          ),
        ),
      ],
    ),
  );

  Widget _mark(AppLocalizations l10n, ToUsMarkState mark) {
    final words = toUsMarkText(l10n, mark.mark, widget.view);
    final icon = mark.done
        ? Icons.check
        : switch (mark.mark) {
            ToUsMark.plane => Icons.flight,
            ToUsMark.arrived => Icons.place_outlined,
            ToUsMark.end when widget.view.mailed => Icons.mail_outline_rounded,
            _ => Icons.storefront_outlined,
          };
    return Semantics(
      key: Key('to-us-mark:${mark.mark.name}'),
      container: true,
      checked: mark.done,
      child: Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.md),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: mark.done ? AppColors.sage : AppColors.parchment,
                border: mark.done ? null : Border.all(color: AppColors.rule),
              ),
              child: Icon(
                icon,
                size: 18,
                color: mark.done ? Colors.white : AppColors.muted,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      words.label,
                      style: TextStyle(
                        fontSize: 15.5,
                        height: 1.3,
                        fontWeight: mark.current
                            ? FontWeight.w700
                            : FontWeight.w500,
                        color: mark.done ? AppColors.ink : AppColors.muted,
                      ),
                    ),
                    if (words.sub.isNotEmpty)
                      Text(
                        words.sub,
                        style: const TextStyle(
                          fontSize: 14,
                          color: AppColors.muted,
                        ),
                      ),
                    if (mark.mark == ToUsMark.office && _photos.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: AppSpacing.sm),
                        child: Wrap(
                          spacing: AppSpacing.sm,
                          runSpacing: AppSpacing.sm,
                          children: [
                            for (final url in _photos.take(6))
                              InkWell(
                                onTap: () => openToUsLinkOrSay(
                                  context,
                                  url,
                                  widget.onOpenLink,
                                ),
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(
                                    AppSpacing.radiusSm,
                                  ),
                                  child: Image.network(
                                    url,
                                    width: 64,
                                    height: 64,
                                    fit: BoxFit.cover,
                                    semanticLabel: l10n.toUsFormDropoffPhoto,
                                    errorBuilder: (_, _, _) => Container(
                                      width: 64,
                                      height: 64,
                                      color: AppColors.parchment,
                                      child: const Icon(
                                        Icons.image_not_supported_outlined,
                                        color: AppColors.muted,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Guinea → USA" with a plane, on a request's card and its page.
class ToUsRouteBadge extends StatelessWidget {
  const ToUsRouteBadge({super.key, this.view, this.originId = ''});

  final ToUsView? view;

  /// Without a view (a phone-account row): the start country's id.
  final String originId;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final id = view?.originId ?? originId;
    // Guinea in the reader's language; another country as the server says it.
    final name = localizedCountryNameById(
      id,
      view?.originName ?? id,
      Localizations.localeOf(context),
    );
    return RequestBadge(
      key: const Key('to-us-route'),
      icon: Icons.flight_takeoff,
      label: toUsRouteText(l10n, name),
    );
  }
}
