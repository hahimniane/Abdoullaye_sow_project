import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../models/guest_tracking_result.dart';
import '../utils/date_display.dart';
import '../models/customer_order.dart';
import '../providers/auth_provider.dart';
import '../services/business_review_service.dart';
import '../services/guest_tracking_service.dart'
    show GuestTrackingLookupService;
import '../services/notification_routing.dart';
import '../services/phone_account_service.dart';
import '../services/phone_accounts.dart';
import '../services/points_service.dart';
import '../services/support_service.dart' show SupportRepository;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/root_navigation.dart';
import '../widgets/app_back_button.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/async_action_button.dart';
import '../widgets/guest_tracking_lookup.dart' show GuestTrackingLookupPage;
import '../services/page_videos.dart' show PageVideoIds;
import '../widgets/my_shipment_card.dart';
import '../widgets/page_video.dart';
import '../widgets/phone_account_widgets.dart';
import '../widgets/support_entry_button.dart';
import 'phone_sign_in_screen.dart' show PhoneSignInClient;
import 'phone_verification_screen.dart' show PhoneVerificationArguments;
import 'review_composer_screen.dart';
import 'tracking_screen.dart';

/// One order source: the documents of [collection] whose [field] is [uid].
typedef OrdersQuerySource =
    Stream<List<DocumentSnapshot<Map<String, dynamic>>>> Function(
      String collection,
      String field,
      String uid,
    );

Stream<List<DocumentSnapshot<Map<String, dynamic>>>> _firestoreOrdersSource(
  String collection,
  String field,
  String uid,
) => FirebaseFirestore.instance
    .collection(collection)
    .where(field, isEqualTo: uid)
    .snapshots()
    .map((snap) => snap.docs);

/// "My activity": every paid transaction (cars, barrels, freight, transport,
/// parking) from the account, plus every package, request and parked car any
/// business recorded with the account's verified phone number, in ONE
/// searchable, type-filtered list, newest first. A record both sources know
/// shows once, as the account's (richer) order card.
///
/// One entry of the merged list: an account order or a phone-only record.
class _Entry {
  const _Entry.order(CustomerOrder this.order) : item = null;
  const _Entry.item(MyShipmentItem this.item) : order = null;

  final CustomerOrder? order;
  final MyShipmentItem? item;

  DateTime get when =>
      order?.createdAt ??
      item?.createdAt ??
      DateTime.fromMillisecondsSinceEpoch(0);

  /// Breaks ties between equal (or missing) timestamps: a fixed order.
  String get tieKey => order?.id ?? item!.key;
}

/// A phone record's order type for the type chips; null for Laawol packages
/// and package requests (they have the Packages filter).
OrderType? _phoneItemType(MyShipmentItem item) {
  if (item.isPackageRequest) return null;
  return switch (item.serviceType) {
    GuestTrackingServiceType.barrel ||
    GuestTrackingServiceType.sharedBarrel => OrderType.barrel,
    GuestTrackingServiceType.freight ||
    GuestTrackingServiceType.freightQuote => OrderType.freight,
    GuestTrackingServiceType.transport => OrderType.transport,
    GuestTrackingServiceType.parking => OrderType.parking,
    _ => null,
  };
}

bool _isPackageItem(MyShipmentItem item) =>
    item.isPackageRequest || item.collection == 'containerLines';

