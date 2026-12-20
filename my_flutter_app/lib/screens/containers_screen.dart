import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' hide AuthProvider;
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show FilteringTextInputFormatter;
import 'package:intl/intl.dart' hide TextDirection;
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/calling_code_catalog.dart';
import '../data/country_catalog.dart';
import '../data/ocean_carrier_catalog.dart';
import '../l10n/app_localizations.dart';
import '../models/destination_country.dart';
import '../providers/auth_provider.dart';
import '../services/business_activity_queries.dart';
import '../services/container_delivery.dart';
import '../services/container_delivery_service.dart';
import '../services/business_parking_entry.dart' show businessParkingVoided;
import '../services/container_lot_cars.dart';
import '../services/business_price_list.dart' show priceLbText;
import '../services/business_volume.dart' show volumeFeedSignature;
import '../services/business_weight_unit.dart';
import '../services/container_feed_plan.dart';
import '../services/container_manifest.dart';
import '../services/container_packages.dart';
import '../services/container_ship.dart';
import '../services/shipping_home.dart' show airOnlyBusiness, sellsSeaFrom;
import '../services/known_car_lookup.dart';
import '../services/line_resend.dart';
import '../services/line_pieces.dart';
import '../services/label_printer.dart' show LabelPrinterController;
import '../services/lot_customers.dart';
import '../services/lot_ledger.dart';
import '../services/package_labels.dart' show PackageLabelsTarget;
import '../services/package_proof.dart';
import '../services/price_list_fill.dart' show PriceFill;
import '../services/package_request_feed.dart';
import '../services/package_request_service.dart';
import '../services/pieces_stayed.dart';
import '../services/phone_accounts.dart'
    show RecordPhoneField, RecordPhoneFlags;
import '../services/vin_decoder_service.dart';
import '../services/invoice_ledger.dart'
    show invoiceCentsToInput, invoicePaymentMethods;
import '../services/waiting_package_service.dart';
import '../services/waiting_packages.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/action_confirmation.dart';
import '../utils/vin_utils.dart';
import '../widgets/app_back_button.dart';
import '../widgets/pieces_stayed_sheet.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/container_volume_card.dart';
import '../widgets/country_phone_field.dart';
import '../widgets/label_print_sheet.dart';
import '../widgets/line_resend_widgets.dart';
import '../utils/date_display.dart' show displayDay, displayMonthDay, parseDayKey;
import '../widgets/lot_sheets.dart';
import '../widgets/received_by_options.dart';
import '../widgets/package_delivery_widgets.dart';
import '../widgets/package_money.dart';
import '../widgets/phone_account_widgets.dart' show RecordPhoneFlagNotes;
import '../widgets/pieces_editor.dart';
import '../widgets/proof_fields.dart';
import '../widgets/proof_ticks.dart';
import '../widgets/waiting_package_fields.dart';
import 'add_waiting_packages_sheet.dart';
import 'bank_check_sheet.dart';
import 'business_requests_screen.dart';
import 'container_loading_screen.dart';
import 'label_printer_settings_screen.dart';
import 'package_payment_sheet.dart';
import 'package_result_screen.dart';
import 'package_scan_screen.dart';
import 'vin_scanner_screen.dart';
import 'waiting_packages_screen.dart';
import '../services/whatsapp_conversations.dart' show messageCustomerTargets;
import '../widgets/ship_mode_choice.dart';
import '../widgets/package_receipt_widgets.dart';
import '../widgets/whatsapp_widgets.dart'
    show PackageUpdateTicks, openWhatsAppForLine;
import 'zelle_check_sheet.dart' show zelleViewerIsOwner;

/// Containers, yard-side.
///
/// A business registers the physical boxes it ships and records what it
/// loaded into each: a car (VIN first), barrels, or anything else, each line
/// saying whose it is. This is the business's own loading list - customers
/// never see it - and the phone in the yard is where most of it gets written,
/// so the screen carries the whole capability of the console: create, load,
/// move, ship, arrive, print, search, history.
///
/// Every rule the server enforces is checked first by
/// `services/container_manifest.dart`, which mirrors the server module, so a
/// refusal is shown at the field before the round trip and in the same words
/// when the server refuses anyway.
/// A business's containers and their lines, listened to ONCE and shared.
///
/// The list screen owns one, and every container detail opened from it reads
/// the same feed - the detail used to open a second listener on both
/// collections each time a box was tapped. A detail opened from anywhere
/// else (a scanned package) makes and disposes its own.
///
/// Bounded, the way the console's containers panel reads them
/// (`services/container_feed_plan.dart`): the open boxes and the packages
/// waiting for one, whole and live; the arrived boxes newest first, a page
/// at a time ([loadMoreArrived]), with exactly their lines; any box opened
/// from a link ([focus]); and the rest of every split package on screen.
/// It used to listen to every container and line the business ever had.
class ContainerFeed extends ChangeNotifier {
  ContainerFeed(this.businessId, {FirebaseFirestore? db}) : _dbOverride = db {
    _listen();
  }

  /// A feed that holds the boxes and lines it is given and listens to
  /// nothing: how a widget test shows a screen that reads one.
  @visibleForTesting
  ContainerFeed.fixed(
    this.businessId, {
    this.containers = const [],
    this.lines = const [],
  }) : _dbOverride = null,
       _fixedRows = true {
    _open = [
      for (final c in containers)
        if (!c.isArrived) c,
    ];
    _arrived = [
      for (final c in containers)
        if (c.isArrived) c,
    ];
    _openLoaded = true;
    _arrivedLoaded = true;
    _openLinesLoaded = true;
    _waitingLoaded = true;
  }

  final String businessId;
  final FirebaseFirestore? _dbOverride;

  /// Built by [ContainerFeed.fixed] (a test or a seeded screen): every row it
  /// will ever have is already here, so nothing is read for a focused box.
  bool _fixedRows = false;

  /// Read when a query is first opened, never at construction.
  FirebaseFirestore get _db => _dbOverride ?? FirebaseFirestore.instance;
  final List<StreamSubscription<Object?>> _subs = [];

  List<ShippingContainer> containers = const [];
  List<ContainerLine> lines = const [];

  // Each read's own rows; [containers] and [lines] are merged from them.
  List<ShippingContainer> _open = const [];
  List<ShippingContainer> _arrived = const [];
  final Map<String, ShippingContainer> _focusedRows = {};
  List<ContainerLine> _openLines = const [];
  List<ContainerLine> _waitingLines = const [];
  final Map<String, List<ContainerLine>> _chunkLines = {};
  final Map<String, List<ContainerLine>> _groupLines = {};
  final Map<String, ContainerLine> _rootRows = {};

  // The `in` reads, kept by their ids so an unchanged group stays open.
  List<List<String>> _lineChunks = const [];
  final Map<String, StreamSubscription<Object?>> _chunkSubs = {};
  List<List<String>> _groupChunks = const [];
  final Map<String, StreamSubscription<Object?>> _groupSubs = {};
  final Map<String, StreamSubscription<Object?>> _rootSubs = {};

  /// Boxes opened from a link, counted per opener, and which of them have
  /// answered (found or not).
  final Map<String, int> _focusCount = {};
  final Map<String, StreamSubscription<Object?>> _focusSubs = {};
  final Set<String> _focusAnswered = {};

  /// Arrived boxes: how many pages are read, whether the last came back
  /// full, and the server's count of all of them.
  int _arrivedPages = 1;
  bool _arrivedFull = false;
  bool loadingMoreArrived = false;
  StreamSubscription<Object?>? _arrivedSub;
  int? _arrivedServerCount;
  String _countKey = '';
  Timer? _countDebounce;
  Timer? _loadingSafety;

  bool _openLoaded = false;
  bool _arrivedLoaded = false;
  bool _openLinesLoaded = false;
  bool _waitingLoaded = false;

  /// Every package's group (a line and the parts split from it), by root
  /// id: worked out once per change of [lines], never per row drawn.
  Map<String, LineGroupSummary> get groups =>
      _groups ??= lineGroupsByRoot(lines);
  Map<String, LineGroupSummary>? _groups;

  /// What this month's volume is counted from ([volumeFeedSignature]): the
  /// open boxes, their lines and the waiting packages - the work a new
  /// receipt or a sailing changes. Worked out once per change, null until
  /// those reads answered.
  String? get volumeSignature => !loaded || !linesLoaded
      ? null
      : (_volumeSignature ??= volumeFeedSignature(
          [..._openLines, ..._waitingLines],
          _open,
        ));
  String? _volumeSignature;
  bool get linesLoaded => _openLinesLoaded && _waitingLoaded;
  bool get loaded => _openLoaded && _arrivedLoaded;

  /// Either container read was refused or dropped; the next answer clears it.
  bool get failed => _openFailed || _arrivedFailed;
  bool _openFailed = false;
  bool _arrivedFailed = false;
  bool _disposed = false;

  /// Containers in each state: loading and at sea exactly, from the whole
  /// open read; arrived from the server's count of every arrival.
  Map<String, int> get statusCounts {
    final out = <String, int>{
      for (final status in containerStatuses) status: 0,
    };
    for (final c in _open) {
      out[c.status] = (out[c.status] ?? 0) + 1;
    }
    out[containerStatusArrived] =
        arrivedCountShown(_arrivedServerCount, _arrived.length);
    return out;
  }

  /// An older page of arrived boxes may exist.
  bool get hasMoreArrived => _arrivedFull;

  /// Whether [containerId] has been looked for: it is held, or the read that
  /// looks for it answered (found or not).
  bool isSettled(String containerId) =>
      loaded &&
      (containers.any((c) => c.id == containerId) ||
          _focusAnswered.contains(containerId));

  void _listen() {
    final id = businessId;
    // The spinner always resolves, even if a read never answers: no open
    // read is a failure; a late arrived page only leaves the list shorter.
    _loadingSafety = Timer(const Duration(seconds: 20), () {
      if (_disposed || loaded) return;
      if (!_openLoaded) _openFailed = true;
      _openLoaded = true;
      _arrivedLoaded = true;
      _changed();
    });
    _subs.add(openContainersSpec(id).build(_db).snapshots().listen((snap) {
      _open = [
        for (final d in snap.docs) ShippingContainer.fromMap(d.id, d.data()),
      ];
      _openLoaded = true;
      _openFailed = false;
      _volumeSignature = null;
      _rebuildContainers();
    }, onError: (_) {
      _openLoaded = true;
      _openFailed = true;
      _changed();
    }));

    _subs.add(openContainerLinesSpec(id).build(_db).snapshots().listen((snap) {
      _openLines = [
        for (final d in snap.docs) ContainerLine.fromMap(d.id, d.data()),
      ];
      _openLinesLoaded = true;
      _volumeSignature = null;
      _rebuildLines();
    }, onError: (_) {
      _openLinesLoaded = true;
      _changed();
    }));

    _subs.add(waitingContainerLinesSpec(id).build(_db).snapshots().listen((
      snap,
    ) {
      _waitingLines = [
        for (final d in snap.docs) ContainerLine.fromMap(d.id, d.data()),
      ];
      _waitingLoaded = true;
      _volumeSignature = null;
      _rebuildLines();
    }, onError: (_) {
      _waitingLoaded = true;
      _changed();
    }));

    _listenArrived();
  }

  /// (Re)opens the arrived read at the current page count. A growing limit
  /// keeps the boxes already on screen live; the SDK serves the overlap
  /// from its cache.
  void _listenArrived() {
    final spec = arrivedContainersPageSpec(businessId, pages: _arrivedPages);
    _arrivedSub?.cancel();
    _arrivedSub = spec.build(_db).snapshots().listen((snap) {
      _arrived = [
        for (final d in snap.docs) ShippingContainer.fromMap(d.id, d.data()),
      ];
      _arrivedFull = arrivedPageFull(snap.docs.length, spec.limit ?? 0);
      _arrivedLoaded = true;
      _arrivedFailed = false;
      loadingMoreArrived = false;
      _rebuildContainers();
    }, onError: (_) {
      _arrivedLoaded = true;
      _arrivedFailed = true;
      loadingMoreArrived = false;
      _changed();
    });
  }

  /// The next page of arrived boxes, and their lines.
  void loadMoreArrived() {
    if (_disposed || loadingMoreArrived || !_arrivedFull) return;
    loadingMoreArrived = true;
    _arrivedPages++;
    _changed();
    _listenArrived();
  }

  /// Keeps [containerId] and its lines read while a detail shows it, even
  /// when it is an arrival older than the pages loaded. Pair with [unfocus].
  void focus(String containerId) {
    final cid = containerId.trim();
    if (_disposed || cid.isEmpty) return;
    if (_fixedRows) {
      _focusAnswered.add(cid);
      return;
    }
    final n = (_focusCount[cid] ?? 0) + 1;
    _focusCount[cid] = n;
    if (n > 1) return;
    _focusSubs[cid] = _db
        .collection('containers')
        .doc(cid)
        .snapshots()
        .listen((doc) {
      final data = doc.data();
      // Only this business's own box: another business's id opens nothing.
      if (data != null && '${data['businessId'] ?? ''}' == businessId) {
        _focusedRows[cid] = ShippingContainer.fromMap(doc.id, data);
      } else {
        _focusedRows.remove(cid);
      }
      _focusAnswered.add(cid);
      _rebuildContainers();
    }, onError: (_) {
      _focusAnswered.add(cid);
      _changed();
    });
    _planLineChunks();
  }

  void unfocus(String containerId) {
    final cid = containerId.trim();
    if (_fixedRows) {
      _focusAnswered.remove(cid);
      return;
    }
    final n = (_focusCount[cid] ?? 0) - 1;
    if (n > 0) {
      _focusCount[cid] = n;
      return;
    }
    _focusCount.remove(cid);
    _focusSubs.remove(cid)?.cancel();
    _focusedRows.remove(cid);
    _focusAnswered.remove(cid);
    // Called from a detail's dispose, while the tree is locked: rebuild
    // after it, never inside it.
    scheduleMicrotask(() {
      if (!_disposed) _rebuildContainers();
    });
  }

  void _rebuildContainers() {
    if (_disposed) return;
    containers = mergeFeedContainers([
      _open,
      _arrived,
      _focusedRows.values,
    ]);
    _planLineChunks();
    _scheduleArrivedCount();
    _changed();
  }

  /// Opens a lines read for each group of arrived (or linked) boxes that has
  /// none yet, and closes the ones no longer on screen.
  void _planLineChunks() {
    if (_disposed || !_openLoaded) return;
    final wanted = containerIdsNeedingLines(
      arrived: [..._arrived, ..._focusedRows.values],
      focused: _focusCount.keys,
      open: _open,
    );
    final plan = planIdChunks(_lineChunks, wanted);
    final keep = {for (final chunk in plan) chunkKey(chunk)};
    var dropped = false;
    for (final key in _chunkSubs.keys.toList()) {
      if (keep.contains(key)) continue;
      _chunkSubs.remove(key)?.cancel();
      dropped = _chunkLines.remove(key) != null || dropped;
    }
    for (final chunk in plan) {
      final key = chunkKey(chunk);
      if (_chunkSubs.containsKey(key)) continue;
      _chunkSubs[key] = containerLinesOfContainersSpec(businessId, chunk)
          .build(_db)
          .snapshots()
          .listen((snap) {
        _chunkLines[key] = [
          for (final d in snap.docs) ContainerLine.fromMap(d.id, d.data()),
        ];
        _rebuildLines();
      }, onError: (_) {});
    }
    _lineChunks = plan;
    if (dropped) _rebuildLines();
  }

  void _rebuildLines() {
    if (_disposed) return;
    lines = mergeFeedLines([
      _openLines,
      _waitingLines,
      ..._chunkLines.values,
      ..._groupLines.values,
      _rootRows.values,
    ]);
    _groups = null;
    _planGroups();
    _changed();
  }

  /// Reads the rest of every split package on screen: its parts by root id,
  /// and a root written before groups existed by its own id. Converges -
  /// what the reads bring back names only roots already asked for.
  void _planGroups() {
    final roots = splitGroupRoots(lines);
    final plan = planIdChunks(_groupChunks, roots.toList()..sort());
    final keep = {for (final chunk in plan) chunkKey(chunk)};
    for (final key in _groupSubs.keys.toList()) {
      if (keep.contains(key)) continue;
      _groupSubs.remove(key)?.cancel();
      _groupLines.remove(key);
    }
    for (final chunk in plan) {
      final key = chunkKey(chunk);
      if (_groupSubs.containsKey(key)) continue;
      _groupSubs[key] = containerLineGroupsSpec(businessId, chunk)
          .build(_db)
          .snapshots()
          .listen((snap) {
        _groupLines[key] = [
          for (final d in snap.docs) ContainerLine.fromMap(d.id, d.data()),
        ];
        _rebuildLines();
      }, onError: (_) {});
    }
    _groupChunks = plan;

    for (final rootId in _rootSubs.keys.toList()) {
      if (roots.contains(rootId)) continue;
      _rootSubs.remove(rootId)?.cancel();
      _rootRows.remove(rootId);
    }

    // Roots still missing once every group read has answered.
    final groupsAnswered = plan.every(
      (chunk) => _groupLines.containsKey(chunkKey(chunk)),
    );
    if (!groupsAnswered) return;
    final missing = missingRoots(roots, lines)..removeAll(_rootSubs.keys);
    for (final rootId in missing) {
      _rootSubs[rootId] = _db
          .collection('containerLines')
          .doc(rootId)
          .snapshots()
          .listen((doc) {
        final data = doc.data();
        if (data == null || '${data['businessId'] ?? ''}' != businessId) {
          return;
        }
        _rootRows[rootId] = ContainerLine.fromMap(doc.id, data);
        _rebuildLines();
      }, onError: (_) {});
    }
  }

  /// Asks the server how many boxes have arrived, when the boxes on screen
  /// changed state - not on every line written into an open box.
  void _scheduleArrivedCount() {
    final key = [
      for (final c in _open) '${c.id}:${c.status}',
      for (final c in _arrived) c.id,
    ].join(',');
    if (key == _countKey) return;
    _countKey = key;
    _countDebounce?.cancel();
    _countDebounce = Timer(const Duration(milliseconds: 600), () {
      unawaited(_countArrived());
    });
  }

  Future<void> _countArrived() async {
    try {
      final snap = await arrivedContainersCountSpec(businessId)
          .build(_db)
          .count()
          .get();
      if (_disposed) return;
      _arrivedServerCount = snap.count;
      _changed();
    } catch (_) {
      // The chip falls back to the arrivals on screen.
    }
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _countDebounce?.cancel();
    _loadingSafety?.cancel();
    _arrivedSub?.cancel();
    for (final s in [
      ..._subs,
      ..._chunkSubs.values,
      ..._groupSubs.values,
      ..._rootSubs.values,
      ..._focusSubs.values,
    ]) {
      s.cancel();
    }
    super.dispose();
  }
}

/// Where the containers screen opens (docs/SHIPPING_SIMPLE_HOME.md, H4). The
/// screen owns the feeds every package screen needs, so the simple shipping
/// home opens its places through it rather than starting its own copies.
enum ContainersEntry {
  /// Today's Containers screen, as it always was.
  containers,

  /// The waiting list ("Packages here" for an air-only business), with no
  /// Containers screen underneath: Back goes home.
  waiting,

  /// What has left: Shipped and Arrived only, titled "On the way".
  shipments,

  /// The customers' requests, with no Containers screen underneath.
  requests,
}

/// What a widget test hands the screen in place of its Firestore reads: the
/// feeds it shows and the lists around them. With a seed the screen listens
/// to nothing and touches no Firebase.
@visibleForTesting
class ContainersScreenSeed {
  const ContainersScreenSeed({
    required this.feed,
    required this.requests,
    this.destinations = const [],
    this.staff = const [],
    this.customers = const [],
    this.businessName = '',
    this.proofSettings = const PackageProofSettings(),
  });

  final ContainerFeed feed;
  final PackageRequestFeed requests;
  final List<DestinationCountry> destinations;
  final List<LotStaff> staff;
  final List<LotCustomer> customers;
  final String businessName;
  final PackageProofSettings proofSettings;
}

class ContainersScreen extends StatefulWidget {
  const ContainersScreen({
    super.key,
    required this.businessId,
    this.entry = ContainersEntry.containers,
    this.registerOnOpen = false,
    @visibleForTesting this.seed,
  });

  final String businessId;

  /// Which place to open on; the Containers screen unless asked.
  final ContainersEntry entry;

  /// With [ContainersEntry.waiting]: open the register form once, as soon as
  /// what it needs (destinations, customers, whether the business ships by
  /// air) has answered.
  final bool registerOnOpen;

  final ContainersScreenSeed? seed;

  @override
  State<ContainersScreen> createState() => _ContainersScreenState();
}

class _ContainersScreenState extends State<ContainersScreen> {
  /// Read when a query is first opened, never at construction.
  late final FirebaseFirestore _db = FirebaseFirestore.instance;
  final List<StreamSubscription<Object?>> _subs = [];

  /// The containers and lines, shared with every detail opened from here.
  late final ContainerFeed _feed;

  /// The open package requests, shared by Requests and the Waiting list.
  late final PackageRequestFeed _requests;

  void _onFeed() {
    if (mounted) setState(() {});
  }

  List<ShippingContainer> get _containers => _feed.containers;
  List<ContainerLine> get _lines => _feed.lines;
  bool get _loading => !_feed.loaded;
  bool get _loadFailed => _feed.failed;
  /// The profiles that name this business, and its owner as the business
  /// names them: together, everyone who can take money ([_staff]).
  List<LotStaff> _people = const [];
  String _ownerUid = '';
  String _ownerName = '';
  List<LotStaff> get _staff {
    final seeded = widget.seed;
    if (seeded != null) return seeded.staff;
    final l10n = AppLocalizations.of(context)!;
    // The owner as the business names them, else their own signed-in
    // account (an owner whose profile names nobody), else "Business owner".
    final owner = [_ownerName, _ownerEmail, _signedInNameFor(_ownerUid)]
        .map((n) => n.trim())
        .firstWhere((n) => n.isNotEmpty, orElse: () => l10n.lotBusinessOwner);
    return withBusinessOwner(
      [
        for (final p in _people)
          p.name.isNotEmpty
              ? p
              : LotStaff(
                  id: p.id,
                  name: p.id == _ownerUid ? owner : l10n.lotUnnamedPerson,
                ),
      ],
      ownerUid: _ownerUid,
      ownerName: owner,
    );
  }

