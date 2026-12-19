import 'dart:async';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/parked_car.dart';
import '../models/barrel_shipment.dart';
import '../models/transport_request.dart';
import '../models/business_service.dart' as business_services;
import '../providers/auth_provider.dart';
import '../widgets/void_record_sheet.dart';
import '../widgets/language_toggle.dart';
import '../widgets/async_action_button.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/business_parking_payment_badge.dart';
import '../l10n/app_localizations.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../services/whatsapp_conversations.dart'
    show SupportInboxList, WhatsAppFilter, showBusinessSupportTab;
import '../widgets/whatsapp_waiting_widgets.dart';
import '../services/business_activity_queries.dart';
import '../services/fleet.dart' show FleetAccess, showsFleetRow;
import '../services/fleet_tabs.dart';
import '../services/business_parking_entry.dart';
import '../services/business_service_overview.dart';
import '../services/business_today.dart' show todayShowsLedgerAlerts;
import '../services/container_manifest.dart';
import '../services/inventory.dart';
import '../services/shipping_home.dart';
import '../services/shop_home.dart';
import '../services/firestore_query_spec.dart';
import '../utils/business_parking_localization.dart';
import '../utils/business_permissions.dart';
import '../utils/date_display.dart';
import '../widgets/container_link_chip.dart';
import '../widgets/home_destinations.dart';
import '../widgets/customer_notification_bell.dart';
import 'business_assistant_screen.dart';
import 'business_today_screen.dart';
import 'business_growth_screen.dart';
import 'business_reviews_screen.dart';
import 'business_transport_screen.dart';
import 'containers_screen.dart';
import 'deliveries_home_screen.dart';
import 'inventory_screen.dart';
import 'invoices_screen.dart';
import 'parking_month_end_screen.dart';
import 'staff_balances_screen.dart';
import 'support_inbox_screen.dart';
import '../services/support_service.dart' show SupportInboxScope;
import '../widgets/received_by_options.dart';
import '../widgets/parking_welcome_sheet.dart';
import '../widgets/parking_whose_car.dart';
import '../services/parking_lots.dart';
import '../services/parking_team.dart';
import '../widgets/parking_lot_widgets.dart';
import 'office_locations_screen.dart';
import 'fleet_screen.dart';
import 'park_car_screen.dart';
import 'lot_ledger_screen.dart';
import 'shipping_home_section.dart';
import 'shop_home_section.dart';
import '../widgets/business_home_column.dart';
import '../widgets/waiting_requests_reminder.dart';
import '../services/business_home.dart';
import 'staff_car_management_screen.dart';

export '../services/business_service_overview.dart' show ServiceCategory;

IconData _categoryIcon(ServiceCategory category) {
  switch (category) {
    case ServiceCategory.parking:
      return Icons.local_parking;
    case ServiceCategory.barrels:
      return Icons.inventory_2;
    case ServiceCategory.freight:
      return Icons.inventory_2_outlined;
    case ServiceCategory.transport:
      return Icons.directions_car;
    case ServiceCategory.sales:
      return Icons.storefront;
    case ServiceCategory.all:
      return Icons.dashboard_outlined;
  }
}

String _categoryLabel(ServiceCategory category, AppLocalizations l10n) {
  switch (category) {
    case ServiceCategory.all:
      return l10n.filterAll;
    case ServiceCategory.parking:
      return l10n.filterParking;
    case ServiceCategory.barrels:
      return l10n.filterBarrels;
    case ServiceCategory.freight:
      return l10n.filterFreight;
    case ServiceCategory.transport:
      return l10n.filterTransport;
    case ServiceCategory.sales:
      return l10n.filterSales;
  }
}

class HomeMenu extends StatefulWidget {
  const HomeMenu({
    super.key,
    this.initialCategory,
    this.showBackButton = false,
    this.shopApprovalStatus,
  });

  /// A shop-only business's review state ('pending', 'changes_requested'),
  /// from the staff shell, which then leaves out its full-width banner: a
  /// shop can sell while it waits, so the home says so in a small note
  /// instead. Null for every other business (the banner stays).
  final String? shopApprovalStatus;

  /// Open on one service's list (a notification about freight lands on the
  /// freight list, not on "all").
  final ServiceCategory? initialCategory;

  /// True when pushed on top of the shell (from a notification) rather than
  /// shown as the Home tab, so there is a way back.
  final bool showBackButton;

  @override
  State<HomeMenu> createState() => _HomeMenuState();
}

class ActivityRecord {
  ActivityRecord({
    required this.category,
    required this.title,
    required this.subtitle,
    required this.date,
    this.payload,
  });

  final ServiceCategory category;
  final String title;
  final String subtitle;
  final DateTime date;
  final Object? payload;
}

/// One history list (completed and older records of one collection), read a
/// page at a time on request. Not live: history is what has already
/// happened, and the open work above it is.
class _HistoryPager {
  final List<QueryDocumentSnapshot<Map<String, dynamic>>> docs = [];
  bool hasMore = true;
}

class _HomeMenuState extends State<HomeMenu> {
  final List<ActivityRecord> _records = [];

  /// The live, OPEN work of each service - the only thing this screen
  /// listens to. It used to listen to every record the business ever had
  /// (and, for an admin, every business's), and paid a read per document on
  /// every open. Completed and older records arrive a page at a time through
  /// [_history] when someone asks for them.
  ///
  /// The tile counts read these lists, and they are exact: each tile counts
  /// open records (or, for parking, money still owed), and these queries are
  /// precisely the open records.
  final List<ParkedCar> _parkedCars = [];
  final Map<String, ParkedCar> _parkedOnLot = {};
  final Map<String, ParkedCar> _parkedUnsettled = {};
  final List<BarrelShipment> _barrelShipments = [];
  final List<ActivityRecord> _freightRecords = [];

  /// The statuses of the same freight documents `_freightRecords` was built
  /// from, kept alongside rather than on the record because the record's
  /// payload is the id the freight tap needs. No extra read: both come out of
  /// the one snapshot.
  final List<String> _freightStatuses = [];
  final List<TransportRequest> _transportRequests = [];

  /// The statuses of the `transportOpportunities` this business was invited to
  /// price and has not yet. A won job lives in `transportRequests`; a request
  /// nobody has quoted yet lives ONLY here.
  final List<String> _transportOpportunityStatuses = [];

  /// Completed and older records, per collection, loaded on request.
  final Map<BusinessHistoryCollection, _HistoryPager> _history = {};
  bool _historyLoading = false;

  /// Bumped whenever the records change, so the filtered feed and the tile
  /// counts are computed once per change rather than once per build.
  int _recordsVersion = 0;
  Object? _filteredKey;
  List<ActivityRecord> _filteredCache = const [];
  BusinessParkingTotals? _parkingTotalsCache;
  Object? _tilesKey;
  List<BusinessServiceTile> _tilesCache = const [];

  /// `businesses/{id}.mainWork`: the work the owner chose for the home to
  /// lead with. Null until it arrives, when it is missing, and when the read
  /// fails: the home then shows what it showed before the setting existed.
  String? _mainWork;
  StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? _mainWorkSub;

  bool _isLoading = true;
  Timer? _loadingSafety;
  ServiceCategory _selectedCategory = ServiceCategory.all;

  /// Two composable facets - which status kinds and which payment classes to
  /// keep - so the lot can ask "in the lot AND not paid" in one go. Only ever
  /// offered while parking is the selected category, and reset when the
  /// category changes so a narrowing can never be in force while its control is
  /// off screen.
  ParkingFacets _parkingFacets = const ParkingFacets();

  /// The console offers the same two layouts and opens on the dense one: a lot
  /// with thirty cars in it is answering "who owes me", and that is a question
  /// about a column, not about one card at a time.
  bool _parkingDenseList = true;

  /// The business's parking lots (docs/PARKING_LOTS.md), live, and the one
  /// the list is narrowed to ('' for every lot). A business with one lot never
  /// sees either.
  List<ParkingLot> _lots = const [];
  int _lotsVersion = 0;
  String _lotFilter = '';
  StreamSubscription<List<ParkingLot>>? _lotsSub;
  Object? _lotFiguresKey;
  List<ParkingLotFigures> _lotFiguresCache = const [];

  /// uid -> person, for the "Registered by" and "Received by" columns.
  Map<String, String> _staffNames = const {};

  /// Free text over tracking code, owner, car and VIN. A lot with a windscreen
  /// slip in its hand looks the car up by its code; without this the only way
  /// to find one was to scroll.
  String _parkingSearch = '';
  final TextEditingController _parkingSearchController =
      TextEditingController();

  /// "Which cars were parked that week." Either bound alone is a question in
  /// its own right ("everything from the 10th onwards"), so both are optional
  /// and independent. Reset with the payment filter when the category changes.
  DateTime? _parkedFrom;
  DateTime? _parkedTo;
  final List<StreamSubscription<QuerySnapshot<Map<String, dynamic>>>> _subs =
      [];
  StreamSubscription<QuerySnapshot>? _freightShipmentsSubscription;
  bool _parkedOnLotLoaded = false;
  bool _parkedUnsettledLoaded = false;

  /// VIN → where the car is as far as the containers know (loading in a box,
  /// or sailed on one). Built once per snapshot from the OPEN boxes and their
  /// lines - an arrived box makes no link, so its history is never read.
  List<ShippingContainer> _containers = const [];
  List<ContainerLine> _containerLines = const [];
  Map<String, ContainerVinLink> _containerLinks = const {};

  /// The lot's capacity, from the business record. Read once when parking is
  /// in scope; drives the "Spaces" tile, which stays hidden while it is zero
  /// (unknown) - exactly as the console does.
  int _parkingTotalSpaces = 0;
  bool _barrelsLoaded = false;
  bool _freightLoaded = false;
  bool _transportLoaded = false;
  bool _transportOpportunitiesLoaded = false;

  /// The business being viewed. Every query is confined to it - an admin who
  /// opens this screen sees the business they are acting for, never the
  /// whole platform's records.
  String _businessId = '';

  @override
  void initState() {
    super.initState();
    if (widget.initialCategory != null) {
      _selectedCategory = widget.initialCategory!;
    }
    _subscribeToRecords();
  }

  /// Listens to one open-work query, reporting every snapshot (or failure)
  /// to [onDocs]. A failure counts as loaded-and-empty so the spinner always
  /// resolves.
  void _listenOpen(
    FirestoreQuerySpec spec,
    void Function(List<QueryDocumentSnapshot<Map<String, dynamic>>> docs)
    onDocs,
  ) {
    _subs.add(
      spec
          .build(FirebaseFirestore.instance)
          .snapshots()
          .listen(
            (snapshot) => onDocs(snapshot.docs),
            onError: (Object error) {
              debugPrint('Business home query failed ($spec): $error');
              onDocs(const []);
            },
          ),
    );
  }

  /// The business's chosen main work, live, so a change made on Business
  /// profile reaches the home without a restart. Nothing waits on it: an
  /// error or a missing value is "not chosen".
  void _listenToMainWork(String businessId) {
    unawaited(_mainWorkSub?.cancel());
    _mainWorkSub = null;
    try {
      _mainWorkSub = FirebaseFirestore.instance
          .collection('businesses')
          .doc(businessId)
          .snapshots()
          .listen(
            (snapshot) {
              if (!mounted) return;
              final value = snapshot.data()?['mainWork'];
              final next = value is String && value.trim().isNotEmpty
                  ? value.trim()
                  : null;
              if (next != _mainWork) setState(() => _mainWork = next);
            },
            onError: (Object error) {
              debugPrint('Main work read failed: $error');
              if (mounted && _mainWork != null) {
                setState(() => _mainWork = null);
              }
            },
          );
    } catch (error) {
      debugPrint('Main work read failed: $error');
    }
  }

  /// The lots, live. A failed read leaves the list as it was: the home then
  /// behaves as a one-lot business's does.
  void _listenToLots(String businessId) {
    unawaited(_lotsSub?.cancel());
    try {
      _lotsSub = ParkingLotsService()
          .watchLots(businessId)
          .listen(
            (lots) {
              if (!mounted) return;
              setState(() {
                _lots = lots;
                _lotsVersion += 1;
                // A filter on a lot that is gone would hide every car.
                if (_lotFilter.isNotEmpty &&
                    !lots.any((lot) => lot.id == _lotFilter)) {
                  _lotFilter = '';
                }
              });
            },
            onError: (Object error) {
              debugPrint('Parking lots read failed: $error');
            },
          );
    } catch (error) {
      debugPrint('Parking lots read failed: $error');
    }
  }