enum _PhoneState { idle, loading, ready, noPhone, failed }

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({
    super.key,
    this.showBackButton = false,
    this.initialArgs,
    this.querySource = _firestoreOrdersSource,
    this.reviewedKeysSource,
    this.phoneService,
    this.guestTrackingService,
    this.phoneSignInClient,
    this.reviewService,
    this.pointsService,
    this.initialPackagesFilter = false,
    this.supportRepository,
    this.loadTimeout = const Duration(seconds: 20),
  });

  /// The phone-account callable's stand-in (tests hand in their own).
  final PhoneAccountService? phoneService;

  /// For tests: the code lookup a tapped parked car opens.
  final GuestTrackingLookupService? guestTrackingService;

  /// For tests: the sign-in the tracking page offers.
  final PhoneSignInClient? phoneSignInClient;

  /// For tests: the review sender "Rate this company" uses.
  final BusinessReviewService? reviewService;

  /// For tests: tells whether Laawol points are on.
  final PointsService? pointsService;

  /// For tests: the support chat the order cards open.
  final SupportRepository? supportRepository;

  /// Opens with the Packages filter on (the old "My packages" links and
  /// notifications land here).
  final bool initialPackagesFilter;

  /// Neither the account's lists nor the phone's first page may spin
  /// forever: after this they read as a failure with Retry.
  final Duration loadTimeout;

  final bool showBackButton;
  final OrdersScreenArguments? initialArgs;

  /// Where the orders come from; tests hand in their own.
  final OrdersQuerySource querySource;

  /// The review keys of this person; tests hand in their own.
  final Stream<Set<String>> Function()? reviewedKeysSource;

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  OrderType? _typeFilter;
  OrderStatus? _statusFilter;
  late bool _packagesOnly = widget.initialPackagesFilter;
  OrdersScreenArguments? _args;
  bool _appliedArgs = false;
  bool _openedFocus = false;

  final List<StreamSubscription<dynamic>> _subscriptions = [];
  final BusinessReviewService _reviewService = BusinessReviewService();
  String? _subscribedUid;

  /// A source failed (offline, permission, missing index): the screen says
  /// so with a Retry, rather than reading as "no orders".
  bool _failed = false;
  List<DocumentSnapshot<Map<String, dynamic>>>? _cars;
  List<DocumentSnapshot<Map<String, dynamic>>>? _barrels;
  List<DocumentSnapshot<Map<String, dynamic>>>? _freight;
  List<DocumentSnapshot<Map<String, dynamic>>>? _transport;
  List<DocumentSnapshot<Map<String, dynamic>>>? _parking;
  List<DocumentSnapshot<Map<String, dynamic>>>? _priceRequests;
  Set<String> _reviewedKeys = const {};

  // --- the phone's records (packages, requests, parked cars) ---
  late final PhoneAccountService _phone =
      widget.phoneService ?? const PhoneAccountService();
  _PhoneState _phoneState = _PhoneState.idle;
  List<MyShipmentItem> _phoneItems = const [];
  MyShipmentsCursor? _phoneNext;
  int _phoneGeneration = 0;
  String? _phoneKey;
  final Set<String> _reporting = {};

  /// Null until asked (only when a package can be rated); true = points on.
  bool? _pointsOn;
  Timer? _safety;

  // The merged list, rebuilt once per data change (never per build).
  List<CustomerOrder> _orders = const [];
  List<_Entry> _entries = const [];
  Set<OrderStatus> _presentStatuses = const {};
  bool _hasPackages = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _args ??=
        widget.initialArgs ??
        (ModalRoute.of(context)?.settings.arguments is OrdersScreenArguments
            ? ModalRoute.of(context)!.settings.arguments
                  as OrdersScreenArguments
            : null);
    if (!_appliedArgs && _args != null) {
      _appliedArgs = true;
      _typeFilter = _orderTypeForInnerTab(_args!);
    }
    // Watching the account: signing in later (or as someone else) starts
    // the right subscriptions; signing out stops them.
    final auth = context.watch<AuthProvider>();
    _syncSubscriptions(auth.user?.uid);
    _syncPhone(auth);
  }

  /// Starts (or stops) the phone's list when the account or its verified
  /// phone changes.
  void _syncPhone(AuthProvider auth) {
    final uid = auth.user?.uid;
    final verified = uid != null && auth.phoneVerified;
    final key = uid == null ? '' : '$uid:$verified';
    if (key == _phoneKey) return;
    _phoneKey = key;
    _phoneGeneration++;
    _phoneItems = const [];
    _phoneNext = null;
    if (uid == null) {
      _phoneState = _PhoneState.idle;
    } else if (!verified) {
      _phoneState = _PhoneState.noPhone;
    } else {
      _phoneState = _PhoneState.loading;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _loadPhone();
      });
    }
    _recompute();
  }

  void _cancelSubscriptions() {
    for (final sub in _subscriptions) {
      sub.cancel();
    }
    _subscriptions.clear();
  }

  void _syncSubscriptions(String? uid) {
    if (uid == _subscribedUid) return;
    _cancelSubscriptions();
    _subscribedUid = uid;
    _failed = false;
    _cars = _barrels = _freight = _transport = _parking = _priceRequests = null;
    _reviewedKeys = const {};
    _safety?.cancel();
    _safety = null;
    _recompute();
    if (uid == null) return;
    // A source that never answers must end in Retry, not a spinner.
    _safety = Timer(widget.loadTimeout, () {
      if (mounted && _loading && !_failed) setState(() => _failed = true);
    });

    void listen(
      String collection,
      String field,
      void Function(List<DocumentSnapshot<Map<String, dynamic>>>) assign,
    ) {
      _subscriptions.add(
        widget
            .querySource(collection, field, uid)
            .listen(
              (docs) {
                if (!mounted) return;
                setState(() {
                  assign(docs);
                  _recompute();
                });
              },
              onError: (Object error) {
                debugPrint('Orders: $collection failed: $error');
                if (mounted) setState(() => _failed = true);
              },
            ),
      );
    }

    listen('carPurchases', 'buyerUid', (docs) => _cars = docs);
    listen('barrelShipments', 'customerUid', (docs) => _barrels = docs);
    listen('freightShipments', 'customerUid', (docs) => _freight = docs);
    listen('transportRequests', 'customerUid', (docs) => _transport = docs);
    listen('parkedCars', 'customerUid', (docs) => _parking = docs);
    listen(
      'freightQuoteRequests',
      'customerUid',
      (docs) => _priceRequests = docs,
    );
    _subscriptions.add(
      (widget.reviewedKeysSource?.call() ??
              _reviewService.reviewedOrderKeysForCurrentUser())
          .listen((keys) {
            if (mounted) setState(() => _reviewedKeys = keys);
          }, onError: (_) {}),
    );
  }

  void _retry() {
    final uid = _subscribedUid;
    setState(() {
      _subscribedUid = null;
      _syncSubscriptions(uid);
    });
    if (_phoneState != _PhoneState.noPhone && _phoneState != _PhoneState.idle) {
      unawaited(_loadPhone());
    }
  }

  // ---------------------------------------------------------------- phone

  /// Pull to refresh (kept from the old My packages list).
  Future<void> _pullToRefresh() async {
    if (_phoneState == _PhoneState.noPhone || _phoneState == _PhoneState.idle) {
      return;
    }
    await _loadPhone();
  }

  Future<void> _loadPhone() async {
    final generation = ++_phoneGeneration;
    if (_phoneState != _PhoneState.loading) {
      setState(() => _phoneState = _PhoneState.loading);
    }
    try {
      final page = await _phone.myShipments().timeout(widget.loadTimeout);
      if (!mounted || generation != _phoneGeneration) return;
      setState(() {
        if (_phoneItems.isEmpty) {
          _phoneItems = page.items;
          _phoneNext = page.nextCursor;
        } else {
          // A refresh keeps the pages Show more loaded: page 1 updates
          // its rows by key, everything else stays, and a cursor that was
          // further along is kept.
          final fresh = {for (final i in page.items) i.key: i};
          final seen = <String>{};
          _phoneItems = [
            for (final row in _phoneItems)
              if (seen.add(row.key)) fresh[row.key] ?? row,
            for (final i in page.items)
              if (seen.add(i.key)) i,
          ];
          final old = _phoneNext;
          final next = page.nextCursor;
          if (old != null && (next == null || old.beforeMs <= next.beforeMs)) {
            _phoneNext = old;
          } else if (old != null) {
            _phoneNext = next;
          }
        }
        _phoneState = _PhoneState.ready;
        _recompute();
      });
      unawaited(_checkPoints());
    } catch (error) {
      if (!mounted || generation != _phoneGeneration) return;
      final reason = error is PhoneAccountFailure ? error.reason : '';
      setState(() {
        _phoneState =
            reason == PhoneRefusalReason.noVerifiedPhone ||
                reason == PhoneRefusalReason.signInRequired
            ? _PhoneState.noPhone
            : _PhoneState.failed;
        _recompute();
      });
    }
  }

  Future<void> _loadMorePhone() async {
    final cursor = _phoneNext;
    if (cursor == null) return;
    final generation = _phoneGeneration;
    try {
      final page = await _phone
          .myShipments(cursor: cursor)
          .timeout(widget.loadTimeout);
      if (!mounted || generation != _phoneGeneration) return;
      setState(() {
        _phoneItems = appendShipmentPage(_phoneItems, page.items);
        _phoneNext = page.nextCursor;
        _recompute();
      });
    } catch (error) {
      if (!mounted) return;
      showErrorSnackBar(
        context,
        phoneAccountErrorText(AppLocalizations.of(context)!, error),
      );
    }
  }

  Future<void> _verifyPhone() async {
    final verified = await pushRootNamed<bool>(
      context,
      '/verify-phone',
      arguments: const PhoneVerificationArguments(),
    );
    if (!mounted || verified != true) return;
    // Verifying changes the account's phone state, which already starts the
    // load (see _syncPhone): load here only if that has not happened.
    if (_phoneState == _PhoneState.loading) return;
    await _loadPhone();
  }

  /// Asked once, and only when a card offers "Rate this company".
  Future<void> _checkPoints() async {
    if (_pointsOn != null || !_phoneItems.any((i) => i.canRateCompany)) return;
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
    // A split package is several rows under one rating: all its lines
    // from this business read as rated.
    setState(() {
      _phoneItems = [
        for (final row in _phoneItems)
          if (row.key == item.key ||
              (row.reviewRelatedId == item.reviewRelatedId &&
                  row.businessId == item.businessId))
            row.copyWithReviewed()
          else
            row,
      ];
      _recompute();
    });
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
      await _phone.reportNotMine(key: item.key, role: item.role);
      if (!mounted) return;
      setState(() {
        _phoneItems = [
          for (final row in _phoneItems)
            if (row.key != item.key) row,
        ];
        _recompute();
      });
      showSuccessSnackBar(context, l10n.phaNotMineDone);
    } catch (error) {
      if (!mounted) return;
      showErrorSnackBar(context, phoneAccountErrorText(l10n, error));
    } finally {
      if (mounted) setState(() => _reporting.remove(item.key));
    }
  }

  /// A parked car's card opens that car's tracking page.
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

  /// Merges both sources once per data change: account orders, plus phone
  /// records the account does not already show (same collection + doc id),
  /// newest first.
  void _recompute() {
    final orders = _allOrders();
    final accountKeys = _accountKeys();
    final entries =
        <_Entry>[
          for (final o in orders) _Entry.order(o),
          for (final i in _phoneItems)
            if (!accountKeys.contains(i.key)) _Entry.item(i),
        ]..sort((a, b) {
          final byTime = b.when.compareTo(a.when);
          return byTime != 0 ? byTime : a.tieKey.compareTo(b.tieKey);
        });
    _orders = orders;
    _entries = entries;
    _presentStatuses = {for (final o in orders) o.status};
    _hasPackages = entries.any(
      (e) => e.item != null && _isPackageItem(e.item!),
    );
    // A filter whose rows are gone must never strand the list: the status
    // chip row hides below two statuses, and Packages with no packages is
    // an empty page. (Not while the phone side is still unknown.)
    if (_statusFilter != null && !_presentStatuses.contains(_statusFilter)) {
      _statusFilter = null;
    }
    if (_packagesOnly &&
        !_hasPackages &&
        _phoneState != _PhoneState.loading &&
        _phoneState != _PhoneState.idle) {
      _packagesOnly = false;
    }
  }

  /// "collection/docId" of every record the account's listeners returned.
  Set<String> _accountKeys() {
    final keys = <String>{};
    void add(
      String collection,
      List<DocumentSnapshot<Map<String, dynamic>>>? l,
    ) {
      for (final doc in l ?? const []) {
        keys.add('$collection/${doc.id}');
      }
    }

    add('carPurchases', _cars);
    add('barrelShipments', _barrels);
    add('freightShipments', _freight);
    add('transportRequests', _transport);
    add('parkedCars', _parking);
    add('freightQuoteRequests', _priceRequests);
    return keys;
  }

  @override
  void dispose() {
    _cancelSubscriptions();
    _safety?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  bool get _loading =>
      _cars == null ||
      _barrels == null ||
      _freight == null ||
      _transport == null ||
      _parking == null ||
      _priceRequests == null;

  List<CustomerOrder> _allOrders() {
    final orders = <CustomerOrder>[];
    // One malformed document (e.g. a legacy or hand-edited record missing a
    // required field) must not blank out every other order on this screen -
    // skip just that record and keep going.
    void addSafely(
      String collection,
      String docId,
      CustomerOrder Function() build,
    ) {
      try {
        orders.add(build());
      } catch (error) {
        debugPrint('Skipping malformed $collection/$docId order: $error');
      }
    }

    for (final doc in _cars ?? const []) {
      addSafely(
        'carPurchases',
        doc.id,
        () => CustomerOrder.fromCarPurchase(doc),
      );
    }
    for (final doc in _freight ?? const []) {
      addSafely(
        'freightShipments',
        doc.id,
        () => CustomerOrder.fromFreight(doc),
      );
    }
    for (final doc in _transport ?? const []) {
      addSafely(
        'transportRequests',
        doc.id,
        () => CustomerOrder.fromTransport(doc),
      );
    }
    for (final doc in _parking ?? const []) {
      // A car the lot voided (entered by mistake) is not the customer's
      // order: it drops out, as the server's own customer reads do.
      if (doc.data()?['voided'] == true) continue;
      addSafely('parkedCars', doc.id, () => CustomerOrder.fromParking(doc));
    }
    for (final doc in _priceRequests ?? const []) {
      addSafely(
        'freightQuoteRequests',
        doc.id,
        () => CustomerOrder.fromPriceRequest(doc),
      );
    }
    final barrelGroups =
        <String, List<DocumentSnapshot<Map<String, dynamic>>>>{};
    for (final doc in _barrels ?? const []) {
      final orderId = (doc.data()?['orderId'] as String?)?.trim();
      final key = orderId != null && orderId.isNotEmpty
          ? 'order:$orderId'
          : 'ship:${doc.id}';
      barrelGroups.putIfAbsent(key, () => []).add(doc);
    }
    for (final group in barrelGroups.values) {
      addSafely(
        'barrelShipments',
        group.first.id,
        () => CustomerOrder.fromBarrelGroup(group),
      );
    }
    orders.sort((a, b) {
      final byTime = b.createdAt.compareTo(a.createdAt);
      return byTime != 0 ? byTime : a.id.compareTo(b.id);
    });
    return orders;
  }

  bool _matchesEntry(_Entry e, AppLocalizations l10n) {
    final order = e.order;
    if (order != null) return !_packagesOnly && _matches(order);
    final item = e.item!;
    if (_packagesOnly && !_isPackageItem(item)) return false;
    if (_typeFilter != null && _phoneItemType(item) != _typeFilter) {
      return false;
    }
    // Phone records carry no order status.
    if (_statusFilter != null) return false;
    if (_query.isEmpty) return true;
    final q = _query.toLowerCase();
    return item.trackingCode.toLowerCase().contains(q) ||
        item.businessName.toLowerCase().contains(q) ||
        item.vehicleLabel.toLowerCase().contains(q) ||
        myShipmentServiceText(l10n, item).toLowerCase().contains(q) ||
        item.parts.any((p) => p.trackingCode.toLowerCase().contains(q));
  }

  bool _matches(CustomerOrder order) {
    if (_typeFilter != null && order.type != _typeFilter) return false;
    if (_statusFilter != null && order.status != _statusFilter) return false;
    if (_query.isEmpty) return true;
    final q = _query.toLowerCase();
    return order.title.toLowerCase().contains(q) ||
        order.businessName.toLowerCase().contains(q) ||
        order.subtitle.toLowerCase().contains(q) ||
        (order.trackingCode?.toLowerCase().contains(q) ?? false);
  }

  void _openReview(CustomerOrder order) {
    Navigator.pushNamed(
      context,
      '/leave-review',
      arguments: ReviewComposerArguments(
        relatedCollection: order.relatedCollection,
        relatedId: order.relatedId,
        businessId: order.businessId,
        businessName: order.businessName,
        orderTitle: order.title,
      ),
    );
  }

  OrderType? _orderTypeForInnerTab(OrdersScreenArguments args) {
    switch (args.innerTab) {
      case 'barrels':
        return OrderType.barrel;
      case 'freight':
        return OrderType.freight;
      case 'transport':
        return OrderType.transport;
      case 'cars':
        return args.focusCollection == 'parkedCars'
            ? OrderType.parking
            : OrderType.car;
      default:
        return null;
    }
  }

  void _openFocusedOrder(List<CustomerOrder> orders) {
    final focusId = _args?.focusId;
    if (_openedFocus || focusId == null || focusId.isEmpty) return;
    CustomerOrder? match;
    for (final order in orders) {
      if (order.relatedId == focusId || order.id == focusId) {
        match = order;
        break;
      }
    }
    if (match == null) return;
    _openedFocus = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _open(match!);
    });
  }

  void _open(CustomerOrder order) {
    if (order.hasDetail) {
      Navigator.pushNamed(
        context,
        order.detailRoute!,
        arguments: order.detailArgument,
      );
    } else if (order.trackable) {
      // Prefer the tracking code over the document id: the signed-in list
      // matches either, but a guest's lookup only understands codes - an id
      // left a guest on a blank search for an order they had already paid.
      final code = order.trackingCode?.trim() ?? '';
      Navigator.pushNamed(
        context,
        '/tracking',
        arguments: code.isNotEmpty
            ? TrackingScreenArguments(shipmentId: code)
            : (order.type == OrderType.freight
                  ? TrackingScreenArguments(shipmentId: order.relatedId)
                  : null),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (context.watch<AuthProvider>().user == null) {
      return Scaffold(
        backgroundColor: AppColors.lightBg,
        body: SafeArea(
          child: Column(
            children: [
              _OrdersHeader(
                title: l10n.myActivityTitle,
                showBackButton: widget.showBackButton,
              ),
              Expanded(
                child: _OrdersEmpty(
                  key: const Key('orders-signed-out'),
                  message: l10n.signInToAccount,
                  actionLabel: l10n.signIn,
                  onAction: () => Navigator.pushNamed(context, '/login'),
                ),
              ),
            ],
          ),
        ),
      );
    }
    final orders = _orders;
    _openFocusedOrder(orders);
    final presentTypes = {
      for (final o in orders) o.type,
      for (final e in _entries)
        if (e.item != null) ?_phoneItemType(e.item!),
    };
    final presentStatuses = _presentStatuses;
    final hasPackages = _hasPackages;
    final filtered = _entries.where((e) => _matchesEntry(e, l10n)).toList();
    final phoneLoading = _phoneState == _PhoneState.loading;

    return Scaffold(
      backgroundColor: AppColors.lightBg,
      body: SafeArea(
        child: Column(
          children: [
            _OrdersHeader(
              title: l10n.myActivityTitle,
              showBackButton: widget.showBackButton,
            ),
            // "How this page works" (docs/PAGE_VIDEOS.md).
            const PageVideoButton(
              pageId: PageVideoIds.activity,
              padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
            ),
            _OrdersSearchField(
              controller: _searchController,
              hint: l10n.ordersSearchHint,
              onChanged: (value) => setState(() => _query = value.trim()),
              onClear: () => setState(() {
                _searchController.clear();
                _query = '';
              }),
            ),
            if (presentTypes.length + (hasPackages ? 1 : 0) > 1)
              _TypeChips(
                present: presentTypes,
                selected: _typeFilter,
                allLabel: l10n.filterAll,
                showPackages: hasPackages,
                packagesSelected: _packagesOnly,
                packagesLabel: l10n.myActivityPackagesFilter,
                onSelected: (type) => setState(() {
                  _typeFilter = type;
                  _packagesOnly = false;
                }),
                onPackages: () => setState(() {
                  _typeFilter = null;
                  _statusFilter = null;
                  _packagesOnly = true;
                }),
              ),
            if (presentStatuses.length > 1)
              _StatusChips(
                present: presentStatuses,
                selected: _statusFilter,
                allLabel: l10n.filterAll,
                onSelected: (status) => setState(() => _statusFilter = status),
              ),
            if (_phoneState == _PhoneState.noPhone) _phoneHint(l10n),
            if (_phoneState == _PhoneState.failed) _phoneRetry(l10n),
            Expanded(child: _body(l10n, filtered, phoneLoading)),
          ],
        ),
      ),
    );
  }

  /// The list area. An account failure replaces the body only when there is
  /// nothing else to show; with packages loaded it is an inline row.
  Widget _body(
    AppLocalizations l10n,
    List<_Entry> filtered,
    bool phoneLoading,
  ) {
    if (_failed && _phoneItems.isEmpty) {
      return _OrdersEmpty(
        key: const Key('orders-error'),
        message: l10n.ordersLoadError,
        actionLabel: l10n.retry,
        onAction: _retry,
      );
    }
    if (!_failed && (_loading || (phoneLoading && filtered.isEmpty))) {
      return const Center(
        child: CircularProgressIndicator(key: Key('activity-loading')),
      );
    }
    final errorRow = _failed;
    final more = _phoneNext != null;
    if (filtered.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (errorRow) _accountErrorRow(l10n),
          Expanded(
            child: _OrdersEmpty(
              message: _entries.isEmpty ? l10n.ordersEmpty : l10n.ordersNoMatch,
            ),
          ),
          if (more)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
              child: _showMore(l10n),
            ),
        ],
      );
    }
    final lead = errorRow ? 1 : 0;
    // Pull down: packages read again (orders are live).
    return RefreshIndicator(
      key: const Key('activity-refresh'),
      onRefresh: _pullToRefresh,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        itemCount: lead + filtered.length + (more ? 1 : 0),
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          if (index < lead) return _accountErrorRow(l10n);
          final at = index - lead;
          if (at == filtered.length) return _showMore(l10n);
          return _entryCard(filtered[at]);
        },
      ),
    );
  }

  /// The account's orders failed but packages loaded: say so inline.
  Widget _accountErrorRow(AppLocalizations l10n) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
    child: Container(
      key: const Key('orders-error'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 20,
            color: AppColors.muted,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              l10n.ordersLoadError,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
          TextButton(
            key: const Key('orders-action'),
            onPressed: _retry,
            child: Text(l10n.retry),
          ),
        ],
      ),
    ),
  );

  Widget _entryCard(_Entry entry) {
    final order = entry.order;
    if (order != null) {
      return _OrderCard(
        order: order,
        onTap: () => _open(order),
        reviewed: _reviewedKeys.contains(
          '${order.relatedCollection}_${order.relatedId}',
        ),
        onLeaveReview: () => _openReview(order),
        supportRepository: widget.supportRepository,
      );
    }
    final item = entry.item!;
    return MyShipmentCard(
      key: ValueKey('my-package:${item.key}'),
      item: item,
      reporting: _reporting.contains(item.key),
      onNotMine: () => _confirmNotMine(item),
      onRate: item.canRateCompany ? () => _rate(item) : null,
      pointsOn: _pointsOn == true,
      showBusiness: true,
      showComing: true,
      onOpen: item.isParking && item.trackingCode.isNotEmpty
          ? () => _openTracking(item)
          : null,
    );
  }

  Widget _showMore(AppLocalizations l10n) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.sm),
    child: AsyncActionButton.outlined(
      key: const Key('my-packages-show-more'),
      onPressed: _loadMorePhone,
      label: l10n.phaShowMore,
      loadingLabel: l10n.phaLoadingMore,
      icon: Icons.expand_more,
    ),
  );

  /// Signed in without a verified phone: the orders still show; this quiet
  /// row says what a phone number adds.
  Widget _phoneHint(AppLocalizations l10n) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
    child: Container(
      key: const Key('activity-phone-hint'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.phone_iphone_outlined,
            size: 20,
            color: AppColors.cobaltDeep,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              l10n.myActivityAddPhoneHint,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
          TextButton(
            key: const Key('activity-verify-phone'),
            onPressed: _verifyPhone,
            child: Text(l10n.verifyPhone),
          ),
        ],
      ),
    ),
  );

  /// The packages could not load: the orders stay, with a Retry for these.
  Widget _phoneRetry(AppLocalizations l10n) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
    child: Container(
      key: const Key('activity-phone-failed'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 20,
            color: AppColors.muted,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              l10n.phaLoadFailed,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
          TextButton(
            key: const Key('activity-phone-retry'),
            onPressed: _loadPhone,
            child: Text(l10n.retry),
          ),
        ],
      ),
    ),
  );
}

