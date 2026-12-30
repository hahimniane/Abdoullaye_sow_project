import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/business_card.dart' show cardPhoneDisplay;
import '../services/business_phone.dart';
import '../services/eastern_clock.dart' show easternWallAsLocal;
import '../services/laawol_calls.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/package_request_widgets.dart' show RequestPageHeader;
import '../widgets/whatsapp_widgets.dart' show WhatsAppVoicePlayer;
import 'laawol_call_screen.dart'
    show LaawolCallColors, LaawolCallsScope, LaawolSecondaryButton;

Future<bool> _openOutside(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// "Dec 30, 2026 · 3:22 PM" on the shop's (New York) clock, French form in
/// French.
String laawolCallWhen(int ms, String locale) {
  if (ms <= 0) return '';
  final wall = easternWallAsLocal(
    DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true),
  );
  return '${displayDate(wall, locale)} · ${displayTime(wall, locale)}';
}

/// Calls, business side (docs/LAAWOL_CALLS.md "Business screens"): every
/// call a customer made to this business through Laawol, newest first, 50
/// at a time. Missed calls in red with Call back; a voice message plays in
/// the row. Opened from Requests and from a call's push.
class BusinessCallsScreen extends StatefulWidget {
  const BusinessCallsScreen({
    super.key,
    required this.businessId,
    this.api,
    this.focusCallId = '',
    this.openLink,
  });

  final String businessId;
  final LaawolCallsApi? api;

  /// A call to mark (a push tap).
  final String focusCallId;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<BusinessCallsScreen> createState() => _BusinessCallsScreenState();
}

class _BusinessCallsScreenState extends State<BusinessCallsScreen> {
  LaawolCallsApi get _api => widget.api ?? LaawolCallsScope.apiOf(context);

  List<LaawolCallRow> _rows = const [];
  String _cursor = '';
  bool _loaded = false;
  bool _failed = false;
  bool _loadingMore = false;
  int _ticket = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_load());
    });
  }

  Future<void> _load() async {
    final ticket = ++_ticket;
    try {
      final page = await _api
          .list(businessId: widget.businessId)
          .timeout(const Duration(seconds: 25));
      if (!mounted || ticket != _ticket) return;
      setState(() {
        _rows = page.calls;
        _cursor = page.nextCursor;
        _loaded = true;
        _failed = false;
      });
    } catch (_) {
      if (!mounted || ticket != _ticket) return;
      setState(() {
        _loaded = true;
        _failed = _rows.isEmpty;
      });
    }
  }

  Future<void> _more() async {
    if (_loadingMore || _cursor.isEmpty) return;
    final ticket = _ticket;
    setState(() => _loadingMore = true);
    try {
      final page = await _api
          .list(businessId: widget.businessId, cursor: _cursor)
          .timeout(const Duration(seconds: 25));
      if (!mounted || ticket != _ticket) return;
      final seen = {for (final r in _rows) r.callId};
      setState(() {
        _rows = [
          ..._rows,
          for (final r in page.calls)
            if (!seen.contains(r.callId)) r,
        ];
        _cursor = page.nextCursor;
      });
    } catch (_) {
      if (mounted) {
        showErrorSnackBar(context, AppLocalizations.of(context)!.prqErrGeneric);
      }
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  Future<void> _open(Uri uri) async {
    final l10n = AppLocalizations.of(context)!;
    var opened = false;
    try {
      opened =
          await (widget.openLink ??
              LaawolCallsScope.maybeOf(context)?.openLink ??
              _openOutside)(uri);
    } catch (_) {
      opened = false;
    }
    if (!opened && mounted) showErrorSnackBar(context, l10n.pkgCouldNotOpenApp);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final shown = [
      for (final r in _rows)
        if (r.reachedBusiness) r,
    ];
    Widget body;
    if (!_loaded) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_failed) {
      body = Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.prqErrGeneric,
                key: const Key('calls-load-failed'),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.md),
              OutlinedButton(
                key: const Key('calls-retry'),
                onPressed: () {
                  setState(() {
                    _loaded = false;
                    _failed = false;
                  });
                  unawaited(_load());
                },
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(120, 48),
                ),
                child: Text(l10n.prqRetry),
              ),
            ],
          ),
        ),
      );
    } else if (shown.isEmpty) {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            const SizedBox(height: 48),
            const Icon(
              Icons.phone_in_talk_outlined,
              size: 40,
              color: AppColors.muted,
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              l10n.lwcNoCalls,
              key: const Key('calls-empty'),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 15, color: AppColors.muted),
            ),
          ],
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView.builder(
          key: const Key('calls-list'),
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(AppSpacing.md),
          itemCount: shown.length + (_cursor.isEmpty ? 0 : 1),
          itemBuilder: (context, i) {
            if (i == shown.length) {
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                child: Center(
                  child: OutlinedButton(
                    key: const Key('calls-more'),
                    onPressed: _loadingMore ? null : _more,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(160, 48),
                    ),
                    child: _loadingMore
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text(l10n.purchaseLoadMore),
                  ),
                ),
              );
            }
            final row = shown[i];
            return BusinessCallRow(
              key: ValueKey('call-row:${row.callId}'),
              row: row,
              focused: row.callId == widget.focusCallId,
              onOpen: _open,
            );
          },
        ),
      );
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(title: l10n.lwcCallsTitle),
          Expanded(child: body),
        ],
      ),
    );
  }
}

