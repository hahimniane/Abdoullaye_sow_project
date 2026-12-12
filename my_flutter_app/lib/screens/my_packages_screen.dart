import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../models/guest_tracking_result.dart';
import '../services/guest_tracking_service.dart'
    show GuestTrackingLookupService;
import '../services/business_review_service.dart';
import '../services/phone_account_service.dart';
import '../services/phone_accounts.dart';
import '../services/points_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../utils/root_navigation.dart';
import '../widgets/app_back_button.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/async_action_button.dart';
import '../widgets/guest_tracking_lookup.dart'
    show
        GuestTrackingLookupPage,
        guestTrackingServiceLabel,
        guestTrackingStageLabel;
import '../widgets/package_request_widgets.dart' show requestStatusLabel;
import '../widgets/phone_account_widgets.dart';
import 'phone_sign_in_screen.dart';
import 'review_composer_screen.dart';
import 'phone_verification_screen.dart' show PhoneVerificationArguments;

enum _State { loading, ready, signedOut, noVerifiedPhone, failed }

/// "My packages" (docs/PHONE_ACCOUNTS.md §6): every record any business has
/// with this account's verified number - as the sender ("My packages") and
/// as the receiver ("Coming to you") - grouped by business, newest first.
/// No prices: the server's projection carries none.
class MyPackagesScreen extends StatefulWidget {
  const MyPackagesScreen({
    super.key,
    this.service,
    this.phoneSignInClient,
    this.guestTrackingService,
    this.loadTimeout = const Duration(seconds: 20),
    this.onlyBusinessId = '',
    this.reviewService,
    this.pointsService,
  });

  /// For tests: the review sender "Rate this company" uses.
  final BusinessReviewService? reviewService;

  /// For tests: tells whether Laawol points are on for this person (the
  /// "+25 Laawol points" line shows only then).
  final PointsService? pointsService;

  /// When set, only this business's packages are listed: a Fleet driver
  /// whose business shows its drivers nothing else of Laawol sees the
  /// packages that business recorded, never another business's
  /// (docs/FLEET.md section 13). Empty lists everything, as always.
  final String onlyBusinessId;

  /// For tests: the callable's stand-in.
  final PhoneAccountService? service;

  /// For tests: the sign-in a signed-out person is offered.
  final PhoneSignInClient? phoneSignInClient;

  /// For tests: the code lookup a tapped parked car opens.
  final GuestTrackingLookupService? guestTrackingService;

  /// The first page always resolves: after this it reads as a failure with
  /// Retry instead of a spinner that never ends.
  final Duration loadTimeout;

  @override
  State<MyPackagesScreen> createState() => _MyPackagesScreenState();
}

class _MyPackagesScreenState extends State<MyPackagesScreen> {
  late final PhoneAccountService _service =
      widget.service ?? const PhoneAccountService();

  _State _state = _State.loading;
  Object? _error;
  List<MyShipmentItem> _items = const [];
  MyShipmentSections _sections = const MyShipmentSections(
    mine: [],
    comingToYou: [],
  );
  MyShipmentsCursor? _next;
  String _lastTwo = '';
  final Set<String> _reporting = {};

  /// Null until asked (only when a package can be rated); true = points on.
  bool? _pointsOn;

  /// Bumped by every reload, so an older answer never lands over a newer.
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _setItems(List<MyShipmentItem> items) {
    final only = widget.onlyBusinessId;
    if (only.isNotEmpty) {
      items = [
        for (final item in items)
          if (item.businessId == only) item,
      ];
    }
    _items = items;
    // Grouped once per answer, never per card.
    _sections = groupMyShipments(items);
  }

  Future<void> _load() async {
    final generation = ++_generation;
    // A spinner only while there is nothing to show yet (the first load
    // starts in it already).
    if (_items.isEmpty && _state != _State.loading) {
      setState(() => _state = _State.loading);
    }
    try {
      final page = await _service.myShipments().timeout(widget.loadTimeout);
      if (!mounted || generation != _generation) return;
      setState(() {
        _setItems(page.items);
        _next = page.nextCursor;
        _lastTwo = page.phoneLastTwo;
        _error = null;
        _state = _State.ready;
      });
      unawaited(_checkPoints());
      // One business only: its packages may sit on a later page. Read on, a
      // few pages at most, rather than say "nothing" too early.
      for (
        var page = 0;
        page < 5 &&
            widget.onlyBusinessId.isNotEmpty &&
            _items.isEmpty &&
            _next != null &&
            mounted &&
            generation == _generation;
        page++
      ) {
        final before = _next;
        await _loadMore();
        if (identical(_next, before)) break;
      }
    } catch (error) {
      if (!mounted || generation != _generation) return;
      final reason = error is PhoneAccountFailure ? error.reason : '';
      setState(() {
        _error = error;
        _state = switch (reason) {
          PhoneRefusalReason.signInRequired => _State.signedOut,
          PhoneRefusalReason.noVerifiedPhone => _State.noVerifiedPhone,
          _ => _items.isEmpty ? _State.failed : _State.ready,
        };
      });
      if (_state == _State.ready && _items.isNotEmpty) {
        showErrorSnackBar(
          context,
          phoneAccountErrorText(AppLocalizations.of(context)!, error),
        );
      }
    }
  }