({IconData icon, Color color}) _typeVisual(OrderType type) {
  switch (type) {
    case OrderType.car:
      return (icon: Icons.directions_car_outlined, color: AppColors.cobalt);
    case OrderType.barrel:
      return (icon: Icons.local_shipping_outlined, color: AppColors.saffron);
    case OrderType.freight:
      return (icon: Icons.inventory_2_outlined, color: AppColors.sage);
    case OrderType.transport:
      return (icon: Icons.car_rental_outlined, color: AppColors.cobaltMid);
    case OrderType.parking:
      return (icon: Icons.local_parking_outlined, color: AppColors.sage);
  }
}

String _typeLabel(AppLocalizations l10n, OrderType type) {
  switch (type) {
    case OrderType.car:
      return l10n.orderTypeCars;
    case OrderType.barrel:
      return l10n.orderTypeBarrels;
    case OrderType.freight:
      return l10n.orderTypeFreight;
    case OrderType.transport:
      return l10n.orderTypeTransport;
    case OrderType.parking:
      return l10n.orderTypeParking;
  }
}

({String label, Color color}) _statusVisual(
  AppLocalizations l10n,
  OrderStatus status,
) {
  switch (status) {
    case OrderStatus.inTransit:
      return (label: l10n.orderStatusInTransit, color: AppColors.cobalt);
    case OrderStatus.completed:
      return (label: l10n.orderStatusCompleted, color: AppColors.sage);
    case OrderStatus.cancelled:
      return (label: l10n.orderStatusCancelled, color: AppColors.errorRed);
    case OrderStatus.refunded:
      return (label: l10n.orderStatusRefunded, color: AppColors.warn);
    case OrderStatus.active:
      return (label: l10n.orderStatusActive, color: AppColors.cobaltMid);
    case OrderStatus.pending:
      return (label: l10n.orderStatusPending, color: AppColors.saffron);
  }
}

