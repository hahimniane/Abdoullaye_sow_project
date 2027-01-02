import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../models/destination_country.dart';
import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../services/arrive_by.dart';
import '../services/arrive_by_source.dart';
import '../services/eastern_clock.dart' show shopToday;
import '../services/package_asks.dart';
import '../services/package_coming_today.dart';
import '../services/package_price_mode_source.dart';
import '../services/package_receipt.dart';
import '../services/package_request_feed.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../services/request_ringer.dart';
import '../services/to_us_business_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/action_confirmation.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/call_customer_widgets.dart';
import '../widgets/customer_language_tag.dart';
import '../widgets/best_price_sheet.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_ask_widgets.dart';
import '../widgets/package_photo_ask_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/ship_mode_choice.dart' show RequestModeLabel;
import '../widgets/to_us_business_widgets.dart';
import 'business_calls_screen.dart';
import 'containers_screen.dart' show containerPiecesSummary;
import 'package_estimate_screen.dart';
import 'package_price_list_screen.dart';
import 'package_request_settings_screen.dart';

/// What `/business-requests` carries: the request a notification is about.
class BusinessRequestsArguments {
  const BusinessRequestsArguments({this.requestId = ''});

  final String requestId;
}

/// The way into Requests from the containers screen, beside the Waiting
/// list: how many requests wait on the business or on their customer.
class RequestsEntryRow extends StatelessWidget {
  const RequestsEntryRow({super.key, required this.count, required this.onTap});

  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return PressableScale(
      key: const Key('containers-open-requests'),
      scale: 0.985,
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.md,
        ),
        decoration: BoxDecoration(
          color: AppColors.parchment,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(color: AppColors.rule),
        ),
        child: Row(
          children: [
            const Icon(
              Icons.mark_email_unread_outlined,
              size: 20,
              color: AppColors.cobaltDeep,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.prqRequestsTitle,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                  Text(
                    count == 0 ? l10n.prqEntryHint : l10n.prqEntryCount(count),
                    key: const Key('containers-requests-count'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      height: 1.3,
                      color: AppColors.muted,
                    ),
                  ),
                ],
              ),
            ),
            const Icon(Icons.chevron_right, size: 18, color: AppColors.muted),
          ],
        ),
      ),
    );
  }
}

/// Requests, business-side (§2): what customers asked for, in two piles -
/// "Needs estimate" and "Waiting for customer". A card opens the estimate
/// screen; a request waiting for its customer can be confirmed for them
/// ("Customer agreed by phone").
class BusinessRequestsScreen extends StatefulWidget {
  const BusinessRequestsScreen({
    super.key,
    required this.businessId,
    this.feed,
    this.service,
    this.focusRequestId = '',
    this.canManageSettings,
    this.myUid,
    this.priceListCountries,
    this.airOnly = false,
  });

  /// A business that only ever ships by air (`airOnlyBusiness`): its Price
  /// list opens on Air.
  final bool airOnly;

  final String businessId;

  /// The containers screen's feed; one of its own when null.
  final PackageRequestFeed? feed;
  final PackageRequestService? service;

  /// A request to open at once (a notification tap).
  final String focusRequestId;

  /// Whether the settings are the viewer's to change; the profile's owner
  /// or admin flag when null.
  final bool? canManageSettings;
  final String? myUid;

  /// Where the Price list reads the business's destination countries; the
  /// business's own `destinationCountries` when null (tests give it a fake).
  final Stream<List<DestinationCountry>> Function(String businessId)?
  priceListCountries;

  @override
  State<BusinessRequestsScreen> createState() => _BusinessRequestsScreenState();
}

class _BusinessRequestsScreenState extends State<BusinessRequestsScreen> {
  late final PackageRequestService _service =
      widget.service ?? widget.feed?.service ?? FirebasePackageRequestService();
  PackageRequestFeed? _ownFeed;
  late final PackageRequestFeed _feed =
      widget.feed ??
      (_ownFeed = PackageRequestFeed(widget.businessId, service: _service));

  BusinessRequestStage _stage = BusinessRequestStage.needsEstimate;

  /// The "Closed" pile: asks that ended for this business.
  bool _closedTab = false;
  List<PackageRequest> _outcomes = const [];
  AskStats? _askStats;
  bool _outcomesLoaded = false;
  StreamSubscription<List<PackageRequest>>? _outcomesSub;
  StreamSubscription<AskStats?>? _statsSub;
  bool _focused = false;
  String _busy = '';

