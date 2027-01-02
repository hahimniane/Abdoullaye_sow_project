import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../data/country_catalog.dart' show localizedCountryNameById;
import '../services/laawol_handles.dart';
import '../services/package_asks.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_ask_widgets.dart';
import '../widgets/package_photo_ask_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/to_us_request_block.dart' show ToUsRouteBadge;
import 'package_ask_screen.dart';
import 'package_request_detail_screen.dart';
import 'package_request_form_screen.dart';

/// "My requests": the signed-in customer's package requests, newest first,
/// each opening its estimate page.
class MyPackageRequestsScreen extends StatefulWidget {
  const MyPackageRequestsScreen({super.key, this.service, this.customer});

  final PackageRequestService? service;

  /// Who is looking; the signed-in profile when null.
  final RequestCustomer? customer;

  @override
  State<MyPackageRequestsScreen> createState() =>
      _MyPackageRequestsScreenState();
}

class _MyPackageRequestsScreenState extends State<MyPackageRequestsScreen> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();

  StreamSubscription<List<PackageRequest>>? _sub;
  StreamSubscription<List<AskSummary>>? _asksSub;
  Timer? _safety;
  String _uid = '';
  List<PackageRequest>? _requests;

  /// Asks still open for choosing (docs/ASK_BUSINESSES.md); a failure to
  /// read them leaves the requests as they were.
  List<AskSummary> _asks = const [];
  Object? _error;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final customer =
        widget.customer ?? RequestCustomer.of(context, listen: false);
    final uid = customer?.uid ?? '';
    if (uid != _uid) {
      _uid = uid;
      _listen();
    }
  }

  void _listen() {
    _sub?.cancel();
    _asksSub?.cancel();
    _safety?.cancel();
    _requests = null;
    _asks = const [];
    _error = null;
    if (_uid.isEmpty) return;
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && _requests == null && _error == null) {
        setState(
          () => _error = const RequestFailure(
            RequestRefusal(code: 'unavailable'),
          ),
        );
      }
    });
    _sub = _service
        .watchMine(_uid)
        .listen(
          (list) {
            if (!mounted) return;
            _safety?.cancel();
            setState(() {
              _requests = list;
              _error = null;
            });
          },
          onError: (Object error) {
            if (!mounted) return;
            _safety?.cancel();
            setState(() => _error = error);
          },
        );
    _asksSub = _service.watchMyAsks(_uid).listen((list) {
      if (!mounted) return;
      setState(() => _asks = liveAsks(list));
    }, onError: (Object _) {});
  }

  @override
  void dispose() {
    _sub?.cancel();
    _asksSub?.cancel();
    _safety?.cancel();
    super.dispose();
  }

  void _openAsk(AskSummary ask) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageAskScreen(token: ask.token, service: _service),
      ),
    );
  }

  void _open(PackageRequest request) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageRequestDetailScreen(
          requestId: request.id,
          token: request.token,
          service: _service,
        ),
      ),
    );
  }

  void _newRequest() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageRequestFormScreen(
          service: _service,
          customer: widget.customer,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final requests = _requests;
    Widget body;
    if (_uid.isEmpty) {
      body = ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          LotEmptyState(
            key: const Key('my-requests-sign-in'),
            icon: Icons.person_outline,
            title: l10n.prqSignInTitle,
            hint: l10n.prqSignInHint,
          ),
          RequestPrimaryButton(
            label: l10n.prqSignIn,
            onTap: () => Navigator.of(context).pushNamed('/login'),
          ),
        ],
      );
    } else if (_error != null && requests == null) {
      body = Center(
        child: RequestLoadFailed(
          message: requestErrorText(l10n, _error!),
          onRetry: () => setState(_listen),
        ),
      );
    } else if (requests == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (requests.isEmpty && _asks.isEmpty) {
      body = ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          LotEmptyState(
            key: const Key('my-requests-empty'),
            icon: Icons.inventory_2_outlined,
            title: l10n.prqMineEmptyTitle,
            hint: l10n.prqMineEmptyHint,
          ),
        ],
      );
    } else {
      body = ListView.builder(
        key: const Key('my-requests-list'),
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          120,
        ),
        itemCount: _asks.length + requests.length,
        itemBuilder: (context, i) {
          if (i < _asks.length) {
            final ask = _asks[i];
            return RiseIn(
              key: ValueKey('ask:${ask.id}'),
              index: i,
              child: MyAskCard(ask: ask, onTap: () => _openAsk(ask)),
            );
          }
          final request = requests[i - _asks.length];
          return RiseIn(
            key: ValueKey(request.id),
            index: i,
            child: MyRequestCard(request: request, onTap: () => _open(request)),
          );
        },
      );
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(title: l10n.prqMyRequests),
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(child: body),
                if (_uid.isNotEmpty)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: LotPrimaryBar(
                      key: const Key('my-requests-new'),
                      label: l10n.prqNewRequest,
                      icon: Icons.add,
                      onTap: _newRequest,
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

/// An ask sent to several businesses that is still open for choosing: how
/// many were asked, where to and until when the prices hold.
class MyAskCard extends StatelessWidget {
  const MyAskCard({super.key, required this.ask, required this.onTap});

  final AskSummary ask;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final ends = ask.endsAt;
    return PressableScale(
      scale: 0.985,
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      child: RequestCard(
        key: Key('my-ask:${ask.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    !ask.handled
                        ? l10n.askMineTitle
                        : ask.handledSent
                        ? l10n.lhPriceReady
                        : l10n.lhWaitingTitle,
                    maxLines: ask.handled ? 2 : 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                if (!ask.handled)
                  Flexible(
                    child: RequestBadge(
                      key: Key('my-ask-status:${ask.id}'),
                      icon: ask.pricesIn
                          ? Icons.local_offer_outlined
                          : Icons.groups_outlined,
                      label: ask.pricesIn
                          ? l10n.askMinePricesIn
                          : l10n.askMineStatus,
                      color: ask.pricesIn ? AppColors.sage : AppColors.cobalt,
                    ),
                  ),
              ],
            ),
            if (ask.destinationName.isNotEmpty ||
                (ask.handled && ask.handledCode.isNotEmpty))
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [
                    if (ask.destinationName.isNotEmpty)
                      localizedCountryNameById(
                        ask.destinationId,
                        ask.destinationName,
                        Localizations.localeOf(context),
                      ),
                    // Laawol's request code, as on the website's row.
                    if (ask.handled && ask.handledCode.isNotEmpty)
                      ask.handledCode,
                  ].join(' · '),
                  key: Key('my-ask-where:${ask.id}'),
                  style: const TextStyle(fontSize: 13, color: AppColors.muted),
                ),
              ),
            if (ask.handled && !ask.handledSent)
              if (ask.handledDeadlineMs case final int ms)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    l10n.lhBy(
                      handledDateTimeText(
                        DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true),
                        Localizations.localeOf(context).languageCode,
                      ),
                    ),
                    key: Key('my-ask-by:${ask.id}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                ),
            if (ends != null && (!ask.handled || ask.handledSent))
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  l10n.askMineChooseBy(askMomentText(ends, locale)),
                  key: Key('my-ask-ends:${ask.id}'),
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// One of the customer's requests: code, business, where it stands, what
/// is in it and what it costs.
class MyRequestCard extends StatelessWidget {
  const MyRequestCard({super.key, required this.request, required this.onTap});

  final PackageRequest request;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final total = request.totalCents;
    final created = request.createdAt;
    return PressableScale(
      scale: 0.985,
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      child: RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    request.toUsView?.companyHidden ?? false
                        ? l10n.toUsFormACompany
                        : request.businessName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Flexible(
                  child: RequestStatusPill(
                    status: request.status,
                    forCustomer: true,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              [
                customerRequestCode(
                  code: request.code,
                  handledBy: request.handledBy,
                  askId: request.askId,
                ),
                requestPiecesSummary(l10n, countRequestPieces(request)),
                // The route's badge says where it goes.
                if (request.toUsView == null &&
                    request.destinationCountryName.isNotEmpty)
                  localizedCountryNameById(
                    request.destinationCountryId,
                    request.destinationCountryName,
                    Localizations.localeOf(context),
                  ),
              ].where((s) => s.isNotEmpty).join(' · '),
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
            if (request.toUsView != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: ToUsRouteBadge(view: request.toUsView),
              ),
            if (isWaitingForPhoto(request))
              const Padding(
                padding: EdgeInsets.only(top: AppSpacing.sm),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: PhotoNeededChip(),
                ),
              ),
            if (total != null || created != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [
                    if (total != null)
                      l10n.prqEstimateTotal(formatRequestCents(total)),
                    if (created != null)
                      l10n.prqSentOn(displayDate(created, locale)),
                  ].join(' · '),
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