  /// The signed-in account's own name or email when it is [uid].
  String _signedInNameFor(String uid) {
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null || user.uid != uid) return '';
      return [user.displayName, user.email]
          .map((v) => (v ?? '').trim())
          .firstWhere((v) => v.isNotEmpty, orElse: () => '');
    } catch (_) {
      return ''; // No Firebase (widget tests).
    }
  }
  String _ownerEmail = '';
  List<LotCustomer> _customers = const [];

  /// The business's `parkedCars` rows that still hold a space - in the lot,
  /// booked, or open-ended - each with its `id`. That is exactly what the
  /// "is this car parked in your lot?" picker on the add-line sheet offers,
  /// so it is all that is read: this used to be an unordered `limit(500)`
  /// over the lot's whole history, which dropped cars once it was full.
  List<Map<String, dynamic>> _parkedCarRows = const [];

  /// Older vehicles come from the shared VIN memory (recent cars, then an
  /// exact lookup), not from a listener on every ledger job.
  late final KnownCarLookup _carLookup = KnownCarLookup.forBusiness(
    widget.businessId,
  );

  List<LotKnownCar> get _parkedCars => [
        for (final row in _parkedCarRows) LotKnownCar.fromMap(row),
      ];
  List<DestinationCountry> _destinations = const [];
  String _businessName = '';

  /// ISO code of the business's headquarters country, read from its address.
  /// A customer handing goods in is usually local, so their phone picker
  /// starts there. Empty until known.
  String _businessCountryCode = '';

  /// The business's proof switches (docs/AIR_PACKAGES.md §1.3), read from
  /// its document: photos required at the counter, and the rest.
  PackageProofSettings _proofSettings = const PackageProofSettings();

  String _filter = containerStatusLoading;

  /// The destination filter: '' is every destination.
  String _destinationFilter = '';
  String _search = '';

  /// The waiting entry opens once what its register form needs has answered
  /// (the business, its destinations, the customer memory) - or after
  /// [_waitingGate] at the latest, so the screen always resolves.
  bool _businessLoaded = false;
  bool _destinationsLoaded = false;

  /// They were really read: a read that failed says nothing about barrels.
  bool _destinationsRead = false;
  bool _customersReady = false;
  bool _gateOpen = false;
  Timer? _gateTimer;
  static const _waitingGate = Duration(seconds: 6);

  bool get _waitingReady =>
      _gateOpen ||
      (_feed.loaded &&
          _businessLoaded &&
          _destinationsLoaded &&
          _customersReady);

  /// Every vehicle this business has on file: parked cars first, then what
  /// a past activity recorded, then what an earlier container carried.
  /// Typing a VIN it recognises should never leave staff re-typing the car.
  List<LotKnownCar> get _knownCars => [
        ..._parkedCars,
        if (widget.seed == null) ..._carLookup.recent,
        for (final line in _lines)
          if (line.isCar)
            LotKnownCar(
              vin: line.vinNumber,
              make: line.carMake,
              model: line.carModel,
              year: line.carYear,
              customerName: lineCustomerName(line),
              customerPhone: lineCustomerPhone(line),
            ),
      ];

  @override
  void initState() {
    super.initState();
    // What has left starts on Shipped; the list never offers Loading.
    if (widget.entry == ContainersEntry.shipments) {
      _filter = containerStatusShipped;
    }
    if (widget.entry == ContainersEntry.waiting) {
      _gateTimer = Timer(_waitingGate, () {
        if (mounted && !_gateOpen) setState(() => _gateOpen = true);
      });
    }
    _listen();
  }

  void _listen() {
    final id = widget.businessId;
    final seeded = widget.seed;
    if (seeded != null) {
      _feed = seeded.feed..addListener(_onFeed);
      _requests = seeded.requests..addListener(_onFeed);
      _destinations = seeded.destinations;
      _customers = seeded.customers;
      _businessName = seeded.businessName;
      _proofSettings = seeded.proofSettings;
      _businessLoaded = _destinationsLoaded = _customersReady = true;
      _destinationsRead = true;
      return;
    }
    _feed = ContainerFeed(id)..addListener(_onFeed);
    _requests = PackageRequestFeed(id, service: FirebasePackageRequestService())
      ..addListener(_onFeed);

    _subs.add(_db
        .collection('users')
        .where('businessId', isEqualTo: id)
        .snapshots()
        .listen((snap) {
      if (!mounted) return;
      setState(() => _people = [
            for (final d in snap.docs)
              // Named in [_staff]: a profile with no name may be the owner.
              LotStaff(id: d.id, name: personDisplayName(d.data())),
          ]);
    }, onError: (_) {
      // Reading the team needs the people permission; without it every
      // "added by" simply stays blank.
    }));

    _subs.add(parkedCarsOnLotSpec(id, DateTime.now())
        .build(_db)
        .snapshots()
        .listen((snap) {
      if (!mounted) return;
      // A voided car holds no space and is no car to load.
      setState(() => _parkedCarRows = [
            for (final d in snap.docs)
              if (!businessParkingVoided(d.data())) {...d.data(), 'id': d.id},
          ]);
    }, onError: (_) {}));

    unawaited(_carLookup.loadRecent().then((_) {
      if (mounted) setState(() {});
    }));

    _subs.add(_db.collection('businesses').doc(id).snapshots().listen((doc) {
      if (!mounted) return;
      final data = doc.data() ?? const <String, dynamic>{};
      setState(() {
        _businessName = (data['name'] ?? data['businessName'] ?? '').toString();
        _ownerUid = (data['ownerUid'] ?? '').toString();
        _ownerName = (data['ownerName'] ?? '').toString();
        _ownerEmail = (data['ownerEmail'] ?? '').toString();
        _businessCountryCode = CallingCodeCatalog.countryCodeForReference(
              (data['country'] ?? '').toString(),
            ) ??
            '';
        _proofSettings = proofSettingsOf(data);
        _businessLoaded = true;
      });
    }, onError: (_) {
      if (mounted) setState(() => _businessLoaded = true);
    }));

    // The business's own countries, the same list Services & coverage
    // manages, lead the destination picker; the rest of the catalogue
    // follows, since a container goes wherever the business sends it.
    _subs.add(_db
        .collection('businesses')
        .doc(id)
        .collection('destinationCountries')
        .snapshots()
        .listen((snap) {
      if (!mounted) return;
      final list = [
        for (final d in snap.docs) DestinationCountry.fromFirestore(d),
      ]..sort((a, b) {
          final byOrder = a.sortOrder.compareTo(b.sortOrder);
          return byOrder != 0 ? byOrder : a.name.compareTo(b.name);
        });
      setState(() {
        _destinations = list;
        _destinationsLoaded = true;
        _destinationsRead = true;
      });
    }, onError: (_) {
      if (mounted) setState(() => _destinationsLoaded = true);
    }));

    _loadCustomers();
  }

  Future<void> _loadCustomers() async {
    try {
      final snap = await _db
          .collection('lotCustomers')
          .where('businessId', isEqualTo: widget.businessId)
          .orderBy('lastSeenAt', descending: true)
          .limit(500)
          .get();
      if (!mounted) return;
      setState(() => _customers = [
            for (final d in snap.docs) LotCustomer.fromMap(d.id, d.data()),
          ]);
    } catch (_) {
      // No memory yet, or no permission to read it: the form still works by
      // hand, so this stays silent rather than alarming.
    } finally {
      if (mounted) setState(() => _customersReady = true);
    }
  }

  @override
  void dispose() {
    _gateTimer?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    _feed
      ..removeListener(_onFeed)
      ..dispose();
    _requests
      ..removeListener(_onFeed)
      ..dispose();
    super.dispose();
  }

  /// Requests customers sent: estimate them, or confirm for them.
  void _openRequests() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BusinessRequestsScreen(
          businessId: widget.businessId,
          feed: _requests,
          airOnly: _airOnly,
        ),
      ),
    );
  }

  void _openDetail(String containerId) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ContainerDetailScreen(
          businessId: widget.businessId,
          containerId: containerId,
          feed: _feed,
          staff: _staff,
          customers: _customers,
          knownCars: _knownCars,
          parkedCarRows: _parkedCarRows,
          destinations: _destinations,
          businessCountryCode: _businessCountryCode,
          onCustomerRecorded: _loadCustomers,
          proofSettings: _proofSettings,
        ),
      ),
    );
  }

  /// Point the phone at a package label - or type its code, or a name or a
  /// phone - and see whose it is and which box it is on.
  void _openScan() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageScanScreen(
          businessId: widget.businessId,
          businessCountryCode: _businessCountryCode,
          destinations: _destinations,
          onOpenContainer: _openDetail,
          staff: _staff,
        ),
      ),
    );
  }

  /// The packages dropped off with no container yet, on their own list.
  void _openWaiting() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WaitingPackagesScreen(
          businessId: widget.businessId,
          feed: _feed,
          staff: _staff,
          customers: _customers,
          knownCars: _knownCars,
          parkedCarRows: _parkedCarRows,
          destinations: _destinations,
          businessCountryCode: _businessCountryCode,
          onCustomerRecorded: _loadCustomers,
          requestFeed: _requests,
          proofSettings: _proofSettings,
        ),
      ),
    );
  }

  /// A search hit on a package that has no container opens its package page.
  void _openWaitingHit(ContainerLine line) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageResultScreen(
          businessId: widget.businessId,
          code: line.trackingCode,
          lineId: line.id,
          businessCountryCode: _businessCountryCode,
          destinations: _destinations,
          onOpenContainer: _openDetail,
          staff: _staff,
          groupLines: _lines,
          proofSettings: _proofSettings,
        ),
      ),
    );
  }

  Future<void> _create() async {
    final created = await showLotSheet<String>(
      context,
      _ContainerFormSheet(
        businessId: widget.businessId,
        destinations: _destinations,
      ),
    );
    if (created == null || created.isEmpty || !mounted) return;
    _openDetail(created);
  }

  /// Whether the business ships by air, has never had a container that is
  /// not an air shipment, by the feed this screen holds, and prices no
  /// barrels. Not before both have answered: an empty list is not a list of
  /// air shipments, nor of countries without barrels.
  bool get _airOnly =>
      _feed.loaded &&
      _destinationsRead &&
      airOnlyBusiness(
        shipsByAir: _proofSettings.shipsByAir,
        hasSeaContainer: _containers.any((c) => !c.isAir),
        sellsSea: sellsSeaFrom(_destinations),
      );

  @override
  Widget build(BuildContext context) {
    switch (widget.entry) {
      case ContainersEntry.requests:
        return BusinessRequestsScreen(
          businessId: widget.businessId,
          feed: _requests,
          airOnly: _airOnly,
        );
      case ContainersEntry.waiting:
        if (!_waitingReady) {
          return const _ContainersOpening();
        }
        return WaitingPackagesScreen(
          businessId: widget.businessId,
          feed: _feed,
          staff: _staff,
          customers: _customers,
          knownCars: _knownCars,
          parkedCarRows: _parkedCarRows,
          destinations: _destinations,
          businessCountryCode: _businessCountryCode,
          onCustomerRecorded: _loadCustomers,
          requestFeed: _requests,
          proofSettings: _proofSettings,
          registerOnOpen: widget.registerOnOpen,
          airOnly: _airOnly,
        );
      case ContainersEntry.shipments:
      case ContainersEntry.containers:
        break;
    }
    final shipments = widget.entry == ContainersEntry.shipments;
    final l10n = AppLocalizations.of(context)!;
    final searching = _search.trim().length >= 2;
    final byId = {for (final c in _containers) c.id: c};
    final hits = searching
        ? searchContainerLines(_lines, byId, _search)
        : const <ContainerSearchHit>[];
    // On the way: what has left, not what still waits or loads.
    final onTheWayHits = [
      for (final hit in hits)
        if (hit.container != null && !hit.container!.isLoading) hit,
    ];
    // Loading and at sea from the whole open read; arrived from the
    // server's count, while the list holds a page of them.
    final counts = _feed.statusCounts;
    // Arrived history is paged: offered under the arrived list, and under a
    // search, which only sees the packages on the boxes loaded.
    final moreArrived = _feed.hasMoreArrived
        ? _LoadOlderContainers(
            loading: _feed.loadingMoreArrived,
            onTap: _feed.loadMoreArrived,
          )
        : null;

    final destinationOptions = containerDestinationOptions(
      _containers,
      {for (final d in _destinations) d.id: d.name},
    );
    // A destination no container has any more is not a filter any more.
    final activeDestination =
        destinationOptions.any((o) => o.id == _destinationFilter)
            ? _destinationFilter
            : '';

    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          _ContainersHeader(
            businessName: _businessName,
            onScan: _openScan,
            search: _search,
            onSearch: (v) => setState(() => _search = v),
            filter: _filter,
            counts: counts,
            destinationOptions: destinationOptions,
            destination: destinationOptions.any((o) => o.id == _destinationFilter)
                ? _destinationFilter
                : '',
            onDestination: (v) {
              AppHaptics.selection();
              setState(() => _destinationFilter = v);
            },
            onFilter: (v) {
              AppHaptics.selection();
              setState(() => _filter = v);
            },
            showFilter: !searching,
            waitingCount: _lines.where((l) => l.isWaiting).length +
                _requests.expected.length,
            onOpenWaiting: _openWaiting,
            requestsCount: _requests.openCount,
            onOpenRequests: _openRequests,
            shipments: shipments,
            airOnly: _airOnly,
          ),
          // This month's pieces and sailings; kept (not rebuilt) while a
          // search hides it, so clearing the search does not ask again.
          // "On the way" is only the list of what has left.
          if (!shipments)
            Visibility(
              visible: !searching,
              maintainState: true,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg, AppSpacing.sm, AppSpacing.lg, 0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Whoever takes package payments can check a Zelle the
                    // customer says they sent (only with an active bank; the
                    // owner gets a hint to connect one otherwise).
                    BankCheckEntry(
                      key: const Key('containers-bank-check'),
                      businessId: widget.businessId,
                      isOwner: zelleViewerIsOwner(context, widget.businessId),
                      canCheck: true,
                      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                    ),
                    ContainerVolumeCard(
                      businessId: widget.businessId,
                      // Live: reloads after a write it is counted from.
                      refreshKey: _feed.volumeSignature,
                    ),
                  ],
                ),
              ),
            ),
          Expanded(
            child: Stack(
              children: [
                if (_loading)
                  const Center(child: CircularProgressIndicator())
                else if (_loadFailed)
                  LotEmptyState(
                    icon: Icons.cloud_off_outlined,
                    title: l10n.ctrCouldNotLoad,
                  )
                else if (searching)
                  _SearchResults(
                    hits: shipments ? onTheWayHits : hits,
                    groups: _feed.groups,
                    staff: _staff,
                    onOpen: _openDetail,
                    onOpenWaiting: _openWaitingHit,
                    footer: moreArrived,
                  )
                else
                  _ContainerList(
                    containers: filterContainers(
                      _containers,
                      _filter,
                      destinationCountryId: activeDestination,
                    ),
                    filter: _filter,
                    destinationFiltered: activeDestination.isNotEmpty,
                    anyAtAll: _containers.isNotEmpty,
                    onOpen: _openDetail,
                    footer: _filter == containerStatusArrived
                        ? moreArrived
                        : null,
                    shipments: shipments,
                  ),
                if (!shipments)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: LotPrimaryBar(
                      label: l10n.ctrNewContainer,
                      icon: Icons.add,
                      onTap: _create,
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

/// What the waiting entry shows for the moment before its register form has
/// what it needs: the business, its destinations and the customer memory.
class _ContainersOpening extends StatelessWidget {
  const _ContainersOpening();

  @override
  Widget build(BuildContext context) => const Scaffold(
    backgroundColor: AppColors.cream,
    body: SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(4, 4, 0, 0),
            child: AppBackButton(),
          ),
          Expanded(
            child: Center(
              key: Key('containers-opening'),
              child: CircularProgressIndicator(),
            ),
          ),
        ],
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Header: where you are, the search, and the three states.
// ---------------------------------------------------------------------------

class _ContainersHeader extends StatelessWidget {
  const _ContainersHeader({
    required this.businessName,
    required this.onScan,
    required this.search,
    required this.onSearch,
    required this.filter,
    required this.counts,
    required this.onFilter,
    this.destinationOptions = const [],
    this.destination = '',
    required this.onDestination,
    required this.showFilter,
    required this.waitingCount,
    required this.onOpenWaiting,
    required this.requestsCount,
    required this.onOpenRequests,
    this.shipments = false,
    this.airOnly = false,
  });

  /// "On the way": only Shipped and Arrived, no Waiting or Requests
  /// shortcuts.
  final bool shipments;

  /// A business that only ever ships by air carries no cars: the search
  /// does not offer a VIN.
  final bool airOnly;

  final String businessName;
  final VoidCallback onScan;
  final String search;
  final ValueChanged<String> onSearch;
  final String filter;
  final Map<String, int> counts;
  final ValueChanged<String> onFilter;

  /// The destination filter: the destinations containers go to, the one
  /// chosen ('' for every destination) and what choosing does.
  final List<ContainerDestinationOption> destinationOptions;
  final String destination;
  final ValueChanged<String> onDestination;
  final bool showFilter;
  final int waitingCount;
  final VoidCallback onOpenWaiting;
  final int requestsCount;
  final VoidCallback onOpenRequests;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border(
          bottom: BorderSide(color: AppColors.rule.withValues(alpha: 0.8)),
        ),
      ),
      child: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 4, AppSpacing.lg, 0),
              child: Row(
                children: [
                  const AppBackButton(),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          shipments ? l10n.shhOnTheWayTitle : l10n.ctrTitle,
                          key: const Key('containers-title'),
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            height: 1.1,
                            letterSpacing: -0.4,
                            color: AppColors.ink,
                          ),
                        ),
                        if (businessName.isNotEmpty)
                          Text(
                            businessName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              height: 1.3,
                              color: AppColors.muted,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  // The yard's most frequent question - whose is this? - is
                  // one tap from the top of the list. On a narrow phone the
                  // label steps aside for the icon (a long French label does
                  // not fit beside the title at 320 px).
                  PressableScale(
                    key: const Key('containers-scan-package'),
                    scale: 0.96,
                    onTap: () {
                      AppHaptics.selection();
                      onScan();
                    },
                    child: Semantics(
                      button: true,
                      label: l10n.pkgScanAction,
                      excludeSemantics: true,
                      child: Container(
                        height: 36,
                        padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.md),
                        decoration: BoxDecoration(
                          color: AppColors.mist,
                          borderRadius:
                              BorderRadius.circular(AppSpacing.radiusSm),
                          border: Border.all(
                              color: AppColors.cobalt.withValues(alpha: 0.35)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.qr_code_scanner,
                                size: 18, color: AppColors.cobaltDeep),
                            if (MediaQuery.sizeOf(context).width >= 360) ...[
                              const SizedBox(width: 6),
                              Text(
                                l10n.pkgScanAction,
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.cobaltDeep,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: _SearchField(
                value: search,
                onChanged: onSearch,
                airOnly: airOnly,
              ),
            ),
            // Search cuts across every state, so the state chips step aside
            // while a query is in force rather than appearing to narrow it.
            AnimatedSize(
              duration: AppMotion.swapFor(context),
              curve: AppMotion.standard,
              alignment: Alignment.topCenter,
              child: showFilter
                  ? Padding(
                      padding: const EdgeInsets.fromLTRB(
                          AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _StatusChips(
                            selected: filter,
                            counts: counts,
                            onChanged: onFilter,
                            statuses: shipments
                                ? const [
                                    containerStatusShipped,
                                    containerStatusArrived,
                                  ]
                                : containerStatuses,
                          ),
                          if (destinationOptions.isNotEmpty) ...[
                            const SizedBox(height: AppSpacing.sm),
                            _DestinationFilter(
                              options: destinationOptions,
                              selected: destination,
                              onChanged: onDestination,
                            ),
                          ],
                          if (!shipments) ...[
                            const SizedBox(height: AppSpacing.sm),
                            WaitingEntryRow(
                                count: waitingCount, onTap: onOpenWaiting),
                            const SizedBox(height: AppSpacing.sm),
                            RequestsEntryRow(
                                count: requestsCount, onTap: onOpenRequests),
                          ],
                        ],
                      ),
                    )
                  : const SizedBox(height: AppSpacing.md, width: double.infinity),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Every destination" and the destinations containers go to.
class _DestinationFilter extends StatelessWidget {
  const _DestinationFilter({
    required this.options,
    required this.selected,
    required this.onChanged,
  });

  final List<ContainerDestinationOption> options;
  final String selected;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Semantics(
      key: const Key('containers-destination-filter'),
      label: l10n.shpFilterDestination,
      child: DropdownButtonFormField<String>(
      // Rebuilt when the choice changes from outside (a destination that
      // no container has any more), as the field only reads it once.
      key: ValueKey('destination:$selected'),
      initialValue: selected,
      isExpanded: true,
      isDense: true,
      decoration: InputDecoration(
        isDense: true,
        prefixIcon:
            const Icon(Icons.place_outlined, size: 20, color: AppColors.muted),
      ),
      items: [
        DropdownMenuItem(
          value: '',
          child: Text(l10n.shpEveryDestination, overflow: TextOverflow.ellipsis),
        ),
        for (final o in options)
          DropdownMenuItem(
            value: o.id,
            child: Text(o.label, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (v) => onChanged(v ?? ''),
      ),
    );
  }
}

class _SearchField extends StatefulWidget {
  const _SearchField({
    required this.value,
    required this.onChanged,
    this.airOnly = false,
  });

  final String value;
  final ValueChanged<String> onChanged;
  final bool airOnly;

  @override
  State<_SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<_SearchField> {
  late final TextEditingController _controller =
      TextEditingController(text: widget.value);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return TextField(
      key: const Key('containers-search'),
      controller: _controller,
      onChanged: (v) {
        widget.onChanged(v);
        setState(() {});
      },
      textInputAction: TextInputAction.search,
      decoration: InputDecoration(
        hintText: widget.airOnly ? l10n.shhSearchHint : l10n.ctrSearchHint,
        prefixIcon: const Icon(Icons.search, size: 20, color: AppColors.muted),
        suffixIcon: _controller.text.isEmpty
            ? null
            : IconButton(
                icon: const Icon(Icons.close, size: 18),
                onPressed: () {
                  _controller.clear();
                  widget.onChanged('');
                  setState(() {});
                },
              ),
        isDense: true,
      ),
    );
  }
}

class _StatusChips extends StatelessWidget {
  const _StatusChips({
    required this.selected,
    required this.counts,
    required this.onChanged,
    this.statuses = containerStatuses,
  });

  /// The states offered, in order.
  final List<String> statuses;

  final String selected;
  final Map<String, int> counts;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Row(
      children: [
        for (final status in statuses) ...[
          Expanded(
            child: PressableScale(
              scale: 0.96,
              onTap: () => onChanged(status),
              child: AnimatedContainer(
                duration: AppMotion.press,
                height: 36,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: status == selected ? AppColors.cobalt : AppColors.paper,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                  border: Border.all(
                    color: status == selected ? AppColors.cobalt : AppColors.rule,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Two chips share the row on "On the way": a long French
                    // label shortens instead of overflowing.
                    Flexible(
                      child: Text(
                        _statusLabel(l10n, status),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: status == selected
                              ? Colors.white
                              : AppColors.muted,
                        ),
                      ),
                    ),
                    if ((counts[status] ?? 0) > 0) ...[
                      const SizedBox(width: 6),
                      Text(
                        '${counts[status]}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: status == selected
                              ? Colors.white.withValues(alpha: 0.85)
                              : AppColors.muted,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
          if (status != statuses.last) const SizedBox(width: AppSpacing.sm),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// The list, and the search results.
// ---------------------------------------------------------------------------

class _ContainerList extends StatelessWidget {
  const _ContainerList({
    required this.containers,
    required this.filter,
    required this.anyAtAll,
    required this.onOpen,
    this.footer,
    this.shipments = false,
    this.destinationFiltered = false,
  });

  /// A destination is chosen: an empty list says none go there.
  final bool destinationFiltered;

  /// "On the way": an empty list says nothing is on the way.
  final bool shipments;

  final List<ShippingContainer> containers;
  final String filter;
  final bool anyAtAll;
  final ValueChanged<String> onOpen;

  /// Under the last box: "Load older containers" while arrived history
  /// has more pages.
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (containers.isEmpty) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 120),
        children: [
          LotEmptyState(
            icon: Icons.view_in_ar_outlined,
            title: destinationFiltered && anyAtAll
                ? l10n.shpNoDestinationMatch
                : shipments && filter != containerStatusArrived
                ? l10n.shhNothingOnTheWay
                : !anyAtAll
                ? l10n.ctrNoContainers
                : switch (filter) {
                    containerStatusShipped => l10n.ctrNoShipped,
                    containerStatusArrived => l10n.ctrNoArrived,
                    _ => l10n.ctrNoLoading,
                  },
            hint: anyAtAll || shipments ? null : l10n.ctrNoContainersHint,
          ),
          ?footer,
        ],
      );
    }
    final more = footer;
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 120),
      itemCount: containers.length + (more == null ? 0 : 1),
      itemBuilder: (context, i) {
        if (i == containers.length) return more!;
        final c = containers[i];
        return RiseIn(
          key: ValueKey(c.id),
          index: i,
          child: _ContainerCard(container: c, onTap: () => onOpen(c.id)),
        );
      },
    );
  }
}

class _ContainerCard extends StatelessWidget {
  const _ContainerCard({required this.container, required this.onTap});

  final ShippingContainer container;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tag = Localizations.localeOf(context).toLanguageTag();
    final c = container;
    final counts = _countsText(l10n, c.carCount, c.barrelCount, c.otherCount);
    final second = [
      // A flight says so, and its airline; the working name once the
      // waybill or the number has become the title.
      if (c.isAir) [l10n.airChip, if (c.airline.isNotEmpty) c.airline].join(' '),
      if (c.reference.isNotEmpty) c.label,
      if (c.destinationCountryName.isNotEmpty) c.destinationCountryName,
    ].join(' · ');
    final plannedDay = parseDayKey(c.plannedDepartureDate);
    final when = c.isArrived && c.arrivedAt != null
        ? l10n.ctrArrivedOn(DateFormat.MMMd(tag).format(c.arrivedAt!))
        : c.isShipped && c.sailedAt != null
            ? l10n.ctrSailed(DateFormat.MMMd(tag).format(c.sailedAt!))
            // Still loading with a planned day: "Departs Nov 14".
            : c.isLoading && plannedDay != null
                ? l10n.pplPlannedDepartureOn(displayMonthDay(plannedDay, tag))
                : '';

    return PressableScale(
      onTap: () {
        AppHaptics.selection();
        onTap();
      },
      scale: 0.985,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          border: Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (c.isAir) ...[
                  const Padding(
                    key: Key('container-card-air'),
                    padding: EdgeInsets.only(top: 1, right: 6),
                    child: Icon(Icons.flight, size: 16, color: AppColors.cobaltDeep),
                  ),
                ],
                Expanded(
                  child: Text(
                    c.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.2,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                ContainerStatusPill(status: c.status),
              ],
            ),
            if (second.isNotEmpty) ...[
              const SizedBox(height: 3),
              Text(
                second,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  height: 1.35,
                  color: AppColors.muted,
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.sm),
            Row(
              children: [
                Expanded(
                  child: Text(
                    counts.isEmpty ? l10n.ctrEmptyContainer : counts,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                if (when.isNotEmpty) ...[
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    when,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: AppColors.muted,
                    ),
                  ),
                ],
              ],
            ),
            // "3 of 12 delivered" once the box is ready for pickup.
            if (showsDeliveryProgress(c)) ...[
              const SizedBox(height: 4),
              ContainerDeliveryProgressLabel(container: c),
            ],
          ],
        ),
      ),
    );
  }
}

class _SearchResults extends StatelessWidget {
  const _SearchResults({
    required this.hits,
    required this.staff,
    required this.onOpen,
    required this.onOpenWaiting,
    this.groups = const {},
    this.footer,
  });

  final List<ContainerSearchHit> hits;
  final List<LotStaff> staff;

  /// Under the hits: "Load older containers", so a package on an arrival
  /// older than the pages loaded can still be found here.
  final Widget? footer;

  /// The feed's groups, so a part shows its whole package's money.
  final Map<String, LineGroupSummary> groups;
  final ValueChanged<String> onOpen;
  final ValueChanged<ContainerLine> onOpenWaiting;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tag = Localizations.localeOf(context).toLanguageTag();
    return ListView(
      padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 120),
      children: [
        if (hits.isEmpty)
          LotEmptyState(icon: Icons.search_off, title: l10n.ctrNoSearchMatch)
        else ...[
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: AppSpacing.sm),
            child: Text(
              l10n.ctrHitsCount(hits.length),
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                letterSpacing: 0.3,
                color: AppColors.muted,
              ),
            ),
          ),
          for (final hit in hits)
            _LineCard(
              key: ValueKey('hit-${hit.line.id}'),
              line: hit.line,
              staff: staff,
              payment: groupPayment(lineGroupOf(hit.line, groups)),
              // The line's whereabouts, which is what a search is asking: the
              // box it is on, or that it has none yet.
              trailing: hit.isWaiting
                  ? Column(
                      key: Key('hit-waiting-${hit.line.id}'),
                      crossAxisAlignment: CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const ContainerStatusPill(
                            status: containerLineStatusWaiting),
                        if (hit.line.destinationCountryName.isNotEmpty) ...[
                          const SizedBox(height: 3),
                          Text(
                            hit.line.destinationCountryName,
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.muted,
                            ),
                          ),
                        ],
                      ],
                    )
                  : hit.container == null
                      ? null
                      : Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          hit.container!.displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                        const SizedBox(height: 3),
                        ContainerStatusPill(status: hit.container!.status),
                        if (hit.container!.sailedAt != null) ...[
                          const SizedBox(height: 3),
                          Text(
                            l10n.ctrSailed(DateFormat.MMMd(tag)
                                .format(hit.container!.sailedAt!)),
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.muted,
                            ),
                          ),
                        ],
                      ],
                    ),
              onTap: hit.isWaiting
                  ? () => onOpenWaiting(hit.line)
                  : hit.container == null
                      ? null
                      : () => onOpen(hit.container!.id),
            ),
        ],
        ?footer,
      ],
    );
  }
}

/// "Load older containers": the next page of arrived boxes. Disabled with a
/// spinner while the page is read, so one tap reads one page.
class _LoadOlderContainers extends StatelessWidget {
  const _LoadOlderContainers({required this.loading, required this.onTap});

