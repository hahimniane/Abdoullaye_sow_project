import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../screens/business_requests_screen.dart'
    show BusinessRequestsArguments;
import '../screens/containers_screen.dart' show containerPiecesSummary;
import '../services/package_request_feed.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../services/waiting_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'ship_mode_choice.dart' show RequestModeLabel;

/// Waiting requests on the business home (docs/WAITING_REQUESTS.md, owner
/// 2026-12-06): a red bar while any request waits for the business's price,
/// and a pop-up each time the app opens or comes back. "Later" hides the
/// pop-up until then, or until a request arrives that was not there.
///
/// Shown only to whoever may open Requests (the caller checks
/// `hasContainersAccess`).
class WaitingRequestsReminder extends StatefulWidget {
  const WaitingRequestsReminder({
    super.key,
    required this.businessId,
    this.service,
    this.clock,
    this.onOpen,
  });

  final String businessId;

  /// Tests give a fake; Firestore otherwise.
  final PackageRequestService? service;

  /// Now; tests give a fixed time.
  final DateTime Function()? clock;

  /// Opens one request; Requests on that request when null.
  final void Function(BuildContext context, String requestId)? onOpen;

  /// The ids "Later" was pressed on, for this run of the app: cleared when
  /// the app comes back from the background, so the pop-up shows again.
  static Set<String>? _dismissed;

  @visibleForTesting
  static void resetForTest() => _dismissed = null;

  @override
  State<WaitingRequestsReminder> createState() =>
      _WaitingRequestsReminderState();
}