class _OrdersHeader extends StatelessWidget {
  const _OrdersHeader({required this.title, required this.showBackButton});

  final String title;
  final bool showBackButton;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 8, 16, 8),
      child: Row(
        children: [
          if (showBackButton)
            const AppBackButton()
          else
            const SizedBox(width: 12),
          Expanded(
            child: Text(
              title,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _OrdersSearchField extends StatelessWidget {
  const _OrdersSearchField({
    required this.controller,
    required this.hint,
    required this.onChanged,
    required this.onClear,
  });

  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
      child: TextField(
        controller: controller,
        onChanged: onChanged,
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: hint,
          prefixIcon: const Icon(Icons.search, size: 20),
          suffixIcon: controller.text.isEmpty
              ? null
              : IconButton(
                  icon: const Icon(Icons.close, size: 18),
                  onPressed: onClear,
                ),
          isDense: true,
          filled: true,
          fillColor: AppColors.paper,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 14,
            vertical: 12,
          ),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: AppColors.rule),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: AppColors.rule),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14),
            borderSide: const BorderSide(color: AppColors.cobalt, width: 1.5),
          ),
        ),
      ),
    );
  }
}

class _TypeChips extends StatelessWidget {
  const _TypeChips({
    required this.present,
    required this.selected,
    required this.allLabel,
    required this.onSelected,
    required this.showPackages,
    required this.packagesSelected,
    required this.packagesLabel,
    required this.onPackages,
  });