  final bool loading;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
      child: Center(
        child: OutlinedButton.icon(
          key: const Key('containers-load-older'),
          onPressed: loading ? null : onTap,
          icon: loading
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.expand_more, size: 18),
          label: Text(l10n.ctrLoadOlderContainers),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// One container: what is on it, and everything that can still be done to it.
// ---------------------------------------------------------------------------

class ContainerDetailScreen extends StatefulWidget {
  const ContainerDetailScreen({
    super.key,
    required this.businessId,
    required this.containerId,
    required this.staff,
    required this.customers,
    required this.knownCars,
    this.parkedCarRows = const [],
    required this.destinations,
    this.businessCountryCode = '',
    required this.onCustomerRecorded,
    this.feed,
    this.deliveryService = const ContainerDeliveryService(),
    this.proofSettings = const PackageProofSettings(),
    this.callable,
  });

  final String businessId;
  final String containerId;

  /// How a container action reaches the server. Absent, the Cloud Function
  /// itself; a test passes its own.
  final ContainerCallableCaller? callable;

  /// The business's proof switches: the add-line form requires a photo when
  /// `photosRequired` is on.
  final PackageProofSettings proofSettings;

  /// Marks a package delivered and undoes that.
  final ContainerDeliveryService deliveryService;

  /// The list screen's feed, when opened from it. Absent, the detail makes
  /// its own (and disposes it).
  final ContainerFeed? feed;
  final List<LotStaff> staff;
  final List<LotCustomer> customers;
  final List<LotKnownCar> knownCars;

  /// The business's `parkedCars` rows, from the subscription the list screen
  /// already holds: the add-line sheet offers the ones standing in the lot.
  final List<Map<String, dynamic>> parkedCarRows;
  final List<DestinationCountry> destinations;

  /// ISO code of the business's own country, when its address names one.
  final String businessCountryCode;
  final VoidCallback onCustomerRecorded;

  @override
  State<ContainerDetailScreen> createState() => _ContainerDetailScreenState();
}

class _ContainerDetailScreenState extends State<ContainerDetailScreen> {
  ContainerFeed? _ownFeed;
  late final ContainerFeed _feed =
      widget.feed ?? (_ownFeed = ContainerFeed(widget.businessId));

  List<ShippingContainer> get _containers => _feed.containers;
  List<ContainerLine> get _allLines => _feed.lines;
  bool get _loaded => _feed.isSettled(widget.containerId);

  void _onFeed() {
    if (mounted) setState(() {});
  }

  /// Which action is in flight, so every button disables together and the
  /// one pressed shows it is working.
  String _busy = '';

  ShippingContainer? get _container =>
      _containers.where((c) => c.id == widget.containerId).firstOrNull;

  /// The cars first, then everything else as it was loaded
  /// (docs/CONTAINER_SHIP_DAY.md).
  List<ContainerLine> get _lines => shipListOrder(
      linesOfContainer(_allLines, widget.containerId), (l) => l.kind);

  Map<String, ShippingContainer> get _byId =>
      {for (final c in _containers) c.id: c};

  String get _customerCountryCode =>
      containerCustomerCountryCode(widget.businessCountryCode);

  String _receiverCountryCode(ShippingContainer container) =>
      containerReceiverCountryCode(
        container,
        destinations: widget.destinations,
        businessCountryCode: widget.businessCountryCode,
      );

  @override
  void initState() {
    super.initState();
    // Read this box and its lines even when it is an arrival older than the
    // pages the list has loaded (a scanned label, a notification).
    _feed
      ..addListener(_onFeed)
      ..focus(widget.containerId);
  }

  @override
  void dispose() {
    _feed
      ..removeListener(_onFeed)
      ..unfocus(widget.containerId);
    _ownFeed?.dispose();
    super.dispose();
  }

  /// One shape for every action: disable the others, show progress on the
  /// one pressed, say what happened, and always release in `finally`.
  /// [failure] is what a non-callable failure says; the callable's own
  /// refusal is mapped through the shared code vocabulary.
  Future<void> _run(
    String action,
    Future<void> Function() work, {
    String? done,
    String? failure,
  }) async {
    if (_busy.isNotEmpty) return;
    final l10n = AppLocalizations.of(context)!;
    setState(() => _busy = action);
    try {
      await work();
      if (!mounted) return;
      AppHaptics.commit();
      if (done != null) showSuccessSnackBar(context, done);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, containerRefusalText(l10n, error, containers: _byId));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, failure ?? l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// A refusal the phone can see coming is said here, at once, in the same
  /// words the server would use.
  void _refuse(String code) {
    final l10n = AppLocalizations.of(context)!;
    AppHaptics.refuse();
    showErrorSnackBar(context, containerErrorText(l10n, code));
  }

  Future<void> _edit() async {
    final container = _container;
    if (container == null) return;
    await showLotSheet<String>(
      context,
      _ContainerFormSheet(
        businessId: widget.businessId,
        destinations: widget.destinations,
        existing: container,
      ),
    );
  }

  Future<void> _addLine() async {
    final container = _container;
    if (container == null) return;
    final added = await showLotSheet<bool>(
      context,
      _LineFormSheet(
        businessId: widget.businessId,
        container: container,
        containers: _containers,
        lines: _allLines,
        customers: widget.customers,
        knownCars: widget.knownCars,
        parkedCarRows: widget.parkedCarRows,
        customerCountryCode: _customerCountryCode,
        receiverCountryCode: _receiverCountryCode(container),
        onLineAdded: widget.onCustomerRecorded,
        proofSettings: widget.proofSettings,
      ),
    );
    if (added == true) widget.onCustomerRecorded();
  }

  /// Tick waiting packages onto this box; the server takes them all or none,
  /// and refuses any that go to another country.
  Future<void> _addWaiting() async {
    final l10n = AppLocalizations.of(context)!;
    final container = _container;
    if (container == null || !container.isLoading) return;
    final added = await showAddWaitingPackagesSheet(
      context,
      businessId: widget.businessId,
      container: container,
      packages: waitingLines(_allLines),
      lines: _allLines,
    );
    if (added == null || !mounted) return;
    AppHaptics.commit();
    showSuccessSnackBar(
        context, l10n.wpkAdded(added.assigned, container.displayName));
    // A split left parts waiting under new codes: their pieces still carry
    // the old labels, so offer the new ones now.
    final parts = added.parts;
    if (parts.isEmpty) return;
    final print = await confirmMajorAction(
      context,
      title: l10n.pcsPrintPartsTitle,
      // One part or several: "stays … under a new code" / "stay … codes".
      message: l10n.pcsPrintPartsMessage(
          parts.length,
          parts.map((p) => p.trackingCode).where((c) => c.isNotEmpty).join(', ')),
      confirmLabel: l10n.pcsPrintPartsConfirm,
      icon: Icons.qr_code_2,
    );
    if (!print || !mounted) return;
    await showContainerLabelSheet(
      context,
      businessId: widget.businessId,
      lineIds: [for (final p in parts) p.partLineId],
    );
  }

  /// Scan to load (docs/WAITING_PACKAGES.md "Scan to load"): the scanner
  /// that stays open and puts each label it reads on this box. The running
  /// total follows this screen's live feed, so other phones' scans count.
  Future<void> _startLoading() async {
    final container = _container;
    if (container == null || !container.isLoading) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ContainerLoadingScreen(
          businessId: widget.businessId,
          container: container,
          liveUpdates: _feed,
          // Holds the waiting packages too: "Still to load" reads them from
          // here, as "Add waiting packages" does.
          liveLines: () => _feed.lines,
          staff: widget.staff,
        ),
      ),
    );
  }

  /// Boxes stayed (docs/PIECES_STAYED.md): true once saved.
  Future<bool> _piecesStayed(ContainerLine line) async {
    final container = _container;
    if (container == null || _busy.isNotEmpty) return false;
    final l10n = AppLocalizations.of(context)!;
    final done = await showPiecesStayedSheet(
      context,
      businessId: widget.businessId,
      containerId: container.id,
      containerStatus: container.status,
      line: line,
      title: containerLineTitle(l10n, line),
    );
    if (done == null || !mounted) return false;
    AppHaptics.commit();
    showSuccessSnackBar(context, done);
    return true;
  }

  Future<void> _ship() async {
    final l10n = AppLocalizations.of(context)!;
    final container = _container;
    if (container == null) return;
    final refusal = containerTransitionRefusal(
        container, containerStatusShipped, _lines.length);
    if (refusal != null) return _refuse(refusal);
    // The day it really sailed and, for a box, the mattresses packed around
    // the cars (docs/CONTAINER_SHIP_DAY.md). Packages scanned in part are
    // named first, each with Boxes stayed (docs/PIECES_STAYED.md).
    final answer = await showLotSheet<ShipRequest>(
      context,
      _ShipSheet(
        container: container,
        partlyScanned: partlyScannedLines(_lines, container.status),
        onStayed: _piecesStayed,
      ),
    );
    if (answer == null || !answer.ok || !mounted) return;
    await _run('ship', () async {
      await FirebaseFunctions.instance
          .httpsCallable('setContainerStatus')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
        'status': containerStatusShipped,
        'shippedOn': answer.dayKey,
        'mattresses': answer.mattresses.toMap(),
      });
    }, done: l10n.ctrShippedDone);
  }

  Future<void> _arrive() async {
    final l10n = AppLocalizations.of(context)!;
    final container = _container;
    if (container == null) return;
    final refusal = containerTransitionRefusal(
        container, containerStatusArrived, _lines.length);
    if (refusal != null) return _refuse(refusal);
    final ok = await confirmMajorAction(
      context,
      title: container.isAir ? l10n.airArriveTitle : l10n.ctrArriveTitle,
      message: container.isAir ? l10n.airArriveMessage : l10n.ctrArriveMessage,
      confirmLabel: l10n.ctrArrive,
      icon: Icons.flag_outlined,
    );
    if (!ok || !mounted) return;
    await _run('arrive', () async {
      await FirebaseFunctions.instance
          .httpsCallable('setContainerStatus')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
        'status': containerStatusArrived,
      });
    }, done: l10n.ctrArrivedDone);
  }

  /// Shipped by mistake: back to loading, so its packages can go back to
  /// waiting. Nobody is messaged. The owner's one way backward.
  Future<void> _undoShipped() async {
    final l10n = AppLocalizations.of(context)!;
    final container = _container;
    if (container == null) return;
    final refusal = containerUndoShipRefusal(container, _lines);
    if (refusal != null) return _refuse(refusal);
    final ok = await confirmMajorAction(
      context,
      title: l10n.shpUndoTitle,
      message: l10n.shpUndoMessage(container.displayName),
      confirmLabel: l10n.shpUndoConfirm,
      icon: Icons.undo,
    );
    if (!ok || !mounted) return;
    await _run('undo', () async {
      await (widget.callable ?? callContainerCallable)('undoContainerShipped', {
        'businessId': widget.businessId,
        'containerId': widget.containerId,
      });
    }, done: l10n.shpUndoDone);
  }

  Future<void> _delete() async {
    final l10n = AppLocalizations.of(context)!;
    final container = _container;
    if (container == null) return;
    final refusal = containerDeleteRefusal(container, _lines.length);
    if (refusal != null) return _refuse(refusal);
    final ok = await confirmMajorAction(
      context,
      title: container.isAir ? l10n.airDeleteTitle : l10n.ctrDeleteTitle,
      message: container.isAir ? l10n.airDeleteMessage : l10n.ctrDeleteMessage,
      confirmLabel: container.isAir ? l10n.airDelete : l10n.ctrDelete,
      destructive: true,
    );
    if (!ok || !mounted) return;
    final navigator = Navigator.of(context);
    await _run('delete', () async {
      await FirebaseFunctions.instance
          .httpsCallable('deleteContainer')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
      });
      if (mounted) navigator.pop();
    }, done: l10n.ctrDeleted);
  }

  Future<void> _openDocument() async {
    final l10n = AppLocalizations.of(context)!;
    await _run('document', () async {
      final response = await FirebaseFunctions.instance
          .httpsCallable('getContainerDocumentUrl')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
      });
      final data = response.data;
      final url = data is Map ? (data['url'] ?? '').toString() : '';
      final uri = url.isEmpty ? null : Uri.tryParse(url);
      if (uri == null) throw StateError('no url');
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened) throw StateError('not opened');
    }, failure: l10n.lotDocumentCouldNotBeOpened);
  }

  /// The customs list (docs/AIR_PACKAGES.md §4.9): code, sender, receiver,
  /// contents with serials, weight and declared value of every package on
  /// this container, printable. Money is on it, so the containers
  /// permission (the button is hidden from a restricted view).
  Future<void> _openCustoms() async {
    final l10n = AppLocalizations.of(context)!;
    await _run('customs', () async {
      final response = await FirebaseFunctions.instance
          .httpsCallable('getContainerDocumentUrl')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
        'view': 'customs',
      });
      final data = response.data;
      final url = data is Map ? (data['url'] ?? '').toString() : '';
      final uri = url.isEmpty ? null : Uri.tryParse(url);
      if (uri == null) throw StateError('no url');
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened) throw StateError('not opened');
    }, failure: l10n.lotDocumentCouldNotBeOpened);
  }

  /// Labels for every package on the box, or one line's when [line] is
  /// given - in every state: a label torn at the port needs reprinting
  /// long after the box has sailed.
  Future<void> _printLabels({ContainerLine? line}) async {
    final container = _container;
    if (container == null) return;
    await showContainerLabelSheet(
      context,
      businessId: widget.businessId,
      container: container,
      line: line,
    );
  }

  void _history() {
    showLotSheet(
      context,
      LotHistorySheet(
        businessId: widget.businessId,
        entityId: widget.containerId,
        staff: widget.staff,
      ),
    );
  }

  /// The Mark delivered sheet - the package page's own - for a line on this
  /// box once it is ready for pickup. The sheet shows its own progress.
  Future<void> _markDelivered(ContainerLine line) async {
    if (_busy.isNotEmpty) return;
    await showMarkDeliveredSheet(
      context,
      businessId: widget.businessId,
      line: line,
      group: lineGroupOf(line, _feed.groups),
      access: packageAccessOf(context),
      service: widget.deliveryService,
      // A line has a pickup number only when the business switch was on
      // (docs/AIR_PACKAGES.md §4.3); the server decides at handover.
      askPickupCode: deliveryAsksPickupCode(
        businessPickupCode: true,
        linePickupCode: line.pickupCode,
      ),
    );
  }

  /// Confirm first, then the undo with this line's progress.
  Future<void> _undoDelivery(ContainerLine line) async {
    if (_busy.isNotEmpty) return;
    if (!await confirmUndoDelivery(context) || !mounted) return;
    setState(() => _busy = 'undo:${line.id}');
    try {
      await runUndoDelivery(
        context,
        businessId: widget.businessId,
        lineId: line.id,
        service: widget.deliveryService,
      );
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// Under a line on a box ready for pickup: Delivered (with who collected
  /// it), or Mark delivered. Nothing on a box still loading or at sea.
  Widget? _deliveryRow(
    ContainerLine line,
    ShippingContainer container,
    PackageAccess access,
  ) {
    final l10n = AppLocalizations.of(context)!;
    if (line.isDelivered) {
      return Row(
        key: ValueKey('line-delivered:${line.id}'),
        children: [
          const DeliveredPill(),
          // The undo in flight for this line (started from its sheet).
          if (_busy == 'undo:${line.id}') ...[
            const SizedBox(width: AppSpacing.sm),
            const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
          ],
          if (line.collectedBy.isNotEmpty) ...[
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                l10n.dlvCollectedBy(line.collectedBy),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            ),
          ],
        ],
      );
    }
    if (!canMarkDelivered(line, container, access)) return null;
    return Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton.icon(
        key: ValueKey('line-mark-delivered:${line.id}'),
        onPressed: _busy.isNotEmpty ? null : () => _markDelivered(line),
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.cobaltDeep,
          minimumSize: const Size(0, 36),
          visualDensity: VisualDensity.compact,
        ),
        icon: const Icon(Icons.how_to_reg_outlined, size: 16),
        label: Text(l10n.dlvMarkDelivered),
      ),
    );
  }

  Future<void> _lineActions(ContainerLine line) async {
    final container = _container;
    if (container == null) return;
    final l10n = AppLocalizations.of(context)!;
    final access = packageAccessOf(context);
    final others = [
      for (final c in _containers)
        if (c.isLoading && c.id != container.id) c,
    ];
    final action = await showLotSheet<String>(
      context,
      _LineActionsSheet(
        line: line,
        staff: widget.staff,
        open: container.isLoading,
        payment: groupPayment(lineGroupOf(line, _feed.groups)),
        canDeliver: canMarkDelivered(line, container, access),
        canUndoDelivery: canUndoDelivery(line, access),
        canStay: canMarkStayed(line, container.status),
      ),
    );
    if (action == null || !mounted) return;
    if (action == 'stayed') {
      await _piecesStayed(line);
      return;
    }
    if (action == 'deliver') {
      await _markDelivered(line);
      return;
    }
    if (action == 'undo_delivery') {
      await _undoDelivery(line);
      return;
    }
    if (action == 'message') {
      await openWhatsAppForLine(context, line);
      return;
    }
    if (action == 'contacts') {
      // Open in every state: a wrong number matters most once the box has
      // sailed, which is when the updates start going out.
      final saved = await editContainerLineContacts(
        context,
        businessId: widget.businessId,
        line: line,
        container: container,
        businessCountryCode: widget.businessCountryCode,
        destinations: widget.destinations,
      );
      if (saved) widget.onCustomerRecorded();
      return;
    }
    if (action == 'labels') {
      await _printLabels(line: line);
      return;
    }
    if (action == 'money') {
      // The price and what has been paid, in every state: the team at the
      // port records the money as it arrives.
      await showPackagePaymentSheet(
        context,
        businessId: widget.businessId,
        line: line,
        staff: widget.staff,
        group: lineGroupOf(line, _feed.groups),
      );
      return;
    }
    if (action == 'back') {
      final ok = await confirmMajorAction(
        context,
        title: l10n.wpkSendBackTitle,
        message: l10n.wpkSendBackMessage(
            containerLineTitle(l10n, line), container.displayName),
        confirmLabel: l10n.wpkSendBack,
      );
      if (!ok || !mounted) return;
      await _run('back', () async {
        await FirebaseFunctions.instance
            .httpsCallable('unassignContainerLine')
            .call<Object?>(unassignLineRequest(widget.businessId, line.id));
      }, done: l10n.wpkSentBack);
      return;
    }
    if (action == 'edit') {
      final saved = await editContainerLine(
        context,
        businessId: widget.businessId,
        line: line,
        container: container,
        containers: _containers,
        lines: _allLines,
        customers: widget.customers,
        knownCars: widget.knownCars,
        parkedCarRows: widget.parkedCarRows,
        businessCountryCode: widget.businessCountryCode,
        destinations: widget.destinations,
        proofSettings: widget.proofSettings,
      );
      if (saved) widget.onCustomerRecorded();
      return;
    }
    if (action == 'move') {
      if (others.isEmpty) {
        AppHaptics.refuse();
        showErrorSnackBar(context, l10n.ctrNoOtherLoading);
        return;
      }
      final target = await pickLotOption<String>(
        context,
        title: l10n.ctrMoveTo,
        options: [
          for (final c in others)
            LotOption(
              c.id,
              c.displayName,
              detail: c.containerNumber.isNotEmpty ? c.label : null,
            ),
        ],
      );
      if (target == null || !mounted) return;
      await _run('move', () async {
        await FirebaseFunctions.instance
            .httpsCallable('moveContainerLine')
            .call<Object?>({
          'businessId': widget.businessId,
          'lineId': line.id,
          'toContainerId': target,
        });
      }, done: l10n.ctrMoved);
    } else if (action == 'remove') {
      final ok = await confirmMajorAction(
        context,
        title: l10n.ctrRemoveLineTitle,
        message: l10n.ctrRemoveLineMessage,
        confirmLabel: l10n.ctrRemove,
        destructive: true,
      );
      if (!ok || !mounted) return;
      await _run('remove', () async {
        await FirebaseFunctions.instance
            .httpsCallable('removeContainerLine')
            .call<Object?>({
          'businessId': widget.businessId,
          'containerId': widget.containerId,
          'lineId': line.id,
        });
      }, done: l10n.ctrLineRemoved);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tag = Localizations.localeOf(context).toLanguageTag();
    final container = _container;
    final lines = _lines;

    if (container == null) {
      // Deleted from another device, or not readable: there is nothing to
      // show, and staying on an empty page is how people tap Add into a void.
      return Scaffold(
        backgroundColor: AppColors.cream,
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.fromLTRB(4, 4, 0, 0),
                child: AppBackButton(),
              ),
              Expanded(
                child: _loaded
                    ? LotEmptyState(
                        icon: Icons.view_in_ar_outlined,
                        title: l10n.ctrErrNotFound,
                      )
                    : const Center(child: CircularProgressIndicator()),
              ),
            ],
          ),
        ),
      );
    }

    final counts = containerCounts(lines);
    final countsText = _countsText(
        l10n, counts.carCount, counts.barrelCount, counts.otherCount);
    final busy = _busy.isNotEmpty;
    final waitingCount = _allLines.where((l) => l.isWaiting).length;
    final access = packageAccessOf(context);
    final viewer = Provider.of<AuthProvider?>(context, listen: false);
    final canUndoShipped = !container.isLoading &&
        mayUndoShipped(
          isOwner: viewer?.isBusinessOwner ?? false,
          isAdmin: viewer?.isAdmin ?? false,
        );

    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          Container(
            decoration: BoxDecoration(
              color: AppColors.paper,
              border: Border(
                bottom: BorderSide(color: AppColors.rule.withValues(alpha: 0.8)),
              ),
            ),
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(4, 4, AppSpacing.sm, AppSpacing.md),
                child: Row(
                  children: [
                    const AppBackButton(),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            container.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w700,
                              height: 1.1,
                              letterSpacing: -0.4,
                              color: AppColors.ink,
                            ),
                          ),
                          if (container.containerNumber.isNotEmpty)
                            Text(
                              container.label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                height: 1.3,
                                color: AppColors.muted,
                              ),
                            ),
                        ],
                      ),
                    ),
                    IconButton(
                      key: const Key('container-edit'),
                      onPressed: busy ? null : _edit,
                      icon: const Icon(Icons.edit_outlined, size: 20),
                      color: AppColors.muted,
                      tooltip: container.isAir
                          ? l10n.airEditShipment
                          : l10n.ctrEditContainer,
                    ),
                    IconButton(
                      key: const Key('container-history'),
                      onPressed: _history,
                      icon: const Icon(Icons.history, size: 20),
                      color: AppColors.muted,
                      tooltip: l10n.lotHistory,
                    ),
                    if (container.isLoading)
                      IconButton(
                        key: const Key('container-delete'),
                        onPressed: busy ? null : _delete,
                        icon: const Icon(Icons.delete_outline, size: 20),
                        color: AppColors.muted,
                        tooltip: container.isAir ? l10n.airDelete : l10n.ctrDelete,
                      ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: Stack(
              children: [
                ListView(
                  padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 120),
                  children: [
                    _DetailFacts(
                      container: container,
                      countsText: countsText,
                      tag: tag,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: [
                        Expanded(
                          child: ContainerActionButton(
                            key: const Key('container-document'),
                            icon: Icons.description_outlined,
                            label: l10n.ctrOpenDocument,
                            busy: _busy == 'document',
                            enabled: !busy,
                            onTap: _openDocument,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        // Every state: labels get reprinted at the port too.
                        Expanded(
                          child: ContainerActionButton(
                            key: const Key('container-print-labels'),
                            icon: Icons.qr_code_2,
                            label: l10n.ctrPrintLabels,
                            enabled: !busy && lines.isNotEmpty,
                            onTap: _printLabels,
                          ),
                        ),
                      ],
                    ),
                    // The customs list (docs/AIR_PACKAGES.md §4.9): money is
                    // on it, so the containers permission only.
                    if (!access.restricted) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerActionButton(
                        key: const Key('container-customs'),
                        icon: Icons.fact_check_outlined,
                        label: l10n.airCustomsList,
                        busy: _busy == 'customs',
                        enabled: !busy && lines.isNotEmpty,
                        onTap: _openCustoms,
                      ),
                    ],
                    // Scan to load: every label scanned goes onto this box.
                    // The same people who may add waiting packages by hand.
                    if (container.isLoading && !access.restricted) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerActionButton(
                        key: const Key('container-start-loading'),
                        icon: Icons.qr_code_scanner,
                        label: l10n.ldgStart,
                        primary: true,
                        enabled: !busy,
                        onTap: _startLoading,
                      ),
                    ],
                    if (!container.isArrived) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerActionButton(
                        key: Key(container.isLoading
                            ? 'container-ship'
                            : 'container-arrive'),
                        icon: container.isLoading
                            ? Icons.directions_boat_outlined
                            : Icons.flag_outlined,
                        label: container.isLoading
                            ? l10n.ctrShip
                            : l10n.ctrArrive,
                        busy: _busy == 'ship' || _busy == 'arrive',
                        enabled: !busy,
                        primary: true,
                        onTap: container.isLoading ? _ship : _arrive,
                      ),
                    ],
                    // Once the box has news for customers: catch everyone
                    // on it up to the latest update they have not had.
                    if (!container.isLoading && lines.isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerSendStatusAction(
                        businessId: widget.businessId,
                        containerId: widget.containerId,
                        enabled: !busy || _busy == 'status',
                        onBusyChanged: (on) {
                          if (mounted) setState(() => _busy = on ? 'status' : '');
                        },
                      ),
                    ],
                    // Shipped by mistake: the owner (or Laawol) puts it back.
                    if (canUndoShipped) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerActionButton(
                        key: const Key('container-undo-shipped'),
                        icon: Icons.undo,
                        label: l10n.shpUndoShipped,
                        busy: _busy == 'undo',
                        enabled: !busy,
                        onTap: _undoShipped,
                      ),
                    ],
                    // Packages dropped off before any container: tick the ones
                    // that go on this box. Only while it is still loading.
                    if (container.isLoading) ...[
                      const SizedBox(height: AppSpacing.sm),
                      ContainerActionButton(
                        key: const Key('container-add-waiting'),
                        icon: Icons.inventory_2_outlined,
                        label: l10n.wpkAddWaitingCount(waitingCount),
                        enabled: !busy && waitingCount > 0,
                        onTap: _addWaiting,
                      ),
                    ],
                    const SizedBox(height: AppSpacing.lg),
                    Padding(
                      padding: const EdgeInsets.only(left: 2, bottom: AppSpacing.sm),
                      child: Text(
                        '${l10n.ctrLoaded} · ${lines.length}',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 0.3,
                          color: AppColors.muted,
                        ),
                      ),
                    ),
                    if (lines.isEmpty)
                      LotEmptyState(
                        icon: Icons.inventory_2_outlined,
                        title: l10n.ctrEmptyContainer,
                        hint: container.isLoading
                            ? l10n.ctrEmptyContainerHint
                            : null,
                      )
                    else ...[
                      // The mattresses packed around the cars come first,
                      // then the cars (docs/CONTAINER_SHIP_DAY.md).
                      for (final size in mattressSizes)
                        if (container.mattresses.of(size) > 0)
                          _PackingCard(
                            key: ValueKey('packing-$size'),
                            label: size == 'king'
                                ? l10n.ctrMattressKing
                                : l10n.ctrMattressQueen,
                            count: container.mattresses.of(size),
                          ),
                      for (var i = 0; i < lines.length; i++)
                        RiseIn(
                          key: ValueKey(lines[i].id),
                          index: i,
                          child: _LineCard(
                            line: lines[i],
                            staff: widget.staff,
                            payment: groupPayment(
                                lineGroupOf(lines[i], _feed.groups)),
                            delivery: _deliveryRow(lines[i], container, access),
                            onTap: busy ? null : () => _lineActions(lines[i]),
                            trailing: IconButton(
                              key: ValueKey('line-print-labels:${lines[i].id}'),
                              onPressed: busy
                                  ? null
                                  : () => _printLabels(line: lines[i]),
                              icon: const Icon(Icons.qr_code_2, size: 20),
                              color: AppColors.cobaltDeep,
                              tooltip: l10n.ctrPrintLineLabels,
                              visualDensity: VisualDensity.compact,
                            ),
                          ),
                        ),
                    ],
                  ],
                ),
                if (container.isLoading)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: LotPrimaryBar(
                      label: l10n.ctrAddLine,
                      icon: Icons.add,
                      onTap: _addLine,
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

/// The facts of the box: state, destination, reference, dates, notes.
class _DetailFacts extends StatelessWidget {
  const _DetailFacts({
    required this.container,
    required this.countsText,
    required this.tag,
  });

  final ShippingContainer container;
  final String countsText;
  final String tag;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final c = container;
    final dates = <String>[
      if (c.sailedAt != null)
        l10n.ctrSailed(DateFormat.yMMMd(tag).format(c.sailedAt!)),
      if (c.arrivedAt != null)
        l10n.ctrArrivedOn(DateFormat.yMMMd(tag).format(c.arrivedAt!)),
    ];
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ContainerStatusPill(status: c.status),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  countsText.isEmpty ? l10n.ctrEmptyContainer : countsText,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ],
          ),
          if (showsDeliveryProgress(c)) ...[
            const SizedBox(height: AppSpacing.sm),
            ContainerDeliveryProgressLabel(container: c, fontSize: 13),
          ],
          const SizedBox(height: AppSpacing.md),
          _FactRow(
            icon: Icons.public,
            label: l10n.ctrDestination,
            value: c.destinationCountryName.isEmpty
                ? l10n.ctrDestinationUnset
                : c.destinationCountryName,
            muted: c.destinationCountryName.isEmpty,
          ),
          if (!c.isAir && c.mattresses.total > 0)
            _FactRow(
              key: const Key('container-mattresses'),
              icon: Icons.bed_outlined,
              label: l10n.ctrMattresses,
              value: mattressSummary(l10n, c.mattresses),
            ),
          if (c.bookingReference.isNotEmpty)
            _FactRow(
              icon: Icons.confirmation_number_outlined,
              label: l10n.ctrBookingReference,
              value: c.bookingReference,
            ),
          // A flight: its airline and waybill; no shipping line, no carrier
          // tracking (docs/AIR_PACKAGES.md §2).
          if (c.isAir) ...[
            _FactRow(
              key: const Key('container-air-chip'),
              icon: Icons.flight,
              label: l10n.airModeTitle,
              value: [
                l10n.airChip,
                if (c.airline.isNotEmpty) c.airline,
              ].join(' · '),
            ),
            if (c.airWaybill.isNotEmpty && c.label.isNotEmpty)
              _FactRow(
                icon: Icons.confirmation_number_outlined,
                label: l10n.airWaybill,
                value: c.airWaybill,
              ),
          ],
          if (!c.isAir && c.carrierScac.isNotEmpty)
            _FactRow(
              icon: Icons.directions_boat_outlined,
              label: l10n.ctrShippingLine,
              value: oceanCarrierLabel(c.carrierScac),
            ),
          if (containerCarrierNeedsChoice(c)) ...[
            const SizedBox(height: AppSpacing.sm),
            _CarrierNeededNote(text: l10n.ctrShippingLineNeeded),
          ],
          for (final d in dates)
            _FactRow(icon: Icons.event_outlined, label: '', value: d),
          if (!c.isLoading) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              c.isAir ? l10n.airLockedNote : l10n.ctrLockedNote,
              style: const TextStyle(
                fontSize: 12,
                height: 1.35,
                color: AppColors.muted,
              ),
            ),
          ],
          if (c.notes.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.parchment,
                borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              ),
              child: Text(
                c.notes,
                style: const TextStyle(
                  fontSize: 13,
                  height: 1.4,
                  color: AppColors.ink,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _FactRow extends StatelessWidget {
  const _FactRow({
    super.key,
    required this.icon,
    required this.label,
    required this.value,
    this.muted = false,
  });

  final IconData icon;
  final String label;
  final String value;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 16, color: AppColors.muted),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              label.isEmpty ? value : '$label: $value',
              style: TextStyle(
                fontSize: 13,
                height: 1.35,
                color: muted ? AppColors.muted : AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A full-width action on a container or package: quiet by default, solid
/// when [primary], with its own spinner while [busy].
class ContainerActionButton extends StatelessWidget {
  const ContainerActionButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.busy = false,
    this.enabled = true,
    this.primary = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool busy;
  final bool enabled;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    final fg = primary ? Colors.white : AppColors.cobaltDeep;
    return PressableScale(
      onTap: enabled ? onTap : null,
      child: AnimatedOpacity(
        duration: AppMotion.press,
        opacity: enabled || busy ? 1 : 0.55,
        child: Container(
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: primary ? AppColors.cobalt : AppColors.paper,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            border: Border.all(
              color: primary ? AppColors.cobalt : AppColors.rule,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (busy)
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2, color: fg),
                )
              else
                Icon(icon, size: 18, color: fg),
              const SizedBox(width: AppSpacing.sm),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: fg,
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

/// Calls `sendContainerCurrentStatus` and answers its data. Injected in tests.
typedef ContainerStatusSender = Future<Object?> Function(
  Map<String, Object?> payload,
);

Future<Object?> _sendContainerStatusCallable(Map<String, Object?> payload) async {
  final response = await FirebaseFunctions.instance
      .httpsCallable('sendContainerCurrentStatus')
      .call<Object?>(payload);
  return response.data;
}

/// "Send current status on WhatsApp": everyone on the box who has not heard
/// its latest update gets it now (`sendContainerCurrentStatus`). Asks first,
/// shows progress while the server queues the messages, and says what
/// happened - including, plainly, that nothing can go out until WhatsApp is
/// connected.
class ContainerSendStatusAction extends StatefulWidget {
  const ContainerSendStatusAction({
    super.key,
    required this.businessId,
    required this.containerId,
    this.enabled = true,
    this.onBusyChanged,
    this.send,
  });

  final String businessId;
  final String containerId;
  final bool enabled;

  /// Lets the container detail disable its other actions while this runs.
  final ValueChanged<bool>? onBusyChanged;
  final ContainerStatusSender? send;

  @override
  State<ContainerSendStatusAction> createState() =>
      _ContainerSendStatusActionState();
}

class _ContainerSendStatusActionState extends State<ContainerSendStatusAction> {
  bool _busy = false;

  void _setBusy(bool busy) {
    if (!mounted) return;
    setState(() => _busy = busy);
    widget.onBusyChanged?.call(busy);
  }

  Future<void> _run() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final ok = await confirmMajorAction(
      context,
      title: l10n.ctrSendStatusTitle,
      message: l10n.ctrSendStatusMessage,
      confirmLabel: l10n.ctrSendStatusConfirm,
      icon: Icons.chat_outlined,
    );
    if (!ok || !mounted) return;
    _setBusy(true);
    try {
      final data = await (widget.send ?? _sendContainerStatusCallable)({
        'businessId': widget.businessId,
        'containerId': widget.containerId,
      });
      if (!mounted) return;
      final result = ContainerCurrentStatusResult.fromCallable(data);
      AppHaptics.commit();
      showSuccessSnackBar(context, containerSendStatusSummary(l10n, result));
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      final reason = containerStatusRefusalReason(error.details);
      if (reason == containerStatusRefusalNotConfigured) {
        // The server has answered: the button stops spinning while the
        // explanation is read.
        _setBusy(false);
        await showDialog<void>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            key: const Key('container-whatsapp-not-connected'),
            icon: const Icon(Icons.link_off, color: AppColors.warn),
            title: Text(l10n.ctrWhatsAppNotConnectedTitle),
            content: Text(l10n.ctrWhatsAppNotConnectedMessage),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(),
                child: Text(l10n.close),
              ),
            ],
          ),
        );
      } else if (reason == containerStatusRefusalNoUpdate) {
        showErrorSnackBar(context, l10n.ctrSendStatusNoNews);
      } else {
        showErrorSnackBar(context, containerRefusalText(l10n, error));
      }
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, l10n.lotCouldNotSave);
    } finally {
      _setBusy(false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return ContainerActionButton(
      key: const Key('container-send-status'),
      icon: Icons.chat_outlined,
      label: l10n.ctrSendStatus,
      busy: _busy,
      enabled: widget.enabled && !_busy,
      onTap: _run,
    );
  }
}

/// What the server did, in one sentence or three: who was messaged, who
/// already had it, who cannot be reached.
String containerSendStatusSummary(
  AppLocalizations l10n,
  ContainerCurrentStatusResult result,
) {
  final moment = containerUpdateMomentLabel(l10n, result.update);
  final parts = <String>[
    if (result.queued > 0)
      l10n.ctrSendStatusQueued(result.queued, moment)
    else if (result.inFlight > 0)
      l10n.ctrSendStatusInFlight(result.inFlight)
    else
      l10n.ctrSendStatusNothingToSend,
    if (result.alreadySent > 0) l10n.ctrSendStatusAlreadyHad(result.alreadySent),
    if (result.skipped > 0) l10n.ctrSendStatusCantReach(result.skipped),
  ];
  return parts.join(' ');
}

/// A customer-update moment in words: "received", "left port", "arrived".
/// `at_port` is only on lines summarised before the carrier's "at the
/// port" and staff's "arrived" became one message.
String containerUpdateMomentLabel(AppLocalizations l10n, String update) =>
    switch (update) {
      containerUpdateReceived => l10n.pkgMomentReceived,
      containerUpdateShipped => l10n.pkgMomentShipped,
      containerUpdateAtPort => l10n.pkgMomentAtPort,
      containerUpdateArrived => l10n.pkgMomentArrived,
      containerUpdateDelivered => l10n.pkgMomentDelivered,
      _ => update,
    };

// ---------------------------------------------------------------------------
// A line on the list.
// ---------------------------------------------------------------------------

class _LineCard extends StatelessWidget {
  const _LineCard({
    super.key,
    required this.line,
    required this.staff,
    this.trailing,
    this.onTap,
    this.payment,
    this.delivery,
  });

  final ContainerLine line;
  final List<LotStaff> staff;
  final Widget? trailing;
  final VoidCallback? onTap;

  /// Under the details on a box that is ready for pickup: the Delivered
  /// pill, or the Mark delivered action.
  final Widget? delivery;

  /// Where its package stands on money: for a part of a split package, the
  /// whole group's (payments live on the root). The line's own otherwise.
  final PackagePayment? payment;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final addedBy = staff
            .where((s) => s.id == line.addedByStaffId)
            .firstOrNull
            ?.name ??
        '';
    // With no sender of its own, the receiver is the customer
    // (lineCustomer) and is not repeated after the arrow.
    final owner = line.isStock
        ? l10n.ctrStock
        : [
            lineCustomerName(line),
            joinPhones(lineCustomerPhone(line), lineCustomerPhone2(line)),
          ].where((p) => p.isNotEmpty).join(' · ');
    final receiver = line.customerIsReceiver
        ? ''
        : [
            line.receiverName,
            joinPhones(line.receiverPhone, line.receiverPhone2),
          ].where((p) => p.isNotEmpty).join(' · ');
    final detail = [
      if (line.isCar && line.vinNumber.isNotEmpty && line.vehicleLabel != line.vinNumber)
        line.vinNumber,
      owner,
      if (receiver.isNotEmpty) '→ $receiver',
    ].where((p) => p.isNotEmpty).join(' · ');
    // Who will hear about the shipment on WhatsApp, and whose number cannot
    // be reached because it has no country code.
    final updated = [
      if (line.updatesCustomer)
        line.customerName.isNotEmpty ? line.customerName : l10n.lotCustomer,
      if (line.updatesReceiver)
        line.receiverName.isNotEmpty ? line.receiverName : l10n.ctrReceiverShort,
    ];
    // The server's own reading of the numbers (docs/PHONE_ACCOUNTS.md §3):
    // a number it could not make international, and one the person it
    // reached says is not theirs. Its "add the country code" stands in for
    // the tile's own check of the same number.
    final customerFlags = line.isStock
        ? RecordPhoneFlags.none
        : line.phoneFlags(RecordPhoneField.customer);
    final receiverFlags = line.phoneFlags(RecordPhoneField.receiver);
    final unreachable = [
      if (line.customerPhoneLacksCountryCode && !customerFlags.needsCountryCode)
        l10n.ctrCustomerPhoneNoCountryCode,
      if (line.receiverPhoneLacksCountryCode && !receiverFlags.needsCountryCode)
        l10n.ctrReceiverPhoneNoCountryCode,
    ];
    final anyPhone = (!line.isStock && line.customerPhone.isNotEmpty) ||
        line.receiverPhone.isNotEmpty;

    return PressableScale(
      onTap: onTap == null
          ? null
          : () {
              AppHaptics.selection();
              onTap!();
            },
      scale: 0.985,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          border: Border.all(color: AppColors.rule),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 34,
              height: 34,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.mist,
                borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              ),
              child: Icon(containerKindIcon(line.kind), size: 18, color: AppColors.cobaltDeep),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    containerLineTitle(l10n, line),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.2,
                      color: AppColors.ink,
                    ),
                  ),
                  if (detail.isNotEmpty) ...[
                    const SizedBox(height: 3),
                    Text(
                      detail,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        height: 1.35,
                        color: AppColors.muted,
                      ),
                    ),
                  ],
                  if (packageSize(line) != null)
                    _LineNote(
                      key: const Key('line-size'),
                      icon: Icons.straighten,
                      text:
                          '${packageSize(line)!.dimensionsText} · ${packageSize(line)!.volumeText}',
                      color: AppColors.muted,
                    ),
                  if (stayedNoteOf(line) case final note?)
                    _LineNote(
                      key: const Key('line-stayed-note'),
                      icon: Icons.inventory_2_outlined,
                      text: note.stayed.isNotEmpty
                          ? l10n.stayNoteLeft(note.boxes, note.of, note.stayed)
                          : l10n.stayNotePart(note.boxes, note.of),
                      color: AppColors.muted,
                    ),
                  if (line.trackingCode.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      l10n.ctrLineTrackingCode(line.trackingCode),
                      key: const Key('line-tracking-code'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.2,
                        color: AppColors.cobaltDeep,
                      ),
                    ),
                  ],
                  // Priced packages show their payment standing; most lines on
                  // a container predate prices and show nothing.
                  PackageMoneyLine(payment: payment ?? packagePayment(line)),
                  if (updated.isNotEmpty)
                    _LineNote(
                      key: const Key('line-updates'),
                      icon: Icons.chat_outlined,
                      text: l10n.ctrUpdatesTo(updated.join(', ')),
                      color: AppColors.sage,
                    )
                  else if (anyPhone && unreachable.isEmpty)
                    _LineNote(
                      key: const Key('line-updates-off'),
                      icon: Icons.notifications_off_outlined,
                      text: l10n.ctrUpdatesOff,
                      color: AppColors.muted,
                    ),
                  // How far the last update got on WhatsApp (decision 15).
                  PackageUpdateTicks(line: line, indent: 20),
                  ReceiptSendButton(line: line, indent: 12),
                  // Drop-off photo · sender OK · delivered (AIR_PACKAGES §1.11).
                  PackageProofTicks(ticks: line.proofTicks, indent: 20),
                  SenderProblemBanner(
                    line: line,
                    dense: true,
                    onOpenConversation: () => openWhatsAppForLine(context, line),
                  ),
                  for (final warning in unreachable)
                    _LineNote(
                      key: ValueKey('line-phone-warning:$warning'),
                      icon: Icons.warning_amber_rounded,
                      text: warning,
                      color: AppColors.warn,
                    ),
                  RecordPhoneFlagNotes(
                    flags: customerFlags,
                    field: RecordPhoneField.customer,
                    who: l10n.lotCustomer,
                    dense: true,
                  ),
                  RecordPhoneFlagNotes(
                    flags: receiverFlags,
                    field: RecordPhoneField.receiver,
                    who: l10n.ctrReceiverShort,
                    dense: true,
                  ),
                  if (delivery != null) ...[
                    const SizedBox(height: AppSpacing.sm),
                    delivery!,
                  ],
                  if (addedBy.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      '${l10n.lotRecordedBy}: $addedBy',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppColors.muted,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (trailing != null) ...[
              const SizedBox(width: AppSpacing.sm),
              trailing!,
            ],
          ],
        ),
      ),
    );
  }
}

