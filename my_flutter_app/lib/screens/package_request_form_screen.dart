import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../data/calling_code_catalog.dart';
import '../data/country_catalog.dart'
    show foldForSearch, localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/request_draft_saver.dart';
import '../widgets/request_draft_notice.dart';
import '../services/app_analytics.dart';
import '../models/structured_address.dart';
import '../providers/auth_provider.dart';
import '../services/barrel_shipment_service.dart'
    show BarrelAddressSuggestion, BarrelShipmentService;
import '../services/box_sizes.dart';
import '../services/country_waitlist.dart';
import '../services/laawol_handles.dart';
import '../services/ship_mode_choice.dart';
import '../services/business_price_list.dart' show priceLbText;
import '../services/arrive_by.dart';
import '../services/eastern_clock.dart' show easternWall, shopToday;
import '../widgets/arrive_by_widgets.dart';
import '../services/laawol_calls.dart' show LaawolCallSetup, LaawolCallSource;
import '../services/package_asks.dart';
import '../services/package_cars.dart';
import '../services/package_form_clarity.dart';
import '../services/package_form_start.dart';
import '../services/page_videos.dart' show PageVideoIds;
import '../services/package_inside.dart';
import '../services/package_price_list.dart';
import '../services/package_request_compare.dart';
import '../services/package_request_service.dart';
import '../services/package_request_draft.dart';
import '../services/package_requests.dart';
import '../services/request_check.dart';
import '../services/request_check_photos.dart';
import '../services/request_speech.dart';
import '../services/to_us_route.dart' show ToUsAnswer, fromUsStarted;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/box_designer/box_designer.dart' show BoxBadgePrice;
import '../widgets/box_designer/box_geometry.dart' show BoxDims, inchesText;
import '../widgets/box_size_widgets.dart';
import '../widgets/country_phone_field.dart';
import '../widgets/country_waitlist_form.dart';
import '../widgets/day_picker.dart';
import '../widgets/laawol_handles_choice.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_form_clarity_widgets.dart';
import '../widgets/package_form_start_widgets.dart';
import '../widgets/page_video.dart';
import '../widgets/package_request_compare_widgets.dart';
import '../widgets/ship_mode_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/package_inside_picker.dart';
import '../widgets/request_car_card.dart';
import '../widgets/request_check_card.dart';
import '../widgets/request_step_widgets.dart';
import '../widgets/structured_address_fields.dart';
import 'package_ask_screen.dart';
import 'package_request_detail_screen.dart';
import 'to_us_request_form.dart';

/// What `/package-request` carries: a business chosen by its request link.
class PackageRequestFormArguments {
  const PackageRequestFormArguments({this.slug = ''});

  final String slug;
}

/// Who is asking: the signed-in customer, as the form needs them.
class RequestCustomer {
  const RequestCustomer({required this.uid, this.name = '', this.phone = ''});

  final String uid;
  final String name;
  final String phone;

  /// The signed-in, non-anonymous customer, or null.
  static RequestCustomer? of(BuildContext context, {bool listen = true}) {
    final AuthProvider auth;
    try {
      auth = Provider.of<AuthProvider>(context, listen: listen);
    } on ProviderNotFoundException {
      return null;
    }
    final user = auth.user;
    if (user == null || user.isAnonymous) return null;
    return RequestCustomer(
      uid: user.uid,
      name: auth.customerName ?? '',
      phone: auth.customerPhone ?? auth.normalizedPhone ?? '',
    );
  }
}

/// A picked photo, compressed by the picker.
class PickedRequestPhoto {
  const PickedRequestPhoto(this.bytes);

  final Uint8List bytes;
}

typedef RequestPhotoPicker =
    Future<PickedRequestPhoto?> Function(ImageSource source);

/// The camera or the library, through the picker's own compression: about
/// 1.5 MB for a phone photo (`requestPhotoMaxWidth`, `requestPhotoQuality`).
Future<PickedRequestPhoto?> pickRequestPhoto(ImageSource source) async {
  final picked = await ImagePicker().pickImage(
    source: source,
    maxWidth: requestPhotoMaxWidth,
    maxHeight: requestPhotoMaxWidth,
    imageQuality: requestPhotoQuality,
  );
  if (picked == null) return null;
  return PickedRequestPhoto(await picked.readAsBytes());
}

/// Each line of the form has its own id: the check before Send names lines
/// by it (docs/AI_REQUEST_CHECK.md §3.1).
var _lineSeq = 0;
String _nextLineKey() => 'l${++_lineSeq}';

/// A photo on the form: its bytes (for the preview), then its Storage path
/// once uploaded. Photos are added before a business is chosen and go into
/// the chosen business's folder when the request is sent.
class _Photo {
  _Photo(this.bytes);

  final Uint8List bytes;
  String path = '';

  /// The business whose folder [path] is in.
  String uploadedFor = '';
  bool uploading = false;
  bool failed = false;
}

/// A category priced by the weight: its weight field, the unit it is typed
/// in (the catalog's: the business's on its own link, pounds when comparing)
/// and the size button last tapped.
class _WeightLine {
  _WeightLine(this.categoryId, this.unit);

  final String key = _nextLineKey();
  final String categoryId;
  final controller = TextEditingController();

  /// "lb" or "kg": what [controller] is typed in.
  String unit;
  String sizePreset = '';

  BasketWeight get value => BasketWeight(
    categoryId: categoryId,
    weightLb: parseWeight(controller.text, unit),
    weightUnit: unit,
    sizePreset: sizePreset,
  );
}

/// A line of boxes: a size picked from the pictures, or the inches typed in
/// the designer (the inches win and the size follows them), how many, and up
/// to 3 photos.
class _BoxLine {
  final String key = _nextLineKey();

  /// Where the check before Send scrolls to.
  final anchor = GlobalKey();
  String sizeId = '';
  BoxDims? dims;
  int quantity = 1;
  final photos = <_Photo>[];

  /// The size this line makes: the inches' size, else the picture chosen.
  String get effectiveSize {
    final d = dims;
    return d == null ? sizeId : (boxSizeIdOf(d) ?? sizeId);
  }

  BasketBox get value => BasketBox(
    boxSize: effectiveSize,
    dimsIn: dims == null ? null : RequestSize(dims!.l, dims!.w, dims!.h),
    quantity: quantity,
    photoPaths: [
      for (final p in photos)
        if (p.path.isNotEmpty) p.path,
    ],
  );
}

/// A car being added (docs/ONE_DOOR.md): what was picked and typed.
class _CarLine {
  _CarLine();

  final String key = _nextLineKey();

  /// Where the check before Send scrolls to.
  final anchor = GlobalKey();
  BasketCar _typed = const BasketCar();
  final vin = TextEditingController();

  /// At least one is needed before the car can be sent.
  final photos = <_Photo>[];

  /// What was typed, with the photos as they stand now.
  BasketCar get value => _typed.copyWith(
    photoCount: photos.length,
    photoPaths: [
      for (final p in photos)
        if (p.path.isNotEmpty) p.path,
    ],
  );

  set value(BasketCar next) => _typed = next;
}

/// "Something else": described in words, with photos. On air, what is
/// inside as pictures instead (docs/PACKAGE_INSIDE.md).
class _ElsePiece {
  _ElsePiece({InsideDraft? inside}) : inside = inside ?? InsideDraft();

  final String key = _nextLineKey();
  final description = TextEditingController();
  final descriptionFocus = FocusNode();

  /// Where the check before Send scrolls to.
  final anchor = GlobalKey();
  final photos = <_Photo>[];
  final InsideDraft inside;

  /// The open "Is this a phone?" under its Other field.
  final questionAnchor = GlobalKey();

  void dispose() {
    description.dispose();
    descriptionFocus.dispose();
  }

  BasketOther valueFor({required bool air, required InsideLabel label}) =>
      BasketOther(
        description: air ? '' : description.text,
        photoPaths: [
          for (final p in photos)
            if (p.path.isNotEmpty) p.path,
        ],
        inside: air ? inside.toPayload() : null,
        insideNames: air ? inside.names(label) : '',
      );
}

/// The ready check's answer (docs/AI_REQUEST_CHECK.md §10): the server's
/// raw data, the input it was asked (its photos), and those photos shrunk
/// (the questions' thumbnails).
typedef _ReadyAnswer = ({
  Map<dynamic, dynamic> raw,
  CheckInput input,
  List<Uint8List> photos,
});

/// A line the check moved (§10.8): what it did, how Undo puts it back, and
/// where the form opens when the new kind needs more.
class _AppliedFix {
  _AppliedFix(this.fix, {required this.undo, this.reveal, this.focus});

  final CheckAutoFix fix;
  final VoidCallback undo;
  final GlobalKey? reveal;
  final ({String lineKey, String field})? focus;
}

/// "Send a package": country, Sea or Air, what is being sent, how it gets to
/// the business, a comparison of the businesses with the total for these
/// items, the day and 2-hour window, then who sends and who receives - each
/// step shown once the one before it is answered (docs/PACKAGE_PRICE_LIST.md
/// §6). Opened from a business's own link it shows that business only.
class PackageRequestFormScreen extends StatefulWidget {
  const PackageRequestFormScreen({
    super.key,
    this.slug = '',
    this.service,
    this.customer,
    this.photoPicker = pickRequestPhoto,
    this.clock = DateTime.now,
    this.addressSuggestions,
    this.waitlistJoiner = joinCountryWaitlist,
    this.startWithCar = false,
    this.startWithBarrel = false,
    this.draftStore,
    this.speaker,
    this.openLink,
    this.photoShrinker = shrinkCheckPhoto,
  });

  /// Shrinks a photo for the ready check before Send
  /// (docs/AI_REQUEST_CHECK.md §10.2); tests pass their own.
  final CheckPhotoShrinker photoShrinker;

  /// Reads the question screens aloud (Listen); the phone's own voice when
  /// null.
  final RequestSpeaker? speaker;

  /// Opens "Need help?" (Laawol's WhatsApp) outside the app; the phone's
  /// browser / WhatsApp when null.
  final RequestLinkOpener? openLink;

  /// Where the answers are kept on this device; `shared_preferences` when
  /// null.
  final RequestDraftStore? draftStore;

  /// "Send a car" (one door): opens with one car already added, once a
  /// country with a business that takes cars is chosen.
  final bool startWithCar;

  /// The barrel link (`/barrel`, the old "Send a barrel"): opens with one
  /// barrel in the basket, once, where barrels are offered. The customer can
  /// remove it and it stays removed (services/package_form_start.dart).
  final bool startWithBarrel;

  /// A business chosen by its `/r/<slug>` link.
  final String slug;
  final PackageRequestService? service;

  /// Who is asking; read from the signed-in profile when null.
  final RequestCustomer? customer;
  final RequestPhotoPicker photoPicker;
  final DateTime Function() clock;

  /// Pickup address suggestions; the server's (`suggestPickupAddresses`)
  /// when null.
  final Future<List<BarrelAddressSuggestion>> Function(String query)?
  addressSuggestions;

  /// `joinCountryWaitlist`: "tell me when" for a country nobody ships to.
  final WaitlistJoiner waitlistJoiner;

  @override
  State<PackageRequestFormScreen> createState() =>
      _PackageRequestFormScreenState();
}

