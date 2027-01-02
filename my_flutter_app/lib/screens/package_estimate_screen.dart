import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../services/arrive_by.dart';
import '../services/arrive_by_source.dart';
import '../services/eastern_clock.dart' show shopToday;
import '../services/package_asks.dart';
import '../services/package_bargain.dart';
import '../services/package_cars.dart';
import '../services/package_inside.dart' show InsideView;
import '../services/package_per_kg.dart';
import '../services/package_price_mode.dart';
import '../services/package_price_mode_source.dart';
import '../services/package_request_service.dart';
import '../services/estimate_row_price.dart';
import '../services/package_requests.dart';
import '../services/request_groups.dart';
import '../services/to_us_business_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/action_confirmation.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/best_price_sheet.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/box_size_widgets.dart';
import '../widgets/call_customer_widgets.dart';
import '../widgets/customer_language_tag.dart';
import '../widgets/day_picker.dart';
import '../widgets/package_ask_widgets.dart';
import '../widgets/package_bargain_widgets.dart';
import '../widgets/package_inside_picker.dart' show InsideStaffDetail;
import '../widgets/package_photo_ask_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/per_kg_widgets.dart';
import '../widgets/pay_now_widgets.dart';
import '../widgets/ship_mode_choice.dart' show RequestModeLabel;
import '../widgets/to_us_business_widgets.dart';
import 'request_messages_screen.dart';

/// Staff write the estimate for one request (§2 Estimates): a price per
/// piece (a barrel starts at the business's price), photos full screen, a
/// note, the History - and send it on WhatsApp, confirm on the customer's
/// behalf, or decline.
///
/// One person writes at a time: opening the screen takes the lock
/// (`startPackageEstimate`) and renews it every five minutes while it is
/// open; someone else's live lock leaves the screen read only, with a Take
/// over once it lapses. A version that moves under the editor (another
/// person sent one, the customer confirmed) asks for a refresh before
/// anything is sent.
class PackageEstimateScreen extends StatefulWidget {
  const PackageEstimateScreen({
    super.key,
    required this.businessId,
    required this.requestId,
    this.initial,
    this.service,
    this.myUid,
    this.nowMs,
    this.heartbeat = requestLockHeartbeat,
    this.onCall,
    this.canRefund,
    this.priceModes,
    this.toUsService = const FirebaseToUsBusinessService(),
    this.onOpenLink,
    this.arriveSource,
  });

  /// The saved "Arrives in about" (docs/ARRIVE_BY.md). Given, the drop-down
  /// is required before a price is sent; null (tests) leaves it optional.
  final ArriveSource? arriveSource;

  final String businessId;
  final String requestId;

  /// What the list already shows, so the screen draws at once.
  final PackageRequest? initial;
  final PackageRequestService? service;

  /// The signed-in person; read from the profile when null.
  final String? myUid;
  final int Function()? nowMs;
  final Duration heartbeat;
  final Future<void> Function(String phone)? onCall;

  /// Whether this person may refund a Pay now charge (the owner, an admin or
  /// staff who may void); read from the profile when null.
  final bool? canRefund;

  /// The business's Package price setting, which "One price for everything"
  /// starts from (docs/PRICE_CLARITY.md); off when null (tests).
  final PackagePriceModeSource? priceModes;

  /// Guinea -> USA: saves how the package reaches its receiver.
  final ToUsBusinessService toUsService;

  /// Opens the WhatsApp share link; the phone's own way when null.
  final Future<bool> Function(Uri uri)? onOpenLink;

  @override
  State<PackageEstimateScreen> createState() => _PackageEstimateScreenState();
}

enum _LockState { starting, mine, other, closed, failed }

