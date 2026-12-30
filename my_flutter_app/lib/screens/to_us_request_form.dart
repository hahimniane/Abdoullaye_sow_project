import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../data/us_locations.dart';
import '../l10n/app_localizations.dart';
import '../services/request_draft_saver.dart';
import '../widgets/request_draft_notice.dart';
import '../services/app_analytics.dart';
import '../services/arrive_by.dart';
import '../services/eastern_clock.dart' show shopToday;
import '../services/box_sizes.dart' show boxSizeAsset;
import '../services/business_price_list.dart' show priceLbText;
import '../services/laawol_calls.dart'
    show LaawolCallSetup, LaawolCallSource;
import '../services/package_form_clarity.dart' show RequestProgress;
import '../services/package_inside.dart';
import '../services/package_price_list.dart';
import '../services/package_request_compare.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../services/page_videos.dart' show PageVideoIds;
import '../services/to_us_route.dart';
import '../services/to_us_words.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/business_phone_widgets.dart';
import '../widgets/country_phone_field.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_form_clarity_widgets.dart';
import '../widgets/package_form_start_widgets.dart' show RequestItemPicture;
import '../widgets/package_inside_picker.dart';
import '../widgets/package_request_compare_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/page_video.dart';
import '../widgets/phone_picker.dart';
import '../widgets/to_us_widgets.dart';
import 'package_request_detail_screen.dart';
import 'package_request_form_screen.dart'
    show RequestCustomer, RequestPhotoPicker, RequestPhotoTile;

/// Guinea -> USA by air (docs/GUINEA_TO_USA.md §9), the app's twin of
/// admin_web/src/components/to-us-request-form.tsx: the choice of the way,
/// then who you are, the person in Guinea, the person in the USA (and, far
/// from the arrival city, how it reaches them), who pays, what is inside (its
/// weight, and the price paid for each electronic), the business when there
/// are several, a last look, Send. No day, no place to pick, no money through
/// Laawol.

const _title = TextStyle(
  fontSize: 24,
  height: 1.2,
  fontWeight: FontWeight.w700,
  letterSpacing: -0.4,
  color: AppColors.ink,
);
const _strong = TextStyle(
  fontSize: 17,
  height: 1.25,
  fontWeight: FontWeight.w700,
  color: AppColors.ink,
);
const _plain = TextStyle(fontSize: 14, height: 1.4, color: AppColors.muted);

/// The page every step sits on: the header with "Step N of 7", then the
/// step, scrolled to its top.
class _StepPage extends StatelessWidget {
  const _StepPage({
    required this.step,
    required this.children,
    this.title,
    this.videoPageId,
  });

  /// Null is the choice of the way.
  final ToUsStep? step;
  final String? title;
  final List<Widget> children;

