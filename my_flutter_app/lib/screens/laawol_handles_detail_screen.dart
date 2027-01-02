/// One request Laawol handles, for a super admin (docs/LAAWOL_HANDLES.md
/// §6): the customer, each company's final price, the winner and why, and
/// Send / Hold / Customer agreed on the phone.
library;

import 'package:flutter/material.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/arrive_by.dart' show CanMeet;
import '../services/laawol_handles.dart';
import '../services/laawol_handles_admin.dart';
import '../services/package_request_service.dart' show RequestFailure;
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/handled_result_card.dart' show handledTagText;
import '../widgets/package_request_widgets.dart';
import '../widgets/ship_mode_choice.dart' show RequestModeLabel;
import 'laawol_handles_admin_screen.dart';

/// "Cheapest of 3", "7 days sooner for 8% more", ...
String handledWhyText(
  AppLocalizations l10n,
  HandledWhy why,
  String locale,
) {
  final date = parseDayKey(why.date);
  return switch (why.code) {
    'cheapest' => l10n.lhWhyCheapest(why.of),
    'fastest' => l10n.lhTagFast,
    'faster_for_more' => l10n.lhWhyFaster(why.days, why.percent),
    'only_price' => l10n.lhWhyOnly,
    'meets_date' =>
      date == null ? '' : l10n.lhWhyMeets(displayDate(date, locale)),
    _ => '',
  };
}

class LaawolHandlesDetailScreen extends StatefulWidget {
  const LaawolHandlesDetailScreen({
    super.key,
    required this.askId,
    this.api,
    this.openLink,
  });

  final String askId;
  final LaawolHandlesAdminApi? api;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<LaawolHandlesDetailScreen> createState() =>
      _LaawolHandlesDetailScreenState();
}