  @override
  void initState() {
    super.initState();
    _feed.addListener(_onFeed);
    _outcomesSub = _service
        .watchAskOutcomes(widget.businessId)
        .listen(
          (list) {
            if (!mounted) return;
            setState(() {
              _outcomes = list;
              _outcomesLoaded = true;
            });
          },
          onError: (Object _) {
            if (mounted) setState(() => _outcomesLoaded = true);
          },
        );
    _statsSub = _service.watchAskStats(widget.businessId).listen((stats) {
      if (mounted) setState(() => _askStats = stats);
    }, onError: (Object _) {});
    WidgetsBinding.instance.addPostFrameCallback((_) => _focus());
  }

  @override
  void dispose() {
    _feed.removeListener(_onFeed);
    _outcomesSub?.cancel();
    _statsSub?.cancel();
    _ownFeed?.dispose();
    super.dispose();
  }

  void _onFeed() {
    if (!mounted) return;
    setState(() {});
    _focus();
  }

  /// Opens the notified request once the list knows it (or at once when it
  /// is no longer open: the estimate screen reads it by id).
  void _focus() {
    final id = widget.focusRequestId;
    if (_focused || id.isEmpty || !mounted || !_feed.loaded) return;
    _focused = true;
    final request = _feed.byId(id);
    if (request == null && _outcomes.any((r) => r.id == id)) {
      // A closed ask: it is in the Closed pile, not the open feed.
      setState(() => _closedTab = true);
    }
    if (request != null) {
      final stage = businessStageOf(request);
      if (stage == BusinessRequestStage.waitingForCustomer ||
          stage == BusinessRequestStage.needsEstimate) {
        setState(() => _stage = stage);
      }
    }
    unawaited(_open(id, request));
  }

  bool get _canManage {
    final given = widget.canManageSettings;
    if (given != null) return given;
    try {
      final auth = Provider.of<AuthProvider>(context, listen: false);
      return auth.isBusinessOwner || auth.isAdmin;
    } catch (_) {
      return false;
    }
  }