  /// Every lot's figures over the open cars in view, computed once per
  /// change of the cars or the lots.
  List<ParkingLotFigures> get _lotFigures {
    final key = (_recordsVersion, _lotsVersion);
    if (key == _lotFiguresKey) return _lotFiguresCache;
    _lotFiguresKey = key;
    return _lotFiguresCache = _lots.length < 2
        ? const []
        : parkingLotFigures(
            lots: _lots,
            rows: _parkedCars.map((car) => car.paymentFields),
            businessId: _businessId,
          );
  }

  static List<ParkedCar> _parseParkedCars(
    Iterable<QueryDocumentSnapshot<Map<String, dynamic>>> docs,
  ) {
    final parkedCars = <ParkedCar>[];
    for (final doc in docs) {
      try {
        parkedCars.add(ParkedCar.fromFirestore(doc));
      } catch (error) {
        debugPrint('Skipping malformed parkedCars/${doc.id}: $error');
      }
    }
    return parkedCars;
  }

  static ActivityRecord _freightRecord(
    QueryDocumentSnapshot<Map<String, dynamic>> doc,
  ) {
    final data = doc.data();
    final createdAt = data['createdAt'];
    return ActivityRecord(
      category: ServiceCategory.freight,
      title:
          '${data['receiverName'] ?? ''} • ${data['trackingCode'] ?? doc.id}',
      subtitle: '${data['senderName'] ?? ''}',
      date: createdAt is Timestamp
          ? createdAt.toDate()
          : DateTime.fromMillisecondsSinceEpoch(0),
      payload: doc.id,
    );
  }

  void _subscribeToRecords() {
    setState(() {
      _isLoading = true;
    });

    final auth = context.read<AuthProvider>();
    // Every query names the business being viewed - for an admin too. With
    // no business there is nothing of its own to show, so nothing is read.
    _businessId = (auth.businessId ?? '').trim();
    final businessId = _businessId;
    final hasBusiness = businessId.isNotEmpty;
    if (hasBusiness) _listenToMainWork(businessId);

    if (hasBusiness && auth.hasBusinessPermission(BusinessPermission.parking)) {
      _loadParkingSpaces(businessId);
      _loadStaffNames(businessId);
      _listenToLots(businessId);
      // Two narrow reads make "the lot's open work": the stays holding a
      // space today or later, and the stays still owed for however old.
      _listenOpen(parkedCarsOnLotSpec(businessId, DateTime.now()), (docs) {
        _parkedOnLot
          ..clear()
          ..addEntries(_parseParkedCars(docs).map((c) => MapEntry(c.id, c)));
        _parkedOnLotLoaded = true;
        _rebuildActivityRecords();
      });
      _listenOpen(parkedCarsUnsettledSpec(businessId), (docs) {
        _parkedUnsettled
          ..clear()
          ..addEntries(_parseParkedCars(docs).map((c) => MapEntry(c.id, c)));
        _parkedUnsettledLoaded = true;
        _rebuildActivityRecords();
      });
    } else {
      _parkedOnLotLoaded = true;
      _parkedUnsettledLoaded = true;
    }

    // The containers permission is what lets a business read its own boxes;
    // without it the rules refuse the query and the rows simply carry no link.
    // It also needs a shipping service: a shop with only Inventory has no
    // containers to read.
    if (hasBusiness && auth.hasContainersAccess) {
      _listenOpen(openContainersSpec(businessId), (docs) {
        _containers = [
          for (final d in docs) ShippingContainer.fromMap(d.id, d.data()),
        ];
        _rebuildContainerLinks();
      });
      _listenOpen(openContainerLinesSpec(businessId), (docs) {
        _containerLines = [
          for (final d in docs) ContainerLine.fromMap(d.id, d.data()),
        ];
        _rebuildContainerLinks();
      });
    }

    if (hasBusiness && auth.hasBusinessPermission(BusinessPermission.barrels)) {
      _listenOpen(barrelShipmentsOpenSpec(businessId), (docs) {
        _barrelShipments
          ..clear()
          ..addAll(docs.map((doc) => BarrelShipment.fromFirestore(doc)));
        _barrelsLoaded = true;
        _rebuildActivityRecords();
      });
    } else {
      _barrelsLoaded = true;
    }

    if (hasBusiness && auth.hasBusinessPermission(BusinessPermission.freight)) {
      _freightShipmentsSubscription = freightShipmentsOpenSpec(businessId)
          .build(FirebaseFirestore.instance)
          .snapshots()
          .listen(
            (snapshot) {
              _freightStatuses
                ..clear()
                ..addAll(
                  snapshot.docs.map((doc) => '${doc.data()['status'] ?? ''}'),
                );
              _freightRecords
                ..clear()
                ..addAll(snapshot.docs.map(_freightRecord));
              _freightLoaded = true;
              _rebuildActivityRecords();
            },
            onError: (_) {
              _freightLoaded = true;
              _rebuildActivityRecords();
            },
          );
    } else {
      _freightLoaded = true;
    }

    if (hasBusiness &&
        auth.hasBusinessPermission(BusinessPermission.transport)) {
      _listenOpen(transportRequestsOpenSpec(businessId), (docs) {
        _transportRequests
          ..clear()
          ..addAll(docs.map((doc) => TransportRequest.fromFirestore(doc)));
        _transportLoaded = true;
        _rebuildActivityRecords();
      });
      // The requests this business may still BID on. A separate collection,
      // and the only one that knows about work nobody has priced yet.
      _listenOpen(transportOpportunitiesOpenSpec(businessId), (docs) {
        _transportOpportunityStatuses
          ..clear()
          ..addAll(docs.map((doc) => '${doc.data()['status'] ?? ''}'));
        _transportOpportunitiesLoaded = true;
        _rebuildActivityRecords();
      });
    } else {
      _transportLoaded = true;
      _transportOpportunitiesLoaded = true;
    }

    // The spinner always resolves: a listener that never answers (offline
    // with an empty cache) must not hold the whole screen hostage.
    _loadingSafety = Timer(const Duration(seconds: 20), () {
      if (!mounted || !_isLoading) return;
      _parkedOnLotLoaded = true;
      _parkedUnsettledLoaded = true;
      _barrelsLoaded = true;
      _freightLoaded = true;
      _transportLoaded = true;
      _transportOpportunitiesLoaded = true;
      _rebuildActivityRecords();
    });
    _rebuildActivityRecords();
  }