  final Set<OrderType> present;
  final OrderType? selected;
  final String allLabel;
  final ValueChanged<OrderType?> onSelected;
  final bool showPackages;
  final bool packagesSelected;
  final String packagesLabel;
  final VoidCallback onPackages;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final types = OrderType.values.where(present.contains).toList();
    return SizedBox(
      height: 42,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
        children: [
          _chip(allLabel, null, selected == null && !packagesSelected),
          if (showPackages) ...[
            const SizedBox(width: 8),
            GestureDetector(
              key: const Key('activity-filter-packages'),
              onTap: onPackages,
              child: _pill(packagesLabel, packagesSelected),
            ),
          ],
          for (final type in types) ...[
            const SizedBox(width: 8),
            _chip(_typeLabel(l10n, type), type, selected == type),
          ],
        ],
      ),
    );
  }

  Widget _chip(String label, OrderType? type, bool isSelected) {
    return GestureDetector(
      onTap: () => onSelected(type),
      child: _pill(label, isSelected),
    );
  }

  Widget _pill(String label, bool isSelected) {
    return Builder(
      builder: (_) => AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: isSelected ? AppColors.cobalt : AppColors.paper,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: isSelected ? AppColors.cobalt : AppColors.rule,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected ? Colors.white : AppColors.ink,
            fontWeight: FontWeight.w700,
            fontSize: 13,
          ),
        ),
      ),
    );
  }
}