class _WaitingRequestsReminderState extends State<WaitingRequestsReminder>
    with WidgetsBindingObserver {
  late final PackageRequestFeed _feed = PackageRequestFeed(
    widget.businessId,
    service: widget.service ?? FirebasePackageRequestService(),
  );
  Timer? _tick;
  bool _popupOpen = false;

  DateTime get _now => (widget.clock ?? DateTime.now)();

  List<PackageRequest> get _waiting => waitingForBusiness(_feed.requests);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _feed.addListener(_onFeed);
    // The "Waiting 3 h" texts stay true.
    _tick = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted && _waiting.isNotEmpty) setState(() {});
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _feed.removeListener(_onFeed);
    _feed.dispose();
    _tick?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    // Coming back is the app's "reload": the pop-up shows again.
    WaitingRequestsReminder._dismissed = null;
    _maybePopup();
  }

  void _onFeed() {
    if (!mounted) return;
    setState(() {});
    _maybePopup();
  }

  void _maybePopup() {
    if (_popupOpen || !mounted) return;
    final ids = [for (final r in _waiting) r.id];
    if (!waitingPopupShouldShow(ids, WaitingRequestsReminder._dismissed)) {
      return;
    }
    // Only over the home itself, never over a screen opened on top of it.
    if (!(ModalRoute.of(context)?.isCurrent ?? true)) return;
    _popupOpen = true;
    WidgetsBinding.instance.addPostFrameCallback((_) => _showPopup());
  }

  Future<void> _showPopup() async {
    if (!mounted) {
      _popupOpen = false;
      return;
    }
    final openId = await showDialog<String>(
      context: context,
      builder: (dialogContext) => _WaitingDialog(feed: _feed, now: () => _now),
    );
    _popupOpen = false;
    if (!mounted) return;
    // Whatever closed it, the requests seen now count as seen.
    WaitingRequestsReminder._dismissed = {for (final r in _waiting) r.id};
    if (openId != null && openId.isNotEmpty) _open(openId);
  }

  void _open(String requestId) {
    WaitingRequestsReminder._dismissed = {for (final r in _waiting) r.id};
    final custom = widget.onOpen;
    if (custom != null) {
      custom(context, requestId);
      return;
    }
    Navigator.of(context).pushNamed(
      '/business-requests',
      arguments: BusinessRequestsArguments(requestId: requestId),
    );
  }

  @override
  Widget build(BuildContext context) {
    final waiting = _waiting;
    if (waiting.isEmpty) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final oldest = waitedFor(waiting.first, _now);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Material(
        key: const Key('waiting-requests-bar'),
        color: AppColors.errorRed,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
          child: Row(
            children: [
              const Icon(
                Icons.notifications_active_outlined,
                color: Colors.white,
                size: 20,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.wrqTitle(waiting.length),
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                      ),
                    ),
                    if (oldest != null)
                      Text(
                        l10n.wrqOldest(waitSpanText(l10n, oldest)),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 13,
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              TextButton(
                key: const Key('waiting-requests-bar-answer'),
                onPressed: () => _open(waiting.first.id),
                style: TextButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: AppColors.errorRed,
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 8,
                  ),
                  textStyle: const TextStyle(fontWeight: FontWeight.w700),
                ),
                child: Text(l10n.wrqAnswerNow),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The pop-up: up to 6 waiting requests, oldest first. Pops with the id to
/// open, or null for Later. Live: it follows the feed while it is open.
class _WaitingDialog extends StatefulWidget {
  const _WaitingDialog({required this.feed, required this.now});

  final PackageRequestFeed feed;
  final DateTime Function() now;

  @override
  State<_WaitingDialog> createState() => _WaitingDialogState();
}

class _WaitingDialogState extends State<_WaitingDialog> {
  static const _shown = 6;

  PackageRequestFeed get feed => widget.feed;
  DateTime Function() get now => widget.now;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    feed.addListener(_closeWhenNothingWaits);
  }

  @override
  void dispose() {
    feed.removeListener(_closeWhenNothingWaits);
    super.dispose();
  }

  /// Nothing waits any more (answered on another phone, or it became the
  /// customer's turn): the pop-up closes instead of saying "0 customers are
  /// waiting for your price" (seen on the simulator, 2026-12-16).
  void _closeWhenNothingWaits() {
    if (_closing || !mounted) return;
    if (waitingForBusiness(feed.requests).isNotEmpty) return;
    _closing = true;
    scheduleMicrotask(() {
      if (!mounted) return;
      final route = ModalRoute.of(context);
      if (route == null) return;
      if (route.isCurrent) {
        Navigator.of(context).pop();
      } else {
        Navigator.of(context).removeRoute(route);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return ListenableBuilder(
      listenable: feed,
      builder: (context, _) {
        final at = now();
        final waiting = waitingForBusiness(feed.requests);
        final oldest = waiting.isEmpty ? null : waitedFor(waiting.first, at);
        return AlertDialog(
          key: const Key('waiting-requests-popup'),
          title: Text(l10n.wrqTitle(waiting.length)),
          content: SizedBox(
            width: 440,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (oldest != null)
                    Text(
                      l10n.wrqOldest(waitSpanText(l10n, oldest)),
                      style: const TextStyle(
                        color: AppColors.errorRed,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  const SizedBox(height: AppSpacing.md),
                  for (final request in waiting.take(_shown))
                    _WaitingRow(request: request, now: at),
                  if (waiting.length > _shown)
                    Text(
                      l10n.wrqMore(waiting.length - _shown),
                      style: const TextStyle(color: AppColors.muted),
                    ),
                  const SizedBox(height: AppSpacing.sm),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.cream,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      l10n.wrqWhy,
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              key: const Key('waiting-requests-later'),
              onPressed: () => Navigator.of(context).pop(),
              child: Text(l10n.wrqLater),
            ),
            FilledButton(
              key: const Key('waiting-requests-answer'),
              onPressed: waiting.isEmpty
                  ? null
                  : () => Navigator.of(context).pop(waiting.first.id),
              child: Text(l10n.wrqAnswerNow),
            ),
          ],
        );
      },
    );
  }
}

class _WaitingRow extends StatelessWidget {
  const _WaitingRow({required this.request, required this.now});

  final PackageRequest request;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final who = request.senderName.trim().isEmpty
        ? l10n.wrqCustomer
        : request.senderName.trim();
    final what = containerPiecesSummary(l10n, requestSummaryPieces(request));
    final label = [
      who,
      what,
      request.code,
    ].where((part) => part.trim().isNotEmpty).join(' · ');
    final waited = waitedFor(request, now);
    final left = comparisonTimeLeft(request, now);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: AppColors.cream,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          key: Key('waiting-requests-row-${request.id}'),
          borderRadius: BorderRadius.circular(12),
          onTap: () => Navigator.of(context).pop(request.id),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    RequestModeLabel(air: request.travelsByAir),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Text(
                        label,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 10,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    if (request.isOpenAsk)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.mist,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          l10n.wrqComparing,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: AppColors.cobalt,
                          ),
                        ),
                      ),
                    if (requestHasUnreadMessage(request))
                      Text(
                        l10n.rvmNewFromCustomer,
                        key: Key('waiting-requests-message-${request.id}'),
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.errorRed,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    if (waited != null)
                      Text(
                        l10n.wrqWaiting(waitSpanText(l10n, waited)),
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.muted,
                        ),
                      ),
                    if (left != null)
                      Text(
                        l10n.wrqLeft(waitSpanText(l10n, left)),
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.errorRed,
                          fontWeight: FontWeight.w600,
                        ),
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
