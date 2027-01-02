/// "Laawol handles it" (docs/LAAWOL_HANDLES.md §6-§7), super admins: every
/// request Laawol collects prices for, in four tabs, with the calls to make.
library;

import 'package:flutter/material.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/laawol_handles.dart';
import '../services/laawol_handles_admin.dart';
import '../services/package_codes.dart' show packagePhoneCallUri;
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../widgets/handled_countdown.dart' show openOutside;
import '../widgets/handled_result_card.dart' show handledTagText;
import '../widgets/package_request_widgets.dart';
import '../widgets/ship_mode_choice.dart' show RequestModeLabel;
import 'laawol_handles_detail_screen.dart';
import 'laawol_handles_settings_screen.dart';

/// What `/laawol-handles` carries: the request a push was about, '' for the
/// list.
class LaawolHandlesArguments {
  const LaawolHandlesArguments({this.askId = ''});

  final String askId;
}

String handledTabText(AppLocalizations l10n, HandledTab tab) => switch (tab) {
  HandledTab.needsCall => l10n.lhTabCall,
  HandledTab.ready => l10n.lhTabReady,
  HandledTab.waiting => l10n.lhTabWaiting,
  HandledTab.sent => l10n.lhTabSent,
};

/// "app, text" for what reached the customer; "" when nothing did.
String handledChannelsText(AppLocalizations l10n, HandledReach reach) => [
  if (reach.push) l10n.lhChannelApp,
  if (reach.sms) l10n.lhChannelText,
  if (reach.whatsapp) 'WhatsApp',
].join(', ');

/// "Call Keren" / "Call customer": a `tel:` on the admin's own phone.
class HandledCallButton extends StatelessWidget {
  const HandledCallButton({
    super.key,
    required this.label,
    required this.phone,
    this.openLink,
  });

  final String label;
  final String phone;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  Widget build(BuildContext context) {
    final uri = packagePhoneCallUri(phone);
    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)),
      onPressed: uri == null ? null : () => (openLink ?? openOutside)(uri),
      icon: const Icon(Icons.phone, size: 18),
      label: Text(label),
    );
  }
}

class LaawolHandlesAdminScreen extends StatefulWidget {
  const LaawolHandlesAdminScreen({super.key, this.api, this.openLink});

  final LaawolHandlesAdminApi? api;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<LaawolHandlesAdminScreen> createState() =>
      _LaawolHandlesAdminScreenState();
}

class _LaawolHandlesAdminScreenState extends State<LaawolHandlesAdminScreen> {
  late final LaawolHandlesAdminApi _api =
      widget.api ?? FirebaseLaawolHandlesAdminApi();

  List<HandledRow>? _rows;
  Object? _error;
  int _ticket = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final ticket = ++_ticket;
    setState(() => _error = null);
    try {
      // The api itself gives up after 30 seconds.
      final rows = await _api.list();
      if (!mounted || ticket != _ticket) return;
      setState(() => _rows = rows);
    } catch (error) {
      if (!mounted || ticket != _ticket) return;
      setState(() => _error = error);
    }
  }

  Future<void> _open(HandledRow row) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LaawolHandlesDetailScreen(
          askId: row.askId,
          api: _api,
          openLink: widget.openLink,
        ),
      ),
    );
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final rows = _rows;
    return DefaultTabController(
      length: HandledTab.values.length,
      child: Scaffold(
        backgroundColor: AppColors.cream,
        appBar: AppBar(
          title: Text(l10n.lhAdminTitle),
          actions: [
            IconButton(
              key: const Key('handled-settings'),
              icon: const Icon(Icons.settings_outlined),
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => LaawolHandlesSettingsScreen(api: _api),
                ),
              ),
            ),
          ],
          bottom: TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              for (final tab in HandledTab.values)
                Tab(
                  key: Key('handled-tab:${tab.wire}'),
                  text: rows == null
                      ? handledTabText(l10n, tab)
                      : '${handledTabText(l10n, tab)} '
                            '(${rowsOfTab(rows, tab).length})',
                ),
            ],
          ),
        ),
        body: rows == null
            ? Center(
                child: _error == null
                    ? const CircularProgressIndicator()
                    : RequestLoadFailed(
                        message: requestErrorText(l10n, _error!),
                        onRetry: _load,
                      ),
              )
            : TabBarView(
                children: [
                  for (final tab in HandledTab.values)
                    RefreshIndicator(
                      onRefresh: _load,
                      child: _list(l10n, rowsOfTab(rows, tab)),
                    ),
                ],
              ),
      ),
    );
  }

  Widget _list(AppLocalizations l10n, List<HandledRow> rows) => ListView(
    physics: const AlwaysScrollableScrollPhysics(),
    padding: const EdgeInsets.all(AppSpacing.lg),
    children: [
      if (rows.isEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 48),
          child: Text(
            l10n.lhEmpty,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted),
          ),
        ),
      for (final row in rows)
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: HandledRowCard(
              row: row,
              openLink: widget.openLink,
              onTap: () => _open(row),
            ),
          ),
        ),
    ],
  );
}

class HandledRowCard extends StatelessWidget {
  const HandledRowCard({
    super.key,
    required this.row,
    required this.onTap,
    this.openLink,
  });

  final HandledRow row;
  final VoidCallback onTap;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).languageCode;
    final deadline = row.deadline;
    final reach = row.reach;
    const small = TextStyle(fontSize: 13, color: AppColors.ink, height: 1.35);
    return InkWell(
      key: Key('handled-row:${row.askId}'),
      onTap: onTap,
      child: RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                RequestModeLabel(air: row.air, fontSize: 12),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    [
                      row.customerName,
                      if (row.destinationName.isNotEmpty)
                        localizedCountryNameById(
                          row.destinationId,
                          row.destinationName,
                          Localizations.localeOf(context),
                        ),
                    ].where((s) => s.isNotEmpty).join(' · '),
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              [
                row.code,
                handledTagText(l10n, row.priority),
                if (row.ready) l10n.lhReadyNow,
              ].where((s) => s.isNotEmpty).join(' · '),
              style: small,
            ),
            if (!row.sent && deadline != null)
              Text(
                row.extended
                    ? l10n.lhExtended(handledDateTimeText(deadline, locale))
                    : l10n.lhDeadline(handledDateTimeText(deadline, locale)),
                style: small,
              ),
            if (row.resultCents != null)
              Text(
                '${row.resultBusiness} · '
                '${formatRequestCents(row.resultCents!)}',
                style: small.copyWith(fontWeight: FontWeight.w700),
              ),
            if (row.chosen)
              Text(l10n.lhChosen, style: small.copyWith(color: AppColors.sage)),
            if (row.held)
              Text(l10n.lhHold, style: small.copyWith(color: AppColors.warn)),
            if (reach != null)
              Text(
                reach.reached
                    ? l10n.lhReachedBy(handledChannelsText(l10n, reach))
                    : l10n.lhNotReached,
                style: small.copyWith(
                  color: reach.reached ? AppColors.ink : AppColors.errorRed,
                ),
              ),
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                if (row.tab == HandledTab.needsCall ||
                    (reach != null && !reach.reached))
                  HandledCallButton(
                    key: Key('handled-call-customer:${row.askId}'),
                    label: l10n.cclCallCustomer,
                    phone: row.customerPhone,
                    openLink: openLink,
                  ),
                for (final call in row.companyCalls)
                  HandledCallButton(
                    key: Key('handled-call:${call.requestId}'),
                    label: l10n.lhCallCompany(call.businessName),
                    phone: call.phoneE164,
                    openLink: openLink,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