/// One short line under a line's details: an icon and what it says.
class _LineNote extends StatelessWidget {
  const _LineNote({
    super.key,
    required this.icon,
    required this.text,
    required this.color,
  });

  final IconData icon;
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(icon, size: 14, color: color),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 12,
                height: 1.3,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LineActionsSheet extends StatelessWidget {
  const _LineActionsSheet({
    required this.line,
    required this.staff,
    required this.open,
    this.payment,
    this.canDeliver = false,
    this.canUndoDelivery = false,
    this.canStay = false,
  });

  final ContainerLine line;
  final List<LotStaff> staff;

  /// Offer Boxes stayed (docs/PIECES_STAYED.md): loading or shipped, not a
  /// car, 2+ pieces.
  final bool canStay;

  /// The group's standing on money ([_LineCard.payment]).
  final PackagePayment? payment;

  /// Offer Mark delivered (the box is ready for pickup and it is not
  /// delivered yet) / Undo delivery (it is, and this is a manager).
  final bool canDeliver;
  final bool canUndoDelivery;

  /// Whether the container is still loading. A shipped list is the record
  /// of what went, so its lines are shown and left alone.
  final bool open;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return LotSheetShell(
      title: containerLineTitle(l10n, line),
      subtitle: open ? null : l10n.ctrLockedNote,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _LineCard(line: line, staff: staff, payment: payment),
          const SizedBox(height: AppSpacing.sm),
          if (canDeliver)
            ContainerSheetAction(
              key: const Key('line-mark-delivered'),
              icon: Icons.how_to_reg_outlined,
              label: l10n.dlvMarkDelivered,
              onTap: () => Navigator.of(context).pop('deliver'),
            ),
          if (canUndoDelivery)
            ContainerSheetAction(
              key: const Key('line-undo-delivery'),
              icon: Icons.undo,
              label: l10n.dlvUndo,
              destructive: true,
              onTap: () => Navigator.of(context).pop('undo_delivery'),
            ),
          // A conversation with the customer on WhatsApp, in every state
          // (docs/WHATSAPP_CONVERSATIONS.md decision 5).
          if (messageCustomerTargets(line).isNotEmpty)
            ContainerSheetAction(
              key: const Key('line-message-customer'),
              icon: Icons.chat_outlined,
              label: l10n.waMessageCustomer,
              onTap: () => Navigator.of(context).pop('message'),
            ),
          // Contacts stay correctable after the box ships; the rest of the
          // line is the record of what went.
          ContainerSheetAction(
            key: const Key('line-edit-contacts'),
            icon: Icons.contact_phone_outlined,
            label: l10n.ctrEditContacts,
            onTap: () => Navigator.of(context).pop('contacts'),
          ),
          if (canStay)
            ContainerSheetAction(
              key: const Key('line-boxes-stayed'),
              icon: Icons.inventory_2_outlined,
              label: l10n.stayBoxesStayed,
              onTap: () => Navigator.of(context).pop('stayed'),
            ),
          ContainerSheetAction(
            key: const Key('line-print-labels'),
            icon: Icons.qr_code_2,
            label: l10n.ctrPrintLineLabels,
            onTap: () => Navigator.of(context).pop('labels'),
          ),
          // A price is agreed and money arrives after the box has sailed as
          // often as before, so this stays open in every state.
          ContainerSheetAction(
            key: const Key('line-price-payments'),
            icon: Icons.payments_outlined,
            label: l10n.wpkMoney,
            onTap: () => Navigator.of(context).pop('money'),
          ),
          if (open) ...[
            // What the line is and whose: only while the box is loading.
            ContainerSheetAction(
              key: const Key('line-edit'),
              icon: Icons.edit_outlined,
              label: l10n.ctrEditLine,
              onTap: () => Navigator.of(context).pop('edit'),
            ),
            ContainerSheetAction(
              key: const Key('line-move'),
              icon: Icons.drive_file_move_outlined,
              label: l10n.ctrMoveLine,
              onTap: () => Navigator.of(context).pop('move'),
            ),
            // Back to the waiting list, keeping its label and code.
            ContainerSheetAction(
              key: const Key('line-send-back'),
              icon: Icons.undo,
              label: l10n.wpkSendBack,
              onTap: () => Navigator.of(context).pop('back'),
            ),
            ContainerSheetAction(
              key: const Key('line-remove'),
              icon: Icons.remove_circle_outline,
              label: l10n.ctrRemoveLine,
              destructive: true,
              onTap: () => Navigator.of(context).pop('remove'),
            ),
          ],
        ],
      ),
    );
  }
}