  Future<void> _open(String id, PackageRequest? request) {
    // Opening a ringing request stops it on every phone.
    unawaited(
      RequestRinger.instance.opened(
        businessId: widget.businessId,
        requestId: id,
      ),
    );
    return Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageEstimateScreen(
          businessId: widget.businessId,
          requestId: id,
          initial: request,
          service: _service,
          priceModes: const FirebasePackagePriceModeSource(),
          arriveSource: const FirebaseArriveSource(),
          myUid: widget.myUid,
        ),
      ),
    );
  }

  Future<void> _agreedByPhone(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    final ok = await confirmMajorAction(
      context,
      title: l10n.prqAgreedByPhoneTitle,
      message: l10n.prqAgreedByPhoneMessage(
        request.version,
        formatRequestCents(request.totalCents ?? 0),
      ),
      confirmLabel: l10n.prqAgreedByPhone,
      icon: Icons.phone_in_talk_outlined,
    );
    if (!ok || !mounted) return;
    setState(() => _busy = request.id);
    try {
      await _service.confirmByPhone(
        businessId: widget.businessId,
        requestId: request.id,
        version: request.version,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqAgreedDone);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _notForUs(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    final reason = await askRequestReason(
      context,
      title: l10n.askNotForUsTitle,
      message: l10n.askNotForUsMessage,
      confirmLabel: l10n.askNotForUs,
      required: false,
    );
    if (reason == null || !mounted) return;
    setState(() => _busy = request.id);
    try {
      await _service.decline(
        businessId: widget.businessId,
        requestId: request.id,
        reason: reason,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqDeclined);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _askQuestion(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    final text = await askCustomerQuestion(context);
    if (text == null || text.trim().isEmpty || !mounted) return;
    setState(() => _busy = request.id);
    try {
      await _service.askQuestion(
        askQuestionPayload(
          businessId: widget.businessId,
          requestId: request.id,
          text: text,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.askQuestionSentDone);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  void _openSettings() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageRequestSettingsScreen(
          businessId: widget.businessId,
          service: _service,
          canEdit: _canManage,
          receiptModes: const FirebasePackageReceiptModeSource(),
          priceModes: const FirebasePackagePriceModeSource(),
          toUsService: const FirebaseToUsBusinessService(),
        ),
      ),
    );
  }

  void _openCalls() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BusinessCallsScreen(businessId: widget.businessId),
      ),
    );
  }

  void _openPriceList() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackagePriceListScreen(
          businessId: widget.businessId,
          service: _service,
          canEdit: _canManage,
          countries: widget.priceListCountries,
          startOnAir: widget.airOnly,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final needs = _feed.inStage(BusinessRequestStage.needsEstimate);
    final waiting = _feed.inStage(BusinessRequestStage.waitingForCustomer);
    final shown = _stage == BusinessRequestStage.needsEstimate
        ? needs
        : waiting;
    Widget body;
    if (!_feed.loaded) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_feed.failed && _feed.requests.isEmpty) {
      body = Center(
        child: RequestLoadFailed(
          message: l10n.prqCouldNotLoad,
          onRetry: _feed.retry,
        ),
      );
    } else if (_closedTab) {
      body = !_outcomesLoaded
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_askStats != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      AppSpacing.md,
                      AppSpacing.lg,
                      0,
                    ),
                    child: AskStatsStrip(
                      stats: _askStats!,
                      monthKey: askMonthKey(DateTime.now()),
                    ),
                  ),
                Expanded(
                  child: AskOutcomesList(
                    outcomes: _outcomes,
                    focusId: widget.focusRequestId,
                    onOpen: (r) => _open(r.id, r),
                  ),
                ),
              ],
            );
    } else {
      body = BusinessRequestsList(
        requests: shown,
        stage: _stage,
        service: _service,
        busyId: _busy,
        onOpen: (r) => _open(r.id, r),
        onAgreedByPhone: _agreedByPhone,
        onNotForUs: _notForUs,
        onAskQuestion: _askQuestion,
      );
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(
            title: l10n.prqRequestsTitle,
            subtitle: l10n.prqEntryCount(needs.length + waiting.length),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Calls through Laawol (docs/LAAWOL_CALLS.md).
                IconButton(
                  key: const Key('requests-calls'),
                  tooltip: l10n.lwcCallsTitle,
                  onPressed: _openCalls,
                  icon: const Icon(
                    Icons.phone_in_talk_outlined,
                    color: AppColors.cobaltDeep,
                  ),
                ),
                IconButton(
                  key: const Key('requests-price-list'),
                  tooltip: l10n.pplTitle,
                  onPressed: _openPriceList,
                  icon: const Icon(
                    Icons.sell_outlined,
                    color: AppColors.cobaltDeep,
                  ),
                ),
                IconButton(
                  key: const Key('requests-settings'),
                  tooltip: l10n.prqSettings,
                  onPressed: _openSettings,
                  icon: const Icon(Icons.tune, color: AppColors.cobaltDeep),
                ),
              ],
            ),
            bottom: Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                ChoiceChip(
                  key: const Key('requests-chip-needs'),
                  label: Text(l10n.prqChipNeedsEstimate(needs.length)),
                  selected:
                      !_closedTab &&
                      _stage == BusinessRequestStage.needsEstimate,
                  onSelected: (_) => setState(() {
                    _closedTab = false;
                    _stage = BusinessRequestStage.needsEstimate;
                  }),
                ),
                ChoiceChip(
                  key: const Key('requests-chip-waiting'),
                  label: Text(l10n.prqChipWaitingCustomer(waiting.length)),
                  selected:
                      !_closedTab &&
                      _stage == BusinessRequestStage.waitingForCustomer,
                  onSelected: (_) => setState(() {
                    _closedTab = false;
                    _stage = BusinessRequestStage.waitingForCustomer;
                  }),
                ),
                if (_outcomes.isNotEmpty || _askStats != null || _closedTab)
                  ChoiceChip(
                    key: const Key('requests-chip-closed'),
                    label: Text(l10n.askClosedTitle(_outcomes.length)),
                    selected: _closedTab,
                    onSelected: (_) => setState(() => _closedTab = true),
                  ),
              ],
            ),
          ),
          Expanded(child: body),
        ],
      ),
    );
  }
}

/// The requests of one pile as cards: pure rendering over callbacks.
class BusinessRequestsList extends StatelessWidget {
  const BusinessRequestsList({
    super.key,
    required this.requests,
    required this.stage,
    required this.service,
    required this.onOpen,
    required this.onAgreedByPhone,
    this.onNotForUs,
    this.onAskQuestion,
    this.busyId = '',
    this.nowMs,
  });