  /// A one-shot read of the lot's capacity. Silent on failure: the scoreboard
  /// simply drops its "Spaces" tile, which is also what it does when the field
  /// was never set.
  /// Who entered a record and who took the money, as names. The console shows
  /// both columns; without them the app's list could say a car was paid but
  /// never who to ask about it.
  Future<void> _loadStaffNames(String? businessId) async {
    final id = (businessId ?? '').trim();
    if (id.isEmpty) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('users')
          .where('businessId', isEqualTo: id)
          .get();
      if (!mounted) return;
      final names = <String, String>{};
      for (final doc in snap.docs) {
        final d = doc.data();
        final name = (d['fullName'] ?? d['name'] ?? d['email'] ?? '')
            .toString()
            .trim();
        if (name.isNotEmpty) names[doc.id] = name;
      }
      // The owner is on the team even when their own profile does not name
      // this business, so a car tied to them is never called "former".
      try {
        final business = await FirebaseFirestore.instance
            .collection('businesses')
            .doc(id)
            .get();
        final data = business.data() ?? const <String, dynamic>{};
        final ownerUid = (data['ownerUid'] ?? '').toString().trim();
        if (ownerUid.isNotEmpty && !names.containsKey(ownerUid) && mounted) {
          final ownerName = [data['ownerName'], data['ownerEmail']]
              .map((v) => (v ?? '').toString().trim())
              .firstWhere(
                (v) => v.isNotEmpty,
                orElse: () => AppLocalizations.of(context)!.lotBusinessOwner,
              );
          names[ownerUid] = ownerName;
        }
      } catch (_) {
        // The business document is not readable: the people list stands.
      }
      if (!mounted) return;
      setState(() => _staffNames = names);
    } catch (_) {
      // No permission to read the team: the columns stay blank and every
      // other part of the list still works.
    }
  }

  Future<void> _loadParkingSpaces(String? businessId) async {
    if (businessId == null || businessId.isEmpty) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('businesses')
          .doc(businessId)
          .get();
      if (!mounted) return;
      final spaces =
          num.tryParse('${snap.data()?['parkingTotalSpaces'] ?? ''}') ?? 0;
      setState(() => _parkingTotalSpaces = spaces > 0 ? spaces.round() : 0);
    } catch (_) {
      // No capacity to show; the rest of the scoreboard is unaffected.
    }
  }

  void _rebuildContainerLinks() {
    if (!mounted) return;
    setState(() {
      _containerLinks = containerVinLinks(_containerLines, _containers);
    });
  }

  /// Which history lists the current view would page through: the selected
  /// service's, or every enabled service's under "all".
  List<BusinessHistoryCollection> _historyCollectionsInView() {
    return businessHistoryCollectionsFor(
      selected: _selectedCategory,
      enabled: _enabledActivityCategories(),
    );
  }

  bool get _historyHasMore =>
      _historyCollectionsInView().any((c) => _history[c]?.hasMore ?? true);

  bool get _historyStarted =>
      _historyCollectionsInView().any((c) => _history[c] != null);

  /// One more page of completed and older records, for each service in view.
  Future<void> _loadHistoryPage() async {
    if (_historyLoading || _businessId.isEmpty) return;
    final l10n = AppLocalizations.of(context)!;
    final collections = [
      for (final c in _historyCollectionsInView())
        if (_history[c]?.hasMore ?? true) c,
    ];
    if (collections.isEmpty) return;
    setState(() => _historyLoading = true);
    try {
      await Future.wait(
        collections.map((collection) async {
          final pager = _history.putIfAbsent(collection, _HistoryPager.new);
          var query = businessHistoryPageSpec(
            collection,
            _businessId,
          ).build(FirebaseFirestore.instance);
          if (pager.docs.isNotEmpty) {
            query = query.startAfterDocument(pager.docs.last);
          }
          final snapshot = await query.get();
          pager.docs.addAll(snapshot.docs);
          pager.hasMore =
              snapshot.docs.length >= businessActivityHistoryPageSize;
        }),
      ).timeout(const Duration(seconds: 30));
    } catch (error) {
      debugPrint('Business home history page failed: $error');
      if (mounted) showErrorSnackBar(context, l10n.activityHistoryLoadFailed);
    } finally {
      if (mounted) {
        _historyLoading = false;
        _rebuildActivityRecords();
      }
    }
  }

  List<QueryDocumentSnapshot<Map<String, dynamic>>> _historyDocs(
    BusinessHistoryCollection collection,
  ) => _history[collection]?.docs ?? const [];

  void _rebuildActivityRecords() {
    if (!mounted) return;
    // Open work first, so a record that is both live and on a history page
    // shows its live state; each document once.
    final liveParked = mergeById<ParkedCar>([
      _parkedOnLot.values,
      _parkedUnsettled.values,
    ], (car) => car.id);
    final parked = mergeById<ParkedCar>([
      liveParked,
      _parseParkedCars(_historyDocs(BusinessHistoryCollection.parkedCars)),
    ], (car) => car.id);
    final barrels = mergeById<BarrelShipment>([
      _barrelShipments,
      _historyDocs(
        BusinessHistoryCollection.barrelShipments,
      ).map((doc) => BarrelShipment.fromFirestore(doc)),
    ], (shipment) => shipment.id);
    final freight = mergeById<ActivityRecord>([
      _freightRecords,
      _historyDocs(
        BusinessHistoryCollection.freightShipments,
      ).map(_freightRecord),
    ], (record) => '${record.payload ?? ''}');
    final transport = mergeById<TransportRequest>([
      _transportRequests,
      _historyDocs(
        BusinessHistoryCollection.transportRequests,
      ).map((doc) => TransportRequest.fromFirestore(doc)),
    ], (request) => request.id);

    final combined = <ActivityRecord>[];

    for (final car in parked) {
      combined.add(
        ActivityRecord(
          category: ServiceCategory.parking,
          title: '${car.carMake} ${car.carModel}'.trim(),
          subtitle: '${car.ownerName} • ${car.trackingCode}',
          date: car.parkingDate,
          payload: car,
        ),
      );
    }

    for (final shipment in barrels) {
      combined.add(
        ActivityRecord(
          category: ServiceCategory.barrels,
          title: '${shipment.receiverName} • ${shipment.trackingCode}',
          subtitle: shipment.senderName,
          date: shipment.createdAt,
          payload: shipment,
        ),
      );
    }

    combined.addAll(freight);

    for (final request in transport) {
      combined.add(
        ActivityRecord(
          category: ServiceCategory.transport,
          title:
              '${request.carMake} ${request.carModel} • ${request.trackingCode}',
          subtitle: request.ownerName,
          date: request.createdAt,
          payload: request,
        ),
      );
    }

    // Newest first, and a voided car after everything else: it stays on the
    // record, struck through, but it is no longer work.
    bool voided(ActivityRecord record) =>
        record.payload is ParkedCar &&
        businessParkingVoided((record.payload as ParkedCar).paymentFields);
    combined.sort((a, b) {
      final byVoid = (voided(a) ? 1 : 0) - (voided(b) ? 1 : 0);
      return byVoid != 0 ? byVoid : b.date.compareTo(a.date);
    });

    setState(() {
      _parkedCars
        ..clear()
        ..addAll(liveParked);
      _records
        ..clear()
        ..addAll(combined);
      _recordsVersion += 1;
      _isLoading =
          !(_parkedOnLotLoaded &&
              _parkedUnsettledLoaded &&
              _barrelsLoaded &&
              _freightLoaded &&
              _transportLoaded &&
              _transportOpportunitiesLoaded);
      if (!_isLoading) {
        _loadingSafety?.cancel();
        _loadingSafety = null;
      }
    });
  }

  /// Whether any parking narrowing is in force.
  ///
  /// An empty list means two different things - "you have no parked cars" and
  /// "none of them match what you asked for" - and only one of them is fixed
  /// by clearing a filter, so the empty state has to know which.
  bool get _parkingListIsNarrowed =>
      _parkingSearch.trim().isNotEmpty ||
      !_parkingFacets.isEmpty ||
      _parkedFrom != null ||
      _parkedTo != null ||
      _lotFilter.isNotEmpty;

  /// The feed as filtered right now. Computed once per change of the records
  /// or of a filter - not once per build, and not once per caller: the
  /// scoreboard and the list used to filter the same records separately, on
  /// every rebuild.
  List<ActivityRecord> get _filteredRecords {
    final enabled = _enabledActivityCategories();
    final key = (
      _recordsVersion,
      _selectedCategory,
      _parkingFacets,
      _parkingSearch,
      _parkedFrom,
      _parkedTo,
      _parkingTotalSpaces,
      _lotFilter,
      _lotsVersion,
      (enabled.map((c) => c.index).toList()..sort()).join(','),
    );
    if (key == _filteredKey) return _filteredCache;
    _filteredKey = key;
    final serviceRecords = _records
        .where((record) => enabled.contains(record.category))
        .toList();
    final categoryRecords = _selectedCategory == ServiceCategory.all
        ? serviceRecords
        : serviceRecords
              .where((record) => record.category == _selectedCategory)
              .toList();
    _filteredCache = !_parkingListIsNarrowed
        ? categoryRecords
        // Only a parked car has a payment state or a stay to narrow on.
        // Nothing else is touched, so a barrel cannot be hidden by a parking
        // filter.
        : categoryRecords.where((record) {
            final car = record.payload;
            if (record.category != ServiceCategory.parking ||
                car is! ParkedCar) {
              return true;
            }
            if (!businessParkingMatchesSearch(
              car.paymentFields,
              _parkingSearch,
            )) {
              return false;
            }
            // Status kind AND payment class, each an OR within itself.
            if (!businessParkingMatchesFacets(
              car.paymentFields,
              _parkingFacets,
            )) {
              return false;
            }
            // Overlap, not containment: a car that arrived before the window
            // and leaves after it was parked during that week and must still
            // appear.
            if (!parkingLotMatchesFilter(
              car.paymentFields,
              _businessId,
              _lotFilter,
            )) {
              return false;
            }
            return businessParkingWithinRange(
              car.paymentFields,
              _parkedFrom,
              _parkedTo,
            );
          }).toList();
    final rows = <Map<String, dynamic>>[
      if (_selectedCategory == ServiceCategory.parking)
        for (final record in _filteredCache)
          if (record.category == ServiceCategory.parking &&
              record.payload is ParkedCar)
            (record.payload as ParkedCar).paymentFields,
    ];
    _parkingTotalsCache = rows.isEmpty
        ? null
        : businessParkingTotals(
            rows,
            // Narrowed to one lot, the spaces are that lot's own.
            spacesTotal: _lotFilter.isEmpty
                ? _parkingTotalSpaces
                : _lots
                          .where((lot) => lot.id == _lotFilter)
                          .firstOrNull
                          ?.usableSpaces ??
                      _parkingTotalSpaces,
          );
    return _filteredCache;
  }

  Set<ServiceCategory> _enabledActivityCategories() {
    final auth = context.read<AuthProvider>();
    return businessActivityCategories(
      services: auth.businessServices,
      hasPermission: auth.hasBusinessPermission,
    );
  }

  /// The overview grid, built from the open-work lists this screen listens
  /// to. The tiles and the feed's own gate come from the same pure decision,
  /// so a tile can never offer a service whose records are hidden. Computed
  /// once per change, not per build.
  List<BusinessServiceTile> _overviewTiles() {
    final auth = context.read<AuthProvider>();
    final enabled = _enabledActivityCategories();
    final key = (
      _recordsVersion,
      (enabled.map((c) => c.index).toList()..sort()).join(','),
    );
    if (key == _tilesKey) return _tilesCache;
    _tilesKey = key;
    return _tilesCache = businessServiceOverviewTiles(
      services: auth.businessServices,
      hasPermission: auth.hasBusinessPermission,
      // A voided car reads as BusinessParkingPaymentTone.none, so it never
      // counts as unpaid here.
      parkedCarFields: _parkedCars.map((car) => car.paymentFields),
      barrelStatuses: _barrelShipments.map((shipment) => shipment.status),
      freightStatuses: _freightStatuses,
      transportStatuses: _transportRequests.map((request) => request.status),
      transportOpportunityStatuses: _transportOpportunityStatuses,
    );
  }

  /// Narrows the feed to one service, or back to everything.
  ///
  /// Leaving parking takes the parking filters with it - an invisible
  /// narrowing reads as missing records.
  void _selectCategory(ServiceCategory category) {
    setState(() {
      _selectedCategory = category;
      _parkingFacets = const ParkingFacets();
      _parkingSearch = '';
      _parkingSearchController.clear();
      _parkedFrom = null;
      _parkedTo = null;
      _lotFilter = '';
    });
  }

  @override
  void dispose() {
    unawaited(_lotsSub?.cancel());
    unawaited(_mainWorkSub?.cancel());
    _parkingSearchController.dispose();
    _loadingSafety?.cancel();
    _freightShipmentsSubscription?.cancel();
    for (final sub in _subs) {
      sub.cancel();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final auth = context.watch<AuthProvider>();
    final width = MediaQuery.of(context).size.width;
    final tiles = _overviewTiles();
    // Whoever may sell gets Sell first. The gates are the Inventory row's own
    // (inventoryAvailable); a shop with no other service gets the shop home,
    // everyone else keeps this screen exactly as it was.
    final layout = shopHomeLayout(
      isAdmin: auth.isAdmin,
      hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
      canUseInventory: inventoryAvailable(
        services: auth.businessServices,
        hasPermission: auth.hasBusinessPermission(BusinessPermission.inventory),
        businessId: _businessId,
      ),
      hasServiceSections: _enabledActivityCategories().isNotEmpty,
    );
    final shopOnly = layout == ShopHomeLayout.shopOnly;
    // Package shippers get the simple home (docs/SHIPPING_SIMPLE_HOME.md);
    // the shop layout is asked first, and everyone else keeps this screen.
    final simpleShipping =
        layout == ShopHomeLayout.standard &&
        shippingHomeLayout(
              isAdmin: auth.isAdmin,
              hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
              canUseContainers:
                  auth.hasContainersAccess && _businessId.isNotEmpty,
              canUseInventory: inventoryAvailable(
                services: auth.businessServices,
                hasPermission: auth.hasBusinessPermission(
                  BusinessPermission.inventory,
                ),
                businessId: _businessId,
              ),
              services: auth.effectiveBusinessServices,
            ) ==
            ShippingHomeLayout.simple;
    // Which block leads: the business's main work (businesses/{id}.mainWork)
    // decides between the blocks this person can use. Every gate below is the
    // one the home already used; none is re-derived. The two homes that exist
    // for one kind of business (shop only, shipping only) answer first.
    final activityCategories = _enabledActivityCategories();
    final canShip = homeCanShip(
      isAdmin: auth.isAdmin,
      hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
      hasContainersAccess: auth.hasContainersAccess,
      hasBusiness: _businessId.isNotEmpty,
      services: auth.effectiveBusinessServices,
    );
    // Fleet, then Requests, head the home of whoever may open Fleet
    // (docs/FLEET.md section 17); the usual blocks follow, folded.
    final leads = homeLeads(
      canOpenFleet: _showsFleetRow(auth),
      canShip: canShip,
    );
    final fleetLeads = leads.contains(HomeLead.fleet);
    final requestsLead = leads.contains(HomeLead.requests);
    final works = homeWorks(
      canSell: layout != ShopHomeLayout.standard,
      canPark: activityCategories.contains(ServiceCategory.parking),
      canShip: canShip,
      canSellCars: activityCategories.contains(ServiceCategory.sales),
      canTransport: activityCategories.contains(ServiceCategory.transport),
    );
    final parts = shopOnly
        ? const [HomePart.shop, HomePart.services]
        : simpleShipping
        ? const [HomePart.shipping]
        : homeParts(works: works, stored: _mainWork);
    final shippingLeads = parts.first == HomePart.shipping;
    // The places it lists are the standard home's own rows, by key, so a
    // place cannot be offered on one home and refused on the other.
    final shippingRows = shippingLeads
        ? _businessDestinations(context, auth, l10n, includeInventory: false)
        : const <HomeDestination>[];
    // A shop keeps to the 8-point grid; the long-standing home keeps its own
    // proportional margin.
    final pad = shopOnly ? AppSpacing.lg : width * 0.06;
    final records = shopOnly ? const <ActivityRecord>[] : _filteredRecords;
    final showRecords = !shopOnly && !_isLoading && records.isNotEmpty;
    final approval = widget.shopApprovalStatus;
    final showApprovalNote = approval != null && approval != 'approved';

    // The activity feed, built once for whichever home shows it.
    final activity = _ActivitySection(
      l10n: l10n,
      hasRecords: records.isNotEmpty,
      historyLoaded: _historyStarted,
      isLoading: _isLoading,
      denseList: _parkingDenseList,
      onDenseListChanged: (dense) => setState(() => _parkingDenseList = dense),
      selectedCategory: _selectedCategory,
      onCategoryChanged: _selectCategory,
      facets: _parkingFacets,
      onToggleKind: (kind) {
        setState(() {
          _parkingFacets = _parkingFacets.toggleKind(kind);
        });
      },
      onTogglePayment: (payment) {
        setState(() {
          _parkingFacets = _parkingFacets.togglePayment(payment);
        });
      },
      onClearFacets: () {
        setState(() {
          _parkingFacets = const ParkingFacets();
        });
      },
      searchController: _parkingSearchController,
      onSearchChanged: (value) {
        setState(() {
          _parkingSearch = value;
        });
      },
      isNarrowed: _parkingListIsNarrowed,
      parkedFrom: _parkedFrom,
      parkedTo: _parkedTo,
      onParkedRangeChanged: (from, to) {
        setState(() {
          _parkedFrom = from;
          _parkedTo = to;
        });
      },
      // The scoreboard over the parked cars in view, from
      // the SAME filtered records the feed shows, so a
      // filter re-totals the numbers - as the console does.
      parkingTotals: _parkingTotalsCache,
      lotFigures: _lotFigures,
      lotFilter: _lotFilter,
      onLotSelected: (lotId) => setState(() => _lotFilter = lotId),
    );

    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(color: AppColors.cream),
        child: SafeArea(
          // Slivers, so only the rows on screen are built: the feed used to be
          // a Column of every record inside a SingleChildScrollView.
          child: CustomScrollView(
            slivers: [
              SliverPadding(
                padding: EdgeInsets.fromLTRB(pad, pad, pad, 0),
                sliver: SliverToBoxAdapter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Requests waiting for the business's price: a red bar,
                      // and a pop-up when the app opens or comes back
                      // (docs/WAITING_REQUESTS.md). Outside the home's
                      // blocks, so it never changes their order or folding.
                      if (auth.hasBusinessDashboardAccess &&
                          auth.hasContainersAccess &&
                          _businessId.isNotEmpty)
                        WaitingRequestsReminder(
                          key: ValueKey('waiting-$_businessId'),
                          businessId: _businessId,
                        ),
                      // Customers who wrote on WhatsApp and wait for this
                      // business's reply (docs/WHATSAPP_WAITING.md).
                      if (_businessId.isNotEmpty &&
                          showBusinessSupportTab(
                            isAdmin: auth.isAdmin,
                            canManageSupport: auth.hasBusinessPermission(
                              BusinessPermission.support,
                            ),
                            businessId: _businessId,
                          ))
                        WhatsAppWaitingCard(
                          businessId: _businessId,
                          onOpen: () {
                            Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const SupportInboxScreen(
                                  scope: SupportInboxScope.business,
                                  initialList: SupportInboxList.whatsApp,
                                  initialWhatsAppFilter:
                                      WhatsAppFilter.needsReply,
                                ),
                              ),
                            );
                          },
                        ),
                      BusinessHomeColumn(
                        parts: parts,
                        header: Row(
                          children: [
                            if (widget.showBackButton) const BackButton(),
                            // The business's own name heads its home, as it
                            // heads the web console.
                            Expanded(
                              child: Text(
                                tiles.isEmpty ? '' : (auth.businessName ?? ''),
                                key: const Key('home-business-name'),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.displaySmall,
                              ),
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            // Same bell customers have: a business's
                            // notifications (paid links, new opportunities,
                            // viewing requests) were stored but reachable
                            // only from a push banner.
                            const CustomerNotificationBell(),
                            const SizedBox(width: 4),
                            const LanguageToggle(),
                          ],
                        ),
                        // One quiet row to the Today page; everything else it
                        // shows lives on its own screen, not on this home.
                        lead: [
                          if (fleetLeads) _fleetHomeBlock(context, auth, l10n),
                          if (requestsLead)
                            Column(
                              key: const Key('home-requests-block'),
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                HomeSectionLabel(l10n.hubShipping),
                                const SizedBox(height: AppSpacing.sm),
                                ShippingHomeSection(
                                  businessId: _businessId,
                                  requestsOnly: true,
                                ),
                              ],
                            ),
                        ],
                        foldLabel: canShip ? l10n.hflMoreShipping : l10n.hflMore,
                        todayRow:
                            _businessId.isNotEmpty &&
                                (auth.hasBusinessDashboardAccess ||
                                    (_showsFleetRow(auth) && !fleetLeads))
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  HomeDestinationGroup(
                                    rows: [
                                      if (auth.hasBusinessDashboardAccess)
                                        _todayDestination(context, auth, l10n),
                                      // When Fleet leads, its own block
                                      // above carries it.
                                      if (_showsFleetRow(auth) && !fleetLeads)
                                        _fleetDestination(context, auth, l10n),
                                    ],
                                  ),
                                  const SizedBox(height: AppSpacing.lg),
                                ],
                              )
                            : null,
                        // Whoever may sell: the business name shares the row
                        // with the bell and the language switch, and Sell
                        // comes straight after - no scrolling to reach it.
                        // When another work leads, the same block follows it
                        // without a header of its own.
                        shop: (leading) => ShopHomeSection(
                          key: const Key('shop-home'),
                          businessId: _businessId,
                          access: auth.inventoryAccess,
                          businessName: auth.businessName ?? '',
                          showHeader: leading,
                          headerLeading: widget.showBackButton
                              ? const BackButton()
                              : null,
                          headerActions: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              CustomerNotificationBell(),
                              SizedBox(width: 4),
                              LanguageToggle(),
                            ],
                          ),
                          approvalStatus: shopOnly ? approval : null,
                          showTodaySales: shopOnly,
                        ),
                        // Package shippers: Register a package, a few places,
                        // money, then the same tail. No service tiles. The
                        // activity feed (online orders) appears under them
                        // only when it has records. At a business with other
                        // work the standard home follows it and ends with the
                        // tail itself.
                        shipping: () => Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            ShippingHomeSection(
                              key: const Key('shipping-home-section'),
                              businessId: _businessId,
                              businessName: simpleShipping
                                  ? auth.businessName ?? ''
                                  : '',
                              approvalStatus: simpleShipping ? approval : null,
                              showTail: simpleShipping,
                              hideRequests: requestsLead,
                              containersRow: _rowKeyed(
                                shippingRows,
                                'open-containers',
                              ),
                              // Beside its other places, whoever also holds
                              // Containers (the standard home lists it only
                              // for destination staff without them).
                              deliveriesRow:
                                  auth.hasDeliveriesAccess &&
                                      _businessId.isNotEmpty
                                  ? _deliveriesDestination(
                                      context,
                                      auth,
                                      l10n,
                                      _businessId,
                                    )
                                  : null,
                              moneyRows: [
                                for (final key in const [
                                  'open-invoices',
                                  'open-staff-balances',
                                ])
                                  ?_rowKeyed(shippingRows, key),
                              ],
                              tools: simpleShipping
                                  ? _businessTools(context, auth, l10n)
                                  : const [],
                            ),
                            if (simpleShipping && showRecords) ...[
                              const SizedBox(height: 24),
                              activity,
                            ],
                          ],
                        ),
                        services: (shopBelow) {
                          if (shopOnly) return _ShopMoreSection(l10n: l10n);
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // A shop-only business seen by someone who cannot
                              // sell: the same calm note, above the services
                              // card.
                              if (layout == ShopHomeLayout.standard &&
                                  showApprovalNote) ...[
                                ShopApprovalNote(status: approval),
                                const SizedBox(height: 16),
                              ],
                              // "Services. / Choose a service to get started"
                              // is an invitation to pick something. Once the
                              // service grid is on screen it is a caption for
                              // the thing directly under it. Customers, who get
                              // no grid, still need it.
                              if (tiles.isEmpty) ...[
                                _WelcomeSection(l10n: l10n, width: width),
                                const SizedBox(height: 24),
                              ],
                              HomeServicesSection(
                                l10n: l10n,
                                width: width,
                                tiles: tiles,
                                isLoading: _isLoading,
                                selectedCategory: _selectedCategory,
                                onCategoryTapped: (category) => _selectCategory(
                                  businessServiceOverviewSelection(
                                    _selectedCategory,
                                    category,
                                  ),
                                ),
                                shopBelow: shopBelow,
                                // The shipping block above already lists
                                // these places.
                                omitRowKeys: shippingLeads
                                    ? homeShippingRowKeys
                                    : const {},
                                quietPrimaryAction: shippingLeads,
                              ),
                              const SizedBox(height: 24),
                              activity,
                            ],
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ),
              if (showRecords)
                SliverPadding(
                  padding: EdgeInsets.symmetric(horizontal: pad),
                  sliver: SliverList.builder(
                    itemCount: records.length,
                    itemBuilder: (context, index) => _ActivityRecordTile(
                      l10n: l10n,
                      record: records[index],
                      denseList: _parkingDenseList,
                      staffNames: _staffNames,
                      containerLinks: _containerLinks,
                      lots: _lots,
                      businessId: _businessId,
                    ),
                  ),
                ),
              SliverPadding(
                padding: EdgeInsets.fromLTRB(pad, 12, pad, pad),
                sliver: SliverToBoxAdapter(
                  child:
                      shopOnly ||
                          (simpleShipping && !showRecords) ||
                          _isLoading ||
                          _businessId.isEmpty
                      ? const SizedBox.shrink()
                      : _HistoryFooter(
                          l10n: l10n,
                          started: _historyStarted,
                          hasMore: _historyHasMore,
                          isLoading: _historyLoading,
                          onLoad: _loadHistoryPage,
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Below the open work: the way into everything already done. Opens on
/// request - completed records are what a lot looks up occasionally, and
/// reading all of them on every open was most of this screen's cost.
class _HistoryFooter extends StatelessWidget {
  const _HistoryFooter({
    required this.l10n,
    required this.started,
    required this.hasMore,
    required this.isLoading,
    required this.onLoad,
  });

  final AppLocalizations l10n;
  final bool started;
  final bool hasMore;
  final bool isLoading;
  final VoidCallback onLoad;

  @override
  Widget build(BuildContext context) {
    if (started && !hasMore) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Text(
          l10n.activityHistoryEnd,
          key: const Key('activity-history-end'),
          textAlign: TextAlign.center,
          style: const TextStyle(color: AppColors.muted, fontSize: 13),
        ),
      );
    }
    return Center(
      child: OutlinedButton.icon(
        key: const Key('activity-load-history'),
        onPressed: isLoading ? null : onLoad,
        icon: isLoading
            ? const SizedBox(
                width: 16,
                height: 16,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : Icon(started ? Icons.expand_more : Icons.history, size: 18),
        label: Text(
          started ? l10n.activityLoadMoreHistory : l10n.activityShowHistory,
        ),
      ),
    );
  }
}

class _WelcomeSection extends StatelessWidget {
  const _WelcomeSection({required this.l10n, required this.width});

  final AppLocalizations l10n;
  final double width;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(width * 0.06),
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              color: AppColors.parchment,
              border: Border.all(color: AppColors.rule),
            ),
            child: const Icon(
              Icons.business,
              color: AppColors.cobalt,
              size: 28,
            ),
          ),
          const SizedBox(height: 16),
          RichText(
            text: TextSpan(
              style: Theme.of(context).textTheme.displayMedium?.copyWith(
                fontSize: 24,
                height: 1,
                color: AppColors.ink,
              ),
              children: [
                TextSpan(text: l10n.services),
                const TextSpan(
                  text: '.',
                  style: TextStyle(color: AppColors.cobalt),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Text(
            l10n.chooseServiceToStart,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
              color: AppColors.muted,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }
}

/// The business's own services, on the first screen, above the fold.
///
/// This card used to be a five-line paragraph and a filled button that left
/// the app for Safari, with the one action a lot performs all day - recording
/// a walk-up - stranded below a "Recent activity" heading as a plain outlined
/// button. The order here is the order of the day: what needs doing, then the
/// thing you do, then the console you occasionally leave for.
/// The standard home's services block: the service tiles, the parking action,
/// the places, and the tail. Public so a widget test can drive it with a fake
/// sign-in; the home is its only caller.
class HomeServicesSection extends StatelessWidget {
  const HomeServicesSection({
    super.key,
    required this.l10n,
    required this.width,
    required this.tiles,
    required this.isLoading,
    required this.selectedCategory,
    required this.onCategoryTapped,
    this.shopBelow,
    this.omitRowKeys = const {},
    this.quietPrimaryAction = false,
    this.showTail = true,
  });

  final AppLocalizations l10n;
  final double width;
  final List<BusinessServiceTile> tiles;
  final bool isLoading;
  final ServiceCategory selectedCategory;
  final ValueChanged<ServiceCategory> onCategoryTapped;

  /// The shop block (with its label) when the person may sell and another
  /// work leads: drawn under the places, before the tail.
  final Widget? shopBelow;

  /// Places another block above already lists (by row key), so no place is
  /// offered twice.
  final Set<String> omitRowKeys;

  /// Another block leads (shipping): Record a parked car is a quiet button.
  final bool quietPrimaryAction;

  /// False when a block above carries the tail already.
  final bool showTail;

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    // Same gate as the parkedCars subscription in _HomeMenuState: the lot that
    // can see its parked cars is the lot that can add one, so the list and the
    // way to extend it appear together or not at all.
    final canRecordParkedCar = auth.hasBusinessPermission(
      BusinessPermission.parking,
    );
    final destinations = [
      for (final row in _businessDestinations(context, auth, l10n))
        if (!omitRowKeys.any((key) => row.rowKey == Key(key))) row,
    ];
    final moreTools = _businessTools(context, auth, l10n);
    // No frame around the whole home: each group below is its own white card
    // on the page, so nothing sits in a box inside a box.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        HomeSectionLabel(l10n.businessOperations),
        const SizedBox(height: 10),
        _ServiceOverviewGrid(
          key: const Key('service-overview-grid'),
          l10n: l10n,
          tiles: tiles,
          isLoading: isLoading,
          selectedCategory: selectedCategory,
          onCategoryTapped: onCategoryTapped,
          // A shop's service is Inventory, switched on separately: "no
          // services are switched on" was simply untrue for it. Someone
          // there without the inventory permission is told what to ask for.
          emptyText:
              business_services.hasBusinessService(
                auth.businessServices,
                business_services.BusinessServiceKey.inventory,
              )
              ? l10n.shopHomeNoInventoryAccess
              : l10n.businessServiceOverviewEmpty,
        ),
        // The daily action, and so the loudest thing on the screen.
        // ParkCarScreen picks its own flow from auth.hasBusinessDashboardAccess
        // (see its build), so pushing the screen directly opens the walk-up
        // intake for a business - no flag to pass, and no named customer route.
        if (canRecordParkedCar) ...[
          const SizedBox(height: 16),
          HomePrimaryAction(
            buttonKey: const Key('record-parked-car'),
            icon: Icons.add,
            label: l10n.recordAParkedCar,
            quiet: quietPrimaryAction,
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const ParkCarScreen()),
              );
            },
          ),
        ],
        // The ledger and the transport board are places, not commands, so
        // they read as a list you can walk into rather than as two more
        // buttons competing with the one action above them. Each says what
        // is inside, because a name alone makes people guess.
        if (destinations.isNotEmpty) ...[
          const SizedBox(height: 20),
          HomeDestinationGroup(
            rows: destinations,
            sectionLabels: {
              HomeSection.cars: l10n.navCars,
              HomeSection.shipping: l10n.hubShipping,
              HomeSection.money: l10n.shhMoneyTitle,
            },
          ),
        ],
        if (shopBelow != null) ...[
          const SizedBox(height: AppSpacing.xl),
          shopBelow!,
        ],
        // Everything else the console offers, by the same permissions it
        // uses, then the console and the assistant: the tail the simple
        // shipping home ends with too.
        if (showTail)
          BusinessHomeTail(tools: moreTools, businessId: auth.businessId ?? ''),
      ],
    );
  }
}