class ContainerSheetAction extends StatelessWidget {
  const ContainerSheetAction({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.destructive = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final color = destructive ? AppColors.errorRed : AppColors.ink;
    return PressableScale(
      onTap: onTap,
      scale: 0.99,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg, vertical: AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.parchment,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(color: AppColors.rule),
        ),
        child: Row(
          children: [
            Icon(icon, size: 18, color: color),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
            ),
            const Icon(Icons.chevron_right, size: 18, color: AppColors.muted),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Creating and editing a container.
// ---------------------------------------------------------------------------

class _ContainerFormSheet extends StatefulWidget {
  const _ContainerFormSheet({
    required this.businessId,
    required this.destinations,
    this.existing,
  });

  final String businessId;
  final List<DestinationCountry> destinations;
  final ShippingContainer? existing;

  @override
  State<_ContainerFormSheet> createState() => _ContainerFormSheetState();
}

class _ContainerFormSheetState extends State<_ContainerFormSheet> {
  final _label = TextEditingController();
  final _number = TextEditingController();
  final _reference = TextEditingController();
  final _notes = TextEditingController();
  final _waybill = TextEditingController();
  final _airline = TextEditingController();
  String _destinationId = '';
  String _destinationName = '';

  /// "YYYY-MM-DD" when it is planned to leave, else '' (optional).
  String _plannedDeparture = '';

  /// Sea (the default) or air (docs/AIR_PACKAGES.md §1): a flight is named
  /// by its waybill and airline and has no container number or shipping
  /// line. Locked after departure, like the number.
  String _shipMode = containerShipModeSea;

  /// The shipping line's SCAC; '' lets tracking guess it from the number.
  String _carrierScac = '';

  /// Once shipped: the day it sailed and the mattresses stay correctable
  /// (docs/CONTAINER_SHIP_DAY.md).
  String _shipDay = '';
  final _king = TextEditingController();
  final _queen = TextEditingController();
  bool _busy = false;
  Set<String> _errors = {};

  /// A refusal that belongs to no one field, said above the button.
  String _serverNote = '';

  bool get _editing => widget.existing != null;
  bool get _air => _shipMode == containerShipModeAir;

  /// Once shipped the identity is the record: only the notes stay open, and
  /// the form offers only what the server will accept.
  bool get _open => containerIsOpen(widget.existing);

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    if (existing == null) return;
    _label.text = existing.label;
    _number.text = existing.containerNumber;
    _reference.text = existing.bookingReference;
    _notes.text = existing.notes;
    _destinationId = existing.destinationCountryId;
    _destinationName = existing.destinationCountryName;
    _carrierScac = existing.carrierScac;
    _shipMode = existing.shipMode;
    _waybill.text = existing.airWaybill;
    _airline.text = existing.airline;
    _plannedDeparture = existing.plannedDepartureDate;
    _shipDay = existing.sailedOn;
    _king.text = '${existing.mattresses.king}';
    _queen.text = '${existing.mattresses.queen}';
  }

  @override
  void dispose() {
    for (final c in [
      _label, _number, _reference, _notes, _waybill, _airline, _king, _queen,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  void _clearError(String code) {
    if (_serverNote.isNotEmpty) setState(() => _serverNote = '');
    if (!_errors.contains(code)) return;
    setState(() => _errors = {..._errors}..remove(code));
  }

  Future<void> _pickDestination() async {
    final picked = await pickContainerDestination(
      context,
      destinations: widget.destinations,
      selectedId: _destinationId,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _destinationId = picked.id;
      _destinationName = picked.name;
      _errors = {..._errors}..remove('destination_required');
    });
  }

  Future<void> _pickCarrier() async {
    final picked = await pickContainerCarrier(context, selected: _carrierScac);
    if (picked == null || !mounted) return;
    setState(() {
      _carrierScac = picked;
      _errors = {..._errors}..remove('carrier_invalid');
    });
  }

  Future<void> _pickPlannedDeparture() async {
    final today = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: parseDayKey(_plannedDeparture) ?? today,
      firstDate: DateTime(today.year, today.month, today.day),
      lastDate: DateTime(today.year + 2, today.month, today.day),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _plannedDeparture =
          '${picked.year.toString().padLeft(4, '0')}-'
          '${picked.month.toString().padLeft(2, '0')}-'
          '${picked.day.toString().padLeft(2, '0')}';
      _errors = {..._errors}..remove('planned_departure_invalid');
    });
  }

  Future<void> _submit() async {
    final l10n = AppLocalizations.of(context)!;
    final draft = ContainerDraft(
      label: _label.text,
      containerNumber: _number.text,
      bookingReference: _reference.text,
      destinationCountryId: _destinationId,
      destinationCountryName: _destinationName,
      notes: _notes.text,
      shipMode: _shipMode,
      airWaybill: _waybill.text,
      airline: _airline.text,
      plannedDepartureDate: _plannedDeparture,
    );
    final errors = _open ? validateContainer(draft) : const <String>[];
    if (errors.isNotEmpty) {
      AppHaptics.refuse();
      setState(() => _errors = errors.toSet());
      return;
    }
    // A shipped one: only a changed day or changed counts are sent.
    final shipFix = <String, Object?>{};
    if (_editing && !_open) {
      final existing = widget.existing!;
      final checked = shipRequest(
        shippedOn: _shipDay,
        mattresses: {'king': _king.text, 'queen': _queen.text},
        todayKey: shipTodayKey(),
        air: _air,
      );
      if (!checked.ok) {
        AppHaptics.refuse();
        setState(() => _serverNote = containerErrorText(l10n, checked.reason));
        return;
      }
      if (checked.dayKey != existing.sailedOn) {
        shipFix['shippedOn'] = checked.dayKey;
      }
      if (!_air && checked.mattresses != existing.mattresses) {
        shipFix['mattresses'] = checked.mattresses.toMap();
      }
    }

    setState(() {
      _busy = true;
      _serverNote = '';
    });
    final record = containerRecord(draft);
    try {
      final functions = FirebaseFunctions.instance;
      String id;
      if (_editing) {
        id = widget.existing!.id;
        await functions.httpsCallable('updateContainer').call<Object?>({
          'businessId': widget.businessId,
          'containerId': id,
          // Structural fields only while loading; the notes and the
          // shipping line always (carrier tracking needs it after sailing).
          'changes': {
            ...(_open ? record : {'notes': record['notes']}),
            // A flight has no shipping line at all.
            if (!_air) 'carrierScac': _carrierScac,
            ...shipFix,
          },
        });
      } else {
        final result = await functions.httpsCallable('createContainer').call<Object?>({
          'businessId': widget.businessId,
          ...record,
          if (!_air) 'carrierScac': _carrierScac,
        });
        final data = result.data;
        id = data is Map ? (data['containerId'] ?? '').toString() : '';
      }
      if (!mounted) return;
      AppHaptics.commit();
      Navigator.of(context).pop(id);
      showSuccessSnackBar(
        context,
        _editing ? l10n.ctrUpdated : (_air ? l10n.airCreated : l10n.ctrCreated),
      );
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      final refusal = parseContainerRefusal(error.details, error.message);
      // A code that names a field lands on the field; the rest is said
      // above the button, where the person who pressed it is looking. The
      // waybill's code is read off the details itself (package_proof).
      final proofCode = proofRefusalCode(error.details);
      final codes = {...refusal.codes, if (proofCode.isNotEmpty) proofCode};
      final fieldCodes = codes.where(_fieldCodes.contains).toSet();
      final rest = codes.where((c) => !_fieldCodes.contains(c));
      setState(() {
        _errors = fieldCodes;
        _serverNote = rest.isNotEmpty
            ? rest.map((c) => containerErrorText(l10n, c)).join(' ')
            : (fieldCodes.isEmpty
                ? (refusal.message.isNotEmpty
                    ? refusal.message
                    : l10n.lotCouldNotSave)
                : '');
      });
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _serverNote = l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  static const _fieldCodes = {
    'container_label_required',
    'container_number_invalid',
    'destination_required',
    'carrier_invalid',
    'air_waybill_invalid',
    'planned_departure_invalid',
  };

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String? errorFor(String code) => _errors.contains(code)
        ? (proofErrorText(l10n, code) ?? containerErrorText(l10n, code))
        : null;

    return LotSheetShell(
      title: _editing
          ? (_air ? l10n.airEditShipment : l10n.ctrEditContainer)
          : (_air ? l10n.airNewShipment : l10n.ctrNewContainer),
      subtitle: _open ? null : (_air ? l10n.airLockedNote : l10n.ctrLockedNote),
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_serverNote.isNotEmpty) ...[
            _RefusalNote(text: _serverNote),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            label: _editing ? l10n.lotSave : l10n.ctrCreate,
            busy: _busy,
            busyLabel: _editing ? l10n.lotSaving : l10n.ctrCreating,
            onTap: _submit,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Sea or air (docs/AIR_PACKAGES.md §1): the same container either
          // way; a flight is named by its waybill. Locked with the number.
          Text(
            l10n.airModeTitle,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.2,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          SegmentedButton<String>(
            key: const Key('container-ship-mode'),
            segments: [
              ButtonSegment(
                value: containerShipModeSea,
                label: Text(l10n.airModeSea),
                icon: const Icon(Icons.directions_boat_outlined, size: 18),
              ),
              ButtonSegment(
                value: containerShipModeAir,
                label: Text(l10n.airModeAir),
                icon: const Icon(Icons.flight, size: 18),
              ),
            ],
            selected: {_shipMode},
            showSelectedIcon: false,
            onSelectionChanged: !_open
                ? null
                : (picked) {
                    AppHaptics.selection();
                    setState(() {
                      _shipMode = picked.first;
                      _errors = {..._errors}
                        ..remove('container_number_invalid')
                        ..remove('air_waybill_invalid')
                        ..remove('carrier_invalid');
                      _serverNote = '';
                    });
                  },
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('container-label'),
            controller: _label,
            enabled: _open,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (_) => _clearError('container_label_required'),
            decoration: InputDecoration(
              labelText: l10n.ctrLabel,
              hintText: l10n.ctrLabelHint,
              helperText:
                  _air ? l10n.airLabelOptionalNote : l10n.ctrLabelOptionalNote,
              errorText: errorFor('container_label_required'),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          if (_air) ...[
            TextField(
              key: const Key('container-air-waybill'),
              controller: _waybill,
              enabled: _open,
              textCapitalization: TextCapitalization.characters,
              onChanged: (_) => _clearError('air_waybill_invalid'),
              decoration: InputDecoration(
                labelText: l10n.airWaybill,
                helperText: l10n.airWaybillHint,
                helperMaxLines: 2,
                errorText: errorFor('air_waybill_invalid'),
                errorMaxLines: 3,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('container-airline'),
              controller: _airline,
              enabled: _open,
              textCapitalization: TextCapitalization.words,
              maxLength: containerMaxAirline,
              onChanged: (_) => _clearError('server'),
              decoration: InputDecoration(
                labelText: l10n.airAirline,
                counterText: '',
              ),
            ),
          ] else
            TextField(
              key: const Key('container-number'),
              controller: _number,
              enabled: _open,
              textCapitalization: TextCapitalization.characters,
              onChanged: (_) => _clearError('container_number_invalid'),
              decoration: InputDecoration(
                labelText: l10n.ctrNumber,
                helperText: l10n.ctrNumberHint,
                helperMaxLines: 2,
                errorText: errorFor('container_number_invalid'),
                errorMaxLines: 3,
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('container-reference'),
            controller: _reference,
            enabled: _open,
            textCapitalization: TextCapitalization.characters,
            onChanged: (_) => _clearError('server'),
            decoration: InputDecoration(labelText: l10n.ctrBookingReference),
          ),
          const SizedBox(height: AppSpacing.md),
          if (_open)
            LotPickerField(
              label: l10n.ctrDestination,
              value: _destinationName.isEmpty ? null : _destinationName,
              placeholder: l10n.ctrChooseDestination,
              onTap: _pickDestination,
              error: errorFor('destination_required'),
            )
          else
            InputDecorator(
              decoration: InputDecoration(
                labelText: l10n.ctrDestination,
                enabled: false,
              ),
              child: Text(
                _destinationName.isEmpty
                    ? l10n.ctrDestinationUnset
                    : _destinationName,
                style: const TextStyle(fontSize: 15, color: AppColors.muted),
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          // Optional, and open in every state: empty lets carrier tracking
          // guess the line from the number, which fails for leasing
          // prefixes such as TCKU - then this is how tracking starts.
          // A flight has no shipping line and is never tracked by one.
          if (!_air) ...[
            if (containerCarrierNeedsChoice(widget.existing) &&
                _carrierScac.isEmpty) ...[
              _CarrierNeededNote(text: l10n.ctrShippingLineNeeded),
              const SizedBox(height: AppSpacing.sm),
            ],
            LotPickerField(
              key: const Key('container-carrier'),
              label: l10n.ctrShippingLine,
              value: _carrierScac.isEmpty
                  ? null
                  : oceanCarrierLabel(_carrierScac),
              placeholder: l10n.ctrShippingLineGuess,
              onTap: _pickCarrier,
              error: errorFor('carrier_invalid'),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          // Optional, and only while it is still loading: customers who
          // compare businesses see it as the next departure.
          if (_open) ...[
            LotPickerField(
              key: const Key('container-planned-departure'),
              label: l10n.pplPlannedDeparture,
              value: _plannedDeparture.isEmpty
                  ? null
                  : displayDay(
                      _plannedDeparture,
                      Localizations.localeOf(context).toLanguageTag(),
                    ),
              placeholder: l10n.pplPickDate,
              onTap: _pickPlannedDeparture,
              error: errorFor('planned_departure_invalid'),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.pplPlannedDepartureHint,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.35,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
                  if (_plannedDeparture.isNotEmpty)
                    TextButton(
                      key: const Key('container-planned-departure-clear'),
                      onPressed: () => setState(() => _plannedDeparture = ''),
                      child: Text(l10n.pplClearDate),
                    ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (_editing && !_open) ...[
            ShipFields(
              dayKey: _shipDay,
              onDay: (day) => setState(() {
                _shipDay = day;
                _serverNote = '';
              }),
              king: _king,
              queen: _queen,
              air: _air,
              onChanged: () => _clearError('server'),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          TextField(
            key: const Key('container-notes'),
            controller: _notes,
            maxLines: 3,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (_) => _clearError('server'),
            decoration: InputDecoration(labelText: l10n.ctrNotes),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Adding a line, or editing one already on the list.
// ---------------------------------------------------------------------------

class _LineFormSheet extends StatefulWidget {
  const _LineFormSheet({
    required this.businessId,
    this.container,
    required this.containers,
    required this.lines,
    required this.customers,
    required this.knownCars,
    this.parkedCarRows = const [],
    this.customerCountryCode = 'US',
    this.receiverCountryCode = 'US',
    this.onLineAdded,
    this.existing,
    this.waiting = false,
    this.destinations = const [],
    this.defaultDestination,
    this.caller = callContainerCallable,
    this.staff = const [],
    this.proofSettings = const PackageProofSettings(),
    this.proofController,
    this.weightUnit,
    this.airOnly = false,
    this.liveUpdates,
    this.liveLines,
    this.onSaved,
  }) : assert(waiting || container != null);

  /// The list's live feed and its lines, so the counter warning (WhatsApp
  /// could not reach a number just saved) shows here too, while the
  /// customer is still at the counter. Absent, only the snapshot [lines].
  final Listenable? liveUpdates;
  final List<ContainerLine> Function()? liveLines;

  /// Told the id of every package saved here, including the ones that keep
  /// the sheet open, so the list behind can keep the same warning.
  final ValueChanged<String>? onSaved;

  /// The business's weight unit and price list; the sheet makes (and owns)
  /// its own from `packagePriceLists/{businessId}` unless a test gave one.
  final BusinessWeightUnit? weightUnit;

  /// A business that only ever ships by air (`airOnlyBusiness`): a new
  /// package starts on Air and the Sea · Air choice is not offered.
  final bool airOnly;

  /// Everyone in the business - the owner and every staff member - offered
  /// as "received by" when money is taken as a package is registered.
  final List<LotStaff> staff;

  /// The business's proof switches (docs/AIR_PACKAGES.md §1.3): with
  /// `photosRequired` on, a counter drop-off needs at least one photo.
  final PackageProofSettings proofSettings;

  /// The proof editor's state, when a test hands one in with fakes for the
  /// camera and the upload; the sheet makes (and owns) its own otherwise.
  final ProofFieldsController? proofController;

  final String businessId;

  /// The container the line goes on; null for a package dropped off before
  /// any container ([waiting]).
  final ShippingContainer? container;

  /// The same form, registering (or correcting) a package that waits for a
  /// container: always a customer's, plus where it is going, its size and its
  /// price, saved through `addWaitingPackage`.
  final bool waiting;

  /// The business's own destinations, which lead the destination picker, and
  /// the one a new package opens on (the main destination).
  final List<DestinationCountry> destinations;
  final DestinationRef? defaultDestination;

  /// How a waiting package is saved; a fake in tests.
  final ContainerCallableCaller caller;

  /// The line being edited; null when adding a new one. The same form opens
  /// pre-filled and saves through `updateContainerLine` instead.
  final ContainerLine? existing;

  /// Where the customer's phone picker starts: the business's country.
  final String customerCountryCode;

  /// Where the receiver's phone picker starts: the container's destination.
  final String receiverCountryCode;
  final List<ShippingContainer> containers;

  /// Told after every save, including the ones that keep the sheet open
  /// for the next customer's share, so the lot's customer memory refreshes
  /// even if the sheet is then dismissed.
  final VoidCallback? onLineAdded;

  /// Every line of the business, so a VIN already on an open box is refused
  /// here before the server has to.
  final List<ContainerLine> lines;
  final List<LotCustomer> customers;
  final List<LotKnownCar> knownCars;

  /// The raw `parkedCars` rows: the "parked in your lot?" picker is built
  /// from these, joined in memory to the open containers.
  final List<Map<String, dynamic>> parkedCarRows;

  @override
  State<_LineFormSheet> createState() => _LineFormSheetState();
}

class _LineFormSheetState extends State<_LineFormSheet> {
  /// The form's second choice beside a car: a load described piece by piece
  /// (barrels, boxes, anything else). Never sent: the request carries the
  /// pieces and the summary kind they make.
  static const _kindPieces = 'pieces';

  final _vin = TextEditingController();
  final _make = TextEditingController();
  final _model = TextEditingController();
  final _year = TextEditingController();

  /// What a package that is not a car holds, piece by piece.
  late final PiecesEditorController _pieceEditor;

  /// Proof on the package (docs/AIR_PACKAGES.md §2): photos, what is
  /// inside, weight and declared value. The sheet's own unless a test gave
  /// one; disposed here only when it is ours.
  late final ProofFieldsController _proof;
  bool _ownsProof = false;

  /// The business's unit and price list: the weight field's unit, and the
  /// pieces' "From the price list".
  late final BusinessWeightUnit _units;
  bool _ownsUnits = false;

  /// Each piece says what is wrong with it once a save was refused.
  bool _showPieceErrors = false;
  final _customer = TextEditingController();
  final _phone = TextEditingController();
  final _receiver = TextEditingController();
  final _receiverPhone = TextEditingController();
  final _phone2 = TextEditingController();
  final _receiverPhone2 = TextEditingController();
  final _lotFilter = TextEditingController();
  final _length = TextEditingController();
  final _width = TextEditingController();
  final _height = TextEditingController();
  final _price = TextEditingController();
  String _destinationId = '';
  String _destinationName = '';
  bool _payOnArrival = false;

  /// "Was money received?" for a new package: off until switched on (and
  /// only once there is a price), then how much, how, who took it - never
  /// chosen for them - and a note.
  bool _moneyReceived = false;
  final _payAmount = TextEditingController();
  final _payNote = TextEditingController();
  String _payMethod = 'cash';
  String? _payReceivedBy;

  /// Lines saved from this one opening of the sheet. Five barrels for three
  /// customers are three lines, entered back to back without closing it.
  final List<String> _addedThisSitting = [];

  /// The packages saved (or being corrected) in this sitting: the counter
  /// warning is about these only.
  late final Set<String> _savedIds = {
    if (widget.existing != null) widget.existing!.id,
  };

  void _onLiveUpdate() {
    if (mounted) setState(() {});
  }

  String _kind = containerLineKindCar;
  String _owner = containerOwnerCustomer;

  /// Whether each person hears about the shipment on WhatsApp: on unless
  /// staff switch it off, and only ever sent with a phone.
  bool _notifyCustomer = true;
  bool _notifyReceiver = true;

  /// "Sender is the receiver" (owner, 2026-10-21): off by default; ticked,
  /// the sender fields are hidden and the server stores the receiver as the
  /// sender too.
  bool _senderIsReceiver = false;
  bool _busy = false;
  Set<String> _errors = {};
  String _serverNote = '';
  String _conflictName = '';

  /// The VIN is held by a package waiting for a container: no box to name.
  bool _conflictWaiting = false;
  List<LotCustomer> _suggestions = const [];

  /// "Is this car parked in your lot?" - unanswered until one of the two is
  /// tapped, and nothing about the car is asked until then. Part of the
  /// draft: the sheet opens unanswered and a change of kind clears it.
  bool? _inLot;

  /// The parked car chosen from the lot, once one is. The fields it filled
  /// stay editable; this only remembers where they came from.
  LotCarChoice? _pickedCar;

  final VinDecoderService _vinDecoder = NhtsaVinDecoderService();
  String _vinHint = '';
  bool _vinBusy = false;
  String _decodedVin = '';

  bool get _editing => widget.existing != null;
  bool get _waiting => widget.waiting;

  /// "Ships by" (docs/AIR_PACKAGES.md §7): a waiting package's own choice
  /// (sea unless air is picked; an edit opens on the line's); a line added
  /// onto a container goes the way that container goes.
  String _shipMode = containerShipModeSea;

  /// The Sea · Air choice: a waiting package of a business that ships by
  /// air (or one already marked air, so it can be changed back).
  bool get _offersShipMode =>
      _waiting &&
      !widget.airOnly &&
      (widget.proofSettings.shipsByAir ||
          (widget.existing?.isAirPackage ?? false));

  /// How this line ships: the choice for a waiting package, the container's
  /// mode for a line on one.
  String get _lineShipMode => _waiting
      ? _shipMode
      : containerShipModeOf(widget.container?.shipMode);

  /// The proof section (photos, what is inside, weight, declared value) is
  /// for packages that fly: a sea package's form is the one it always was.
  bool get _showsProof => _lineShipMode == containerShipModeAir;

  /// The kind a fresh piece starts as.
  String get _startPieceKind =>
      widget.airOnly ? pieceKind.box : pieceKind.barrel;

  /// "What is it? A car | Barrels & boxes" is not asked of a business that
  /// only flies registering a package: it is never a car.
  bool get _asksKind => !(_waiting && widget.airOnly && !_isCar);

  @override
  void initState() {
    super.initState();
    widget.liveUpdates?.addListener(_onLiveUpdate);
    final line = widget.existing;
    // An edit opens on the line's pieces (an old-form line on the pieces it
    // reads as, its price spread over them); a new one on one barrel (one
    // box for a business that only flies: a barrel does not go by air).
    // A collected request's line keeps its pickup fee in a field of its own
    // (never in the piece prices); any other line has none to show.
    _pieceEditor = PiecesEditorController(
      initial: line == null || line.isCar ? const [] : line.allPieces,
      // One price for the whole package, when the business prices that way
      // (docs/PACKAGE_ONE_PRICE.md); an edit opens on the saved pieces.
      priceMode: widget.proofSettings.packagePriceMode,
      isEdit: line != null && !line.isCar,
      kind: _startPieceKind,
      pickupFeeCents: line != null && line.hasPickupFee
          ? line.pickupFeeCents
          : null,
    )..addListener(_onPiecesEdited);
    // An edit opens on the line's stored photos, items, weight and value;
    // a new line on nothing.
    _ownsUnits = widget.weightUnit == null;
    _units = widget.weightUnit ??
        BusinessWeightUnit(businessId: widget.businessId);
    _units.addListener(_onUnitsChanged);
    final given = widget.proofController;
    _ownsProof = given == null;
    _proof = given ??
        ProofFieldsController(
          businessId: widget.businessId,
          initial: line?.proofDraft ?? PackageProofDraft.empty,
          units: _units,
        );
    _shipMode = line?.shipMode ??
        (widget.airOnly ? containerShipModeAir : containerShipModeSea);
    if (line == null) {
      // At the counter most packages are barrels and boxes; on a container
      // the yard starts with a car, as it always has.
      if (_waiting) _kind = _kindPieces;
      final start = widget.defaultDestination;
      if (_waiting && start != null) {
        _destinationId = start.id;
        _destinationName = start.name;
      }
      return;
    }
    // The stored line, as the form would have typed it. A car opens on the
    // typed-VIN branch with its fields filled; its VIN counts as decoded so
    // nothing is looked up until it is changed.
    _kind = line.isCar ? containerLineKindCar : _kindPieces;
    _owner = line.isStock ? containerOwnerStock : containerOwnerCustomer;
    if (line.isCar) {
      _inLot = false;
      _vin.text = line.vinNumber;
      _make.text = line.carMake;
      _model.text = line.carModel;
      _year.text = line.carYear;
      _decodedVin = line.vinNumber;
    }
    // Ticked, the sender fields are the receiver's copies: hidden, and blank
    // again if the box is unticked.
    _senderIsReceiver = line.senderIsReceiver;
    if (!line.isStock && !line.senderIsReceiver) {
      _customer.text = line.customerName;
      _phone.text = line.customerPhone;
      _phone2.text = line.customerPhone2;
    }
    _receiver.text = line.receiverName;
    _receiverPhone.text = line.receiverPhone;
    _receiverPhone2.text = line.receiverPhone2;
    // A switch staff turned off stays off; someone with no number yet starts
    // switched on, as on a new line.
    _notifyCustomer = line.senderIsReceiver ||
        line.customerPhone.isEmpty ||
        line.notifyCustomer;
    _notifyReceiver = line.receiverPhone.isEmpty || line.notifyReceiver;
    if (_waiting) {
      _destinationId = line.destinationCountryId;
      _destinationName = line.destinationCountryName;
      _payOnArrival = line.payOnArrival;
      // A car keeps its size and price on the line; any other package has
      // them piece by piece.
      if (line.isCar) {
        _length.text = line.lengthIn == null ? '' : trimNumber(line.lengthIn!);
        _width.text = line.widthIn == null ? '' : trimNumber(line.widthIn!);
        _height.text = line.heightIn == null ? '' : trimNumber(line.heightIn!);
        _price.text = line.priceCents == null
            ? ''
            : invoiceCentsToInput(line.priceCents!);
      }
    }
  }

  @override
  void dispose() {
    widget.liveUpdates?.removeListener(_onLiveUpdate);
    _pieceEditor
      ..removeListener(_onPiecesEdited)
      ..dispose();
    if (_ownsProof) _proof.dispose();
    _units.removeListener(_onUnitsChanged);
    if (_ownsUnits) _units.dispose();
    for (final c in [
      _vin, _make, _model, _year, _customer, _phone,
      _receiver, _receiverPhone, _phone2, _receiverPhone2, _lotFilter,
      _length, _width, _height, _price, _payAmount, _payNote,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _isCar => _kind == containerLineKindCar;

  /// The price list's route for this package: its destination (the picked
  /// one on a waiting package, the container's on a line) by its ship mode;
  /// null when the business priced none.
  Map<String, dynamic>? get _priceRoute {
    final country = _waiting
        ? _destinationId
        : (widget.container?.destinationCountryId ?? '');
    if (country.isEmpty) return null;
    return _units.list?.route(country, _lineShipMode)?.raw;
  }

  /// The package-price refusal under the pieces. With one price for the
  /// whole package the editor says it at the price field itself, from the
  /// price typed, so only a refusal the form could not see (the server's)
  /// is said here.
  String? _packagePriceRefusal(String? Function(String code) errorFor) {
    if (!_pieceEditor.isPackageMode) return errorFor('package_price_required');
    final saysItself = _pieceEditor
        .priceProblems(requirePrice: _owner == containerOwnerCustomer)
        .isNotEmpty;
    if (saysItself) return null;
    return errorFor('package_price_required') ??
        errorFor('piece_price_required');
  }

  /// A piece was filled from the price list. On an air package with an empty
  /// weight field, the package weight becomes the weights typed that way,
  /// added up (the list's unit, which is the business's); nothing is stored
  /// from the fill itself. When the last weighed fill is replaced by an item,
  /// the weight it wrote goes with it.
  void _onPriceFilled(int index, PriceFill fill) {
    if (!_showsProof) return;
    final total = _pieceEditor.filledWeightTotal;
    if (total == null) {
      _proof.clearAutoFilledWeight();
      return;
    }
    _proof.autoFillWeight(priceLbText(total), fill.unit);
  }

  /// The refusals that belong to the pieces, cleared as they are edited.
  static const _pieceCodes = {
    'pieces_required',
    'pieces_too_many',
    'piece_kind_invalid',
    'piece_description_required',
    'piece_description_too_long',
    'piece_size_invalid',
    'piece_price_invalid',
    'piece_price_required',
    'package_price_required',
    'pickup_fee_invalid',
  };

  /// A piece was typed in or changed: what the server last said about the
  /// pieces no longer stands (the pieces show their own problems live).
  /// The price list or the unit arrived (or changed): "From the price list"
  /// and the weight field follow it.
  void _onUnitsChanged() {
    if (mounted) setState(() {});
  }

  void _onPiecesEdited() {
    if (!mounted) return;
    final stale = _serverNote.isNotEmpty ||
        _errors.any(_pieceCodes.contains) ||
        _errors.contains('price_below_paid');
    if (!stale) return;
    setState(() {
      _serverNote = '';
      _errors = {..._errors}
        ..removeAll(_pieceCodes)
        ..remove('price_below_paid');
    });
  }

  /// What the package costs: the pieces' total, or a car's typed price.
  int? get _totalCents => _isCar
      ? (_waiting ? readPackagePrice(_price.text).cents : null)
      : _pieceEditor.totalCents;

  /// Money is asked about only when a new package is registered; an existing
  /// one takes payments in its own sheet.
  bool get _asksForMoney => _waiting && !_editing;

  /// Whether this save carries a payment: switched on, against a price.
  bool get _sendsPayment =>
      _asksForMoney && _moneyReceived && _totalCents != null;

  IntakePaymentDraft get _intakePayment => IntakePaymentDraft(
        amount: _payAmount.text,
        method: _payMethod,
        receivedByStaffId: _payReceivedBy ?? '',
        note: _payNote.text,
      );

  /// The money section back to its first state: the next box may be paid
  /// differently, or not yet, and by someone else.
  void _resetMoney() {
    _moneyReceived = false;
    _payAmount.clear();
    _payNote.clear();
    _payMethod = 'cash';
    _payReceivedBy = null;
  }

  void _switchMoneyReceived(bool on) {
    AppHaptics.selection();
    setState(() {
      _moneyReceived = on;
      _errors = {..._errors}..removeAll(_paymentCodes);
      // Most customers hand over the whole price: start there, editable.
      if (on && _payAmount.text.trim().isEmpty) {
        _payAmount.text = intakeAmountInput(_totalCents);
      }
    });
  }

  Future<void> _pickPayMethod() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.wpkMethod,
      selected: _payMethod,
      options: [
        for (final m in invoicePaymentMethods)
          LotOption(m, containerPaymentMethodLabel(l10n, m)),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() {
      _payMethod = picked;
      _errors = {..._errors}..remove('payment_method_invalid');
    });
  }

  Future<void> _pickPayReceiver() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.lotReceivedBy,
      selected: _payReceivedBy,
      options: receivedByOptions(l10n, [
        for (final member in widget.staff) LotOption(member.id, member.name),
      ]),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _payReceivedBy = picked;
      _errors = {..._errors}
        ..remove('received_by_required')
        ..remove('received_by_invalid');
    });
  }

  static const _paymentCodes = {
    'amount_required',
    'amount_too_large',
    'payment_exceeds_balance',
    'price_required',
    'payment_method_invalid',
    'received_by_required',
    'received_by_invalid',
  };

  /// The cars standing in the lot right now, joined to the open container
  /// already holding each - the same join the parked-car list draws its
  /// chip from, so "already on MSKU1234567" here and there agree.
  List<LotCarChoice> get _lotCars => lotCarChoices(
        widget.parkedCarRows,
        containerVinLinks(widget.lines, widget.containers),
      );

  /// Answering the question, or changing the answer. Everything the answer
  /// controls is cleared with it: a car picked under "Yes" must not linger
  /// as typed values under "No", and the other way round.
  void _answerInLot(bool? answer) {
    AppHaptics.selection();
    setState(() {
      _inLot = answer;
      _clearCarDraft();
    });
  }

  void _clearCarDraft() {
    final picked = _pickedCar;
    _pickedCar = null;
    _lotFilter.clear();
    _vin.clear();
    _make.clear();
    _model.clear();
    _year.clear();
    _vinHint = '';
    _decodedVin = '';
    _conflictName = '';
    _conflictWaiting = false;
    _errors = {..._errors}
      ..remove('vin_required')
      ..remove('vin_already_loaded');
    // The owner came with the pick; only what the pick wrote is taken back,
    // so a name typed by hand survives.
    if (picked != null) {
      if (_customer.text == picked.ownerName) _customer.clear();
      if (_phone.text == picked.ownerPhone) _phone.clear();
    }
  }

  /// A car chosen off the lot: the VIN, make, model and year are certain, and
  /// the parked car's owner is the customer unless one was already named.
  void _pickLotCar(LotCarChoice car) {
    final l10n = AppLocalizations.of(context)!;
    if (car.isTaken) {
      AppHaptics.refuse();
      return;
    }
    AppHaptics.commit();
    setState(() {
      _pickedCar = car;
      _vin.text = car.vin;
      _make.text = car.make;
      _model.text = car.model;
      _year.text = car.year;
      // Already filled from the lot's own record, so the decoder has nothing
      // to add; mark it decoded so an untouched VIN never triggers a lookup.
      _decodedVin = car.vin;
      _vinHint = l10n.ctrLotPicked;
      _conflictName = '';
      _errors = {..._errors}
        ..remove('vin_required')
        ..remove('vin_already_loaded');
      if (car.ownerName.isNotEmpty) {
        _owner = containerOwnerCustomer;
        if (_customer.text.trim().isEmpty) _customer.text = car.ownerName;
        if (_phone.text.trim().isEmpty && car.ownerPhone.isNotEmpty) {
          _phone.text = car.ownerPhone;
        }
        _errors = {..._errors}..remove('customer_name_required');
      }
      _suggestions = const [];
    });
  }

  void _clearError(String code) {
    if (_serverNote.isNotEmpty) setState(() => _serverNote = '');
    if (!_errors.contains(code)) return;
    setState(() => _errors = {..._errors}..remove(code));
  }

  void _applyCustomer(LotCustomer c) {
    setState(() {
      _customer.text = c.name;
      if (c.phone.isNotEmpty) _phone.text = c.phone;
      _suggestions = const [];
      _errors = {..._errors}..remove('customer_name_required');
    });
  }

  /// The VIN is the vehicle's identity, so typing one should end the typing:
  /// the business's own records first (they also carry whose car it is),
  /// then the decoder. Same order as the ledger's activity form.
  void _applyVin(String raw) {
    final l10n = AppLocalizations.of(context)!;
    var clean = normalizeVin(raw);
    if (clean.length > 17) clean = clean.substring(0, 17);
    if (clean != _vin.text) {
      _vin.value = TextEditingValue(
        text: clean,
        selection: TextSelection.collapsed(offset: clean.length),
      );
    }
    _clearError('vin_required');
    _clearError('vin_already_loaded');

    // Refused here, at the field, before the round trip; the server would
    // refuse the same VIN with the same code. A line being edited never
    // conflicts with itself.
    final existing = widget.existing;
    final holding = existing == null
        ? openContainerHoldingVin(
            containerLinesForVin(widget.lines, clean),
            ignoreContainerId: widget.container?.id ?? '',
          )
        : openContainerHoldingVin(
            containerLinesForVin(widget.lines, clean)
                .where((l) => l.id != existing.id)
                .toList(),
          );
    if (holding.isNotEmpty) {
      setState(() {
        // A package waiting for a container holds the VIN too, and there is
        // no box to name for it.
        _conflictWaiting = holding == containerWaitingHolder;
        _conflictName = _conflictWaiting
            ? ''
            : widget.containers
                    .where((c) => c.id == holding)
                    .firstOrNull
                    ?.displayName ??
                '';
        _errors = {..._errors, 'vin_already_loaded'};
      });
    }

    final known = lotFindKnownCar(clean, widget.knownCars);
    if (known != null && known.hasVehicle) {
      _applyKnownCar(known, l10n);
      return;
    }

    if (_vinHint.isNotEmpty) setState(() => _vinHint = '');
    if (isValidVin(clean) && clean != _decodedVin) _decodeVin(clean);
  }

  void _applyKnownCar(LotKnownCar known, AppLocalizations l10n) {
    setState(() {
      if (known.make.isNotEmpty) _make.text = known.make;
      if (known.model.isNotEmpty) _model.text = known.model;
      if (known.year.isNotEmpty) _year.text = known.year;
      // The car is certain; the customer is a suggestion, so it never
      // overwrites a name already typed.
      if (_customer.text.trim().isEmpty && known.customerName.isNotEmpty) {
        _customer.text = known.customerName;
      }
      if (_phone.text.trim().isEmpty && known.customerPhone.isNotEmpty) {
        _phone.text = known.customerPhone;
      }
      _vinHint = l10n.lotVinMatchedExisting;
    });
  }

  Future<void> _decodeVin(String vin) async {
    final l10n = AppLocalizations.of(context)!;
    setState(() {
      _vinBusy = true;
      _decodedVin = vin;
    });
    try {
      // Older than the cars kept in memory? Ask the business's own records
      // for this exact VIN before the decoder - they also know whose it is.
      final known = await KnownCarLookup.forBusiness(
        widget.businessId,
      ).findExact(vin);
      if (!mounted) return;
      if (known != null && known.hasVehicle) {
        if (_vin.text == vin) _applyKnownCar(known, l10n);
        return;
      }
      final decoded = await _vinDecoder.decode(vin);
      if (!mounted) return;
      setState(() {
        final make = (decoded.make ?? '').trim();
        final model = (decoded.model ?? '').trim();
        final year = (decoded.year ?? '').trim();
        if (make.isNotEmpty) _make.text = make;
        if (model.isNotEmpty) _model.text = model;
        if (year.isNotEmpty) _year.text = year;
        _vinHint = decoded.summary.isEmpty
            ? ''
            : l10n.vinDecodedVehicle(decoded.summary);
      });
      if (decoded.hasIdentity) AppHaptics.commit();
    } catch (_) {
      if (mounted) setState(() => _vinHint = '');
    } finally {
      if (mounted) setState(() => _vinBusy = false);
    }
  }

  Future<void> _scanVin() async {
    final vin = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const VinScannerScreen()),
    );
    if (vin == null || !mounted) return;
    _applyVin(vin);
  }

  ContainerLineDraft get _draft {
    final pieces = _isCar ? null : _pieceEditor.draftPieces;
    return ContainerLineDraft(
        // A load of pieces is named by what they make (barrels when they all
        // are, else other); the server works that out again from the pieces.
        kind: pieces == null
            ? _kind
            : piecesSummaryFields(normalizePieces(pieces)).kind,
        vinNumber: _vin.text,
        carMake: _make.text,
        carModel: _model.text,
        carYear: _year.text,
        pieces: pieces,
        pickupFeeCents: pieces == null ? null : _pieceEditor.pickupFeeForRequest,
        pickupFeeInvalid: pieces != null && _pieceEditor.pickupFeeInvalid,
        ownerKind: _owner,
        customerName: _customer.text,
        customerPhone: _phone.text,
        receiverName: _receiver.text,
        receiverPhone: _receiverPhone.text,
        customerPhone2: _owner == containerOwnerCustomer && !_senderIsReceiver
            ? _phone2.text
            : '',
        receiverPhone2: _receiverPhone2.text,
        notifyCustomer: _notifyCustomer,
        notifyReceiver: _notifyReceiver,
        senderIsReceiver:
            _owner == containerOwnerCustomer && _senderIsReceiver,
        // The package's own fields only when it is one: a line on a container
        // sends none of them, so editing it leaves its size and price alone.
        destinationCountryId: _waiting ? _destinationId : '',
        destinationCountryName: _waiting ? _destinationName : '',
        lengthIn: _waiting && _isCar ? _length.text : '',
        widthIn: _waiting && _isCar ? _width.text : '',
        heightIn: _waiting && _isCar ? _height.text : '',
        priceCents:
            _waiting && _isCar ? readPackagePrice(_price.text).cents : null,
        payOnArrival: _waiting && _payOnArrival,
        // Hidden for a sea package: nothing is sent, so an edit keeps
        // whatever the line already has.
        proof: _showsProof ? _proof.draft : null,
        shipMode: _waiting ? _shipMode : null,
      );
  }

  Future<void> _pickDestination() async {
    final picked = await pickContainerDestination(
      context,
      destinations: widget.destinations,
      selectedId: _destinationId,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _destinationId = picked.id;
      _destinationName = picked.name;
      _errors = {..._errors}..remove('package_destination_required');
    });
  }

  /// Where the receiver's phone picker opens: the package's own destination
  /// once chosen, else the box's (or the business's) country.
  String get _receiverCountry =>
      CallingCodeCatalog.countryCodeForReference(
        _destinationId,
        extra: widget.destinations,
      ) ??
      CallingCodeCatalog.countryCodeForReference(
        _destinationName,
        extra: widget.destinations,
      ) ??
      widget.receiverCountryCode;

  /// What a saved line reads as in the "added so far" tally.
  String _tallyLabel(AppLocalizations l10n, ContainerLineDraft d) {
    final what = d.usesPieces
        ? containerPiecesSummary(l10n, normalizePieces(d.pieces))
        : (d.kind == containerLineKindCar ? d.vinNumber.toUpperCase() : '');
    final whose = d.ownerKind == containerOwnerStock
        ? l10n.ctrStock
        : d.customerName.trim();
    final to = d.receiverName.trim();
    return '$what — $whose${to.isEmpty ? '' : ' → $to'}';
  }

  /// `andAnother` keeps the sheet open after the save with the same kind of
  /// cargo selected and the customer cleared, for the next customer's share.
  Future<void> _submit({
    bool andAnother = false,
    bool printLabel = false,
  }) async {
    final l10n = AppLocalizations.of(context)!;
    // A photo still on its way up is not a path yet: wait for it rather
    // than save the line without it.
    if (_proof.uploading) {
      AppHaptics.refuse();
      setState(() => _serverNote = l10n.proofPhotoUploading);
      return;
    }
    final draft = _draft;
    // An edited line saved before the receiver's name was required is only
    // asked for it when its people change (the server's rule).
    final errors = (_waiting
            ? validateWaitingPackage(draft, current: widget.existing)
            : validateContainerLine(draft, current: widget.existing))
        .toSet();
    // A price that was typed but cannot be read is its own refusal; the draft
    // only carries the cents it could read.
    if (_waiting && _isCar && readPackagePrice(_price.text).error != null) {
      errors.add('price_invalid');
    }
    // Money taken at the counter: the same checks a payment recorded later
    // gets, against this package's price (the pieces' total) with nothing
    // paid yet.
    if (_sendsPayment) {
      errors.addAll(intakePaymentErrors(
        _intakePayment,
        priceCents: draft.totalCents,
        staffIds: [for (final s in widget.staff) s.id],
      ));
    }
    if (_kind == containerLineKindCar && _errors.contains('vin_already_loaded')) {
      errors.add('vin_already_loaded');
    }
    // Photos required at drop-off (docs/AIR_PACKAGES.md §4.2): counter
    // lines that fly only, new or edited, as the server judges them.
    final photoRefusal = photoRequirementRefusal(
      widget.proofSettings,
      source: widget.existing?.source ?? 'counter',
      photoPaths: _proof.photoPaths,
      shipMode: _lineShipMode,
    );
    if (photoRefusal.isNotEmpty) errors.add(photoRefusal);
    if (errors.isNotEmpty) {
      AppHaptics.refuse();
      setState(() {
        _errors = errors;
        // Each piece then says its own problem, and keeps saying it (or
        // stops) as it is corrected.
        if (errors.any(_pieceCodes.contains)) _showPieceErrors = true;
      });
      return;
    }

    setState(() {
      _busy = true;
      _serverNote = '';
    });
    try {
      if (_waiting) {
        await _saveWaiting(draft, andAnother: andAnother, printLabel: printLabel);
        return;
      }
      final existing = widget.existing;
      if (existing != null) {
        // The same line, edited in place: its code and container stay.
        await FirebaseFunctions.instance
            .httpsCallable('updateContainerLine')
            .call<Object?>({
          'businessId': widget.businessId,
          'containerId': existing.containerId,
          'lineId': existing.id,
          'line': containerLineRecord(draft),
        });
        if (!mounted) return;
        AppHaptics.commit();
        widget.onLineAdded?.call();
        Navigator.of(context).pop(true);
        showSuccessSnackBar(context, l10n.ctrLineUpdated);
        return;
      }
      await FirebaseFunctions.instance
          .httpsCallable('addContainerLine')
          .call<Object?>({
        'businessId': widget.businessId,
        'containerId': widget.container!.id,
        'line': containerLineRecord(draft),
      });
      if (!mounted) return;
      AppHaptics.commit();
      widget.onLineAdded?.call();
      if (andAnother) {
        setState(() {
          _errors = {};
          _serverNote = '';
          _showPieceErrors = false;
          _addedThisSitting.add(_tallyLabel(l10n, draft));
          // The next customer's share of the same cargo: one piece of the
          // same kind and name, the people cleared.
          final first = _pieceEditor.rows.firstOrNull;
          _pieceEditor.reset(
            kind: first?.kind ?? _startPieceKind,
            description: first?.description.text ?? '',
          );
          _customer.clear();
          _phone.clear();
          _phone2.clear();
          _receiver.clear();
          _receiverPhone.clear();
          _receiverPhone2.clear();
          _notifyCustomer = true;
          _notifyReceiver = true;
          _senderIsReceiver = false;
          _suggestions = const [];
          _proof.reset();
        });
        return;
      }
      Navigator.of(context).pop(true);
      showSuccessSnackBar(context, l10n.ctrLineAdded);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      final refusal = parseContainerRefusal(error.details, error.message);
      // A proof refusal is read off the details itself (package_proof), so
      // it lands under its block whatever the shared code list knows.
      final proofCode = proofRefusalCode(error.details);
      final codes = {...refusal.codes, if (proofCode.isNotEmpty) proofCode};
      final fieldCodes = codes.where(_fieldCodes.contains).toSet();
      final rest = codes.where((c) => !_fieldCodes.contains(c));
      setState(() {
        _errors = fieldCodes;
        if (fieldCodes.any(_pieceCodes.contains)) _showPieceErrors = true;
        _conflictWaiting = refusal.conflictWaiting;
        if (refusal.conflictContainerId.isNotEmpty) {
          _conflictName = widget.containers
                  .where((c) => c.id == refusal.conflictContainerId)
                  .firstOrNull
                  ?.displayName ??
              '';
        }
        _serverNote = rest.isNotEmpty
            ? rest.map((c) => containerErrorText(l10n, c)).join(' ')
            : (fieldCodes.isEmpty
                ? (refusal.message.isNotEmpty
                    ? refusal.message
                    : l10n.lotCouldNotSave)
                : '');
      });
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _serverNote = l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Registers a package that waits for a container, or corrects one. The
  /// sheet closes with what was saved - or, on "add another", stays open on
  /// the same customer for the next box.
  Future<void> _saveWaiting(
    ContainerLineDraft draft, {
    required bool andAnother,
    required bool printLabel,
  }) async {
    final l10n = AppLocalizations.of(context)!;
    final existing = widget.existing;
    if (existing != null) {
      await widget.caller(
        'updateContainerLine',
        updateWaitingPackageRequest(widget.businessId, existing.id, draft),
      );
      // A car's price is audited and checked against what was paid, so it
      // goes through its own callable. The pieces carried their prices just
      // now: only pay on arrival is left, with the total they make.
      if (packagePriceChanged(existing, draft)) {
        await widget.caller(
          'setContainerLinePrice',
          setPackagePriceRequest(
            widget.businessId,
            existing.id,
            priceCents: draft.totalCents,
            payOnArrival: draft.payOnArrival,
          ),
        );
      }
      if (!mounted) return;
      AppHaptics.commit();
      widget.onLineAdded?.call();
      widget.onSaved?.call(existing.id);
      Navigator.of(context).pop(WaitingPackageSaved(
        lineId: existing.id,
        trackingCode: existing.trackingCode,
        edited: true,
        line: existing,
      ));
      showSuccessSnackBar(context, l10n.wpkUpdated);
      return;
    }
    final payment = _sendsPayment ? _intakePayment : null;
    final request = addWaitingPackageRequest(
      widget.businessId,
      draft,
      payment: payment,
    );
    final data = await widget.caller('addWaitingPackage', request);
    final map = data is Map ? data : const {};
    final lineId = (map['lineId'] ?? '').toString();
    final code = (map['trackingCode'] ?? '').toString();
    // What the server says is paid now; the amount sent when it did not say.
    final paidAnswer = map['paidCents'];
    final paidCents = paidAnswer is num && paidAnswer.isFinite
        ? paidAnswer.round()
        : (payment == null
            ? 0
            : (intakePaymentRecord(payment)['amountCents'] as int? ?? 0));
    final saved = WaitingPackageSaved(
      lineId: lineId,
      trackingCode: code,
      printLabel: printLabel,
      paidCents: paidCents,
      line: ContainerLine.fromMap(lineId, {
        for (final entry in request.entries)
          if (entry.key != 'payment') entry.key: entry.value,
        'containerId': '',
        'containerStatus': containerLineStatusWaiting,
        'trackingCode': code,
        'paidCents': paidCents,
      }),
    );
    if (!mounted) return;
    AppHaptics.commit();
    widget.onLineAdded?.call();
    if (lineId.isNotEmpty) {
      _savedIds.add(lineId);
      widget.onSaved?.call(lineId);
    }
    if (andAnother) {
      // The same sender's next package, for another receiver or country:
      // only the sender (name, phone, WhatsApp switch) stays; the receiver,
      // the destination, the pieces and the money start over.
      setState(() {
        _errors = {};
        _serverNote = '';
        _showPieceErrors = false;
        _addedThisSitting.add(
          '${_tallyLabel(l10n, draft)}'
          '${saved.trackingCode.isEmpty ? '' : ' (${saved.trackingCode})'}',
        );
        _pickedCar = null;
        _inLot = null;
        for (final c in [
          _vin, _make, _model, _year, _lotFilter,
          _length, _width, _height, _price, _receiver, _receiverPhone,
          _phone2, _receiverPhone2,
        ]) {
          c.clear();
        }
        _pieceEditor.reset(kind: _startPieceKind);
        _notifyReceiver = true;
        final start = widget.defaultDestination;
        _destinationId = start?.id ?? '';
        _destinationName = start?.name ?? '';
        _vinHint = '';
        _decodedVin = '';
        _conflictName = '';
        _conflictWaiting = false;
        _payOnArrival = false;
        _resetMoney();
        _proof.reset();
      });
      return;
    }
    Navigator.of(context).pop(saved);
    showSuccessSnackBar(
      context,
      saved.trackingCode.isEmpty
          ? l10n.wpkSavedNoCode
          : (saved.paidCents > 0
              ? l10n.wpkSavedWithPayment(
                  saved.trackingCode, formatLotCents(saved.paidCents))
              : l10n.wpkSaved(saved.trackingCode)),
    );
  }

  static const _fieldCodes = {
    'vin_required',
    'vin_already_loaded',
    'quantity_required',
    'description_required',
    'customer_name_required',
    'receiver_name_required',
    'customer_phone_invalid',
    'receiver_phone_invalid',
    'customer_phone2_invalid',
    'receiver_phone2_invalid',
    'package_destination_required',
    'size_invalid',
    'price_invalid',
    'price_below_paid',
    ..._paymentCodes,
    ..._pieceCodes,
    ..._proofCodes,
  };

  /// Proof refusals, each shown under its own block of the editor.
  static const _proofCodes = {
    'photo_invalid',
    'photo_required',
    'contents_invalid',
    'weight_invalid',
    'weight_kg_invalid',
    'declared_value_invalid',
  };

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String? errorFor(String code) => _errors.contains(code)
        ? (proofErrorText(l10n, code) ??
            containerErrorText(
              l10n,
              code,
              conflictName: _conflictName,
              conflictWaiting: _conflictWaiting,
            ))
        : null;
    final isCar = _isCar;
    // A car's fields (and whose it is) appear once the lot question is
    // answered: straight away under "No", after a pick under "Yes".
    final showCarFields =
        isCar && (_inLot == false || (_inLot == true && _pickedCar != null));
    final showOwner = !isCar || showCarFields;
    final registering = _waiting && showOwner && !_editing;

    return LotSheetShell(
      title: _waiting
          ? (_editing ? l10n.wpkEditPackage : l10n.wpkRegister)
          : (_editing
              ? l10n.ctrEditLine
              : (widget.container!.isAir ? l10n.airAddLine : l10n.ctrAddLine)),
      subtitle: _waiting
          ? (widget.airOnly
              ? l10n.wpkRegisterSubtitleAir
              : l10n.wpkRegisterSubtitle)
          : widget.container!.displayName,
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_serverNote.isNotEmpty) ...[
            _RefusalNote(text: _serverNote),
            const SizedBox(height: AppSpacing.sm),
          ],
          // How many pieces and what they come to, as they are typed.
          if (!isCar) PiecesTotalLine(controller: _pieceEditor),
          // A waiting package: register another for the same sender, save it
          // alone, or - first choice - save it and print a label per piece.
          if (registering) ...[
            LotSheetButton(
              key: const Key('line-save-and-another'),
              label: l10n.pcsSaveAndAnother,
              busy: _busy,
              busyLabel: l10n.ctrAdding,
              tone: LotTone.neutral,
              onTap: () => _submit(andAnother: true),
            ),
            const SizedBox(height: AppSpacing.sm),
            LotSheetButton(
              key: const Key('line-save'),
              label: l10n.pcsSaveOnly,
              busy: _busy,
              busyLabel: l10n.ctrAdding,
              tone: LotTone.neutral,
              onTap: _submit,
            ),
            const SizedBox(height: AppSpacing.sm),
            ListenableBuilder(
              listenable: _pieceEditor,
              builder: (context, _) => LotSheetButton(
                key: const Key('line-save-and-print'),
                label: l10n.pcsSaveAndPrint(isCar ? 1 : _pieceEditor.count),
                busy: _busy,
                busyLabel: l10n.ctrAdding,
                tone: LotTone.good,
                onTap: () => _submit(printLabel: true),
              ),
            ),
          ] else ...[
            // One line edited is saved and closed; "add another" is for
            // adding.
            if (!_waiting && showOwner && !isCar && !_editing) ...[
              LotSheetButton(
                key: const Key('line-save-and-another'),
                label: l10n.ctrSaveAndAnother,
                busy: _busy,
                busyLabel: l10n.ctrAdding,
                tone: LotTone.neutral,
                onTap: () => _submit(andAnother: true),
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
            LotSheetButton(
              key: Key(_editing ? 'line-save-edit' : 'line-save'),
              label: _editing
                  ? l10n.lotSave
                  : (_waiting
                      ? l10n.lotSave
                      : (_addedThisSitting.isEmpty
                          ? l10n.ctrAdd
                          : l10n.ctrAddAndClose)),
              busy: _busy,
              busyLabel: _editing ? l10n.lotSaving : l10n.ctrAdding,
              onTap: _submit,
            ),
          ],
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // "Ships by: Sea · Air" (docs/AIR_PACKAGES.md §7), at the top.
          if (_offersShipMode) ...[
            ShipModeChoice(
              value: _shipMode,
              enabled: !_busy,
              onChanged: (mode) => setState(() {
                _shipMode = mode;
                _serverNote = '';
                _errors = {..._errors}..removeAll(_proofCodes);
              }),
            ),
            const SizedBox(height: AppSpacing.lg),
          ],
          if (_editing && !_waiting) ...[
            Text(
              l10n.ctrEditLineNote,
              key: const Key('line-edit-note'),
              style: const TextStyle(
                fontSize: 12,
                height: 1.35,
                color: AppColors.muted,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (_asksKind) ...[
            Text(
              l10n.ctrKind,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.2,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            _KindChips(
              selected: _kind,
              onChanged: (k) => setState(() {
                _kind = k;
                _errors = {};
                _serverNote = '';
                _showPieceErrors = false;
                // The lot question belongs to a car; a new kind starts over.
                _inLot = null;
                _clearCarDraft();
              }),
            ),
          ],
          // A car is asked about before any VIN is: is it parked here?
          // Until that is answered nothing else is shown, and a "Yes" shows
          // the lot's cars until one is picked.
          if (isCar) ...[
            const SizedBox(height: AppSpacing.lg),
            _LotQuestion(
              answer: _inLot,
              onAnswer: _answerInLot,
            ),
          ],
          if (isCar && _inLot == true && _pickedCar == null) ...[
            const SizedBox(height: AppSpacing.md),
            _LotCarPicker(
              cars: _lotCars,
              filter: _lotFilter,
              onPick: _pickLotCar,
              onFilterChanged: (_) => setState(() {}),
              onEnterVinInstead: () => _answerInLot(false),
            ),
          ],
          if (isCar && showCarFields) ...[
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('line-vin'),
              controller: _vin,
              textCapitalization: TextCapitalization.characters,
              onChanged: _applyVin,
              decoration: InputDecoration(
                labelText: l10n.lotVin,
                helperText: _vinBusy
                    ? l10n.lotDecodingVin
                    : (_vinHint.isEmpty ? l10n.lotVinHint : _vinHint),
                helperStyle: _vinHint.isEmpty && !_vinBusy
                    ? null
                    : const TextStyle(
                        color: AppColors.sage,
                        fontWeight: FontWeight.w600,
                      ),
                helperMaxLines: 2,
                errorText: errorFor('vin_already_loaded') ?? errorFor('vin_required'),
                errorMaxLines: 3,
                suffixIcon: _vinBusy
                    ? const Padding(
                        padding: EdgeInsets.all(13),
                        child: SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      )
                    : IconButton(
                        icon: const Icon(Icons.document_scanner_outlined),
                        tooltip: l10n.scanVin,
                        onPressed: _scanVin,
                      ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextField(
                    controller: _make,
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(labelText: l10n.lotMake),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: TextField(
                    controller: _model,
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(labelText: l10n.lotModel),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                SizedBox(
                  width: 78,
                  child: TextField(
                    controller: _year,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: l10n.lotYearField),
                  ),
                ),
              ],
            ),
            if (_pickedCar != null) ...[
              const SizedBox(height: AppSpacing.sm),
              Align(
                alignment: Alignment.centerLeft,
                child: PressableScale(
                  scale: 0.96,
                  onTap: () {
                    AppHaptics.selection();
                    setState(_clearCarDraft);
                  },
                  child: Padding(
                    key: const Key('line-lot-pick-another'),
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Text(
                      l10n.ctrLotPickAnother,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.cobaltDeep,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
          // Anything but a car is the pieces handed over, each with what it
          // is, its size and its own price; the line's total is theirs.
          if (!isCar) ...[
            const SizedBox(height: AppSpacing.lg),
            PiecesEditor(
              controller: _pieceEditor,
              describe: (code) => containerErrorText(l10n, code),
              showErrors: _showPieceErrors,
              enabled: !_busy,
              // Every customer package carries its price
              // (docs/PACKAGE_PRICE_REQUIRED.md); stock and cars are exempt.
              requirePrices: _owner == containerOwnerCustomer,
              // "From the price list": the business's own route for this
              // package's country and ship mode, when it has priced one.
              priceRoute: _priceRoute,
              onPriceFilled: _onPriceFilled,
              error: errorFor('pieces_required') ??
                  errorFor('pieces_too_many') ??
                  _packagePriceRefusal(errorFor) ??
                  errorFor('price_below_paid'),
            ),
          ],
          if (_waiting && showOwner)
            WaitingPackageFields(
              destinationName: _destinationName,
              onPickDestination: _pickDestination,
              // A car's size and price are the line's own; pieces carry
              // theirs.
              showSizeAndPrice: isCar,
              length: _length,
              width: _width,
              height: _height,
              price: _price,
              payOnArrival: _payOnArrival,
              onPayOnArrival: (v) => setState(() => _payOnArrival = v),
              onEdited: () {
                if (_serverNote.isNotEmpty ||
                    _errors.any(const {
                      'size_invalid',
                      'price_invalid',
                      'price_below_paid',
                    }.contains)) {
                  setState(() {
                    _serverNote = '';
                    _errors = {..._errors}
                      ..remove('size_invalid')
                      ..remove('price_invalid')
                      ..remove('price_below_paid');
                  });
                }
              },
              destinationError: errorFor('package_destination_required'),
              sizeError: errorFor('size_invalid'),
              priceError:
                  errorFor('price_invalid') ?? errorFor('price_below_paid'),
            ),
          // Proof on the package (docs/AIR_PACKAGES.md §2): photos, what is
          // inside, weight and declared value - every line that flies, car
          // or pieces (§7: a sea package's form is the one it always was).
          if (showOwner && _showsProof) ...[
            const SizedBox(height: AppSpacing.lg),
            ProofFields(
              controller: _proof,
              photosRequired: photoRequirementRefusal(
                    widget.proofSettings,
                    source: widget.existing?.source ?? 'counter',
                    shipMode: _lineShipMode,
                  ).isNotEmpty,
              enabled: !_busy,
              onEdited: () {
                if (_serverNote.isNotEmpty ||
                    _errors.any(_proofCodes.contains)) {
                  setState(() {
                    _serverNote = '';
                    _errors = {..._errors}..removeAll(_proofCodes);
                  });
                }
              },
              photoError:
                  errorFor('photo_required') ?? errorFor('photo_invalid'),
              contentsError: errorFor('contents_invalid'),
              weightError:
                  errorFor('weight_invalid') ?? errorFor('weight_kg_invalid'),
              valueError: errorFor('declared_value_invalid'),
            ),
          ],
          if (_asksForMoney && showOwner)
            IntakePaymentFields(
              // Judged against the pieces' total, or a car's price.
              price: isCar ? _price : _pieceEditor,
              priceCents: () => _totalCents,
              received: _moneyReceived,
              onReceived: _switchMoneyReceived,
              amount: _payAmount,
              note: _payNote,
              methodLabel: containerPaymentMethodLabel(l10n, _payMethod),
              onPickMethod: _pickPayMethod,
              receiverName: receivedByName(
                l10n,
                _payReceivedBy,
                widget.staff
                        .where((s) => s.id == _payReceivedBy)
                        .firstOrNull
                        ?.name ??
                    '',
              ),
              onPickReceiver: _pickPayReceiver,
              enabled: !_busy,
              onEdited: () {
                if (_serverNote.isNotEmpty ||
                    _errors.any(_paymentCodes.contains)) {
                  setState(() {
                    _serverNote = '';
                    _errors = {..._errors}
                      ..remove('amount_required')
                      ..remove('amount_too_large')
                      ..remove('payment_exceeds_balance')
                      ..remove('price_required');
                  });
                }
              },
              amountError: errorFor('amount_required') ??
                  errorFor('amount_too_large') ??
                  errorFor('payment_exceeds_balance') ??
                  errorFor('price_required'),
              methodError: errorFor('payment_method_invalid'),
              receiverError: errorFor('received_by_required') ??
                  errorFor('received_by_invalid'),
            ),
          if (showOwner) ...[
            const SizedBox(height: AppSpacing.lg),
            Text(
              l10n.ctrOwner,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.2,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            // A package dropped off is always a customer's: stock is not
            // "dropped off", so there is nothing to choose.
            if (!_waiting)
              LotChoiceCard(
                title: l10n.ctrOwnerCustomer,
                note: l10n.ctrOwnerCustomerNote,
                selected: _owner == containerOwnerCustomer,
                onTap: () => setState(() => _owner = containerOwnerCustomer),
              ),
            if (_owner == containerOwnerCustomer)
              SenderIsReceiverBox(
                fieldKey: 'line-same-person',
                value: _senderIsReceiver,
                onChanged: (on) => setState(() {
                  // Either way the sender's own fields start empty.
                  _senderIsReceiver = on;
                  _customer.clear();
                  _phone.clear();
                  _notifyCustomer = true;
                  _suggestions = const [];
                  _errors = {..._errors}
                    ..remove('customer_name_required')
                    ..remove('customer_phone_invalid');
                }),
              ),
            if (_owner == containerOwnerCustomer && !_senderIsReceiver) ...[
              TextField(
                key: const Key('line-customer'),
                controller: _customer,
                textCapitalization: TextCapitalization.words,
                onChanged: (value) {
                  _clearError('customer_name_required');
                  setState(() => _suggestions =
                      matchLotCustomers(widget.customers, value).toList());
                },
                decoration: InputDecoration(
                  labelText: l10n.lotCustomer,
                  errorText: errorFor('customer_name_required'),
                ),
              ),
              // The lot's memory, offered inline rather than in a menu that
              // floats over the form and hides the field being typed into.
              if (_suggestions.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.sm),
                Text(
                  l10n.lotSavedCustomers,
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.muted,
                  ),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final c in _suggestions.take(4))
                      PressableScale(
                        scale: 0.95,
                        onTap: () => _applyCustomer(c),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.md, vertical: 7),
                          decoration: BoxDecoration(
                            color: AppColors.mist,
                            borderRadius:
                                BorderRadius.circular(AppSpacing.radiusSm),
                            border: Border.all(
                                color: AppColors.cobalt.withValues(alpha: 0.3)),
                          ),
                          child: Text(
                            c.name,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.cobaltDeep,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
              const SizedBox(height: AppSpacing.md),
              _ContactPhone(
                fieldKey: 'line-phone',
                controller: _phone,
                label: l10n.lotPhone,
                initialCountryCode: widget.customerCountryCode,
                errorText: errorFor('customer_phone_invalid'),
                notify: _notifyCustomer,
                onNotifyChanged: (v) => setState(() => _notifyCustomer = v),
                onChanged: () => _clearError('customer_phone_invalid'),
              ),
              const SizedBox(height: AppSpacing.md),
              _OtherPhone(
                fieldKey: 'line-phone2',
                controller: _phone2,
                initialCountryCode: widget.customerCountryCode,
                errorText: errorFor('customer_phone2_invalid'),
                onChanged: () => _clearError('customer_phone2_invalid'),
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
            if (!_waiting)
              LotChoiceCard(
                title: l10n.ctrOwnerStock,
                note: l10n.ctrOwnerStockNote,
                selected: _owner == containerOwnerStock,
                onTap: () => setState(() {
                  _owner = containerOwnerStock;
                  _errors = {..._errors}..remove('customer_name_required');
                }),
              ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('line-receiver'),
              controller: _receiver,
              textCapitalization: TextCapitalization.words,
              onChanged: (_) => _clearError('receiver_name_required'),
              decoration: InputDecoration(
                labelText: l10n.ctrReceiver,
                hintText: l10n.ctrReceiverHint,
                errorText: errorFor('receiver_name_required'),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            _ContactPhone(
              fieldKey: 'line-receiver-phone',
              controller: _receiverPhone,
              label: l10n.ctrReceiverPhone,
              initialCountryCode: _waiting ? _receiverCountry : widget.receiverCountryCode,
              errorText: errorFor('receiver_phone_invalid'),
              notify: _notifyReceiver,
              onNotifyChanged: (v) => setState(() => _notifyReceiver = v),
              onChanged: () => _clearError('receiver_phone_invalid'),
            ),
            const SizedBox(height: AppSpacing.md),
            _OtherPhone(
              fieldKey: 'line-receiver-phone2',
              controller: _receiverPhone2,
              initialCountryCode:
                  _waiting ? _receiverCountry : widget.receiverCountryCode,
              errorText: errorFor('receiver_phone2_invalid'),
              onChanged: () => _clearError('receiver_phone2_invalid'),
            ),
            if (!isCar && !_editing && !_waiting) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                l10n.ctrSplitHint,
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            ],
            if (_waiting && !_editing) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                widget.airOnly
                    ? l10n.wpkUpdatesNoticeAir
                    : l10n.wpkUpdatesNotice,
                key: const Key('wpk-no-notice'),
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
              const SizedBox(height: 4),
              Text(
                l10n.pcsAnotherHint,
                key: const Key('wpk-another-hint'),
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            ],
            if (_addedThisSitting.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                l10n.ctrAddedSoFar(_addedThisSitting.join('; ')),
                key: const Key('line-added-so-far'),
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.cobaltDeep,
                ),
              ),
            ],
            // WhatsApp could not reach someone on a package saved just now:
            // say so while the customer is still here (a corrected number
            // is sent the message by itself; or send it again as it is).
            if (_waiting)
              Builder(builder: (context) {
                final alerts = counterAlerts(
                  (widget.liveLines ?? () => widget.lines)(),
                  _savedIds,
                );
                if (alerts.isEmpty) return const SizedBox.shrink();
                return Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.sm),
                  child: CounterAlertsBox(
                    alerts: alerts,
                    businessId: widget.businessId,
                    send: widget.caller,
                  ),
                );
              }),
          ],
        ],
      ),
    );
  }
}

/// A contact's phone the way WhatsApp needs it: the country picked from the
/// calling-code catalogue rather than typed, a warning when the number still
/// has no country code, and whether this person hears about the shipment.
///
/// The warning and the switch listen to the controller themselves and sit
/// after the field, so a number the field rewrites into international form
/// as it mounts is read in its final shape.
/// "Other number (optional)": a second number for the sender or the receiver.
/// Saved and shown to staff only; it has no WhatsApp switch because nothing
/// is ever sent to it. Same field as the main phone.
class OtherPhoneField extends StatelessWidget {
  const OtherPhoneField({
    super.key,
    required this.fieldKey,
    required this.controller,
    required this.initialCountryCode,
    required this.onChanged,
    this.errorText,
  });

  final String fieldKey;
  final TextEditingController controller;
  final String initialCountryCode;
  final String? errorText;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return CountryPhoneField(
      fieldKey: Key(fieldKey),
      controller: controller,
      labelText: l10n.ctrOtherPhone,
      initialCountryCode: initialCountryCode,
      errorText: errorText,
      autofillHints: null,
      onChanged: (_) => onChanged(),
    );
  }
}

typedef _OtherPhone = OtherPhoneField;

class _ContactPhone extends StatelessWidget {
  const _ContactPhone({
    required this.fieldKey,
    required this.controller,
    required this.label,
    required this.initialCountryCode,
    required this.notify,
    required this.onNotifyChanged,
    required this.onChanged,
    this.errorText,
  });

  /// The field's key; the warning and the switch take it as a prefix.
  final String fieldKey;
  final TextEditingController controller;
  final String label;
  final String initialCountryCode;
  final String? errorText;
  final bool notify;
  final ValueChanged<bool> onNotifyChanged;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CountryPhoneField(
          fieldKey: Key(fieldKey),
          controller: controller,
          labelText: label,
          initialCountryCode: initialCountryCode,
          errorText: errorText,
          // Staff type someone else's number; offering their own is wrong.
          autofillHints: null,
          onChanged: (_) => onChanged(),
        ),
        ValueListenableBuilder<TextEditingValue>(
          valueListenable: controller,
          builder: (context, value, _) {
            final hasPhone = containerPhone(value.text).isNotEmpty;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (containerPhoneLacksCountryCode(value.text))
                  Padding(
                    key: Key('$fieldKey-country-warning'),
                    padding: const EdgeInsets.only(top: 6, left: 2),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(
                          Icons.warning_amber_rounded,
                          size: 16,
                          color: AppColors.warn,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            l10n.ctrPhoneNeedsCountryCode,
                            style: const TextStyle(
                              fontSize: 12,
                              height: 1.35,
                              fontWeight: FontWeight.w600,
                              color: AppColors.warn,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                SwitchListTile.adaptive(
                  key: Key('$fieldKey-notify'),
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: hasPhone && notify,
                  onChanged: hasPhone ? onNotifyChanged : null,
                  title: Text(
                    l10n.ctrNotifyToggle,
                    style: const TextStyle(
                      fontSize: 13,
                      height: 1.3,
                      color: AppColors.ink,
                    ),
                  ),
                  subtitle: hasPhone
                      ? null
                      : Text(
                          l10n.ctrNotifyNeedsPhone,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.muted,
                          ),
                        ),
                ),
              ],
            );
          },
        ),
      ],
    );
  }
}

/// "Sender is the receiver" (owner, 2026-10-21): off by default; ticked, the
/// form hides the sender's fields and the server stores the receiver as the
/// sender too. The add/edit line sheet (containers and waiting packages) and
/// the contacts sheet use this one box.
class SenderIsReceiverBox extends StatelessWidget {
  const SenderIsReceiverBox({
    super.key,
    required this.fieldKey,
    required this.value,
    required this.onChanged,
  });

  final String fieldKey;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return CheckboxListTile(
      key: Key(fieldKey),
      contentPadding: EdgeInsets.zero,
      dense: true,
      controlAffinity: ListTileControlAffinity.leading,
      value: value,
      onChanged: (v) => onChanged(v ?? false),
      title: Text(
        l10n.ctrSenderIsReceiver,
        style: const TextStyle(
          fontSize: 13,
          height: 1.3,
          fontWeight: FontWeight.w600,
          color: AppColors.ink,
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Correcting a line's contacts.
// ---------------------------------------------------------------------------

/// Who a line belongs to, who collects it, and whether each hears about the
/// shipment - correctable in every container state, unlike the rest of the
/// line, because a wrong number matters most once the box has sailed.
class _LineContactsSheet extends StatefulWidget {
  const _LineContactsSheet({
    required this.businessId,
    required this.line,
    required this.customerCountryCode,
    required this.receiverCountryCode,
  });

  final String businessId;
  final ContainerLine line;
  final String customerCountryCode;
  final String receiverCountryCode;

  @override
  State<_LineContactsSheet> createState() => _LineContactsSheetState();
}

class _LineContactsSheetState extends State<_LineContactsSheet> {
  // With "Sender is the receiver" the sender fields are the receiver's
  // copies: hidden, and blank again if the box is unticked.
  late final _start = ContainerLineContactsDraft.fromLine(widget.line);
  late final _customer = TextEditingController(text: _start.customerName);
  late final _phone = TextEditingController(text: _start.customerPhone);
  late final _receiver = TextEditingController(text: widget.line.receiverName);
  late final _receiverPhone =
      TextEditingController(text: widget.line.receiverPhone);
  late final _phone2 = TextEditingController(text: _start.customerPhone2);
  late final _receiverPhone2 =
      TextEditingController(text: widget.line.receiverPhone2);

  /// A switch that was turned off stays off; a person who had no number yet
  /// starts switched on, as on a new line.
  late bool _notifyCustomer = _start.customerPhone.isEmpty || _start.notifyCustomer;
  late bool _notifyReceiver =
      widget.line.receiverPhone.isEmpty || widget.line.notifyReceiver;
  late bool _senderIsReceiver = _start.senderIsReceiver;

  bool _busy = false;
  Set<String> _errors = {};
  String _serverNote = '';

  bool get _customerLine => !widget.line.isStock;

  @override
  void dispose() {
    for (final c in [
      _customer, _phone, _receiver, _receiverPhone, _phone2, _receiverPhone2,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  void _clearError(String code) {
    if (_serverNote.isNotEmpty) setState(() => _serverNote = '');
    if (!_errors.contains(code)) return;
    setState(() => _errors = {..._errors}..remove(code));
  }

  ContainerLineContactsDraft get _draft => ContainerLineContactsDraft(
        customerName: _customer.text,
        customerPhone: _phone.text,
        receiverName: _receiver.text,
        receiverPhone: _receiverPhone.text,
        customerPhone2: _customerLine && !_senderIsReceiver ? _phone2.text : '',
        receiverPhone2: _receiverPhone2.text,
        notifyCustomer: _notifyCustomer,
        notifyReceiver: _notifyReceiver,
        senderIsReceiver: _customerLine && _senderIsReceiver,
      );

  static const _fieldCodes = {
    'customer_name_required',
    'receiver_name_required',
    'customer_phone_invalid',
    'receiver_phone_invalid',
    'customer_phone2_invalid',
    'receiver_phone2_invalid',
  };

  Future<void> _submit() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final draft = _draft;
    final errors = validateContainerLineContacts(draft, widget.line);
    if (errors.isNotEmpty) {
      AppHaptics.refuse();
      setState(() => _errors = errors.toSet());
      return;
    }
    setState(() {
      _busy = true;
      _serverNote = '';
    });
    try {
      await FirebaseFunctions.instance
          .httpsCallable('updateContainerLineContacts')
          .call<Object?>({
        'businessId': widget.businessId,
        'lineId': widget.line.id,
        'contacts': containerLineContactsUpdate(draft, widget.line),
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      final refusal = parseContainerRefusal(error.details, error.message);
      final fieldCodes = refusal.codes.where(_fieldCodes.contains).toSet();
      final rest = refusal.codes.where((c) => !_fieldCodes.contains(c));
      setState(() {
        _errors = fieldCodes;
        _serverNote = rest.isNotEmpty
            ? rest.map((c) => containerErrorText(l10n, c)).join(' ')
            : (fieldCodes.isEmpty
                ? (refusal.message.isNotEmpty
                    ? refusal.message
                    : l10n.lotCouldNotSave)
                : '');
      });
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _serverNote = l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String? errorFor(String code) =>
        _errors.contains(code) ? containerErrorText(l10n, code) : null;

    return LotSheetShell(
      title: l10n.ctrEditContacts,
      subtitle: containerLineTitle(l10n, widget.line),
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_serverNote.isNotEmpty) ...[
            _RefusalNote(text: _serverNote),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            key: const Key('contacts-save'),
            label: l10n.lotSave,
            busy: _busy,
            busyLabel: l10n.lotSaving,
            onTap: _submit,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.ctrEditContactsNote,
            style: const TextStyle(
              fontSize: 12,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
          if (_customerLine) ...[
            const SizedBox(height: AppSpacing.sm),
            SenderIsReceiverBox(
              fieldKey: 'contacts-same-person',
              value: _senderIsReceiver,
              onChanged: (on) => setState(() {
                // Either way the sender's own fields start empty.
                _senderIsReceiver = on;
                _customer.clear();
                _phone.clear();
                _phone2.clear();
                _notifyCustomer = true;
                _errors = {..._errors}
                  ..remove('customer_name_required')
                  ..remove('customer_phone_invalid')
                  ..remove('customer_phone2_invalid');
              }),
            ),
          ],
          if (_customerLine && !_senderIsReceiver) ...[
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('contacts-customer'),
              controller: _customer,
              textCapitalization: TextCapitalization.words,
              onChanged: (_) => _clearError('customer_name_required'),
              decoration: InputDecoration(
                labelText: l10n.lotCustomer,
                errorText: errorFor('customer_name_required'),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            _ContactPhone(
              fieldKey: 'contacts-phone',
              controller: _phone,
              label: l10n.lotPhone,
              initialCountryCode: widget.customerCountryCode,
              errorText: errorFor('customer_phone_invalid'),
              notify: _notifyCustomer,
              onNotifyChanged: (v) => setState(() => _notifyCustomer = v),
              onChanged: () => _clearError('customer_phone_invalid'),
            ),
            const SizedBox(height: AppSpacing.md),
            _OtherPhone(
              fieldKey: 'contacts-phone2',
              controller: _phone2,
              initialCountryCode: widget.customerCountryCode,
              errorText: errorFor('customer_phone2_invalid'),
              onChanged: () => _clearError('customer_phone2_invalid'),
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('contacts-receiver'),
            controller: _receiver,
            textCapitalization: TextCapitalization.words,
            onChanged: (_) => _clearError('receiver_name_required'),
            decoration: InputDecoration(
              labelText: l10n.ctrReceiver,
              hintText: l10n.ctrReceiverHint,
              errorText: errorFor('receiver_name_required'),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          _ContactPhone(
            fieldKey: 'contacts-receiver-phone',
            controller: _receiverPhone,
            label: l10n.ctrReceiverPhone,
            initialCountryCode: widget.receiverCountryCode,
            errorText: errorFor('receiver_phone_invalid'),
            notify: _notifyReceiver,
            onNotifyChanged: (v) => setState(() => _notifyReceiver = v),
            onChanged: () => _clearError('receiver_phone_invalid'),
          ),
          const SizedBox(height: AppSpacing.md),
          _OtherPhone(
            fieldKey: 'contacts-receiver-phone2',
            controller: _receiverPhone2,
            initialCountryCode: widget.receiverCountryCode,
            errorText: errorFor('receiver_phone2_invalid'),
            onChanged: () => _clearError('receiver_phone2_invalid'),
          ),
        ],
      ),
    );
  }
}

/// "Is this car parked in your lot?" Two cards until answered; once
/// answered, the question folds to one line with the answer and a way back,
/// so the fields below keep the room.
class _LotQuestion extends StatelessWidget {
  const _LotQuestion({required this.answer, required this.onAnswer});

  final bool? answer;
  final ValueChanged<bool?> onAnswer;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final title = Text(
      l10n.ctrLotQuestion,
      style: const TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.2,
        color: AppColors.ink,
      ),
    );
    if (answer == null) {
      return Column(
        key: const Key('line-lot-question'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          title,
          const SizedBox(height: AppSpacing.sm),
          LotChoiceCard(
            key: const Key('line-lot-yes'),
            title: l10n.ctrLotYes,
            note: l10n.ctrLotYesNote,
            selected: false,
            onTap: () => onAnswer(true),
          ),
          LotChoiceCard(
            key: const Key('line-lot-no'),
            title: l10n.ctrLotNo,
            note: l10n.ctrLotNoNote,
            selected: false,
            onTap: () => onAnswer(false),
          ),
        ],
      );
    }
    return Row(
      key: const Key('line-lot-answered'),
      children: [
        Expanded(child: title),
        const SizedBox(width: AppSpacing.sm),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(
            color: AppColors.mist,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            border: Border.all(color: AppColors.cobalt.withValues(alpha: 0.3)),
          ),
          child: Text(
            answer! ? l10n.ctrLotYes : l10n.ctrLotNo,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: AppColors.cobaltDeep,
            ),
          ),
        ),
        const SizedBox(width: AppSpacing.sm),
        PressableScale(
          scale: 0.96,
          onTap: () => onAnswer(null),
          child: Padding(
            key: const Key('line-lot-change'),
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
            child: Text(
              l10n.ctrLotChange,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.cobaltDeep,
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// The cars in the lot, one tap each. A car already on an open container is
/// listed but greyed and says which box has it. Nothing parked, or nothing
/// matching the filter, says so and offers the VIN route instead.
class _LotCarPicker extends StatelessWidget {
  const _LotCarPicker({
    required this.cars,
    required this.filter,
    required this.onPick,
    required this.onFilterChanged,
    required this.onEnterVinInstead,
  });

  final List<LotCarChoice> cars;
  final TextEditingController filter;
  final ValueChanged<LotCarChoice> onPick;
  final ValueChanged<String> onFilterChanged;
  final VoidCallback onEnterVinInstead;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final shown = filterLotCarChoices(cars, filter.text);
    final sectionTitle = Text(
      l10n.ctrLotPickTitle,
      style: const TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.2,
        color: AppColors.ink,
      ),
    );
    final switchToVin = Align(
      alignment: Alignment.centerLeft,
      child: PressableScale(
        scale: 0.96,
        onTap: onEnterVinInstead,
        child: Padding(
          key: const Key('line-lot-enter-vin'),
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Text(
            l10n.ctrLotEnterVinInstead,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.cobaltDeep,
            ),
          ),
        ),
      ),
    );

    if (cars.isEmpty) {
      return Column(
        key: const Key('line-lot-empty'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: AppColors.parchment,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              border: Border.all(color: AppColors.rule),
            ),
            child: Text(
              l10n.ctrLotNoCars,
              style: const TextStyle(
                fontSize: 13,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          switchToVin,
        ],
      );
    }

    return Column(
      key: const Key('line-lot-picker'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        sectionTitle,
        const SizedBox(height: AppSpacing.sm),
        TextField(
          key: const Key('line-lot-filter'),
          controller: filter,
          textCapitalization: TextCapitalization.characters,
          onChanged: onFilterChanged,
          decoration: InputDecoration(
            hintText: l10n.ctrLotFilterHint,
            prefixIcon: const Icon(Icons.search, size: 20),
            isDense: true,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        if (shown.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
            child: Text(
              l10n.ctrLotNoMatch,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
        for (final car in shown)
          _LotCarRow(
            key: ValueKey('lot-car-${car.id}'),
            car: car,
            onTap: () => onPick(car),
          ),
        const SizedBox(height: AppSpacing.xs),
        switchToVin,
      ],
    );
  }
}

class _LotCarRow extends StatelessWidget {
  const _LotCarRow({super.key, required this.car, required this.onTap});

  final LotCarChoice car;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final taken = car.isTaken;
    final ink = taken ? AppColors.muted : AppColors.ink;
    final vehicle =
        car.vehicleLabel.isEmpty ? l10n.ctrLotCarUnknown : car.vehicleLabel;
    return PressableScale(
      onTap: taken ? null : onTap,
      scale: 0.99,
      child: Opacity(
        opacity: taken ? 0.55 : 1,
        child: Container(
          margin: const EdgeInsets.only(bottom: AppSpacing.sm),
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            color: AppColors.parchment,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            border: Border.all(color: AppColors.rule),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                taken ? Icons.lock_outline : Icons.directions_car_outlined,
                size: 18,
                color: taken ? AppColors.muted : AppColors.cobalt,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      vehicle,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: ink,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      car.ownerName.isEmpty
                          ? car.vin
                          : '${car.vin} · ${car.ownerName}',
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.35,
                        color: AppColors.muted,
                      ),
                    ),
                    if (taken) ...[
                      const SizedBox(height: 4),
                      Text(
                        l10n.ctrLotTaken(car.onContainer!.containerName),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.errorRed,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A car, or a load of pieces (barrels, boxes, anything else - each piece
/// says which in the pieces editor).
class _KindChips extends StatelessWidget {
  const _KindChips({required this.selected, required this.onChanged});

  final String selected;
  final ValueChanged<String> onChanged;

  static const _kinds = [
    containerLineKindCar,
    _LineFormSheetState._kindPieces,
  ];

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Row(
      children: [
        for (final kind in _kinds) ...[
          Expanded(
            child: PressableScale(
              key: Key('line-kind-$kind'),
              scale: 0.96,
              onTap: () {
                AppHaptics.selection();
                onChanged(kind);
              },
              child: AnimatedContainer(
                duration: AppMotion.press,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: kind == selected ? AppColors.mist : AppColors.parchment,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                  border: Border.all(
                    color: kind == selected ? AppColors.cobalt : AppColors.rule,
                    width: kind == selected ? 1.5 : 1,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      kind == containerLineKindCar
                          ? containerKindIcon(kind)
                          : Icons.inventory_2_outlined,
                      size: 16,
                      color: kind == selected
                          ? AppColors.cobaltDeep
                          : AppColors.muted,
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        kind == containerLineKindCar
                            ? l10n.ctrKindCar
                            : l10n.pcsKindPieces,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: kind == selected
                              ? AppColors.cobaltDeep
                              : AppColors.muted,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (kind != _kinds.last) const SizedBox(width: AppSpacing.sm),
        ],
      ],
    );
  }
}

/// Carrier tracking could not tell the shipping line from the number: asked
/// for on the container and in its form until one is chosen.
class _CarrierNeededNote extends StatelessWidget {
  const _CarrierNeededNote({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('container-carrier-needed'),
      width: double.infinity,
      padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.warn.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.warn.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.directions_boat_outlined,
              size: 16, color: AppColors.warn),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.35,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A refusal that belongs to no one field, said above the button that was
/// pressed rather than in a snackbar at the far end of the screen.
class _RefusalNote extends StatelessWidget {
  const _RefusalNote({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('container-refusal'),
      padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.errorRed.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.errorRed.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline, size: 16, color: AppColors.errorRed),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.35,
                color: AppColors.errorRed,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// [_RefusalNote] for the waiting-package sheets, which live in their own
/// files and say a refusal the same way.
class ContainerRefusalNote extends StatelessWidget {
  const ContainerRefusalNote({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) => _RefusalNote(text: text);
}

// ---------------------------------------------------------------------------
// Shared bits: the state pill, kinds, counts, and the refusal vocabulary.
// ---------------------------------------------------------------------------

/// A container's state as a small coloured pill: loading, shipped, arrived.
/// Shared with the package view so a state reads the same everywhere.
class ContainerStatusPill extends StatelessWidget {
  const ContainerStatusPill({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final color = switch (status) {
      containerStatusShipped => AppColors.cobalt,
      containerStatusArrived => AppColors.sage,
      containerLineStatusWaiting => AppColors.muted,
      _ => AppColors.warn,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(
        _statusLabel(l10n, status),
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.3,
          color: color,
        ),
      ),
    );
  }
}

String _statusLabel(AppLocalizations l10n, String status) => switch (status) {
      containerStatusShipped => l10n.ctrStatusShipped,
      containerStatusArrived => l10n.ctrStatusArrived,
      containerLineStatusWaiting => l10n.ctrStatusWaiting,
      _ => l10n.ctrStatusLoading,
    };

/// The icon for a line's kind: car, barrels, or anything else.
IconData containerKindIcon(String kind) => switch (kind) {
      containerLineKindCar => Icons.directions_car_outlined,
      containerLineKindBarrels => Icons.oil_barrel_outlined,
      _ => Icons.category_outlined,
    };

/// A line's kind in words: car, barrels, other.
String containerKindLabel(AppLocalizations l10n, String kind) => switch (kind) {
      containerLineKindCar => l10n.ctrKindCar,
      containerLineKindBarrels => l10n.ctrKindBarrels,
      _ => l10n.ctrKindOther,
    };

/// What a line is, in one phrase: "2019 Toyota Camry", "3 barrels",
/// "2 barrels, 1 box".
String containerLineTitle(AppLocalizations l10n, ContainerLine line) {
  if (line.isCar) return line.vehicleLabel;
  if (line.hasPieces) return containerPiecesSummary(l10n, line.allPieces);
  if (line.isBarrels) return l10n.ctrBarrelsCount(line.quantity);
  return line.quantity > 1
      ? '${line.description} ${l10n.ctrTimes(line.quantity)}'
      : line.description;
}

/// "2 barrels, 1 box", "2 × TV", "TV" - pieces in the app's own words, the
/// same shape as the server's `pieceSummaryText` (which writes WhatsApp and
/// the History): items that all say the same thing are named, a mix of
/// items is counted.
String containerPiecesSummary(AppLocalizations l10n, List<LinePiece> pieces) {
  int count(String kind) => pieces.where((p) => p.kind == kind).length;
  final parts = <String>[];
  final cars = count(carPieceKind);
  if (cars > 0) parts.add(l10n.ctrCarsCount(cars));
  final barrels = count(pieceKind.barrel);
  if (barrels > 0) parts.add(l10n.ctrBarrelsCount(barrels));
  final boxes = count(pieceKind.box);
  if (boxes > 0) parts.add(l10n.pcsBoxesCount(boxes));
  final items = [
    for (final p in pieces)
      if (p.kind == pieceKind.other) p,
  ];
  // Each kind of item named (owner, 2026-11-27), at most 4; the rest and
  // any without a description counted.
  final counts = <String, int>{};
  var rest = 0;
  for (final p in items) {
    final name = p.description.trim();
    if (name.isEmpty) {
      rest += 1;
    } else {
      counts[name] = (counts[name] ?? 0) + 1;
    }
  }
  final named = counts.entries.toList();
  for (final e in named.take(4)) {
    parts.add(e.value == 1 ? e.key : '${e.key} ${l10n.ctrTimes(e.value)}');
  }
  rest += named.skip(4).fold<int>(0, (s, e) => s + e.value);
  if (rest > 0) {
    parts.add(
      named.isEmpty ? l10n.pcsItemsCount(rest) : l10n.ctrOtherCount(rest),
    );
  }
  return parts.join(', ');
}

/// "2 cars · 14 barrels · 1 other item", leaving out what there is none of.
String _countsText(AppLocalizations l10n, int cars, int barrels, int other) {
  return [
    if (cars > 0) l10n.ctrCarsCount(cars),
    if (barrels > 0) l10n.ctrBarrelsCount(barrels),
    if (other > 0) l10n.ctrOtherCount(other),
  ].join(' · ');
}

/// One vocabulary of refusals, whether the screen refused locally or the
/// server did: both speak the codes in `functions/container_manifest.js`.
String containerErrorText(
  AppLocalizations l10n,
  String code, {
  String conflictName = '',
  bool conflictWaiting = false,
}) {
  return switch (code) {
    shipDayInvalid => l10n.ctrShipDayInvalid,
    shipDayFuture => l10n.ctrShipDayFuture,
    shipDayTooEarly => l10n.ctrShipDayTooEarly,
    shipDayNotShipped => l10n.ctrShipDayNotShipped,
    mattressCountInvalid => l10n.ctrMattressCountInvalid,
    'container_label_required' => l10n.ctrErrLabelRequired,
    'container_number_invalid' => l10n.ctrErrNumberInvalid,
    'planned_departure_invalid' => l10n.pplErrPlannedDeparture,
    'container_status_invalid' => l10n.ctrErrStatusInvalid,
    'container_transition_invalid' => l10n.ctrErrTransitionInvalid,
    'destination_required' => l10n.ctrErrDestinationRequired,
    'container_empty' => l10n.ctrErrEmpty,
    'container_locked' => l10n.ctrErrLocked,
    'container_has_lines' => l10n.ctrErrHasLines,
    'container_undo_not_shipped' => l10n.ctrErrUndoNotShipped,
    'container_undo_has_cars' => l10n.ctrErrUndoHasCars,
    'container_undo_owner_only' => l10n.ctrErrUndoOwnerOnly,
    'container_not_found' => l10n.ctrErrNotFound,
    'line_not_found' => l10n.ctrErrLineNotFound,
    'line_kind_invalid' => l10n.ctrErrLineKind,
    'vin_required' => l10n.lotErrVin,
    'quantity_required' => l10n.ctrErrQuantity,
    'description_required' => l10n.ctrErrDescription,
    'owner_kind_invalid' => l10n.ctrErrOwnerKind,
    'customer_name_required' => l10n.lotErrCustomerName,
    'receiver_name_required' => l10n.ctrErrReceiverName,
    'customer_phone_invalid' => l10n.ctrErrCustomerPhoneInvalid,
    'receiver_phone_invalid' => l10n.ctrErrReceiverPhoneInvalid,
    'customer_phone2_invalid' => l10n.ctrErrCustomerPhone2Invalid,
    'receiver_phone2_invalid' => l10n.ctrErrReceiverPhone2Invalid,
    'vin_already_loaded' => conflictWaiting
        ? l10n.ctrErrVinAlreadyWaiting
        : conflictName.isEmpty
            ? l10n.ctrErrVinAlreadyLoaded
            : l10n.ctrErrVinAlreadyLoadedIn(conflictName),
    'vin_already_waiting' => l10n.ctrErrVinAlreadyWaiting,
    'move_target_not_loading' => l10n.ctrErrMoveTarget,
    // Waiting packages: copy in lib/l10n (wpkErr*), the server's own words.
    'package_destination_required' => l10n.wpkErrDestinationRequired,
    'destination_mismatch' => l10n.wpkErrDestinationMismatch,
    'container_destination_required' => l10n.wpkErrContainerDestinationRequired,
    'size_invalid' => l10n.wpkErrSizeInvalid,
    'line_not_waiting' => l10n.wpkErrLineNotWaiting,
    'line_is_waiting' => l10n.wpkErrLineIsWaiting,
    'line_not_in_container' => l10n.wpkErrLineNotInContainer,
    'line_ids_invalid' => l10n.wpkErrLineIdsInvalid,
    'line_has_payments' => l10n.wpkErrLineHasPayments,
    'price_invalid' => l10n.wpkErrPriceInvalid,
    'price_below_paid' => l10n.wpkErrPriceBelowPaid,
    'price_below_pickup_fee' => l10n.wpkErrPriceBelowPickupFee,
    'pickup_fee_invalid' => l10n.prqErrPickupFee,
    'price_required' => l10n.wpkErrPriceRequired,
    'amount_required' => l10n.wpkErrAmountRequired,
    'amount_too_large' => l10n.wpkErrAmountTooLarge,
    'payment_method_invalid' => l10n.wpkErrMethodInvalid,
    'received_by_required' => l10n.wpkErrReceivedByRequired,
    'received_by_invalid' => l10n.wpkErrReceivedByInvalid,
    'payment_exceeds_balance' => l10n.wpkErrExceedsBalance,
    'payment_not_found' => l10n.wpkErrPaymentNotFound,
    'payment_already_reverted' => l10n.wpkErrPaymentReverted,
    'carrier_invalid' => l10n.ctrErrCarrierInvalid,
    'air_waybill_invalid' => l10n.airErrWaybill,
    // "Ships by" (docs/AIR_PACKAGES.md §7).
    'ship_mode_mismatch' => l10n.wpkErrShipModeMismatch,
    'ship_mode_mismatch_air' => l10n.wpkErrShipModeMismatchAir,
    'ship_mode_locked' => l10n.wpkErrShipModeLocked,
    'ship_mode_invalid' => l10n.wpkErrShipModeInvalid,
    'sender_problem' => l10n.proofProblemBanner,
    // Pieces on lines: copy in lib/l10n (pcsErr*), the server's own words.
    'pieces_required' => l10n.pcsErrPiecesRequired,
    'pieces_too_many' => l10n.pcsErrPiecesTooMany,
    'piece_kind_invalid' => l10n.pcsErrKindInvalid,
    'piece_description_required' => l10n.pcsErrDescriptionRequired,
    'piece_description_too_long' => l10n.pcsErrDescriptionTooLong,
    'piece_size_invalid' => l10n.pcsErrSizeInvalid,
    'piece_price_invalid' => l10n.pcsErrPriceInvalid,
    'piece_price_required' => l10n.pcsErrPriceRequired,
    'package_price_required' => l10n.pcsErrPackagePriceRequired,
    'piece_count_invalid' => l10n.pcsErrCountInvalid,
    'line_has_parts' => l10n.pcsErrLineHasParts,
    // Scan to load: the loading screen's words (ldgErr*).
    'load_action_invalid' => l10n.ldgErrAction,
    'scan_code_invalid' => l10n.ldgErrCodeInvalid,
    'scan_id_invalid' => l10n.ldgErrScanId,
    'scan_line_not_found' => l10n.ldgErrNotFound,
    'line_delivered' => l10n.ldgErrDelivered,
    'line_in_other_container' => l10n.ldgErrInAnotherContainer,
    _ => l10n.lotCouldNotSave,
  };
}

/// What to say for a refusal the server sent back: its codes in our words,
/// naming the conflicting container when it named one; the server's own
/// message when it spoke no code we know.
String containerRefusalText(
  AppLocalizations l10n,
  FirebaseFunctionsException error, {
  Map<String, ShippingContainer> containers = const {},
}) {
  final refusal = parseContainerRefusal(error.details, error.message);
  if (refusal.isEmpty) {
    return refusal.message.isNotEmpty ? refusal.message : l10n.lotCouldNotSave;
  }
  final conflict = containers[refusal.conflictContainerId]?.displayName ?? '';
  return refusal.codes
      .map((c) => containerErrorText(
            l10n,
            c,
            conflictName: conflict,
            conflictWaiting: refusal.conflictWaiting,
          ))
      .join(' ');
}

// ---------------------------------------------------------------------------
// Shared with the package view: where phone pickers start, correcting a
// line's contacts, and printing labels. One implementation, opened from the
// container detail and from a scanned package alike.
// ---------------------------------------------------------------------------

/// Where a customer's phone picker starts: the business's own country,
/// else the United States.
String containerCustomerCountryCode(String businessCountryCode) =>
    businessCountryCode.isNotEmpty ? businessCountryCode : 'US';

/// Where a receiver's phone picker starts: the country the box is going
/// to. The destination is stored as a catalogue or business destination
/// id, so it is resolved through the calling-code catalogue; the name is
/// the fallback for older boxes.
String containerReceiverCountryCode(
  ShippingContainer? container, {
  List<DestinationCountry> destinations = const [],
  String businessCountryCode = '',
}) =>
    (container == null
        ? null
        : CallingCodeCatalog.countryCodeForReference(
              container.destinationCountryId,
              extra: destinations,
            ) ??
            CallingCodeCatalog.countryCodeForReference(
              container.destinationCountryName,
              extra: destinations,
            )) ??
    containerCustomerCountryCode(businessCountryCode);

/// Picks the country a container or a waiting package is going to: the
/// business's own destinations first, then every other country, so a business
/// that lists none under Services & coverage still has the whole world to
/// choose from, never an empty sheet. Null when dismissed.
Future<({String id, String name})?> pickContainerDestination(
  BuildContext context, {
  required List<DestinationCountry> destinations,
  String selectedId = '',
}) async {
  final l10n = AppLocalizations.of(context)!;
  final ownIds = {for (final d in destinations) d.id};
  final own = [...destinations]..sort((a, b) => a.name.compareTo(b.name));
  final rest = [
    for (final c in CountryCatalog.all)
      if (!ownIds.contains(c.id)) c,
  ]..sort((a, b) => a.name.compareTo(b.name));
  final picked = await pickLotSearchableOption<String>(
    context,
    title: l10n.ctrDestination,
    searchHint: l10n.ctrSearchCountries,
    selected: selectedId,
    sections: [
      if (own.isNotEmpty)
        LotOptionSection(l10n.ctrYourDestinations, [
          for (final d in own) LotOption(d.id, d.name, detail: d.code),
        ]),
      LotOptionSection(
        own.isEmpty ? l10n.ctrEveryCountry : l10n.ctrEveryOtherCountry,
        [for (final c in rest) LotOption(c.id, c.name, detail: c.code)],
      ),
    ],
  );
  if (picked == null) return null;
  final country = [...destinations, ...CountryCatalog.all]
      .where((d) => d.id == picked)
      .firstOrNull;
  return (id: picked, name: country?.name ?? picked);
}

/// Picks the shipping line a container sails with, from the ocean carrier
/// catalog the server checks against. '' (the first choice) leaves it to
/// carrier tracking to guess from the number. Null when dismissed.
Future<String?> pickContainerCarrier(
  BuildContext context, {
  String selected = '',
}) {
  final l10n = AppLocalizations.of(context)!;
  return pickLotSearchableOption<String>(
    context,
    title: l10n.ctrShippingLine,
    searchHint: l10n.ctrSearchShippingLines,
    selected: selected,
    sections: [
      LotOptionSection(l10n.ctrShippingLine, [
        LotOption('', l10n.ctrShippingLineGuess),
        // A line the carrier feed filled in, outside the catalog: kept
        // choosable so opening the sheet never loses it.
        if (selected.isNotEmpty &&
            !oceanCarriers.any((c) => c.scac == selected))
          LotOption(selected, selected),
        for (final c in oceanCarriers) LotOption(c.scac, c.name, detail: c.scac),
      ]),
    ],
  );
}

/// Opens the contacts sheet for [line]; on a save, confirms it and returns
/// true. Correctable in every container state.
Future<bool> editContainerLineContacts(
  BuildContext context, {
  required String businessId,
  required ContainerLine line,
  ShippingContainer? container,
  String businessCountryCode = '',
  List<DestinationCountry> destinations = const [],
}) async {
  final l10n = AppLocalizations.of(context)!;
  final saved = await showLotSheet<bool>(
    context,
    _LineContactsSheet(
      businessId: businessId,
      line: line,
      customerCountryCode: containerCustomerCountryCode(businessCountryCode),
      // A package with no container yet opens on the country it is going to.
      receiverCountryCode: container == null && line.destinationCountryId.isNotEmpty
          ? (CallingCodeCatalog.countryCodeForReference(
                line.destinationCountryId,
                extra: destinations,
              ) ??
              CallingCodeCatalog.countryCodeForReference(
                line.destinationCountryName,
                extra: destinations,
              ) ??
              containerCustomerCountryCode(businessCountryCode))
          : containerReceiverCountryCode(
              container,
              destinations: destinations,
              businessCountryCode: businessCountryCode,
            ),
    ),
  );
  if (saved != true || !context.mounted) return false;
  AppHaptics.commit();
  showSuccessSnackBar(context, l10n.ctrContactsSaved);
  return true;
}

/// Opens the add-line form pre-filled with [line] and saves the edit through
/// `updateContainerLine`; returns true on a save. Offered only while
/// [container] is loading - after that the list is the record of what went
/// and only the contacts change (see [editContainerLineContacts]). The lists
/// let the form refuse a VIN already on an open box and offer the lot's cars
/// and customers; without them the server still refuses the same VIN.
Future<bool> editContainerLine(
  BuildContext context, {
  required String businessId,
  required ContainerLine line,
  required ShippingContainer container,
  List<ShippingContainer> containers = const [],
  List<ContainerLine> lines = const [],
  List<LotCustomer> customers = const [],
  List<LotKnownCar> knownCars = const [],
  List<Map<String, dynamic>> parkedCarRows = const [],
  String businessCountryCode = '',
  List<DestinationCountry> destinations = const [],
  PackageProofSettings proofSettings = const PackageProofSettings(),
}) async {
  final saved = await showLotSheet<bool>(
    context,
    _LineFormSheet(
      businessId: businessId,
      container: container,
      containers: containers.isEmpty ? [container] : containers,
      lines: lines,
      customers: customers,
      knownCars: knownCars,
      parkedCarRows: parkedCarRows,
      customerCountryCode: containerCustomerCountryCode(businessCountryCode),
      receiverCountryCode: containerReceiverCountryCode(
        container,
        destinations: destinations,
        businessCountryCode: businessCountryCode,
      ),
      existing: line,
      proofSettings: proofSettings,
    ),
  );
  return saved == true;
}

/// Opens the register form for a package dropped off before any container:
/// the same form as a line on a container, with where it is going, its size
/// and its price. Registers a new one, or corrects [existing]. Answers what
/// was saved - null when dismissed - so the caller can print its label.
Future<WaitingPackageSaved?> showWaitingPackageSheet(
  BuildContext context, {
  required String businessId,
  List<ShippingContainer> containers = const [],
  List<ContainerLine> lines = const [],
  List<LotCustomer> customers = const [],
  List<LotKnownCar> knownCars = const [],
  List<Map<String, dynamic>> parkedCarRows = const [],
  String businessCountryCode = '',
  List<DestinationCountry> destinations = const [],
  ContainerLine? existing,
  VoidCallback? onLineAdded,
  ContainerCallableCaller caller = callContainerCallable,
  List<LotStaff> staff = const [],
  PackageProofSettings proofSettings = const PackageProofSettings(),
  ProofFieldsController? proofController,
  bool airOnly = false,
  Listenable? liveUpdates,
  List<ContainerLine> Function()? liveLines,
  ValueChanged<String>? onSaved,
}) {
  final start = existing == null
      ? defaultWaitingDestination(destinations)
      : DestinationRef(
          existing.destinationCountryId, existing.destinationCountryName);
  return showLotSheet<WaitingPackageSaved>(
    context,
    _LineFormSheet(
      businessId: businessId,
      containers: containers,
      lines: lines,
      customers: customers,
      knownCars: knownCars,
      parkedCarRows: parkedCarRows,
      customerCountryCode: containerCustomerCountryCode(businessCountryCode),
      receiverCountryCode: containerCustomerCountryCode(businessCountryCode),
      onLineAdded: onLineAdded,
      existing: existing,
      waiting: true,
      destinations: destinations,
      defaultDestination: start,
      caller: caller,
      staff: staff,
      proofSettings: proofSettings,
      proofController: proofController,
      airOnly: airOnly,
      liveUpdates: liveUpdates,
      liveLines: liveLines,
      onSaved: onSaved,
    ),
  );
}

/// The print-labels sheet for every package on [container], or for [line]
/// alone: straight to the label printer, through the system print dialog
/// (4 x 6), or the label page in the browser. [opener] fetches the page and
/// opens it; [loader], [pdfPrinter] and [printer] stand in for the callable,
/// the dialog and the Bluetooth printer in tests.
///
/// A package still waiting for a container has none: pass the [line] alone and
/// the labels are asked for by line id, printable before any container exists.
///
/// [lineIds] without a container prints several waiting packages at once:
/// the parts a split left waiting, whose old labels no longer say them.
Future<void> showContainerLabelSheet(
  BuildContext context, {
  required String businessId,
  ShippingContainer? container,
  ContainerLine? line,
  List<String> lineIds = const [],
  ContainerLabelOpener opener = openContainerLabels,
  PackageLabelsLoader loader = loadPackageLabels,
  PackageLabelsPdfPrinter pdfPrinter = printPackageLabelsPdf,
  LabelPrinterController? printer,
}) {
  assert(container != null || line != null || lineIds.isNotEmpty);
  final l10n = AppLocalizations.of(context)!;
  final containerId = line == null && lineIds.isNotEmpty
      ? ''
      : (container?.id ?? '');
  final lineId = line?.id ?? '';
  final ids = line == null ? lineIds : const <String>[];
  return showLotSheet<bool>(
    context,
    LabelPrintSheet(
      subtitle: line != null
          ? l10n.ctrPrintLabelsOne(containerLineTitle(l10n, line))
          : (ids.isNotEmpty
              ? l10n.pcsPartLabelsSubtitle(ids.length)
              : l10n.ctrPrintLabelsAll(container!.displayName)),
      onPrint: (choice) => opener(
        businessId: businessId,
        containerId: containerId,
        choice: choice,
        lineId: lineId,
        lineIds: ids,
      ),
      target: PackageLabelsTarget(
        businessId: businessId,
        containerId: containerId,
        lineId: lineId,
        lineIds: ids,
      ),
      loader: loader,
      pdfPrinter: pdfPrinter,
      printer: printer,
      openPrinterSettings: (context, printer) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => LabelPrinterSettingsScreen(printer: printer),
        ),
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Test seams. The screens around these sheets need a signed-in business and
// live Firestore streams; the sheets themselves only touch Firebase when a
// valid form is submitted, so widget tests pump them directly.
// ---------------------------------------------------------------------------

/// The add-line sheet for [container], on its own; with [existing], the same
/// sheet editing that line.
@visibleForTesting
Widget containerLineFormSheetForTesting({
  required ShippingContainer container,
  List<LotCustomer> customers = const [],
  String customerCountryCode = 'US',
  String receiverCountryCode = 'US',
  ContainerLine? existing,
  List<ContainerLine> lines = const [],
  PackageProofSettings proofSettings = const PackageProofSettings(),
  ProofFieldsController? proofController,
  BusinessWeightUnit? weightUnit,
}) =>
    _LineFormSheet(
      businessId: container.businessId,
      container: container,
      containers: [container],
      lines: lines,
      customers: customers,
      knownCars: const [],
      customerCountryCode: customerCountryCode,
      receiverCountryCode: receiverCountryCode,
      existing: existing,
      proofSettings: proofSettings,
      proofController: proofController,
      weightUnit: weightUnit,
    );

/// The register-a-waiting-package sheet, on its own. [caller] stands in for
/// the callables.
@visibleForTesting
Widget waitingPackageSheetForTesting({
  required ContainerCallableCaller caller,
  List<DestinationCountry> destinations = const [],
  DestinationRef? defaultDestination,
  ContainerLine? existing,
  List<ContainerLine> lines = const [],
  List<LotCustomer> customers = const [],
  List<LotStaff> staff = const [],
  PackageProofSettings proofSettings = const PackageProofSettings(),
  ProofFieldsController? proofController,
  BusinessWeightUnit? weightUnit,
  bool airOnly = false,
}) =>
    _LineFormSheet(
      businessId: 'b1',
      staff: staff,
      containers: const [],
      lines: lines,
      customers: customers,
      knownCars: const [],
      customerCountryCode: 'US',
      receiverCountryCode: 'GN',
      existing: existing,
      waiting: true,
      destinations: destinations,
      defaultDestination: defaultDestination,
      caller: caller,
      proofSettings: proofSettings,
      proofController: proofController,
      weightUnit: weightUnit,
      airOnly: airOnly,
    );

/// The contacts sheet for [line], on its own.
@visibleForTesting
Widget containerLineContactsSheetForTesting({
  required ContainerLine line,
  String customerCountryCode = 'US',
  String receiverCountryCode = 'US',
}) =>
    _LineContactsSheet(
      businessId: line.businessId,
      line: line,
      customerCountryCode: customerCountryCode,
      receiverCountryCode: receiverCountryCode,
    );

/// A line's actions sheet; [open] is whether its container still loads.
@visibleForTesting
Widget containerLineActionsSheetForTesting({
  required ContainerLine line,
  required bool open,
  bool canDeliver = false,
  bool canUndoDelivery = false,
}) =>
    _LineActionsSheet(
      line: line,
      staff: const [],
      open: open,
      canDeliver: canDeliver,
      canUndoDelivery: canUndoDelivery,
    );

/// A container's card on the list, for widget tests.
@visibleForTesting
Widget containerCardForTesting({
  required ShippingContainer container,
  VoidCallback? onTap,
}) =>
    _ContainerCard(container: container, onTap: onTap ?? () {});

/// A line's card as the container page draws it, with its delivery row.
@visibleForTesting
Widget containerLineCardForTesting({
  required ContainerLine line,
  Widget? delivery,
}) =>
    _LineCard(line: line, staff: const [], delivery: delivery);

/// "10 king · 15 queen" (the sizes keep their names in French).
String mattressSummary(AppLocalizations l10n, Mattresses m) => [
      if (m.king > 0) l10n.ctrMattressKingCount(m.king),
      if (m.queen > 0) l10n.ctrMattressQueenCount(m.queen),
    ].join(' · ');

/// One size of mattresses at the top of a container's list: the business's
/// own packing, not anyone's package (docs/CONTAINER_SHIP_DAY.md).
class _PackingCard extends StatelessWidget {
  const _PackingCard({super.key, required this.label, required this.count});

  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          const Icon(Icons.bed_outlined, size: 20, color: AppColors.muted),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${l10n.ctrPacking} · ${l10n.ctrAroundTheCars}',
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
              ],
            ),
          ),
          Text(
            '× $count',
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

/// Picks a shipped day: today at the latest, a year back at the earliest.
Future<String?> pickShipDay(BuildContext context, String current) async {
  final todayKey = shipTodayKey();
  final today = parseDayKey(todayKey)!;
  final first = parseDayKey(shipEarliestKey(todayKey))!;
  var initial = parseDayKey(current) ?? today;
  if (initial.isAfter(today)) initial = today;
  if (initial.isBefore(first)) initial = first;
  final picked = await showDatePicker(
    context: context,
    initialDate: initial,
    firstDate: first,
    lastDate: today,
  );
  if (picked == null) return null;
  return '${picked.year.toString().padLeft(4, '0')}-'
      '${picked.month.toString().padLeft(2, '0')}-'
      '${picked.day.toString().padLeft(2, '0')}';
}

/// The shipped date and, for a box, the king and queen mattresses packed
/// around the cars. Used by Mark shipped and by Edit once it has shipped.
class ShipFields extends StatelessWidget {
  const ShipFields({
    super.key,
    required this.dayKey,
    required this.onDay,
    required this.king,
    required this.queen,
    required this.air,
    this.onChanged,
  });

  final String dayKey;
  final ValueChanged<String> onDay;
  final TextEditingController king;
  final TextEditingController queen;
  final bool air;
  final VoidCallback? onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tag = Localizations.localeOf(context).toLanguageTag();
    final day = parseDayKey(dayKey);
    Widget count(String key, String label, TextEditingController c) =>
        Expanded(
          child: TextField(
            key: Key(key),
            controller: c,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            maxLength: 3,
            onTap: () => c.selection =
                TextSelection(baseOffset: 0, extentOffset: c.text.length),
            onChanged: (_) => onChanged?.call(),
            decoration: InputDecoration(labelText: label, counterText: ''),
          ),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        KeyedSubtree(
          key: const Key('ship-date'),
          child: LotPickerField(
            label: l10n.ctrShipDate,
            value: day == null ? null : DateFormat.yMMMd(tag).format(day),
            placeholder: l10n.ctrShipDate,
            onTap: () async {
              final picked = await pickShipDay(context, dayKey);
              if (picked != null) onDay(picked);
            },
          ),
        ),
        const SizedBox(height: 4),
        Text(
          air ? l10n.airShipDateHint : l10n.ctrShipDateHint,
          style: const TextStyle(fontSize: 12, color: AppColors.muted),
        ),
        if (!air) ...[
          const SizedBox(height: AppSpacing.md),
          Text(
            l10n.ctrMattressesTitle,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.2,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              count('ship-king', l10n.ctrMattressKing, king),
              const SizedBox(width: AppSpacing.md),
              count('ship-queen', l10n.ctrMattressQueen, queen),
            ],
          ),
        ],
      ],
    );
  }
}

/// Mark shipped: the day it sailed and the mattresses, checked as the
/// server will; pops the accepted [ShipRequest].
class _ShipSheet extends StatefulWidget {
  const _ShipSheet({
    required this.container,
    this.partlyScanned = const [],
    this.onStayed,
  });

  final ShippingContainer container;

  /// Packages with only some boxes scanned, and the Boxes stayed opener.
  final List<ContainerLine> partlyScanned;
  final Future<bool> Function(ContainerLine line)? onStayed;

  @override
  State<_ShipSheet> createState() => _ShipSheetState();
}

class _ShipSheetState extends State<_ShipSheet> {
  String _day = shipTodayKey();
  late final List<ContainerLine> _partly = [...widget.partlyScanned];
  final _king = TextEditingController(text: '0');
  final _queen = TextEditingController(text: '0');
  String _error = '';

  @override
  void dispose() {
    _king.dispose();
    _queen.dispose();
    super.dispose();
  }

  void _submit() {
    final l10n = AppLocalizations.of(context)!;
    final checked = shipRequest(
      shippedOn: _day,
      mattresses: {'king': _king.text, 'queen': _queen.text},
      todayKey: shipTodayKey(),
      air: widget.container.isAir,
    );
    if (!checked.ok) {
      AppHaptics.refuse();
      setState(() => _error = containerErrorText(l10n, checked.reason));
      return;
    }
    Navigator.of(context).pop(checked);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final air = widget.container.isAir;
    return LotSheetShell(
      title: air ? l10n.airShipTitle : l10n.ctrShipTitle,
      subtitle: air ? l10n.airShipSheetNote : l10n.ctrShipSheetNote,
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error.isNotEmpty) ...[
            _RefusalNote(text: _error),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            key: const Key('ship-confirm'),
            label: l10n.ctrShip,
            busy: false,
            busyLabel: l10n.ctrShip,
            onTap: _submit,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ShipFields(
            dayKey: _day,
            onDay: (day) => setState(() {
              _day = day;
              _error = '';
            }),
            king: _king,
            queen: _queen,
            air: air,
            onChanged: () {
              if (_error.isNotEmpty) setState(() => _error = '');
            },
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            air ? l10n.airShipFixNote : l10n.ctrShipFixNote,
            style: const TextStyle(fontSize: 12, color: AppColors.muted),
          ),
          if (_partly.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              l10n.stayShipWarning,
              key: const Key('ship-partly-scanned'),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            for (final line in _partly)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${containerLineTitle(l10n, line)} · '
                        '${l10n.stayScannedOf(line.loadScannedPieces, line.allPieces.length)}',
                        style: const TextStyle(fontSize: 13, color: AppColors.ink),
                      ),
                    ),
                    if (widget.onStayed != null)
                      OutlinedButton(
                        key: Key('ship-stayed:${line.id}'),
                        onPressed: () async {
                          final saved = await widget.onStayed!(line);
                          if (saved && mounted) {
                            setState(() => _partly.remove(line));
                          }
                        },
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 34),
                          visualDensity: VisualDensity.compact,
                        ),
                        child: Text(l10n.stayBoxesStayed),
                      ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}