class _PackageEstimateScreenState extends State<PackageEstimateScreen> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();
  StreamSubscription<PackageRequest?>? _sub;
  Timer? _heartbeat;
  Timer? _ticker;

  PackageRequest? _request;
  Object? _loadError;
  _LockState _lock = _LockState.starting;
  RequestLock? _otherLock;
  bool _lockLost = false;
  bool _sent = false;

  /// The version the inputs were written against.
  int _baseVersion = 0;
  bool _stale = false;
  bool _started = false;

  /// An ask child: what similar packages usually go for.
  AskUsualRange? _usual;

  final Map<String, TextEditingController> _prices = {};

  /// docs/PRICE_CLARITY.md: lines given away, a quoted line's normal price,
  /// and one price for everything.
  Set<String> _free = {};
  final Map<String, TextEditingController> _normals = {};

  /// A quoted line of several ("3 × Large box"): typed per box or for the
  /// whole line (estimate_row_price.dart).
  final Map<String, RowPriceMode> _rowModes = {};
  bool _oneTotal = false;
  bool _oneTotalTouched = false;

  /// docs/PRICE_PER_KG.md: by air, what goes on the scale is priced per kg
  /// and each device has its own price beside it.
  bool _kgOn = true;
  bool _kgLowerOn = false;
  bool _kgRemember = true;
  final _kgPrice = TextEditingController();
  final _kgFrom = TextEditingController();
  final _kgLower = TextEditingController();
  final Map<String, TextEditingController> _kgDevices = {};

  /// Each device's normal price: a discount on that device.
  final Map<String, TextEditingController> _kgNormals = {};
  String _kgError = '';

  /// "Only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md): on
  /// unless the last discount was sent without it.
  bool _forAll = true;

  /// docs/REQUEST_FIXES.md: lines the business cannot take, and why a
  /// higher price is higher.
  Set<String> _declined = {};
  String _raiseReason = '';
  final _raiseText = TextEditingController();
  final _total = TextEditingController();
  StreamSubscription<String>? _modeSub;
  final _pickupFee = TextEditingController();
  final _note = TextEditingController();

  /// "Arrives in about" and "Can it arrive by...?" (docs/ARRIVE_BY.md).
  Transit? _transit;
  CanMeet? _canMeet;
  bool _canMeetTouched = false;
  bool _transitError = false;
  bool _arriveOpened = false;
  String _scheduleDate = '';
  String _scheduleWindow = '';
  Set<String> _missing = {};
  Set<String> _invalid = {};
  Set<String> _zero = {};
  Set<String> _normalBelow = {};
  Set<String> _errors = {};
  String _busy = '';

  /// '' / 'resend' / 'refund': a Pay now action running.
  String _payBusy = '';

  /// docs/BUSINESS_REQUEST_SIMPLE.md: the rows of identical items, the
  /// groups priced separately, each group's own boxes (written into every
  /// item), More options, its two switches, and "Change my price".
  List<RequestGroup> _groups = const [];
  final Set<String> _split = {};
  final Map<String, TextEditingController> _groupPrices = {};
  final Map<String, TextEditingController> _groupNormals = {};
  final Map<String, RowPriceMode> _groupModes = {};
  bool _moreOpen = false;
  bool _freeOn = false;
  bool _normalOn = false;
  bool _changing = false;

  // "Ask for a photo": a call running, when asking again opens, and what
  // the last ask answered.
  bool _photoAskBusy = false;
  int _photoRetryAtMs = 0;
  RequestPhotoAsked? _photoAnswer;

  bool get _canRefund {
    final given = widget.canRefund;
    if (given != null) return given;
    try {
      final auth = Provider.of<AuthProvider>(context, listen: false);
      return canRefundPayNow(
        isStaff: auth.isStaff,
        permissions: auth.businessPermissions,
      );
    } catch (_) {
      // No profile above (a widget test): the full view.
      return true;
    }
  }

  int get _now =>
      (widget.nowMs ?? () => DateTime.now().millisecondsSinceEpoch)();

  String get _myUid {
    final given = widget.myUid;
    if (given != null) return given;
    try {
      return Provider.of<AuthProvider>(context, listen: false).user?.uid ?? '';
    } catch (_) {
      return '';
    }
  }

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    if (initial != null) _adopt(initial, first: true);
    _sub = _service
        .watchRequest(widget.requestId)
        .listen(
          _onRequest,
          onError: (Object error) {
            if (!mounted) return;
            setState(() => _loadError = error);
          },
        );
    // Re-reads the clock now and then, so a lapsed lock offers Take over.
    _ticker = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && _lock == _LockState.other) setState(() {});
    });
    // "One price for everything" starts from the business's setting until a
    // person sent a price or flipped it.
    _modeSub = widget.priceModes?.watch(widget.businessId).listen((mode) {
      if (!mounted || _oneTotalTouched) return;
      setState(() {
        _oneTotal = mode == packagePriceModePackage;
        // One price is typed under More options.
        if (_oneTotal && (_request?.pieces.length ?? 0) > 1) _moreOpen = true;
      });
    }, onError: (Object _) {});
  }

  @override
  void dispose() {
    _sub?.cancel();
    _modeSub?.cancel();
    _heartbeat?.cancel();
    _ticker?.cancel();
    if (_lock == _LockState.mine && !_sent) {
      // Let the next person in at once rather than in fifteen minutes.
      unawaited(
        _service
            .releaseEstimate(
              businessId: widget.businessId,
              requestId: widget.requestId,
            )
            .catchError((Object _) {}),
      );
    }
    for (final c in _prices.values) {
      c.dispose();
    }
    for (final c in _normals.values) {
      c.dispose();
    }
    for (final c in [..._groupPrices.values, ..._groupNormals.values]) {
      c.dispose();
    }
    _total.dispose();
    _kgPrice.dispose();
    _kgFrom.dispose();
    _kgLower.dispose();
    for (final c in [..._kgDevices.values, ..._kgNormals.values]) {
      c.dispose();
    }
    _raiseText.dispose();
    _pickupFee.dispose();
    _note.dispose();
    super.dispose();
  }

  void _onRequest(PackageRequest? request) {
    if (!mounted || request == null) return;
    final first = _request == null;
    setState(() {
      if (first) {
        _adopt(request, first: true);
      } else {
        final moved = request.version != _baseVersion;
        _request = request;
        // Items added or taken away under the screen: the rows follow at
        // once (what is typed stays in its item).
        if (!_sameItems(request)) _regroup(request);
        if (_lock == _LockState.mine && moved) _stale = true;
        final lock = request.lock;
        if (_lock == _LockState.mine &&
            lock != null &&
            lock.uid != _myUid &&
            lock.isLive(_now)) {
          _lockLost = true;
          _lock = _LockState.other;
          _otherLock = lock;
          _heartbeat?.cancel();
        }
        if (_isClosed(request)) _lock = _LockState.closed;
      }
    });
    if (!_started) unawaited(_start());
  }

  /// Fills the inputs from [request]: on open, and on Refresh.
  void _adopt(PackageRequest request, {bool first = false}) {
    _request = request;
    _baseVersion = request.version;
    _stale = false;
    final prefill = estimatePrefill(request);
    for (final piece in request.pieces) {
      (_prices[piece.id] ??= TextEditingController()).text =
          prefill[piece.id] ?? '';
    }
    final estimate = request.estimate;
    final sentByPerson = estimate != null && !estimate.auto;
    _free = sentByPerson ? {...estimate.freeIds} : {};
    _declined = estimate == null ? {} : {...estimate.declinedIds};
    // A refused line was stored at $0: its field opens empty.
    for (final id in _declined) {
      _prices[id]?.text = '';
    }
    _raiseReason = '';
    _raiseText.text = '';
    _forAll = estimateForAllDefault(request);
    for (final piece in request.pieces) {
      final normal = sentByPerson ? estimate.normalCentsById[piece.id] : null;
      (_normals[piece.id] ??= TextEditingController()).text = normal == null
          ? ''
          : requestCentsToInput(normal);
    }
    // A line of several opens per box when what is saved divides evenly.
    _rowModes.clear();
    for (final piece in request.pieces) {
      final several = _several(request, piece);
      if (several <= 1) continue;
      final opened = rowDraftFromTotals([
        _prices[piece.id]!.text,
        _normals[piece.id]!.text,
      ], several);
      _rowModes[piece.id] = opened.mode;
      _prices[piece.id]!.text = opened.typed[0];
      _normals[piece.id]!.text = opened.typed[1];
    }
    if (sentByPerson) {
      _oneTotal = estimate.oneTotal && request.pieces.length > 1;
      _oneTotalTouched = true;
    }
    _total.text = sentByPerson && estimate.oneTotal
        ? requestCentsToInput(
            estimate.totalCents - (estimate.pickupFeeCents ?? 0),
          )
        : '';
    _pickupFee.text = estimate?.pickupFeeCents == null
        ? ''
        : requestCentsToInput(estimate!.pickupFeeCents!);
    _note.text = estimate?.note ?? '';
    _openArrive(request);
    // The price per kg sent before, else per kg with empty boxes (typed
    // the way every reader can read back: "12.50").
    final kg = openPerKgDraft(request, 'en');
    _kgOn = kg.on;
    _kgLowerOn = kg.lowerOn;
    _kgRemember = kg.remember;
    _kgPrice.text = kg.price;
    _kgFrom.text = kg.from;
    _kgLower.text = kg.lowerPrice;
    for (final row in perKgScope(request).deviceRows) {
      (_kgDevices[row.key] ??= TextEditingController()).text =
          kg.devices[row.key] ?? '';
      (_kgNormals[row.key] ??= TextEditingController()).text =
          kg.normals[row.key] ?? '';
    }
    _kgError = '';
    _scheduleDate =
        estimate?.pickupSchedule?.date ?? request.pickup?.date ?? '';
    _scheduleWindow =
        estimate?.pickupSchedule?.window ?? request.pickup?.window ?? '';
    _missing = {};
    _invalid = {};
    _zero = {};
    _normalBelow = {};
    _errors = {};
    _regroup(request);
    _freeOn = _free.isNotEmpty;
    _normalOn = _normals.values.any((c) => c.text.trim().isNotEmpty);
    final sentSchedule = estimate?.pickupSchedule;
    _moreOpen =
        _moreOpen ||
        moreOptionsOpenAtStart(
          oneTotal: _oneTotal && request.pieces.length > 1,
          anyFree: _freeOn,
          anyNormal: _normalOn,
          pickupFee: _pickupFee.text,
          note: _note.text,
          scheduleChanged:
              sentSchedule != null &&
              (sentSchedule.date != (request.pickup?.date ?? '') ||
                  sentSchedule.window != (request.pickup?.window ?? '')),
        );
    if (_isClosed(request)) _lock = _LockState.closed;
  }

  /// Nothing to write: closed, a card order, or an ask that ended.
  bool _isClosed(PackageRequest request) =>
      !request.isOpen ||
      request.isCardOrder ||
      (request.ask != null &&
          !isOpenAskChild(request) &&
          !isChosenAskChild(request));

  Future<void> _start({bool takeover = false}) async {
    final request = _request;
    if (request == null) return;
    _started = true;
    if (_isClosed(request)) {
      setState(() => _lock = _LockState.closed);
      return;
    }
    try {
      final grant = await _service.startEstimate(
        businessId: widget.businessId,
        requestId: widget.requestId,
        takeover: takeover,
      );
      if (!mounted) return;
      setState(() {
        _lock = _LockState.mine;
        _lockLost = false;
        _otherLock = null;
        _usual = grant.usualRange;
        // The price remembered for this route, unless one was sent or
        // typed.
        final saved = grant.perKgPrice;
        if (saved != null && _kgPrice.text.trim().isEmpty) {
          final draft = _kgDraft.withPrice(saved, 'en');
          _kgPrice.text = draft.price;
          _kgLowerOn = draft.lowerOn;
          _kgFrom.text = draft.from;
          _kgLower.text = draft.lowerPrice;
        }
        if (grant.version != _baseVersion) _stale = true;
      });
      _heartbeat?.cancel();
      _heartbeat = Timer.periodic(widget.heartbeat, (_) => _renew());
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      final refusal = failure.refusal;
      setState(() {
        if (refusal.has('estimate_locked')) {
          _lock = _LockState.other;
          _otherLock = RequestLock(
            uid: '',
            name: refusal.lockedByName,
            untilMs: refusal.untilMs ?? 0,
          );
        } else if (refusal.has('request_closed') || refusal.has('card_order')) {
          _lock = _LockState.closed;
        } else {
          _lock = _LockState.failed;
          _errors = {...refusal.reasons};
        }
      });
      if (_lock == _LockState.failed) {
        showErrorSnackBar(
          context,
          requestRefusalText(AppLocalizations.of(context)!, refusal),
        );
      }
    }
  }

  Future<void> _renew() async {
    if (_lock != _LockState.mine) return;
    try {
      await _service.startEstimate(
        businessId: widget.businessId,
        requestId: widget.requestId,
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      if (failure.refusal.has('estimate_locked')) {
        setState(() {
          _lock = _LockState.other;
          _lockLost = true;
          _otherLock = RequestLock(
            uid: '',
            name: failure.refusal.lockedByName,
            untilMs: failure.refusal.untilMs ?? 0,
          );
        });
        _heartbeat?.cancel();
      }
    } catch (_) {
      // Offline for a moment: the next beat tries again.
    }
  }

  Future<void> _takeOver() async {
    if (_busy.isNotEmpty) return;
    setState(() => _busy = 'takeover');
    try {
      await _start(takeover: true);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  void _refresh() {
    final request = _request;
    if (request == null) return;
    setState(() => _adopt(request));
  }

  Future<void> _pickScheduleDay() async {
    final today = requestToday(DateTime.fromMillisecondsSinceEpoch(_now));
    final picked = await pickCalendarDay(
      context,
      initial: requestDayFromKey(_scheduleDate) ?? today,
      first: today,
      last: requestLastPlannedDay(today),
    );
    if (picked == null || !mounted) return;
    setState(() => _scheduleDate = requestDayKey(picked));
  }

  /// How many boxes a line the business prices itself holds (1 for any
  /// other line).
  int _several(PackageRequest request, RequestPiece piece) =>
      quotedRowQuantity(piece, requestListCents(request, piece));

  /// What is typed in [fields], as whole-line totals: a per-box price times
  /// its count. The check, the total and the payload all read these.
  Map<String, String> _lineTotals(
    PackageRequest request,
    Map<String, TextEditingController> fields,
  ) {
    final several = {
      for (final piece in request.pieces) piece.id: _several(request, piece),
    };
    return {
      for (final e in fields.entries)
        e.key: rowTotalText(
          e.value.text,
          _rowModes[e.key] ?? RowPriceMode.each,
          several[e.key] ?? 1,
        ),
    };
  }

  /// The pieces a price per kg can cover (none when it cannot be given).
  PerKgScope _kgScope(PackageRequest request) =>
      perKgScope(request, declined: _declined);

  /// The price per kg is offered and chosen.
  bool _kgActive(PackageRequest request) => _kgOn && _kgScope(request).offered;

  /// The boxes as they stand.
  PerKgDraft get _kgDraft => PerKgDraft(
    on: _kgOn,
    price: _kgPrice.text,
    lowerOn: _kgLowerOn,
    from: _kgFrom.text,
    lowerPrice: _kgLower.text,
    devices: {for (final e in _kgDevices.entries) e.key: e.value.text},
    normals: {for (final e in _kgNormals.entries) e.key: e.value.text},
    remember: _kgRemember,
  );

  /// The price per kg as typed, with its first problem.
  ({PerKgOffer? perKg, String error})? _kgRead(PackageRequest request) =>
      _kgActive(request) ? readPerKgDraft(_kgDraft, _kgScope(request)) : null;

  /// The total the estimate would have: with a price per kg, the kilos
  /// (for the customer's weight, else 10 kg), the devices and the rest.
  int? _formTotal(PackageRequest request, EstimateCheck check) {
    if (!_kgActive(request)) return check.ok ? check.totalCents : null;
    final perKg = _kgRead(request)?.perKg;
    if (perKg == null || !check.ok) return null;
    return perKgFormTotal(perKg, check.totalCents);
  }

  /// What is typed, checked as the server will (docs/PRICE_CLARITY.md).
  EstimateCheck _check(PackageRequest request) => checkEstimate(
    request: request,
    inputs: _lineTotals(request, _prices),
    pickupFee: _pickupFee.text,
    note: _note.text,
    scheduleDate: _scheduleDate,
    scheduleWindow: _scheduleWindow,
    now: DateTime.fromMillisecondsSinceEpoch(_now),
    freeIds: _free,
    normalInputs: _lineTotals(request, _normals),
    oneTotal: _oneTotal && request.pieces.length > 1,
    totalInput: _total.text,
    declinedIds: _declined,
    perKgIds: _kgActive(request) ? _kgScope(request).coveredIds : const {},
  );

  /// The new total is above the last one sent: it needs a reason. A price
  /// per kg against one price is another kind of offer, not a raise; two
  /// prices per kg compare at every weight (the server's raiseDecision).
  bool _raising(PackageRequest request, EstimateCheck check) {
    if (!check.ok) return false;
    final last = storedPerKg(request);
    if (!_kgActive(request)) {
      return last == null &&
          estimateIsRaise(
            request: request,
            newTotalCents: check.totalCents,
            declinedIds: _declined,
          );
    }
    final now = _kgRead(request)?.perKg;
    final total = _formTotal(request, check);
    final lastTotal = request.estimate?.totalCents ?? 0;
    if (last == null || now == null || total == null || lastTotal <= 0) {
      return false;
    }
    return !perKgNeverHigher(
      before: last,
      beforeTotalCents: lastTotal,
      after: now,
      afterTotalCents: total,
    );
  }

  EstimateRaise get _raise =>
      EstimateRaise(reason: _raiseReason, text: _raiseText.text);

  String _arriveMode(PackageRequest r) => r.travelsByAir ? 'air' : 'sea';

  DateTime get _today => dayOnly(shopToday(DateTime.now()));

  /// The last price's choice, else the business's saved default for this
  /// country and mode; "Can it arrive" starts from the math.
  void _openArrive(PackageRequest request) {
    if (_arriveOpened) return;
    _arriveOpened = true;
    final mode = _arriveMode(request);
    _canMeetTouched = request.canMeet != null;
    _canMeet = request.canMeet;
    _transit = snapToOption(request.transit, mode);
    if (_transit != null) {
      _guessCanMeet();
      return;
    }
    final source = widget.arriveSource;
    if (source == null) return;
    final key = transitDefaultKey(
      request.toUsBiz != null ? 'US' : request.destinationCountryId,
      mode,
    );
    source
        .defaultFor(widget.businessId, key)
        .then((saved) {
          final snapped = snapToOption(saved, mode);
          if (!mounted || _transit != null || snapped == null) return;
          setState(() {
            _transit = snapped;
            _guessCanMeet();
          });
        })
        .catchError((Object _) {});
  }

  /// Yes / Maybe / Too late from the math, until the business picks.
  void _guessCanMeet() {
    final request = _request;
    final needed = request?.neededBy;
    final transit = _transit;
    if (request == null || needed == null || transit == null) return;
    if (_canMeetTouched) return;
    _canMeet = canMeet(
      start: arriveStart(request),
      transit: transit,
      needed: needed.date,
    );
  }

  DateTime arriveStart(PackageRequest request) =>
      arrivalStart(plannedDate: request.plannedDate, today: _today);

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty || _lock != _LockState.mine) return;
    if (_stale) return;
    final kg = _kgRead(request);
    if (kg != null && kg.error.isNotEmpty) {
      AppHaptics.refuse();
      setState(() => _kgError = kg.error);
      showErrorSnackBar(
        context,
        perKgErrorText(l10n, kg.error) ?? l10n.prqErrGeneric,
      );
      return;
    }
    if (widget.arriveSource != null && _transit == null) {
      AppHaptics.refuse();
      setState(() => _transitError = true);
      showErrorSnackBar(context, l10n.abArrivesRequired);
      return;
    }
    final check = _check(request);
    if (!check.ok) {
      AppHaptics.refuse();
      setState(() {
        _missing = check.missing;
        _invalid = check.invalid;
        _zero = check.zero;
        _normalBelow = check.normalBelow;
        _errors = check.reasons.toSet();
        _openMoreOnErrors();
      });
      final words = _clarityRefusalText(l10n, check.reasons);
      if (words != null) showErrorSnackBar(context, words);
      return;
    }
    // A higher price says why (docs/REQUEST_FIXES.md §2).
    final raising = _raising(request, check);
    final raiseProblem = raising ? estimateRaiseProblem(_raise) : null;
    if (raiseProblem != null) {
      AppHaptics.refuse();
      setState(() => _errors = {raiseProblem});
      showErrorSnackBar(
        context,
        _clarityRefusalText(l10n, [raiseProblem]) ?? l10n.prqErrGeneric,
      );
      return;
    }
    final schedule = request.isCollect && _scheduleDate.isNotEmpty
        ? RequestSchedule(date: _scheduleDate, window: _scheduleWindow)
        : null;
    setState(() {
      _busy = 'send';
      _errors = {};
      _missing = {};
      _invalid = {};
      _zero = {};
      _normalBelow = {};
      _kgError = '';
    });
    try {
      final sent = await _service.sendEstimate(
        sendEstimatePayload(
          businessId: widget.businessId,
          request: request,
          baseVersion: _baseVersion,
          check: check,
          note: _note.text,
          pickupSchedule: schedule,
          // The tick only shows (and counts) when a discount is shown; the
          // server keeps it only then too.
          forAll: _forAll && estimateDiscountPreview(request, check) != null,
          raise: raising ? _raise : null,
          transit: _transit,
          canMeet: request.neededBy == null ? null : _canMeet,
          perKg: kg?.perKg == null
              ? null
              : perKgPayload(kg!.perKg!, remember: _kgRemember),
        ),
      );
      if (!mounted) return;
      _sent = true;
      _lock = _LockState.starting;
      _heartbeat?.cancel();
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        sent.reconfirmRequired
            ? l10n.prqEstimateReconfirm
            : sent.priceDropped
            ? l10n.prqEstimatePriceDropped
            : l10n.prqEstimateSentDone,
      );
      // A first price on a "ready" request Laawol handles: the one
      // best-price question, at once.
      if (sent.bestPriceAsk case final ask? when ask.open) {
        await showBestPriceSheet(
          context,
          businessId: widget.businessId,
          requestId: request.id,
          ask: ask,
          service: _service,
          answerByMs: request.ask?.answerByMs,
        );
        if (!mounted) return;
      }
      Navigator.of(context).maybePop();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// The business answers a customer's "better price" ask
  /// (docs/ASK_DISCOUNT.md): yes, a counter price, or "my best price". The
  /// request document then carries the answer and the new total.
  Future<void> _answerBargain(String answer, int? cents) async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    setState(() => _busy = 'bargain');
    try {
      await _service.answerBetterPrice(
        answerBetterPricePayload(
          businessId: widget.businessId,
          requestId: request.id,
          answer: answer,
          cents: cents,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.brgAnswerSent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  void _onRefusal(RequestRefusal refusal) {
    final l10n = AppLocalizations.of(context)!;
    setState(() {
      if (refusal.has('estimate_stale') || refusal.has('estimate_changed')) {
        _stale = true;
      } else if (refusal.has('estimate_locked')) {
        _lock = _LockState.other;
        _lockLost = true;
        _otherLock = RequestLock(
          uid: '',
          name: refusal.lockedByName,
          untilMs: refusal.untilMs ?? 0,
        );
        _heartbeat?.cancel();
      } else if (refusal.has('request_closed') ||
          refusal.has('card_order') ||
          refusal.has('ask_closed')) {
        _lock = _LockState.closed;
      }
      _errors = {...refusal.reasons};
      _kgError = refusal.reasons.firstWhere(
        (code) => code.startsWith('per_kg_'),
        orElse: () => '',
      );
      _openMoreOnErrors();
    });
    showErrorSnackBar(
      context,
      _clarityRefusalText(l10n, refusal.reasons) ??
          requestRefusalText(l10n, refusal),
    );
  }

  /// The price-clarity refusals (docs/PRICE_CLARITY.md), in words.
  String? _clarityRefusalText(AppLocalizations l10n, Iterable<String> codes) {
    for (final code in codes) {
      final words = perKgErrorText(l10n, code);
      if (words != null) return words;
    }
    if (codes.contains('estimate_all_declined')) return l10n.rfxNoneTaken;
    if (codes.contains('decline_after_agreed')) {
      return l10n.rfxDeclineAfterAgreed;
    }
    if (codes.contains('raise_reason_required')) {
      return l10n.rfxRaiseErrRequired;
    }
    if (codes.contains('raise_reason_invalid')) return l10n.rfxRaiseErrInvalid;
    if (codes.contains('piece_price_required')) return l10n.pclErrPieceRequired;
    if (codes.contains('total_required')) return l10n.pclErrTotalRequired;
    if (codes.contains('normal_price_below')) return l10n.pclErrNormalBelow;
    return null;
  }

  Future<void> _agreedByPhone() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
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
    setState(() => _busy = 'phone');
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
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _decline() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final asking = isOpenAskChild(request);
    final reason = await askRequestReason(
      context,
      title: asking ? l10n.askNotForUsTitle : l10n.prqDeclineTitle,
      message: asking ? l10n.askNotForUsMessage : l10n.prqDeclineMessage,
      confirmLabel: asking ? l10n.askNotForUs : l10n.prqDecline,
      required: !asking,
    );
    if (reason == null || !mounted) return;
    setState(() => _busy = 'decline');
    try {
      await _service.decline(
        businessId: widget.businessId,
        requestId: request.id,
        reason: reason,
      );
      if (!mounted) return;
      _sent = true;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqDeclined);
      Navigator.of(context).maybePop();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _askQuestion() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final text = await askCustomerQuestion(context);
    if (text == null || text.trim().isEmpty || !mounted) return;
    setState(() => _busy = 'question');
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
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Ask about this item" (docs/REQUEST_FIXES.md §1): ready questions to
  /// tap, optional words. The answer comes back on the line.
  Future<void> _askAboutItem(RequestPiece piece) async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _busy.isNotEmpty) return;
    final asked = await askAboutRequestItem(
      context,
      itemName: piece.description.isNotEmpty
          ? piece.description
          : requestPieceKindLabel(l10n, piece.kind),
    );
    if (asked == null || !mounted) return;
    setState(() => _busy = 'question');
    try {
      await _service.askQuestion(
        itemQuestionPayload(
          businessId: widget.businessId,
          requestId: request.id,
          pieceId: piece.id,
          asks: asked.asks,
          text: asked.text,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.rfxQuestionSent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _onRefusal(failure.refusal);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Ask for a photo": a note (optional, 200 characters), then the ask.
  /// The estimate can still be sent without it.
  Future<void> _askForPhoto() async {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    if (request == null || _photoAskBusy) return;
    final note = await askRequestReason(
      context,
      title: l10n.prqAskPhotoTitle,
      message: l10n.prqAskPhotoLead,
      confirmLabel: l10n.prqAskPhotoSend,
      required: false,
      destructive: false,
      maxLength: 200,
      label: l10n.prqAskPhotoNoteField,
    );
    if (note == null || !mounted) return;
    setState(() => _photoAskBusy = true);
    try {
      final answer = await _service.askForPhoto(
        businessId: widget.businessId,
        requestId: widget.requestId,
        note: note,
      );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() {
        _photoAnswer = answer;
        if (answer.retryAtMs > 0) _photoRetryAtMs = answer.retryAtMs;
      });
      showSuccessSnackBar(
        context,
        answer.whatsappSent
            ? l10n.prqAskPhotoSentWhatsapp
            : l10n.prqAskPhotoNotSent,
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      final retryAt = failure.refusal.retryAtMs;
      if (retryAt != null && retryAt > 0) {
        setState(() => _photoRetryAtMs = retryAt);
      }
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _photoAskBusy = false);
    }
  }

  Future<void> _resendLink() async {
    final l10n = AppLocalizations.of(context)!;
    if (_payBusy.isNotEmpty) return;
    setState(() => _payBusy = 'resend');
    try {
      await _service.payResend(
        businessId: widget.businessId,
        requestId: widget.requestId,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.payNowResent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _payBusy = '');
    }
  }

  Future<void> _refund(int suggestedCents) async {
    final l10n = AppLocalizations.of(context)!;
    final payNow = _request?.payNow;
    final max = payNowRefundableCents(payNow);
    if (_payBusy.isNotEmpty || max <= 0) return;
    final choice = await showPayNowRefundDialog(
      context,
      maxCents: max,
      suggestedCents: suggestedCents,
    );
    if (choice == null || !mounted) return;
    setState(() => _payBusy = 'refund');
    try {
      await _service.payRefund(
        businessId: widget.businessId,
        requestId: widget.requestId,
        amountCents: choice.cents,
        reason: choice.reason,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        l10n.payNowRefundDone(formatRequestCents(choice.cents)),
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _payBusy = '');
    }
  }

  /// Section 1 (the form) shows: open, and no price sent or "Change my
  /// price" tapped.
  bool _showsForm(PackageRequest request) =>
      _lock != _LockState.closed &&
      (_changing || priceProgressOf(request) == PriceProgress.none);

  /// "By 6 PM": the time to answer by, while the business has not answered.
  Widget? _deadlineBadge(AppLocalizations l10n, PackageRequest request) {
    final answerBy = request.ask?.answerBy;
    if (!askShowsAnswerBy(request) || answerBy == null) return null;
    return Align(
      alignment: Alignment.centerLeft,
      child: RequestBadge(
        key: const Key('ask-answer-by'),
        icon: Icons.schedule,
        label: l10n.brsBy(askMomentText(answerBy, dateLocaleOf(context))),
        color: AppColors.warn,
      ),
    );
  }

  Future<void> _call(String phone) async {
    final call = widget.onCall;
    if (call != null) return call(phone);
    await launchUrl(Uri(scheme: 'tel', path: phone));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final request = _request;
    return Scaffold(
      backgroundColor: AppColors.cream,
      bottomNavigationBar: _barFor(l10n, request),
      body: Column(
        children: [
          RequestPageHeader(
            title: request == null
                ? l10n.prqEstimateTitle
                : _showsForm(request)
                ? l10n.brsSendYourPrice
                : request.code.isEmpty
                ? l10n.prqEstimateTitle
                : l10n.prqDetailTitle(request.code),
            subtitle: request == null
                ? null
                : [
                    if (_showsForm(request)) request.code,
                    if (request.ask == null) request.senderName,
                  ].where((s) => s.isNotEmpty).join(' · '),
            // How it travels, as big as the code beside it.
            trailing: request == null
                ? null
                : RequestModeLabel(air: request.travelsByAir, fontSize: 18),
            bottom: request == null ? null : _deadlineBadge(l10n, request),
          ),
          Expanded(
            child: request == null
                ? (_loadError != null
                      ? Center(
                          child: RequestLoadFailed(
                            message: requestErrorText(l10n, _loadError!),
                            onRetry: () {
                              _sub?.cancel();
                              setState(() => _loadError = null);
                              _sub = _service
                                  .watchRequest(widget.requestId)
                                  .listen(
                                    _onRequest,
                                    onError: (Object e) {
                                      if (mounted) {
                                        setState(() => _loadError = e);
                                      }
                                    },
                                  );
                            },
                          ),
                        )
                      : const Center(child: CircularProgressIndicator()))
                : _content(l10n, request),
          ),
        ],
      ),
    );
  }

  // -------------------------------------------------------------------------
  // docs/BUSINESS_REQUEST_SIMPLE.md: identical items as one row.
  // -------------------------------------------------------------------------

  /// The rows of "What they send" from what the inputs hold: on open and
  /// on Refresh, never while typing.
  void _regroup(PackageRequest request) {
    _groups = groupRequestPieces(
      request.pieces,
      priceText: {for (final e in _prices.entries) e.key: e.value.text},
      normalText: {for (final e in _normals.entries) e.key: e.value.text},
      listCents: {
        for (final piece in request.pieces)
          piece.id: requestListCents(request, piece),
      },
      several: {
        for (final piece in request.pieces) piece.id: _several(request, piece),
      },
      declined: _declined,
      free: _free,
      split: _split,
    );
    for (final group in _groups) {
      if (!group.grouped) continue;
      (_groupPrices[group.id] ??= TextEditingController()).text =
          _prices[group.id]?.text ?? '';
      (_groupNormals[group.id] ??= TextEditingController()).text =
          _normals[group.id]?.text ?? '';
      _groupModes[group.id] = RowPriceMode.each;
    }
  }

  /// The rows hold exactly the request's items.
  bool _sameItems(PackageRequest request) {
    final shown = [for (final g in _groups) ...g.pieceIds]..sort();
    final now = [for (final piece in request.pieces) piece.id]..sort();
    return shown.join('\u0001') == now.join('\u0001');
  }

  /// A group's box, written into every item of the group exactly as if
  /// each had been typed (the check and the payload read the items).
  void _writeGroup(RequestGroup group) {
    final mode = _groupModes[group.id] ?? RowPriceMode.each;
    groupPriceToItems(
      _groupPrices[group.id]?.text ?? '',
      mode,
      group.pieceIds,
    ).forEach((id, text) => _prices[id]?.text = text);
    groupPriceToItems(
      _groupNormals[group.id]?.text ?? '',
      mode,
      group.pieceIds,
    ).forEach((id, text) => _normals[id]?.text = text);
  }

  /// "Price separately": the group's items get one row each again (what
  /// each item holds does not change).
  void _splitGroup(RequestGroup group) {
    setState(() {
      _split.add(group.id);
      _groups = [
        for (final g in _groups)
          if (g.id == group.id)
            for (final id in g.pieceIds) RequestGroup([id])
          else
            g,
      ];
    });
  }

  /// More options opens by itself on an error of its own.
  void _openMoreOnErrors() {
    if (moreOptionsOpenAtStart(
      errors: _errors,
      missing: _missing,
      invalid: _invalid,
    )) {
      _moreOpen = true;
    }
  }

  String _sentPriceText(AppLocalizations l10n, PackageRequest request) {
    final last = storedPerKg(request);
    if (last != null && last.tenths == null) {
      return perKgShortText(
        l10n,
        last,
        Localizations.localeOf(context).languageCode,
      );
    }
    final cents = askPriceSent(request);
    return cents == null ? '—' : formatRequestCents(cents);
  }

  Widget _content(AppLocalizations l10n, PackageRequest request) {
    final closed = _lock == _LockState.closed;
    final progress = priceProgressOf(request);
    final sentView = !closed && progress != PriceProgress.none && !_changing;
    List<Widget> children;
    if (closed) {
      children = _closedView(l10n, request);
    } else if (sentView) {
      children = _sentView(l10n, request, progress);
    } else {
      children = _formView(l10n, request);
    }
    final handling = request.handling;
    final bestAsk = handling?.bestPriceAsk;
    if (!closed && handling != null) {
      children = [
        HandledRequestTags(request: request),
        if (handling.bestPriceOpen && bestAsk != null)
          BestPriceCard(
            businessId: widget.businessId,
            requestId: request.id,
            ask: bestAsk,
            service: _service,
            answerByMs: request.ask?.answerByMs,
            onAnswered: () {
              if (mounted) Navigator.of(context).maybePop();
            },
          ),
        ...children,
      ];
    }
    return ListView(
      key: const Key('estimate-screen'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      children: children,
    );
  }

  /// The sticky bar under the page (in the Scaffold, so messages show
  /// above it): none while loading or once closed.
  Widget? _barFor(AppLocalizations l10n, PackageRequest? request) {
    if (request == null || _lock == _LockState.closed) return null;
    final sentView =
        priceProgressOf(request) != PriceProgress.none && !_changing;
    return _bottomBar(l10n, request, sentView: sentView);
  }

  /// The info box (contract §1.3), customer details, and the whole-request
  /// questions under it.
  List<Widget> _infoBox(AppLocalizations l10n, PackageRequest request) {
    final locale = dateLocaleOf(context);
    if (request.ask != null && !isChosenAskChild(request)) {
      return [
        _AskFacts(request: request, locale: locale),
        // Questions about one item show on that item's row.
        if (isOpenAskChild(request) &&
            request.ask!.questions.any((q) => q.pieceId.isEmpty))
          AskQuestionsBlock(
            questions: [
              for (final q in request.ask!.questions)
                if (q.pieceId.isEmpty) q,
            ],
            languageCode: locale,
          ),
        if (isOpenAskChild(request))
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                key: const Key('ask-ask-question'),
                style: _pillStyle,
                onPressed:
                    _busy.isEmpty &&
                        request.ask!.questions.length < askQuestionsPerBusiness
                    ? _askQuestion
                    : null,
                icon: const Icon(Icons.chat_bubble_outline, size: 18),
                label: Text(l10n.askAskQuestion),
              ),
            ),
          ),
      ];
    }
    return [
      _CustomerFacts(
        request: request,
        locale: locale,
        onCall: _call,
        businessId: widget.businessId,
        service: _service,
      ),
    ];
  }

  /// Guinea -> USA: picked up or mailed on, and the drop-off address to
  /// share (docs/GUINEA_TO_USA.md section 9.3).
  Widget _toUsCard(PackageRequest request) => ToUsBizStaffCard(
    businessId: widget.businessId,
    request: request,
    service: widget.toUsService,
    openLink: widget.onOpenLink ?? openToUsWhatsApp,
  );

  Widget? _talkButton(PackageRequest request) {
    if (!request.messages.showsTalk) return null;
    // Voice and typed messages with the customer (docs/REQUEST_VOICE.md).
    return RequestTalkButton(
      forBusiness: true,
      unread: request.messages.unreadForBusiness,
      onTap: () => openRequestMessages(
        context,
        requestId: request.id,
        asCustomer: false,
        businessId: widget.businessId,
        customerLanguage: request.customerLanguage,
        service: _service,
      ),
    );
  }

  Widget _payNow(PackageRequest request) => BusinessPayNowSection(
    request: request,
    canRefund: _canRefund,
    busy: _payBusy,
    onResend: _resendLink,
    onRefund: _refund,
  );

  Widget _photoAsk(PackageRequest request) => StaffPhotoAskCard(
    request: request,
    locale: dateLocaleOf(context),
    nowMs: _now,
    busy: _photoAskBusy,
    retryAtMs: _photoRetryAtMs,
    answer: _photoAnswer,
    onAsk: _askForPhoto,
  );

  Widget? _bargain(PackageRequest request) =>
      request.bargain.bargain != null && request.totalCents != null
      ? BargainBusinessCard(
          bargain: request.bargain.bargain,
          totalCents: request.totalCents!,
          busy: _busy.isNotEmpty,
          onAnswer: _answerBargain,
        )
      : null;

  List<Widget> _history(AppLocalizations l10n, PackageRequest request) => [
    RequestSectionTitle(l10n.lotHistory),
    _History(request: request, locale: dateLocaleOf(context)),
  ];

  /// Section 1: an open request (and "Change my price").
  List<Widget> _formView(AppLocalizations l10n, PackageRequest request) {
    final locale = dateLocaleOf(context);
    final editing = _lock == _LockState.mine && !_stale;
    final other = _otherLock;
    final lapsed = other != null && !other.isLive(_now);
    final kgScope = _kgScope(request);
    final kgActive = _kgActive(request);
    final oneTotal = _oneTotal && request.pieces.length > 1 && !kgActive;
    final byId = {for (final piece in request.pieces) piece.id: piece};
    final talk = _talkButton(request);
    final bargain = _bargain(request);
    return [
      if (_lock == _LockState.mine)
        RequestBanner(
          key: const Key('estimate-lock-mine'),
          text: l10n.prqLockMine,
          icon: Icons.edit_note,
        ),
      if (_lock == _LockState.other && other != null)
        RequestBanner(
          key: const Key('estimate-lock-other'),
          text: lapsed
              ? l10n.prqLockLapsed(other.name)
              : [
                  if (_lockLost) l10n.prqLockLost,
                  l10n.prqLockOther(
                    other.name,
                    displayTime(
                      DateTime.fromMillisecondsSinceEpoch(other.untilMs),
                      locale,
                    ),
                  ),
                ].join(' '),
          icon: Icons.lock_outline,
          color: AppColors.warn,
          action: lapsed
              ? FilledButton(
                  key: const Key('estimate-take-over'),
                  onPressed: _busy.isEmpty ? _takeOver : null,
                  child: Text(l10n.prqTakeOver),
                )
              : null,
        ),
      if (_stale && _lock == _LockState.mine)
        RequestBanner(
          key: const Key('estimate-stale'),
          text: l10n.prqStaleBanner,
          icon: Icons.update,
          color: AppColors.warn,
          action: OutlinedButton(
            key: const Key('estimate-refresh'),
            onPressed: _refresh,
            child: Text(l10n.prqRefresh),
          ),
        ),
      ..._infoBox(l10n, request),
      _toUsCard(request),
      if (!isOpenAskChild(request)) _photoAsk(request),
      ?bargain,
      ?talk,
      _payNow(request),
      RequestSectionTitle(
        l10n.brsWhatTheySend,
        leading: const Icon(
          Icons.inventory_2_outlined,
          size: 20,
          color: AppColors.cobalt,
        ),
      ),
      // docs/PRICE_PER_KG.md: by air, a price per kg or one price.
      if (kgScope.offered)
        PerKgModeSwitch(
          perKg: _kgOn,
          enabled: editing && _busy.isEmpty,
          onChanged: (on) => setState(() {
            _kgOn = on;
            _kgError = '';
          }),
        ),
      for (final group in _groups)
        if (byId[group.pieceIds.first] != null)
          _groupRow(
            l10n,
            request,
            group,
            [for (final id in group.pieceIds) ?byId[id]],
            editing: editing,
            oneTotal: oneTotal,
            kgScope: kgScope,
            kgActive: kgActive,
          ),
      if (_errors.contains('estimate_piece_missing'))
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.sm),
          child: Text(
            l10n.prqErrPieceMissing,
            style: const TextStyle(fontSize: 12, color: AppColors.errorRed),
          ),
        ),
      if (kgActive)
        PerKgEditor(
          scope: kgScope,
          price: _kgPrice,
          from: _kgFrom,
          lowerPrice: _kgLower,
          devices: _kgDeviceFields(kgScope),
          normals: _kgNormalFields(kgScope),
          lowerOn: _kgLowerOn,
          remember: _kgRemember,
          enabled: editing && _busy.isEmpty,
          draft: () => _kgDraft,
          onLowerOn: (on) => setState(() {
            _kgLowerOn = on;
            _kgError = '';
          }),
          onRemember: (on) => setState(() => _kgRemember = on),
          error: _kgError.isEmpty ? null : perKgErrorText(l10n, _kgError),
          showPreview: false,
          showRemember: false,
        ),
      if (kgActive) _kgTotalLine(l10n, request, kgScope),
      if (editing) _raiseBox(l10n, request),
      const SizedBox(height: AppSpacing.md),
      _MoreOptionsHeader(
        open: _moreOpen,
        onTap: () => setState(() => _moreOpen = !_moreOpen),
      ),
      if (_moreOpen)
        ..._moreOptions(
          l10n,
          request,
          editing: editing,
          oneTotal: oneTotal,
          kgScope: kgScope,
          kgActive: kgActive,
        ),
      // Required, so never under More options: just above the bottom bar,
      // as on the website (docs/BUSINESS_REQUEST_SIMPLE.md).
      if (request.isOpen && !request.isCardOrder) ...[
        const SizedBox(height: AppSpacing.md),
        ArriveInAboutField(
          key: const Key('estimate-arrive'),
          mode: _arriveMode(request),
          transit: _transit,
          today: _today,
          neededBy: request.neededBy,
          canMeetValue: _canMeet,
          enabled: editing && _busy.isEmpty,
          showError: _transitError,
          onTransit: (t) => setState(() {
            _transit = t;
            _transitError = false;
            _guessCanMeet();
          }),
          onCanMeet: (c) => setState(() {
            _canMeet = c;
            _canMeetTouched = true;
          }),
        ),
      ],
    ];
  }

  Map<String, TextEditingController> _kgDeviceFields(PerKgScope scope) => {
    for (final row in scope.deviceRows)
      row.key: _kgDevices[row.key] ??= TextEditingController(),
  };

  Map<String, TextEditingController> _kgNormalFields(PerKgScope scope) => {
    for (final row in scope.deviceRows)
      row.key: _kgNormals[row.key] ??= TextEditingController(),
  };

  /// By air: what the price per kg comes to with the rest.
  Widget _kgTotalLine(
    AppLocalizations l10n,
    PackageRequest request,
    PerKgScope kgScope,
  ) => ListenableBuilder(
    listenable: Listenable.merge([
      _kgPrice,
      _kgFrom,
      _kgLower,
      ..._kgDevices.values,
      ..._prices.values,
      _pickupFee,
    ]),
    builder: (context, _) {
      final check = _check(request);
      final unknown = kgScope.tenths == null;
      // While nobody knows the weight and nothing else is priced, the
      // example under More options already says it.
      if (unknown && check.ok && check.totalCents == 0) {
        return const SizedBox.shrink();
      }
      final total = _formTotal(request, check);
      return Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
        child: Row(
          children: [
            Expanded(
              child: Text(
                unknown
                    ? l10n.kgTotalIf(
                        kgText(
                          perKgExampleTenths,
                          Localizations.localeOf(context).languageCode,
                        ),
                      )
                    : l10n.kgEstimatedTotal,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
            Text(
              total == null ? '—' : formatRequestCents(total),
              key: const Key('per-kg-form-total'),
              style: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w700,
                color: AppColors.cobaltDeep,
              ),
            ),
          ],
        ),
      );
    },
  );

  /// A higher price than the last one says why (docs/REQUEST_FIXES.md §2).
  Widget _raiseBox(AppLocalizations l10n, PackageRequest request) =>
      ListenableBuilder(
        listenable: Listenable.merge([
          _total,
          _pickupFee,
          ..._prices.values,
          _kgPrice,
          _kgFrom,
          _kgLower,
          ..._kgDevices.values,
        ]),
        builder: (context, _) {
          final check = _check(request);
          if (!_raising(request, check)) return const SizedBox.shrink();
          final last = storedPerKg(request);
          return _RaiseBox(
            // Per kg, the last price is its price per kg, not a total for
            // an example weight.
            lastTotal: last != null && last.tenths == null
                ? perKgShortText(
                    l10n,
                    last,
                    Localizations.localeOf(context).languageCode,
                  )
                : formatRequestCents(request.estimate!.totalCents),
            reason: _raiseReason,
            text: _raiseText,
            enabled: _busy.isEmpty,
            error: _errors.contains('raise_reason_required')
                ? l10n.rfxRaiseErrRequired
                : _errors.contains('raise_reason_invalid')
                ? l10n.rfxRaiseErrInvalid
                : null,
            onReason: (value) => setState(() {
              _raiseReason = value;
              _errors = {..._errors}
                ..remove('raise_reason_required')
                ..remove('raise_reason_invalid');
            }),
          );
        },
      );

  /// One row of "What they send" (contract §1.4).
  Widget _groupRow(
    AppLocalizations l10n,
    PackageRequest request,
    RequestGroup group,
    List<RequestPiece> pieces, {
    required bool editing,
    required bool oneTotal,
    required PerKgScope kgScope,
    required bool kgActive,
  }) {
    final piece = pieces.first;
    final ids = [for (final p in pieces) p.id];
    final grouped = pieces.length > 1;
    final enabled = editing && _busy.isEmpty;
    bool any(Set<String> set) => ids.any(set.contains);
    final missing = any(_missing);
    final zero = any(_zero);
    final invalid = any(_invalid);
    final normalBelow = any(_normalBelow);
    final normalInvalid = ids.any((id) => _invalid.contains('normal:$id'));
    final several = _several(request, piece);
    return _PiecePriceRow(
      key: Key('estimate-row:${group.id}'),
      piece: piece,
      pieces: pieces,
      controller: grouped
          ? _groupPrices[group.id] ??= TextEditingController()
          : _prices[piece.id] ??= TextEditingController(),
      onTyped: grouped ? (_) => _writeGroup(group) : null,
      enabled: enabled,
      service: _service,
      declined: ids.every(_declined.contains),
      onDeclined: enabled && requestMayDeclineLines(request)
          ? (on) => setState(() {
              _declined = {..._declined};
              on ? _declined.addAll(ids) : _declined.removeAll(ids);
              _missing = {..._missing}..removeAll(ids);
              _zero = {..._zero}..removeAll(ids);
              _invalid = {..._invalid}..removeAll(ids);
              _errors = {..._errors}..remove('estimate_all_declined');
            })
          : null,
      questions: [
        for (final p in pieces) ...requestQuestionsAbout(request, p.id),
      ],
      languageCode: dateLocaleOf(context),
      onAsk:
          _busy.isEmpty &&
              requestMayAskAbout(
                request,
                piece.id,
                limit: askQuestionsPerBusiness,
              )
          ? () => _askAboutItem(piece)
          : null,
      listCents: requestListCents(request, piece),
      oneTotal: oneTotal,
      perKgTag: kgActive && kgScope.coveredIds.contains(piece.id)
          ? (kgScope.weighedIds.contains(piece.id)
                ? l10n.kgPricedByWeight
                : l10n.kgPricedBelow)
          : null,
      several: grouped ? pieces.length : several,
      mode: grouped
          ? _groupModes[group.id] ?? RowPriceMode.each
          : _rowModes[piece.id] ?? RowPriceMode.each,
      onMode: (mode) => setState(() {
        if (grouped) {
          _groupModes[group.id] = mode;
          _writeGroup(group);
        } else {
          _rowModes[piece.id] = mode;
        }
      }),
      showFree: _freeOn,
      showNormal: _normalOn,
      free: ids.every(_free.contains),
      onFree: (on) => setState(() {
        _free = {..._free};
        on ? _free.addAll(ids) : _free.removeAll(ids);
        _zero = {..._zero}..removeAll(ids);
        _missing = {..._missing}..removeAll(ids);
      }),
      normalController: grouped
          ? _groupNormals[group.id] ??= TextEditingController()
          : _normals[piece.id] ??= TextEditingController(),
      normalError: normalBelow
          ? l10n.pclErrNormalBelow
          : normalInvalid
          ? l10n.prqPriceInvalid
          : null,
      error: missing || zero
          ? (zero ? l10n.pclErrPieceRequired : l10n.prqPriceRequired)
          : invalid
          ? l10n.prqPriceInvalid
          : null,
      onSplit: grouped && enabled ? () => _splitGroup(group) : null,
    );
  }

  /// "More options" opened (contract §1.6).
  List<Widget> _moreOptions(
    AppLocalizations l10n,
    PackageRequest request, {
    required bool editing,
    required bool oneTotal,
    required PerKgScope kgScope,
    required bool kgActive,
  }) {
    final locale = dateLocaleOf(context);
    final enabled = editing && _busy.isEmpty;
    final pieceRows = [
      for (final piece in request.pieces)
        if (!(kgActive && kgScope.coveredIds.contains(piece.id))) piece,
    ];
    final anyQuoted = pieceRows.any(
      (piece) => requestListCents(request, piece) == null,
    );
    return [
      const SizedBox(height: AppSpacing.sm),
      if (request.pieces.length > 1 && !kgActive)
        _OneTotalSwitch(
          value: _oneTotal,
          enabled: enabled,
          onChanged: (on) => setState(() {
            _oneTotal = on;
            _oneTotalTouched = true;
            _errors = {..._errors}..remove('total_required');
          }),
        ),
      if (oneTotal && _declined.length < request.pieces.length)
        _TotalRow(
          controller: _total,
          enabled: enabled,
          error:
              _errors.contains('total_required') || _missing.contains('total')
              ? l10n.pclErrTotalRequired
              : _invalid.contains('total')
              ? l10n.prqPriceInvalid
              : null,
        ),
      if (!oneTotal && pieceRows.isNotEmpty)
        _OptionSwitch(
          switchKey: const Key('estimate-free-on'),
          icon: Icons.card_giftcard_outlined,
          label: l10n.brsItemFree,
          value: _freeOn,
          enabled: enabled,
          onChanged: (on) => setState(() {
            _freeOn = on;
            if (!on) _free = {};
          }),
        ),
      if (anyQuoted)
        _OptionSwitch(
          switchKey: const Key('estimate-normal-on'),
          icon: Icons.local_offer_outlined,
          label: l10n.brsShowNormal,
          value: _normalOn,
          enabled: enabled,
          onChanged: (on) => setState(() {
            _normalOn = on;
            if (!on) {
              for (final c in [..._normals.values, ..._groupNormals.values]) {
                c.text = '';
              }
            }
          }),
        ),
      // "Discount if they send everything": only when there is a discount
      // (docs/DISCOUNT_FOR_EVERYTHING.md).
      ListenableBuilder(
        listenable: Listenable.merge([
          _total,
          ..._prices.values,
          ..._normals.values,
        ]),
        builder: (context, _) {
          final preview = estimateDiscountPreview(request, _check(request));
          if (preview == null) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.pclPreviewDiscount(
                    formatRequestCents(preview.normalCents),
                    formatRequestCents(preview.itemsCents),
                    formatRequestCents(preview.savedCents),
                  ),
                  key: const Key('estimate-discount-preview'),
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppColors.sage,
                  ),
                ),
                CheckboxListTile(
                  key: const Key('estimate-for-all'),
                  value: _forAll,
                  onChanged: enabled
                      ? (on) => setState(() => _forAll = on ?? false)
                      : null,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(
                    l10n.dfeOnlyIfAll,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                  subtitle: Text(
                    l10n.dfeOnlyIfAllHint,
                    style: const TextStyle(
                      fontSize: 12.5,
                      height: 1.3,
                      color: AppColors.muted,
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
      if (request.isCollect) ...[
        const SizedBox(height: AppSpacing.sm),
        TextField(
          key: const Key('estimate-pickup-fee'),
          controller: _pickupFee,
          enabled: enabled,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: [
            FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
          ],
          decoration: InputDecoration(
            labelText: l10n.prqPickupFeeField,
            prefixText: r'$ ',
            errorText: _errors.contains('pickup_fee_invalid')
                ? l10n.prqErrPickupFee
                : null,
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        OutlinedButton.icon(
          key: const Key('estimate-schedule-day'),
          onPressed: editing ? _pickScheduleDay : null,
          icon: const Icon(Icons.event_outlined, size: 18),
          label: Text(
            _scheduleDate.isEmpty
                ? l10n.prqPickupScheduleDay
                : _scheduleWindow.isEmpty
                ? requestDayText(_scheduleDate, locale)
                : l10n.prqDayWindow(
                    requestDayText(_scheduleDate, locale),
                    requestWindowLabel(l10n, _scheduleWindow),
                  ),
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: 6,
          children: [
            for (final w in requestPickupWindows)
              ChoiceChip(
                key: Key('estimate-window:$w'),
                label: Text(requestWindowLabel(l10n, w)),
                selected: _scheduleWindow == w,
                onSelected: editing
                    ? (_) => setState(() => _scheduleWindow = w)
                    : null,
              ),
          ],
        ),
        if (_errors.contains('pickup_schedule_invalid'))
          Padding(
            key: const Key('estimate-schedule-error'),
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.prqErrPickupSchedule,
              style: const TextStyle(fontSize: 12, color: AppColors.errorRed),
            ),
          ),
      ],
      const SizedBox(height: AppSpacing.md),
      TextField(
        key: const Key('estimate-note'),
        controller: _note,
        enabled: enabled,
        maxLength: requestMaxNote,
        minLines: 1,
        maxLines: 3,
        textCapitalization: TextCapitalization.sentences,
        decoration: InputDecoration(
          labelText: l10n.prqNoteToCustomer,
          counterText: '',
          errorText: _errors.contains('text_too_long')
              ? l10n.prqErrTextTooLong
              : null,
        ),
      ),
      if (kgActive) ...[
        PerKgReadsPreview(
          scope: kgScope,
          price: _kgPrice,
          from: _kgFrom,
          lowerPrice: _kgLower,
          devices: _kgDeviceFields(kgScope),
          normals: _kgNormalFields(kgScope),
          draft: () => _kgDraft,
        ),
        PerKgRememberTick(
          remember: _kgRemember,
          enabled: enabled,
          onRemember: (on) => setState(() => _kgRemember = on),
        ),
      ],
      if (isOpenAskChild(request) && _usual != null) ...[
        const SizedBox(height: AppSpacing.md),
        _UsualBox(usual: _usual!),
      ],
      if (isOpenAskChild(request))
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.sm),
          child: Text(
            '${l10n.askNeverSee} ${l10n.askHeld48} ${l10n.rfxCorrectNote}',
            key: const Key('ask-private-note'),
            style: const TextStyle(
              fontSize: 12.5,
              height: 1.3,
              color: AppColors.muted,
            ),
          ),
        ),
      ..._history(l10n, request),
    ];
  }

  /// Section 2: a price was sent (contract §2).
  List<Widget> _sentView(
    AppLocalizations l10n,
    PackageRequest request,
    PriceProgress progress,
  ) {
    final talk = _talkButton(request);
    final bargain = _bargain(request);
    return [
      _PriceProgressSteps(progress: progress),
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.brsYourPrice,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
            Text(
              _sentPriceText(l10n, request),
              key: const Key('estimate-sent-price'),
              style: const TextStyle(
                fontSize: 30,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.5,
                color: AppColors.ink,
              ),
            ),
          ],
        ),
      ),
      ?bargain,
      if (!isOpenAskChild(request)) _photoAsk(request),
      ?talk,
      _payNow(request),
      if (request.status == requestStatusEstimateSent &&
          request.estimate != null &&
          !isOpenAskChild(request) &&
          !request.contactSealed)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.sm),
          child: OutlinedButton.icon(
            key: const Key('estimate-agreed-by-phone'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            onPressed: _busy.isEmpty ? _agreedByPhone : null,
            icon: _busy == 'phone'
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.phone_in_talk_outlined, size: 18),
            label: Text(l10n.prqAgreedByPhone),
          ),
        ),
      RequestSectionTitle(
        l10n.brsWhatTheySend,
        leading: const Icon(
          Icons.inventory_2_outlined,
          size: 20,
          color: AppColors.cobalt,
        ),
      ),
      RequestCard(
        key: const Key('estimate-sent-items'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: _itemLines(l10n, request, boxes: true),
        ),
      ),
      ..._infoBox(l10n, request),
      _toUsCard(request),
      ..._history(l10n, request),
    ];
  }

  /// What they send, read only: a line per row with the price sent (and a
  /// sized box's picture, size and inches when [boxes]).
  List<Widget> _itemLines(
    AppLocalizations l10n,
    PackageRequest request, {
    bool boxes = false,
  }) {
    final byId = {for (final piece in request.pieces) piece.id: piece};
    return [
      for (final group in _groups)
        if (byId[group.pieceIds.first] case final piece?) ...[
          _ClosedItemLine(
            key: Key('estimate-closed-item:${group.id}'),
            title: requestPieceTitle(l10n, piece),
            icon: requestPieceKindIcon(piece.kind),
            count: group.count,
            price: _closedPriceText(l10n, request, group),
          ),
          if (boxes && piece.isSizedBox)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: BoxPieceDetail(piece: piece),
            ),
        ],
    ];
  }

  /// Section 3: closed or declined - a summary, no inputs (contract §3).
  List<Widget> _closedView(AppLocalizations l10n, PackageRequest request) {
    final locale = dateLocaleOf(context);
    final rank = request.ask?.rank;
    final last = request.history.isEmpty ? null : request.history.last.at;
    final talk = _talkButton(request);
    final line = switch (closedReasonOf(request)) {
      ClosedReason.noChoice => l10n.brsNoChoice,
      ClosedReason.choseOther => l10n.brsChoseOther,
      ClosedReason.youDeclined => l10n.brsYouDeclined,
      ClosedReason.noAnswer => l10n.askOutcomeNoAnswer,
      ClosedReason.customerSaidNo => l10n.prqStatusCustomerDeclined,
      ClosedReason.other =>
        request.isCardOrder && request.isOpen
            ? l10n.prqErrCardOrder
            : requestStatusLabel(l10n, request.status),
    };
    final lowest = closedWasLowest(request);
    return [
      RequestCard(
        key: const Key('estimate-closed'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.lock_outline,
                  size: 20,
                  color: AppColors.muted,
                ),
                const SizedBox(width: AppSpacing.sm),
                Text(
                  l10n.brsClosed,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              line,
              key: const Key('estimate-closed-line'),
              style: const TextStyle(
                fontSize: 14,
                height: 1.3,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: _SummaryTile(
                    tileKey: const Key('estimate-closed-price'),
                    label: l10n.brsYourPrice,
                    value: _sentPriceText(l10n, request),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: _SummaryTile(
                    tileKey: const Key('estimate-closed-result'),
                    label: l10n.brsResult,
                    value: rank == null
                        ? requestStatusLabel(l10n, request.status)
                        : lowest
                        ? l10n.brsLowestOf(rank.of)
                        : l10n.brsRankOf(rank.position, rank.of),
                    color: lowest ? AppColors.sage : AppColors.ink,
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            ..._itemLines(l10n, request),
            if (last != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Row(
                  children: [
                    const Icon(
                      Icons.event_outlined,
                      size: 16,
                      color: AppColors.muted,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      displayDateTime(last, locale),
                      key: const Key('estimate-closed-date'),
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
      ..._infoBox(l10n, request),
      _toUsCard(request),
      ?talk,
      _payNow(request),
      ..._history(l10n, request),
    ];
  }

  /// What the business sent for one row of the closed summary.
  String _closedPriceText(
    AppLocalizations l10n,
    PackageRequest request,
    RequestGroup group,
  ) {
    final estimate = request.estimate;
    if (group.pieceIds.every(_declined.contains)) return l10n.brsNotTaken;
    if (estimate == null) return '—';
    if (group.pieceIds.every(estimate.freeIds.contains)) return l10n.pclFree;
    final cents = [for (final id in group.pieceIds) estimate.pieceCents[id]];
    if (cents.any((c) => c == null)) return '—';
    final total = cents.fold<int>(0, (sum, c) => sum + c!);
    if (group.count > 1 && cents.every((c) => c == cents.first)) {
      return '${group.count} × ${formatRequestCents(cents.first!)} = '
          '${formatRequestCents(total)}';
    }
    return formatRequestCents(total);
  }

  /// The sticky bottom bar (contract §1.7): Total, the main button, and a
  /// quiet "Not for us" under it.
  Widget _bottomBar(
    AppLocalizations l10n,
    PackageRequest request, {
    required bool sentView,
  }) {
    final editing = _lock == _LockState.mine && !_stale;
    final mayDecline =
        (request.status == requestStatusNew ||
            request.status == requestStatusEstimateSent) &&
        !request.isCardOrder;
    // Laawol took their final price (docs/LAAWOL_HANDLES.md): nothing to
    // send or change.
    final mainShown =
        request.isOpen &&
        !request.isCardOrder &&
        !(request.handling?.isFinal ?? false);
    final allDeclined = _declined.length >= request.pieces.length;
    final total = sentView
        ? Text(
            _sentPriceText(l10n, request),
            key: const Key('estimate-bar-total'),
            style: _barTotalStyle,
          )
        : ListenableBuilder(
            listenable: Listenable.merge([
              _total,
              _pickupFee,
              ..._prices.values,
              _kgPrice,
              _kgFrom,
              _kgLower,
              ..._kgDevices.values,
            ]),
            builder: (context, _) {
              final check = _check(request);
              final int? cents;
              if (_kgActive(request)) {
                cents = _formTotal(request, check);
              } else if (check.ok) {
                cents = check.totalCents;
              } else {
                cents = typedTotalCents(
                  lineTotals: _lineTotals(request, _prices),
                  excluded: {..._declined, ..._free},
                  pickupFee: _pickupFee.text,
                  oneTotal: _oneTotal && request.pieces.length > 1,
                  total: _total.text,
                );
              }
              return Text(
                cents == null ? '—' : formatRequestCents(cents),
                key: const Key('estimate-bar-total'),
                style: _barTotalStyle,
              );
            },
          );
    return Container(
      key: const Key('estimate-bar'),
      decoration: const BoxDecoration(
        color: AppColors.paper,
        border: Border(top: BorderSide(color: AppColors.rule)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xs,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!sentView && _declined.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Text(
                    allDeclined
                        ? l10n.rfxNoneTaken
                        : l10n.rfxTakenOf(
                            request.pieces.length - _declined.length,
                            request.pieces.length,
                          ),
                    key: const Key('estimate-taken'),
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.3,
                      fontWeight: allDeclined
                          ? FontWeight.w600
                          : FontWeight.w400,
                      color: allDeclined ? AppColors.errorRed : AppColors.muted,
                    ),
                  ),
                ),
              Row(
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        l10n.brsTotal,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.muted,
                        ),
                      ),
                      total,
                    ],
                  ),
                  const SizedBox(width: AppSpacing.md),
                  if (mainShown)
                    Expanded(
                      child: sentView
                          ? RequestPrimaryButton(
                              key: const Key('estimate-change-price'),
                              label: l10n.askChangeMyPrice,
                              icon: Icons.edit_outlined,
                              onTap: () => setState(() => _changing = true),
                            )
                          : RequestPrimaryButton(
                              key: const Key('estimate-send'),
                              label: isOpenAskChild(request)
                                  ? (askListPriceSent(request) ||
                                            request.estimate != null
                                        ? l10n.askChangeMyPrice
                                        : l10n.askSendPrice)
                                  : l10n.prqSendEstimate,
                              icon: Icons.send_outlined,
                              busyLabel: l10n.prqSending,
                              busy: _busy == 'send',
                              onTap: editing && _busy.isEmpty ? _send : null,
                            ),
                    ),
                ],
              ),
              if (mayDecline)
                Center(
                  child: TextButton(
                    key: const Key('estimate-decline'),
                    style: TextButton.styleFrom(
                      foregroundColor: AppColors.muted,
                      minimumSize: const Size(88, 44),
                    ),
                    onPressed: _busy.isEmpty ? _decline : null,
                    child: _busy == 'decline'
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text(
                            isOpenAskChild(request)
                                ? l10n.askNotForUs
                                : l10n.prqDecline,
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

const _barTotalStyle = TextStyle(
  fontSize: 22,
  fontWeight: FontWeight.w800,
  letterSpacing: -0.3,
  color: AppColors.ink,
);

/// Small rounded buttons on a row: 44 px high at least.
final ButtonStyle _pillStyle = OutlinedButton.styleFrom(
  minimumSize: const Size(0, 44),
  padding: const EdgeInsets.symmetric(horizontal: 14),
  shape: const StadiumBorder(),
  visualDensity: VisualDensity.compact,
);

/// "More options": one tappable row with a sliders icon.
class _MoreOptionsHeader extends StatelessWidget {
  const _MoreOptionsHeader({required this.open, required this.onTap});

  final bool open;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Material(
      color: AppColors.paper,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        side: const BorderSide(color: AppColors.rule),
      ),
      child: InkWell(
        key: const Key('estimate-more'),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 52),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: Row(
              children: [
                const Icon(Icons.tune, size: 20, color: AppColors.cobalt),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(
                    l10n.brsMoreOptions,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                Icon(
                  open ? Icons.expand_less : Icons.expand_more,
                  color: AppColors.muted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// One On/Off choice under More options.
class _OptionSwitch extends StatelessWidget {
  const _OptionSwitch({
    required this.switchKey,
    required this.icon,
    required this.label,
    required this.value,
    required this.enabled,
    required this.onChanged,
  });

  final Key switchKey;
  final IconData icon;
  final String label;
  final bool value;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => RequestCard(
    child: SwitchListTile.adaptive(
      key: switchKey,
      contentPadding: EdgeInsets.zero,
      secondary: Icon(icon, color: AppColors.cobalt),
      value: value,
      onChanged: enabled ? onChanged : null,
      title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
    ),
  );
}

/// Price sent -> They choose -> They pay (contract §2.1).
class _PriceProgressSteps extends StatelessWidget {
  const _PriceProgressSteps({required this.progress});

  final PriceProgress progress;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final current = priceProgressStep(progress);
    final labels = [l10n.brsStepSent, l10n.brsStepChoose, l10n.brsStepPay];
    return RequestCard(
      key: const Key('estimate-progress'),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < labels.length; i++)
            Expanded(
              child: Column(
                key: Key(
                  'estimate-step:$i:${i < current
                      ? 'done'
                      : i == current
                      ? 'current'
                      : 'todo'}',
                ),
                children: [
                  _StepDot(index: i, done: i < current, current: i == current),
                  const SizedBox(height: 6),
                  Text(
                    labels[i],
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: i == current
                          ? FontWeight.w700
                          : FontWeight.w500,
                      color: i <= current ? AppColors.ink : AppColors.muted,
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

class _StepDot extends StatelessWidget {
  const _StepDot({
    required this.index,
    required this.done,
    required this.current,
  });

  final int index;
  final bool done;
  final bool current;

  @override
  Widget build(BuildContext context) {
    if (done) {
      return const CircleAvatar(
        radius: 16,
        backgroundColor: AppColors.sage,
        child: Icon(Icons.check, size: 18, color: Colors.white),
      );
    }
    return Container(
      width: 32,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: AppColors.paper,
        border: Border.all(
          color: current ? AppColors.cobalt : AppColors.rule,
          width: current ? 3 : 1.5,
        ),
      ),
      child: Text(
        '${index + 1}',
        style: TextStyle(
          fontWeight: FontWeight.w700,
          color: current ? AppColors.cobalt : AppColors.muted,
        ),
      ),
    );
  }
}

/// A tile of the closed summary: "Your price $620", "Lowest of 2".
class _SummaryTile extends StatelessWidget {
  const _SummaryTile({
    required this.tileKey,
    required this.label,
    required this.value,
    this.color = AppColors.ink,
  });

  final Key tileKey;
  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(AppSpacing.md),
    decoration: BoxDecoration(
      color: AppColors.cream,
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      border: Border.all(color: AppColors.hairline),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 12, color: AppColors.muted),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          key: tileKey,
          style: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w700,
            color: color,
          ),
        ),
      ],
    ),
  );
}

/// One row of the closed summary: what it was and the price sent.
class _ClosedItemLine extends StatelessWidget {
  const _ClosedItemLine({
    super.key,
    required this.title,
    required this.icon,
    required this.count,
    required this.price,
  });

  final String title;
  final IconData icon;
  final int count;
  final String price;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      children: [
        Icon(icon, size: 18, color: AppColors.cobalt),
        const SizedBox(width: AppSpacing.sm),
        Expanded(
          child: Text(
            count > 1 ? '$title × $count' : title,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
        ),
        const SizedBox(width: AppSpacing.sm),
        // "3 × $60.00 = $180.00" wraps on a narrow phone.
        Flexible(
          child: Text(
            price,
            textAlign: TextAlign.end,
            style: const TextStyle(fontSize: 14, color: AppColors.ink),
          ),
        ),
      ],
    ),
  );
}

/// An ask child: the area, who it is open to, never a name or a number.
class _AskFacts extends StatelessWidget {
  const _AskFacts({required this.request, required this.locale});

  final PackageRequest request;
  final String locale;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // On an ask the day is asked once the customer has chosen: no day yet
    // is the normal case, not something to flag.
    final when = request.isCollect && request.handoffDay.isNotEmpty
        ? l10n.prqCollectOn(
            requestDayText(request.handoffDay, locale),
            requestWindowLabel(l10n, request.handoffWindow),
          )
        : '';
    return RequestCard(
      key: const Key('ask-facts'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _TripChip(request: request),
          Row(
            children: [
              Expanded(
                child: Text(
                  request.isCollect ? l10n.prqBizCollect : l10n.prqBizBringIn,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              // A closed ask says how it ended in its own card below:
              // "Customer said no" beside it would say something else.
              if (isOpenAskChild(request))
                RequestStatusPill(status: request.status),
            ],
          ),
          if (when.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                when,
                key: const Key('estimate-when'),
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          const SizedBox(height: 6),
          AskOpenBlock(request: request, simple: true),
        ],
      ),
    );
  }
}

/// "Similar packages go for $40 to $65" for a business writing an ask price.
class _UsualBox extends StatelessWidget {
  const _UsualBox({required this.usual});

  final AskUsualRange usual;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('ask-usual-box'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.parchment,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.askUsualTitle,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.askUsualRange(
              formatRequestCents(usual.lowCents),
              formatRequestCents(usual.highCents),
            ),
            key: const Key('ask-usual-range'),
            style: const TextStyle(fontSize: 14, color: AppColors.ink),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.askUsualNote,
            style: const TextStyle(fontSize: 12, color: AppColors.muted),
          ),
        ],
      ),
    );
  }
}

/// Where it goes and how: "Guinea" with a ship or a plane.
class _TripChip extends StatelessWidget {
  const _TripChip({required this.request});

  final PackageRequest request;

  @override
  Widget build(BuildContext context) {
    final country = localizedCountryNameById(
      request.destinationCountryId,
      request.destinationCountryName,
      Localizations.localeOf(context),
    );
    if (country.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: RequestBadge(
        key: const Key('estimate-trip'),
        icon: request.travelsByAir
            ? Icons.flight_outlined
            : Icons.directions_boat_outlined,
        label: country,
      ),
    );
  }
}

class _CustomerFacts extends StatelessWidget {
  const _CustomerFacts({
    required this.request,
    required this.locale,
    required this.onCall,
    required this.businessId,
    required this.service,
  });

  final PackageRequest request;
  final String locale;
  final ValueChanged<String> onCall;
  final String businessId;
  final PackageRequestService service;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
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
              : l10n.prqBringsItOn(
                  requestDayText(request.plannedDate, locale),
                ));
    final where = request.isCollect
        ? request.pickup?.address ?? ''
        : request.location?.title ?? '';
    TextStyle muted() =>
        const TextStyle(fontSize: 13, height: 1.35, color: AppColors.muted);
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _TripChip(request: request),
          NeedsByLine(
            neededBy: request.neededBy,
            today: dayOnly(shopToday(DateTime.now())),
          ),
          // The status drops under the name when large text fills the line.
          SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: AppSpacing.sm,
              runSpacing: 4,
              children: [
                Text(
                  request.senderName,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                RequestStatusPill(status: request.status),
              ],
            ),
          ),
          if (request.senderPhone.isNotEmpty && !request.contactSealed)
            InkWell(
              key: const Key('estimate-call-customer'),
              onTap: () => onCall(request.senderPhone),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.phone_outlined,
                      size: 14,
                      color: AppColors.cobaltDeep,
                    ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        request.senderPhone,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.cobaltDeep,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (request.receiverName.isNotEmpty)
            Text(
              // The country is the trip chip's, above.
              '→ ${[request.receiverName, if (!request.contactSealed) request.receiverPhone].where((s) => s.isNotEmpty).join(' · ')}',
              style: muted(),
            ),
          CustomerLanguageTag(
            language: request.customerLanguage,
            padding: const EdgeInsets.symmetric(vertical: 4),
          ),
          if (request.contactSealed) const RequestContactLockLine(),
          // docs/CALL_CUSTOMER.md: call through Laawol while the number
          // stays hidden.
          CallCustomerButton(
            request: request,
            businessId: businessId,
            service: service,
          ),
          const SizedBox(height: 4),
          Text(
            [when, where].where((s) => s.isNotEmpty).join(' · '),
            key: const Key('estimate-when'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          RequestPickupNote(request: request),
          RequestListChangeLine(request: request),
          if (request.whatsappUnreachable)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: RequestBadge(
                key: const Key('estimate-unreachable'),
                icon: Icons.phone_disabled_outlined,
                label: request.contactSealed
                    ? l10n.rctNotReachableYet
                    : l10n.prqNotReachable,
                color: AppColors.errorRed,
              ),
            ),
        ],
      ),
    );
  }
}

/// docs/PRICE_CLARITY.md: "One price for everything" (more than one line).
class _OneTotalSwitch extends StatelessWidget {
  const _OneTotalSwitch({
    required this.value,
    required this.enabled,
    required this.onChanged,
  });

  final bool value;
  final bool enabled;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      child: SwitchListTile.adaptive(
        key: const Key('estimate-one-total'),
        contentPadding: EdgeInsets.zero,
        value: value,
        onChanged: enabled ? onChanged : null,
        title: Text(
          l10n.pclOneTotal,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        subtitle: Text(l10n.pclOneTotalHelp),
      ),
    );
  }
}

/// The one price, shared equally between the lines on the receipt.
class _TotalRow extends StatelessWidget {
  const _TotalRow({
    required this.controller,
    required this.enabled,
    this.error,
  });

  final TextEditingController controller;
  final bool enabled;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.pclPriceForEverything,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                Text(
                  l10n.pclSharedEqually,
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          SizedBox(
            width: 112,
            child: _MoneyField(
              fieldKey: const Key('estimate-total'),
              controller: controller,
              enabled: enabled,
              label: l10n.prqPriceField,
              error: error,
            ),
          ),
        ],
      ),
    );
  }
}