/// Fleet access for this person: a business with the Fleet service, and the
/// `fleet` (or `fleet_admin`) permission; the owner and full-access staff
/// always hold it.
FleetAccess _fleetAccessOf(AuthProvider auth) {
  final admin = auth.hasBusinessPermission(BusinessPermission.fleetAdmin);
  return FleetAccess(
    staff: admin || auth.hasBusinessPermission(BusinessPermission.fleet),
    admin: admin,
  );
}

bool _showsFleetRow(AuthProvider auth) => showsFleetRow(
  services: auth.effectiveBusinessServices,
  businessId: auth.businessId ?? '',
  access: _fleetAccessOf(auth),
);

/// The one Fleet row: payments, drivers, plates and bank for a business that
/// leases cars to drivers.
HomeDestination _fleetDestination(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n,
) => HomeDestination(
  rowKey: const Key('open-fleet'),
  icon: Icons.local_taxi_outlined,
  title: l10n.fltTitle,
  subtitle: l10n.fltHomeSubtitle,
  onTap: () {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => FleetScreen(
          businessId: auth.businessId ?? '',
          access: _fleetAccessOf(auth),
        ),
      ),
    );
  },
);

/// Fleet heading the home (docs/FLEET.md section 17): its five places, each
/// opening the Fleet page straight on that tab.
Widget _fleetHomeBlock(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n,
) {
  HomeDestination row(
    FleetTab tab,
    IconData icon,
    String title,
    String subtitle,
  ) => HomeDestination(
    rowKey: Key('open-fleet-${tab.name}'),
    icon: icon,
    title: title,
    subtitle: subtitle,
    onTap: () {
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => FleetScreen(
            businessId: auth.businessId ?? '',
            access: _fleetAccessOf(auth),
            initialTab: tab,
          ),
        ),
      );
    },
  );
  return Column(
    key: const Key('home-fleet-block'),
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      HomeSectionLabel(l10n.fltTitle),
      const SizedBox(height: AppSpacing.sm),
      HomeDestinationGroup(
        rows: [
          row(
            FleetTab.needs,
            Icons.notifications_active_outlined,
            l10n.hflNeedsYou,
            l10n.hflNeedsYouSubtitle,
          ),
          row(
            FleetTab.drivers,
            Icons.badge_outlined,
            l10n.hflDrivers,
            l10n.hflDriversSubtitle,
          ),
          row(
            FleetTab.plates,
            Icons.local_taxi_outlined,
            l10n.hflPlates,
            l10n.hflPlatesSubtitle,
          ),
          row(
            FleetTab.payments,
            Icons.payments_outlined,
            l10n.hflPayments,
            l10n.hflPaymentsSubtitle,
          ),
          row(
            FleetTab.paperwork,
            Icons.description_outlined,
            l10n.hflPaperwork,
            l10n.hflPaperworkSubtitle,
          ),
        ],
      ),
    ],
  );
}