  /// Asked once, and only when a card offers "Rate this company": points
  /// off (or any failure) means the card never mentions points.
  Future<void> _checkPoints() async {
    if (_pointsOn != null || !_items.any((i) => i.canRateCompany)) return;
    bool on;
    try {
      final summary =
          await (widget.pointsService ?? const CallablePointsService())
              .fetch()
              .timeout(const Duration(seconds: 15));
      on = summary != null;
    } catch (_) {
      on = false;
    }
    if (!mounted) return;
    setState(() => _pointsOn = on);
  }

  Future<void> _rate(MyShipmentItem item) async {
    final rated = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => ReviewComposerScreen(
          reviewService: widget.reviewService,
          arguments: ReviewComposerArguments(
            relatedCollection: 'containerLines',
            relatedId: item.reviewRelatedId,
            businessId: item.businessId,
            businessName: item.businessName,
            orderTitle: item.trackingCode,
          ),
        ),
      ),
    );
    if (rated != true || !mounted) return;
    setState(() {
      _setItems([
        for (final row in _items)
          if (row.key == item.key) row.copyWithReviewed() else row,
      ]);
    });
  }

  Future<void> _loadMore() async {
    final cursor = _next;
    if (cursor == null) return;
    final generation = _generation;
    try {
      final page = await _service
          .myShipments(cursor: cursor)
          .timeout(widget.loadTimeout);
      if (!mounted || generation != _generation) return;
      setState(() {
        _setItems(appendShipmentPage(_items, page.items));
        _next = page.nextCursor;
      });
    } catch (error) {
      if (!mounted) return;
      showErrorSnackBar(
        context,
        phoneAccountErrorText(AppLocalizations.of(context)!, error),
      );
    }
  }

  Future<void> _confirmNotMine(MyShipmentItem item) async {
    if (_reporting.contains(item.key)) return;
    final l10n = AppLocalizations.of(context)!;
    final business = item.businessName;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.phaNotMineTitle),
        content: Text(
          business.isEmpty
              ? l10n.phaNotMineBodyPlain
              : l10n.phaNotMineBody(business),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            key: const Key('my-packages-not-mine-confirm'),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(l10n.phaNotMineConfirm),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _reporting.add(item.key));
    try {
      await _service.reportNotMine(key: item.key, role: item.role);
      if (!mounted) return;
      setState(() {
        _setItems([
          for (final row in _items)
            if (row.key != item.key) row,
        ]);
      });
      showSuccessSnackBar(context, l10n.phaNotMineDone);
    } catch (error) {
      if (!mounted) return;
      showErrorSnackBar(context, phoneAccountErrorText(l10n, error));
    } finally {
      if (mounted) setState(() => _reporting.remove(item.key));
    }
  }

  /// A parked car's card opens that car's tracking page: the same page its
  /// PK- code opens, already looked up.
  void _openTracking(MyShipmentItem item) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => GuestTrackingLookupPage(
          service: widget.guestTrackingService,
          initialCode: item.trackingCode,
          phoneSignInClient: widget.phoneSignInClient,
        ),
      ),
    );
  }

  Future<void> _signIn() async {
    final outcome = await Navigator.of(context).push<PhoneSignInOutcome>(
      MaterialPageRoute(
        builder: (_) => PhoneSignInScreen(client: widget.phoneSignInClient),
      ),
    );
    if (!mounted || outcome == null || !outcome.signedIn) return;
    await _load();
  }

  Future<void> _verifyPhone() async {
    final verified = await pushRootNamed<bool>(
      context,
      '/verify-phone',
      arguments: const PhoneVerificationArguments(),
    );
    if (!mounted || verified != true) return;
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: AppColors.lightBg,
      appBar: AppBar(
        leading: const AppBackButton(),
        title: Text(l10n.phaMyPackagesTitle),
      ),
      body: SafeArea(child: _body(l10n)),
    );
  }

  Widget _body(AppLocalizations l10n) {
    switch (_state) {
      case _State.loading:
        return const Center(
          child: CircularProgressIndicator(key: Key('my-packages-loading')),
        );
      case _State.signedOut:
        return _Message(
          key: const Key('my-packages-signed-out'),
          icon: Icons.phone_iphone_outlined,
          text: l10n.phaSignInToSee,
          action: AsyncActionButton.filled(
            onPressed: _signIn,
            label: l10n.phaSignInWithPhone,
            icon: Icons.login,
          ),
        );
      case _State.noVerifiedPhone:
        return _Message(
          key: const Key('my-packages-no-phone'),
          icon: Icons.verified_user_outlined,
          text: l10n.phaErrNoVerifiedPhone,
          action: AsyncActionButton.filled(
            onPressed: _verifyPhone,
            label: l10n.verifyPhone,
            icon: Icons.phone_iphone_outlined,
          ),
        );
      case _State.failed:
        final error = _error;
        return _Message(
          key: const Key('my-packages-failed'),
          icon: Icons.cloud_off_outlined,
          text: error is PhoneAccountFailure && error.reason.isNotEmpty
              ? phoneAccountErrorText(l10n, error)
              : l10n.phaLoadFailed,
          action: AsyncActionButton.filled(
            key: const Key('my-packages-retry'),
            onPressed: _load,
            label: l10n.retry,
            icon: Icons.refresh,
          ),
        );
      case _State.ready:
        return RefreshIndicator(onRefresh: _load, child: _list(l10n));
    }
  }

  Widget _list(AppLocalizations l10n) {
    if (_sections.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          _Message(
            key: const Key('my-packages-empty'),
            icon: Icons.inventory_2_outlined,
            title: l10n.phaEmptyTitle,
            text: _lastTwo.isEmpty
                ? l10n.phaEmptyBodyPlain
                : l10n.phaEmptyBody(_lastTwo),
          ),
        ],
      );
    }
    final children = <Widget>[];
    void section(String key, String title, List<MyShipmentGroup> groups) {
      if (groups.isEmpty) return;
      children.add(_SectionTitle(key: Key(key), text: title));
      for (final group in groups) {
        children.add(
          _BusinessHeader(
            name: group.businessName.isEmpty
                ? l10n.phaBusinessUnknown
                : group.businessName,
          ),
        );
        for (final item in group.items) {
          children.add(
            _ShipmentCard(
              key: ValueKey('my-package:${item.key}'),
              item: item,
              reporting: _reporting.contains(item.key),
              onNotMine: () => _confirmNotMine(item),
              onRate: item.canRateCompany ? () => _rate(item) : null,
              pointsOn: _pointsOn == true,
              onOpen: item.isParking && item.trackingCode.isNotEmpty
                  ? () => _openTracking(item)
                  : null,
            ),
          );
        }
      }
    }

    section('my-packages-mine', l10n.phaSectionMine, _sections.mine);
    section(
      'my-packages-coming',
      l10n.phaSectionComingToYou,
      _sections.comingToYou,
    );
    if (_next != null) {
      children.add(
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.md),
          child: AsyncActionButton.outlined(
            key: const Key('my-packages-show-more'),
            onPressed: _loadMore,
            label: l10n.phaShowMore,
            loadingLabel: l10n.phaLoadingMore,
            icon: Icons.expand_more,
          ),
        ),
      );
    }
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.sm,
        AppSpacing.lg,
        AppSpacing.xl,
      ),
      children: children,
    );
  }
}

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
      : guestTrackingServiceLabel(l10n, service);
}