class _StatusChips extends StatelessWidget {
  const _StatusChips({
    required this.present,
    required this.selected,
    required this.allLabel,
    required this.onSelected,
  });

  final Set<OrderStatus> present;
  final OrderStatus? selected;
  final String allLabel;
  final ValueChanged<OrderStatus?> onSelected;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final statuses = OrderStatus.values.where(present.contains).toList();
    return SizedBox(
      height: 42,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
        children: [
          _chip(allLabel, null, selected == null, AppColors.cobalt),
          for (final status in statuses) ...[
            const SizedBox(width: 8),
            _chip(
              _statusVisual(l10n, status).label,
              status,
              selected == status,
              _statusVisual(l10n, status).color,
            ),
          ],
        ],
      ),
    );
  }

  Widget _chip(
    String label,
    OrderStatus? status,
    bool isSelected,
    Color color,
  ) {
    return GestureDetector(
      onTap: () => onSelected(status),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: isSelected ? color : AppColors.paper,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: isSelected ? color : AppColors.rule),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected ? Colors.white : AppColors.ink,
            fontWeight: FontWeight.w700,
            fontSize: 13,
          ),
        ),
      ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({
    required this.order,
    required this.onTap,
    required this.reviewed,
    required this.onLeaveReview,
    this.supportRepository,
  });

  final SupportRepository? supportRepository;
  final CustomerOrder order;
  final VoidCallback onTap;
  final bool reviewed;
  final VoidCallback onLeaveReview;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final visual = _typeVisual(order.type);
    final status = _statusVisual(l10n, order.status);
    final currency = NumberFormat.simpleCurrency(
      name: order.currency.toUpperCase(),
    );
    final date = displayDate(order.createdAt, dateLocaleOf(context));
    final tappable = order.hasDetail || order.trackable;

    return Material(
      color: AppColors.paper,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: tappable ? onTap : null,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.rule),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: visual.color.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(13),
                    ),
                    child: Icon(visual.icon, color: visual.color, size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                order.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 15.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.ink,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            _StatusPill(
                              label: status.label,
                              color: status.color,
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          [
                            order.businessName,
                            if (order.amount > 0) currency.format(order.amount),
                            date,
                          ].where((s) => s.isNotEmpty).join(' · '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: AppColors.muted,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (tappable)
                    const Padding(
                      padding: EdgeInsets.only(left: 6),
                      child: Icon(
                        Icons.chevron_right_rounded,
                        color: AppColors.muted,
                        size: 22,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: SupportEntryButton(
                      relatedCollection: order.relatedCollection,
                      relatedId: order.relatedId,
                      subject: l10n.supportChat,
                      relatedLabel: order.title,
                      compact: true,
                      supportRepository: supportRepository,
                    ),
                  ),
                  if (order.status == OrderStatus.completed) ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: reviewed
                          ? _ReviewedPill(label: l10n.orderReviewedBadge)
                          : AsyncActionButton.outlined(
                              onPressed: () => onLeaveReview(),
                              label: l10n.orderLeaveReviewCta,
                              icon: Icons.star_border_rounded,
                            ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontSize: 11.5,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _ReviewedPill extends StatelessWidget {
  const _ReviewedPill({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.sage.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.sage.withValues(alpha: 0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.star_rounded, color: AppColors.sage, size: 16),
          const SizedBox(width: 4),
          Text(
            label,
            style: const TextStyle(
              color: AppColors.sage,
              fontWeight: FontWeight.w700,
              fontSize: 12.5,
            ),
          ),
        ],
      ),
    );
  }
}

class _OrdersEmpty extends StatelessWidget {
  const _OrdersEmpty({
    super.key,
    required this.message,
    this.actionLabel,
    this.onAction,
  });

  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.receipt_long_outlined,
              size: 48,
              color: AppColors.muted,
            ),
            const SizedBox(height: 12),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: AppColors.muted,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              OutlinedButton(
                key: const Key('orders-action'),
                onPressed: onAction,
                child: Text(actionLabel!),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