/// The Today row: this month, what is waiting and the money, on its own
/// screen (the server cuts it to this person's services and permissions).
HomeDestination _todayDestination(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n,
) => HomeDestination(
  rowKey: const Key('open-today'),
  icon: Icons.today_outlined,
  title: l10n.tdyTitle,
  subtitle: l10n.tdyHomeSubtitle,
  onTap: () {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BusinessTodayScreen(
          businessId: auth.businessId ?? '',
          showLedgerAlerts: todayShowsLedgerAlerts(
            services: auth.effectiveBusinessServices,
            hasPermission: auth.hasBusinessPermission,
          ),
        ),
      ),
    );
  },
);

/// The Deliveries row: scan a package and hand it over. One definition for
/// the standard home (destination staff without Containers) and the simple
/// shipping home (whoever holds the deliveries access).
HomeDestination _deliveriesDestination(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n,
  String businessId,
) => HomeDestination(
  rowKey: const Key('open-deliveries'),
  section: HomeSection.shipping,
  icon: Icons.how_to_reg_outlined,
  title: l10n.dlvTitle,
  subtitle: l10n.dlvSubtitle,
  onTap: () {
    // The Deliveries home (docs/AIR_PACKAGES.md §5): what is ready
    // to hand over, Scan, Enter a code - every package in the
    // access this person holds.
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => DeliveriesHomeScreen(
          businessId: businessId,
          access: auth.packageAccess,
        ),
      ),
    );
  },
);

/// The places the shipping block lists itself, so the standard block that
/// follows it leaves them out (keys of the `_businessDestinations` rows).
const Set<String> homeShippingRowKeys = {
  'open-containers',
  'open-deliveries',
  'open-invoices',
  'open-staff-balances',
};

/// The places a business goes from its home: the ledger, containers,
/// inventory, invoices and the transport board, each behind the same gates it
/// has always had. Shared by the services card and a shop's "More" list, so a
/// place can never be offered on one and forgotten on the other.
List<HomeDestination> _businessDestinations(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n, {
  bool includeInventory = true,
}) {
  final services = auth.effectiveBusinessServices;
  // The lot ledger — activity and expenses from the yard — is its own
  // permission, mirroring the console's `ledger` tab.
  final ledgerBusinessId = auth.businessId ?? '';
  final canUseLotLedger =
      auth.hasBusinessPermission(BusinessPermission.ledger) &&
      ledgerBusinessId.isNotEmpty;
  // Invoices and receipts: `ledger` OR the narrower `invoices` permission.
  final canUseInvoices = auth.hasInvoicesAccess && ledgerBusinessId.isNotEmpty;
  // Staff balances: every member of the business sees every balance.
  final canUseStaffBalances =
      auth.hasBusinessDashboardAccess && ledgerBusinessId.isNotEmpty;
  // Containers - what the business loaded into each box - is its own
  // permission, mirroring the console's `containers` tab, and is offered
  // only to a business that ships (barrels, freight, car transport/parking).
  final canUseContainers =
      auth.hasContainersAccess && ledgerBusinessId.isNotEmpty;
  // Deliveries - scan a package and hand it over - for destination staff
  // who hold the deliveries permission without the containers one. Anyone
  // with containers already scans from Containers.
  final canUseDeliveries =
      auth.hasDeliveriesAccess &&
      !auth.hasContainersAccess &&
      ledgerBusinessId.isNotEmpty;
  // Inventory needs both gates: the business has the service switched on
  // (it is not in the default list, so a legacy business without a stored
  // list never sees it) and this person holds the inventory permission.
  final canUseInventory = inventoryAvailable(
    services: auth.businessServices,
    hasPermission: auth.hasBusinessPermission(BusinessPermission.inventory),
    businessId: ledgerBusinessId,
  );
  // Same two gates as the Car Transport tile itself: the business offers
  // transport and this person holds the transport permission. Everything
  // behind the button - `submitTransportQuote`, `withdrawTransportQuote`,
  // `updateTransportFulfillmentStatus` - is gated on that same permission
  // server-side, so an ungated button would only ever be refused.
  final transportBusinessId = auth.businessId ?? '';
  final canWorkTransport =
      business_services.hasBusinessService(
        services,
        business_services.BusinessServiceKey.carTransport,
      ) &&
      auth.hasBusinessPermission(BusinessPermission.transport) &&
      transportBusinessId.isNotEmpty;
  return [
    if (canUseLotLedger)
      HomeDestination(
        rowKey: const Key('open-lot-ledger'),
        section: HomeSection.cars,
        icon: Icons.receipt_long_outlined,
        title: l10n.lotLedgerTitle,
        subtitle: l10n.lotLedgerSubtitle,
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => LotLedgerScreen(businessId: ledgerBusinessId),
            ),
          );
        },
      ),
    // The loading list: which box each car and barrel went into.
    if (canUseContainers)
      HomeDestination(
        rowKey: const Key('open-containers'),
        section: HomeSection.shipping,
        icon: Icons.view_in_ar_outlined,
        title: l10n.ctrTitle,
        subtitle: l10n.ctrSubtitle,
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => ContainersScreen(businessId: ledgerBusinessId),
            ),
          );
        },
      ),
    if (canUseDeliveries)
      _deliveriesDestination(context, auth, l10n, ledgerBusinessId),
    // Products, their QR tags, and counter sales by scanning.
    if (canUseInventory && includeInventory)
      HomeDestination(
        rowKey: const Key('open-inventory'),
        section: HomeSection.money,
        icon: Icons.qr_code_scanner,
        title: l10n.inventoryTitle,
        subtitle: l10n.inventorySubtitle,
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => InventoryScreen(
                businessId: ledgerBusinessId,
                access: auth.inventoryAccess,
              ),
            ),
          );
        },
      ),
    // Invoices and receipts, written by hand for anything the
    // business sold - on the platform or off it. The ledger
    // permission or the narrower invoices one.
    if (canUseInvoices)
      HomeDestination(
        rowKey: const Key('open-invoices'),
        section: HomeSection.money,
        icon: Icons.receipt_long_outlined,
        title: l10n.invMenuTitle,
        subtitle: l10n.invMenuSubtitle,
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => InvoicesScreen(businessId: ledgerBusinessId),
            ),
          );
        },
      ),
    // Who holds the business's money, who owes it and who is owed - for
    // every member of the team (docs/STAFF_BALANCES.md §1.6), with a count of
    // the handovers waiting on this person.
    if (canUseStaffBalances)
      HomeDestination(
        rowKey: const Key('open-staff-balances'),
        section: HomeSection.money,
        icon: Icons.account_balance_wallet_outlined,
        title: l10n.sbalTitle,
        subtitle: l10n.sbalMenuSubtitle,
        trailing: StaffBalancesBadge(
          businessId: ledgerBusinessId,
          uid: auth.user?.uid ?? '',
          isOwner: auth.isBusinessOwner || auth.isAdmin,
        ),
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => StaffBalancesScreen(
                businessId: ledgerBusinessId,
                currentUid: auth.user?.uid ?? '',
                isOwner: auth.isBusinessOwner || auth.isAdmin,
              ),
            ),
          );
        },
      ),
    // For a carrier rather than a lot: quote what came in, move
    // what was won.
    if (canWorkTransport)
      HomeDestination(
        rowKey: const Key('open-transport-jobs'),
        section: HomeSection.cars,
        icon: Icons.local_shipping_outlined,
        title: l10n.businessTransportTitle,
        subtitle: l10n.businessTransportRowSubtitle,
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) =>
                  BusinessTransportScreen(businessId: transportBusinessId),
            ),
          );
        },
      ),
  ];
}

/// The row of [rows] with the key [key], or null when this person does not
/// hold it.
HomeDestination? _rowKeyed(List<HomeDestination> rows, String key) {
  for (final row in rows) {
    if (row.rowKey == Key(key)) return row;
  }
  return null;
}

