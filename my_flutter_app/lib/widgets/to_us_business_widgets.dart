import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/package_form_start.dart' show startCountryFlag;
import '../services/package_request_service.dart' show RequestFailure;
import '../services/package_requests.dart';
import '../services/to_us_business.dart';
import '../services/to_us_business_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import 'app_snackbars.dart';
import 'package_request_widgets.dart';
import 'price_route_fields.dart' show priceListReasonText;

/// "Guinea → USA" / "Guinée → USA".
String toUsBizRouteText(BuildContext context, String originId, String name) =>
    AppLocalizations.of(context)!.toUsBizRoute(
      localizedCountryNameById(
        originId,
        name.isEmpty ? '?' : name,
        Localizations.localeOf(context),
      ),
    );

/// A refusal code of this route in our words, or null when it is not one.
String? toUsBizReasonText(AppLocalizations l10n, String code) => switch (code) {
  'dropoff_address_required' => l10n.toUsBizErrAddress,
  'dropoff_phone_invalid' => l10n.toUsBizErrPhone,
  'arrival_city_required' => l10n.toUsBizErrCity,
  'arrival_state_invalid' => l10n.toUsBizErrState,
  'handover_invalid' => l10n.toUsBizErrHandover,
  'mail_price_invalid' => l10n.toUsBizErrMailPrice,
  'not_to_us' => l10n.toUsBizErrNotToUs,
  _ => null,
};

/// Any refusal of the route's two saves: its own codes, then the price
/// list's, then every request screen's.
String toUsBizRefusalText(
  AppLocalizations l10n,
  RequestRefusal refusal, [
  String unit = 'lb',
]) {
  for (final code in refusal.reasons) {
    final text =
        toUsBizReasonText(l10n, code) ?? priceListReasonText(l10n, code, unit);
    if (text != null) return text;
  }
  return requestRefusalText(l10n, refusal);
}

/// The route as a pill: flag, words, flag, plane.
class ToUsBizRoutePill extends StatelessWidget {
  const ToUsBizRoutePill({super.key, required this.id, required this.name});

  final String id;
  final String name;

  @override
  Widget build(BuildContext context) {
    final from = startCountryFlag(id, name);
    final to = startCountryFlag('united-states', 'United States');
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: AppColors.mist,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (from.isNotEmpty) ExcludeSemantics(child: Text(from)),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              toUsBizRouteText(context, id, name),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
          ),
          const SizedBox(width: 6),
          if (to.isNotEmpty) ExcludeSemantics(child: Text(to)),
          const SizedBox(width: 6),
          const Icon(Icons.flight, size: 16, color: AppColors.cobaltDeep),
        ],
      ),
    );
  }
}

/// A request's own lines on a staff card (docs/GUINEA_TO_USA.md section 9.3):
/// the route badge, who started it, who pays, where the receiver lives, and
/// the hand-over once decided. Nothing on any other request.
class ToUsBizCardLines extends StatelessWidget {
  const ToUsBizCardLines({super.key, required this.request});

  final PackageRequest request;