class _MoneyField extends StatelessWidget {
  const _MoneyField({
    required this.fieldKey,
    required this.controller,
    required this.enabled,
    required this.label,
    this.error,
    this.onChanged,
    this.warn = false,
  });

  final Key fieldKey;
  final TextEditingController controller;
  final bool enabled;
  final String label;
  final String? error;
  final ValueChanged<String>? onChanged;

  /// An amber border while the box is empty ("Needs your price").
  final bool warn;

  Widget _field(bool amber) => TextField(
    key: fieldKey,
    controller: controller,
    enabled: enabled,
    onChanged: onChanged,
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
    decoration: InputDecoration(
      // Long labels ("Normal price ($, optional)") wrap on a small phone,
      // never cut to "..." (owner 12/22).
      label: Text(label, maxLines: 3, softWrap: true),
      prefixText: r'$ ',
      isDense: true,
      errorText: error,
      errorMaxLines: 4,
      enabledBorder: amber
          ? OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
              borderSide: const BorderSide(color: AppColors.warn, width: 1.5),
            )
          : null,
    ),
  );

  @override
  Widget build(BuildContext context) {
    if (!warn) return _field(false);
    return ListenableBuilder(
      listenable: controller,
      // Amber only while no price above \$0 is typed.
      builder: (context, _) =>
          _field(rowNeedsPrice(quoted: true, typed: controller.text)),
    );
  }
}