/// One call: who, the outcome pill, number, country and time, "Found you
/// on Laawol", Call back and WhatsApp, and the voice message when there is
/// one.
class BusinessCallRow extends StatelessWidget {
  const BusinessCallRow({
    super.key,
    required this.row,
    required this.onOpen,
    this.focused = false,
  });

  final LaawolCallRow row;
  final Future<void> Function(Uri uri) onOpen;
  final bool focused;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final id = row.callId;
    final number = BusinessPhone.of(
      row.customerPhone,
      e164: row.customerPhoneE164,
    );
    final shownPhone = row.customerPhone.isNotEmpty
        ? (cardPhoneDisplay(row.customerPhone).isEmpty
              ? row.customerPhone
              : cardPhoneDisplay(row.customerPhone))
        : (number?.display ?? '');
    final details = [
      if (shownPhone.isNotEmpty) shownPhone,
      if (row.customerCountry.isNotEmpty) row.customerCountry,
    ].join(' · ');
    final when = laawolCallWhen(row.createdAtMs, locale);
    final answered = row.answered;
    final pillColor = answered ? AppColors.sage : AppColors.errorRed;
    final whatsApp = number?.whatsApp;
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(
          color: focused ? LaawolCallColors.teal : AppColors.hairline,
          width: focused ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  row.customerName,
                  key: Key('call-name:$id'),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppColors.ink,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Container(
                key: Key('call-pill:$id'),
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: pillColor.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  answered
                      ? l10n.lwcMinutes(laawolCallMinutes(row.seconds))
                      : l10n.lwcMissed,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: pillColor,
                  ),
                ),
              ),
            ],
          ),
          if (details.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              details,
              key: Key('call-details:$id'),
              style: const TextStyle(fontSize: 14, color: AppColors.ink),
            ),
          ],
          if (when.isNotEmpty)
            Text(
              when,
              key: Key('call-when:$id'),
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          const SizedBox(height: 4),
          Text(
            l10n.lwcFoundYou,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: LaawolCallColors.teal,
            ),
          ),
          if (row.voiceMessageUrl.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.lwcVoiceMessage,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            WhatsAppVoicePlayer(
              key: Key('call-voice:$id'),
              url: row.voiceMessageUrl,
              color: LaawolCallColors.tealDeep,
            ),
          ],
          if (number != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                LaawolSecondaryButton(
                  key: Key('call-back:$id'),
                  icon: Icons.call_outlined,
                  label: l10n.lwcCallBack,
                  height: 44,
                  onTap: () => unawaited(onOpen(number.call)),
                ),
                if (whatsApp != null)
                  LaawolSecondaryButton(
                    key: Key('call-whatsapp:$id'),
                    icon: Icons.chat_outlined,
                    label: l10n.pkgWhatsApp,
                    height: 44,
                    onTap: () => unawaited(onOpen(whatsApp)),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