/// Everything else the console offers, by the same permissions it uses.
List<HomeTool> _businessTools(
  BuildContext context,
  AuthProvider auth,
  AppLocalizations l10n,
) {
  final services = auth.effectiveBusinessServices;
  final businessId = auth.businessId ?? '';
  final hasCarSales = business_services.hasBusinessService(
    services,
    business_services.BusinessServiceKey.carSales,
  );
  void go(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
  }

  return <HomeTool>[
    if (hasCarSales && auth.hasBusinessPermission(BusinessPermission.listings))
      HomeTool(
        'listings',
        Icons.directions_car_outlined,
        l10n.businessListingsTitle,
        () => go(const StaffCarManagementScreen(showBackButton: true)),
      ),
    if (hasCarSales && auth.hasBusinessPermission(BusinessPermission.purchases))
      HomeTool(
        'purchases',
        Icons.handshake_outlined,
        l10n.businessPurchasesTitle,
        () => Navigator.of(context).pushNamed('/purchase-management'),
      ),
    if (auth.hasBusinessPermission(BusinessPermission.profile))
      HomeTool(
        'profile',
        Icons.storefront_outlined,
        l10n.businessProfile,
        () => Navigator.of(context).pushNamed('/business-profile'),
      ),
    if (auth.hasBusinessPermission(BusinessPermission.destinations))
      HomeTool(
        'destinations',
        Icons.public,
        l10n.businessServicesCoverageTitle,
        () => Navigator.of(context).pushNamed('/destination-countries'),
      ),
    if (businessId.isNotEmpty &&
        auth.hasBusinessPermission(BusinessPermission.destinations))
      HomeTool(
        'offices',
        Icons.place_outlined,
        l10n.businessOfficesTitle,
        () => go(OfficeLocationsScreen(businessId: businessId)),
      ),
    if (auth.hasBusinessPermission(BusinessPermission.people))
      HomeTool(
        'people',
        Icons.group_outlined,
        l10n.businessPeopleTitle,
        () => Navigator.of(context).pushNamed('/add-staff'),
      ),
    if (businessId.isNotEmpty &&
        auth.hasBusinessPermission(BusinessPermission.growth))
      HomeTool(
        'growth',
        Icons.trending_up,
        l10n.extGrowthTitle,
        () => go(
          BusinessGrowthScreen(
            businessId: businessId,
            canUpgrade: auth.isBusinessOwner || auth.isAdmin,
          ),
        ),
      ),
    if (businessId.isNotEmpty)
      HomeTool(
        'reviews',
        Icons.star_outline_rounded,
        l10n.businessReviewsTitle,
        () => go(BusinessReviewsScreen(businessId: businessId)),
      ),
    // Everyone at the business answers WhatsApp; without the Support
    // permission the inbox shows only those conversations.
    if (showBusinessSupportTab(
      isAdmin: auth.isAdmin,
      canManageSupport: auth.hasBusinessPermission(BusinessPermission.support),
      businessId: businessId,
    ))
      HomeTool(
        'support',
        Icons.forum_outlined,
        l10n.supportInbox,
        () => Navigator.of(context).pushNamed('/business-support'),
        trailing: WhatsAppWaitingBadge(
          scope: WhatsAppWaitingScope.business,
          businessId: businessId,
        ),
      ),
  ];
}

/// Everything a shop does besides selling, quieter than the counter above it:
/// one list of places (profile, people, reviews, support, the ledger and
/// invoices where the person holds them), the assistant, and - because it
/// leaves the app - the console last, outlined. Built from the same lists the
/// services card uses, so nothing reachable before is lost.
class _ShopMoreSection extends StatelessWidget {
  const _ShopMoreSection({required this.l10n});

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final businessId = auth.businessId ?? '';
    final rows = <HomeDestination>[
      // Inventory itself is the Products tile above.
      ..._businessDestinations(context, auth, l10n, includeInventory: false),
      for (final tool in _businessTools(context, auth, l10n))
        HomeDestination(
          rowKey: Key('business-tool-${tool.key}'),
          icon: tool.icon,
          title: tool.label,
          trailing: tool.trailing,
          onTap: tool.onPressed,
        ),
      if (businessId.isNotEmpty)
        HomeDestination(
          rowKey: const Key('open-business-assistant'),
          icon: Icons.support_agent,
          title: l10n.businessAssistantOpen,
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => BusinessAssistantScreen(businessId: businessId),
              ),
            );
          },
        ),
    ];
    return Column(
      key: const Key('shop-more'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.shopHomeMoreTitle,
          style: const TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w700,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        HomeDestinationGroup(rows: rows),
        const SizedBox(height: AppSpacing.lg),
        SizedBox(
          width: double.infinity,
          child: AsyncActionButton.outlined(
            icon: Icons.open_in_browser,
            label: l10n.openBusinessConsole,
            loadingLabel: l10n.openingBusinessConsole,
            onPressed: () async {
              final opened = await launchUrl(
                Uri.parse('https://business.laawoldigital.com/'),
                mode: LaunchMode.externalApplication,
              );
              if (!opened && context.mounted) {
                showErrorSnackBar(context, l10n.businessConsoleOpenFailed);
              }
            },
          ),
        ),
        const SizedBox(height: 6),
        Text(
          l10n.businessOperationsWebNote,
          style: Theme.of(
            context,
          ).textTheme.bodySmall?.copyWith(color: AppColors.muted, height: 1.4),
        ),
      ],
    );
  }
}

/// One tile per service the business actually offers, two to a row.
///
/// A tile that only ever said "Barrels" would be a filter chip drawn larger.
/// What earns the space is the number: for parking, what the lot is still
/// owed; for the shipping services, what is still moving. A tile with nothing
/// outstanding still appears - "nothing to chase today" is an answer, and a
/// grid that changed shape as work arrived would be unreadable.
/// How many count tiles share a row: one alone takes the full width, three
/// sit in one row (never two and a lonely third), and larger sets fall back
/// to rows of two or three so no row is left with a single tile.
@visibleForTesting
int serviceOverviewColumns(int count) {
  if (count <= 1) return 1;
  if (count == 2 || count == 4) return 2;
  return 3;
}

class _ServiceOverviewGrid extends StatelessWidget {
  const _ServiceOverviewGrid({
    super.key,
    required this.l10n,
    required this.tiles,
    required this.isLoading,
    required this.selectedCategory,
    required this.onCategoryTapped,
    required this.emptyText,
  });

  final AppLocalizations l10n;
  final List<BusinessServiceTile> tiles;
  final bool isLoading;
  final ServiceCategory selectedCategory;
  final ValueChanged<ServiceCategory> onCategoryTapped;

  /// What an empty grid says.
  final String emptyText;