  final List<PackageRequest> requests;
  final BusinessRequestStage stage;
  final PackageRequestService service;
  final ValueChanged<PackageRequest> onOpen;
  final ValueChanged<PackageRequest> onAgreedByPhone;
  final ValueChanged<PackageRequest>? onNotForUs;
  final ValueChanged<PackageRequest>? onAskQuestion;
  final String busyId;
  final int? nowMs;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (requests.isEmpty) {
      return ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          LotEmptyState(
            key: const Key('requests-empty'),
            icon: Icons.mark_email_read_outlined,
            title: stage == BusinessRequestStage.needsEstimate
                ? l10n.prqEmptyNeedsEstimate
                : l10n.prqEmptyWaiting,
            hint: l10n.prqEmptyHint,
          ),
        ],
      );
    }
    return ListView.builder(
      key: const Key('requests-list'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      itemCount: requests.length,
      itemBuilder: (context, i) => RiseIn(
        key: ValueKey(requests[i].id),
        index: i,
        child: BusinessRequestCard(
          request: requests[i],
          service: service,
          busy: busyId == requests[i].id,
          nowMs: nowMs,
          onTap: () => onOpen(requests[i]),
          onAgreedByPhone: () => onAgreedByPhone(requests[i]),
          onNotForUs: onNotForUs == null
              ? null
              : () => onNotForUs!(requests[i]),
          onAskQuestion: onAskQuestion == null
              ? null
              : () => onAskQuestion!(requests[i]),
        ),
      ),
    );
  }
}

/// One request as staff scan it: who, how and when it arrives, what is in
/// it (with a photo), the estimate, and who is writing it.
class BusinessRequestCard extends StatelessWidget {
  const BusinessRequestCard({
    super.key,
    required this.request,
    required this.service,
    required this.onTap,
    required this.onAgreedByPhone,
    this.onNotForUs,
    this.onAskQuestion,
    this.busy = false,
    this.nowMs,
  });