class _ShipmentCard extends StatelessWidget {
  const _ShipmentCard({
    super.key,
    required this.item,
    required this.reporting,
    required this.onNotMine,
    this.onRate,
    this.pointsOn = false,
    this.onOpen,
  });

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

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.md, bottom: AppSpacing.xs),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 18,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
      ),
    );
  }
}

class _BusinessHeader extends StatelessWidget {
  const _BusinessHeader({required this.name});

  final String name;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm, bottom: AppSpacing.xs),
      child: Row(
        children: [
          const Icon(
            Icons.storefront_outlined,
            size: 16,
            color: AppColors.cobaltDeep,
          ),
          const SizedBox(width: AppSpacing.xs),
          Expanded(
            child: Text(
              name,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.cobaltDeep,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({
    super.key,
    required this.icon,
    required this.text,
    this.title,
    this.action,
  });

  final IconData icon;
  final String text;
  final String? title;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 44, color: AppColors.cobalt),
            const SizedBox(height: AppSpacing.md),
            if (title != null) ...[
              Text(
                title!,
                textAlign: TextAlign.center,
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: AppSpacing.xs),
            ],
            Text(
              text,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: AppColors.lightMuted,
                height: 1.4,
              ),
            ),
            if (action != null) ...[
              const SizedBox(height: AppSpacing.lg),
              action!,
            ],
          ],
        ),
      ),
    );
  }
}