  @override
  Widget build(BuildContext context) {
    if (tiles.isEmpty) {
      return Text(
        emptyText,
        key: const Key('service-overview-empty'),
        style: Theme.of(
          context,
        ).textTheme.bodyMedium?.copyWith(color: AppColors.muted, height: 1.4),
      );
    }
    return LayoutBuilder(
      builder: (context, constraints) {
        const gap = 10.0;
        final columns = serviceOverviewColumns(tiles.length);
        final tileWidth =
            (constraints.maxWidth - gap * (columns - 1)) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final tile in tiles)
              SizedBox(
                width: tileWidth,
                child: _ServiceOverviewCard(
                  key: Key('service-tile-${tile.category.name}'),
                  l10n: l10n,
                  tile: tile,
                  isLoading: isLoading,
                  isSelected: tile.category == selectedCategory,
                  onTap: () => onCategoryTapped(tile.category),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _ServiceOverviewCard extends StatelessWidget {
  const _ServiceOverviewCard({
    super.key,
    required this.l10n,
    required this.tile,
    required this.isLoading,
    required this.isSelected,
    required this.onTap,
  });

  final AppLocalizations l10n;
  final BusinessServiceTile tile;
  final bool isLoading;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final name = _categoryLabel(tile.category, l10n);
    // The same digit means three different things across the grid, and this
    // caption is the only thing that says which: money owed, records open, or
    // work waiting on this business.
    final caption = switch (tile.meaning) {
      BusinessServiceCountMeaning.unpaid => l10n.businessServiceOverviewUnpaid,
      BusinessServiceCountMeaning.open => l10n.businessServiceOverviewOpen,
      BusinessServiceCountMeaning.needsYou =>
        l10n.businessServiceOverviewNeedsYou,
    };
    // Until the feeds have all reported, a "0" would be a claim the screen
    // cannot make yet.
    final countText = isLoading ? '—' : '${tile.count}';
    return Semantics(
      button: true,
      selected: isSelected,
      label: '$name, $countText $caption',
      // The tile is its own Material rather than an `Ink` decoration.
      //
      // `Ink` paints onto the nearest Material ANCESTOR, and the nearest one
      // here is the Scaffold - underneath the white card this grid sits in. So
      // the border and the selected fill were being painted below the card and
      // hidden by it: tapping a tile filtered the feed, but every tile still
      // looked identical, and the only evidence of the filter was a heading
      // further down the page. Giving the tile its own Material paints the
      // decoration where the tile actually is, and still clips the tap splash
      // to the rounded corners.
      child: Material(
        // White on a hairline; the chosen tile is marked in the logo navy.
        color: isSelected ? AppColors.mist : AppColors.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          side: BorderSide(
            color: isSelected ? AppColors.cobalt : AppColors.hairline,
            width: isSelected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  _categoryIcon(tile.category),
                  color: isSelected ? AppColors.cobalt : AppColors.muted,
                  size: 20,
                ),
                const SizedBox(height: 10),
                Text(
                  name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.25,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Text(
                      countText,
                      style: TextStyle(
                        fontSize: 24,
                        height: 1,
                        fontWeight: FontWeight.w700,
                        // Nothing outstanding is not news; it must not shout.
                        color: tile.count == 0 || isLoading
                            ? AppColors.muted
                            : AppColors.ink,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        caption,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.muted,
                        ),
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

/// The feed's heading, its parking controls, and its loading or empty
/// state. The rows themselves are a lazily built sliver list beside it (see
/// [_ActivityRecordTile]), so a long history costs only what is on screen.
class _ActivitySection extends StatelessWidget {
  const _ActivitySection({
    required this.l10n,
    required this.hasRecords,
    required this.historyLoaded,
    required this.isLoading,
    required this.denseList,
    required this.onDenseListChanged,
    required this.selectedCategory,
    required this.onCategoryChanged,
    required this.facets,
    required this.onToggleKind,
    required this.onTogglePayment,
    required this.onClearFacets,
    required this.searchController,
    required this.onSearchChanged,
    required this.isNarrowed,
    required this.parkedFrom,
    required this.parkedTo,
    required this.onParkedRangeChanged,
    required this.parkingTotals,
    required this.lotFigures,
    required this.lotFilter,
    required this.onLotSelected,
  });

  final AppLocalizations l10n;

  /// Each lot's cars and free spaces (empty for a business with one lot), the
  /// lot the list is narrowed to, and the tap that narrows it.
  final List<ParkingLotFigures> lotFigures;
  final String lotFilter;
  final ValueChanged<String> onLotSelected;

  /// Whether the filtered feed has anything to show.
  final bool hasRecords;

  /// Whether completed records have been asked for. Before that an empty
  /// feed means "nothing open", not "nothing ever".
  final bool historyLoaded;
  final bool isLoading;
  final bool denseList;
  final ValueChanged<bool> onDenseListChanged;
  final ServiceCategory selectedCategory;
  final ValueChanged<ServiceCategory> onCategoryChanged;
  final ParkingFacets facets;
  final ValueChanged<ParkingKind> onToggleKind;
  final ValueChanged<ParkingPaymentClass> onTogglePayment;
  final VoidCallback onClearFacets;
  final TextEditingController searchController;
  final ValueChanged<String> onSearchChanged;

  /// True when a parking filter is hiding something, which is what lets the
  /// empty state say "nothing matches" instead of "you have no records".
  final bool isNarrowed;
  final DateTime? parkedFrom;
  final DateTime? parkedTo;
  final void Function(DateTime? from, DateTime? to) onParkedRangeChanged;

  /// The scoreboard over the parked cars in view, or null when there is
  /// nothing to total. Re-computed as filters narrow the feed, so the numbers
  /// always describe what the owner is looking at.
  final BusinessParkingTotals? parkingTotals;

  /// Picks one end of the window.
  ///
  /// A bound that would invert the window drags the other with it: "from the
  /// 20th to the 10th" is not a range anyone meant to ask for, and the pure
  /// predicate would answer it with an empty list rather than an explanation.
  Future<void> _pickParkedBound(
    BuildContext context, {
    required bool isFrom,
  }) async {
    final current = isFrom ? parkedFrom : parkedTo;
    final picked = await showDatePicker(
      context: context,
      initialDate: current ?? DateTime.now(),
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 730)),
    );
    if (picked == null) return;
    final day = DateTime(picked.year, picked.month, picked.day);
    if (isFrom) {
      final to = parkedTo;
      onParkedRangeChanged(day, to != null && to.isBefore(day) ? day : to);
    } else {
      final from = parkedFrom;
      onParkedRangeChanged(
        from != null && day.isBefore(from) ? day : from,
        day,
      );
    }
  }

  String _boundLabel(String prefix, DateTime? value) => value == null
      ? '$prefix: ${l10n.anyDate}'
      : '$prefix: ${displayDate(value, l10n.localeName)}';

  String _kindLabel(AppLocalizations l10n, ParkingKind kind) {
    switch (kind) {
      case ParkingKind.inLot:
        return l10n.parkingScoreInLot;
      case ParkingKind.reserved:
        return l10n.parkingKindReserved;
      case ParkingKind.pending:
        return l10n.parkingKindPending;
      case ParkingKind.left:
        return l10n.parkingScoreLeft;
      case ParkingKind.cancelled:
        return l10n.parkingKindCancelled;
      case ParkingKind.voided:
        return l10n.parkingKindVoided;
    }
  }

  String _paymentLabel(AppLocalizations l10n, ParkingPaymentClass pay) {
    switch (pay) {
      case ParkingPaymentClass.paid:
        return l10n.paid;
      case ParkingPaymentClass.part:
        return l10n.parkingPayPart;
      case ParkingPaymentClass.unpaid:
        return l10n.notPaid;
      case ParkingPaymentClass.none:
        return '';
    }
  }

  /// A square toggle chip in the app's house style - the same look the payment
  /// and status chips had, now driven by a facet set so several can be on.
  Widget _facetChip({
    required String label,
    required bool selected,
    required VoidCallback onTap,
    required Color fill,
    required Color selectedText,
  }) {
    return FilterChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
      labelStyle: TextStyle(
        color: selected ? selectedText : AppColors.ink,
        fontWeight: FontWeight.w600,
      ),
      showCheckmark: false,
      backgroundColor: AppColors.paper,
      selectedColor: fill,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.zero,
        side: BorderSide(color: fill.withValues(alpha: selected ? 1 : 0.5)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // The tiles above are the only way to narrow this feed now - the
        // filter chips that used to sit here did the same job twice. What the
        // tiles cannot say is "you are looking at one service", so the heading
        // does, and carries the way back.
        Row(
          children: [
            Expanded(
              child: Text(
                selectedCategory == ServiceCategory.all
                    ? l10n.recentActivity
                    : '${l10n.recentActivity} • '
                          '${_categoryLabel(selectedCategory, l10n)}',
                style: const TextStyle(
                  color: AppColors.ink,
                  fontSize: 17,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            if (selectedCategory != ServiceCategory.all)
              TextButton.icon(
                key: const Key('activity-show-all'),
                onPressed: () => onCategoryChanged(ServiceCategory.all),
                icon: const Icon(Icons.close, size: 16),
                label: Text(l10n.businessServiceOverviewShowAll),
              ),
          ],
        ),
        // Paid / Not paid, offered only where it means something. The lot's
        // question is "who still owes me", and scrolling a mixed activity
        // list for amber badges was the only way to answer it.
        if (selectedCategory == ServiceCategory.parking) ...[
          // The lot's spreadsheet kept totals in the margin - at the lot,
          // left, collected, owed. This is the live version, re-totalling to
          // whatever the filters below leave in view, the same as the console.
          if (parkingTotals != null) ...[
            const SizedBox(height: 12),
            _ParkingScoreboard(l10n: l10n, totals: parkingTotals!),
          ],
          // Several lots: each with its cars and free spaces; tapping one
          // narrows the list (and the scoreboard) to it.
          if (lotFigures.length >= 2) ...[
            const SizedBox(height: 12),
            ParkingLotStrip(
              figures: lotFigures,
              selected: lotFilter,
              onSelect: onLotSelected,
            ),
          ],
          // Same two layouts as the console, same default. The dense one
          // carries the columns a card cannot: days, rate, total, who
          // registered the car and who took the money.
          const SizedBox(height: 12),
          Row(
            children: [
              // Settling the books: the month just ended, its bills to send.
              TextButton.icon(
                key: const Key('open-parking-month-end'),
                onPressed: () {
                  final businessId =
                      context.read<AuthProvider>().businessId ?? '';
                  if (businessId.isEmpty) return;
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) =>
                          ParkingMonthEndScreen(businessId: businessId),
                    ),
                  );
                },
                icon: const Icon(Icons.event_available_outlined, size: 18),
                label: Text(l10n.pmeButton),
              ),
              const Spacer(),
              _ParkingViewToggle(
                l10n: l10n,
                dense: denseList,
                onChanged: onDenseListChanged,
              ),
            ],
          ),
          // One-time WhatsApp welcome to the customers already parked. The
          // owner's (or a platform admin's) alone, and only while the
          // business's WhatsApp switch is on - the entry hides itself
          // otherwise.
          Builder(
            builder: (context) {
              final auth = context.read<AuthProvider>();
              return Align(
                alignment: AlignmentDirectional.centerStart,
                child: ParkingWelcomeEntry(
                  businessId: auth.businessId ?? '',
                  canSend: auth.isBusinessOwner || auth.isAdmin,
                ),
              );
            },
          ),
          // Tracking code, owner, car, VIN - the same fields the console
          // searches, in the same order, so the same query finds the same car
          // on both.
          const SizedBox(height: 12),
          TextField(
            key: const Key('parking-search'),
            controller: searchController,
            onChanged: onSearchChanged,
            decoration: InputDecoration(
              isDense: true,
              prefixIcon: const Icon(Icons.search, size: 20),
              hintText: l10n.searchParkedCars,
              suffixIcon: searchController.text.isEmpty
                  ? null
                  : IconButton(
                      key: const Key('parking-search-clear'),
                      icon: const Icon(Icons.close, size: 18),
                      onPressed: () {
                        searchController.clear();
                        onSearchChanged('');
                      },
                    ),
            ),
          ),
          // Two composable facets: which status kind, and which payment class.
          // Each toggles on its own and they AND together, so "In the lot" +
          // "Not paid" narrows to unpaid walk-ups - the compound question a
          // single dropdown could never ask. The console does exactly this.
          const SizedBox(height: 12),
          SingleChildScrollView(
            key: const Key('parking-kind-filter'),
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final kind in ParkingKind.values)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: _facetChip(
                      label: _kindLabel(l10n, kind),
                      selected: facets.kinds.contains(kind),
                      onTap: () => onToggleKind(kind),
                      fill: AppColors.ink,
                      selectedText: AppColors.paper,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          SingleChildScrollView(
            key: const Key('parking-payment-filter'),
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final pay in const [
                  ParkingPaymentClass.paid,
                  ParkingPaymentClass.part,
                  ParkingPaymentClass.unpaid,
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    // Mirrors the badge: sage for paid, teal for part, amber
                    // for unpaid (which carries dark ink for contrast).
                    child: _facetChip(
                      label: _paymentLabel(l10n, pay),
                      selected: facets.payments.contains(pay),
                      onTap: () => onTogglePayment(pay),
                      fill: switch (pay) {
                        ParkingPaymentClass.paid => AppColors.sage,
                        ParkingPaymentClass.part => AppColors.cobalt,
                        _ => AppColors.warn,
                      },
                      selectedText: pay == ParkingPaymentClass.unpaid
                          ? AppColors.ink
                          : AppColors.paper,
                    ),
                  ),
                if (!facets.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ActionChip(
                      label: Text(l10n.parkingFiltersClear),
                      onPressed: onClearFacets,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.zero,
                        side: BorderSide(
                          color: AppColors.ink.withValues(alpha: 0.5),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          // "Which cars were parked that week." A stay that OVERLAPS the
          // window counts, so a car that arrived before it and leaves after it
          // is still listed - the long stays are exactly the ones a lot is
          // looking for. Either bound alone is a valid question.
          const SizedBox(height: 12),
          Wrap(
            key: const Key('parking-date-range-filter'),
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                l10n.parkedBetween,
                style: const TextStyle(
                  color: AppColors.ink,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
              OutlinedButton.icon(
                key: const Key('parking-range-from'),
                onPressed: () => _pickParkedBound(context, isFrom: true),
                icon: const Icon(Icons.event, size: 16),
                label: Text(_boundLabel(l10n.dateFrom, parkedFrom)),
              ),
              OutlinedButton.icon(
                key: const Key('parking-range-to'),
                onPressed: () => _pickParkedBound(context, isFrom: false),
                icon: const Icon(Icons.event_available, size: 16),
                label: Text(_boundLabel(l10n.dateTo, parkedTo)),
              ),
              if (parkedFrom != null || parkedTo != null)
                TextButton.icon(
                  key: const Key('parking-range-clear'),
                  onPressed: () => onParkedRangeChanged(null, null),
                  icon: const Icon(Icons.close, size: 16),
                  label: Text(l10n.clearDates),
                ),
            ],
          ),
        ],
        const SizedBox(height: 16),
        if (isLoading)
          const Center(child: CircularProgressIndicator())
        else if (!hasRecords)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
            decoration: BoxDecoration(
              color: AppColors.paper,
              border: Border.all(color: AppColors.rule),
            ),
            child: Text(
              // "You have nothing", "nothing is open" and "nothing matches
              // what you asked for" are different problems, and only the last
              // is fixed by clearing a filter. The console says so; this used
              // to not.
              isNarrowed && selectedCategory == ServiceCategory.parking
                  ? l10n.noParkingRecordsMatchFilter
                  : historyLoaded
                  ? l10n.noRecordsYet
                  : l10n.noOpenRecords,
              style: TextStyle(
                fontSize: 15,
                color: AppColors.muted,
                fontWeight: FontWeight.w600,
              ),
              textAlign: TextAlign.center,
            ),
          ),
      ],
    );
  }
}

/// One row of the feed, built only when it scrolls into view.
class _ActivityRecordTile extends StatelessWidget {
  const _ActivityRecordTile({
    required this.l10n,
    required this.record,
    required this.denseList,
    required this.staffNames,
    required this.containerLinks,
    this.lots = const [],
    this.businessId = '',
  });

  /// The business's lots: a car's lot is named on its row only when there is
  /// more than one to tell apart (docs/PARKING_LOTS.md).
  final List<ParkingLot> lots;
  final String businessId;

  final AppLocalizations l10n;
  final ActivityRecord record;
  final bool denseList;
  final Map<String, String> staffNames;

  /// VIN → container link, for the parked-car rows. Empty when the business
  /// holds no containers permission.
  final Map<String, ContainerVinLink> containerLinks;

  /// The lot's name for a parked car's row, '' for a one-lot business.
  String _lotNameOn(ParkedCar car) => lots.length > 1
      ? parkingLotNameOf(car.paymentFields, businessId, lots)
      : '';

  @override
  Widget build(BuildContext context) {
    final paymentNote =
        record.category == ServiceCategory.parking &&
            record.payload is ParkedCar &&
            (record.payload as ParkedCar).isBusinessEntered
        ? businessParkingPaymentStatusLabel(
            l10n,
            (record.payload as ParkedCar).paymentFields,
          )
        : '';
    if (record.category == ServiceCategory.parking &&
        record.payload is ParkedCar &&
        denseList) {
      final car = record.payload as ParkedCar;
      return _ParkingListRow(
        l10n: l10n,
        car: car,
        lotName: _lotNameOn(car),
        staffNames: staffNames,
        containerLink: containerLinks[car.vinNumber.trim().toUpperCase()],
        onTap: () =>
            Navigator.pushNamed(context, '/parked-car-details', arguments: car),
      );
    }
    final card = _RecordCard(
      title: record.title,
      containerLink:
          record.category == ServiceCategory.parking &&
              record.payload is ParkedCar
          ? containerLinks[(record.payload as ParkedCar).vinNumber
                .trim()
                .toUpperCase()]
          : null,
      subtitle: [
        record.subtitle,
        if (paymentNote.isNotEmpty) paymentNote,
        if (record.payload is ParkedCar &&
            record.category == ServiceCategory.parking &&
            _lotNameOn(record.payload as ParkedCar).isNotEmpty)
          _lotNameOn(record.payload as ParkedCar),
      ].join(' • '),
      date: record.date,
      categoryLabel: _categoryLabel(record.category, l10n),
      categoryIcon: _categoryIcon(record.category),
      // Only a parked car carries a payment badge; the widget itself
      // returns nothing for a customer booking, a cancelled record or
      // an entry with nothing to collect.
      paymentFields:
          record.category == ServiceCategory.parking &&
              record.payload is ParkedCar
          ? (record.payload as ParkedCar).paymentFields
          : null,
      voidedNote:
          record.category == ServiceCategory.parking &&
              record.payload is ParkedCar &&
              businessParkingVoided((record.payload as ParkedCar).paymentFields)
          ? _parkedCarVoidedNote(
              l10n,
              (record.payload as ParkedCar).paymentFields,
              staffNames,
            )
          : null,
    );

    void Function()? onTap;
    if (record.category == ServiceCategory.parking &&
        record.payload is ParkedCar) {
      final car = record.payload as ParkedCar;
      onTap = () {
        Navigator.pushNamed(context, '/parked-car-details', arguments: car);
      };
    } else if (record.category == ServiceCategory.barrels &&
        record.payload is BarrelShipment) {
      final shipment = record.payload as BarrelShipment;
      onTap = () {
        Navigator.pushNamed(
          context,
          '/barrel-shipment-details',
          arguments: shipment,
        );
      };
    } else if (record.category == ServiceCategory.transport &&
        record.payload is TransportRequest) {
      final request = record.payload as TransportRequest;
      onTap = () {
        Navigator.pushNamed(
          context,
          '/transport-request-details',
          arguments: request,
        );
      };
    } else if (record.category == ServiceCategory.freight) {
      onTap = () {
        unawaited(
          launchUrl(
            Uri.parse('https://business.laawoldigital.com/'),
            mode: LaunchMode.externalApplication,
          ),
        );
      };
    } else {
      onTap = null;
    }

    if (onTap != null) {
      return GestureDetector(onTap: onTap, child: card);
    }
    return card;
  }
}

/// The lot's margin totals, made live. Cars in the lot and departed as counts;
/// money collected and still owed as amounts; capacity when the lot has set
/// it. The whole thing re-totals to whatever the filters below leave in view,
/// the same numbers the console shows over its table.
class _ParkingScoreboard extends StatelessWidget {
  const _ParkingScoreboard({required this.l10n, required this.totals});

  final AppLocalizations l10n;
  final BusinessParkingTotals totals;

  @override
  Widget build(BuildContext context) {
    final money = NumberFormat.simpleCurrency(
      locale: Localizations.localeOf(context).toString(),
      name: 'USD',
    );
    final stats = <Widget>[
      _ParkingStat(label: l10n.parkingScoreInLot, value: '${totals.inLot}'),
      if (totals.reserved > 0)
        _ParkingStat(
          label: l10n.parkingKindReserved,
          value: '${totals.reserved}',
        ),
      _ParkingStat(label: l10n.parkingScoreLeft, value: '${totals.left}'),
      _ParkingStat(
        label: l10n.parkingScoreCollected,
        value: money.format(totals.collected),
      ),
      _ParkingStat(
        label: l10n.parkingScoreOwed,
        value: money.format(totals.owed),
        emphasis: totals.owed > 0,
      ),
      if (totals.spacesTotal > 0)
        _ParkingStat(
          label: l10n.parkingScoreSpaces,
          value: '${totals.spacesUsed} / ${totals.spacesTotal}',
        ),
    ];
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.rule),
      ),
      child: Wrap(spacing: 22, runSpacing: 12, children: stats),
    );
  }
}

class _ParkingStat extends StatelessWidget {
  const _ParkingStat({
    required this.label,
    required this.value,
    this.emphasis = false,
  });

  final String label;
  final String value;

  /// Owed is drawn in the warning colour when there is anything to chase, so
  /// the one number a lot acts on stands out - like the console's amber.
  final bool emphasis;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label.toUpperCase(),
          style: const TextStyle(
            color: AppColors.muted,
            fontSize: 11,
            fontWeight: FontWeight.w600,
            letterSpacing: 0.4,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          value,
          style: TextStyle(
            color: emphasis ? AppColors.warn : AppColors.ink,
            fontSize: 18,
            fontWeight: FontWeight.bold,
          ),
        ),
      ],
    );
  }
}

/// List or Cards, the console's own pair.
class _ParkingViewToggle extends StatelessWidget {
  const _ParkingViewToggle({
    required this.l10n,
    required this.dense,
    required this.onChanged,
  });

  final AppLocalizations l10n;
  final bool dense;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _segment(l10n.parkingViewList, dense, () => onChanged(true)),
          _segment(l10n.parkingViewCards, !dense, () => onChanged(false)),
        ],
      ),
    );
  }

  Widget _segment(String label, bool selected, VoidCallback onTap) {
    return PressableScale(
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        curve: Curves.easeOut,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        color: selected ? AppColors.ink : Colors.transparent,
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w700,
            color: selected ? AppColors.paper : AppColors.muted,
          ),
        ),
      ),
    );
  }
}