class _LaawolHandlesDetailScreenState
    extends State<LaawolHandlesDetailScreen> {
  late final LaawolHandlesAdminApi _api =
      widget.api ?? FirebaseLaawolHandlesAdminApi();

  HandledDetail? _detail;
  Object? _error;
  String _busy = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final detail = await _api.detail(widget.askId);
      if (!mounted) return;
      setState(() => _detail = detail);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error);
    }
  }

  /// One action at a time; the page is read again after.
  Future<void> _run(String busy, Future<void> Function() action) async {
    if (_busy.isNotEmpty) return;
    final l10n = AppLocalizations.of(context)!;
    setState(() => _busy = busy);
    try {
      await action();
      if (!mounted) return;
      AppHaptics.commit();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, l10n.prqErrGeneric);
    }
    if (!mounted) return;
    setState(() => _busy = '');
    await _load();
  }

  Future<void> _agreed(HandledCompany company) async {
    final l10n = AppLocalizations.of(context)!;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.lhAgreed),
        content: Text(l10n.lhAgreedConfirm(company.businessName)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            key: const Key('handled-agreed-confirm'),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.lhAgreed),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    await _run(
      'agreed',
      () => _api.agreed(widget.askId, company.requestId),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final detail = _detail;
    return Scaffold(
      backgroundColor: AppColors.cream,
      appBar: AppBar(title: Text(detail?.row.code ?? l10n.lhAdminTitle)),
      body: detail == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : RequestLoadFailed(
                      message: requestErrorText(l10n, _error!),
                      onRetry: _load,
                    ),
            )
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                key: const Key('handled-detail'),
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(AppSpacing.lg),
                children: [
                  for (final child in _body(l10n, detail))
                    Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 720),
                        child: SizedBox(width: double.infinity, child: child),
                      ),
                    ),
                ],
              ),
            ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, HandledDetail d) {
    final row = d.row;
    final locale = Localizations.localeOf(context).languageCode;
    final result = d.companies
        .where((c) => c.requestId == d.resultRequestId)
        .firstOrNull;
    final reach = row.reach;
    final why = d.why;
    const small = TextStyle(fontSize: 13.5, height: 1.4, color: AppColors.ink);
    return [
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                RequestModeLabel(air: row.air),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    localizedCountryNameById(
                      row.destinationId,
                      row.destinationName,
                      Localizations.localeOf(context),
                    ),
                    style: small.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              '${row.customerName} · ${row.customerPhone}',
              style: small.copyWith(fontWeight: FontWeight.w700),
            ),
            if (d.receiverName.isNotEmpty)
              Text('${d.receiverName} · ${d.receiverPhone}', style: small),
            Text(
              '${l10n.lhPriority}: ${handledTagText(l10n, row.priority)}'
              '${row.ready ? ' · ${l10n.lhReadyNow}' : ''}',
              style: small,
            ),
            if (d.pieces.isNotEmpty)
              Text(
                requestPiecesSummary(
                  l10n,
                  countPieceKinds(d.pieces.map((p) => p.kind)),
                ),
                style: small,
              ),
            if (d.neededBy != null)
              Text(
                l10n.lhWhyMeets(displayDate(d.neededBy!.date, locale)),
                style: small,
              ),
            if (d.pickupAddress.isNotEmpty)
              Text(d.pickupAddress, style: small),
            if (row.deadline case final deadline?)
              Text(
                row.extended
                    ? l10n.lhExtended(handledDateTimeText(deadline, locale))
                    : l10n.lhDeadline(handledDateTimeText(deadline, locale)),
                style: small,
              ),
            const SizedBox(height: AppSpacing.sm),
            HandledCallButton(
              key: const Key('handled-call-customer'),
              label: l10n.cclCallCustomer,
              phone: row.customerPhone,
              openLink: widget.openLink,
            ),
          ],
        ),
      ),
      if (row.tab == HandledTab.needsCall && row.extended)
        RequestBanner(
          text: l10n.lhNoPriceCall,
          icon: Icons.phone_in_talk,
          color: AppColors.errorRed,
        ),
      for (final company in d.companies) _companyCard(l10n, company, row),
      if (result != null) ...[
        RequestCard(
          key: const Key('handled-winner'),
          color: AppColors.mist,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${result.businessName} · '
                '${formatRequestCents(result.totalCents ?? 0)}',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: AppColors.ink,
                ),
              ),
              if (why != null)
                Text(
                  handledWhyText(l10n, why, locale),
                  key: const Key('handled-why'),
                  style: small,
                ),
            ],
          ),
        ),
      ],
      if (row.sent && row.sentAt != null)
        Text(
          row.sentAuto
              ? l10n.lhSentAuto(handledDateTimeText(row.sentAt!, locale))
              : l10n.lhSentBy(
                  d.sentByName,
                  handledDateTimeText(row.sentAt!, locale),
                ),
          style: small,
        ),
      if (d.agreedAt case final at?)
        Text(
          l10n.lhAgreedBy(d.agreedByName, handledDateTimeText(at, locale)),
          style: small,
        ),
      if (reach != null)
        Text(
          reach.reached
              ? l10n.lhReachedBy(handledChannelsText(l10n, reach))
              : l10n.lhNotReached,
          style: small.copyWith(
            color: reach.reached ? AppColors.ink : AppColors.errorRed,
          ),
        ),
      if (row.held && d.heldByName.isNotEmpty)
        Text(l10n.lhHeldBy(d.heldByName), style: small),
      if (!row.sent && !row.chosen) ...[
        const SizedBox(height: AppSpacing.md),
        RequestPrimaryButton(
          key: const Key('handled-send'),
          label: l10n.lhSend,
          busy: _busy == 'send',
          onTap: result != null && _busy.isEmpty
              ? () => _run('send', () async {
                  await _api.send(widget.askId);
                })
              : null,
        ),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton(
          key: const Key('handled-hold'),
          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48)),
          onPressed: _busy.isEmpty
              ? () => _run(
                  'hold',
                  () => _api.hold(widget.askId, !row.held),
                )
              : null,
          child: Text(row.held ? l10n.lhRelease : l10n.lhHold),
        ),
      ],
    ];
  }

  Widget _companyCard(
    AppLocalizations l10n,
    HandledCompany c,
    HandledRow row,
  ) {
    const small = TextStyle(fontSize: 13.5, height: 1.4, color: AppColors.ink);
    final state = switch (c.state) {
      'declined' => l10n.lhDeclined,
      'no_answer' => l10n.lhNoAnswer,
      'waiting' => l10n.lhNoPriceYet,
      _ => '',
    };
    final best = !c.bestAsked
        ? ''
        : switch (c.bestAnswer) {
            'lowered' => l10n.lhLowered(
              formatRequestCents(c.bestPriceCents ?? c.totalCents ?? 0),
            ),
            'best' => l10n.lhKept(
              formatRequestCents(c.bestPriceCents ?? c.totalCents ?? 0),
            ),
            _ => c.state == 'priced' ? l10n.lhBestUnanswered : '',
          };
    final transit = c.transit;
    return RequestCard(
      key: Key('handled-company:${c.requestId}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  c.businessName,
                  style: small.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              if (c.totalCents != null)
                Text(
                  formatRequestCents(c.totalCents!),
                  style: small.copyWith(fontWeight: FontWeight.w800),
                ),
            ],
          ),
          for (final line in [state, best])
            if (line.isNotEmpty) Text(line, style: small),
          if (transit != null)
            Text(
              l10n.lhArrivesAbout(transit.minDays, transit.maxDays),
              style: small,
            ),
          if (c.canMeet == CanMeet.yes && _detail?.neededBy != null)
            Text(
              l10n.lhWhyMeets(
                displayDate(
                  _detail!.neededBy!.date,
                  Localizations.localeOf(context).languageCode,
                ),
              ),
              style: small.copyWith(color: AppColors.sage),
            ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              HandledCallButton(
                label: l10n.lhCallCompany(c.businessName),
                phone: c.phoneE164,
                openLink: widget.openLink,
              ),
              if (c.hasFinalPrice && !row.chosen)
                OutlinedButton(
                  key: Key('handled-agreed:${c.requestId}'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                  ),
                  onPressed: _busy.isEmpty ? () => _agreed(c) : null,
                  child: Text(l10n.lhAgreed),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