/// One row of "What they send" (docs/BUSINESS_REQUEST_SIMPLE.md §1.4): a
/// thumbnail, "Suitcase × 5", the customer's words, where the price comes
/// from, ONE price box, the Each / All N choice, the sum line and small
/// pill buttons. [pieces] are the identical items of the row (one most of
/// the time); [piece] is the first.
class _PiecePriceRow extends StatelessWidget {
  const _PiecePriceRow({
    super.key,
    required this.piece,
    required this.pieces,
    required this.controller,
    required this.enabled,
    required this.service,
    required this.normalController,
    required this.onFree,
    this.onTyped,
    this.listCents,
    this.oneTotal = false,
    this.free = false,
    this.showFree = false,
    this.showNormal = false,
    this.error,
    this.normalError,
    this.several = 1,
    this.mode = RowPriceMode.each,
    this.onMode,
    this.declined = false,
    this.onDeclined,
    this.questions = const [],
    this.languageCode = 'en',
    this.onAsk,
    this.perKgTag,
    this.onSplit,
  });

  /// docs/PRICE_PER_KG.md: "Priced by weight" / "Priced below" when the
  /// price per kg prices this piece; then it has no price box here.
  final String? perKgTag;

  /// docs/REQUEST_FIXES.md: "We can't take it" (null = not offered), the
  /// questions asked about these items, and "Ask about it" (null = not
  /// offered now).
  final bool declined;
  final ValueChanged<bool>? onDeclined;
  final List<RequestAskQuestion> questions;
  final String languageCode;
  final VoidCallback? onAsk;