class _PackageRequestFormScreenState extends State<PackageRequestFormScreen>
    with WidgetsBindingObserver {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();

  late final Future<List<BarrelAddressSuggestion>> Function(String)
  _suggestions =
      widget.addressSuggestions ??
      (query) => BarrelShipmentService().addressSuggestions(query);

  RequestOptions? _options;
  Object? _loadError;
  bool _loading = true;
  Timer? _safety;

  /// Only the last read of the options counts: one asked for a guest never
  /// lands after the customer signed in, nor the other way round.
  int _loadTicket = 0;

  /// The account the options were read for, '' for a guest; null before the
  /// first build (docs/HIDE_BUSINESS_NAMES.md rule 9).
  String? _audience;

  /// The customer came back from signing in on the last step: the companies
  /// to choose come into view once they are here.
  bool _showCompanies = false;

  /// Said at the top of the form: nobody can take the request, so the
  /// country, the way or the items have to change.
  String _topNote = '';

  String _countryId = '';
  String _mode = '';

  /// What the customer tapped on "How should it travel?" (docs/SHIP_MODE_CHOICE.md):
  /// kept even when no business offers it to the country, which shows the way
  /// out instead of the rest of the form. '' until they answer.
  String _wanted = '';

  // What is being sent.
  final _qty = <String, int>{};
  final _weights = <_WeightLine>[];
  int _barrels = 0;
  final _boxes = <_BoxLine>[];
  final _others = <_ElsePiece>[];
  final _cars = <_CarLine>[];

  /// The "Send a car" entry adds its first car once, never again.
  bool _startCarDone = false;

  /// The barrel link adds its barrel once (or decides not to), never again.
  bool _startBarrelDone = false;

  /// "Change" was tapped beside the chosen country: the buttons show again.
  bool _changingCountry = false;

  // How it gets to the business.
  String _handoff = '';
  final _pickupAddress = TextEditingController();
  StructuredAddress _pickupAddressValue = StructuredAddress.empty;
  Map<String, PickupQuote>? _quotes;
  String _quotesAddress = '';
  bool _quoting = false;

  /// The comparison's title: where the page scrolls to once prices arrive.
  final GlobalKey _compareKey = GlobalKey();
  Object? _quoteError;

  // The comparison.
  String _sort = 'best';
  CompareFilters _filters = const CompareFilters();
  String _businessId = '';

  /// The businesses the customer ticked (docs/ASK_BUSINESSES.md §8.1); null
  /// until they touch a box, which reads as "Select all".
  Set<String>? _askTicks;

  // When.
  String _locationId = '';
  String _plannedDate = '';

  /// "When do you need it?" (docs/ARRIVE_BY.md); null = No rush.
  NeededBy? _neededBy;
  String _plannedWindow = '';
  String _pickupDate = '';
  String _pickupWindow = '';
  final _pickupNote = TextEditingController();

  // Who.
  final _senderName = TextEditingController();
  final _senderPhone = TextEditingController();
  final _receiverName = TextEditingController();
  final _receiverPhone = TextEditingController();
  bool _prefilled = false;

  /// What the catalog of the chosen country and mode was built for.
  String _catalogFor = '';
  RequestCatalog _catalog = const RequestCatalog();

  /// What is typed, kept on our server (docs/UNSENT_REQUESTS.md). Not the
  /// device's own draft below.
  late final _unsent = RequestDraftSaver(
    form: requestDraftFormToAfrica,
    send: (payload) => _service.saveDraft(payload),
  );
  DraftPhoneTyped? _senderTyped;
  DraftPhoneTyped? _receiverTyped;

  /// One key for this form: a Send repeated after a lost answer returns the
  /// request the first one made.
  final String _idempotencyKey = newRequestIdempotencyKey();

  Set<String> _errors = {};
  String _banner = '';

  /// The form's scroll, and the "What are you sending?" title: a Send
  /// refused for "no piece" brings the person back up to it (owner report
  /// 2026-12-12: the error showed at the bottom with the section far above).
  final _formScroll = ScrollController();
  final _countryKey = GlobalKey();
  final _modeKey = GlobalKey();
  final _itemsKey = GlobalKey();
  final _handoffKey = GlobalKey();
  final _pickupKey = GlobalKey();
  final _whenKey = GlobalKey();
  final _neededKey = GlobalKey();
  final _peopleKey = GlobalKey();

  /// Each name and number on the people screen, by the refusal it shows: a
  /// refused Send scrolls to the first one with a problem.
  final _peopleFieldKeys = {
    for (final code in _peopleFieldCodes) code: GlobalKey(),
  };
  bool _busy = false;

  // The device-only draft (answers kept for seven days, never photos).
  late final RequestDraftStore _draftStore =
      widget.draftStore ?? const RequestDraftStore();
  RequestFormDraft? _offeredDraft;
  Timer? _draftTimer;

  /// A request went out: nothing more is kept.
  bool _draftDone = false;

  /// "Send without a photo" was chosen once: the reminder never blocks again.
  bool _photoReminderSkipped = false;

  // The check before Send (docs/AI_REQUEST_CHECK.md): one random id per
  // filled-in form (the server's per-draft limit), the run for the basket
  // it was asked about, whether this form was checked already (once per
  // form), the questions on screen (they take the place of Send) and which
  // Send waits behind them, and the field an answer opens.
  final String _checkDraftId = newRequestIdempotencyKey();
  ({String sig, Future<List<CheckQuestion>?> answer})? _checkRun;
  bool _checkAsked = false;
  ({bool asking, List<CheckQuestion> questions, List<Uint8List> photos})?
  _checkShown;
  ({String lineKey, String field})? _checkFocus;
  final _checkKey = GlobalKey();

  // "Is it electronic?" while filling in (§9): what is known about the
  // words under each package's Other, the answers still on their way (each
  // settled within 3 s), and the timers that see to it.
  final _electronics = ElectronicsMemory();
  Future<void> _electronicsWait = Future.value();

  /// Next on the items screen waits for "is it electronic?".
  bool _itemsChecking = false;

  // "Can a company price this?" (§10, only with `aiReady`): the round of
  // this form (1..3, then no more checks), whether an answer this round
  // changed the form (the next look runs the next round), the run for the
  // basket asked about, Send waiting with "Checking your request...", "This
  // photo is right" said, the lines the check moved (with their Undo) and
  // the moves undone (never made again), the photos shrunk once each, and
  // the lines a move took off the form (disposed with it).
  int _checkRound = 1;
  bool _roundChanged = false;
  ({String sig, Future<_ReadyAnswer?> answer})? _readyRun;
  bool _readyStarting = false;
  bool _checkWaiting = false;
  bool _photoKept = false;
  final _autoFixes = <_AppliedFix>[];
  final _undoneFixes = <String>{};
  final _shrunk = <Uint8List, Future<Uint8List?>>{};
  final _parkedPieces = <_ElsePiece>[];

  /// "No, Guinea" said for these calling code + country pairs, and the
  /// lines the customer said are not a device ("Is this a phone?" No): the
  /// check never asks / moves them again.
  final _receiverAnswered = <String>{};
  final _noDeviceLines = <String>{};
  final _electronicsTimers = <Timer>{};

  /// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): who finds the
  /// price (true = Laawol, false = the customer compares, null = not
  /// answered), what matters most, and whether the things are ready.
  bool? _laawol;
  HandlingPriority _priority = HandlingPriority.both;
  bool? _ready;

  LaawolHandlesConfig get _handles =>
      _options?.laawolHandles ?? const LaawolHandlesConfig();

  /// Laawol can be offered: the server's gates are on, the form did not
  /// come through a business's own link, and somebody can price this.
  bool get _handledOffered {
    if (!_handles.enabled || !(_options?.askEnabled ?? false)) return false;
    if (_fromBusinessLink || !_basket.hasPriceable) return false;
    return _everyoneRow(_rows, force: true) != null;
  }

  /// The customer chose Laawol and it is still on offer.
  bool get _handledChosen => _laawol == true && _handledOffered;

  /// "Show more" was tapped: every business is listed.
  bool _showAllRows = false;

  /// Where the customer is on the form ("Step 2 of 6"), set while it builds.
  RequestProgress _progress = const RequestProgress(1, 6);

  /// No progress line on the "We're working on it" screen: it is not part of
  /// the path.
  bool _showProgress = true;

  /// The screen the customer is on (one question per screen, 1.0.51); what
  /// shows is this, settled against the answers ([settleRequestPage]).
  RequestPage _page = RequestPage.where;

  /// Country and Sea / Air are answered and somebody ships that way.
  bool get _whereAnswered =>
      _options != null &&
      _countryId.isNotEmpty &&
      _mode.isNotEmpty &&
      _modeGap == null &&
      _offered.isNotEmpty;

  /// The country screen asks something: Sea / Air, or a country that can be
  /// changed. Otherwise the form opens on the items and Back leaves.
  bool get _whereHasQuestion =>
      _options != null &&
      (_modeAsked ||
          canChangeCountry(
            viaBusiness: _fromBusinessLink,
            servedCount: _servedCountries.length,
          ));

  RequestPage _settledPage([RequestPage? wanted]) {
    final page = wanted ?? _page;
    // Who gets it and the day matter only from the companies on.
    final choice = page.index >= RequestPage.compare.index ? _choice() : null;
    return settleRequestPage(
      page,
      handled: page.index >= RequestPage.how.index && _handledOffered,
      laawol: _laawol,
      readyAnswered: _ready != null,
      whereAnswered: _whereAnswered,
      whereHasQuestion: _whereHasQuestion,
      hasItems: _basket.pieceCount > 0,
      handoff: _handoff,
      pricesReady:
          _handoff == requestHandoffBringIn ||
          (_handoff == requestHandoffCollect && _quotesFresh),
      namesHidden: _namesHidden,
      viaBusiness: _fromBusinessLink,
      companyChosen: choice?.answered ?? false,
      skipsWhen: choice?.skipsWhen ?? false,
      whenAnswered: _whenAnswered,
    );
  }

  /// Who gets the request as the answers stand: the one company chosen (one
  /// ticked in an ask is that one), the ticked ones of an ask, whether the
  /// day is passed (the company arranges the hand-over, or several are
  /// asked) and whether the companies question is answered (nothing on the
  /// list blocks it: a car a company does not take).
  ({
    ComparisonRow? chosen,
    List<ComparisonRow> picked,
    bool asking,
    bool several,
    bool skipsWhen,
    bool answered,
  })
  _choice() {
    final rows = _rows;
    final shown = _visibleRows(_shownRows(rows));
    final asking = _askActive(shown);
    final picked = asking
        ? AskPicks.pickedRows(AskPicks.ticked(_askTicks, shown), shown)
        : const <ComparisonRow>[];
    final several = asking && picked.length >= askMinBusinesses;
    final chosen = asking
        ? (picked.length == 1 ? picked.single : null)
        : _chosenRow(rows);
    return (
      chosen: chosen,
      picked: picked,
      asking: asking,
      several: several,
      skipsWhen:
          several ||
          (chosen != null && arrangesHandover(chosen.option, _handoff)),
      answered:
          (chosen != null || several) &&
          !_carBlocked(rows) &&
          !_packagesBlocked(rows),
    );
  }

  /// One ticked business is today's single request; two or more are an ask
  /// and choose none yet. Idempotent: a repeat build changes nothing.
  void _syncAskChoice() {
    if (_namesHidden) return;
    final choice = _choice();
    if (!choice.asking) return;
    _setBusiness(
      choice.picked.length == 1 ? choice.picked.single.option.businessId : '',
    );
  }

  /// The day and the time are both picked (a day needs its drop-off place
  /// first, so a day means a place).
  bool get _whenAnswered => _handoff == requestHandoffCollect
      ? _pickupDate.isNotEmpty && _pickupWindow.isNotEmpty
      : _plannedDate.isNotEmpty && _plannedWindow.isNotEmpty;

  /// Where Back goes from [page]; null leaves the form.
  RequestPage? _previousPage(RequestPage page) => previousRequestPage(
    page,
    handoff: _handoff,
    whereHasQuestion: _whereHasQuestion,
    namesHidden: _namesHidden,
    viaBusiness: _fromBusinessLink,
    skipsWhen: page == RequestPage.people && _choice().skipsWhen,
    handled: _handledOffered,
    laawol: _laawol,
  );

  /// On to [page] (a new screen opens at its top). Call inside or outside a
  /// setState.
  void _goTo(RequestPage page) {
    if (!mounted) return;
    FocusManager.instance.primaryFocus?.unfocus();
    if (_page == page) {
      setState(() {});
      return;
    }
    setState(() => _page = page);
  }

  /// Back one screen, answers kept.
  void _goBack() {
    final previous = _previousPage(_settledPage());
    if (previous == null) {
      Navigator.maybePop(context);
      return;
    }
    AppHaptics.selection();
    _goTo(previous);
  }

  /// The screen holding [key]: where a scroll back to it has to go first.
  RequestPage _pageOfKey(GlobalKey key) {
    if (key == _countryKey || key == _modeKey) return RequestPage.where;
    if (key == _handoffKey) return RequestPage.handoff;
    if (key == _pickupKey) return RequestPage.pickup;
    // Laawol skips the companies and the day: their parts are on Send.
    if (key == _compareKey) {
      return _handledChosen ? RequestPage.people : RequestPage.compare;
    }
    if (key == _whenKey) return RequestPage.when;
    // "When do you need it?" is asked with the names, never skipped.
    if (key == _neededKey ||
        key == _peopleKey ||
        key == _checkKey ||
        _peopleFieldKeys.containsValue(key)) {
      return RequestPage.people;
    }
    // A piece's own anchor, or the items title.
    return RequestPage.items;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _watchAudience();
  }

  @override
  void didUpdateWidget(PackageRequestFormScreen old) {
    super.didUpdateWidget(old);
    _watchAudience();
  }

  /// Somebody signed in or out while the form is open: the server may answer
  /// the other one differently (company names shown or hidden), so what was
  /// read for the last one is dropped at once and read again. What the
  /// customer typed stays.
  void _watchAudience({bool listen = true}) {
    final uid =
        (widget.customer ?? RequestCustomer.of(context, listen: listen))?.uid ??
        '';
    final before = _audience;
    _audience = uid;
    if (before == null || before == uid) return;
    // A guest signed in: what they typed is the account's now (owner report
    // 12/30 - a phone sign-in sent a customer back to an empty form).
    if (before.isEmpty) _carryGuestDraft(uid);
    // Past the prices: the companies may be named now, and they are on a
    // screen of their own (1.0.52), so the form goes there once they come.
    if (_page.index >= RequestPage.compare.index) _showCompanies = true;
    _options = null;
    _offeredDraft = null;
    _quotes = null;
    _quotesAddress = '';
    _quoteError = null;
    _askTicks = null;
    _checkShown = null;
    _topNote = '';
    _setBusiness('');
    // Photos already sent went to the other one's folder.
    for (final photos in _photoLists) {
      for (final photo in photos) {
        photo
          ..path = ''
          ..uploadedFor = '';
      }
    }
    unawaited(_load());
  }

  /// Signed in to an account (a guest session is not one).
  bool get _hasAccount => (_audience ?? '').isNotEmpty;

  /// The server keeps the companies back until they answer with a price
  /// (docs/HIDE_BUSINESS_NAMES.md): no comparison and no day to pick.
  bool get _namesHidden => _options?.namesHidden ?? false;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // The phone may kill the app from here: keep the answers now.
    if (state != AppLifecycleState.resumed) _flushDraft();
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      _unsent.background();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _unsent.dispose();
    _draftTimer?.cancel();
    _flushDraft();
    _safety?.cancel();
    _toUsWait?.cancel();
    for (final timer in _electronicsTimers) {
      timer.cancel();
    }
    _formScroll.dispose();
    for (final c in [
      _pickupAddress,
      _pickupNote,
      _senderName,
      _senderPhone,
      _receiverName,
      _receiverPhone,
    ]) {
      c.dispose();
    }
    for (final w in _weights) {
      w.controller.dispose();
    }
    for (final o in {..._others, ..._parkedPieces}) {
      o.dispose();
    }
    for (final c in _cars) {
      c.vin.dispose();
    }
    super.dispose();
  }

  // Guinea -> USA by air (docs/GUINEA_TO_USA.md §9.1): "which way?" is asked
  // first, only when a business offers the route.
  ToUsAnswer? _toUs;

  /// The route's answer came, failed, or took too long: the form shows
  /// without waiting for it any more.
  bool _toUsSettled = false;
  Timer? _toUsWait;

  /// '' until the customer answers; `choose` after Back from the route's
  /// form; `from_us`; `to_us`.
  String _direction = '';

  /// The one country a business's own link fills in by itself: not the
  /// customer's answer.
  String _filledCountry = '';

  /// Which form shows. A barrel or a car tapped on the home page already
  /// means "from the USA".
  String get _way {
    if (!(_toUs?.offered ?? false)) return 'from_us';
    if (_direction.isNotEmpty) return _direction;
    return fromUsStarted(
          countryId: _countryId,
          filledCountry: _filledCountry,
          pastFirstStep: _step != RequestStep.where,
          resuming: _offeredDraft != null,
        )
        ? 'from_us'
        : 'choose';
  }

  /// The route's businesses, beside the other direction's. A failure leaves
  /// the choice out: the other direction still works.
  Future<void> _loadToUs(int ticket) async {
    if (widget.startWithBarrel || widget.startWithCar) {
      _toUsSettled = true;
      return;
    }
    _toUsWait?.cancel();
    _toUsWait = Timer(const Duration(seconds: 4), () {
      if (mounted) setState(() => _toUsSettled = true);
    });
    ToUsAnswer? answer;
    try {
      answer = await _service.listToUsOptions(slug: widget.slug);
    } catch (_) {
      // Kept as it was.
    }
    if (!mounted || ticket != _loadTicket) return;
    _toUsWait?.cancel();
    setState(() {
      _toUs = answer ?? _toUs;
      _toUsSettled = true;
    });
  }

  Future<void> _load() async {
    final ticket = ++_loadTicket;
    unawaited(_loadToUs(ticket));
    setState(() {
      _loading = true;
      _loadError = null;
    });
    // A call that never answers is a spinner that never stops.
    _safety?.cancel();
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && _loading && ticket == _loadTicket) {
        setState(() {
          _loading = false;
          _loadError = const RequestFailure(
            RequestRefusal(code: 'unavailable'),
          );
        });
      }
    });
    try {
      final options = await _service.listOptions(slug: widget.slug);
      if (!mounted || ticket != _loadTicket) return;
      _safety?.cancel();
      setState(() {
        _options = options;
        _loading = false;
        final countries = options.countries;
        if (_countryId.isNotEmpty) _fitAnswers();
        if (countries.length == 1) {
          if (_countryId.isEmpty) _filledCountry = countries.first.id;
          _pickCountryId(countries.first.id);
        }
      });
      unawaited(_offerDraft());
      if (_showCompanies) _goToCompanies();
    } catch (error) {
      if (!mounted || ticket != _loadTicket) return;
      _safety?.cancel();
      setState(() {
        _loadError = error;
        _loading = false;
      });
    }
  }

  void _prefill(RequestCustomer customer) {
    if (_prefilled) return;
    _prefilled = true;
    _unsent.absorb();
    if (_senderName.text.isEmpty) _senderName.text = customer.name;
    if (_senderPhone.text.isEmpty && isRequestPhone(customer.phone)) {
      _senderPhone.text = customer.phone;
    }
  }

  // -------------------------------------------------------------------------
  // The draft kept on this device.
  // -------------------------------------------------------------------------

  /// Whose draft, and for which business link: kept per signed-in person.
  String _scopeKey = 'guest.all';

  RequestStep _step = RequestStep.where;

  /// The screen last named to analytics: a name goes out once per change.
  String? _trackedScreen;

  /// "Send a package - items" etc., once per screen shown. Fixed words only;
  /// no answers. Called once per build, after the screen is settled (it used
  /// to fire twice a build, "where" then the real step, 12/22).
  void _trackScreen(RequestPage page) {
    final name = requestScreenName(page);
    if (_trackedScreen == name) return;
    _trackedScreen = name;
    AppAnalytics.screen('Send a package - $name');
  }

  String _computeScope() => _scopeFor(
    (widget.customer ?? RequestCustomer.of(context, listen: false))?.uid ??
        _guestScope,
  );

  /// Whoever is not signed in to an account.
  static const _guestScope = 'guest';

  String _scopeFor(String uid) {
    final link = widget.slug.isNotEmpty
        ? widget.slug
        : (_options?.business?.slug ?? '');
    return '$uid.${link.isEmpty ? 'all' : link}';
  }

  /// A guest became [uid]: the answers on screen (or, with nothing on
  /// screen yet, the guest's kept draft) go to the account's draft, and the
  /// guest's copy goes. Called before the options are dropped.
  void _carryGuestDraft(String uid) {
    if (_draftDone) return;
    final from = _scopeFor(_guestScope);
    final to = _scopeFor(uid);
    final shown = _options != null && _way == 'from_us'
        ? _draftFromState()
        : null;
    _scopeKey = to;
    unawaited(_moveDraft(from, to, shown));
  }

  Future<void> _moveDraft(
    String from,
    String to,
    RequestFormDraft? shown,
  ) async {
    final draft = (shown != null && !shown.isEmpty)
        ? shown
        : await _draftStore.load(from);
    if (draft != null && !draft.isEmpty) await _draftStore.save(to, draft);
    await _draftStore.clear(from);
  }

  RequestFormDraft _draftFromState() {
    final address = _pickupAddressValue;
    return RequestFormDraft(
      step: _step.name,
      hadPhotos:
          _boxes.any((b) => b.photos.isNotEmpty) ||
          _others.any((o) => o.photos.isNotEmpty),
      countryId: _countryId,
      mode: _mode,
      qty: {
        for (final e in _qty.entries)
          if (e.value > 0) e.key: e.value,
      },
      weights: [
        for (final w in _weights)
          DraftWeight(
            categoryId: w.categoryId,
            unit: w.unit,
            sizePreset: w.sizePreset,
            text: w.controller.text,
          ),
      ],
      barrels: _barrels,
      boxes: [
        for (final b in _boxes)
          DraftBox(
            sizeId: b.sizeId,
            dims: b.dims == null ? null : [b.dims!.l, b.dims!.w, b.dims!.h],
            quantity: b.quantity,
          ),
      ],
      others: [for (final o in _others) o.description.text],
      othersInside: [for (final o in _others) o.inside.toJson()],
      cars: [
        for (final c in _cars)
          DraftCar(
            make: c.value.make,
            model: c.value.model,
            year: c.value.year,
            runs: c.value.runs,
            vin: c.vin.text,
            transport: c.value.transport,
          ),
      ],
      handoff: _handoff,
      pickupStreet: _pickupAddress.text,
      pickupApartment: address.apartment,
      pickupCity: address.city,
      pickupState: address.state,
      pickupPostalCode: address.postalCode,
      businessId: _businessId,
      locationId: _locationId,
      plannedDate: _plannedDate,
      plannedWindow: _plannedWindow,
      pickupDate: _pickupDate,
      pickupWindow: _pickupWindow,
      pickupNote: _pickupNote.text,
      senderName: _senderName.text,
      senderPhone: _senderPhone.text,
      receiverName: _receiverName.text,
      receiverPhone: _receiverPhone.text,
    );
  }

  /// Keeps the answers a moment after the last change (one write for a burst
  /// of typing), never while an offered draft waits for its answer.
  void _queueDraftSave() {
    if (_draftDone || _loading || _options == null || _offeredDraft != null) {
      return;
    }
    _draftTimer ??= Timer(const Duration(milliseconds: 800), () {
      _draftTimer = null;
      _flushDraft();
    });
  }

  void _flushDraft() {
    if (_draftDone || _loading || _options == null || _offeredDraft != null) {
      return;
    }
    // The other form is on screen: nothing of this one was answered.
    if (_way != 'from_us') return;
    final draft = _draftFromState();
    if (draft.isEmpty) return;
    unawaited(_draftStore.save(_scopeKey, draft));
  }

  Future<void> _offerDraft() async {
    final scope = _computeScope();
    _scopeKey = scope;
    var kept = await _draftStore.load(scope);
    // Signed in, nothing of theirs kept: a form filled in as a guest on this
    // phone a moment ago is theirs (the sign-in ended before it moved).
    final guest = _scopeFor(_guestScope);
    if (kept == null && scope != guest) {
      kept = await _draftStore.load(guest);
      if (kept != null) {
        await _draftStore.save(scope, kept);
        await _draftStore.clear(guest);
      }
    }
    final draft = kept;
    if (!mounted || draft == null) return;
    final countries = _options?.countries ?? const [];
    if (!countries.any((c) => c.id == draft.countryId)) {
      await _draftStore.clear(scope);
      return;
    }
    // Only a form nobody started: never over what is being typed.
    if (_basket.pieceCount > 0 || _handoff.isNotEmpty) return;
    setState(() => _offeredDraft = draft);
  }

  /// A kept day still ahead of today (a window only past today: today's may
  /// have gone by).
  bool _dayKept(String key) =>
      requestDayFromKey(key) != null &&
      key.compareTo(requestDayKey(_today)) >= 0;
  bool _windowKept(String dayKey) =>
      requestDayFromKey(dayKey) != null &&
      dayKey.compareTo(requestDayKey(_today)) > 0;

  /// Puts the kept answers back, as far as they still hold today: a country,
  /// item, business or day that is no longer offered is left out.
  void _applyDraft(RequestFormDraft d) {
    setState(() {
      _offeredDraft = null;
      _pickCountryId(d.countryId);
      if (d.mode.isNotEmpty &&
          offeredForMode(_countryOptions, d.mode).isNotEmpty) {
        _wanted = d.mode;
        _pickMode(d.mode);
      }
      if (_mode.isNotEmpty) {
        final catalog = _theCatalog;
        for (final e in d.qty.entries) {
          if (catalog.item(e.key) != null) _qty[e.key] = e.value;
        }
        for (final w in d.weights) {
          if (!catalog.perLbCategoryIds.contains(w.categoryId)) continue;
          final line = _WeightLine(w.categoryId, w.unit)
            ..sizePreset = w.sizePreset;
          line.controller.text = w.text;
          _weights.add(line);
        }
        if (catalog.barrel) _barrels = d.barrels;
        if (_mode != 'air') {
          for (final b in d.boxes) {
            final dims = b.dims;
            _boxes.add(
              _BoxLine()
                ..sizeId = boxSizeIds.contains(b.sizeId) ? b.sizeId : ''
                ..quantity = b.quantity
                ..dims = dims == null
                    ? null
                    : BoxDims(dims[0], dims[1], dims[2]),
            );
          }
        }
        if (_carsOk) {
          for (final c in d.cars) {
            final line = _CarLine()
              ..value = BasketCar(
                make: c.make,
                model: c.model,
                year: c.year,
                runs: c.runs,
                vin: c.vin,
                transport: c.transport,
              );
            line.vin.text = c.vin;
            _cars.add(line);
          }
          if (_cars.isNotEmpty) _startCarDone = true;
        }
        for (var i = 0; i < d.others.length; i++) {
          _others.add(
            _ElsePiece(
              inside: i < d.othersInside.length
                  ? InsideDraft.fromJson(d.othersInside[i])
                  : null,
            )..description.text = d.others[i],
          );
        }
        final offered = _offered;
        if (d.handoff == requestHandoffBringIn &&
            offered.any((o) => o.bringInAvailable)) {
          _handoff = requestHandoffBringIn;
        } else if (d.handoff == requestHandoffCollect &&
            offered.any((o) => o.collectAvailable)) {
          _handoff = requestHandoffCollect;
          _pickupAddress.text = d.pickupStreet;
          _pickupAddressValue = StructuredAddress(
            streetLine: d.pickupStreet,
            apartment: d.pickupApartment,
            city: d.pickupCity,
            state: d.pickupState,
            postalCode: d.pickupPostalCode,
          );
          _pickupNote.text = d.pickupNote;
          if (_dayKept(d.pickupDate)) {
            _pickupDate = d.pickupDate;
            if (_windowKept(d.pickupDate)) _pickupWindow = d.pickupWindow;
          }
        }
        _reconcileBusiness();
        if (_handoff == requestHandoffBringIn &&
            _businessId.isEmpty &&
            d.businessId.isNotEmpty &&
            _rows.any(
              (r) => r.option.businessId == d.businessId && r.available,
            )) {
          _setBusiness(d.businessId);
        }
        final option = _optionOf(_businessId);
        if (option != null && _businessId == d.businessId) {
          if (option.locations.any((l) => l.id == d.locationId)) {
            _locationId = d.locationId;
          }
          if (_handoff == requestHandoffBringIn && _dayKept(d.plannedDate)) {
            _plannedDate = d.plannedDate;
            if (_windowKept(d.plannedDate)) _plannedWindow = d.plannedWindow;
          }
        }
      }
      if (d.senderName.isNotEmpty) _senderName.text = d.senderName;
      if (d.senderPhone.isNotEmpty) _senderPhone.text = d.senderPhone;
      if (d.receiverName.isNotEmpty) _receiverName.text = d.receiverName;
      if (d.receiverPhone.isNotEmpty) _receiverPhone.text = d.receiverPhone;
      // Back on the screen it was kept at (settled: one the answers no
      // longer reach is not opened).
      _page = requestPageOfDraftStep(
        d.step,
        handoff: _handoff,
        whereAnswered: d.countryId.isNotEmpty && d.mode.isNotEmpty,
      );
    });
  }

  void _startOver() {
    setState(() => _offeredDraft = null);
    unawaited(_draftStore.clear(_scopeKey));
  }

  String get _language =>
      Localizations.localeOf(context).languageCode == 'fr' ? 'fr' : 'en';

  DateTime get _today => requestToday(widget.clock());

  /// Whether the form came through a business's own link / QR (decision 4).
  bool get _fromBusinessLink =>
      widget.slug.isNotEmpty || _options?.business != null;

  void _clear(Iterable<String> codes) {
    if (codes.any(_errors.contains) || _banner.isNotEmpty) {
      _errors = {..._errors}..removeAll(codes);
      _banner = '';
    }
  }

  // -------------------------------------------------------------------------
  // What the customer chose, and what follows from it.
  // -------------------------------------------------------------------------

  List<RequestOption> get _countryOptions => _countryId.isEmpty
      ? const []
      : (_options?.forCountry(_countryId) ?? const []);

  List<RequestOption> get _offered => offeredForMode(_countryOptions, _mode);

  /// The catalog of the country and mode, built once per choice.
  RequestCatalog get _theCatalog {
    final key = '$_countryId|$_mode';
    if (_catalogFor != key) {
      _catalogFor = key;
      _catalog = _mode.isEmpty
          ? const RequestCatalog()
          : buildRequestCatalog(
              _offered,
              _mode,
              // The business's own unit on its own link; pounds when
              // comparing (each business then prices the number it gets).
              unit: catalogWeightUnit(
                _offered,
                onlyBusinessId: _options?.business?.businessId ?? '',
              ),
            );
    }
    return _catalog;
  }

  /// A picture's name in the reader's language (docs/PACKAGE_INSIDE.md).
  String _insideLabel(String id) =>
      insideName(AppLocalizations.of(context)!, id);

  /// Air: what is wrong with the pictures of each package, as the server's
  /// codes (the server checks them too).
  List<String> _insideReasons() => _mode != 'air'
      ? const []
      : {for (final o in _others) ...o.inside.problems()}.toList();

  RequestBasket get _basket => RequestBasket(
    items: {
      for (final e in _qty.entries)
        if (e.value > 0) e.key: e.value,
    },
    weights: [for (final w in _weights) w.value],
    barrels: _barrels,
    boxes: [for (final b in _boxes) b.value],
    others: [
      for (final o in _others)
        o.valueFor(air: _mode == 'air', label: _insideLabel),
    ],
    cars: [for (final c in _cars) c.value],
  );

  /// The Car group exists only where a business takes cars (never a dead
  /// end), for the country and mode chosen.
  bool get _carsOk =>
      kOneDoorCars &&
      carsOffered<RequestOption>(_offered, (o) => o.takesCars, mode: _mode);

  /// Some business anywhere takes cars: the form's title says so.
  bool get _carsAnywhere =>
      kOneDoorCars &&
      carsOffered<RequestOption>(
        _options?.options ?? const [],
        (o) => o.takesCars,
        mode: 'sea',
      );

  void _clearCars() {
    for (final c in _cars) {
      c.vin.dispose();
    }
    _cars.clear();
  }

  /// "Send a car": one car is added once the items step can hold it.
  void _addStartCar() {
    if (!widget.startWithCar || _startCarDone) return;
    if (_mode.isEmpty || !_carsOk) return;
    _startCarDone = true;
    if (_cars.isEmpty) _cars.add(_CarLine());
  }

  /// The barrel link: one barrel in an empty basket, once a mode with
  /// barrels is chosen. By Air (no barrels) it waits for Sea.
  void _addStartBarrel() {
    if (!widget.startWithBarrel || _startBarrelDone || _mode.isEmpty) return;
    final start = startingBarrel(
      fromBarrelLink: true,
      barrelOffered: _theCatalog.barrel,
      basketEmpty: _basket.pieceCount == 0,
    );
    if (start == StartingBarrel.wait) return;
    _startBarrelDone = true;
    if (start == StartingBarrel.add) _barrels = 1;
  }

  /// The row about to get the whole basket while a car is in it: it must
  /// take the car (never dropped silently). With several businesses ticked,
  /// at least one must.
  bool _carBlocked(List<ComparisonRow> rows) {
    if (_cars.isEmpty) return false;
    final shown = _shownRows(rows);
    final picked = _askActive(shown)
        ? _askPickedRows()
        : const <ComparisonRow>[];
    if (picked.length >= askMinBusinesses) {
      return picked.every((r) => !r.option.takesCars);
    }
    final sole = picked.length == 1 ? picked.single : _chosenRow(rows);
    return sole != null &&
        singleBusinessLacksCars(
          takesCars: sole.option.takesCars,
          cars: _cars.length,
        );
  }

  /// The business about to get the whole basket ships cars only while
  /// packages are in it: the customer must remove them or choose another
  /// business, never dropped silently (the server's `packages_not_offered`).
  /// With several businesses ticked, each is sent only the cars, so nothing
  /// blocks.
  bool _packagesBlocked(List<ComparisonRow> rows) {
    if (_cars.isEmpty || _basket.nonCarPieceCount == 0) return false;
    final shown = _shownRows(rows);
    final picked = _askActive(shown)
        ? _askPickedRows()
        : const <ComparisonRow>[];
    if (picked.length >= askMinBusinesses) return false;
    final sole = picked.length == 1 ? picked.single : _chosenRow(rows);
    return sole != null &&
        singleBusinessPackagesProblem(
          carsOnly: sole.option.carsOnly,
          nonCarPieces: _basket.nonCarPieceCount,
        ).isNotEmpty;
  }

  /// Takes every piece but the cars out of the basket (the customer chose a
  /// business that ships cars only).
  void _removeOtherItems() => setState(() {
    _qty.clear();
    for (final w in _weights) {
      w.controller.dispose();
    }
    _weights.clear();
    _barrels = 0;
    _boxes.clear();
    for (final o in _others) {
      o.dispose();
    }
    _others.clear();
    _errors = {};
    _banner = '';
    _reconcileBusiness();
  });

  /// Takes every car out of the basket (the customer chose a business that
  /// does not ship cars).
  void _removeCars() => setState(() {
    _clearCars();
    _errors = {};
    _banner = '';
    _reconcileBusiness();
  });

  String get _composedAddress => _pickupAddressValue
      .withStreetLine(_pickupAddress.text)
      .composeLine()
      .trim();

  bool get _quotesFresh =>
      _quotes != null && _quotesAddress == _composedAddress;

  /// A row per business, with the basket priced at its list.
  List<ComparisonRow> get _rows => comparisonRows(
    options: _offered,
    mode: _mode,
    catalog: _theCatalog,
    basket: _basket,
    handoff: _handoff,
    quotes: _quotesFresh ? _quotes! : const {},
    names: PieceNames(
      barrel: AppLocalizations.of(context)!.prqKindBarrel,
      box: AppLocalizations.of(context)!.prqKindBox,
      other: AppLocalizations.of(context)!.prqKindOther,
      pickup: AppLocalizations.of(context)!.spkRowPickupName,
      language: _language,
    ),
  );

  ComparisonRow? _chosenRow(List<ComparisonRow> rows) {
    // A row with no company behind it is never a choice.
    if (_namesHidden) return null;
    for (final r in rows) {
      if (r.option.businessId == _businessId && r.available) return r;
    }
    return null;
  }

  /// The rows the comparison shows: filtered and sorted (a business's own
  /// link shows its one row as it is).
  List<ComparisonRow> _shownRows(List<ComparisonRow> rows) => _fromBusinessLink
      ? rows
      : arrangeRows(rows, sort: _sort, filters: _filters);

  /// Whether the comparison has tick boxes: the server's gate is on, the
  /// form did not come through a business's own link, and the customer can
  /// choose two or more businesses.
  bool _askActive(List<ComparisonRow> shown) =>
      !_namesHidden &&
      _handoff.isNotEmpty &&
      (_handoff != requestHandoffCollect || _quotesFresh) &&
      _basket.hasPriceable &&
      AskPicks.offered(
        askEnabled: _options?.askEnabled ?? false,
        fromBusinessLink: _fromBusinessLink,
        rows: shown,
      );

  /// Names hidden: the request to everyone who can take it, as one row with
  /// no company in it; null when nobody takes these items this way (or there
  /// is nothing to send yet).
  /// [force]: the same row while names are shown, for the request Laawol
  /// handles (it always goes to everyone).
  ComparisonRow? _everyoneRow(List<ComparisonRow> rows, {bool force = false}) {
    if ((!_namesHidden && !force) || !_basket.hasPriceable) return null;
    if (_handoff == requestHandoffCollect && !_quotesFresh) return null;
    if (!rows.any((r) => r.available)) return null;
    final any = anyCompany(_offered, _mode);
    if (any == null) return null;
    return comparisonRows(
      options: [any],
      mode: _mode,
      catalog: _theCatalog,
      basket: _basket,
      handoff: _handoff,
    ).firstOrNull;
  }

  /// The rows on screen: the first five until "Show more" (a business the
  /// customer chose or ticked is never hidden). Nothing counts the rest.
  List<ComparisonRow> _visibleRows(List<ComparisonRow> shown) {
    if (_fromBusinessLink) return shown;
    return limitRows<ComparisonRow>(
      shown,
      expanded: _showAllRows,
      idOf: (r) => r.option.businessId,
      keepIds: [..._askTicks ?? const <String>{}, _businessId],
    ).shown;
  }

  /// The ticked rows, in the order shown; empty when the form is not asking.
  List<ComparisonRow> _askPickedRows() {
    if (_handoff.isEmpty) return const [];
    final shown = _visibleRows(_shownRows(_rows));
    if (!_askActive(shown)) return const [];
    return AskPicks.pickedRows(AskPicks.ticked(_askTicks, shown), shown);
  }

  /// Keeps the chosen business one the customer can still choose, and picks
  /// the only one there is.
  void _reconcileBusiness() {
    if (_namesHidden) return _setBusiness('');
    final ready =
        _handoff == requestHandoffBringIn ||
        (_handoff == requestHandoffCollect && _quotesFresh);
    final ids = [
      if (ready && _mode.isNotEmpty)
        for (final r in _rows)
          if (r.available) r.option.businessId,
    ];
    if (!ids.contains(_businessId)) _setBusiness('');
    if (_businessId.isEmpty && ids.length == 1) _setBusiness(ids.single);
  }

  void _setBusiness(String id) {
    if (id == _businessId) return;
    _businessId = id;
    // Another business: another place, other hours.
    _locationId = '';
    _plannedDate = '';
    _plannedWindow = '';
    final option = _optionOf(id);
    if (option != null && option.locations.length == 1) {
      _locationId = option.locations.first.id;
    }
    _errors = {};
    _banner = '';
  }

  RequestOption? _optionOf(String id) {
    if (id.isEmpty) return null;
    for (final o in _offered) {
      if (o.businessId == id) return o;
    }
    return null;
  }

  /// The answers already given, against options read again: a way, item or
  /// hand-over no longer on offer is left out, the rest stays.
  void _fitAnswers() {
    _catalogFor = '';
    if (_mode.isEmpty || !anyOfferedForMode(_countryOptions, _mode)) {
      _mode = _modeForCountry();
    }
    if (_mode.isNotEmpty) {
      _dropUnoffered();
      final offered = _offered;
      if (_handoff == requestHandoffBringIn &&
              !offered.any((o) => o.bringInAvailable) ||
          _handoff == requestHandoffCollect &&
              !offered.any((o) => o.collectAvailable)) {
        _handoff = '';
      }
    }
    _reconcileBusiness();
  }

  void _pickCountryId(String id) {
    if (id == _countryId) return;
    _topNote = '';
    _countryId = id;
    _qty.clear();
    for (final w in _weights) {
      w.controller.dispose();
    }
    _weights.clear();
    _barrels = 0;
    _clearCars();
    // The customer's own Sea / Air answer stays when the new country has it;
    // nothing is chosen for them.
    _mode = _modeForCountry();
    _quotes = null;
    _quotesAddress = '';
    _businessId = '';
    _askTicks = null;
    _errors = {};
    _banner = '';
    _reconcileBusiness();
    _addStartCar();
    _addStartBarrel();
  }

  /// The mode a country starts on: the customer's answer when a business
  /// offers it there; the one mode on offer when the question is not asked
  /// (a business's own link with one mode); else none.
  String _modeForCountry() {
    final air = anyOfferedForMode(_countryOptions, 'air');
    final sea = anyOfferedForMode(_countryOptions, 'sea');
    if (_modeAsked) {
      return _wanted.isNotEmpty && anyOfferedForMode(_countryOptions, _wanted)
          ? _wanted
          : '';
    }
    return air ? 'air' : (sea ? 'sea' : '');
  }

  /// Whether the form asks "How should it travel?": always on the general
  /// flow, on a business's own link only when it offers both.
  bool get _modeAsked => modeIsAsked(
    countryId: _countryId,
    waiting: !_fromBusinessLink && needsWaitlist(_options!, _countryId),
    viaBusiness: _fromBusinessLink,
    airOffered: anyOfferedForMode(_countryOptions, 'air'),
    seaOffered: anyOfferedForMode(_countryOptions, 'sea'),
  );

  /// The way out when the tapped mode is not offered to this country.
  ModeGap? get _modeGap => _options == null || !_modeAsked
      ? null
      : modeGap(_options!.options, _countryId, _wanted);

  /// A tap on a photo button: the answer, and straight on when a business
  /// offers it there; otherwise the way out shows and the customer stays.
  void _tapMode(String mode) {
    AppHaptics.selection();
    final goes = modeTap(_options!.options, _countryId, mode) == 'go';
    setState(() {
      _wanted = mode;
      _clear(const ['ship_mode_invalid']);
      if (goes) _pickMode(mode);
    });
    // One tap answers and moves on: the items screen.
    if (goes) _goTo(RequestPage.items);
  }

  /// The way out "send it to a nearby country": the country changes, the
  /// answer stays, and the form moves on.
  void _tapNearby(String countryId) {
    AppHaptics.selection();
    setState(() => _pickCountryId(countryId));
    if (_mode.isNotEmpty) _goTo(RequestPage.items);
  }

  /// Brings a part of the form into view once it is built.
  void _scrollTo(GlobalKey key) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = key.currentContext;
      if (!mounted || target == null || !target.mounted) return;
      Scrollable.ensureVisible(
        target,
        alignment: 0.05,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    });
  }

  /// Brings a part of the form that is ABOVE back into view (the last look's
  /// Change, a refused Send), or BELOW ([down]: a form shown again from its
  /// top). A section far off-screen is not built in this lazy list, so walk
  /// until it is (a handful of frames at most).
  void _scrollBackTo(
    GlobalKey key, {
    VoidCallback? then,
    double alignment = 0.05,
    bool down = false,
  }) {
    // One question per screen: the part may be on another screen, which
    // opens at its top, so the walk goes down.
    final page = _pageOfKey(key);
    if (mounted && _settledPage() != page) {
      setState(() => _page = page);
      down = true;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      // On the same screen the part may be above or below what is in sight
      // (a laptop further down, Next pressed at the bottom): at the end one
      // way, the walk turns once (simulator test 12/23).
      var turned = false;
      for (var step = 0; step < 48; step++) {
        if (!mounted || !_formScroll.hasClients) return;
        final target = key.currentContext;
        if (target != null && target.mounted) {
          await Scrollable.ensureVisible(
            target,
            duration: const Duration(milliseconds: 350),
            curve: Curves.easeOutCubic,
            alignment: alignment,
          );
          if (mounted) then?.call();
          return;
        }
        final position = _formScroll.position;
        if (down
            ? position.pixels >= position.maxScrollExtent
            : position.pixels <= 0) {
          if (turned) return;
          turned = true;
          down = !down;
          continue;
        }
        final page = position.viewportDimension * (down ? 0.75 : -0.75);
        _formScroll.jumpTo(
          (position.pixels + page).clamp(0.0, position.maxScrollExtent),
        );
        await WidgetsBinding.instance.endOfFrame;
      }
    });
    // A tap alone may not ask for a frame: make sure the callback runs.
    WidgetsBinding.instance.scheduleFrame();
  }

  /// A Send refused for a name or a number, on the people screen: up to its
  /// top (the banner, then the names), then down only as far as [field]
  /// needs to be seen.
  void _showPeopleProblem(GlobalKey field) {
    if (_settledPage() != RequestPage.people) {
      _scrollBackTo(field);
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || !_formScroll.hasClients) return;
      await _formScroll.animateTo(
        0,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
      );
      final target = field.currentContext;
      if (!mounted || target == null || !target.mounted) return;
      await Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOutCubic,
        alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
      );
    });
    // A tap alone may not ask for a frame: make sure the callback runs.
    WidgetsBinding.instance.scheduleFrame();
  }

  void _pickMode(String mode) {
    if (mode == _mode) return;
    _topNote = '';
    _mode = mode;
    _dropUnoffered();
    _businessId = '';
    _askTicks = null;
    _errors = {};
    _banner = '';
    _reconcileBusiness();
    _addStartCar();
    _addStartBarrel();
  }

  /// Keeps what the catalog of the mode chosen also has.
  void _dropUnoffered() {
    final catalog = _theCatalog;
    _qty.removeWhere((key, _) => catalog.item(key) == null);
    _weights.removeWhere((w) {
      final gone = !catalog.perLbCategoryIds.contains(w.categoryId);
      if (gone) w.controller.dispose();
      return gone;
    });
    if (!catalog.barrel) _barrels = 0;
    // Box sizes are Sea only.
    if (_mode == 'air') _boxes.clear();
    // Cars stay only where some business at this mode still takes them.
    if (!_carsOk) _clearCars();
  }

  bool get _canAddPiece => _basket.pieceCount < requestMaxPieces;

  /// A country's name in the reader's language (the catalog's French
  /// names in French).
  String _shownCountry(String id, String englishName) =>
      localizedCountryNameById(
        id,
        englishName,
        Localizations.localeOf(context),
      );

  /// Every country a business ships to, in the order the sheet and the big
  /// buttons share (A to Z as the reader sees the names), with flags. Built
  /// once per answer from the server and language, not on every frame.
  List<StartCountry> get _servedCountries {
    final options = _options;
    final language = _language;
    if (!identical(options, _servedFor) || language != _servedLanguage) {
      _servedFor = options;
      _servedLanguage = language;
      _served = servedStartCountries(
        options?.countries ?? const [],
        nameOf: _shownCountry,
      );
    }
    return _served;
  }

  RequestOptions? _servedFor;
  String _servedLanguage = '';
  List<StartCountry> _served = const [];

  /// The searchable sheet: every served country, then (on the general form)
  /// every other country of the catalog. "Another country" opens it.
  Future<void> _chooseCountry() async {
    final l10n = AppLocalizations.of(context)!;
    final countries = _options?.countries ?? const [];
    String shown(String id, String name) => _shownCountry(id, name);
    final english = {for (final c in countries) c.id: c.name};
    final served = _servedCountries;
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.prqPickCountry,
      searchHint: l10n.prqSearchCountry,
      selected: _countryId,
      sections: [
        LotOptionSection(l10n.prqStepCountry, [
          for (final c in served)
            LotOption(c.id, c.name, searchText: english[c.id] ?? c.name),
        ]),
        // Every other country, to be told when a company ships there. Not on
        // one business's own link: it ships where it ships.
        if (!_fromBusinessLink && _options != null)
          LotOptionSection(l10n.cwlOtherCountries, [
            for (final c in otherCountries(
              _options!,
              nameOf: (c) => foldForSearch(shown(c.id, c.name)),
            ))
              LotOption(c.id, shown(c.id, c.name), searchText: c.name),
          ]),
      ],
    );
    if (picked == null || !mounted) return;
    _tapCountry(picked);
  }

  /// One tap on a country (a big button or the sheet): it is chosen, stands
  /// alone, and the next question comes into view.
  void _tapCountry(String id) {
    AppHaptics.selection();
    setState(() {
      _changingCountry = false;
      _pickCountryId(id);
    });
    if (!_fromBusinessLink && needsWaitlist(_options!, _countryId)) return;
    if (_modeAsked) {
      _scrollTo(_modeKey);
    } else if (_mode.isNotEmpty) {
      _goTo(RequestPage.items);
    }
  }

  /// "Choose another destination": back to the country list, none picked,
  /// and Sea / Air asked again (the website does the same), so the next
  /// country does not open on the bell for the way just refused.
  void _leaveWaitlist() {
    AppHaptics.selection();
    setState(() {
      _changingCountry = false;
      _wanted = '';
      _pickCountryId('');
    });
  }

  Future<void> _chooseLocation() async {
    final l10n = AppLocalizations.of(context)!;
    final option = _optionOf(_businessId);
    if (option == null) return;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.prqDropOffAt,
      selected: _locationId,
      options: [
        for (final l in option.locations)
          LotOption(
            l.id,
            l.title,
            detail: l.label.isNotEmpty && l.address.isNotEmpty
                ? l.address
                : null,
          ),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() {
      _locationId = picked;
      _plannedDate = '';
      _plannedWindow = '';
      _clear(const [
        'location_invalid',
        'planned_day_closed',
        'window_invalid',
      ]);
    });
  }

  RequestLocation? get _location {
    final option = _optionOf(_businessId);
    if (option == null) return null;
    for (final l in option.locations) {
      if (l.id == _locationId) return l;
    }
    return null;
  }

  /// Now, in minutes after midnight, in the shop's zone.
  int get _nowMinutes {
    final wall = easternWall(widget.clock());
    return wall.hour * 60 + wall.minute;
  }

  /// The windows left on [day] for a drop-off at the chosen location.
  List<RequestTimeWindow> _dropOffWindowsOn(DateTime day) {
    final hours = _location?.hours?.forDate(day);
    if (hours == null) return const [];
    final isToday = requestDayKey(day) == requestDayKey(_today);
    return dropOffWindows(hours, afterMinutes: isToday ? _nowMinutes : null);
  }

  Future<void> _chooseDay({required bool pickup}) async {
    final today = _today;
    final current = requestDayFromKey(pickup ? _pickupDate : _plannedDate);
    final picked = await pickCalendarDay(
      context,
      initial: current ?? today,
      first: today,
      last: requestLastPlannedDay(today),
      // A closed day, or one with no window left, cannot be picked.
      selectable: pickup
          ? (day) => pickupWindowSlots(
              afterMinutes: requestDayKey(day) == requestDayKey(today)
                  ? _nowMinutes
                  : null,
            ).isNotEmpty
          : (day) => _location?.hours == null
                ? true
                : _dropOffWindowsOn(day).isNotEmpty,
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (pickup) {
        _pickupDate = requestDayKey(picked);
        _pickupWindow = '';
        _clear(const ['pickup_date_invalid']);
      } else {
        _plannedDate = requestDayKey(picked);
        _plannedWindow = '';
        _clear(const [
          'planned_date_invalid',
          'planned_day_closed',
          'window_invalid',
        ]);
      }
    });
  }

  /// The prices are in: on to who finds the price (while Laawol is on
  /// offer), else the companies screen (passed on a business's own link, or
  /// while names are hidden).
  void _showComparison() =>
      _goTo(_handledOffered ? RequestPage.how : RequestPage.compare);

  Future<void> _seePrices() async {
    if (_quoting) return;
    final address = _composedAddress;
    if (address.isEmpty) {
      _unsent.refused(const ['pickup_address_required']);
      setState(() => _errors = {..._errors, 'pickup_address_required'});
      return;
    }
    if (_namesHidden) {
      // No fee to show and nobody to compare: a company gives its fee with
      // its price. The address is in, so the last step shows.
      setState(() {
        _quotes = const {};
        _quotesAddress = address;
        _errors = {..._errors}..remove('pickup_address_required');
      });
      _showComparison();
      return;
    }
    final ids = [
      for (final o in _offered)
        if (o.collectAvailable) o.businessId,
    ].take(20).toList();
    setState(() {
      _quoting = true;
      _quoteError = null;
      _errors = {..._errors}..remove('pickup_address_required');
    });
    try {
      final quotes = await _service
          .pickupQuotes(address: address, businessIds: ids)
          .timeout(const Duration(seconds: 25));
      if (!mounted) return;
      setState(() {
        _quotes = quotes;
        _quotesAddress = address;
        _reconcileBusiness();
      });
      _showComparison();
    } on TimeoutException {
      if (!mounted) return;
      setState(
        () => _quoteError = const RequestFailure(
          RequestRefusal(code: 'unavailable'),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      if (error is RequestFailure) _unsent.refused(error.refusal.reasons);
      setState(() => _quoteError = error);
    } finally {
      if (mounted) setState(() => _quoting = false);
    }
  }

  /// "Photo of the car": the tiles, the add button, what is asked and, after
  /// a refused Send, the error on the car that has none.
  Widget _carPhotos(AppLocalizations l10n, int index) {
    final line = _cars[index];
    final missing =
        _errors.contains('car_photo_required') && line.photos.isEmpty;
    return Column(
      key: Key('request-car-photos:$index'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l10n.odrCarPhotoTitle,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            for (final photo in line.photos)
              RequestPhotoTile(
                bytes: photo.bytes,
                uploading: photo.uploading,
                failed: photo.failed,
                onRemove: () => setState(() => line.photos.remove(photo)),
                onRetry: () => setState(() => photo.failed = false),
              ),
            if (line.photos.length < maxCarPhotos)
              OutlinedButton.icon(
                key: Key('request-car-photo:$index'),
                style: missing
                    ? OutlinedButton.styleFrom(
                        foregroundColor: AppColors.errorRed,
                        side: const BorderSide(
                          color: AppColors.errorRed,
                          width: 2,
                        ),
                      )
                    : null,
                onPressed: _busy
                    ? null
                    : () async {
                        await _addPhoto(line.photos, max: maxCarPhotos);
                        if (!mounted) return;
                        if (_cars.every((c) => c.photos.isNotEmpty)) {
                          setState(() => _clear(const ['car_photo_required']));
                        }
                      },
                icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                label: Text(l10n.prqAddPhoto),
              ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: missing
              ? Text(
                  l10n.odrCarPhotoMissing,
                  key: Key('request-car-photo-error:$index'),
                  style: const TextStyle(
                    fontSize: 14,
                    color: AppColors.errorRed,
                  ),
                )
              : Text(
                  l10n.odrCarPhotoHint,
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.35,
                    color: AppColors.muted,
                  ),
                ),
        ),
      ],
    );
  }

  // -------------------------------------------------------------------------
  // Photos.
  // -------------------------------------------------------------------------

  Future<void> _addPhoto(
    List<_Photo> photos, {
    int max = requestMaxPhotosPerPiece,
  }) async {
    final l10n = AppLocalizations.of(context)!;
    if (photos.length >= max) return;
    final source = await pickLotOption<ImageSource>(
      context,
      title: l10n.prqAddPhoto,
      options: [
        LotOption(ImageSource.camera, l10n.prqTakePhoto),
        LotOption(ImageSource.gallery, l10n.prqChoosePhoto),
      ],
    );
    if (source == null || !mounted) return;
    PickedRequestPhoto? picked;
    try {
      picked = await widget.photoPicker(source);
    } catch (_) {
      picked = null;
    }
    if (picked == null || !mounted) return;
    final problem = requestPhotoProblem(picked.bytes);
    if (problem != null) {
      showErrorSnackBar(
        context,
        problem == 'photo_too_large'
            ? l10n.prqPhotoTooLarge
            : l10n.prqPhotoNotImage,
      );
      return;
    }
    setState(() => photos.add(_Photo(picked!.bytes)));
  }

  /// The photos of every box, "something else" and car.
  List<List<_Photo>> get _photoLists => [
    for (final b in _boxes) b.photos,
    for (final o in _others) o.photos,
    for (final c in _cars) c.photos,
  ];

  /// Uploads every photo into [businessId]'s folder (a photo already there
  /// stays). False when one could not go up.
  Future<bool> _uploadPhotos(String businessId) async {
    for (final photos in _photoLists) {
      for (final photo in photos) {
        if (photo.path.isNotEmpty && photo.uploadedFor == businessId) continue;
        setState(() {
          photo.uploading = true;
          photo.failed = false;
        });
        try {
          final path = await _service.uploadPhoto(
            businessId: businessId,
            bytes: photo.bytes,
            contentType: sniffRequestPhotoType(photo.bytes) ?? 'image/jpeg',
          );
          if (!mounted) return false;
          photo.path = path;
          photo.uploadedFor = businessId;
        } catch (_) {
          if (!mounted) return false;
          setState(() => photo.failed = true);
          return false;
        } finally {
          if (mounted) setState(() => photo.uploading = false);
        }
      }
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Send.
  // -------------------------------------------------------------------------

  RequestDraft _draft(RequestOption option, {bool asking = false}) {
    final windowParts = _plannedWindow.split('-');
    final bring = _handoff == requestHandoffBringIn;
    final arrange = arrangesHandover(option, _handoff);
    return RequestDraft(
      businessId: option.businessId,
      destinationCountryId: option.countryId,
      handoff: _handoff,
      locationId: arrange && _locationId.isEmpty
          ? (option.locations.firstOrNull?.id ?? '')
          : _locationId,
      arrangeHandover: arrange,
      neededBy: _neededBy,
      plannedDate: _plannedDate,
      pickupAddress: _composedAddress,
      pickupDate: _pickupDate,
      pickupWindow: _pickupWindow,
      pickupNote: _pickupNote.text,
      senderName: _senderName.text,
      senderPhone: _senderPhone.text,
      receiverName: _receiverName.text,
      receiverPhone: _receiverPhone.text,
      pieces: basketDrafts(
        _basket,
        _theCatalog,
        option,
        _mode,
        omitCarsForNonTakers: asking,
      ),
      language: _language,
      idempotencyKey: _idempotencyKey,
      shipMode: _mode,
      foundVia: _fromBusinessLink ? 'business' : 'laawol',
      channel: 'app',
      plannedWindow: bring && !arrange && windowParts.length == 2
          ? RequestTimeWindow(from: windowParts[0], to: windowParts[1])
          : null,
    );
  }

  /// Reasons that have no field of their own: said above the button.
  static const _bannerReasons = {
    'handoff_invalid',
    'pieces_required',
    'too_many_pieces',
    'too_many_photos',
    'text_too_long',
    'photo_invalid',
    'piece_kind_invalid',
    'size_invalid',
    'ship_mode_invalid',
    'air_unavailable',
    'quantity_invalid',
    'category_invalid',
    'box_size_invalid',
    'dims_invalid',
    'too_many_cars',
    'car_not_offered',
  };

  /// The names and numbers on the people screen, top to bottom, by the
  /// refusal each shows.
  static const _peopleFieldCodes = [
    'sender_name_required',
    'sender_phone_invalid',
    'receiver_name_required',
    'receiver_phone_invalid',
  ];

  /// What the "What is inside?" pictures of a package can refuse.
  static const _insideFieldReasons = {
    'inside_empty',
    'inside_paid_required',
    'inside_paid_invalid',
    'inside_condition_required',
    'inside_condition_invalid',
    'inside_model_required',
    'inside_other_required',
    'weight_invalid',
    'weight_kg_invalid',
  };

  /// A refused Send: scroll the first section with a problem into view, so
  /// the error is not far above or below the button that was pressed.
  void _showFirstProblem(Iterable<String> reasons) {
    final section = firstProblemSection(reasons);
    if (section == null) {
      // Guests are told "nobody picks up there" under the address, which
      // is on its own screen since 1.0.51: go there.
      if (_namesHidden &&
          _handoff == requestHandoffCollect &&
          reasons.contains('pickup_out_of_area')) {
        _scrollBackTo(_pickupKey);
      }
      return;
    }
    // An open "Is this a phone?" is the first thing to answer.
    if (_showElectronics()) return;
    // A phone with no price, or nobody said new or second hand: go to that
    // itself, its error is further down than the top of the section (seen
    // on the simulator 12/19).
    if (section == RequestFormSection.items &&
        _mode == 'air' &&
        reasons.any(_insideFieldReasons.contains)) {
      for (final piece in _others) {
        final field = piece.inside.firstProblemField();
        if (field.isEmpty && piece.inside.picks.isNotEmpty) continue;
        FocusManager.instance.primaryFocus?.unfocus();
        setState(() => _checkFocus = null);
        _scrollBackTo(
          piece.anchor,
          then: () =>
              setState(() => _checkFocus = (lineKey: piece.key, field: field)),
        );
        return;
      }
    }
    if (section == RequestFormSection.people) {
      // Every problem is a name or a number: the people screen stays, its
      // banner on top and the first one in red in sight.
      _showPeopleProblem(
        _peopleFieldCodes
                .where(reasons.contains)
                .map((code) => _peopleFieldKeys[code]!)
                .firstOrNull ??
            _peopleKey,
      );
      return;
    }
    final key = switch (section) {
      RequestFormSection.items => _itemsKey,
      // A pickup's problems (no address, nobody comes there) are on its
      // address screen.
      RequestFormSection.handoff =>
        _handoff == requestHandoffCollect ? _pickupKey : _handoffKey,
      RequestFormSection.when => _whenKey,
      RequestFormSection.people => _peopleKey,
    };
    _scrollBackTo(key);
  }

  /// "Add a photo first?": the boxes and "something else" lines with no
  /// photo and no price of their own, for the business(es) about to get the
  /// request.
  List<PhotoGap> _photoGaps(List<RequestOption> options) => photoGaps(
    boxes: [
      for (final b in _boxes)
        PhotoLineInfo(
          kind: requestPieceBox,
          hasPhoto: b.photos.isNotEmpty,
          boxSize: b.effectiveSize,
        ),
    ],
    others: [
      for (final o in _others)
        PhotoLineInfo(kind: requestPieceOther, hasPhoto: o.photos.isNotEmpty),
    ],
    options: options,
  );

  /// Asks once before sending. Returns whether to send, and whether the
  /// photo comes later. "Add a photo" opens the picker for that piece and
  /// sends nothing yet.
  Future<({bool send, bool later})> _remindPhoto(
    List<RequestOption> options,
  ) async {
    const stop = (send: false, later: false);
    if (_photoReminderSkipped) return (send: true, later: false);
    final gaps = _photoGaps(options);
    if (gaps.isEmpty) return (send: true, later: false);
    final choice = await showPhotoReminderSheet(
      context,
      handled: _handledChosen,
    );
    if (!mounted || choice == null) return stop;
    switch (choice) {
      case PhotoReminderChoice.addPhoto:
        final gap = gaps.first;
        await _addPhoto(
          gap.kind == requestPieceBox
              ? _boxes[gap.index].photos
              : _others[gap.index].photos,
          max: gap.kind == requestPieceBox
              ? requestMaxPhotosPerBox
              : requestMaxPhotosPerPiece,
        );
        return stop;
      case PhotoReminderChoice.sendWithout:
        _photoReminderSkipped = true;
        return (send: true, later: false);
      case PhotoReminderChoice.sendLater:
        return (send: true, later: true);
    }
  }

  /// A request went out: forget the draft without making the sent page wait
  /// for the disk.
  void _finishDraft() {
    _draftDone = true;
    _draftTimer?.cancel();
    unawaited(_draftStore.clear(_scopeKey));
  }

  // -------------------------------------------------------------------------
  // The check before Send (docs/AI_REQUEST_CHECK.md).
  // -------------------------------------------------------------------------

  /// The server said the check is on (`listPackageRequestOptions.aiCheck`,
  /// or `aiReady`).
  bool get _checkOn => (_options?.aiCheck ?? false) || _readyOn;

  /// "Can a company price this?" (§10): `listPackageRequestOptions.aiReady`.
  bool get _readyOn => _options?.aiReady ?? false;

  /// The basket as the contract sends it: item facts only (never a name,
  /// a phone, an address, a photo or a VIN). With a [round] (the ready
  /// check) also the receiver's calling code and digit count, and the
  /// destinations on offer (not sent).
  CheckInput _checkInput({int round = 0}) {
    final catalog = _theCatalog;
    final air = _mode == 'air';
    var i = 0;
    return checkInputFor(
      [
        for (final e in _qty.entries)
          if (e.value > 0)
            checkListItem('i${i++}', catalog.item(e.key)?.label ?? '', e.value),
        if (_barrels > 0) checkBarrelItem('barrel', _barrels),
        for (final b in _boxes)
          checkBoxItem(
            b.key,
            size: b.effectiveSize,
            dimsIn: b.dims == null ? null : [b.dims!.l, b.dims!.w, b.dims!.h],
            quantity: b.quantity,
          ),
        for (final w in _weights)
          checkWeightItem(
            w.key,
            priceCategoryOf(w.categoryId)?.label('en') ?? w.categoryId,
            value: parseWeight(w.controller.text, w.unit),
            unit: w.unit,
          ),
        for (final c in _cars)
          checkCarItem(
            c.key,
            year: c.value.year,
            make: c.value.make,
            model: c.value.model,
            runs: c.value.runs,
          ),
        for (final o in _others)
          checkElseItem(
            o.key,
            air: air,
            description: o.description.text,
            inside: o.inside,
          ),
      ],
      lang: _language,
      mode: _mode,
      countryId: _countryId,
      draftId: _checkDraftId,
      kinds: offeredCheckKinds(_mode, barrel: catalog.barrel, cars: _carsOk),
      round: round,
      receiver: round > 0 ? _checkReceiver() : null,
      destinations: round > 0 ? _checkDestinations() : const [],
      countries: round > 0
          ? [for (final c in _options?.countries ?? const []) c.id]
          : const [],
    );
  }

  /// The receiver's calling code and digit count; null once the customer
  /// answered "No, Guinea" for this code and country (asked once).
  CheckReceiver? _checkReceiver() {
    final receiver = checkReceiverOf(
      _receiverPhone.text,
      fallbackIso:
          CallingCodeCatalog.countryCodeForReference(_countryId) ?? 'US',
    );
    if (receiver == null) return null;
    return _receiverAnswered.contains(checkReceiverKey(receiver, _countryId))
        ? null
        : receiver;
  }

  /// Every destination this form offers, by its name in the reader's
  /// language, with its calling code.
  List<CheckDestination> _checkDestinations() {
    final locale = Localizations.localeOf(context);
    return checkDestinationsOf([
      for (final c
          in _options?.countries ?? const <({String id, String name})>[])
        (id: c.id, name: localizedCountryNameById(c.id, c.name, locale)),
    ]);
  }

  /// The check for this basket, started once (the same basket reuses the
  /// same answer); null when it failed.
  Future<List<CheckQuestion>?> _startCheck(CheckInput input) {
    final sig = input.signature;
    final run = _checkRun;
    if (run != null && run.sig == sig) return run.answer;
    Future<List<CheckQuestion>?> ask() async {
      try {
        return readCheckResult(
          await _service.checkDraft(input.toJson()),
          input,
        );
      } catch (_) {
        return null;
      }
    }

    final answer = ask();
    _checkRun = (sig: sig, answer: answer);
    return answer;
  }

  // -------------------------------------------------------------------------
  // "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10, `aiReady`).
  // -------------------------------------------------------------------------

  /// Each line's photos, by the line id the check is sent.
  List<({String itemId, List<Uint8List> photos})> get _checkPhotoLines => [
    for (final b in _boxes)
      (itemId: b.key, photos: [for (final p in b.photos) p.bytes]),
    for (final o in _others)
      (itemId: o.key, photos: [for (final p in o.photos) p.bytes]),
    for (final c in _cars)
      (itemId: c.key, photos: [for (final p in c.photos) p.bytes]),
  ];

  /// This round's check for the basket as it is now, with its photos
  /// (shrunk once each); the same basket reuses the same call, whatever the
  /// receiver's number (rule 1 is worked out again on the phone). Null when
  /// it failed.
  Future<_ReadyAnswer?> _startReadyCheck() async {
    final base = _checkInput(round: _checkRound);
    final shrunk = await checkPhotosFor(
      _checkPhotoLines,
      widget.photoShrinker,
      cache: _shrunk,
    );
    final input = base.withPhotos(shrunk.photos);
    final sig = input.readySignature;
    final run = _readyRun;
    if (run != null && run.sig == sig) return run.answer;
    Future<_ReadyAnswer?> ask() async {
      try {
        final raw = await _service.checkDraft(input.toJson());
        return raw is Map
            ? (raw: raw, input: input, photos: shrunk.bytes)
            : null;
      } catch (_) {
        return null;
      }
    }

    final answer = ask();
    _readyRun = (sig: sig, answer: answer);
    return answer;
  }

  /// The ready check before Send: "is it electronic?" first (as today),
  /// then this round's check, waiting at most 12 s from the tap with
  /// "Checking your request...". The lines it moved are moved at once (with
  /// Undo); its questions show in place of Send, blocking ones without
  /// "Send anyway". Slow or failed: the phone's own rule questions (10.4).
  /// After round 3 the form sends without checking.
  Future<bool> _readyCheckStops({required bool asking}) async {
    if (_stopAtElectronics()) return true;
    if (_checkAsked || _checkRound > maxCheckRounds) return false;
    if (_checkInput().items.isEmpty) return false;
    final copy = ReadyRuleCopy.of(AppLocalizations.of(context)!);
    _ReadyAnswer? answer;
    Future<void> ask() async {
      await _electronicsWait;
      if (!mounted || _openElectronics != null) return;
      answer = await _startReadyCheck();
    }

    setState(() {
      _busy = true;
      _checkWaiting = true;
    });
    try {
      _askElectronics();
      await ask().timeout(checkWaitReady, onTimeout: () {});
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _checkWaiting = false;
        });
      }
    }
    if (!mounted || _stopAtElectronics()) return true;
    _checkAsked = true;
    // The receiver's number as it is now (it may have been typed after the
    // call started).
    final now = _checkInput(round: _checkRound);
    final got = answer;
    var questions = <CheckQuestion>[];
    var fixes = <CheckAutoFix>[];
    var photos = const <Uint8List>[];
    if (got != null) {
      final input = now.withPhotos(got.input.photos);
      fixes = readCheckFixes(
        got.raw,
        input,
        undone: _undoneFixes,
        noDevice: _noDeviceLines,
      );
      questions = withoutFixedLines(
        readReadyCheckResult(got.raw, input, copy),
        fixes,
      );
      photos = got.photos;
    } else {
      questions = readyRuleQuestions(now, copy);
    }
    questions = _electronics.keepOpen(questions, now);
    final applied = <_AppliedFix>[];
    if (fixes.isNotEmpty) {
      setState(() {
        for (final fix in fixes) {
          if (_applyAutoFix(fix) case final a?) applied.add(a);
        }
        _autoFixes.addAll(applied);
        _errors = {};
        _banner = '';
        _reconcileBusiness();
      });
    }
    if (applied.isEmpty && questions.isEmpty) return false;
    AppHaptics.refuse();
    // A moved line that needs more (a phone's model and price, a car, a
    // box's size) opens at once; Send waits for it (the form requires it).
    final more = applied.where((a) => a.fix.needsMore).firstOrNull;
    if (more != null) {
      _roundChanged = true;
      _closeRound();
      final reveal = more.reveal;
      final focus = more.focus;
      if (reveal != null) {
        _scrollBackTo(
          reveal,
          then: focus == null
              ? null
              : () => setState(() => _checkFocus = focus),
        );
      }
      return true;
    }
    if (questions.isNotEmpty) {
      setState(
        () => _checkShown = (
          asking: asking,
          questions: questions,
          photos: photos,
        ),
      );
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target =
          (questions.isNotEmpty ? _checkKey : _autoFixKey).currentContext;
      if (!mounted || target == null || !target.mounted) return;
      Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
        alignment: 0.5,
      );
    });
    return true;
  }

  /// The questions of this round are closed: when an answer changed the
  /// form, the next look runs the next round (none after round 3).
  void _closeRound() {
    if (!_roundChanged) return;
    _roundChanged = false;
    _checkRound++;
    _readyRun = null;
    if (_checkRound <= maxCheckRounds) _checkAsked = false;
  }

  final _autoFixKey = GlobalKey();

  /// Moves one line as the check said (§10.8), keeping its words, count and
  /// photos; null when the line is no longer there. The answer holds how to
  /// put it back.
  _AppliedFix? _applyAutoFix(CheckAutoFix fix) {
    switch (fix.move) {
      case CheckMove.otherPicture:
      case CheckMove.swapPicture:
        final piece = _elseByKey(fix.itemId);
        if (piece == null) return null;
        final before = InsideDraft.fromJson(piece.inside.toJson());
        if (fix.move == CheckMove.otherPicture) {
          moveInsidePicture(piece.inside, fix.to);
        } else {
          swapInsidePicture(piece.inside, fix.from, fix.to);
        }
        return _AppliedFix(
          fix,
          undo: () => restoreInside(piece.inside, before),
          reveal: piece.anchor,
          focus: isInsideElectronic(fix.to)
              ? (lineKey: piece.key, field: 'paid:${fix.to}')
              : null,
        );
      case CheckMove.otherToBarrel:
      case CheckMove.otherToBox:
      case CheckMove.otherToCar:
        final at = _others.indexWhere((o) => o.key == fix.itemId);
        if (at < 0) return null;
        if (fix.move == CheckMove.otherToCar && !_carsOk) return null;
        final piece = _others.removeAt(at);
        _parkedPieces.add(piece);
        void back() {
          _parkedPieces.remove(piece);
          _others.insert(at.clamp(0, _others.length), piece);
        }

        if (fix.move == CheckMove.otherToBarrel) {
          final before = _barrels;
          _barrels = (_barrels + 1).clamp(1, requestMaxQuantity);
          return _AppliedFix(
            fix,
            undo: () {
              _barrels = before;
              back();
            },
          );
        }
        if (fix.move == CheckMove.otherToBox) {
          final box = _BoxLine()
            ..photos.addAll(piece.photos.take(requestMaxPhotosPerBox));
          _boxes.add(box);
          return _AppliedFix(
            fix,
            undo: () {
              _boxes.remove(box);
              back();
            },
            reveal: box.anchor,
          );
        }
        final car = _CarLine()..photos.addAll(piece.photos.take(maxCarPhotos));
        _cars.add(car);
        return _AppliedFix(
          fix,
          undo: () {
            _cars.remove(car);
            car.vin.dispose();
            back();
          },
          reveal: car.anchor,
        );
      case CheckMove.boxToCar:
      case CheckMove.boxToBarrel:
        final at = _boxes.indexWhere((b) => b.key == fix.itemId);
        if (at < 0) return null;
        if (fix.move == CheckMove.boxToCar && !_carsOk) return null;
        final box = _boxes.removeAt(at);
        void back() => _boxes.insert(at.clamp(0, _boxes.length), box);
        if (fix.move == CheckMove.boxToBarrel) {
          final before = _barrels;
          _barrels = (_barrels + box.quantity).clamp(1, requestMaxQuantity);
          return _AppliedFix(
            fix,
            undo: () {
              _barrels = before;
              back();
            },
          );
        }
        final car = _CarLine()..photos.addAll(box.photos.take(maxCarPhotos));
        _cars.add(car);
        return _AppliedFix(
          fix,
          undo: () {
            _cars.remove(car);
            car.vin.dispose();
            back();
          },
          reveal: car.anchor,
        );
      case CheckMove.barrelToBox:
        if (_barrels <= 0) return null;
        final before = _barrels;
        final box = _BoxLine()..quantity = before;
        _barrels = 0;
        _boxes.add(box);
        return _AppliedFix(
          fix,
          undo: () {
            _boxes.remove(box);
            _barrels = before;
          },
          reveal: box.anchor,
        );
    }
  }

  /// Undo: the line goes back as it was, and the check never moves it there
  /// again for this form.
  void _undoAutoFix(CheckAutoFix fix) {
    if (_busy) return;
    final at = _autoFixes.indexWhere((a) => a.fix.key == fix.key);
    if (at < 0) return;
    AppHaptics.selection();
    setState(() {
      _autoFixes.removeAt(at).undo();
      _undoneFixes.add(fix.key);
      _checkFocus = null;
      _errors = {};
      _banner = '';
      _reconcileBusiness();
    });
  }

  /// What the submitted request keeps of the ready check: the moves not
  /// undone and "This photo is right" (§10.3, §10.8).
  Map<String, Object?> get _readyPayload => {
    if (_readyOn && _autoFixes.isNotEmpty)
      'autoFixed': [
        for (final a in _autoFixes.take(maxCheckFixes)) a.fix.toJson(),
      ],
    if (_readyOn && _photoKept) 'photoChecked': 'customer_kept',
  };

  // -------------------------------------------------------------------------
  // "Is it electronic?" while filling in (docs/AI_REQUEST_CHECK.md §9).
  // -------------------------------------------------------------------------

  /// The package as the check reads it.
  CheckItem _insideItem(_ElsePiece piece) =>
      checkElseItem(piece.key, air: true, inside: piece.inside);

  /// Asks about the words under Other nobody asked about yet. After 3 s, or
  /// when the call fails, the word list answers; an answer that comes later
  /// can still open a question.
  void _askElectronics() {
    if (!_checkOn || _mode != 'air') return;
    final input = _electronics.start(_checkInput());
    if (input == null) return;
    final settled = Completer<void>();
    void settle(ElectronicsReading? reading) {
      _electronics.settle(input, reading);
      if (!settled.isCompleted) settled.complete();
      if (mounted) setState(() {});
    }

    final slow = Timer(checkWait, () => settle(null));
    _electronicsTimers.add(slow);
    Future<void> ask() async {
      ElectronicsReading? reading;
      try {
        reading = readElectronics(
          await _service.checkDraft(input.toJson()),
          input,
        );
      } catch (_) {
        // The word list answers.
      }
      slow.cancel();
      _electronicsTimers.remove(slow);
      settle(reading);
    }

    unawaited(ask());
    _electronicsWait = Future.wait([_electronicsWait, settled.future]);
  }

  /// The question under this package's Other field, or null.
  CheckQuestion? _electronicsQuestion(
    _ElsePiece piece,
    AppLocalizations l10n,
  ) => _checkOn && _mode == 'air'
      ? _electronics.question(_insideItem(piece), CheckCopy.of(l10n))
      : null;

  /// The first package whose question is still open, or null.
  _ElsePiece? get _openElectronics {
    final l10n = AppLocalizations.of(context)!;
    for (final piece in _others) {
      if (_electronicsQuestion(piece, l10n) != null) return piece;
    }
    return null;
  }

  /// Next on the items screen. Words under Other are asked "is it
  /// electronic?" by Air when the field is left: Next waits for that
  /// (3 s at most) and stays while the question is open, so it is never
  /// left behind on a screen the customer has gone past.
  Future<void> _itemsNext() async {
    if (_itemsChecking) return;
    AppHaptics.selection();
    FocusManager.instance.primaryFocus?.unfocus();
    if (_checkOn && _mode == 'air') {
      _askElectronics();
      setState(() => _itemsChecking = true);
      try {
        // (Future.wait underneath: made a plain Future<void> to time out.)
        await _electronicsWait
            .then<void>((_) {})
            .timeout(checkWait, onTimeout: () {});
      } finally {
        if (mounted) setState(() => _itemsChecking = false);
      }
      if (!mounted || _stopAtElectronics()) return;
    }
    if (_stopAtItemsProblems()) return;
    _goTo(RequestPage.handoff);
  }

  /// A box with no size (or any other problem of this screen): shown here,
  /// red, and Next stays, so Send at the end never goes back to Step 2.
  /// Only what every company would refuse stops here (a kilo company and a
  /// pounds company have different weight limits); the rest waits for the
  /// company to be chosen.
  bool _stopAtItemsProblems() {
    final rows = _rows;
    if (rows.isEmpty) return false;
    Set<String>? common;
    for (final row in rows) {
      final option = row.option;
      final mine = itemsScreenProblems(
        validateRequestDraft(
          _draft(option),
          option: option,
          today: _today,
          skipWhen: true,
        ),
      ).toSet();
      common = common == null ? mine : common.intersection(mine);
      if (common.isEmpty) break;
    }
    final problems = itemsScreenProblems({...?common, ..._insideReasons()});
    if (problems.isEmpty) return false;
    final l10n = AppLocalizations.of(context)!;
    AppHaptics.refuse();
    _unsent.refused(problems);
    setState(() {
      _errors = problems.toSet();
      final general = problems.where(_bannerReasons.contains).toList();
      _banner = general.isEmpty
          ? l10n.prqFixErrors
          : requestReasonText(l10n, general.first) ?? l10n.prqFixErrors;
    });
    _showFirstProblem(problems);
    return true;
  }

  /// Scrolls to the open "Is this a phone?"; false when there is none.
  bool _showElectronics() {
    final piece = _openElectronics;
    if (piece == null) return false;
    FocusManager.instance.primaryFocus?.unfocus();
    _scrollBackTo(piece.questionAnchor, alignment: 0.3);
    return true;
  }

  /// Send is refused while that question is open, like a missing field.
  bool _stopAtElectronics() {
    if (!_showElectronics()) return false;
    AppHaptics.refuse();
    setState(() => _banner = AppLocalizations.of(context)!.rqcMustAnswer);
    return true;
  }

  /// Yes: the words move to that picture and its price is asked for. No: the
  /// question closes and the item stays as typed.
  void _answerElectronics(_ElsePiece piece, CheckChoice choice) {
    if (_busy) return;
    AppHaptics.selection();
    final kind = choice.action.kind;
    setState(() {
      _banner = '';
      _checkFocus = null;
      if (choice.action.isKeep) {
        _electronics.answeredNo(_insideItem(piece));
        _noDeviceLines.add(piece.key);
      } else {
        moveInsidePicture(piece.inside, kind);
        _errors = {};
        _reconcileBusiness();
      }
    });
    if (choice.action.isKeep) return;
    _scrollBackTo(
      piece.anchor,
      then: () => setState(
        () => _checkFocus = (lineKey: piece.key, field: 'paid:$kind'),
      ),
    );
  }

  /// The last look is on screen: the check starts now, so Send rarely
  /// waits for it.
  void _preStartCheck() {
    if (_readyOn) {
      _preStartReadyCheck();
      return;
    }
    if (!_checkOn || _checkAsked || _checkRun != null) return;
    // The words are about to move to another picture: asked after that.
    if (_openElectronics != null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _checkAsked || _checkRun != null) return;
      final input = _checkInput();
      if (input.items.isNotEmpty) unawaited(_startCheck(input));
    });
  }

  /// The ready check's round starts as the last look opens (the photos are
  /// shrunk in the background), so Send rarely waits.
  void _preStartReadyCheck() {
    if (_checkAsked ||
        _readyRun != null ||
        _readyStarting ||
        _checkShown != null ||
        _checkRound > maxCheckRounds ||
        _openElectronics != null) {
      return;
    }
    _readyStarting = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        if (!mounted || _checkAsked || _readyRun != null) return;
        if (_checkInput().items.isEmpty) return;
        await _startReadyCheck();
      } finally {
        _readyStarting = false;
      }
    });
  }

  /// The check before Send. First "is it electronic?" for words under Other
  /// nobody answered about: an open question refuses this Send. Then the
  /// check itself, once per form. Both wait at most 3 s from the tap.
  /// With questions they show in place of Send (true: this Send stops
  /// here); with none the Send goes on. A failed or slow call falls back to
  /// the word list on this phone (§8).
  Future<bool> _checkStops({required bool asking}) async {
    if (_readyOn) return _readyCheckStops(asking: asking);
    if (!_checkOn) return false;
    if (_stopAtElectronics()) return true;
    final input = _checkInput();
    if (input.items.isEmpty) return false;
    final copy = CheckCopy.of(AppLocalizations.of(context)!);
    List<CheckQuestion>? questions;
    Future<void> ask() async {
      await _electronicsWait;
      if (!mounted || _checkAsked || _openElectronics != null) return;
      questions = await _startCheck(input);
    }

    setState(() => _busy = true);
    try {
      _askElectronics();
      if (!_checkAsked) unawaited(_startCheck(input));
      await ask().timeout(checkWait, onTimeout: () {});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted || _stopAtElectronics()) return true;
    if (_checkAsked) return false;
    _checkAsked = true;
    final shown = _electronics.keepOpen(
      questions ?? wordListQuestions(input, copy),
      input,
    );
    if (shown.isEmpty) return false;
    AppHaptics.refuse();
    setState(
      () => _checkShown = (asking: asking, questions: shown, photos: const []),
    );
    // The questions come into view (they replace the Send button).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = _checkKey.currentContext;
      if (!mounted || target == null || !target.mounted) return;
      Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
        alignment: 0.5,
      );
    });
    return true;
  }

  _ElsePiece? _elseByKey(String key) {
    for (final o in _others) {
      if (o.key == key) return o;
    }
    return null;
  }

  /// One tap fixes it: the form changes, then the last look again, or the
  /// field that still needs typing.
  void _answerCheck(CheckQuestion question, CheckChoice choice) {
    final shown = _checkShown;
    if (shown == null || _busy) return;
    final input = _checkInput();
    final fix = planCheckFix(input, question.itemId, choice.action);
    if (choice.action.isKeep && checkMustAnswer([question])) {
      for (final item in input.items) {
        if (item.id == question.itemId) _electronics.answeredNo(item);
      }
      if (question.itemId case final id?) _noDeviceLines.add(id);
    }
    // "No, Guinea": the number stays as it is; not asked again for it.
    if (_readyOn &&
        choice.action.type == 'focus_field' &&
        choice.action.field == 'receiverPhone') {
      if (checkReceiverOf(
            _receiverPhone.text,
            fallbackIso:
                CallingCodeCatalog.countryCodeForReference(_countryId) ?? 'US',
          )
          case final r?) {
        _receiverAnswered.add(checkReceiverKey(r, _countryId));
      }
    }
    // "This photo is right" (§10.3): the request says so to the business.
    if (_readyOn && choice.action.isKeep && isPhotoQuestion(question)) {
      _photoKept = true;
    }
    if (_readyOn && !choice.action.isKeep && fix.kind != CheckFixKind.none) {
      _roundChanged = true;
    }
    final rest = [
      for (final q in shown.questions)
        if (q.id != question.id) q,
    ];
    final piece = _elseByKey(fix.itemId);
    GlobalKey? reveal;
    VoidCallback? then;
    setState(() {
      switch (fix.kind) {
        case CheckFixKind.none:
          break;
        case CheckFixKind.mode:
          reveal = _modeKey;
        case CheckFixKind.receiverPhone:
          reveal = _peopleFieldKeys['receiver_phone_invalid'];
        case CheckFixKind.country:
          // Another country has its own companies and lists: the form goes
          // back to what is sent there (or to Sea or Air when that changes).
          _pickCountryId(fix.target);
          reveal = _mode.isEmpty ? _modeKey : _itemsKey;
        case CheckFixKind.focus:
          for (final b in _boxes) {
            if (b.key == fix.itemId) reveal = b.anchor;
          }
          for (final c in _cars) {
            if (c.key == fix.itemId) reveal = c.anchor;
          }
          if (piece == null && reveal == null) {
            // A list item, a weight or the barrels.
            reveal = _itemsKey;
          } else if (piece != null && fix.field == 'photo') {
            reveal = piece.anchor;
          } else if (piece != null) {
            reveal = piece.anchor;
            if (_mode == 'air') {
              _checkFocus = (
                lineKey: piece.key,
                field: fix.field == 'description' || fix.field == 'contents'
                    ? 'other'
                    : fix.insideId.isEmpty
                    ? ''
                    : '${fix.field}:${fix.insideId}',
              );
            } else {
              then = piece.descriptionFocus.requestFocus;
            }
          }
        case CheckFixKind.movePicture:
          if (piece == null) break;
          moveInsidePicture(piece.inside, fix.target);
          if (fix.opensItems) {
            reveal = piece.anchor;
            _checkFocus = (
              lineKey: piece.key,
              field: '${fix.field}:${fix.insideId}',
            );
          }
        case CheckFixKind.toBarrel:
          if (piece == null) break;
          _others.remove(piece);
          piece.dispose();
          _barrels = (_barrels + 1).clamp(1, requestMaxQuantity);
        case CheckFixKind.toBox:
          if (piece == null) break;
          final box = _BoxLine()
            ..photos.addAll(piece.photos.take(requestMaxPhotosPerBox));
          _others.remove(piece);
          piece.dispose();
          _boxes.add(box);
          reveal = box.anchor;
        case CheckFixKind.toCar:
          if (piece == null || !_carsOk) break;
          final car = _CarLine()
            ..photos.addAll(piece.photos.take(maxCarPhotos));
          _others.remove(piece);
          piece.dispose();
          _cars.add(car);
          reveal = car.anchor;
      }
      // Anything that opens the form again closes the questions (they are
      // not asked again for this form); otherwise the rest stay.
      _checkShown = reveal != null || rest.isEmpty
          ? null
          : (asking: shown.asking, questions: rest, photos: shown.photos);
      if (_readyOn && _checkShown == null) _closeRound();
      _errors = {};
      _banner = '';
      _reconcileBusiness();
    });
    final target = reveal;
    if (target != null) _scrollBackTo(target, then: then);
  }

  /// "Send anyway": the request goes as it is.
  void _sendAnyway() {
    final shown = _checkShown;
    if (shown == null || _busy) return;
    setState(() => _checkShown = null);
    unawaited(shown.asking ? _sendAsk() : _send());
  }

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context)!;
    final row = _chosenRow(_rows);
    if (_busy || row == null) return;
    // The notice with "Remove the car" is already on screen.
    if (_carBlocked(_rows) || _packagesBlocked(_rows)) {
      AppHaptics.refuse();
      return;
    }
    final option = row.option;
    final draft = _draft(option);
    final reasons = {
      ...validateRequestDraft(
        draft,
        option: option,
        today: _today,
        requireWindow: true,
      ),
      ..._insideReasons(),
    }.toList();
    if (reasons.isNotEmpty) {
      AppHaptics.refuse();
      _unsent.refused(reasons);
      setState(() {
        _errors = reasons.toSet();
        final general = reasons.where(_bannerReasons.contains).toList();
        _banner = general.isEmpty
            ? l10n.prqFixErrors
            : requestReasonText(l10n, general.first) ?? l10n.prqFixErrors;
      });
      _showFirstProblem(reasons);
      return;
    }
    // The check before Send first, then the photo reminder (as the website).
    if (await _checkStops(asking: false) || !mounted) return;
    final reminder = await _remindPhoto([option]);
    if (!reminder.send || !mounted) return;
    // A slow answer may have come in behind the reminder.
    if (_stopAtElectronics()) return;
    final photoLater = reminder.later && _photoGaps([option]).isNotEmpty;
    setState(() {
      _busy = true;
      _banner = '';
      _errors = {};
    });
    try {
      if (!await _uploadPhotos(option.businessId)) {
        if (!mounted) return;
        AppHaptics.refuse();
        setState(() => _banner = l10n.spkErrPhotoUpload);
        return;
      }
      final sent = await _service.submit({
        ...submitRequestPayload(
          _draft(option),
          photoLater: photoLater,
          // Never booked at a price the customer did not see.
          barrelPriceUnseen: option.barrelPriceHidden && _barrels > 0,
        ),
        'draftId': _unsent.draftId,
        ..._readyPayload,
      });
      _unsent.sent();
      if (!mounted) return;
      _finishDraft();
      AppHaptics.commit();
      AppAnalytics.capture(AnalyticsEvent.packageRequestSent, {'mode': _mode});
      final locale = dateLocaleOf(context);
      final collect = _handoff == requestHandoffCollect;
      final day = collect ? _pickupDate : _plannedDate;
      final window = collect ? _pickupWindow : _plannedWindow;
      final parts = window.split('-');
      final windowText = parts.length == 2
          ? requestWindowShortText(parts[0], parts[1], _language)
          : null;
      final dayText = compareDayText(day, locale);
      // Built here, once: the route rebuilds its page later (a language
      // change, a finished sign-in), when this form is gone and can no longer
      // answer for its language.
      final page = PackageRequestSentScreen(
        submitted: sent,
        businessName: option.businessName,
        businessArea: option.area.text,
        collect: collect,
        service: _service,
        when: windowText == null
            ? dayText
            : l10n.prqDayWindow(dayText, windowText),
        where: collect
            ? _composedAddress
            : (_location?.address.isNotEmpty ?? false)
            ? _location!.address
            : (_location?.title ?? ''),
        weighs: row.basket.weighsAtCounter,
        cars: carSummaryLines([for (final c in _cars) c.value], carWords(l10n)),
        pieces: [
          for (final p in draft.pieces)
            if (p.kind != requestPieceCar)
              requestDraftPieceTitle(l10n, p, _language),
        ],
        arrange: arrangesHandover(option, _handoff),
        photoLater: photoLater,
      );
      await Navigator.of(
        context,
      ).pushReplacement(MaterialPageRoute<void>(builder: (_) => page));
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      _unsent.refused(failure.refusal.reasons);
      setState(() {
        _errors = failure.refusal.reasons.toSet();
        _banner = requestRefusalText(l10n, failure.refusal);
      });
      _showFirstProblem(failure.refusal.reasons);
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _banner = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _errorFor(AppLocalizations l10n, List<String> codes) {
    for (final code in codes) {
      if (_errors.contains(code)) return requestReasonText(l10n, code);
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Build.
  // -------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final customer = widget.customer ?? RequestCustomer.of(context);
    if (customer != null) _prefill(customer);
    final business = _options?.business;
    final toUs = _toUs;
    // Kept on screen while a sign-in reloads the businesses.
    if (toUs != null && _way == 'to_us') {
      return ToUsRequestForm(
        answer: toUs,
        viaBusiness: _fromBusinessLink || toUs.businessId.isNotEmpty,
        service: _service,
        photoPicker: widget.photoPicker,
        customer: customer,
        onBack: () => setState(() => _direction = 'choose'),
      );
    }
    if (toUs != null && !_loading && _way == 'choose') {
      return ToUsDirectionChoice(
        answer: toUs,
        onFromUs: () => setState(() => _direction = 'from_us'),
        onToUs: () => setState(() => _direction = 'to_us'),
      );
    }

    // Nobody has to sign in to ask for an estimate: a signed-out phone fills
    // the form (its name and WhatsApp number included) and the service starts
    // a guest session at the first photo or at Send, as the website does.
    Widget body;
    var formShown = false;
    _scopeKey = _computeScope();
    if (_loading || !_toUsSettled) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_loadError != null) {
      body = Center(
        child: RequestLoadFailed(
          message: requestErrorText(l10n, _loadError!),
          onRetry: _load,
        ),
      );
    } else if (business != null && !business.acceptRequests) {
      body = LotEmptyState(
        key: const Key('request-business-stopped'),
        icon: Icons.do_not_disturb_on_outlined,
        title: l10n.prqBusinessStopped(business.name),
      );
    } else if ((_options?.options ?? const []).isEmpty) {
      body = LotEmptyState(
        key: const Key('request-no-options'),
        icon: Icons.inventory_2_outlined,
        title: l10n.prqNoOptions,
      );
    } else {
      // A form the customer has started no longer offers the old draft.
      if (_offeredDraft != null &&
          (_basket.pieceCount > 0 || _handoff.isNotEmpty)) {
        _offeredDraft = null;
      }
      body = _form(l10n);
      formShown = true;
      _queueDraftSave();
    }

    // Every question screen after the country is a whole screen of its own
    // (1.0.51 items to pickup, 1.0.52 companies, day and people): its own
    // back, step and Listen at the top.
    final page = formShown ? _page : RequestPage.where;
    final ownScreen = page != RequestPage.where;
    // Back (the header's arrow, Android's back) goes one screen back with
    // the answers kept; only the first screen leaves the form.
    final back = formShown ? _previousPage(page) : null;
    return PopScope(
      canPop: back == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _goBack();
      },
      child: RequestTapTargets(
        child: Scaffold(
          backgroundColor: ownScreen ? AppColors.paper : AppColors.cream,
          body: ownScreen
              ? body
              : Column(
                  children: [
                    RequestPageHeader(
                      title: _carsAnywhere
                          ? l10n.odrSendPackageOrCar
                          : l10n.prqSendPackage,
                      subtitle: business?.name,
                      bottom: formShown && _showProgress
                          ? Padding(
                              padding: const EdgeInsets.only(
                                right: AppSpacing.xs,
                              ),
                              child: RequestProgressBar(progress: _progress),
                            )
                          : null,
                    ),
                    Expanded(child: body),
                  ],
                ),
        ),
      ),
    );
  }

  /// The place of [step] on the path; a step the path skips keeps the
  /// handoff's number.
  RequestProgress _progressOf(RequestStep step) =>
      requestProgressOf(
        step,
        viaBusiness: _fromBusinessLink,
        namesHidden: _namesHidden,
        handled: _handledOffered,
      ) ??
      requestProgressOf(
        RequestStep.handoff,
        viaBusiness: _fromBusinessLink,
        namesHidden: _namesHidden,
        handled: _handledOffered,
      ) ??
      const RequestProgress(3, 6);

  /// The kept-draft offer and the note at the top, on whichever screen shows.
  List<Widget> _notes() => [
    if (_offeredDraft case final draft?)
      RequestDraftBanner(
        hadPhotos: draft.hadPhotos,
        onContinue: () => _applyDraft(draft),
        onStartOver: _startOver,
      ),
    if (_topNote.isNotEmpty)
      RequestBanner(
        key: const Key('request-top-note'),
        text: _topNote,
        icon: Icons.info_outline,
      ),
  ];

  Widget _form(AppLocalizations l10n) {
    final options = _options!;
    final englishCountryName =
        options.countries.where((c) => c.id == _countryId).firstOrNull?.name ??
        catalogCountryById(_countryId)?.name ??
        '';
    final countryName = localizedCountryNameById(
      _countryId,
      englishCountryName,
      Localizations.localeOf(context),
    );
    final waitlist = !_fromBusinessLink && needsWaitlist(options, _countryId);
    final gap = waitlist ? null : _modeGap;
    _showProgress = !waitlist && gap == null;
    if (waitlist || gap != null) {
      _page = RequestPage.where;
      _step = RequestStep.where;
      _progress = _progressOf(RequestStep.where);
      _trackScreen(RequestPage.where);
      _saveUnsent(RequestPage.where);
    }
    // Nobody ships there yet, or not the way picked (Air, and only boats go
    // there; 12/21): a screen of its own, not a form squeezed under the
    // country list (docs/COUNTRY_WAITLIST.md). A missing way keeps the ways
    // to send it today under the bell.
    if (waitlist || gap != null) {
      final locale = Localizations.localeOf(context);
      return ColoredBox(
        color: AppColors.paper,
        child: ListView(
          key: Key(waitlist ? 'request-waitlist' : 'request-waitlist-way'),
          padding: const EdgeInsets.only(bottom: 48),
          children: [
            CountryWaitlistForm(
              key: ValueKey('waitlist:$_countryId:${gap?.mode ?? ''}'),
              countryId: waitlist
                  ? _countryId
                  : waitlistCountryId(options, _countryId),
              countryName: countryName,
              countryFlag: startCountryFlag(_countryId, englishCountryName),
              onChooseAnother: _leaveWaitlist,
              language: _language,
              joiner: widget.waitlistJoiner,
              seedName: _senderName.text.trim(),
              seedPhone: isRequestPhone(_senderPhone.text)
                  ? _senderPhone.text.trim()
                  : '',
              onServed: _load,
              way: gap?.mode ?? '',
              otherWays: gap == null
                  ? null
                  : ModeGapBlock(
                      gap: gap,
                      countryName: countryName,
                      nearbyName: (c) =>
                          localizedCountryNameById(c.id, c.name, locale),
                      onNearby: _tapNearby,
                      onOtherMode: _tapMode,
                    ),
            ),
          ],
        ),
      );
    }
    // One question per screen (1.0.51, 1.0.52): the screen asked for, as
    // far as the answers reach. The ticks of an ask choose first, so the
    // screen is settled on what they chose.
    if (_page.index >= RequestPage.compare.index && !_handledChosen) {
      _syncAskChoice();
    }
    final page = _settledPage();
    _page = page;
    // One total for the whole flow: a skipped screen keeps its number.
    _step = requestStepOfPage(page);
    _progress = _progressOf(_step);
    _trackScreen(page);
    _saveUnsent(page);
    final shown = switch (page) {
      RequestPage.where => _wherePage(l10n, countryName),
      RequestPage.items => _itemsPage(l10n, countryName),
      RequestPage.handoff => _handoffPage(l10n),
      RequestPage.pickup => _pickupPage(l10n),
      RequestPage.how => _howPage(l10n),
      RequestPage.priority => _priorityPage(l10n),
      RequestPage.ready => _readyPage(l10n),
      RequestPage.compare => _comparePage(l10n, countryName),
      RequestPage.when => _whenPage(l10n),
      RequestPage.people => _peoplePage(l10n),
    };
    // A screen of its own: it opens at its top, with its own scroll.
    return KeyedSubtree(
      key: ValueKey('request-page:${page.name}'),
      child: shown,
    );
  }

  void _saveUnsent(RequestPage page) =>
      _unsent.update(step: page.name, fields: _unsentFields(), lang: _language);

  /// Every box as typed, by the contract's keys (docs/UNSENT_REQUESTS.md).
  Map<String, String> _unsentFields() {
    final catalog = _theCatalog;
    final needed = _neededBy;
    final collect = _handoff == requestHandoffCollect;
    String lines(Iterable<String> all, [String between = '; ']) => [
      for (final line in all)
        if (line.trim().isNotEmpty) line.trim(),
    ].join(between);
    String carText(_CarLine c) =>
        '${c.value.year} ${c.value.make} ${c.value.model}'.trim();
    final insides = [for (final o in _others) o.inside];
    // By air "something else" is pictures and their own words.
    String otherText(_ElsePiece o) => _mode == 'air'
        ? lines([
            for (final e in o.inside.counts.entries)
              if (e.value > 0) '${e.key} ${e.value}',
            o.inside.otherText,
          ], ', ')
        : o.description.text;
    return {
      'fromCountry': 'united_states',
      'toCountry': _countryId,
      'shipMode': _mode.isNotEmpty ? _mode : _wanted,
      'handoff': _handoff,
      'pickupAddress': collect ? _pickupAddress.text : '',
      'note': _pickupNote.text,
      if (needed != null) 'arriveBy': requestDayKey(needed.date),
      'company': _businessId,
      'dropOffDay': _plannedDate,
      'dropOffTime': _plannedWindow,
      'pickupDay': _pickupDate,
      'pickupTime': _pickupWindow,
      'senderName': _senderName.text,
      ...requestDraftPhoneFields('sender', _senderPhone.text, _senderTyped),
      'receiverName': _receiverName.text,
      ...requestDraftPhoneFields(
        'receiver',
        _receiverPhone.text,
        _receiverTyped,
      ),
      'items': lines([
        for (final e in _qty.entries)
          if (e.value > 0)
            '${catalog.item(e.key)?.label ?? e.key} x ${e.value}',
        if (_barrels > 0) 'barrel x $_barrels',
        for (final b in _boxes)
          'box x ${b.quantity} - ${b.effectiveSize}'
              '${b.dims == null ? '' : ' ${b.dims!.l}x${b.dims!.w}x${b.dims!.h}'}',
        for (final w in _weights)
          '${priceCategoryOf(w.categoryId)?.label('en') ?? w.categoryId} x 1'
              ' - ${w.controller.text} ${w.unit}',
        for (final c in _cars) 'car x 1 - ${carText(c)}',
        for (final o in _others) 'other x 1 - ${otherText(o)}',
      ], '\n'),
      'itemsOther': lines([
        for (final o in _others)
          _mode == 'air' ? o.inside.otherText : o.description.text,
      ]),
      'carYear': lines([for (final c in _cars) c.value.year]),
      'carMake': lines([for (final c in _cars) c.value.make]),
      'carModel': lines([for (final c in _cars) c.value.model]),
      'carVin': lines([for (final c in _cars) c.vin.text]),
      'weight': lines([
        for (final w in _weights)
          if (w.controller.text.trim().isNotEmpty)
            '${w.controller.text.trim()} ${w.unit}',
        for (final i in insides)
          if (i.weight.trim().isNotEmpty) '${i.weight.trim()} ${i.weightUnit}',
      ]),
      'pricePaid': lines([
        for (final i in insides)
          for (final e in i.paid.entries)
            if (e.value.trim().isNotEmpty)
              '${e.key} ${e.value.trim()} ${i.currencies[e.key] ?? 'USD'}',
      ]),
      'deviceBrand': lines([
        for (final i in insides)
          if ((i.counts['phone'] ?? 0) > 0) i.phoneChoice.brand,
      ]),
      'deviceModel': lines([
        for (final i in insides)
          for (final e in i.models.entries)
            if (e.value.trim().isNotEmpty) '${e.key}: ${e.value.trim()}',
      ]),
      'photos': switch (_photoLists.fold<int>(0, (n, l) => n + l.length)) {
        0 => '',
        final n => '$n',
      },
    };
  }

  /// "Where is it going?" and "How should it travel?", with Next once both
  /// are answered (coming back here keeps them).
  Widget _wherePage(AppLocalizations l10n, String countryName) {
    final countryOptions = _countryOptions;
    return Column(
      children: [
        Expanded(
          child: ListView(
            key: const Key('request-form'),
            controller: _formScroll,
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.lg,
              48,
            ),
            children: [
              const PageVideoButton(
                pageId: PageVideoIds.sendWhere,
                padding: EdgeInsets.only(bottom: AppSpacing.md),
              ),
              ..._notes(),
              RequestSectionTitle(l10n.prqStepCountry),
              KeyedSubtree(
                key: _countryKey,
                child: _countryPart(l10n, countryName),
              ),
              if (_countryId.isNotEmpty && countryOptions.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.md),
                  child: Text(
                    l10n.prqNoBusinesses,
                    style: const TextStyle(color: AppColors.muted),
                  ),
                ),
              if (_modeAsked) ..._modeStep(l10n, countryName),
              if (_countryId.isNotEmpty &&
                  _mode.isNotEmpty &&
                  _modeGap == null &&
                  countryOptions.isNotEmpty &&
                  _offered.isEmpty) ...[
                const SizedBox(height: AppSpacing.md),
                Text(
                  _mode == 'air'
                      ? l10n.smcGapAir(countryName)
                      : l10n.smcGapSea(countryName),
                  key: const Key('request-no-business-mode'),
                  style: const TextStyle(color: AppColors.muted),
                ),
              ],
              const RequestDraftNotice(),
            ],
          ),
        ),
        if (_whereAnswered)
          Container(
            decoration: const BoxDecoration(
              color: AppColors.paper,
              border: Border(top: BorderSide(color: AppColors.hairline)),
            ),
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            child: SafeArea(
              top: false,
              child: RequestPrimaryButton(
                key: const Key('request-where-next'),
                label: l10n.next,
                onTap: () {
                  AppHaptics.selection();
                  _goTo(RequestPage.items);
                },
              ),
            ),
          ),
      ],
    );
  }

  /// "Where is it going?": big flag buttons for the countries businesses
  /// ship to (at most six), "Another country" under them for every other
  /// one, and once a country is chosen, that country alone with "Change".
  Widget _countryPart(AppLocalizations l10n, String countryName) {
    final served = _servedCountries;
    final quick = quickCountries(served);
    final chosen = chosenStartCountry(
      _countryId,
      served,
      nameOf: _shownCountry,
    );
    if (chosen != null && !_changingCountry) {
      return RequestChosenCountry(
        country: chosen,
        onChange:
            canChangeCountry(
              viaBusiness: _fromBusinessLink,
              servedCount: served.length,
            )
            ? () {
                AppHaptics.selection();
                setState(() => _changingCountry = true);
              }
            : null,
      );
    }
    if (quick.isEmpty) {
      return LotPickerField(
        key: const Key('request-country'),
        label: l10n.prqStepCountry,
        value: countryName,
        placeholder: l10n.prqPickCountry,
        onTap: _chooseCountry,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestCountryButtons(
          countries: quick,
          selectedId: _countryId,
          onTap: _tapCountry,
        ),
        if (showsAnotherCountry(
          viaBusiness: _fromBusinessLink,
          servedCount: served.length,
          quickCount: quick.length,
        )) ...[
          const SizedBox(height: AppSpacing.md),
          RequestAnotherCountryRow(
            key: const Key('request-country'),
            onTap: _chooseCountry,
          ),
        ],
      ],
    );
  }

  /// A tap on "I drop it off" / "They pick it up": the answer, and what it
  /// clears of the other way.
  void _chooseHandoff(String way) {
    setState(() {
      if (way == requestHandoffBringIn) {
        _pickupAddress.clear();
        _pickupAddressValue = StructuredAddress.empty;
        _pickupNote.clear();
        _pickupDate = '';
        _pickupWindow = '';
        _quotes = null;
        _quotesAddress = '';
      } else {
        _plannedDate = '';
        _plannedWindow = '';
      }
      _handoff = way;
      _clear(const ['handoff_invalid']);
      _reconcileBusiness();
    });
    _afterHandoffTap(way);
  }

  /// One tap answers (like the Sea / Air photo buttons): "I drop it off"
  /// moves on to the prices at once; "They pick it up" opens its address
  /// screen, or, with the address in, asks for the pickup prices.
  void _afterHandoffTap(String way) {
    AppHaptics.selection();
    AppAnalytics.capture(AnalyticsEvent.handoffTapped, {'choice': way});
    final tap = handoffTap(
      handoff: _handoff,
      pickupAddressReady: _composedAddress.isNotEmpty,
      hasItems: _basket.pieceCount > 0,
    );
    if (tap == HandoffTap.stay) {
      if (_handoff == requestHandoffCollect) _goTo(RequestPage.pickup);
      return;
    }
    if (_handoff == requestHandoffCollect && !_quotesFresh) {
      _goTo(RequestPage.pickup);
      unawaited(_seePrices());
      return;
    }
    _showComparison();
  }

  List<Widget> _modeStep(AppLocalizations l10n, String countryName) {
    // A way nobody offers there opens the bell screen instead (see _form).
    return [
      KeyedSubtree(key: _modeKey, child: RequestSectionTitle(l10n.spkStepMode)),
      TravelModeQuestion(wanted: _wanted, onTap: _tapMode),
      if (_errorFor(l10n, const ['ship_mode_invalid']) case final String e)
        Padding(
          padding: const EdgeInsets.only(top: 5, left: 4),
          child: Text(
            e,
            style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
          ),
        ),
    ];
  }

  /// A screen's bottom bar: what is answered so far ("Sending to: ...", "You
  /// bring it: ..."), a refused Next or Send that landed here, and Next.
  Widget _summaryAndNext({
    required Key summaryKey,
    required String label,
    required String value,
    required Key nextKey,
    required VoidCallback? onNext,
  }) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text.rich(
          TextSpan(
            children: [
              TextSpan(text: '$label '),
              TextSpan(
                text: value,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
            ],
          ),
          key: summaryKey,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 15, color: AppColors.muted),
        ),
        if (_banner.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            _banner,
            key: const Key('request-step-banner'),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: AppColors.errorRed,
            ),
          ),
        ],
        const SizedBox(height: 10),
        RequestPrimaryButton(key: nextKey, label: l10n.next, onTap: onNext),
      ],
    );
  }

  /// "Who gets your request?": the companies to compare, one to choose or
  /// several to tick (docs/designs/send-last-screens/Companies.dc.html).
  /// Next once a company is chosen or the ask has its companies.
  Widget _comparePage(AppLocalizations l10n, String countryName) {
    final locale = dateLocaleOf(context);
    final rows = _rows;
    final shown = _visibleRows(_shownRows(rows));
    final choice = _choice();
    final title = l10n.sqsCompareTitle;
    final line = choice.asking ? l10n.sqsCompareLine : l10n.sqsCompareOneLine;
    final going = choice.several ? choice.picked : [?choice.chosen];
    return RequestStepPage(
      progress: _progress,
      title: title,
      line: line,
      speech: speechText([
        title,
        line,
        for (final row in shown) row.option.businessName,
      ]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'compare',
      videoPageId: PageVideoIds.sendCompare,
      bottom: _summaryAndNext(
        summaryKey: const Key('request-compare-summary'),
        label: l10n.sqsSendingTo,
        value: going.isEmpty
            ? l10n.sqsNothingYet
            : [for (final r in going) r.option.businessName].join(', '),
        nextKey: const Key('request-compare-next'),
        onNext: choice.answered
            ? () {
                AppHaptics.selection();
                _goTo(RequestPage.when);
              }
            : null,
      ),
      children: [
        ..._notes(),
        ..._compareStep(
          l10n,
          rows,
          choice.chosen,
          locale,
          shown,
          choice.asking,
          choice.picked,
          countryName,
        ),
      ],
    );
  }

  /// "When do you bring it?" / "When do they pick it up?": the day and the
  /// time of day (docs/designs/send-last-screens/When.dc.html). Never shown
  /// when the company arranges the hand-over or several are asked. Next once
  /// both are picked.
  Widget _whenPage(AppLocalizations l10n) {
    final locale = dateLocaleOf(context);
    final collect = _handoff == requestHandoffCollect;
    final title = collect ? l10n.sqsWhenPickupTitle : l10n.sqsWhenTitle;
    final line = l10n.sqsWhenLine;
    final day = collect ? _pickupDate : _plannedDate;
    final window = collect ? _pickupWindow : _plannedWindow;
    final dayText = day.isEmpty ? '' : requestDayText(day, locale);
    final chosen = _choice().chosen;
    return RequestStepPage(
      progress: _progress,
      title: title,
      line: line,
      speech: speechText([title, line]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'when',
      videoPageId: PageVideoIds.sendWhen,
      bottom: _summaryAndNext(
        summaryKey: const Key('request-when-summary'),
        label: collect ? l10n.sqsTheyPickItUp : l10n.sqsYouBringIt,
        value: day.isEmpty
            ? l10n.prqPickDay
            : window.isEmpty
            ? dayText
            : l10n.prqDayWindow(dayText, requestWindowLabel(l10n, window)),
        nextKey: const Key('request-when-next'),
        onNext: _whenAnswered
            ? () {
                AppHaptics.selection();
                _goTo(RequestPage.people);
              }
            : null,
      ),
      children: [
        ..._notes(),
        if (chosen != null) ..._whenStep(l10n, chosen, locale),
      ],
    );
  }

  /// "Who sends? Who receives?": the names and numbers, "When do you need
  /// it?", the last look and Send (docs/designs/send-last-screens/
  /// People.dc.html). A Send refused for a name or a number stays here: a
  /// red banner at the top counts the empty boxes.
  Widget _peoplePage(AppLocalizations l10n) {
    final title = l10n.sqsPeopleTitle;
    final line = l10n.sqsPeopleLine;
    final handled = _handledChosen;
    final choice = _namesHidden || handled ? null : _choice();
    final List<Widget> content;
    if (choice == null) {
      content = _askEveryone(l10n, _rows);
    } else if (choice.several) {
      content = _peopleAndSend(
        l10n,
        choice.picked.first,
        askRows: choice.picked,
      );
    } else if (choice.chosen case final chosen?) {
      content = _peopleAndSend(l10n, chosen);
    } else {
      content = const [];
    }
    return RequestStepPage(
      progress: _progress,
      title: title,
      line: line,
      speech: speechText([title, line]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'people',
      videoPageId: PageVideoIds.sendPeople,
      children: [
        if (_peopleBanner(l10n) case final text?)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: RequestBanner(
              key: const Key('request-people-banner'),
              text: text,
              icon: Icons.error_outline,
              color: AppColors.errorRed,
            ),
          ),
        ..._notes(),
        ...content,
      ],
    );
  }

  // -------------------------------------------------------------------------
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §6): one tap each.
  // -------------------------------------------------------------------------

  Widget _handledPage(
    AppLocalizations l10n, {
    required String title,
    required List<String> choices,
    required String helpStep,
    required Widget question,
  }) => RequestStepPage(
    progress: _progress,
    title: title,
    line: '',
    speech: speechText([title, ...choices]),
    onBack: _goBack,
    scrollController: _formScroll,
    speaker: widget.speaker,
    openLink: widget.openLink,
    helpStep: helpStep,
    children: [..._notes(), question],
  );

  Widget _howPage(AppLocalizations l10n) => _handledPage(
    l10n,
    title: l10n.lhHowTitle,
    choices: [
      l10n.lhLaawol,
      l10n.lhLaawolLine,
      l10n.lhCompare,
      l10n.lhCompareLine,
    ],
    helpStep: 'how',
    question: HandledHowQuestion(
      chosen: _laawol,
      onTap: (laawol) {
        AppHaptics.selection();
        setState(() {
          _laawol = laawol;
          _errors = {};
          _banner = '';
        });
        _goTo(laawol ? RequestPage.priority : RequestPage.compare);
      },
    ),
  );

  Widget _priorityPage(AppLocalizations l10n) => _handledPage(
    l10n,
    title: l10n.lhPriorityTitle,
    choices: [
      l10n.lhBoth,
      l10n.lhBothLine,
      l10n.lhPrice,
      l10n.lhPriceLine,
      l10n.lhFast,
      l10n.lhFastLine,
    ],
    helpStep: 'priority',
    question: HandledPriorityQuestion(
      chosen: _priority,
      onTap: (priority) {
        AppHaptics.selection();
        setState(() => _priority = priority);
        _goTo(RequestPage.ready);
      },
    ),
  );

  Widget _readyPage(AppLocalizations l10n) => _handledPage(
    l10n,
    title: l10n.lhReadyTitle,
    choices: [
      l10n.lhReadyYes,
      l10n.lhReadyYesLine,
      l10n.lhReadyNo,
      l10n.lhReadyNoLine,
    ],
    helpStep: 'ready',
    question: HandledReadyQuestion(
      chosen: _ready,
      onTap: (ready) {
        AppHaptics.selection();
        setState(() => _ready = ready);
        _goTo(RequestPage.people);
      },
    ),
  );

  /// The red banner at the top of the people screen after a refused Send:
  /// how many boxes are still empty ("2 boxes are empty"), or why a filled
  /// one is refused (a number that is not a phone). Gone once each is fixed.
  String? _peopleBanner(AppLocalizations l10n) {
    final problems = _peopleProblems();
    if (problems.refused == 0) return null;
    if (problems.empty > 0) return l10n.sqsEmptyBoxes(problems.empty);
    return _banner.isEmpty ? l10n.prqFixErrors : _banner;
  }

  /// The names and numbers still refused, and how many of them are empty.
  ({int refused, int empty}) _peopleProblems() {
    final fields = {
      'sender_name_required': _senderName,
      'sender_phone_invalid': _senderPhone,
      'receiver_name_required': _receiverName,
      'receiver_phone_invalid': _receiverPhone,
    };
    var refused = 0;
    var empty = 0;
    for (final code in _peopleFieldCodes) {
      if (!_errors.contains(code)) continue;
      refused++;
      if (fields[code]!.text.trim().isEmpty) empty++;
    }
    return (refused: refused, empty: empty);
  }

  // -------------------------------------------------------------------------
  // Step: what is being sent.
  // -------------------------------------------------------------------------

  /// Some company here takes barrels and its price is not shown before Send
  /// (docs/HIDE_BARREL_PRICES.md).
  bool get _barrelPriceHidden =>
      _mode == 'sea' && _offered.any((o) => o.barrelPriceHidden);

  /// "What are you sending?": a big picture per kind of thing, two by two;
  /// a tap adds one, a picked one shows "− count +". What a piece needs
  /// (a box's size and photo, a weight, a car, what is inside) is asked
  /// under the pictures as before. Next once something is picked.
  Widget _itemsPage(AppLocalizations l10n, String countryName) {
    final catalog = _theCatalog;
    final canAdd = _canAddPiece;
    final air = _mode == 'air';
    final language = _language;
    final tiles = <Widget>[];
    final picked = <String>[];
    final names = <String>[];
    void tile({
      required Key key,
      required String label,
      String? note,
      required Widget picture,
      required int count,
      required ValueChanged<int> onChanged,
      required Key addKey,
      required String keyPrefix,
      required int max,
    }) {
      names.add(label);
      if (count > 0) picked.add('$label × $count');
      tiles.add(
        RequestItemTile(
          key: key,
          label: label,
          note: note,
          picture: picture,
          quantity: count,
          max: max,
          onChanged: onChanged,
          addKey: addKey,
          keyPrefix: keyPrefix,
        ),
      );
    }

    // At 0 the whole picture is the old row's "+" (its key too).
    Key plusOrAdd(String prefix, int count) =>
        Key(count == 0 ? '$prefix:plus' : '$prefix:add');

    if (catalog.barrel) {
      tile(
        key: const Key('request-barrels'),
        label: l10n.prqKindBarrel,
        note: _namesHidden || _barrelPriceHidden
            ? l10n.hbnPriceAfterSend
            : l10n.spkBarrelRowNote,
        picture: RequestItemPicture(
          key: const Key('request-picture:barrel'),
          asset: boxSizeAsset('barrel'),
          size: 64,
        ),
        count: _barrels,
        max: canAdd ? requestMaxQuantity : _barrels,
        addKey: plusOrAdd('request-barrels', _barrels),
        keyPrefix: 'request-barrels',
        onChanged: (n) => setState(() {
          _barrels = n;
          _clear(const ['pieces_required']);
        }),
      );
    }
    if (!air) {
      tile(
        key: const Key('request-box-tile'),
        label: l10n.boxFormTitle,
        picture: RequestItemPicture(
          key: const Key('request-picture:boxes'),
          asset: boxSizeAsset('medium'),
          size: 64,
        ),
        count: _boxes.length,
        max: canAdd ? requestMaxPieces : _boxes.length,
        addKey: const Key('request-add-box'),
        keyPrefix: 'request-boxes',
        onChanged: (n) => setState(() {
          if (n > _boxes.length) {
            _boxes.add(_BoxLine());
            _clear(const ['pieces_required']);
          } else if (n < _boxes.length) {
            _boxes.removeLast();
          }
        }),
      );
    }
    if (_carsOk) {
      tile(
        key: const Key('request-car-tile'),
        // The app has no drawing of a car: its icon, in the same frame.
        label: l10n.odrCarTitle,
        picture: const RequestItemPicture(
          key: Key('request-picture:car'),
          icon: Icons.directions_car_filled,
          size: 64,
        ),
        count: _cars.length,
        max: canAdd && !_busy ? maxRequestCars : _cars.length,
        addKey: const Key('request-add-car'),
        keyPrefix: 'request-cars',
        onChanged: (n) => setState(() {
          if (n > _cars.length) {
            _cars.add(_CarLine());
            _clear(const ['pieces_required']);
          } else if (n < _cars.length) {
            _cars.removeLast().vin.dispose();
            _clear([
              'car_invalid',
              'car_vin_invalid',
              'too_many_cars',
              if (_cars.every((c) => c.photos.isNotEmpty)) 'car_photo_required',
            ]);
          }
          _reconcileBusiness();
        }),
      );
    }
    for (final item in catalog.items) {
      final count = _qty[item.key] ?? 0;
      tile(
        key: ValueKey('request-item:${item.key}'),
        label: item.label,
        note: item.includedLb > 0
            ? (catalog.weightUnit == 'kg'
                  ? l10n.spkUpToKgEach(priceLbText(item.includedLb))
                  : l10n.spkUpToLbEach(priceLbText(item.includedLb)))
            : null,
        picture: const RequestItemPicture(
          icon: Icons.inventory_2_outlined,
          size: 64,
        ),
        count: count,
        // A listed item is one piece whatever its number.
        max: count > 0 || canAdd ? requestMaxQuantity : 0,
        addKey: plusOrAdd('request-item-${item.key}', count),
        keyPrefix: 'request-item-${item.key}',
        onChanged: (n) => setState(() {
          if (n <= 0) {
            _qty.remove(item.key);
          } else {
            _qty[item.key] = n;
          }
          _clear(const ['pieces_required', 'quantity_invalid']);
        }),
      );
    }
    for (final id in catalog.perLbCategoryIds) {
      final count = _weights.where((w) => w.categoryId == id).length;
      tile(
        key: Key('request-weight-tile:$id'),
        label: priceCategoryOf(id)?.label(language) ?? id,
        picture: const RequestItemPicture(icon: Icons.scale_outlined, size: 64),
        count: count,
        max: canAdd ? requestMaxPieces : count,
        addKey: Key('request-add-weight:$id'),
        keyPrefix: 'request-weights:$id',
        onChanged: (n) => setState(() {
          if (n > count) {
            _weights.add(_WeightLine(id, catalog.weightUnit));
            _clear(const ['pieces_required']);
          } else if (n < count) {
            final at = _weights.lastIndexWhere((w) => w.categoryId == id);
            if (at >= 0) _weights.removeAt(at).controller.dispose();
          }
        }),
      );
    }
    tile(
      key: const Key('request-else-tile'),
      // By Air these are packages (a box); by Sea anything else (a TV, as
      // on the website).
      label: air ? l10n.insPackagesTitle : l10n.spkElseTitle,
      picture: air
          ? RequestItemPicture(
              key: const Key('request-picture:else'),
              asset: boxSizeAsset('medium'),
              size: 64,
            )
          : const RequestItemPicture(
              key: Key('request-picture:else'),
              icon: Icons.tv,
              size: 64,
            ),
      count: _others.length,
      max: canAdd ? requestMaxPieces : _others.length,
      addKey: const Key('request-add-else'),
      keyPrefix: 'request-else',
      onChanged: (n) => setState(() {
        if (n > _others.length) {
          _others.add(_ElsePiece());
          _clear(const ['pieces_required']);
        } else if (n < _others.length) {
          _others.removeLast().dispose();
        }
      }),
    );

    final hasItems = _basket.pieceCount > 0;
    final title = l10n.prqPieces;
    return RequestStepPage(
      progress: _progress,
      title: title,
      line: l10n.sqsItemsLine,
      speech: speechText([title, l10n.sqsItemsSpeech, ...names]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'items',
      videoPageId: PageVideoIds.sendItems,
      bottom: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text.rich(
            TextSpan(
              children: [
                TextSpan(text: '${l10n.sqsSending} '),
                TextSpan(
                  text: picked.isEmpty ? l10n.sqsNothingYet : picked.join(', '),
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ],
            ),
            key: const Key('request-items-summary'),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 15, color: AppColors.muted),
          ),
          // A refused Send (or Next) that landed here says why, above Next.
          if (_banner.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              _banner,
              key: const Key('request-items-banner'),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
          ],
          const SizedBox(height: 10),
          RequestPrimaryButton(
            key: const Key('request-items-next'),
            label: l10n.next,
            busy: _itemsChecking,
            onTap: hasItems && !_itemsChecking ? _itemsNext : null,
          ),
        ],
      ),
      children: [
        SizedBox.shrink(key: _itemsKey),
        ..._notes(),
        if (_mode == 'air' &&
            catalog.items.isEmpty &&
            !catalog.barrel &&
            catalog.perLbCategoryIds.isEmpty &&
            !_carsOk)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Text(
              l10n.pfcAirOnlyNote,
              key: const Key('request-air-only-note'),
              style: const TextStyle(
                fontSize: 13,
                height: 1.4,
                color: AppColors.ink,
              ),
            ),
          ),
        RequestItemGrid(tiles: tiles),
        const SizedBox(height: AppSpacing.md),
        Text(
          _namesHidden
              ? l10n.hbnItemsIntro
              : _barrelPriceHidden
              ? l10n.hbnItemsIntroBarrel
              : l10n.spkItemsIntro(countryName),
          key: const Key('request-items-intro'),
          style: const TextStyle(
            fontSize: 13,
            height: 1.4,
            color: AppColors.muted,
          ),
        ),
        if (_boxes.isNotEmpty) ..._boxesStep(l10n),
        if (_weights.isNotEmpty) ..._byWeight(l10n, catalog),
        if (_cars.isNotEmpty || _errors.contains('too_many_cars'))
          ..._carsStep(l10n),
        if (_others.isNotEmpty) ..._elsePieces(l10n),
        // The first step when the country screen asks nothing.
        if (!_whereHasQuestion) const RequestDraftNotice(),
      ],
    );
  }

  // -------------------------------------------------------------------------
  // Boxes (Sea): size pictures, optional inches in the 3D designer, photos.
  // -------------------------------------------------------------------------

  /// What a size costs at the business chosen, else the lowest of the
  /// businesses offered (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §4 "from $X").
  int? _boxPrice(String sizeId) {
    final chosen = _optionOf(_businessId);
    if (chosen != null) return boxPriceCents(chosen.routeFor('sea'), sizeId);
    return cheapestBoxPriceCents([
      for (final o in _offered) o.routeFor('sea'),
    ], sizeId);
  }

  Future<void> _openDesigner(_BoxLine line) async {
    final dims = await showBoxDesignerSheet(
      context,
      initial: line.dims,
      // Names hidden: no price before Send, so no "quoted" either.
      badgePrice: _namesHidden
          ? BoxBadgePrice.none
          : _optionOf(_businessId) != null
          ? BoxBadgePrice.exact
          : BoxBadgePrice.from,
      priceCentsFor: _boxPrice,
    );
    if (dims == null || !mounted) return;
    setState(() {
      line.dims = dims;
      line.sizeId = boxSizeIdOf(dims) ?? line.sizeId;
      _clear(const ['box_size_invalid', 'dims_invalid', 'pieces_required']);
    });
  }

  List<Widget> _boxesStep(AppLocalizations l10n) {
    final language = _language;
    return [
      RequestSectionTitle(l10n.boxFormTitle),
      Text(
        l10n.boxFormHint,
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      const SizedBox(height: AppSpacing.sm),
      // One more box: the + on its picture above.
      for (var i = 0; i < _boxes.length; i++)
        _boxEditor(l10n, i, _boxes[i], language),
    ];
  }

  Widget _boxEditor(
    AppLocalizations l10n,
    int index,
    _BoxLine line,
    String language,
  ) {
    final needsSize =
        (_errors.contains('box_size_invalid') ||
            _errors.contains('dims_invalid')) &&
        line.effectiveSize.isEmpty;
    final dims = line.dims;
    return RequestCard(
      key: ObjectKey(line),
      child: Column(
        key: line.anchor,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.boxFormLine(index + 1),
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              IconButton(
                key: Key('request-remove-box:$index'),
                tooltip: l10n.boxFormRemove,
                visualDensity: VisualDensity.compact,
                onPressed: () => setState(() => _boxes.removeAt(index)),
                icon: const Icon(Icons.close, size: 18, color: AppColors.muted),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          BoxSizePicker(
            keyPrefix: 'request-box-size:$index',
            language: language,
            selected: line.effectiveSize,
            quoteNote: _namesHidden ? null : l10n.boxFormQuoteNote,
            onChanged: (id) => setState(() {
              // A picture replaces typed inches: one answer per box.
              line.sizeId = id;
              line.dims = null;
              _clear(const ['box_size_invalid', 'dims_invalid']);
            }),
          ),
          if (needsSize)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.boxFormErrSize,
                key: Key('request-box-error:$index'),
                style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
          if (dims != null)
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.boxFormInchesSummary(
                      '${inchesText(dims.l)} × ${inchesText(dims.w)} × ${inchesText(dims.h)} ${l10n.boxDesignerInchesUnit}',
                      boxSizeName(line.effectiveSize, language),
                    ),
                    key: Key('request-box-summary:$index'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
          Wrap(
            spacing: AppSpacing.sm,
            children: [
              TextButton.icon(
                key: Key('request-box-inches:$index'),
                onPressed: () => _openDesigner(line),
                icon: const Icon(Icons.threed_rotation, size: 18),
                label: Text(
                  dims == null
                      ? l10n.boxFormKnowInches
                      : l10n.boxFormChangeInches,
                ),
              ),
              if (dims != null)
                TextButton(
                  key: Key('request-box-clear-inches:$index'),
                  onPressed: () => setState(() => line.dims = null),
                  child: Text(l10n.boxFormUsePicture),
                ),
            ],
          ),
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.boxFormHowMany,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
              ),
              RequestQuantityStepper(
                keyPrefix: 'request-box-qty:$index',
                quantity: line.quantity,
                onChanged: (n) => setState(() {
                  line.quantity = n.clamp(1, requestMaxQuantity);
                  _clear(const ['quantity_invalid']);
                }),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              for (final photo in line.photos)
                RequestPhotoTile(
                  bytes: photo.bytes,
                  uploading: photo.uploading,
                  failed: photo.failed,
                  onRemove: () => setState(() => line.photos.remove(photo)),
                  onRetry: () => setState(() => photo.failed = false),
                ),
              if (line.photos.length < requestMaxPhotosPerBox)
                OutlinedButton.icon(
                  key: Key('request-box-photo:$index'),
                  onPressed: () =>
                      _addPhoto(line.photos, max: requestMaxPhotosPerBox),
                  icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                  label: Text(l10n.prqAddPhoto),
                ),
            ],
          ),
          if (line.photos.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.prqPhotosCount(line.photos.length, requestMaxPhotosPerBox),
                style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
              ),
            ),
        ],
      ),
    );
  }

  List<Widget> _byWeight(AppLocalizations l10n, RequestCatalog catalog) {
    final language = _language;
    return [
      RequestSectionTitle(l10n.spkByWeightTitle),
      Text(
        catalog.weightUnit == 'kg'
            ? l10n.spkByWeightHintKg
            : l10n.spkByWeightHint,
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      // One more: the + on its picture above.
      const SizedBox(height: AppSpacing.sm),
      for (var i = 0; i < _weights.length; i++)
        _weightEditor(l10n, i, _weights[i], language),
    ];
  }

  Widget _weightEditor(
    AppLocalizations l10n,
    int index,
    _WeightLine line,
    String language,
  ) {
    final kilos = line.unit == 'kg';
    final badCode = kilos ? 'weight_kg_invalid' : 'weight_invalid';
    final bad = _errors.contains(badCode) && line.value.weightLb == null;
    return RequestCard(
      key: ObjectKey(line),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  priceCategoryOf(line.categoryId)?.label(language) ??
                      line.categoryId,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              IconButton(
                key: Key('request-remove-weight:$index'),
                tooltip: l10n.spkRemoveWeight,
                visualDensity: VisualDensity.compact,
                onPressed: () => setState(() {
                  _weights.removeAt(index).controller.dispose();
                }),
                icon: const Icon(Icons.close, size: 18, color: AppColors.muted),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final preset in sizePresets)
                RequestPill(
                  key: Key('request-size:$index:${preset.id}'),
                  label: kilos
                      ? l10n.spkSizeButtonKg(
                          preset.label(language),
                          '${preset.kg}',
                        )
                      : l10n.spkSizeButton(
                          preset.label(language),
                          '${preset.lb}',
                        ),
                  selected: line.sizePreset == preset.id,
                  onTap: () => setState(() {
                    line.sizePreset = preset.id;
                    line.controller.text = '${preset.inUnit(line.unit)}';
                    _clear(const ['weight_invalid', 'weight_kg_invalid']);
                  }),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          // The customer types a weight once, in pounds or kilos.
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final unit in weightUnits)
                RequestPill(
                  key: Key('request-unit:$index:$unit'),
                  label: unit == 'kg' ? l10n.spkUnitKilos : l10n.spkUnitPounds,
                  selected: line.unit == unit,
                  onTap: () => setState(() {
                    line.controller.text = weightFieldInUnit(
                      line.controller.text,
                      from: line.unit,
                      to: unit,
                      presetId: line.sizePreset,
                    );
                    line.unit = unit;
                    _clear(const ['weight_invalid', 'weight_kg_invalid']);
                  }),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: Key('request-weight:$index'),
            controller: line.controller,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
              LengthLimitingTextInputFormatter(7),
            ],
            onChanged: (text) => setState(() {
              final preset = sizePresets
                  .where((p) => p.id == line.sizePreset)
                  .firstOrNull;
              if (preset != null &&
                  parseWeight(text, line.unit) != preset.inUnit(line.unit)) {
                line.sizePreset = '';
              }
              _clear(const ['weight_invalid', 'weight_kg_invalid']);
            }),
            decoration: InputDecoration(
              labelText: kilos ? l10n.spkWeightKgLabel : l10n.spkWeightLabel,
              errorText: bad
                  ? (kilos ? l10n.spkErrWeightKg : l10n.spkErrWeight)
                  : null,
            ),
          ),
        ],
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Cars (one door): priced on request, up to 3, with the barrels and boxes.
  // -------------------------------------------------------------------------

  List<Widget> _carsStep(AppLocalizations l10n) {
    return [
      RequestSectionTitle(l10n.odrCarTitle),
      Text(
        l10n.odrCarHint,
        key: const Key('request-cars-hint'),
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      const SizedBox(height: AppSpacing.sm),
      for (var i = 0; i < _cars.length; i++)
        RequestCarCard(
          key: _cars[i].anchor,
          index: i,
          car: _cars[i].value,
          vinController: _cars[i].vin,
          enabled: !_busy,
          errors: [
            if (_errors.contains('car_invalid') &&
                !carLineComplete(_cars[i].value))
              'car_invalid',
          ],
          photos: _carPhotos(l10n, i),
          onChanged: (next) => setState(() {
            _cars[i].value = next;
            _clear([
              if (_cars.every((c) => carLineComplete(c.value))) 'car_invalid',
              'car_vin_invalid',
              'car_not_offered',
            ]);
            _reconcileBusiness();
          }),
          onRemove: () => setState(() {
            _cars.removeAt(i).vin.dispose();
            _clear([
              'car_invalid',
              'car_vin_invalid',
              'too_many_cars',
              if (_cars.every((c) => c.photos.isNotEmpty)) 'car_photo_required',
            ]);
            _reconcileBusiness();
          }),
        ),
      if (_errorFor(l10n, const ['too_many_cars']) case final String e)
        Padding(
          padding: const EdgeInsets.only(top: 5, left: 4),
          child: Text(
            e,
            style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
          ),
        ),
    ];
  }

  List<Widget> _elsePieces(AppLocalizations l10n) {
    final air = _mode == 'air';
    return [
      RequestSectionTitle(air ? l10n.insPackagesTitle : l10n.spkElseTitle),
      Text(
        air ? l10n.insPackagesNote : l10n.insSeaNote,
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      const SizedBox(height: AppSpacing.sm),
      for (var i = 0; i < _others.length; i++) _elseEditor(l10n, i, _others[i]),
    ];
  }

  Widget _elseEditor(AppLocalizations l10n, int index, _ElsePiece piece) {
    final bad =
        _errors.contains('piece_description_required') &&
        pieceNeedsDescription(
          RequestPieceDraft(
            kind: requestPieceOther,
            description: piece.description.text,
          ),
        );
    final air = _mode == 'air';
    final remove = IconButton(
      key: Key('request-remove-else:$index'),
      tooltip: l10n.prqRemovePiece,
      visualDensity: VisualDensity.compact,
      onPressed: () => setState(() {
        _others.removeAt(index).dispose();
      }),
      icon: const Icon(Icons.close, size: 18, color: AppColors.muted),
    );
    final focus = _checkFocus?.lineKey == piece.key ? _checkFocus!.field : '';
    return RequestCard(
      key: ObjectKey(piece),
      child: Column(
        key: piece.anchor,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (air) ...[
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.insPackage,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                remove,
              ],
            ),
            PackageInsidePicker(
              key: Key('request-inside:$index'),
              keyPrefix: 'request-inside:$index',
              draft: piece.inside,
              showErrors: _errors.any(_insideFieldReasons.contains),
              focusField: focus,
              onFocused: () => _checkFocus = null,
              onOtherDone: _askElectronics,
              otherQuestion: switch (_electronicsQuestion(piece, l10n)) {
                final question? => KeyedSubtree(
                  key: piece.questionAnchor,
                  child: ElectronicsQuestionCard(
                    question: question,
                    enabled: !_busy,
                    onAnswer: (choice) => _answerElectronics(piece, choice),
                  ),
                ),
                null => null,
              },
              // What is still missing stays said: the price typed does not
              // hide "Tap new or second hand."
              onChanged: () => setState(
                () => _clear(
                  _insideFieldReasons.difference({..._insideReasons()}),
                ),
              ),
            ),
          ] else
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: Key('request-else-description:$index'),
                    controller: piece.description,
                    focusNode: piece.descriptionFocus,
                    maxLength: requestMaxDescription,
                    textCapitalization: TextCapitalization.sentences,
                    onChanged: (_) => setState(
                      () => _clear(const ['piece_description_required']),
                    ),
                    decoration: InputDecoration(
                      labelText: l10n.prqWhatIsIt,
                      hintText: l10n.insSeaHint,
                      helperText: l10n.insSeaWriteName,
                      counterText: '',
                      errorText: bad ? l10n.prqErrPieceDescription : null,
                    ),
                  ),
                ),
                remove,
              ],
            ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              for (final photo in piece.photos)
                RequestPhotoTile(
                  bytes: photo.bytes,
                  uploading: photo.uploading,
                  failed: photo.failed,
                  onRemove: () => setState(() => piece.photos.remove(photo)),
                  onRetry: () => setState(() => photo.failed = false),
                ),
              if (piece.photos.length < requestMaxPhotosPerPiece)
                OutlinedButton.icon(
                  key: Key('request-add-photo:$index'),
                  onPressed: () => _addPhoto(piece.photos),
                  icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                  label: Text(l10n.prqAddPhoto),
                ),
            ],
          ),
          if (piece.photos.isEmpty && !air)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.insPhotoHint,
                style: const TextStyle(fontSize: 14, color: AppColors.muted),
              ),
            ),
          if (piece.photos.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.prqPhotosCount(
                  piece.photos.length,
                  requestMaxPhotosPerPiece,
                ),
                style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
              ),
            ),
        ],
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Step: how it gets to the business.
  // -------------------------------------------------------------------------

  /// "How does it get to the company?": a photo button per way somebody
  /// here offers (a way nobody offers is hidden, never grayed).
  Widget _handoffPage(AppLocalizations l10n) {
    final offered = _offered;
    final bringAny = offered.any((o) => o.bringInAvailable);
    final collectAny = offered.any((o) => o.collectAvailable);
    final ways = handoffChoicesShown(dropOff: bringAny, pickup: collectAny);
    final title = l10n.sqsHandoffTitle;
    final line = ways.isEmpty
        ? ''
        : ways.length == 1
        ? l10n.sqsTapThePicture
        : l10n.sqsTapOnePicture;
    // The day comes later on this path (not while company names are hidden).
    final dayLater = requestStepPath(
      viaBusiness: _fromBusinessLink,
      namesHidden: _namesHidden,
    ).contains(RequestStep.when);
    return RequestStepPage(
      progress: _progress,
      title: title,
      line: line,
      speech: speechText([
        title,
        line,
        for (final way in ways) ...[
          way == requestHandoffCollect
              ? l10n.sqsPickupTitle
              : l10n.sqsDropOffTitle,
          way == requestHandoffCollect
              ? l10n.sqsPickupNote
              : l10n.sqsDropOffNote,
        ],
        if (bringAny && !collectAny) l10n.sqsNoPickupHere,
        if (ways.isEmpty) l10n.prqUnavailableNote,
      ]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'handoff',
      videoPageId: PageVideoIds.sendHandoff,
      children: [
        SizedBox.shrink(key: _handoffKey),
        RequestHandoffQuestion(
          dropOff: bringAny,
          pickup: collectAny,
          chosen: _handoff,
          onTap: _busy ? (_) {} : _chooseHandoff,
        ),
        if (dayLater && ways.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.xl),
            child: Text(
              l10n.sqsDayAfter,
              key: const Key('request-day-after'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 15,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
          ),
      ],
    );
  }

  /// "Where do they pick it up?" (only after "They pick it up"): the
  /// phone's location in one tap, or the address search; Continue once an
  /// address is in.
  Widget _pickupPage(AppLocalizations l10n) {
    final progress = _progress;
    final title = l10n.sqsPickupScreenTitle;
    final line = l10n.sqsPickupLine;
    return RequestStepPage(
      progress: progress,
      // Half a step past the handoff.
      progressFraction: progress.total <= 0
          ? null
          : (progress.index + 0.5) / progress.total,
      title: title,
      line: line,
      speech: speechText([title, line, l10n.adrUseWhereIAmNow]),
      onBack: _goBack,
      scrollController: _formScroll,
      speaker: widget.speaker,
      openLink: widget.openLink,
      helpStep: 'pickup',
      bottom: ListenableBuilder(
        listenable: _pickupAddress,
        builder: (context, _) => RequestPrimaryButton(
          key: const Key('request-see-prices'),
          // Never "See prices": prices come after Send (barrels too), and a
          // signed-in customer chooses companies next (owner 12/20). As the
          // website: Continue.
          label: l10n.continueLabel,
          busyLabel: l10n.spkSeePricesBusy,
          busy: _quoting,
          onTap: _composedAddress.isEmpty ? null : _pickupContinue,
        ),
      ),
      children: [
        KeyedSubtree(key: _pickupKey, child: _pickupAddressStep(l10n)),
      ],
    );
  }

  /// Continue on the pickup address: its prices (read again for a changed
  /// address), then the last screen.
  void _pickupContinue() {
    if (_quotesFresh) {
      _showComparison();
      return;
    }
    unawaited(_seePrices());
  }

  Widget _pickupAddressStep(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // The app's one pickup address form (street, unit, city...) with
        // its suggestions; the composed line is what the request carries.
        StructuredAddressFields(
          key: const Key('request-pickup-address'),
          controller: _pickupAddress,
          value: _pickupAddressValue,
          enabled: !_busy,
          streetLabel: l10n.prqPickupAddress,
          streetHint: l10n.pfcPickupAddressHint,
          fetchSuggestions: _suggestions,
          bigLocateButton: true,
          // The fast search + details pair, unless a test injected its own
          // suggestions.
          searchAddresses: widget.addressSuggestions == null
              ? (query, token) =>
                    BarrelShipmentService().searchAddresses(query, token)
              : null,
          addressDetails: widget.addressSuggestions == null
              ? (id, token) => BarrelShipmentService().addressDetails(id, token)
              : null,
          onChanged: (address, _) => setState(() {
            _pickupAddressValue = address;
            _clear(const ['pickup_address_required', 'pickup_out_of_area']);
            // Fees are for one address: a changed one asks again.
            if (!_quotesFresh) _reconcileBusiness();
          }),
        ),
        if (_errorFor(l10n, const ['pickup_address_required'])
            case final String e)
          Padding(
            padding: const EdgeInsets.only(top: 5, left: 4),
            child: Text(
              e,
              key: const Key('request-pickup-address-error'),
              style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
            ),
          ),
        if (_namesHidden) ...[
          if (_errors.contains('pickup_out_of_area'))
            Padding(
              padding: const EdgeInsets.only(top: 5, left: 4),
              child: Text(
                l10n.hbnNobodyPicksUp,
                key: const Key('request-nobody-picks-up'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  color: AppColors.errorRed,
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Text(
              l10n.hbnPickupFee,
              key: const Key('request-pickup-fee-note'),
              style: const TextStyle(
                fontSize: 14,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
          ),
        ],
        if (_quoteError != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Text(
              requestErrorText(l10n, _quoteError!),
              key: const Key('request-quote-error'),
              style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
            ),
          ),
      ],
    );
  }

  // -------------------------------------------------------------------------
  // Step: the comparison.
  // -------------------------------------------------------------------------

  List<Widget> _compareStep(
    AppLocalizations l10n,
    List<ComparisonRow> rows,
    ComparisonRow? chosen,
    String locale,
    List<ComparisonRow> shown,
    bool asking,
    List<ComparisonRow> picked,
    String countryName,
  ) {
    final collect = _handoff == requestHandoffCollect;
    // A pickup is priced once the address has been checked.
    if (collect && !_quotesFresh) return const [];
    final basket = _basket;
    final single = _fromBusinessLink;
    final ticked = {for (final r in picked) r.option.businessId};
    // One business on the list: its name and that it is accepting requests,
    // never a count. Several: a heading with no number.
    final oneRow = rows.length == 1;
    final tools = compareToolsFor(rows, collecting: collect);
    final allShown = _shownRows(rows);
    final hasMore =
        !single &&
        !_showAllRows &&
        limitRows<ComparisonRow>(
          allShown,
          expanded: false,
          idOf: (r) => r.option.businessId,
          keepIds: [..._askTicks ?? const <String>{}, _businessId],
        ).hasMore;
    // The screen's title ("Who gets your request?") asks the question.
    return [
      SizedBox.shrink(key: _compareKey),
      if (_hasAccount &&
          !single &&
          !oneRow &&
          shown.any((r) => r.basket.pricedCents > 0))
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Text(
            l10n.hbnTodayPrices,
            key: const Key('request-today-prices'),
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
        ),
      if (oneRow)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Text(
            l10n.pfcAcceptingOne(rows.first.option.businessName, countryName),
            key: const Key('request-accepting'),
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
        ),
      if (!basket.hasPriceable)
        Text(
          l10n.spkAddItemsHint,
          key: const Key('request-add-items-hint'),
          style: const TextStyle(fontSize: 14, color: AppColors.muted),
        )
      else ...[
        if (!single && tools.show)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: RequestCompareControls(
              tools: tools,
              sort: tools.sorts.contains(_sort) ? _sort : 'best',
              filters: _filters,
              onSort: (s) => setState(() => _sort = s),
              onFilters: (f) => setState(() => _filters = f),
            ),
          ),
        if (shown.isEmpty)
          Text(
            l10n.spkNoRowsFiltered,
            key: const Key('request-no-rows'),
            style: const TextStyle(color: AppColors.muted),
          ),
        if (asking) _selectAllBar(l10n, shown, ticked),
        for (final row in shown)
          RequestComparisonCard(
            key: ValueKey('request-business:${row.option.businessId}'),
            row: row,
            locale: locale,
            showRadio: true,
            collecting: collect,
            tickBox: asking,
            // docs/BUSINESS_NUMBERS.md: the server sends no number to a
            // guest; the form does not show one to a guest either.
            showPhone: _hasAccount,
            openLink: widget.openLink,
            // docs/LAAWOL_CALLS.md: Call free beside the number while the
            // server says calls are on for this signed-in customer.
            calls: LaawolCallSetup(
              enabled: _hasAccount && (_options?.callsEnabled ?? false),
              source: LaawolCallSource.compare,
              countryId: row.option.countryId,
              countryName: localizedCountryNameById(
                row.option.countryId,
                row.option.countryName,
                Localizations.localeOf(context),
              ),
            ),
            selected: asking
                ? ticked.contains(row.option.businessId)
                : chosen?.option.businessId == row.option.businessId,
            onTap: () {
              AppHaptics.selection();
              setState(() {
                if (asking) {
                  _askTicks = AskPicks.toggle(
                    AskPicks.ticked(_askTicks, shown),
                    row.option.businessId,
                  );
                  _clear(const []);
                } else {
                  _setBusiness(row.option.businessId);
                }
              });
            },
          ),
        if (hasMore)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              key: const Key('request-show-more'),
              style: TextButton.styleFrom(minimumSize: const Size(0, 44)),
              onPressed: () => setState(() {
                // What is ticked now stays what is ticked: more rows appear,
                // none is ticked for the customer.
                if (asking) _askTicks = AskPicks.ticked(_askTicks, shown);
                _showAllRows = true;
              }),
              child: Text(l10n.pfcShowMore),
            ),
          ),
        if (_carBlocked(rows))
          RequestCard(
            key: const Key('request-car-blocked'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.odrNotOffered,
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.errorRed,
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                OutlinedButton.icon(
                  key: const Key('request-remove-cars'),
                  onPressed: _removeCars,
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: Text(l10n.odrRemoveTheCar),
                ),
              ],
            ),
          ),
        if (_packagesBlocked(rows))
          RequestCard(
            key: const Key('request-packages-blocked'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.odrCarsOnlyNotice,
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.errorRed,
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                OutlinedButton.icon(
                  key: const Key('request-remove-other-items'),
                  onPressed: _removeOtherItems,
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: Text(l10n.odrRemoveOtherItems),
                ),
              ],
            ),
          ),
        if (asking)
          ..._askHelper(l10n, shown, picked)
        else if (!single &&
            !oneRow &&
            shown.where((r) => r.available).length > 1)
          Text(
            l10n.spkChooseHint,
            style: const TextStyle(fontSize: 14, color: AppColors.muted),
          ),
      ],
    ];
  }

  /// "Select all" and "N of M selected" above the tick boxes.
  Widget _selectAllBar(
    AppLocalizations l10n,
    List<ComparisonRow> shown,
    Set<String> ticked,
  ) {
    final all = AskPicks.allSelected(ticked, shown);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        children: [
          Expanded(
            child: PressableScale(
              key: const Key('ask-select-all'),
              scale: 0.98,
              onTap: () {
                AppHaptics.selection();
                setState(
                  () => _askTicks = AskPicks.toggleAll(
                    AskPicks.ticked(_askTicks, shown),
                    shown,
                  ),
                );
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 11),
                child: Row(
                  children: [
                    Semantics(
                      checked: all,
                      label: l10n.askSelectAll,
                      child: ExcludeSemantics(
                        child: Icon(
                          all ? Icons.check_box : Icons.check_box_outline_blank,
                          size: 22,
                          color: all ? AppColors.cobalt : AppColors.muted,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Flexible(
                      child: Text(
                        l10n.askSelectAll,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// What the next step is, for the ticks the customer has made (§8.1).
  List<Widget> _askHelper(
    AppLocalizations l10n,
    List<ComparisonRow> shown,
    List<ComparisonRow> picked,
  ) {
    final button = askButtonFor(
      picked: picked,
      offered: AskPicks.availableIds(shown).length,
    );
    final text = switch (button.kind) {
      AskButtonKind.none => l10n.askHelperNone,
      AskButtonKind.continueOne => l10n.askHelperOnePriced(
        button.name,
        formatRequestCents(picked.single.basket.totalCents ?? 0),
      ),
      AskButtonKind.askOne => l10n.askHelperOne(button.name),
      AskButtonKind.askAll => l10n.askHelperAll,
      AskButtonKind.askSome => l10n.askHelperSome,
    };
    return [
      const SizedBox(height: 2),
      Text(
        text,
        key: const Key('ask-helper'),
        style: const TextStyle(
          fontSize: 14,
          height: 1.35,
          color: AppColors.muted,
        ),
      ),
      // Nobody ticked: the screen's Next waits (one button, never two).
    ];
  }

  // -------------------------------------------------------------------------
  // Step: when.
  // -------------------------------------------------------------------------

  List<Widget> _whenStep(
    AppLocalizations l10n,
    ComparisonRow chosen,
    String locale,
  ) {
    // The screen's title ("When do you bring it?") asks the question. A
    // business that arranges the hand-over itself never gets here: its
    // note is on the people screen (docs/ONE_DOOR.md section 9).
    return [
      SizedBox.shrink(key: _whenKey),
      if (_handoff == requestHandoffCollect)
        _pickupWhen(l10n, locale)
      else
        _bringWhen(l10n, locale),
    ];
  }

  Widget _windowsBlock(
    AppLocalizations l10n, {
    required List<RequestTimeWindow>? windows,
    required String selected,
    required ValueChanged<RequestTimeWindow> onChanged,
    required String? error,
    bool closed = false,
  }) {
    // A closed day says so once (above); no second "no time left" line.
    if (closed) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: AppSpacing.md),
        Text(
          l10n.spkWindowTitle,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: 6),
        // The hint, in hint colour, from the start (never an error until a
        // send is refused).
        Text(
          l10n.pfcWindowHint,
          key: const Key('request-window-note'),
          style: const TextStyle(
            fontSize: 14,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
        const SizedBox(height: 8),
        if (windows == null)
          Text(
            l10n.spkPickDayFirst,
            key: const Key('request-windows-hint'),
            style: const TextStyle(fontSize: 14, color: AppColors.muted),
          )
        else if (windows.isEmpty)
          Text(
            l10n.spkNoWindowsLeft,
            key: const Key('request-windows-none'),
            style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
          )
        else
          RequestWindowChips(
            keyPrefix: 'request-window',
            windows: windows,
            selected: selected,
            languageCode: _language,
            onChanged: onChanged,
          ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(top: 5, left: 4),
            child: Text(
              error,
              key: const Key('request-window-error'),
              style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
            ),
          ),
      ],
    );
  }

  Widget _bringWhen(AppLocalizations l10n, String locale) {
    final option = _optionOf(_businessId)!;
    final location = _location;
    final day = requestDayFromKey(_plannedDate);
    final hours = day == null ? null : location?.hours?.forDate(day);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (option.locations.length > 1) ...[
          LotPickerField(
            key: const Key('request-location'),
            label: l10n.prqDropOffAt,
            value: location?.title,
            placeholder: l10n.prqDropOffAt,
            onTap: _chooseLocation,
            error: _errorFor(l10n, const ['location_invalid']),
          ),
          const SizedBox(height: AppSpacing.md),
        ] else if (location != null) ...[
          RequestCard(
            color: AppColors.parchment,
            child: Row(
              children: [
                const Icon(
                  Icons.storefront_outlined,
                  size: 18,
                  color: AppColors.cobaltDeep,
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    [
                      location.label,
                      location.address,
                    ].where((s) => s.isNotEmpty).join(' · '),
                    style: const TextStyle(
                      fontSize: 13.5,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
        LotPickerField(
          key: const Key('request-planned-day'),
          label: l10n.prqPlannedDay,
          value: _plannedDate.isEmpty
              ? null
              : requestDayText(_plannedDate, locale),
          placeholder: l10n.prqPickDay,
          onTap: location == null ? () {} : () => _chooseDay(pickup: false),
          error: _errorFor(l10n, const [
            'planned_date_invalid',
            'planned_day_closed',
          ]),
        ),
        if (hours != null) ...[
          const SizedBox(height: 6),
          Text(
            hours.open
                ? l10n.prqHoursOn(
                    requestClockText(hours.from, locale),
                    requestClockText(hours.to, locale),
                  )
                : l10n.pfcClosedDay,
            key: const Key('request-hours-note'),
            style: TextStyle(
              fontSize: 14,
              height: 1.35,
              color: !hours.open ? AppColors.errorRed : AppColors.muted,
            ),
          ),
        ],
        _windowsBlock(
          l10n,
          closed: hours != null && !hours.open,
          windows: day == null ? null : _dropOffWindowsOn(day),
          selected: _plannedWindow,
          error: _errorFor(l10n, const ['window_invalid']),
          onChanged: (w) => setState(() {
            _plannedWindow = requestWindowKey(w);
            _clear(const ['window_invalid']);
          }),
        ),
      ],
    );
  }

  Widget _pickupWhen(AppLocalizations l10n, String locale) {
    final day = requestDayFromKey(_pickupDate);
    final isToday = day != null && requestDayKey(day) == requestDayKey(_today);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LotPickerField(
          key: const Key('request-pickup-day'),
          label: l10n.prqPickupDay,
          value: _pickupDate.isEmpty
              ? null
              : requestDayText(_pickupDate, locale),
          placeholder: l10n.prqPickDay,
          onTap: () => _chooseDay(pickup: true),
          error: _errorFor(l10n, const ['pickup_date_invalid']),
        ),
        _windowsBlock(
          l10n,
          windows: day == null
              ? null
              : pickupWindowSlots(afterMinutes: isToday ? _nowMinutes : null),
          selected: _pickupWindow,
          error: _errors.contains('pickup_window_invalid')
              ? l10n.spkErrWindow
              : null,
          onChanged: (w) => setState(() {
            _pickupWindow = requestWindowKey(w);
            _clear(const ['pickup_window_invalid']);
          }),
        ),
        const SizedBox(height: AppSpacing.md),
        TextField(
          key: const Key('request-pickup-note'),
          controller: _pickupNote,
          maxLength: requestMaxNote,
          minLines: 1,
          maxLines: 3,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(
            labelText: l10n.prqPickupNote,
            counterText: '',
          ),
        ),
      ],
    );
  }

  // -------------------------------------------------------------------------
  // Step: who, and Send.
  // -------------------------------------------------------------------------

  /// Names hidden (docs/HIDE_BUSINESS_NAMES.md): the last step comes right
  /// after "how does it get to them?". One request to everyone who can take
  /// it, said without a name or a count, and the way to choose for a customer
  /// who has an account.
  List<Widget> _askEveryone(AppLocalizations l10n, List<ComparisonRow> rows) {
    if (_handoff.isEmpty) return const [];
    if (_handoff == requestHandoffCollect && !_quotesFresh) return const [];
    // Laawol's request says nothing about how it works: the names and Send.
    final handled = _handledChosen;
    final row = _everyoneRow(rows, force: handled);
    if (row == null) {
      return [
        SizedBox(key: _compareKey, height: AppSpacing.lg),
        Text(
          _basket.hasPriceable
              ? l10n.hbnNobodyThatWay
              : requestReasonText(l10n, 'pieces_required')!,
          key: Key(
            _basket.hasPriceable
                ? 'request-nobody-that-way'
                : 'request-add-items-hint',
          ),
          style: TextStyle(
            fontSize: 14,
            height: 1.4,
            color: _basket.hasPriceable ? AppColors.errorRed : AppColors.muted,
          ),
        ),
      ];
    }
    if (handled) {
      return [
        SizedBox.shrink(key: _compareKey),
        ..._peopleAndSend(l10n, row, askRows: [row]),
      ];
    }
    return [
      KeyedSubtree(
        key: _compareKey,
        child: RequestSectionTitle(l10n.hbnAskTitle),
      ),
      Text(
        l10n.hbnAskText,
        key: const Key('ask-all-text'),
        style: const TextStyle(fontSize: 14, height: 1.4, color: AppColors.ink),
      ),
      if (!_hasAccount) ...[
        const SizedBox(height: AppSpacing.md),
        RequestCard(
          key: const Key('request-sign-in'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.hbnSignInLine,
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.4,
                  color: AppColors.ink,
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              OutlinedButton.icon(
                key: const Key('request-sign-in-button'),
                onPressed: _busy ? null : _signIn,
                icon: const Icon(Icons.login, size: 18),
                label: Text(l10n.prqSignIn),
              ),
            ],
          ),
        ),
      ],
      ..._peopleAndSend(l10n, row, askRows: [row]),
    ];
  }

  /// The app's own sign-in, which comes back here with the form as it was.
  Future<void> _signIn() async {
    AppHaptics.selection();
    await Navigator.of(
      context,
    ).pushNamed('/login', arguments: const {'returnToPrevious': true});
    if (!mounted) return;
    // The account may not have been announced yet, or the read made when it
    // was went out on the guest's session (simulator, 12/20): the guest view
    // stayed. Now the sign-in is over, so a read is the account's.
    final ticket = _loadTicket;
    _watchAudience(listen: false);
    if (!_hasAccount) return;
    _showCompanies = true;
    // Noticed only now: that read is the account's.
    if (_loadTicket != ticket) return;
    // A read still on its way may be the guest's: a newer one replaces it.
    if (_namesHidden || _loading) {
      unawaited(_load());
      return;
    }
    _goToCompanies();
  }

  /// Signed in at the last step: on to the companies to choose, or to the
  /// pickup address, whose button reads each company's fee.
  void _goToCompanies() {
    _showCompanies = false;
    if (_options == null || _namesHidden || _handoff.isEmpty) return;
    _scrollBackTo(
      _handoff == requestHandoffCollect ? _pickupKey : _compareKey,
      down: true,
    );
  }

  List<Widget> _peopleAndSend(
    AppLocalizations l10n,
    ComparisonRow chosen, {
    List<ComparisonRow>? askRows,
  }) {
    final option = chosen.option;
    final asking = askRows != null;
    final receiverCountry =
        CallingCodeCatalog.countryCodeForReference(option.countryId) ??
        CallingCodeCatalog.countryCodeForReference(option.countryName) ??
        'US';
    final collect = _handoff == requestHandoffCollect;
    final basket = chosen.basket;
    final ready = basket.allPriced && !chosen.feePending;
    final carsOnly = _basket.carsOnly;
    _preStartCheck();
    final today = dayOnly(shopToday(DateTime.now()));
    final peopleRefused = _peopleProblems().refused > 0;
    return [
      // The names first: the screen asks for them (a refused Send comes
      // back to the first one in red, right under the banner).
      SizedBox.shrink(key: _peopleKey),
      RequestSectionTitle(l10n.prqSender),
      KeyedSubtree(
        key: _peopleFieldKeys['sender_name_required'],
        child: TextField(
          key: const Key('request-sender-name'),
          controller: _senderName,
          maxLength: requestMaxName,
          textCapitalization: TextCapitalization.words,
          onChanged: (text) => setState(() {
            if (text.trim().isNotEmpty) _clear(const ['sender_name_required']);
          }),
          decoration: InputDecoration(
            labelText: l10n.prqSenderName,
            counterText: '',
            errorText: _errorFor(l10n, const ['sender_name_required']),
          ),
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      KeyedSubtree(
        key: _peopleFieldKeys['sender_phone_invalid'],
        child: CountryPhoneField(
          key: const Key('request-sender-phone'),
          separateLines: true,
          controller: _senderPhone,
          labelText: l10n.prqSenderPhone,
          // Several businesses answer an ask: prices, not one estimate.
          helperText: asking
              ? l10n.askSenderPhoneHint
              : l10n.prqSenderPhoneHint,
          errorText: _errorFor(l10n, const ['sender_phone_invalid']),
          onTyped: (raw, iso) => _senderTyped = (raw: raw, iso: iso),
          onChanged: (text) => setState(() {
            if (isRequestPhone(text)) _clear(const ['sender_phone_invalid']);
          }),
        ),
      ),
      RequestSectionTitle(l10n.prqReceiver),
      KeyedSubtree(
        key: _peopleFieldKeys['receiver_name_required'],
        child: TextField(
          key: const Key('request-receiver-name'),
          controller: _receiverName,
          maxLength: requestMaxName,
          textCapitalization: TextCapitalization.words,
          onChanged: (text) => setState(() {
            if (text.trim().isNotEmpty) {
              _clear(const ['receiver_name_required']);
            }
          }),
          decoration: InputDecoration(
            labelText: l10n.prqReceiverName,
            counterText: '',
            errorText: _errorFor(l10n, const ['receiver_name_required']),
          ),
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      KeyedSubtree(
        key: _peopleFieldKeys['receiver_phone_invalid'],
        child: CountryPhoneField(
          key: const Key('request-receiver-phone'),
          separateLines: true,
          controller: _receiverPhone,
          labelText: l10n.prqReceiverPhone,
          initialCountryCode: receiverCountry,
          errorText: _errorFor(l10n, const ['receiver_phone_invalid']),
          onTyped: (raw, iso) => _receiverTyped = (raw: raw, iso: iso),
          onChanged: (text) => setState(() {
            if (isRequestPhone(text)) _clear(const ['receiver_phone_invalid']);
          }),
        ),
      ),
      // "When do you need it?" (docs/ARRIVE_BY.md): optional, never blocks.
      KeyedSubtree(
        key: _neededKey,
        child: RequestSectionTitle(
          l10n.abWhenTitle,
          leading: const Icon(Icons.event, color: AppColors.cobalt, size: 28),
        ),
      ),
      NeededByQuestion(
        value: _neededBy,
        today: today,
        mode: _mode,
        airAvailable: anyOfferedForMode(_countryOptions, 'air'),
        onChanged: (v) => setState(() => _neededBy = v),
        onSwitchToAir: () => _tapMode('air'),
      ),
      // The last look before sending (docs/SHIP_MODE_CHOICE.md section 3):
      // each answer with its own way back.
      RequestLastLook(rows: _lastLookRows(l10n, option)),
      // A business with no hours of its own: no day or time, it arranges
      // the hand-over (docs/ONE_DOOR.md section 9); the day screen is passed.
      if (!asking && arrangesHandover(option, _handoff))
        RequestCard(
          key: const Key('request-arrange-handover'),
          color: AppColors.parchment,
          child: Text(
            l10n.odrArrangeHandover,
            style: const TextStyle(fontSize: 13.5, height: 1.4),
          ),
        ),
      if (asking) ..._askSummary(l10n, askRows),
      if (!asking && _cars.isNotEmpty) ...[
        RequestSectionTitle(l10n.odrCarsHeading),
        RequestCarsList(lines: carSummaryLines(_basket.cars, carWords(l10n))),
      ],
      const SizedBox(height: AppSpacing.lg),
      // Asking several: who sees what is said once, in the trust line above
      // Send.
      if (!asking)
        Text(
          ready
              ? (collect
                    ? l10n.spkSendReadyPickup(
                        formatRequestCents(basket.totalCents ?? 0),
                      )
                    : arrangesHandover(option, _handoff)
                    ? l10n.spkSendReadyHandover(
                        formatRequestCents(basket.totalCents ?? 0),
                      )
                    : l10n.spkSendReadyBring(
                        formatRequestCents(basket.totalCents ?? 0),
                      ))
              // The server answers with the barrel price at once.
              : option.barrelPriceHidden &&
                    _barrels > 0 &&
                    basket.unpricedCount == _barrels
              ? l10n.hbnPriceAfterSend
              : carsOnly
              ? l10n.odrCarsOnlyNote
              : l10n.spkSendQuote(option.businessName),
          key: const Key('request-estimate-note'),
          style: const TextStyle(
            fontSize: 14,
            height: 1.4,
            color: AppColors.muted,
          ),
        ),
      if (!asking && !ready && basket.pricedCents > 0)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.pclKnownSoFar,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                  Text(
                    formatRequestCents(basket.pricedCents),
                    key: const Key('request-known-so-far'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                l10n.pclNotFullPrice,
                key: const Key('request-not-full-price'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  color: AppColors.muted,
                ),
              ),
            ],
          ),
        ),
      if (!asking && basket.weighsAtCounter)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            l10n.spkSendWeighed,
            key: const Key('request-weighed-note'),
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
        ),
      const SizedBox(height: AppSpacing.sm),
      const RequestPaymentNote(),
      const SizedBox(height: AppSpacing.md),
      // A refused name or number is said at the top of the screen instead.
      if (_banner.isNotEmpty && !peopleRefused)
        RequestBanner(
          key: const Key('request-form-banner'),
          text: _banner,
          icon: Icons.error_outline,
          color: AppColors.errorRed,
        ),
      // Laawol collects the prices: nothing about how companies answer.
      if (!_handledChosen) RequestTrustLine(several: asking),
      if (_handledChosen)
        HandledWeekendLine(
          config: _handles,
          priority: _priority,
          now: widget.clock(),
        ),
      // The lines the check moved, each with Undo (docs/AI_REQUEST_CHECK.md
      // §10.8).
      if (_autoFixes.isNotEmpty)
        KeyedSubtree(
          key: _autoFixKey,
          child: RequestAutoFixList(
            fixes: [for (final a in _autoFixes) a.fix],
            busy: _busy,
            onUndo: _undoAutoFix,
          ),
        ),
      if (_checkWaiting)
        const RequestCheckingPanel()
      else if (_checkShown case final shown?)
        RequestCheckCard(
          key: _checkKey,
          questions: shown.questions,
          photos: shown.photos,
          busy: _busy,
          onAnswer: _answerCheck,
          onSendAnyway: _sendAnyway,
        )
      else if (asking)
        RequestPrimaryButton(
          key: const Key('ask-send'),
          label: l10n.pfcSendMyRequest,
          busyLabel: l10n.prqSending,
          busy: _busy,
          onTap: _sendAsk,
        )
      else
        RequestPrimaryButton(
          key: const Key('request-send'),
          label: l10n.prqSendRequest,
          busyLabel: l10n.prqSending,
          busy: _busy,
          onTap: _send,
        ),
    ];
  }

  /// "Sending to ...", and what those businesses will see (§8.2).
  /// Travels, Going to, What you are sending, and the hand-over with its
  /// day: each with Change, which brings that part of the form back.
  List<LastLookRow> _lastLookRows(AppLocalizations l10n, RequestOption option) {
    final locale = Localizations.localeOf(context);
    final collect = _handoff == requestHandoffCollect;
    final arrange = arrangesHandover(option, _handoff);
    final basket = _basket;
    final day = collect ? _pickupDate : _plannedDate;
    final window = collect ? _pickupWindow : _plannedWindow;
    final dayText = day.isEmpty
        ? l10n.prqNoDay
        : window.isEmpty
        ? requestDayText(day, locale.languageCode)
        : l10n.prqDayWindow(
            requestDayText(day, locale.languageCode),
            requestWindowLabel(l10n, window),
          );
    return [
      LastLookRow(
        id: 'travels',
        label: l10n.smcTravels,
        value: _mode == 'air' ? l10n.smcByAir : l10n.smcBySea,
        icon: _mode == 'air' ? Icons.flight : Icons.directions_boat,
        onChange: _modeAsked ? () => _scrollBackTo(_modeKey) : null,
      ),
      LastLookRow(
        id: 'country',
        label: l10n.smcGoingTo,
        value: localizedCountryNameById(
          option.countryId,
          option.countryName.isEmpty ? option.countryId : option.countryName,
          locale,
        ),
        onChange: () => _scrollBackTo(_countryKey),
      ),
      if (_neededBy != null)
        LastLookRow(
          id: 'needed-by',
          label: l10n.abNeededByLabel,
          value: fullDate(_neededBy!.date),
          icon: Icons.event,
          onChange: () => _scrollBackTo(_neededKey),
        ),
      LastLookRow(
        id: 'items',
        label: l10n.smcWhatYouSend,
        value: requestPiecesSummary(
          l10n,
          PieceCounts(
            barrels: basket.barrels,
            boxes: basket.boxes.fold(0, (sum, b) => sum + b.quantity),
            others:
                basket.items.length +
                basket.weights.length +
                basket.others.length,
            cars: basket.cars.length,
          ),
          insides: [for (final o in basket.others) o.insideNames],
        ),
        onChange: () => _scrollBackTo(_itemsKey),
      ),
      // Names hidden, or Laawol collects: the day comes after accepting.
      if (_namesHidden || _handledChosen)
        LastLookRow(
          id: 'handoff',
          label: l10n.prqStepHandoff,
          value: collect ? _composedAddress : l10n.prqBringIn,
          onChange: () => _scrollBackTo(_handoffKey),
        )
      else
        LastLookRow(
          id: 'handoff',
          label: collect ? l10n.smcPickupBy : l10n.smcBringIn,
          value: arrange ? l10n.odrArrangeHandover : dayText,
          onChange: () => _scrollBackTo(arrange ? _handoffKey : _whenKey),
        ),
    ];
  }

  List<Widget> _askSummary(AppLocalizations l10n, List<ComparisonRow> picked) {
    final collect = _handoff == requestHandoffCollect;
    final option = picked.first.option;
    final area = collect ? _pickupArea(_pickupAddressValue) : '';
    final basket = _basket;
    final lines = [
      requestPiecesSummary(
        l10n,
        PieceCounts(
          barrels: basket.barrels,
          boxes: basket.boxes.fold(0, (sum, b) => sum + b.quantity),
          others:
              basket.items.length +
              basket.weights.length +
              basket.others.length,
          cars: basket.cars.length,
        ),
        insides: [for (final o in basket.others) o.insideNames],
      ),
      ...carSummaryLines(basket.cars, carWords(l10n)),
      if (basket.cars.isNotEmpty && picked.any((r) => r.carsLeftOut > 0))
        l10n.odrCarsGoOnlyTo(
          basket.cars.length,
          joinNames([
            for (final r in picked)
              if (r.option.takesCars) r.option.businessName,
          ], l10n.odrAnd),
        ),
      l10n.askSeeRoute(
        localizedCountryNameById(
          option.countryId,
          option.countryName.isEmpty ? option.countryId : option.countryName,
          Localizations.localeOf(context),
        ),
        _mode == 'air' ? l10n.askModeAir : l10n.askModeSea,
      ),
      if (collect)
        area.isEmpty ? l10n.askSeePickup : l10n.askSeePickupArea(area)
      else
        l10n.askSeeBringIn,
    ];
    return [
      if (!_namesHidden && !_handledChosen) ...[
        RequestSectionTitle(l10n.pfcAskThese),
        Text(
          [for (final r in picked) r.option.businessName].join(', '),
          key: const Key('ask-sending-to'),
          style: const TextStyle(
            fontSize: 14,
            height: 1.4,
            color: AppColors.ink,
          ),
        ),
      ],
      RequestSectionTitle(l10n.askWhatTheySee),
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final line in lines)
              Padding(
                padding: const EdgeInsets.only(bottom: 2),
                child: Text(
                  line,
                  style: const TextStyle(fontSize: 13.5, color: AppColors.ink),
                ),
              ),
          ],
        ),
      ),
    ];
  }

  /// "Bronx, NY 10456": the area of a pickup address, never the street.
  String _pickupArea(StructuredAddress address) {
    final stateZip = [
      address.state,
      address.postalCode,
    ].where((p) => p.trim().isNotEmpty).join(' ');
    return [
      address.city,
      stateZip,
    ].where((p) => p.trim().isNotEmpty).join(', ');
  }

  /// The body of a request to every company, with Laawol's `handling` when
  /// the customer chose it. Items go by their merged key, not by one
  /// company's id (docs/LAAWOL_HANDLES.md §2).
  Map<String, Object?> _askAllBody(
    RequestOption everyone, {
    required bool photoLater,
    required bool handled,
  }) {
    final body = submitAskAllPayload(
      _draft(everyone, asking: true),
      photoLater: photoLater,
    );
    if (!handled) return body;
    return {
      ...body,
      'pieces': keyedPieces(
        body['pieces'] as List<Object?>,
        everyone.routeFor(_mode)?['items'] as List? ?? const [],
      ),
      ...handlingPayload(_priority, _ready ?? false),
    };
  }

  Future<void> _sendAsk() async {
    final l10n = AppLocalizations.of(context)!;
    // Names hidden: one row stands for everyone, and the server picks who is
    // asked (docs/HIDE_BUSINESS_NAMES.md).
    final handled = _handledChosen;
    final everyone = _namesHidden || handled;
    final picked = everyone
        ? [?_everyoneRow(_rows, force: handled)]
        : _askPickedRows();
    if (_busy || picked.length < (everyone ? 1 : askMinBusinesses)) return;
    if (_carBlocked(_rows) || _packagesBlocked(_rows)) {
      AppHaptics.refuse();
      return;
    }
    final reasons = <String>{..._insideReasons()};
    for (final row in picked) {
      reasons.addAll(
        validateRequestDraft(
          _draft(row.option, asking: true),
          option: row.option,
          today: _today,
          skipWhen: true,
        ),
      );
    }
    if (reasons.isNotEmpty) {
      AppHaptics.refuse();
      _unsent.refused(reasons);
      setState(() {
        _errors = reasons;
        final general = reasons.where(_bannerReasons.contains).toList();
        _banner = general.isEmpty
            ? l10n.prqFixErrors
            : requestReasonText(l10n, general.first) ?? l10n.prqFixErrors;
      });
      _showFirstProblem(reasons);
      return;
    }
    // The check before Send first, then the photo reminder (as the website).
    if (await _checkStops(asking: true) || !mounted) return;
    final reminder = await _remindPhoto([for (final r in picked) r.option]);
    if (!reminder.send || !mounted) return;
    // A slow answer may have come in behind the reminder.
    if (_stopAtElectronics()) return;
    final photoLater =
        reminder.later &&
        _photoGaps([for (final r in picked) r.option]).isNotEmpty;
    setState(() {
      _busy = true;
      _banner = '';
      _errors = {};
    });
    try {
      // The photos go up once, to the first ticked business; the server
      // copies them into the others' folders.
      final photoBusinessId = everyone
          ? askAllPhotoFolder
          : picked.first.option.businessId;
      if (!await _uploadPhotos(photoBusinessId)) {
        if (!mounted) return;
        AppHaptics.refuse();
        setState(() => _banner = l10n.spkErrPhotoUpload);
        return;
      }
      final sent = await _service.submitAsk({
        ...everyone
            ? _askAllBody(
                picked.single.option,
                photoLater: photoLater,
                handled: handled,
              )
            : submitAskPayload(
                [for (final row in picked) _draft(row.option, asking: true)],
                photoBusinessId: photoBusinessId,
                photoLater: photoLater,
              ),
        'draftId': _unsent.draftId,
        ..._readyPayload,
      });
      _unsent.sent();
      if (!mounted) return;
      _finishDraft();
      AppHaptics.commit();
      AppAnalytics.capture(AnalyticsEvent.packageRequestSent, {'mode': _mode});
      // Laawol's request: straight to the countdown (the ask page).
      if (handled && sent.handled) {
        await Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) =>
                PackageAskScreen(token: sent.token, service: _service),
          ),
        );
        return;
      }
      // Built once, here (see [_send]).
      final page = PackageAskSentScreen(
        submitted: sent,
        photoLater: photoLater,
        asked: [
          if (!everyone)
            for (final row in picked)
              AskSentBusiness(
                businessId: row.option.businessId,
                name: row.option.businessName,
                listPriceCents: row.basket.allPriced && !row.feePending
                    ? row.basket.totalCents
                    : null,
              ),
        ],
        service: _service,
      );
      await Navigator.of(
        context,
      ).pushReplacement(MaterialPageRoute<void>(builder: (_) => page));
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      final reasons = failure.refusal.reasons;
      _unsent.refused(reasons);
      final text = requestRefusalText(l10n, failure.refusal);
      if (handled && reasons.contains('handling_off')) {
        // Switched off since the form opened: the customer compares.
        setState(() {
          _laawol = false;
          _topNote = text;
        });
        unawaited(_load());
        return;
      }
      if (everyone &&
          (reasons.contains('ask_nobody') ||
              reasons.contains('ask_unavailable'))) {
        // What is on offer changed since the form opened: read it again and
        // start from its top, with the answers kept.
        setState(() => _topNote = text);
        unawaited(_load());
        return;
      }
      setState(() {
        _errors = reasons.toSet();
        _banner = everyone && reasons.contains('pickup_out_of_area')
            ? l10n.hbnNobodyPicksUp
            : text;
      });
      _showFirstProblem(reasons);
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _banner = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }
}

/// A photo added to a request: what it shows, its upload, and the way out.
class RequestPhotoTile extends StatelessWidget {
  const RequestPhotoTile({
    super.key,
    required this.bytes,
    required this.onRemove,
    required this.onRetry,
    this.uploading = false,
    this.failed = false,
  });

  final Uint8List bytes;
  final bool uploading;
  final bool failed;
  final VoidCallback onRemove;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return SizedBox(
      width: 64,
      height: 64,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            child: Image.memory(
              bytes,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => Container(color: AppColors.parchment),
            ),
          ),
          if (uploading)
            Container(
              color: Colors.black26,
              alignment: Alignment.center,
              child: const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              ),
            ),
          if (failed)
            Material(
              color: Colors.black45,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              child: InkWell(
                onTap: onRetry,
                child: Tooltip(
                  message: l10n.prqPhotoFailed,
                  child: const Icon(Icons.refresh, color: Colors.white),
                ),
              ),
            ),
          Positioned(
            top: -6,
            right: -6,
            child: IconButton(
              tooltip: l10n.prqRemovePhoto,
              constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
              onPressed: onRemove,
              icon: const Icon(Icons.cancel, size: 18, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}

/// After Send: what happens next. A request priced in full is confirmed -
/// "You're all set", with when and where and the total; one with items to
/// quote says who sends the price (docs/PACKAGE_PRICE_LIST.md §3).
class PackageRequestSentScreen extends StatelessWidget {
  const PackageRequestSentScreen({
    super.key,
    required this.submitted,
    required this.businessName,
    required this.collect,
    this.businessArea = '',
    this.service,
    this.when = '',
    this.where = '',
    this.weighs = false,
    this.cars = const [],
    this.pieces = const [],
    this.arrange = false,
    this.photoLater = false,
  });

  /// "Send now, add the photo later": the page says to add the photo when
  /// the customer has it (the request now carries a customer photo ask).
  final bool photoLater;

  /// The business has no hours: it contacts the customer to arrange the
  /// hand-over, so there is no day or time to show.
  final bool arrange;

  /// One line per car sent ("2015 Toyota Camry · Runs: Yes").
  final List<String> cars;

  /// One line per package sent ("Barrel", "2 × Phone"): shown with the cars
  /// when a request holds both.
  final List<String> pieces;

  final RequestSubmitted submitted;
  final String businessName;

  /// "Bronx, NY" under the business name; empty when unknown.
  final String businessArea;
  final bool collect;
  final PackageRequestService? service;

  /// "Thu, Nov 6, 2–4 PM": the day and window the customer chose.
  final String when;

  /// The drop-off address, or the pickup address.
  final String where;

  /// Some item is priced by weight and weighed at the counter.
  final bool weighs;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = submitted.status == requestStatusConfirmed;
    final ready = submitted.status == requestStatusEstimateSent;
    final total = submitted.totalCents;
    // A barrel whose price was not shown before Send (docs/
    // HIDE_BARREL_PRICES.md): here it is, to accept.
    final price = ready && total != null ? formatRequestCents(total) : '';
    // No day planned: the business arranges the hand-over (the website's
    // `sentView`), so nothing says "the day you planned" or "drop-off".
    final arranging = arrange && !collect;
    final allSet = confirmed && !arranging;
    final steps = [
      if (price.isNotEmpty)
        l10n.hbnStepAccept
      else ...[
        ready ? l10n.prqNext1Ready : l10n.prqNext1(businessName),
        l10n.prqNext2,
      ],
      collect
          ? l10n.prqNext3Collect
          : arranging
          ? l10n.prqNext3Arrange
          : l10n.prqNext3Bring,
    ];
    // What the business will do, for a request not confirmed yet (a
    // confirmed one says it in the title).
    final plan = arranging
        ? l10n.prqSentPlanArrange
        : !confirmed && when.trim().isNotEmpty
        ? (collect
              ? l10n.prqSentPlanPickup(businessName, when, where)
              : l10n.prqSentPlanBring(when, where))
        : '';
    return RequestTapTargets(
      child: Scaffold(
        backgroundColor: AppColors.cream,
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              const SizedBox(height: AppSpacing.xl),
              const Icon(
                Icons.check_circle_outline,
                size: 48,
                color: AppColors.sage,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                allSet
                    ? (collect
                          ? l10n.spkSentAllSetPickup(when, where)
                          : l10n.spkSentAllSetBring(when, where))
                    : l10n.prqSentTitle,
                key: const Key('request-sent-title'),
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: allSet ? 18 : 22,
                  height: 1.3,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                l10n.prqSentTo(businessName),
                key: const Key('request-sent-to'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.muted),
              ),
              if (businessArea.isNotEmpty)
                Text(
                  businessArea,
                  key: const Key('request-sent-area'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, color: AppColors.muted),
                ),
              if (price.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.md),
                Text(
                  l10n.hbnYourPrice(price),
                  key: const Key('request-sent-price'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 20,
                    height: 1.3,
                    fontWeight: FontWeight.w700,
                    color: AppColors.cobaltDeep,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  l10n.hbnOpenToAccept,
                  key: const Key('request-sent-accept'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.ink,
                  ),
                ),
              ],
              if (!confirmed && !ready)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.sm),
                  child: Text(
                    (total ?? 0) > 0
                        ? l10n.spkSentRest(businessName)
                        : l10n.spkSentToQuote(businessName),
                    key: const Key('request-sent-quote'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 14,
                      height: 1.4,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              if (plan.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.sm),
                  child: Text(
                    plan,
                    key: Key(
                      arranging ? 'request-sent-arrange' : 'request-sent-plan',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 14,
                      height: 1.4,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              if (pieces.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.md),
                RequestCarsList(
                  lines: pieces,
                  title: l10n.prqSentPiecesHeading,
                  icon: Icons.inventory_2_outlined,
                  keyPrefix: 'request-piece-line',
                ),
              ],
              if (cars.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.md),
                RequestCarsList(lines: cars, title: l10n.odrCarsHeading),
              ],
              if (photoLater) ...[
                const SizedBox(height: AppSpacing.md),
                _PhotoLaterCard(
                  businessName: businessName,
                  onAdd: () => Navigator.of(context).pushReplacement(
                    MaterialPageRoute<void>(
                      builder: (_) => PackageRequestDetailScreen(
                        requestId: submitted.requestId,
                        token: submitted.token,
                        service: service,
                        focusPhoto: true,
                      ),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: AppSpacing.lg),
              RequestCard(
                child: Column(
                  children: [
                    Text(
                      l10n.prqSentCode,
                      style: const TextStyle(
                        fontSize: 14,
                        color: AppColors.muted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    SelectableText(
                      submitted.code,
                      key: const Key('request-sent-code'),
                      style: const TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.5,
                        color: AppColors.cobaltDeep,
                      ),
                    ),
                  ],
                ),
              ),
              if (confirmed) ...[
                if (total != null)
                  Text(
                    l10n.spkSentTotal(formatRequestCents(total)),
                    key: const Key('request-sent-total'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                const SizedBox(height: 4),
                Text(
                  collect
                      ? l10n.prqPayAtPickup
                      : arranging
                      ? l10n.prqPayAtHandover
                      : l10n.prqPayAtDropOff,
                  key: const Key('request-sent-pay'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, color: AppColors.muted),
                ),
                if (weighs)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      l10n.spkSendWeighed,
                      key: const Key('request-sent-weighed'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 14,
                        height: 1.4,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
              ] else ...[
                RequestSectionTitle(l10n.prqNextSteps),
                for (var i = 0; i < steps.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.md),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 24,
                          height: 24,
                          alignment: Alignment.center,
                          decoration: const BoxDecoration(
                            color: AppColors.mist,
                            shape: BoxShape.circle,
                          ),
                          child: Text(
                            '${i + 1}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: AppColors.cobaltDeep,
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Text(
                            steps[i],
                            key: Key('request-next-step:$i'),
                            style: const TextStyle(
                              fontSize: 14,
                              height: 1.4,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
              const SizedBox(height: AppSpacing.md),
              RequestPrimaryButton(
                key: const Key('request-see-request'),
                label: price.isEmpty
                    ? l10n.prqSeeRequest
                    : l10n.hbnSeeYourPrice,
                onTap: () => Navigator.of(context).pushReplacement(
                  MaterialPageRoute<void>(
                    builder: (_) => PackageRequestDetailScreen(
                      requestId: submitted.requestId,
                      token: submitted.token,
                      service: service,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              TextButton(
                key: const Key('request-sent-done'),
                onPressed: () => Navigator.of(context).maybePop(),
                child: Text(l10n.done),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// After "Send now, add the photo later": add the photo when you have it.
class _PhotoLaterCard extends StatelessWidget {
  const _PhotoLaterCard({required this.businessName, required this.onAdd});

  final String businessName;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      key: const Key('request-photo-later'),
      color: AppColors.mist,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                Icons.photo_camera_outlined,
                size: 22,
                color: AppColors.cobaltDeep,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l10n.pfcPhotoLaterTitle,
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
            l10n.pfcPhotoLaterBody(businessName),
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          RequestPrimaryButton(
            key: const Key('request-photo-later-add'),
            label: l10n.pfcPhotoLaterButton,
            onTap: onAdd,
          ),
        ],
      ),
    );
  }
}