  @override
  Widget build(BuildContext context) {
    final view = request.toUsBiz;
    if (view == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final mail = view.handover.mode == toUsBizMail;
    final saved = switch (view.handover.mode) {
      toUsBizPickup => l10n.toUsBizPickUpIn(view.arrivalCity),
      toUsBizMail => [
        l10n.toUsBizMailItOn,
        if (view.handover.mailCents != null)
          formatRequestCents(view.handover.mailCents!),
      ].join(' · '),
      _ => '',
    };
    const line = TextStyle(fontSize: 13, height: 1.35, color: AppColors.muted);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              RequestBadge(
                key: const Key('to-us-biz-badge'),
                icon: Icons.flight,
                label: toUsBizRouteText(
                  context,
                  view.originId,
                  view.originName,
                ),
              ),
              if (view.livesFar && view.arrivalCity.isNotEmpty)
                RequestBadge(
                  key: const Key('to-us-biz-far'),
                  icon: Icons.place_outlined,
                  label: l10n.toUsBizLivesFar(view.arrivalCity),
                  color: AppColors.warn,
                ),
              if (view.handover.mode == toUsBizUndecided &&
                  view.wish == toUsBizMail)
                RequestBadge(
                  key: const Key('to-us-biz-asked-mail'),
                  icon: Icons.mail_outline,
                  label: l10n.toUsBizAskedMail,
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            [
              view.receiverStarted
                  ? l10n.toUsBizStartedByReceiver
                  : l10n.toUsBizStartedBySender,
              view.receiverPays
                  ? l10n.toUsBizPaysReceiver
                  : l10n.toUsBizPaysSender,
            ].join(' · '),
            style: line,
          ),
          if (view.receiverCity.isNotEmpty)
            Text(l10n.toUsBizLivesIn(view.receiverPlace), style: line),
          if (saved.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Row(
                children: [
                  Icon(
                    mail ? Icons.local_shipping_outlined : Icons.place_outlined,
                    size: 15,
                    color: AppColors.cobaltDeep,
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      saved,
                      key: const Key('to-us-biz-handover-saved'),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Opens a WhatsApp link in the phone's own WhatsApp.
Future<bool> openToUsWhatsApp(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// Staff decide how this package reaches its receiver: picked up in the
/// arrival city, or mailed on (the receiver pays; the price can come later).
/// While Laawol sends no drop-off message, staff share the office address
/// with the sender on their own WhatsApp. Nothing on any other request.
class ToUsBizStaffCard extends StatelessWidget {
  const ToUsBizStaffCard({
    super.key,
    required this.businessId,
    required this.request,
    this.service = const FirebaseToUsBusinessService(),
    this.openLink = openToUsWhatsApp,
  });

  final String businessId;
  final PackageRequest request;
  final ToUsBusinessService service;
  final Future<bool> Function(Uri uri) openLink;

  @override
  Widget build(BuildContext context) {
    final view = request.toUsBiz;
    if (view == null) return const SizedBox.shrink();
    return _StaffCard(
      // A choice saved by someone else starts the editor afresh.
      key: ValueKey('to-us-biz:${request.id}:${view.handover.atMs}'),
      businessId: businessId,
      request: request,
      view: view,
      service: service,
      openLink: openLink,
    );
  }
}

class _StaffCard extends StatefulWidget {
  const _StaffCard({
    super.key,
    required this.businessId,
    required this.request,
    required this.view,
    required this.service,
    required this.openLink,
  });

  final String businessId;
  final PackageRequest request;
  final ToUsBizRequest view;
  final ToUsBusinessService service;
  final Future<bool> Function(Uri uri) openLink;

  @override
  State<_StaffCard> createState() => _StaffCardState();
}

class _StaffCardState extends State<_StaffCard> {
  late ToUsBizHandoverDraft _draft = ToUsBizHandoverDraft.of(
    widget.view.handover,
    wish: widget.view.wish,
  );
  late final _price = TextEditingController(text: _draft.mailPrice);
  bool _busy = false;
  String _error = '';

  /// The server refuses a request that ended without a delivery.
  bool get _enabled =>
      !_busy &&
      (widget.request.isOpen || widget.request.status == requestStatusReceived);

  @override
  void dispose() {
    _price.dispose();
    super.dispose();
  }

  void _choose(String mode) {
    if (mode == _draft.mode) return;
    AppHaptics.selection();
    _price.clear();
    setState(() {
      _draft = ToUsBizHandoverDraft(mode: mode);
      _error = '';
    });
  }

  Future<void> _save() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final (:payload, :error) = toUsBizHandoverPayload(
      businessId: widget.businessId,
      requestId: widget.request.id,
      draft: _draft,
    );
    if (payload == null) {
      AppHaptics.refuse();
      setState(
        () => _error = toUsBizReasonText(l10n, error) ?? l10n.prqErrGeneric,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.service.saveHandover(payload);
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.toUsBizSaved);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = toUsBizRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _share() async {
    final l10n = AppLocalizations.of(context)!;
    final request = widget.request;
    final link = toUsBizWhatsAppLink(
      // A number still hidden is never put in a link.
      request.contactSealed ? '' : request.senderPhone,
      toUsBizShareText(
        office: widget.view.officeLabel,
        address: widget.view.officeAddress,
        code: request.code,
        french: l10n.localeName.startsWith('fr'),
      ),
    );
    var opened = false;
    try {
      opened = await widget.openLink(link);
    } catch (_) {}
    if (!opened && mounted) showErrorSnackBar(context, l10n.pkgCouldNotOpenApp);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final request = widget.request;
    final view = widget.view;
    final city = view.arrivalCity;
    final air = request.totalCents ?? 0;
    const strong = TextStyle(
      fontSize: 15,
      fontWeight: FontWeight.w700,
      color: AppColors.ink,
    );
    const plain = TextStyle(fontSize: 14, height: 1.35, color: AppColors.ink);
    final dirty = _draft.differsFrom(view.handover);
    return RequestCard(
      key: const Key('to-us-biz-staff'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              ToUsBizRoutePill(id: view.originId, name: view.originName),
              Text(request.code, style: strong),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            view.receiverStarted
                ? l10n.toUsBizStartedByReceiver
                : l10n.toUsBizStartedBySender,
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
          const SizedBox(height: AppSpacing.sm),
          _Facts(
            label: l10n.toUsBizReceiver,
            children: [
              Text(request.receiverName, style: strong),
              if (view.receiverAddress.isNotEmpty)
                Text(view.receiverAddress, style: plain),
              if (view.livesFar && city.isNotEmpty)
                Text(
                  l10n.toUsBizLivesFar(city),
                  style: plain.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.warn,
                  ),
                ),
              if (view.wish.isNotEmpty)
                Text(
                  view.wish == toUsBizMail
                      ? l10n.toUsBizAskedMail
                      : l10n.toUsBizAskedPickup(city),
                  key: const Key('to-us-biz-wish'),
                  style: plain.copyWith(fontWeight: FontWeight.w700),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          _Facts(
            label: l10n.toUsBizWhoPays,
            children: [
              Text(
                view.receiverPays ? request.receiverName : request.senderName,
                key: const Key('to-us-biz-payer'),
                style: strong,
              ),
              Text(
                view.receiverPays
                    ? l10n.toUsBizReceiverUsa
                    : l10n.toUsBizSenderGuinea,
                style: plain,
              ),
              Text(
                '${l10n.toUsBizAirPrice} · '
                '${air > 0 ? formatRequestCents(air) : l10n.toUsBizPriceComing}',
                style: plain.copyWith(fontWeight: FontWeight.w700),
              ),
              if (_draft.mode == toUsBizMail)
                Text(l10n.toUsBizReceiverPaysMailing, style: plain),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          Text(l10n.toUsBizAfterArrival(city), style: strong),
          const SizedBox(height: AppSpacing.sm),
          _Choice(
            key: const Key('to-us-biz-pickup'),
            icon: Icons.storefront_outlined,
            label: l10n.toUsBizPickUpIn(city),
            selected: _draft.mode == toUsBizPickup,
            onTap: _enabled ? () => _choose(toUsBizPickup) : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          _Choice(
            key: const Key('to-us-biz-mail'),
            icon: Icons.mail_outline,
            label: l10n.toUsBizMailItOn,
            selected: _draft.mode == toUsBizMail,
            onTap: _enabled ? () => _choose(toUsBizMail) : null,
          ),
          if (_draft.mode == toUsBizMail) ...[
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('to-us-biz-mail-price'),
              controller: _price,
              enabled: _enabled,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
                LengthLimitingTextInputFormatter(10),
              ],
              onChanged: (text) => setState(() {
                _draft = ToUsBizHandoverDraft(
                  mode: toUsBizMail,
                  mailPrice: text,
                );
                _error = '';
              }),
              decoration: InputDecoration(
                labelText: l10n.toUsBizMailPrice,
                prefixText: r'$ ',
                helperText: l10n.toUsBizMailPriceNote,
                helperMaxLines: 2,
              ),
            ),
          ],
          if (_error.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              _error,
              key: const Key('to-us-biz-error'),
              style: const TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
          ],
          if (_busy || _enabled && dirty) ...[
            const SizedBox(height: AppSpacing.md),
            RequestPrimaryButton(
              key: const Key('to-us-biz-save'),
              label: l10n.save,
              busyLabel: l10n.prqSaving,
              busy: _busy,
              onTap: _save,
            ),
          ],
          if (view.mustTellSender) ...[
            const Divider(height: AppSpacing.xl),
            Text(
              l10n.toUsBizTellWhere(
                request.senderName.isEmpty
                    ? l10n.toUsBizTheSender
                    : request.senderName,
              ),
              key: const Key('to-us-biz-tell'),
              style: strong,
            ),
            const SizedBox(height: 2),
            Text(
              {
                view.officeLabel,
                view.officeAddress,
              }.where((part) => part.isNotEmpty).join(', '),
              style: plain,
            ),
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton.icon(
              key: const Key('to-us-biz-share'),
              style: OutlinedButton.styleFrom(minimumSize: const Size(44, 48)),
              onPressed: _share,
              icon: const Icon(Icons.chat_outlined, size: 18),
              label: Text(l10n.toUsBizShare, textAlign: TextAlign.center),
            ),
          ],
        ],
      ),
    );
  }
}

/// A tinted block: a small title over its lines.
class _Facts extends StatelessWidget {
  const _Facts({required this.label, required this.children});

  final String label;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(AppSpacing.lg),
    decoration: BoxDecoration(
      color: AppColors.mist,
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
        const SizedBox(height: 2),
        ...children,
      ],
    ),
  );
}

/// One hand-over choice: picture, words, a dot when picked.
class _Choice extends StatelessWidget {
  const _Choice({
    super.key,
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    inMutuallyExclusiveGroup: true,
    checked: selected,
    enabled: onTap != null,
    child: Material(
      color: AppColors.paper,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        side: BorderSide(
          color: selected ? AppColors.cobaltDeep : AppColors.rule,
          width: selected ? 2 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 52),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.lg,
              vertical: AppSpacing.md,
            ),
            child: Row(
              children: [
                Icon(icon, size: 20, color: AppColors.cobaltDeep),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(
                    label,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                Icon(
                  selected
                      ? Icons.radio_button_checked
                      : Icons.radio_button_unchecked,
                  size: 22,
                  color: selected ? AppColors.cobaltDeep : AppColors.muted,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