/// One parked car, the way the console's table row shows it.
///
/// The console has eleven columns; a phone has one. Nothing is dropped — the
/// columns are stacked into three lines that read left to right the way the
/// table does: what the car is and what it costs, who left it and what it has
/// run up, then the dates, the standing, and the two names. Money sits hard
/// right on its own line so a column of totals still scans down the page.
/// The parking list row, for a widget test (the row itself stays private to
/// this screen).
@visibleForTesting
Widget parkingListRowForTest({
  required AppLocalizations l10n,
  required ParkedCar car,
  Map<String, String> staffNames = const {},
}) =>
    _ParkingListRow(l10n: l10n, car: car, staffNames: staffNames, onTap: () {});

class _ParkingListRow extends StatelessWidget {
  const _ParkingListRow({
    required this.l10n,
    required this.car,
    required this.staffNames,
    required this.onTap,
    this.containerLink,
    this.lotName = '',
  });

  /// The lot the car stands in; '' for a business with one lot.
  final String lotName;

  final AppLocalizations l10n;
  final ParkedCar car;
  final Map<String, String> staffNames;
  final VoidCallback onTap;

  /// Where this car is, if it is on a container that has not arrived:
  /// "In MSKU1234567 · sailed 3 Oct", or "Loading in `name`".
  final ContainerVinLink? containerLink;

  String _staff(Object? uid) {
    final key = (uid ?? '').toString().trim();
    if (key.isEmpty) return '';
    return receivedByName(l10n, key, staffNames[key] ?? '');
  }

  @override
  Widget build(BuildContext context) {
    final fields = car.paymentFields;
    final currency = NumberFormat.simpleCurrency(
      locale: Localizations.localeOf(context).toString(),
      name: 'USD',
    );
    final dates = DateFormat.MMMd(Localizations.localeOf(context).toString());

    final vehicle = [
      car.carYear,
      car.carMake,
      car.carModel,
    ].where((part) => part.trim().isNotEmpty).join(' ');
    final identifier = car.vinNumber.trim().isNotEmpty
        ? car.vinNumber.trim()
        : car.trackingCode;
    final depositor = (fields['customerName'] ?? car.ownerName ?? '')
        .toString()
        .trim();
    final phone = (fields['customerPhone'] ?? '').toString().trim();

    final days = businessParkingStayDays(fields);
    final rate = num.tryParse('${fields['dailyRate'] ?? 0}')?.toDouble() ?? 0;
    final total = businessParkingAmountDue(fields);
    final openEnded = car.parkingEndDate == null;

    final registeredBy = _staff(fields['enteredByUid']);
    final receivedBy = _staff(
      fields['receivedByStaffId'] ?? fields['directPaymentMarkedByUid'],
    );
    // A voided car stays in the list, at the end, struck through.
    final voided = businessParkingVoided(fields);
    final strike = voided ? TextDecoration.lineThrough : null;

    return Opacity(
      opacity: voided ? 0.6 : 1,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: PressableScale(
          onTap: () {
            AppHaptics.selection();
            onTap();
          },
          child: Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
            decoration: BoxDecoration(
              color: AppColors.paper,
              border: Border.all(color: AppColors.rule),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              vehicle.isEmpty ? car.trackingCode : vehicle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: AppColors.ink,
                                decoration: strike,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            total > 0 ? currency.format(total) : '—',
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: AppColors.ink,
                              decoration: strike,
                              // Digits line up down the column.
                              fontFeatures: const [
                                FontFeature.tabularFigures(),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          // A team member's own car says so next to the name;
                          // "former" once they are off the team list.
                          if (car.isTeamCar) ...[
                            ParkingTeamTagChip(
                              tag: parkingTeamTagOf(
                                car.forStaffId,
                                staffNames.keys,
                              ),
                            ),
                            const SizedBox(width: 6),
                          ],
                          Expanded(
                            child: Text(
                              [
                                if (depositor.isNotEmpty) depositor,
                                if (phone.isNotEmpty) phone,
                                identifier,
                              ].join(' · '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.muted,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            rate > 0
                                ? l10n.parkingDaysAtRate(
                                    days,
                                    currency.format(rate),
                                  )
                                : l10n.parkingUnbilledDays(days),
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.muted,
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                      if (voided) ...[
                        const SizedBox(height: 4),
                        _parkedCarVoidedNote(l10n, fields, staffNames),
                      ],
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          if (car.isBusinessEntered)
                            BusinessParkingPaymentBadge(paymentFields: fields)
                          else
                            _rowMeta(
                              businessParkingPaymentStatusLabel(l10n, fields),
                            ),
                          if (lotName.isNotEmpty)
                            ParkingLotBadge(name: lotName),
                          if (containerLink != null)
                            ContainerLinkChip(link: containerLink!),
                          _rowMeta(
                            '${dates.format(car.parkingDate)} → '
                            '${openEnded ? l10n.parkingOpenEnded : dates.format(car.parkingEndDate!)}',
                          ),
                          if (registeredBy.isNotEmpty)
                            _rowMeta(
                              '${l10n.parkingRegisteredBy}: $registeredBy',
                            ),
                          if (receivedBy.isNotEmpty)
                            _rowMeta('${l10n.parkingReceivedBy}: $receivedBy'),
                        ],
                      ),
                    ],
                  ),
                ),
                const Padding(
                  padding: EdgeInsets.only(left: 6, top: 2),
                  child: Icon(
                    Icons.arrow_forward_ios,
                    color: AppColors.muted,
                    size: 14,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _rowMeta(String text) {
    return Text(
      text,
      style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
    );
  }
}

/// The "Voided · reason · by · date" line under a voided parked car.
Widget _parkedCarVoidedNote(
  AppLocalizations l10n,
  Map<String, dynamic> fields,
  Map<String, String> staffNames,
) {
  final by = '${fields['voidedByStaffId'] ?? ''}'.trim();
  final at = fields['voidedAt'];
  return VoidedNote(
    status: l10n.parkingVoidedStatus,
    reason: '${fields['voidReason'] ?? ''}',
    byName: by.isEmpty ? '' : staffNames[by] ?? '',
    at: at is Timestamp ? at.toDate() : (at is DateTime ? at : null),
  );
}

class _RecordCard extends StatelessWidget {
  const _RecordCard({
    required this.title,
    required this.subtitle,
    required this.date,
    required this.categoryLabel,
    required this.categoryIcon,
    this.paymentFields,
    this.containerLink,
    this.voidedNote,
  });

  /// Set for a voided record: the card is struck through and says why.
  final Widget? voidedNote;

  final String title;
  final String subtitle;
  final DateTime date;
  final String categoryLabel;
  final IconData categoryIcon;

  /// Where a parked car is, when it is on a container that has not arrived.
  final ContainerVinLink? containerLink;

  /// Raw parked-car fields, or null for a record that has no payment state of
  /// its own to show.
  final Map<String, dynamic>? paymentFields;

  @override
  Widget build(BuildContext context) {
    final locale = Localizations.localeOf(context).toLanguageTag();
    final strike = voidedNote != null ? TextDecoration.lineThrough : null;

    final card = Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // The category chip and the payment badge wrap rather than
                    // overflow: two chips plus a date do not fit one line on a
                    // narrow phone.
                    Expanded(
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.parchment,
                              border: Border.all(color: AppColors.rule),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  categoryIcon,
                                  color: AppColors.cobalt,
                                  size: 16,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  categoryLabel,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.ink,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (paymentFields != null)
                            BusinessParkingPaymentBadge(
                              paymentFields: paymentFields!,
                            ),
                          if (containerLink != null)
                            ContainerLinkChip(link: containerLink!),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      displayDate(date, locale),
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.muted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                    color: AppColors.ink,
                    decoration: strike,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  subtitle,
                  style: TextStyle(
                    fontSize: 14,
                    color: AppColors.muted,
                    decoration: strike,
                  ),
                ),
                if (voidedNote != null) ...[
                  const SizedBox(height: 6),
                  voidedNote!,
                ],
              ],
            ),
          ),
          const SizedBox(width: 12),
          Icon(Icons.arrow_forward_ios, color: AppColors.muted, size: 16),
        ],
      ),
    );
    return voidedNote == null ? card : Opacity(opacity: 0.6, child: card);
  }
}