  /// The page video: the "Watch how" pill above the title.
  final String? videoPageId;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestTapTargets(
      child: Scaffold(
        backgroundColor: AppColors.cream,
        body: Column(
          children: [
            RequestPageHeader(
              title: l10n.toUsFormSendPackage,
              bottom: Padding(
                padding: const EdgeInsets.only(right: AppSpacing.xs),
                child: RequestProgressBar(
                  progress: RequestProgress(
                    toUsStepNumber(step),
                    toUsStepTotal,
                  ),
                ),
              ),
            ),
            Expanded(
              child: SafeArea(
                top: false,
                child: SingleChildScrollView(
                  key: ValueKey('to-us-step:${step?.name ?? 'way'}'),
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    AppSpacing.xl,
                    AppSpacing.lg,
                    48,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (videoPageId case final id?)
                        PageVideoButton(
                          pageId: id,
                          padding: const EdgeInsets.only(bottom: AppSpacing.md),
                        ),
                      if (title != null) ...[
                        Semantics(
                          header: true,
                          child: Text(title!, style: _title),
                        ),
                        const SizedBox(height: AppSpacing.lg),
                      ],
                      ...children,
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A card to tap: a picture, words, and a chevron (a tick once chosen).
class _TapCard extends StatelessWidget {
  const _TapCard({
    super.key,
    required this.title,
    required this.onTap,
    this.band,
    this.leading,
    this.lines = const [],
    this.active = false,
    this.radio = false,
  });

  final String title;
  final VoidCallback? onTap;

  /// Big pictures across the top of the card.
  final List<Widget>? band;

  /// Or one picture beside the words.
  final Widget? leading;
  final List<Widget> lines;
  final bool active;
  final bool radio;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Semantics(
        button: true,
        selected: active,
        child: PressableScale(
          scale: 0.98,
          onTap: onTap,
          child: Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: AppColors.paper,
              borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
              border: Border.all(
                color: active ? AppColors.cobalt : AppColors.rule,
                width: active ? 2 : 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (band != null)
                  Container(
                    color: AppColors.mist,
                    padding: const EdgeInsets.symmetric(
                      vertical: AppSpacing.xl,
                      horizontal: AppSpacing.md,
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        for (final (i, picture) in band!.indexed) ...[
                          if (i > 0) const SizedBox(width: AppSpacing.md),
                          picture,
                        ],
                      ],
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  child: Row(
                    children: [
                      if (leading != null) ...[
                        leading!,
                        const SizedBox(width: AppSpacing.md),
                      ],
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(title, style: _strong),
                            ...lines,
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Icon(
                        active
                            ? Icons.check_circle
                            : radio
                            ? Icons.radio_button_unchecked
                            : Icons.chevron_right,
                        size: 26,
                        color: AppColors.cobalt,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A soft band with a picture and a fact.
class _Band extends StatelessWidget {
  const _Band({required this.picture, required this.child});

  final Widget picture;
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: AppSpacing.lg),
    padding: const EdgeInsets.all(AppSpacing.md),
    decoration: BoxDecoration(
      color: AppColors.mist,
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
    ),
    child: Row(
      children: [
        picture,
        const SizedBox(width: AppSpacing.md),
        Expanded(child: child),
      ],
    ),
  );
}

class _Note extends StatelessWidget {
  const _Note(this.text, {this.icon = Icons.check});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(icon, size: 18, color: AppColors.sage),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 14,
              height: 1.35,
              color: AppColors.ink,
            ),
          ),
        ),
      ],
    ),
  );
}

Icon _picture(IconData icon, [double size = 34]) =>
    Icon(icon, size: size, color: AppColors.cobalt);

/// The first question of "Send a package" when a business flies from Guinea
/// to the USA: two big picture cards.
class ToUsDirectionChoice extends StatelessWidget {
  const ToUsDirectionChoice({
    super.key,
    required this.answer,
    required this.onFromUs,
    required this.onToUs,
  });

  final ToUsAnswer answer;
  final VoidCallback onFromUs;
  final VoidCallback onToUs;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final origin = answer.origin;
    void tap(VoidCallback go) {
      AppHaptics.selection();
      go();
    }

    return _StepPage(
      step: null,
      children: [
        _TapCard(
          key: const Key('to-us-way-from-us'),
          band: [
            const ToUsFlag('US', size: 44),
            _picture(Icons.directions_boat_outlined, 40),
            // Icons.public draws the Americas: this is Africa's side of the globe.
            const ToUsGlobe(size: 44),
          ],
          title: l10n.toUsFormFromUsa,
          lines: [Text(l10n.toUsFormFromUsaLine, style: _plain)],
          onTap: () => tap(onFromUs),
        ),
        _TapCard(
          key: const Key('to-us-way-to-us'),
          band: [
            ToUsFlag(origin?.callingCountry ?? 'GN', size: 44),
            _picture(Icons.flight_takeoff, 40),
            const ToUsFlag('US', size: 44),
          ],
          title: l10n.toUsFormFromOrigin(
            origin?.id ?? 'guinea',
            toUsOriginName(l10n, origin),
          ),
          lines: [Text(l10n.toUsFormPlaneOnly, style: _plain)],
          onTap: () => tap(onToUs),
        ),
        _Note(l10n.toUsFormNothingNow),
      ],
    );
  }
}

/// A photo on the form: its bytes, then its Storage path in the chosen
/// business's folder once Send uploaded it.
class _Photo {
  _Photo(this.bytes);

  final Uint8List bytes;
  String path = '';
  String uploadedFor = '';
  bool uploading = false;
  bool failed = false;
}

class ToUsRequestForm extends StatefulWidget {
  const ToUsRequestForm({
    super.key,
    required this.answer,
    required this.viaBusiness,
    required this.service,
    required this.photoPicker,
    required this.onBack,
    this.customer,
    this.onOpenLink,
  });

  final ToUsAnswer answer;

  /// Opened on a business's own link or QR code.
  final bool viaBusiness;
  final PackageRequestService service;
  final RequestPhotoPicker photoPicker;

  /// Back to the choice of the way.
  final VoidCallback onBack;

  /// A signed-in customer: their own name and number go on their side.
  final RequestCustomer? customer;
  final ToUsLinkOpener? onOpenLink;

  @override
  State<ToUsRequestForm> createState() => _ToUsRequestFormState();
}

class _ToUsRequestFormState extends State<ToUsRequestForm>
    with WidgetsBindingObserver {
  /// What is typed, kept on our server (docs/UNSENT_REQUESTS.md).
  late final _unsent = RequestDraftSaver(
    form: requestDraftFormToUs,
    send: (payload) => widget.service.saveDraft(payload),
  );
  DraftPhoneTyped? _senderTyped;
  DraftPhoneTyped? _receiverTyped;

  final _draft = ToUsDraft();
  final _photos = <_Photo>[];
  ToUsStep _step = ToUsStep.who;

  /// The step whose problems show (Continue was tapped on it).
  ToUsStep? _tried;

  /// What the server refused, shown on the step it sent the customer back to.
  List<String> _refused = const [];
  String _banner = '';
  bool _sending = false;
  bool _typingCity = false;
  String _idempotencyKey = newRequestIdempotencyKey();

  final _senderName = TextEditingController();
  final _senderPhone = TextEditingController();
  final _receiverName = TextEditingController();
  final _receiverPhone = TextEditingController();
  final _city = TextEditingController();
  final _street = TextEditingController();
  final _apartment = TextEditingController();
  final _zip = TextEditingController();
  final _other = TextEditingController();
  final _weight = TextEditingController();
  final _paid = <String, TextEditingController>{};
  final _model = <String, TextEditingController>{};
  final _phoneBrand = FocusNode();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _trackStep();
  }

  @override
  void didUpdateWidget(ToUsRequestForm old) {
    super.didUpdateWidget(old);
    if (old.customer?.uid != widget.customer?.uid) {
      // Photos already sent went to the other one's folder.
      for (final photo in _photos) {
        photo
          ..path = ''
          ..uploadedFor = '';
      }
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      _unsent.background();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _unsent.dispose();
    for (final c in [
      _senderName,
      _senderPhone,
      _receiverName,
      _receiverPhone,
      _city,
      _street,
      _apartment,
      _zip,
      _other,
      _weight,
      ..._paid.values,
      ..._model.values,
    ]) {
      c.dispose();
    }
    _phoneBrand.dispose();
    super.dispose();
  }

  // -------------------------------------------------------------------------
  // What follows from the answers.
  // -------------------------------------------------------------------------

  ToUsContents get _contents => _draft.contents;
  ToUsOrigin? get _origin => widget.answer.origin;
  String get _originCity => switch (_origin?.city) {
    null || '' => 'Conakry',
    final city => city,
  };

  /// The businesses flying from the start country (Guinea today).
  List<ToUsOption> get _options => [
    for (final o in widget.answer.options)
      if (o.origin.id == _origin?.id) o,
  ];

  /// One arrival city for every business: it can be said, and asked about,
  /// before the business is chosen.
  ToUsPlace? get _oneArrival {
    final all = toUsArrivals(_options);
    return all.length == 1 ? all.first : null;
  }

  RequestCatalog get _catalog => buildRequestCatalog([
    for (final o in _options) o.toRequestOption(),
  ], 'air');

  List<ComparisonRow> _rows(RequestCatalog catalog) => arrangeRows(
    comparisonRows(
      options: [for (final o in _options) o.toRequestOption()],
      mode: 'air',
      basket: RequestBasket(
        items: {
          for (final e in _draft.items.entries)
            if (e.value > 0) e.key: e.value,
        },
      ),
      catalog: catalog,
      handoff: requestHandoffBringIn,
    ),
  );

  bool get _several => _options.length > 1 && !widget.viaBusiness;

  ToUsOption? _optionOf(String id) =>
      _options.where((o) => o.businessId == id).firstOrNull;

  /// The business the request goes to: the one tapped, else the only one (or
  /// the link's own).
  ToUsOption? get _chosen =>
      _optionOf(_draft.businessId) ??
      (_several
          ? null
          : _optionOf(widget.answer.businessId) ?? _options.firstOrNull);

  /// A total only when every piece is on the business's price list: anything
  /// inside a box waits for its price.
  String _priceOf(AppLocalizations l10n, ComparisonRow? row) =>
      row == null ||
          !_contents.isEmpty ||
          _draft.pricedItems == 0 ||
          row.priceKind == RowPriceKind.toQuote
      ? ''
      : comparisonTotalText(l10n, row);

  List<String> _problemsOf(ToUsStep step) => switch (step) {
    ToUsStep.who => [if (_draft.startedBy.isEmpty) 'started_by_invalid'],
    ToUsStep.guinea => _draft.guineaProblems(),
    ToUsStep.usa => _draft.usaProblems(_oneArrival),
    ToUsStep.pays => [if (_draft.payer.isEmpty) 'payer_invalid'],
    ToUsStep.items => _contents.problems(pricedItems: _draft.pricedItems),
    ToUsStep.prices => _contents.priceProblems(),
    ToUsStep.business || ToUsStep.review => const [],
  };

  /// The codes shown on [step]: its own once Continue was tapped, and what
  /// the server refused.
  Set<String> _shown(ToUsStep step) => {
    if (_tried == step) ..._problemsOf(step),
    ..._refused,
  };

  String? _errorFor(Set<String> shown, List<String> codes) {
    final code = codes.where(shown.contains).firstOrNull;
    if (code == null) return null;
    final l10n = AppLocalizations.of(context)!;
    return requestReasonText(l10n, code) ?? l10n.prqErrGeneric;
  }

  // -------------------------------------------------------------------------
  // Moving.
  // -------------------------------------------------------------------------

  void _trackStep() =>
      AppAnalytics.screen('Send a package - Guinea to USA - ${_step.name}');

  void _go(ToUsStep next) {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _tried = null;
      _banner = '';
      _step = next;
    });
    _trackStep();
  }

  void _change(VoidCallback change) => setState(() {
    _refused = const [];
    _banner = '';
    change();
  });

  void _back() {
    if (_sending) return;
    final hasPrices = _contents.electronics.isNotEmpty;
    switch (_step) {
      case ToUsStep.who:
        widget.onBack();
      case ToUsStep.guinea:
        _go(ToUsStep.who);
      case ToUsStep.usa:
        _go(ToUsStep.guinea);
      case ToUsStep.pays:
        _go(ToUsStep.usa);
      case ToUsStep.items:
        _go(ToUsStep.pays);
      case ToUsStep.prices:
        _go(ToUsStep.items);
      case ToUsStep.business:
        _go(hasPrices ? ToUsStep.prices : ToUsStep.items);
      case ToUsStep.review:
        _go(
          _several
              ? ToUsStep.business
              : hasPrices
              ? ToUsStep.prices
              : ToUsStep.items,
        );
    }
  }

  /// Refused: the screen moves to the first thing missing, which can be far
  /// above or below the button.
  void _showFirstError() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final red = {AppColors.errorRed, Theme.of(context).colorScheme.error};
      Element? first;
      void look(Element element) {
        if (first != null) return;
        final widget = element.widget;
        if (widget is Text && red.contains(widget.style?.color)) {
          first = element;
        } else {
          element.visitChildren(look);
        }
      }

      context.visitChildElements(look);
      final target = first;
      if (target == null) return;
      Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOutCubic,
        alignment: 0.5,
      );
    });
  }

  void _continue(ToUsStep next) {
    if (_problemsOf(_step).isNotEmpty) {
      AppHaptics.refuse();
      _unsent.refused(_problemsOf(_step), step: _step.name);
      setState(() => _tried = _step);
      _showFirstError();
      return;
    }
    _refused = const [];
    _go(next);
  }

  ToUsStep get _afterPrices => _several ? ToUsStep.business : ToUsStep.review;

  void _tapStarter(String side) {
    AppHaptics.selection();
    _change(() {
      _draft.chooseStarter(
        side,
        name: widget.customer?.name ?? '',
        phone: widget.customer?.phone ?? '',
      );
      _senderName.text = _draft.senderName;
      _senderPhone.text = _draft.senderPhone;
      _receiverName.text = _draft.receiverName;
      _receiverPhone.text = _draft.receiverPhone;
    });
    _go(ToUsStep.guinea);
  }

  // -------------------------------------------------------------------------
  // The state, the city, the photos.
  // -------------------------------------------------------------------------

  List<String> _citiesOf(String state) => [
    for (final city in citiesByUsState[state] ?? const <String>[])
      if (city != otherCityValue) city,
  ];

  Future<void> _pickState() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.toUsFormState,
      searchHint: l10n.toUsFormSearch,
      selected: _draft.receiverState,
      sections: [
        LotOptionSection('', [
          for (final e in usStateNames.entries)
            LotOption(e.key, e.value, searchText: e.key),
        ]),
      ],
    );
    if (picked == null || !mounted) return;
    _change(() {
      _typingCity = false;
      _draft.chooseState(picked, _oneArrival, cities: _citiesOf(picked));
      _city.text = _draft.receiverCity;
    });
  }

  Future<void> _pickCity() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.toUsFormCity,
      searchHint: l10n.toUsFormSearch,
      selected: _typingCity ? otherCityValue : _draft.receiverCity,
      sections: [
        // First: a city the list does not have is found without scrolling.
        LotOptionSection('', [
          LotOption(otherCityValue, l10n.toUsFormOtherCity),
          for (final city in _citiesOf(_draft.receiverState))
            LotOption(city, city),
        ]),
      ],
    );
    if (picked == null || !mounted) return;
    _change(() {
      _typingCity = picked == otherCityValue;
      _draft.receiverCity = _typingCity ? '' : picked;
      _city.text = _draft.receiverCity;
    });
  }

  Future<void> _addPhoto() async {
    final l10n = AppLocalizations.of(context)!;
    if (_photos.length >= requestMaxPhotosPerPiece) return;
    final source = await pickLotOption<ImageSource>(
      context,
      title: l10n.prqAddPhoto,
      options: [
        LotOption(ImageSource.camera, l10n.prqTakePhoto),
        LotOption(ImageSource.gallery, l10n.prqChoosePhoto),
      ],
    );
    if (source == null || !mounted) return;
    Uint8List? bytes;
    try {
      bytes = (await widget.photoPicker(source))?.bytes;
    } catch (_) {
      bytes = null;
    }
    if (bytes == null || !mounted) return;
    final problem = requestPhotoProblem(bytes);
    if (problem != null) {
      showErrorSnackBar(
        context,
        problem == 'photo_too_large'
            ? l10n.prqPhotoTooLarge
            : l10n.prqPhotoNotImage,
      );
      return;
    }
    _change(() => _photos.add(_Photo(bytes!)));
  }

  /// Uploads every photo into [businessId]'s folder (one already there
  /// stays). False when one could not go up.
  Future<bool> _uploadPhotos(String businessId) async {
    for (final photo in _photos) {
      if (photo.path.isNotEmpty && photo.uploadedFor == businessId) continue;
      setState(() {
        photo.uploading = true;
        photo.failed = false;
      });
      try {
        photo.path = await widget.service.uploadPhoto(
          businessId: businessId,
          bytes: photo.bytes,
          contentType: sniffRequestPhotoType(photo.bytes) ?? 'image/jpeg',
        );
        photo.uploadedFor = businessId;
      } catch (_) {
        photo.failed = true;
        return false;
      } finally {
        photo.uploading = false;
        if (mounted) setState(() {});
      }
      if (!mounted) return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Send.
  // -------------------------------------------------------------------------

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context)!;
    final option = _chosen;
    if (_sending || option == null) return;
    // Every answer again: Edit may have left a step half done.
    for (final step in ToUsStep.values) {
      if (_problemsOf(step).isEmpty) continue;
      AppHaptics.refuse();
      _unsent.refused(_problemsOf(step), step: step.name);
      setState(() {
        _step = step;
        _tried = step;
      });
      _showFirstError();
      return;
    }
    setState(() {
      _sending = true;
      _banner = '';
      _refused = const [];
    });
    try {
      if (!await _uploadPhotos(option.businessId)) {
        if (!mounted) return;
        AppHaptics.refuse();
        setState(() {
          _banner = l10n.spkErrPhotoUpload;
          _step = ToUsStep.items;
        });
        return;
      }
      final sent = await widget.service.submit({
        ...toUsPayload(
          _draft,
          option,
          toUsContentWords(l10n),
          idempotencyKey: _idempotencyKey,
          viaBusiness: widget.viaBusiness,
          catalog: _catalog,
          photoPaths: [for (final p in _photos) p.path],
        ),
        'draftId': _unsent.draftId,
      });
      _unsent.sent();
      if (!mounted) return;
      AppHaptics.commit();
      AppAnalytics.capture(AnalyticsEvent.packageRequestSent, {'mode': 'air'});
      unawaited(
        Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) => ToUsRequestSentScreen(
              submitted: sent,
              option: option,
              startedBy: _draft.startedBy,
              senderName: _draft.senderName.trim(),
              senderPhone: _draft.senderPhone,
              service: widget.service,
              onOpenLink: widget.onOpenLink,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      AppHaptics.refuse();
      final reasons = error is RequestFailure
          ? error.refusal.reasons
          : const <String>[];
      final back = [for (final r in reasons) ?toUsErrorStep[r]].firstOrNull;
      _unsent.refused(reasons, step: _step.name);
      setState(() {
        _refused = reasons;
        _banner = requestErrorText(l10n, error);
        if (back != null) {
          // One business: there is nothing to pick again.
          _step = back == ToUsStep.business && !_several
              ? ToUsStep.review
              : back;
          // The next Send is another request, not this one again.
          _idempotencyKey = newRequestIdempotencyKey();
        }
      });
      _showFirstError();
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  // -------------------------------------------------------------------------
  // The screens.
  // -------------------------------------------------------------------------

  /// Every box as typed, by the contract's keys (docs/UNSENT_REQUESTS.md).
  Map<String, String> _unsentFields() {
    final inside = _contents.inside;
    final needed = _draft.neededBy;
    final catalog = _catalog;
    return {
      'startedBy': _draft.startedBy,
      'payer': _draft.payer,
      'fromCountry': _origin?.id ?? '',
      'toCountry': 'united_states',
      'toCity': _draft.receiverCity,
      'shipMode': 'air',
      'handoff': _draft.handoverWish,
      if (needed != null) 'arriveBy': requestDayKey(needed.date),
      'company': _draft.businessId,
      'senderName': _draft.senderName,
      ...requestDraftPhoneFields(
        'sender',
        _draft.senderPhone,
        _senderTyped,
        fallbackIso: _origin?.callingCountry ?? 'GN',
      ),
      'receiverName': _draft.receiverName,
      ...requestDraftPhoneFields(
        'receiver',
        _draft.receiverPhone,
        _receiverTyped,
      ),
      'receiverState': _draft.receiverState,
      'receiverCity': _draft.receiverCity,
      'receiverStreet': _draft.receiverStreet,
      'receiverApartment': _draft.receiverApartment,
      'receiverZip': _draft.receiverZip,
      if (_draft.receiverState.isNotEmpty || _draft.receiverStreet.isNotEmpty)
        'receiverAddress': _draft.receiverAddress,
      'items': [
        for (final e in _draft.items.entries)
          if (e.value > 0)
            '${catalog.item(e.key)?.label ?? e.key} x ${e.value}',
        for (final id in toUsContentRows)
          if (_contents.countOf(id) > 0) '$id x ${_contents.countOf(id)}',
      ].join('\n'),
      'itemsOther': inside.otherText,
      'weight': inside.weight.trim().isEmpty
          ? ''
          : '${inside.weight.trim()} ${inside.weightUnit}',
      'pricePaid': [
        for (final e in inside.paid.entries)
          if (e.value.trim().isNotEmpty)
            '${e.key} ${e.value.trim()} ${inside.currencies[e.key] ?? 'USD'}',
      ].join('; '),
      'deviceBrand': _contents.countOf('phone') > 0
          ? inside.phoneChoice.brand
          : '',
      'deviceModel': [
        for (final e in inside.models.entries)
          if (e.value.trim().isNotEmpty) '${e.key}: ${e.value.trim()}',
      ].join('; '),
      'photos': _photos.isEmpty ? '' : '${_photos.length}',
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (_options.isNotEmpty) {
      _unsent.update(
        step: _step.name,
        fields: _unsentFields(),
        lang: Localizations.localeOf(context).languageCode == 'fr'
            ? 'fr'
            : 'en',
      );
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: _options.isEmpty
          ? _StepPage(
              step: ToUsStep.who,
              children: [
                RequestBanner(text: l10n.toUsFormErrRoute),
                RequestPrimaryButton(label: l10n.back, onTap: widget.onBack),
              ],
            )
          : switch (_step) {
              ToUsStep.who => _who(l10n),
              ToUsStep.guinea => _guinea(l10n),
              ToUsStep.usa => _usa(l10n),
              ToUsStep.pays => _pays(l10n),
              ToUsStep.items => _items(l10n),
              ToUsStep.prices => _prices(l10n),
              ToUsStep.business => _business(l10n),
              ToUsStep.review => _review(l10n),
            },
    );
  }

  Widget _errorText(String? text) => text == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Semantics(
            liveRegion: true,
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 14,
                height: 1.35,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
          ),
        );

  /// What stopped Send, above the button; [said] is an error the screen
  /// already shows.
  List<Widget> _foot(ToUsStep next, {String? said}) => [
    if (_banner.isNotEmpty && _banner != said) _errorText(_banner),
    RequestPrimaryButton(
      key: const Key('to-us-continue'),
      label: AppLocalizations.of(context)!.continueLabel,
      onTap: () => _continue(next),
    ),
  ];

  Widget _text({
    required String key,
    required TextEditingController controller,
    required String label,
    required ValueChanged<String> onChanged,
    required int max,
    String? error,
    TextInputType? keyboard,
    List<TextInputFormatter>? formatters,
    Iterable<String>? autofill,
    TextCapitalization capitals = TextCapitalization.none,
    bool autofocus = false,
  }) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.lg),
    child: TextField(
      key: Key(key),
      controller: controller,
      maxLength: max,
      autofocus: autofocus,
      keyboardType: keyboard,
      inputFormatters: formatters,
      autofillHints: autofill,
      textCapitalization: capitals,
      onChanged: (text) => _change(() => onChanged(text)),
      decoration: InputDecoration(
        labelText: label,
        errorText: error,
        errorMaxLines: 3,
        counterText: '',
      ),
    ),
  );

  // ---- Who are you? -------------------------------------------------------

  Widget _who(AppLocalizations l10n) {
    final code = _origin?.callingCountry ?? 'GN';
    return _StepPage(
      step: ToUsStep.who,
      title: l10n.toUsFormWhere,
      // "How this page works" (docs/PAGE_VIDEOS.md): the first step only.
      videoPageId: PageVideoIds.toUs,
      children: [
        _errorText(
          _errorFor(_shown(ToUsStep.who), const [
            'started_by_invalid',
            'origin_invalid',
          ]),
        ),
        _TapCard(
          key: const Key('to-us-who:sender'),
          active: _draft.startedBy == toUsSender,
          band: [ToUsFlag(code, size: 84)],
          title: l10n.toUsFormIamIn(toUsOriginName(l10n, _origin)),
          lines: [Text(l10n.toUsFormIHaveIt, style: _plain)],
          onTap: () => _tapStarter(toUsSender),
        ),
        _TapCard(
          key: const Key('to-us-who:receiver'),
          active: _draft.startedBy == toUsReceiver,
          band: [const ToUsFlag('US', size: 84)],
          title: l10n.toUsFormIamUsa,
          lines: [Text(l10n.toUsFormSomeoneSends, style: _plain)],
          onTap: () => _tapStarter(toUsReceiver),
        ),
        const RequestDraftNotice(),
      ],
    );
  }

  // ---- The person in Guinea -----------------------------------------------

  Widget _guinea(AppLocalizations l10n) {
    final me = _draft.startedBy == toUsSender;
    final shown = _shown(ToUsStep.guinea);
    final origin = toUsOriginName(l10n, _origin);
    final long = _errorFor(shown, const ['text_too_long']);
    return _StepPage(
      step: ToUsStep.guinea,
      title: me
          ? l10n.toUsFormYouSendFrom(origin)
          : l10n.toUsFormPersonIn(origin),
      children: [
        _Band(
          picture: ToUsFlag(_origin?.callingCountry ?? 'GN'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                me ? l10n.toUsFormYouSend : l10n.toUsFormPersonSends,
                style: _strong,
              ),
              Text(_originCity, style: _plain),
            ],
          ),
        ),
        _text(
          key: 'to-us-sender-name',
          controller: _senderName,
          label: me ? l10n.toUsFormYourName : l10n.toUsFormTheirName,
          max: requestMaxName,
          autofill: me ? const [AutofillHints.name] : null,
          capitals: TextCapitalization.words,
          error: !shown.contains('sender_name_required')
              ? null
              : me
              ? l10n.prqErrSenderName
              : l10n.toUsFormErrName,
          onChanged: (text) => _draft.senderName = text,
        ),
        CountryPhoneField(
          key: const Key('to-us-sender-phone'),
          separateLines: true,
          controller: _senderPhone,
          initialCountryCode: _origin?.callingCountry ?? 'GN',
          labelText: me
              ? l10n.toUsFormYourWhatsApp
              : l10n.toUsFormTheirWhatsApp,
          errorText: !shown.contains('sender_phone_invalid')
              ? null
              : me
              ? l10n.prqErrSenderPhone
              : l10n.toUsFormErrPhone,
          onTyped: (raw, iso) => _senderTyped = (raw: raw, iso: iso),
          onChanged: (text) => _change(() => _draft.senderPhone = text),
        ),
        const SizedBox(height: AppSpacing.xl),
        _errorText(long),
        ..._foot(ToUsStep.usa, said: long),
      ],
    );
  }

  // ---- The person in the USA ----------------------------------------------

  Widget _usa(AppLocalizations l10n) {
    final me = _draft.startedBy == toUsReceiver;
    final shown = _shown(ToUsStep.usa);
    final arrival = _oneArrival;
    final state = toUsStateCode(_draft.receiverState);
    final far = livesFar(state, arrival);
    final cityError = _errorFor(shown, const ['receiver_city_required']);
    final long = _errorFor(shown, const ['text_too_long']);
    return _StepPage(
      step: ToUsStep.usa,
      title: me ? l10n.toUsFormYouReceiveUsa : l10n.toUsFormPersonUsa,
      children: [
        if (arrival != null)
          _Band(
            picture: const ToUsFlag('US'),
            child: Text(l10n.toUsFormArrives(arrival.city), style: _strong),
          ),
        _text(
          key: 'to-us-receiver-name',
          controller: _receiverName,
          label: me ? l10n.toUsFormYourName : l10n.toUsFormTheirName,
          max: requestMaxName,
          autofill: me ? const [AutofillHints.name] : null,
          capitals: TextCapitalization.words,
          error: !shown.contains('receiver_name_required')
              ? null
              : me
              ? l10n.prqErrSenderName
              : l10n.toUsFormErrName,
          onChanged: (text) => _draft.receiverName = text,
        ),
        CountryPhoneField(
          key: const Key('to-us-receiver-phone'),
          separateLines: true,
          controller: _receiverPhone,
          labelText: me ? l10n.toUsFormYourPhone : l10n.toUsFormTheirPhone,
          errorText: shown.contains('receiver_phone_invalid')
              ? l10n.toUsFormErrPhone
              : null,
          onTyped: (raw, iso) => _receiverTyped = (raw: raw, iso: iso),
          onChanged: (text) => _change(() => _draft.receiverPhone = text),
        ),
        const SizedBox(height: AppSpacing.lg),
        LotPickerField(
          key: const Key('to-us-state'),
          label: l10n.toUsFormState,
          value: usStateNames[state],
          placeholder: l10n.toUsFormChoose,
          error: _errorFor(shown, const ['receiver_state_invalid']),
          onTap: _pickState,
        ),
        const SizedBox(height: AppSpacing.lg),
        if (state.isNotEmpty) ...[
          LotPickerField(
            key: const Key('to-us-city'),
            label: l10n.toUsFormCity,
            value: _typingCity ? l10n.toUsFormOtherCity : _draft.receiverCity,
            placeholder: l10n.toUsFormChoose,
            error: _typingCity ? null : cityError,
            maxLines: 2,
            onTap: _pickCity,
          ),
          const SizedBox(height: AppSpacing.lg),
          if (_typingCity)
            _text(
              key: 'to-us-city-typed',
              controller: _city,
              label: l10n.toUsFormTypeCity,
              max: toUsMaxCity,
              autofocus: true,
              capitals: TextCapitalization.words,
              error: cityError,
              onChanged: (text) => _draft.receiverCity = text,
            ),
        ],
        _text(
          key: 'to-us-street',
          controller: _street,
          label: l10n.toUsFormStreet,
          max: toUsMaxStreet,
          autofill: me ? const [AutofillHints.streetAddressLine1] : null,
          capitals: TextCapitalization.words,
          onChanged: (text) => _draft.receiverStreet = text,
        ),
        _text(
          key: 'to-us-apartment',
          controller: _apartment,
          label: l10n.toUsFormApartment,
          max: toUsMaxApartment,
          onChanged: (text) => _draft.receiverApartment = text,
        ),
        _text(
          key: 'to-us-zip',
          controller: _zip,
          label: l10n.toUsFormZip,
          max: 10,
          keyboard: TextInputType.number,
          formatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d-]'))],
          error: _errorFor(shown, const ['receiver_zip_invalid']),
          onChanged: (text) => _draft.receiverZip = typeZip(text),
        ),
        if (arrival != null && state.isNotEmpty) ...[
          Text(
            !far
                ? l10n.toUsFormArrives(arrival.city)
                : me
                ? l10n.toUsFormFarMe(arrival.city)
                : l10n.toUsFormFarThem(arrival.city),
            key: const Key('to-us-wish-question'),
            style: _strong,
          ),
          const SizedBox(height: AppSpacing.md),
          for (final wish in [toUsPickup, if (far) toUsMail])
            _wish(l10n, wish, arrival.city, far: far),
          _errorText(_errorFor(shown, const ['handover_wish_invalid'])),
        ],
        _errorText(long),
        ..._foot(ToUsStep.pays, said: long),
      ],
    );
  }

  Widget _wish(
    AppLocalizations l10n,
    String wish,
    String city, {
    required bool far,
  }) {
    final words = toUsWishCard(l10n, wish, city, _draft.startedBy);
    return _TapCard(
      key: Key('to-us-wish:$wish'),
      // Near the arrival city it is picked up: nothing to choose.
      active: !far || _draft.handoverWish == wish,
      radio: true,
      leading: _picture(
        wish == toUsPickup
            ? Icons.storefront_outlined
            : Icons.mail_outline_rounded,
      ),
      title: words.title,
      lines: [Text(words.line, style: _plain)],
      onTap: far
          ? () {
              AppHaptics.selection();
              _change(() => _draft.handoverWish = wish);
            }
          : null,
    );
  }

  // ---- Who pays? ------------------------------------------------------------

  Widget _pays(AppLocalizations l10n) {
    final receiver = (code: 'US', name: _draft.receiverName.trim());
    final sender = (
      code: _origin?.callingCountry ?? 'GN',
      name: _draft.senderName.trim(),
    );
    final iReceive = _draft.startedBy == toUsReceiver;
    Widget card({required bool me}) {
      final who = me == iReceive ? receiver : sender;
      return _TapCard(
        key: Key('to-us-pays:${me ? 'me' : 'other'}'),
        active: _draft.iPay == me,
        leading: ToUsFlag(who.code, size: 40),
        title: me ? l10n.toUsFormIPay : l10n.toUsFormOtherPays,
        lines: [if (who.name.isNotEmpty) Text(who.name, style: _plain)],
        onTap: () {
          AppHaptics.selection();
          _change(() => _draft.choosePayer(me: me));
          _go(ToUsStep.items);
        },
      );
    }

    final said = _plain.copyWith(color: AppColors.ink);
    return _StepPage(
      step: ToUsStep.pays,
      title: l10n.toUsFormWhoPays,
      children: [
        _errorText(_errorFor(_shown(ToUsStep.pays), const ['payer_invalid'])),
        card(me: true),
        card(me: false),
        _Band(
          picture: _picture(Icons.payments_outlined, 26),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(l10n.toUsFormPayBusiness, style: said),
              if (_draft.handoverWish == toUsMail)
                Text(l10n.toUsFormMailingPayer, style: said),
            ],
          ),
        ),
      ],
    );
  }

  // ---- What's inside? -------------------------------------------------------

  Widget _contentPicture(String id, {double size = 52}) => id == 'box'
      ? RequestItemPicture(asset: boxSizeAsset('medium'), size: size)
      : RequestItemPicture(
          size: size,
          icon: switch (id) {
            'bag' => Icons.shopping_bag_outlined,
            'documents' => Icons.description_outlined,
            'other' => Icons.more_horiz,
            _ => insideIcon(id),
          },
        );

  Widget _tapContents(AppLocalizations l10n, {required bool refused}) {
    final color = refused ? AppColors.errorRed : AppColors.cobalt;
    return Padding(
      key: const Key('to-us-tap-contents'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.xs,
        AppSpacing.sm,
        AppSpacing.xs,
        AppSpacing.lg,
      ),
      child: Semantics(
        liveRegion: true,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.arrow_downward_rounded, size: 22, color: color),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                l10n.toUsFormTapContents,
                style: TextStyle(
                  fontSize: 15,
                  height: 1.35,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _items(AppLocalizations l10n) {
    final shown = _shown(ToUsStep.items);
    final catalog = _catalog;
    final general = _errorFor(shown, const [
      'pieces_required',
      'too_many_pieces',
      'inside_invalid',
      'inside_quantity_invalid',
      'quantity_invalid',
      'too_many_photos',
      'photo_invalid',
      'text_too_long',
      'category_invalid',
    ]);
    return _StepPage(
      step: ToUsStep.items,
      title: l10n.toUsFormInside,
      children: [
        for (final id in toUsContentRows) ...[
          RequestCatalogRow(
            key: ValueKey('to-us-row:$id'),
            keyPrefix: 'to-us-$id',
            title: toUsContentName(l10n, id),
            leading: _contentPicture(id),
            quantity: _contents.countOf(id),
            max: toUsMaxOf(id),
            onChanged: (n) => _change(() => _contents.setCount(id, n)),
          ),
          // Right above the things to tap, before Continue refuses.
          if (id == toUsContainerRows.last && _contents.wantsInside)
            _tapContents(l10n, refused: shown.contains('inside_empty')),
        ],
        const SizedBox(height: AppSpacing.md),
        if (_contents.countOf('other') > 0)
          _text(
            key: 'to-us-other',
            controller: _other,
            label: l10n.toUsFormWhatIsIt,
            max: toUsMaxOtherText,
            error: _errorFor(shown, const ['inside_other_required']),
            onChanged: (text) => _contents.inside.otherText = text,
          ),
        if (_contents.asksWeight) _weightCard(l10n, shown),
        if (catalog.items.isNotEmpty) ...[
          RequestSectionTitle(l10n.toUsFormSetPrices),
          for (final item in catalog.items)
            RequestCatalogRow(
              key: ValueKey('to-us-item:${item.key}'),
              keyPrefix: 'to-us-item-${item.key}',
              title: item.label,
              note: item.includedLb > 0
                  ? catalog.weightUnit == 'kg'
                        ? l10n.spkUpToKgEach(priceLbText(item.includedLb))
                        : l10n.spkUpToLbEach(priceLbText(item.includedLb))
                  : null,
              quantity: _draft.items[item.key] ?? 0,
              onChanged: (n) => _change(() {
                if (n <= 0) {
                  _draft.items.remove(item.key);
                } else {
                  _draft.items[item.key] = n;
                }
                // The prices changed: the business is chosen again.
                _draft.businessId = '';
              }),
            ),
        ],
        const SizedBox(height: AppSpacing.sm),
        if (_photos.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Wrap(
              spacing: AppSpacing.md,
              runSpacing: AppSpacing.md,
              children: [
                for (final photo in _photos)
                  RequestPhotoTile(
                    bytes: photo.bytes,
                    uploading: photo.uploading,
                    failed: photo.failed,
                    onRemove: () => _change(() => _photos.remove(photo)),
                    // It goes up again with the next Send.
                    onRetry: () => _change(() => photo.failed = false),
                  ),
              ],
            ),
          ),
        if (_photos.length < requestMaxPhotosPerPiece)
          ToUsLinkButton(
            key: const Key('to-us-add-photo'),
            icon: Icons.photo_camera_outlined,
            label: l10n.prqAddPhoto,
            onTap: _addPhoto,
          ),
        const SizedBox(height: 6),
        Text(l10n.toUsFormPhotosHint, style: _plain),
        const SizedBox(height: AppSpacing.xl),
        _errorText(general),
        ..._foot(
          _contents.electronics.isNotEmpty ? ToUsStep.prices : _afterPrices,
          said: general,
        ),
      ],
    );
  }

  /// "How heavy is it all together?": air is priced by the kilo, so it must
  /// be answered - a tap, the kilos typed, or "I don't know".
  Widget _weightCard(AppLocalizations l10n, Set<String> shown) {
    final unknown = _contents.weightUnknown;
    final typed = _contents.inside.weight.trim();
    final error = _errorFor(shown, const [
      'weight_kg_invalid',
      'weight_required',
      'weight_invalid',
    ]);
    void set(String kilos) => _change(() {
      _contents.setWeight(kilos);
      if (_weight.text != kilos) _weight.text = kilos;
    });
    return RequestCard(
      key: const Key('to-us-weight-card'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              _picture(Icons.scale_outlined, 26),
              const SizedBox(width: AppSpacing.md),
              Expanded(child: Text(l10n.toUsFormWeight, style: _strong)),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final (i, preset) in sizePresets.indexed) ...[
                  if (i > 0) const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: _WeightChoice(
                      key: Key('to-us-weight:${preset.id}'),
                      icon: switch (preset.id) {
                        'small_bag' => Icons.shopping_bag_outlined,
                        'suitcase' => Icons.luggage_outlined,
                        _ => Icons.inventory_2_outlined,
                      },
                      label: preset.label(l10n.localeName),
                      strong: '${preset.kg} kg',
                      active: !unknown && typed == '${preset.kg}',
                      onTap: () {
                        AppHaptics.selection();
                        FocusManager.instance.primaryFocus?.unfocus();
                        set('${preset.kg}');
                      },
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const Key('to-us-weight'),
            controller: _weight,
            maxLength: 7,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: const [NumbersOnlyFormatter()],
            onChanged: set,
            decoration: InputDecoration(
              labelText: l10n.toUsFormWeightType,
              suffixText: 'kg',
              counterText: '',
              errorMaxLines: 4,
              errorText: error,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          _WeightChoice(
            key: const Key('to-us-weight:unknown'),
            label: l10n.toUsFormWeightDontKnow,
            active: unknown,
            onTap: () {
              AppHaptics.selection();
              FocusManager.instance.primaryFocus?.unfocus();
              _change(() {
                _contents.toggleWeightUnknown();
                _weight.clear();
              });
            },
          ),
          if (unknown)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(l10n.toUsFormWeightWillWeigh, style: _plain),
            ),
        ],
      ),
    );
  }

  // ---- What did you pay for it? --------------------------------------------

  Widget _prices(AppLocalizations l10n) {
    final shown = _shown(ToUsStep.prices);
    final long = _errorFor(shown, const ['text_too_long']);
    return _StepPage(
      step: ToUsStep.prices,
      title: l10n.toUsFormPaidTitle,
      children: [
        Text(l10n.toUsFormPaidWhy, style: _plain),
        const SizedBox(height: AppSpacing.lg),
        for (final id in _contents.electronics) _priceCard(l10n, id, shown),
        const SizedBox(height: AppSpacing.md),
        _errorText(long),
        ..._foot(_afterPrices, said: long),
      ],
    );
  }

  Widget _priceCard(AppLocalizations l10n, String id, Set<String> shown) {
    final inside = _contents.inside;
    final typed = (inside.paid[id] ?? '').trim();
    final currency = inside.currencies[id] ?? 'GNF';
    final count = _contents.countOf(id);
    final error = shown.contains('inside_paid_required') && typed.isEmpty
        ? l10n.insErrPaid
        : shown.contains('inside_paid_invalid') &&
              typed.isNotEmpty &&
              readPaidIn(typed, currency) == null
        ? l10n.toUsFormPaidBad
        : null;
    // A phone, tablet or laptop needs its brand or model (R-XNVZF).
    final noModel =
        shown.contains('inside_model_required') &&
        !insideModelGiven(id, inside.models[id], readPaidIn(typed, currency));
    final paid = _paid.putIfAbsent(
      id,
      () => TextEditingController(text: inside.paid[id] ?? ''),
    );
    return RequestCard(
      key: ValueKey('to-us-price:$id'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              _contentPicture(id),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Text(
                  '$count × ${toUsContentName(l10n, id)}',
                  style: _strong,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: Key('to-us-paid:$id'),
            controller: paid,
            maxLength: 16,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [
              if (currency == 'GNF')
                FilteringTextInputFormatter.allow(RegExp(r'[\d.,\s]'))
              else
                const NumbersOnlyFormatter(),
            ],
            onChanged: (text) => _change(() {
              inside.paid[id] = text;
              inside.currencies[id] ??= 'GNF';
            }),
            decoration: InputDecoration(
              labelText: count > 1
                  ? l10n.toUsFormPaidEach
                  : l10n.toUsFormPaidOne,
              errorText: error,
              errorMaxLines: 3,
              counterText: '',
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Semantics(
            label: l10n.toUsFormCurrency,
            child: SegmentedButton<String>(
              key: Key('to-us-currency:$id'),
              showSelectedIcon: false,
              style: SegmentedButton.styleFrom(minimumSize: const Size(44, 48)),
              segments: const [
                ButtonSegment(value: 'GNF', label: Text('GNF')),
                ButtonSegment(value: 'USD', label: Text('USD (\$)')),
              ],
              selected: {currency},
              onSelectionChanged: (v) =>
                  _change(() => inside.currencies[id] = v.first),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          InsideRealPrice(keyPrefix: 'to-us-cover:$id'),
          const SizedBox(height: AppSpacing.lg),
          InsideConditionButtons(
            value: inside.conditions[id] ?? '',
            keyPrefix: 'to-us-condition:$id',
            showErrors: shown.contains('inside_condition_required'),
            onChanged: (value) => _change(() => inside.conditions[id] = value),
          ),
          const SizedBox(height: AppSpacing.lg),
          if (id == 'phone')
            PhonePicker(
              draft: inside,
              onChanged: () => _change(() {}),
              keyPrefix: 'to-us',
              focusNode: _phoneBrand,
              error: noModel ? l10n.insErrModel : null,
            )
          else
            TextField(
              key: Key('to-us-model:$id'),
              controller: _model.putIfAbsent(
                id,
                () => TextEditingController(text: inside.models[id] ?? ''),
              ),
              maxLength: insideMaxModel,
              onChanged: (text) => _change(() => inside.models[id] = text),
              decoration: InputDecoration(
                labelText: l10n.toUsFormWhichOne,
                counterText: '',
                errorText: noModel ? l10n.insErrModel : null,
                errorMaxLines: 3,
              ),
            ),
        ],
      ),
    );
  }

  // ---- Pick a business (only with several) ----------------------------------

  Widget _logo(ToUsOption option) {
    final plane = _picture(Icons.flight, 26);
    return Container(
      width: 48,
      height: 48,
      clipBehavior: Clip.antiAlias,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.mist,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: option.companyHidden || option.profileImageUrl.isEmpty
          ? plane
          : Image.network(
              option.profileImageUrl,
              width: 48,
              height: 48,
              fit: BoxFit.cover,
              excludeFromSemantics: true,
              errorBuilder: (_, _, _) => plane,
            ),
    );
  }

  static const _money = TextStyle(
    fontSize: 15,
    height: 1.35,
    fontWeight: FontWeight.w700,
    color: AppColors.sage,
  );

  /// The test's link opener, for Call and WhatsApp too.
  Future<bool> Function(Uri uri)? get _phoneOpener {
    final open = widget.onOpenLink;
    return open == null ? null : (uri) => open(uri.toString());
  }

  Widget _business(AppLocalizations l10n) {
    return _StepPage(
      step: ToUsStep.business,
      title: l10n.toUsFormPickBusiness,
      children: [
        _errorText(_banner.isEmpty ? null : _banner),
        for (final row in _rows(_catalog))
          if (_optionOf(row.option.businessId) case final option?)
            _TapCard(
              key: Key('to-us-business:${option.businessId}'),
              active: _draft.businessId == option.businessId,
              leading: _logo(option),
              title: toUsCompany(l10n, option),
              lines: [
                if (_priceOf(l10n, row) case final total when total.isNotEmpty)
                  Text(total, style: _money)
                else
                  Text(l10n.toUsFormPriceComing, style: _plain),
                Text(l10n.toUsFormArrives(option.arrival.city), style: _plain),
                // docs/BUSINESS_NUMBERS.md: a signed-in customer may call
                // or WhatsApp the company before choosing it; a guest is
                // sent no number.
                // docs/LAAWOL_CALLS.md: with calls on, Call free first.
                if (widget.customer != null && !option.companyHidden)
                  BusinessContactActions(
                    keyId: option.businessId,
                    businessId: option.businessId,
                    phone: option.businessPhone,
                    e164: option.businessPhoneE164,
                    businessName: option.businessName,
                    compact: true,
                    calls: LaawolCallSetup(
                      enabled: widget.answer.callsEnabled,
                      source: LaawolCallSource.compare,
                      // The customer is in the origin country: its number
                      // (docs/LAAWOL_CALLS.md "One number per country").
                      countryId: option.origin.id,
                      countryName: localizedCountryNameById(
                        toUsCountryId,
                        'United States',
                        Localizations.localeOf(context),
                      ),
                    ),
                    openLink: _phoneOpener,
                  ),
              ],
              onTap: () {
                AppHaptics.selection();
                _change(() => _draft.businessId = option.businessId);
                _go(ToUsStep.review);
              },
            ),
      ],
    );
  }

  // ---- Last look ------------------------------------------------------------

  Widget _review(AppLocalizations l10n) {
    final option = _chosen;
    if (option == null) {
      return _StepPage(
        step: ToUsStep.review,
        children: [
          RequestBanner(text: l10n.toUsFormPickBusiness),
          RequestPrimaryButton(
            label: l10n.back,
            onTap: () => _go(ToUsStep.business),
          ),
        ],
      );
    }
    final catalog = _catalog;
    final total = _priceOf(
      l10n,
      _rows(
        catalog,
      ).where((r) => r.option.businessId == option.businessId).firstOrNull,
    );
    final wish = toUsWishLine(
      l10n,
      _draft.handoverWish,
      arrivalCity: option.arrival.city,
      receiverPlace: toUsPlaceText(
        _draft.receiverCity,
        toUsStateCode(_draft.receiverState),
      ),
    );
    final weight = toUsWeightLine(l10n, _contents);
    final payer = _draft.payerName;
    final from = option.origin.city.isEmpty ? _originCity : option.origin.city;
    const plain = TextStyle(fontSize: 14.5, height: 1.4, color: AppColors.ink);
    return _StepPage(
      step: ToUsStep.review,
      title: l10n.toUsFormLastLook,
      children: [
        // "When do you need it?" (docs/ARRIVE_BY.md): optional; air only.
        RequestSectionTitle(
          l10n.abWhenTitle,
          leading: const Icon(Icons.event, color: AppColors.cobalt, size: 28),
        ),
        NeededByQuestion(
          value: _draft.neededBy,
          today: dayOnly(shopToday(DateTime.now())),
          mode: 'air',
          onChanged: (v) => setState(() => _draft.neededBy = v),
        ),
        const SizedBox(height: AppSpacing.md),
        RequestCard(
          child: Column(
            children: [
              _ReviewRow(
                first: true,
                picture: _picture(Icons.flight_takeoff, 24),
                label: l10n.toUsFormByPlane,
                strong: ['$from → ${option.arrival.city}'],
              ),
              _ReviewRow(
                picture: _picture(Icons.person_outline, 24),
                label: l10n.toUsFormRole,
                strong: [
                  _draft.startedBy == toUsReceiver
                      ? l10n.toUsFormIamUsa
                      : l10n.toUsFormIamIn(toUsOriginName(l10n, _origin)),
                ],
                onEdit: _editTo(ToUsStep.who),
              ),
              _ReviewRow(
                picture: ToUsFlag(_origin?.callingCountry ?? 'GN', size: 24),
                label: l10n.toUsFormSender,
                strong: [_draft.senderName.trim()],
                lines: [Text(toUsPhone(_draft.senderPhone), style: plain)],
                onEdit: _editTo(ToUsStep.guinea),
              ),
              _ReviewRow(
                picture: const ToUsFlag('US', size: 24),
                label: l10n.toUsFormReceiver,
                strong: [_draft.receiverName.trim()],
                lines: [
                  Text(toUsPhone(_draft.receiverPhone), style: plain),
                  Text(_draft.receiverAddress, style: plain),
                  if (wish.isNotEmpty)
                    Text(
                      wish,
                      key: const Key('to-us-review-wish'),
                      style: plain.copyWith(fontWeight: FontWeight.w700),
                    ),
                ],
                onEdit: _editTo(ToUsStep.usa),
              ),
              _ReviewRow(
                picture: _picture(Icons.payments_outlined, 24),
                label: l10n.toUsFormWhoPays,
                strong: [
                  [
                    _draft.iPay == true
                        ? l10n.toUsFormIPay
                        : l10n.toUsFormOtherPays,
                    if (payer.isNotEmpty) payer,
                  ].join(' · '),
                ],
                lines: [
                  if (_draft.handoverWish == toUsMail)
                    Text(l10n.toUsFormMailingPayer, style: plain),
                ],
                onEdit: _editTo(ToUsStep.pays),
              ),
              _ReviewRow(
                picture: _picture(Icons.inventory_2_outlined, 24),
                label: l10n.toUsFormContents,
                strong: [
                  ..._contents.lines(toUsContentWords(l10n)),
                  for (final item in catalog.items)
                    if ((_draft.items[item.key] ?? 0) > 0)
                      '${_draft.items[item.key]} × ${item.label}',
                ],
                lines: [
                  if (weight.isNotEmpty)
                    Text(
                      weight,
                      key: const Key('to-us-review-weight'),
                      style: plain,
                    ),
                  if (_photos.isNotEmpty)
                    Text(l10n.toUsFormPhotoCount(_photos.length), style: plain),
                ],
                onEdit: _editTo(ToUsStep.items),
              ),
              if (_draft.neededBy != null)
                _ReviewRow(
                  picture: _picture(Icons.event, 24),
                  label: l10n.abNeededByLabel,
                  strong: [fullDate(_draft.neededBy!.date)],
                ),
              _ReviewRow(
                picture: _picture(Icons.storefront_outlined, 24),
                strong: [toUsCompany(l10n, option)],
                lines: [
                  if (total.isEmpty)
                    Text(l10n.toUsFormPriceComing, style: plain)
                  else
                    Text(total, style: _money),
                ],
                onEdit: _several ? _editTo(ToUsStep.business) : null,
              ),
            ],
          ),
        ),
        _errorText(_banner.isEmpty ? null : _banner),
        _Note(l10n.toUsFormNothingPayBusiness),
        RequestPrimaryButton(
          key: const Key('to-us-send'),
          label: l10n.toUsFormSend,
          busy: _sending,
          busyLabel: _photos.any((p) => p.uploading)
              ? l10n.toUsFormUploading
              : l10n.toUsFormSending,
          onTap: _send,
        ),
      ],
    );
  }

  VoidCallback? _editTo(ToUsStep step) => _sending ? null : () => _go(step);
}

/// One answer to "How heavy?": a picture, its name and its kilos, or "I
/// don't know" across the card.
class _WeightChoice extends StatelessWidget {
  const _WeightChoice({
    super.key,
    required this.label,
    required this.active,
    required this.onTap,
    this.icon,
    this.strong = '',
  });

  final String label;
  final bool active;
  final VoidCallback onTap;
  final IconData? icon;
  final String strong;

  @override
  Widget build(BuildContext context) {
    final color = active ? Colors.white : AppColors.cobalt;
    return Semantics(
      button: true,
      selected: active,
      child: PressableScale(
        scale: 0.97,
        onTap: onTap,
        child: Container(
          constraints: BoxConstraints(minHeight: icon == null ? 50 : 104),
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          decoration: BoxDecoration(
            color: active ? AppColors.cobalt : AppColors.paper,
            borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            border: Border.all(
              color: active ? AppColors.cobalt : AppColors.rule,
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 30, color: color),
                const SizedBox(height: 4),
              ],
              Text(
                label,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: icon == null ? 16 : 13.5,
                  height: 1.2,
                  fontWeight: icon == null ? FontWeight.w600 : FontWeight.w500,
                  color: color,
                ),
              ),
              if (strong.isNotEmpty)
                Text(
                  strong,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 17,
                    height: 1.3,
                    fontWeight: FontWeight.w700,
                    color: color,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A line of the last look: a picture, what it is, the answer, Edit.
class _ReviewRow extends StatelessWidget {
  const _ReviewRow({
    required this.picture,
    required this.strong,
    this.label = '',
    this.lines = const [],
    this.onEdit,
    this.first = false,
  });

  final Widget picture;
  final String label;
  final List<String> strong;
  final List<Widget> lines;
  final VoidCallback? onEdit;
  final bool first;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: first
            ? null
            : const Border(top: BorderSide(color: AppColors.hairline)),
      ),
      padding: EdgeInsets.only(
        top: first ? 0 : AppSpacing.md,
        bottom: AppSpacing.md,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 32, child: picture),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (label.isNotEmpty)
                  Text(
                    label,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                    ),
                  ),
                for (final text in strong)
                  Text(
                    text,
                    style: const TextStyle(
                      fontSize: 15.5,
                      height: 1.35,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ...lines,
              ],
            ),
          ),
          if (onEdit != null)
            TextButton(
              onPressed: onEdit,
              style: TextButton.styleFrom(
                minimumSize: const Size(44, 44),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
              ),
              child: Text(AppLocalizations.of(context)!.toUsFormEdit),
            ),
        ],
      ),
    );
  }
}

/// After Send: the code, where to bring the package in Conakry (Maps, Call,
/// and for family in the USA the address to send on WhatsApp). While the
/// company is hidden, only what happens next.
class ToUsRequestSentScreen extends StatelessWidget {
  const ToUsRequestSentScreen({
    super.key,
    required this.submitted,
    required this.option,
    required this.startedBy,
    required this.senderName,
    required this.senderPhone,
    this.service,
    this.onOpenLink,
  });

  final RequestSubmitted submitted;
  final ToUsOption option;
  final String startedBy;
  final String senderName;
  final String senderPhone;
  final PackageRequestService? service;
  final ToUsLinkOpener? onOpenLink;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final hidden = option.companyHidden;
    final receiver = startedBy == toUsReceiver;
    final city = option.origin.city;
    final place = toUsOfficeText(option.dropoff.label, city);
    Future<void> copy() async {
      await Clipboard.setData(ClipboardData(text: submitted.code));
      if (context.mounted) showSuccessSnackBar(context, l10n.toUsFormCopied);
    }

    void share() {
      final text = toUsShareText(
        l10n,
        office: option.dropoff.label,
        address: option.dropoff.address,
        city: city,
        code: submitted.code,
      );
      openToUsLinkOrSay(
        context,
        '${toUsWhatsAppLink(senderPhone, text)}',
        onOpenLink,
      );
    }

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
                size: 56,
                color: AppColors.sage,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                l10n.prqSentTitle,
                key: const Key('request-sent-title'),
                textAlign: TextAlign.center,
                style: _title,
              ),
              const SizedBox(height: 4),
              Text(
                toUsCompany(l10n, option),
                key: const Key('request-sent-to'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 16, color: AppColors.muted),
              ),
              const SizedBox(height: AppSpacing.lg),
              RequestCard(
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(l10n.prqSentCode, style: _plain),
                          SelectableText(
                            submitted.code,
                            key: const Key('request-sent-code'),
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.2,
                              color: AppColors.cobaltDeep,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      key: const Key('to-us-copy-code'),
                      tooltip: l10n.toUsFormCopyCode,
                      onPressed: copy,
                      icon: const Icon(Icons.copy, color: AppColors.cobalt),
                    ),
                  ],
                ),
              ),
              if (hidden)
                RequestCard(
                  key: const Key('to-us-next'),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l10n.toUsFormNext, style: _strong),
                      for (final (icon, text) in [
                        (Icons.payments_outlined, l10n.toUsFormNext1),
                        (Icons.check, l10n.toUsFormNext2),
                        (Icons.place_outlined, l10n.toUsFormNext3),
                      ])
                        Padding(
                          padding: const EdgeInsets.only(top: AppSpacing.md),
                          child: Row(
                            children: [
                              _picture(icon, 26),
                              const SizedBox(width: AppSpacing.md),
                              Expanded(
                                child: Text(
                                  text,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    height: 1.35,
                                    color: AppColors.ink,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                )
              else ...[
                ToUsOfficeCard(
                  title: receiver
                      ? l10n.toUsFormTellSender(senderName, place)
                      : l10n.toUsFormBringIt(place),
                  dropoff: option.dropoff,
                  originCity: city,
                  onOpenLink: onOpenLink,
                ),
                if (receiver)
                  Padding(
                    padding: const EdgeInsets.only(top: AppSpacing.sm),
                    child: ToUsLinkButton(
                      key: const Key('to-us-share'),
                      primary: true,
                      icon: Icons.chat_outlined,
                      label: l10n.toUsFormShare,
                      onTap: share,
                    ),
                  ),
              ],
              _Note(l10n.toUsFormPayBusiness, icon: Icons.payments_outlined),
              ToUsLinkButton(
                key: const Key('request-see-request'),
                primary: hidden || !receiver,
                icon: Icons.arrow_forward,
                label: l10n.prqSeeRequest,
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