  /// How many things the price box prices: the items of a group, or the
  /// boxes of a quoted line ("3 × Large box"); above one it is priced
  /// "Each" or "All N together" ([mode]).
  final int several;
  final RowPriceMode mode;
  final ValueChanged<RowPriceMode>? onMode;

  final RequestPiece piece;
  final List<RequestPiece> pieces;
  final TextEditingController controller;

  /// A group's box: writes what was typed into every item.
  final ValueChanged<String>? onTyped;
  final bool enabled;
  final PackageRequestService service;
  final String? error;

  /// The business's own price-list price for this line; null = quoted.
  final int? listCents;
  final bool oneTotal;
  final bool free;

  /// More options: "An item is free" / "Show my normal price" are on.
  final bool showFree;
  final bool showNormal;
  final ValueChanged<bool> onFree;
  final TextEditingController normalController;
  final String? normalError;

  /// "Price separately" (a group only).
  final VoidCallback? onSplit;

  String _title(AppLocalizations l10n) {
    final inside = InsideView.from(piece.inside) != null;
    final words = inside
        ? requestPieceKindLabel(l10n, piece.kind)
        : requestPieceTitle(l10n, piece);
    return pieces.length > 1 ? '$words × ${pieces.length}' : words;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final byKg = perKgTag != null;
    final many = several > 1 && !byKg;
    final each = mode == RowPriceMode.each;
    final grouped = pieces.length > 1;
    final quoted = listCents == null;
    if (declined) {
      // A refused row: its name, and the way back.
      return RequestCard(
        key: Key('estimate-declined:${piece.id}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _title(l10n),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.muted,
                decoration: TextDecoration.lineThrough,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              l10n.rfxNotTakenByYou,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
            if (onDeclined != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: OutlinedButton.icon(
                  key: Key('estimate-undo-decline:${piece.id}'),
                  style: _pillStyle,
                  onPressed: () => onDeclined!(false),
                  icon: const Icon(Icons.undo, size: 18),
                  label: Text(l10n.rfxUndo),
                ),
              ),
          ],
        ),
      );
    }
    final photos = [for (final p in pieces) ...p.photoPaths];
    final priceBox = !byKg && !oneTotal && !free;
    final field = _MoneyField(
      fieldKey: Key('estimate-price:${piece.id}'),
      controller: controller,
      enabled: enabled,
      onChanged: onTyped,
      // Quoted and no price above 0 yet: an amber box (contract §1.4).
      warn: quoted,
      label: !many
          ? l10n.prqPriceField
          : each
          ? l10n.pclPriceForOne
          : l10n.pclPriceForAll(several),
      error: error,
    );
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _RowThumb(piece: piece, photos: photos, service: service),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _title(l10n),
                      key: Key('estimate-row-title:${piece.id}'),
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                    if (piece.description.isNotEmpty &&
                        InsideView.from(piece.inside) == null)
                      Text(
                        requestPieceKindLabel(l10n, piece.kind),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.muted,
                        ),
                      ),
                    // Air: what is inside, a line each, in the reader's own
                    // language (the description is in the customer's).
                    if (InsideView.from(piece.inside) case final inside?)
                      InsideStaffDetail(
                        key: Key('estimate-inside:${piece.id}'),
                        inside: inside,
                      ),
                    if (piece.car case final car?)
                      Text(
                        carDetailLines(car, carWords(l10n)).join(' · '),
                        key: Key('estimate-car:${piece.id}'),
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.muted,
                        ),
                      ),
                    if (piece.sizeIn != null)
                      Text(
                        piece.sizeIn!.text,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.muted,
                        ),
                      ),
                    const SizedBox(height: 4),
                    if (byKg)
                      Text(
                        perKgTag!,
                        key: Key('estimate-per-kg-tag:${piece.id}'),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: AppColors.sage,
                        ),
                      )
                    else
                      ListenableBuilder(
                        listenable: controller,
                        builder: (context, _) => _PriceTag(
                          listCents: listCents,
                          pieceId: piece.id,
                          // "Needs your price" only while no price above 0.
                          typed:
                              oneTotal ||
                              !rowNeedsPrice(
                                quoted: true,
                                typed: controller.text,
                              ),
                        ),
                      ),
                  ],
                ),
              ),
              if (free && !byKg && !oneTotal) ...[
                const SizedBox(width: AppSpacing.sm),
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    l10n.pclFree,
                    key: Key('estimate-free-label:${piece.id}'),
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      color: AppColors.sage,
                    ),
                  ),
                ),
              ],
            ],
          ),
          if (priceBox) ...[const SizedBox(height: AppSpacing.md), field],
          if (many) ...[
            const SizedBox(height: AppSpacing.sm),
            SegmentedButton<RowPriceMode>(
              key: Key('estimate-row-mode:${piece.id}'),
              showSelectedIcon: false,
              style: const ButtonStyle(
                minimumSize: WidgetStatePropertyAll(Size(0, 44)),
              ),
              segments: [
                ButtonSegment(
                  value: RowPriceMode.each,
                  label: Text(l10n.pclRowEach),
                ),
                ButtonSegment(
                  value: RowPriceMode.all,
                  label: Text(l10n.pclRowAll(several)),
                ),
              ],
              selected: {mode},
              onSelectionChanged: enabled && onMode != null
                  ? (picked) => onMode!(picked.first)
                  : null,
            ),
          ],
          if (many && priceBox)
            ListenableBuilder(
              listenable: controller,
              builder: (context, _) {
                final sum = groupSum(controller.text, mode, several);
                if (sum == null) return const SizedBox.shrink();
                return Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    sum.all
                        ? l10n.brsSumAll(
                            several,
                            formatRequestCents(sum.totalCents),
                          )
                        : '$several × ${formatRequestCents(sum.eachCents)} = '
                              '${formatRequestCents(sum.totalCents)}',
                    key: Key('estimate-row-sum:${piece.id}'),
                    textAlign: TextAlign.end,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                );
              },
            ),
          if (showFree && !byKg && !oneTotal)
            Align(
              alignment: Alignment.centerLeft,
              child: InkWell(
                key: Key('estimate-free:${piece.id}'),
                onTap: enabled ? () => onFree(!free) : null,
                borderRadius: BorderRadius.circular(8),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Checkbox(
                        value: free,
                        onChanged: enabled ? (on) => onFree(on ?? false) : null,
                        visualDensity: VisualDensity.compact,
                      ),
                      Text(l10n.pclFree),
                      const SizedBox(width: 6),
                    ],
                  ),
                ),
              ),
            ),
          if (showNormal && quoted && !byKg)
            // Full width: at 190 px "Normal price ($, optional)" was cut to
            // "Normal price ($, ..." (owner 12/19).
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: _MoneyField(
                fieldKey: Key('estimate-normal:${piece.id}'),
                controller: normalController,
                enabled: enabled,
                onChanged: onTyped,
                label: !many
                    ? l10n.pclNormalPrice
                    : each
                    ? l10n.pclNormalForOne
                    : l10n.pclNormalForAll(several),
                error: normalError,
              ),
            ),
          if (free && error != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                error!,
                style: const TextStyle(color: AppColors.errorRed, fontSize: 12),
              ),
            ),
          if (piece.isSizedBox) ...[
            const SizedBox(height: AppSpacing.sm),
            BoxPieceDetail(piece: piece),
          ],
          if (piece.said.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                l10n.rfxCustomerSays(piece.said),
                key: Key('estimate-said:${piece.id}'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.cobaltDeep,
                ),
              ),
            ),
          if (questions.isNotEmpty)
            ItemQuestionLines(questions: questions, languageCode: languageCode),
          if (onAsk != null || onDeclined != null || onSplit != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.xs,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (onAsk != null)
                    OutlinedButton.icon(
                      key: Key('estimate-ask-item:${piece.id}'),
                      style: _pillStyle,
                      onPressed: onAsk,
                      icon: const Icon(Icons.chat_bubble_outline, size: 18),
                      label: Text(l10n.brsAskAboutIt),
                    ),
                  if (onDeclined != null)
                    OutlinedButton.icon(
                      key: Key('estimate-decline-item:${piece.id}'),
                      style: _pillStyle,
                      onPressed: () => onDeclined!(true),
                      icon: const Icon(Icons.block, size: 18),
                      label: Text(l10n.brsCantTake),
                    ),
                  if (onSplit != null && grouped)
                    TextButton.icon(
                      key: Key('estimate-split:${piece.id}'),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(0, 44),
                      ),
                      onPressed: onSplit,
                      icon: const Icon(Icons.call_split, size: 18),
                      label: Text(l10n.brsPriceSeparately),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// The row's first photo, 64 px, with how many there are (tap = all of
/// them); no photo = the kind's picture.
class _RowThumb extends StatelessWidget {
  const _RowThumb({
    required this.piece,
    required this.photos,
    required this.service,
  });

  final RequestPiece piece;
  final List<String> photos;
  final PackageRequestService service;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (photos.isEmpty) {
      return Container(
        width: 64,
        height: 64,
        decoration: BoxDecoration(
          color: AppColors.mist,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        ),
        child: Icon(
          requestPieceKindIcon(piece.kind),
          size: 28,
          color: AppColors.cobalt,
        ),
      );
    }
    return Semantics(
      button: true,
      label: l10n.brsPhotosOf(photos.length),
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          RequestPhotoThumb(
            key: Key('estimate-photo:${piece.id}:0'),
            path: photos.first,
            service: service,
            size: 64,
            onTap: () =>
                showRequestPhotos(context, paths: photos, service: service),
          ),
          if (photos.length > 1)
            Positioned(
              right: -4,
              bottom: -4,
              child: IgnorePointer(
                child: Container(
                  key: Key('estimate-photo-count:${piece.id}'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.cobalt,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: AppColors.paper, width: 1.5),
                  ),
                  child: Text(
                    '${photos.length}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A price above the last one sent: why (docs/REQUEST_FIXES.md §2). A list
/// to pick from, and words (needed for "Another reason").
class _RaiseBox extends StatelessWidget {
  const _RaiseBox({
    required this.lastTotal,
    required this.reason,
    required this.text,
    required this.onReason,
    this.enabled = true,
    this.error,
  });

  final String lastTotal;
  final String reason;
  final TextEditingController text;
  final ValueChanged<String> onReason;
  final bool enabled;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String label(String code) => switch (code) {
      'more_items' => l10n.rfxRaiseMoreItems,
      'bigger' => l10n.rfxRaiseBigger,
      'typo' => l10n.rfxRaiseTypo,
      _ => l10n.rfxRaiseOther,
    };
    return Container(
      key: const Key('estimate-raise'),
      margin: const EdgeInsets.only(top: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.warn.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.warn),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.rfxRaiseTitle(lastTotal),
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            l10n.rfxRaiseLede,
            style: const TextStyle(
              fontSize: 13,
              height: 1.3,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: const Key('estimate-raise-reason'),
            initialValue: reason.isEmpty ? null : reason,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.rfxRaiseWhy,
              errorText: error,
              errorMaxLines: 3,
            ),
            hint: Text(l10n.rfxRaiseChoose),
            items: [
              for (final code in requestRaiseReasons)
                DropdownMenuItem(value: code, child: Text(label(code))),
            ],
            onChanged: enabled ? (value) => onReason(value ?? '') : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const Key('estimate-raise-text'),
            controller: text,
            enabled: enabled,
            maxLength: requestRaiseTextMax,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: reason == 'other'
                  ? l10n.rfxRaiseSayWhy
                  : l10n.rfxRaiseDetails,
              counterText: '',
            ),
          ),
        ],
      ),
    );
  }
}

/// "From your price list" (green) or, only while the box is empty, the
/// amber "Needs your price".
class _PriceTag extends StatelessWidget {
  const _PriceTag({
    required this.listCents,
    required this.pieceId,
    this.typed = false,
  });

  final int? listCents;
  final String pieceId;
  final bool typed;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final quoted = listCents == null;
    if (quoted && typed) return const SizedBox.shrink();
    return Container(
      key: Key(
        quoted ? 'estimate-needs-price:$pieceId' : 'estimate-list:$pieceId',
      ),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: quoted
            ? const Color(0xFFFFF4E0)
            : AppColors.sage.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            quoted ? Icons.edit_outlined : Icons.check_circle_outline,
            size: 13,
            color: quoted ? AppColors.warn : AppColors.sage,
          ),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              quoted ? l10n.pclNeedsPrice : l10n.brsFromYourList,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: quoted ? AppColors.warn : AppColors.sage,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _History extends StatelessWidget {
  const _History({required this.request, required this.locale});

  final PackageRequest request;
  final String locale;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final entries = request.history.reversed.toList();
    if (entries.isEmpty) {
      return Text(
        l10n.lotNoHistory,
        style: const TextStyle(fontSize: 13, color: AppColors.muted),
      );
    }
    return Column(
      key: const Key('estimate-history'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final entry in entries)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  requestHistoryText(l10n, entry),
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                Text(
                  [
                    if (entry.byName.isNotEmpty) entry.byName,
                    if (entry.at != null) displayDateTime(entry.at!, locale),
                  ].join(' · '),
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
                if (entry.reason.isNotEmpty)
                  Text(
                    l10n.prqReason(entry.reason),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.ink,
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