  final PackageRequest request;
  final PackageRequestService service;
  final VoidCallback onTap;
  final VoidCallback onAgreedByPhone;
  final VoidCallback? onNotForUs;
  final VoidCallback? onAskQuestion;
  final bool busy;
  final int? nowMs;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final lock = request.lock;
    final photo = request.pieces.expand((p) => p.photoPaths).firstOrNull;
    final when = request.isCollect
        ? (request.handoffDay.isEmpty
              ? l10n.prqNoDay
              : l10n.prqCollectOn(
                  requestDayText(request.handoffDay, locale),
                  requestWindowLabel(l10n, request.handoffWindow),
                ))
        : (request.plannedDate.isEmpty
              // Guinea -> USA asks for no day: nothing is missing.
              ? (request.toUsBiz != null ? '' : l10n.prqNoDay)
              : [
                  l10n.prqBringsItOn(
                    requestDayText(request.plannedDate, locale),
                  ),
                  ?requestWindowText(request, l10n.localeName),
                ].join(' · '));
    final total = request.totalCents;
    final asking = isOpenAskChild(request);
    // The price is already with the customer: the card changes it, it does
    // not send it again.
    final priced = askPriceWaiting(request);
    return PressableScale(
      scale: 0.985,
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      child: Container(
        key: ValueKey('request-card:${request.id}'),
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          border: Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  request.isCollect
                      ? Icons.local_shipping_outlined
                      : Icons.storefront_outlined,
                  size: 20,
                  color: AppColors.cobaltDeep,
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // How it travels, big, left of the name: a company
                      // that ships both ways never misreads it.
                      Row(
                        children: [
                          RequestModeLabel(air: request.travelsByAir),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Text(
                              asking
                                  ? containerPiecesSummary(
                                      l10n,
                                      requestSummaryPieces(request),
                                    )
                                  : request.senderName,
                              key: asking
                                  ? const Key('request-card-pieces')
                                  : null,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: AppColors.ink,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (!asking) ...[
                        Text(
                          [
                            // Staff read it about the customer, not in
                            // the customer's own words (owner 12/22).
                            request.isCollect
                                ? l10n.prqBizCollect
                                : l10n.prqBizBringIn,
                            if (when.isNotEmpty) when,
                          ].join(' · '),
                          key: const Key('request-card-when'),
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.ink,
                          ),
                        ),
                        RequestPickupNote(request: request),
                        ToUsBizCardLines(request: request),
                        CustomerLanguageTag(
                          language: request.customerLanguage,
                          padding: const EdgeInsets.symmetric(vertical: 4),
                        ),
                        if (request.contactSealed)
                          const RequestContactLockLine(),
                        // docs/CALL_CUSTOMER.md: call through Laawol while
                        // the number stays hidden.
                        CallCustomerButton(
                          request: request,
                          businessId: request.businessId,
                          service: service,
                        ),
                        RequestListChangeLine(request: request),
                      ],
                      if (asking)
                        Padding(
                          padding: const EdgeInsets.only(top: 2, bottom: 2),
                          child: AskOpenBlock(request: request),
                        ),
                      HandledRequestTags(request: request),
                      if (request.handling case final handling?
                          when handling.bestPriceOpen)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: FilledButton.icon(
                            key: ValueKey('best-price:${request.id}'),
                            onPressed: busy
                                ? null
                                : () => showBestPriceSheet(
                                    context,
                                    businessId: request.businessId,
                                    requestId: request.id,
                                    ask: handling.bestPriceAsk!,
                                    service: service,
                                    answerByMs: request.ask?.answerByMs,
                                  ),
                            icon: const Icon(Icons.sell_outlined, size: 18),
                            label: Text(l10n.lhBestTitle),
                          ),
                        ),
                      NeedsByLine(
                        neededBy: request.neededBy,
                        today: dayOnly(shopToday(DateTime.now())),
                      ),
                      Text(
                        [
                          if (!asking)
                            containerPiecesSummary(
                              l10n,
                              requestSummaryPieces(request),
                            ),
                          if (request.destinationCountryName.isNotEmpty)
                            localizedCountryNameById(
                              request.destinationCountryId,
                              request.destinationCountryName,
                              Localizations.localeOf(context),
                            ),
                          request.code,
                        ].where((s) => s.isNotEmpty).join(' · '),
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.muted,
                        ),
                      ),
                      // A price waiting on an ask is told once, below.
                      if (total != null && !priced)
                        Text(
                          l10n.prqEstimateTotal(formatRequestCents(total)),
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.cobaltDeep,
                          ),
                        ),
                    ],
                  ),
                ),
                if (photo != null) ...[
                  const SizedBox(width: AppSpacing.sm),
                  RequestPhotoThumb(path: photo, service: service, size: 48),
                ],
              ],
            ),
            if ((lock != null && lock.isLive(now)) ||
                request.whatsappUnreachable ||
                isWaitingForPhoto(request))
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (lock != null && lock.isLive(now))
                      RequestBadge(
                        key: const Key('request-card-lock'),
                        icon: Icons.lock_outline,
                        label: l10n.prqLockedBy(lock.name),
                        color: AppColors.warn,
                      ),
                    if (isWaitingForPhoto(request)) const PhotoWaitingChip(),
                    if (request.whatsappUnreachable)
                      RequestBadge(
                        key: const Key('request-card-unreachable'),
                        icon: Icons.phone_disabled_outlined,
                        label: request.contactSealed
                            ? l10n.rctNotReachableYet
                            : l10n.prqNotReachable,
                        color: AppColors.errorRed,
                      ),
                  ],
                ),
              ),
            if (asking) ...[
              if (priced)
                AskListPriceBlock(
                  request: request,
                  // A final handled price can no longer be changed
                  // (handled_price_final), as on the website.
                  onChange: busy || (request.handling?.isFinal ?? false)
                      ? null
                      : onTap,
                  busy: busy,
                ),
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: 4,
                  children: [
                    if (!priced)
                      FilledButton(
                        key: ValueKey('ask-send-price:${request.id}'),
                        onPressed: busy ? null : onTap,
                        child: Text(l10n.askSendPrice),
                      ),
                    // Once a price is sent, "Not for us" lives on the
                    // request itself, as on the website.
                    if (onNotForUs != null && !priced)
                      TextButton(
                        key: ValueKey('ask-not-for-us:${request.id}'),
                        onPressed: busy ? null : onNotForUs,
                        child: Text(l10n.askNotForUs),
                      ),
                    if (onAskQuestion != null)
                      TextButton(
                        key: ValueKey('ask-question-btn:${request.id}'),
                        onPressed:
                            busy ||
                                request.ask!.questions.length >=
                                    askQuestionsPerBusiness
                            ? null
                            : onAskQuestion,
                        child: Text(l10n.askAskQuestion),
                      ),
                  ],
                ),
              ),
            ] else if (isChosenAskChild(request))
              const Padding(
                padding: EdgeInsets.only(top: AppSpacing.sm),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: AskChosenPill(),
                ),
              ),
            if (!asking &&
                request.status == requestStatusEstimateSent &&
                request.estimate != null &&
                !request.isCardOrder &&
                !request.contactSealed)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: ValueKey('request-agreed-by-phone:${request.id}'),
                  onPressed: busy ? null : onAgreedByPhone,
                  icon: busy
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.phone_in_talk_outlined, size: 16),
                  label: Text(l10n.prqAgreedByPhone),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
