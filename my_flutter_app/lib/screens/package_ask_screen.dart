import 'dart:async';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart' show ImageSource;

import '../l10n/app_localizations.dart';
import '../data/country_catalog.dart' show localizedCountryNameById;
import '../services/arrive_by.dart';
import '../services/business_phone.dart';
import '../services/eastern_clock.dart' show easternWall, shopToday;
import '../services/laawol_handles.dart';
import '../services/laawol_calls.dart' show LaawolCallSetup, LaawolCallSource;
import '../services/package_asks.dart';
import '../services/package_bargain.dart';
import '../services/package_per_kg.dart' show perKgMoney;
import '../services/package_cars.dart';
import '../services/package_request_compare.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/business_phone_widgets.dart';
import '../widgets/day_picker.dart';
import '../widgets/handled_countdown.dart';
import '../widgets/handled_result_card.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_ask_widgets.dart';
import '../widgets/package_bargain_widgets.dart';
import '../widgets/package_request_compare_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../services/page_videos.dart' show PageVideoIds;
import '../widgets/page_video.dart';
import '../widgets/per_kg_widgets.dart';
import '../widgets/price_clarity.dart';
import '../widgets/request_car_card.dart' show RequestCarsList;
import 'package_request_detail_screen.dart';
import 'request_messages_screen.dart';
import 'package_request_form_screen.dart';

/// What `/package-ask` carries: the ask by its link token.
class PackageAskArguments {
  const PackageAskArguments({required this.token});

  final String token;
}

/// Refusals after which the page's own data is out of date: the sheet
/// closes and the page reads the ask again, which shows what is true now.
const _staleChooseReasons = <String>[
  'ask_not_found',
  'ask_closed',
  'ask_offer_unavailable',
  'ask_switch_closed',
  'ask_paid',
  'estimate_changed',
];

// ---------------------------------------------------------------------------
// After Send: who was asked.
// ---------------------------------------------------------------------------

/// A business the customer asked, with the price its list gave at once.
class AskSentBusiness {
  const AskSentBusiness({
    required this.businessId,
    required this.name,
    this.listPriceCents,
  });

  final String businessId;
  final String name;

  /// What its price list gave the customer's items, or null when it will
  /// send a price.
  final int? listPriceCents;
}

/// "Sent to 4 businesses": who was asked, what already arrived and where
/// the prices will show (docs/ASK_BUSINESSES.md §8.3).
class PackageAskSentScreen extends StatelessWidget {
  const PackageAskSentScreen({
    super.key,
    required this.submitted,
    required this.asked,
    this.service,
    this.clock = DateTime.now,
    this.cars = const [],
    this.photoLater = false,
    this.photoPicker = pickRequestPhoto,
  });

  /// "Send now, add the photo later" was chosen: offer to add it here.
  final bool photoLater;

  /// The camera or the library; tests set it.
  final RequestPhotoPicker photoPicker;

  /// One line per car sent ("2015 Toyota Camry · Runs: Yes").
  final List<String> cars;

  final AskSubmitted submitted;
  final List<AskSentBusiness> asked;
  final PackageRequestService? service;
  final DateTime Function() clock;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final skipped = {for (final s in submitted.skipped) s.businessId};
    final shown = [
      for (final b in asked)
        if (!skipped.contains(b.businessId)) b,
    ];
    final answerBy = submitted.answerBy;
    // Who was asked is not said, nor how many (docs/HIDE_BUSINESS_NAMES.md):
    // only whether a price is in, and the lowest one.
    final hidden = submitted.namesHidden;
    final priced = submitted.pricedCount > 0;
    final lowest = submitted.lowestCents;
    final endsAt = submitted.endsAt;
    // The phone may not know a price the server used (barrel prices hidden,
    // docs/HIDE_BARREL_PRICES.md): never "Waiting" under "2 have a price".
    final knownPrices = shown.where((b) => b.listPriceCents != null).length;
    final allPriced = submitted.pricedCount >= shown.length;
    final unknownPriced = submitted.pricedCount > knownPrices;
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: SafeArea(
        child: ListView(
          key: const Key('ask-sent'),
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
              l10n.askSentTitle,
              key: const Key('ask-sent-title'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 22,
                height: 1.3,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              hidden && !priced ? l10n.hbnAsking : l10n.askSentSub,
              key: const Key('ask-sent-sub'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 14,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
            if (cars.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.md),
              RequestCarsList(lines: cars, title: l10n.odrCarsHeading),
            ],
            if (photoLater) ...[
              const SizedBox(height: AppSpacing.md),
              AskPhotoLaterCard(
                token: submitted.token,
                service: service,
                photoPicker: photoPicker,
              ),
            ],
            RequestSectionTitle(l10n.askSentPricesSoFar),
            RequestCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    !hidden
                        ? l10n.pfcAskPriced(submitted.pricedCount)
                        : priced && lowest != null
                        ? l10n.hbnFirstPrice(formatRequestCents(lowest))
                        : l10n.hbnNoPriceYet,
                    key: const Key('ask-sent-priced'),
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                  if (shown.isNotEmpty) const SizedBox(height: AppSpacing.sm),
                  for (final b in shown)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  b.name,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.ink,
                                  ),
                                ),
                                Text(
                                  b.listPriceCents == null
                                      ? l10n.askSentAskedNow
                                      : l10n.askSentFromList,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    color: AppColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Text(
                            b.listPriceCents != null
                                ? formatRequestCents(b.listPriceCents!)
                                : allPriced
                                ? l10n.askSentPriceIn
                                : unknownPriced
                                ? ''
                                : l10n.askSentWaiting,
                            key: Key('ask-sent-row:${b.businessId}'),
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: b.listPriceCents == null && !allPriced
                                  ? AppColors.muted
                                  : AppColors.cobaltDeep,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            if (!hidden && submitted.skipped.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Text(
                  l10n.askSentLeftOut,
                  key: const Key('ask-sent-left-out'),
                  style: const TextStyle(fontSize: 13, color: AppColors.muted),
                ),
              ),
            if (!hidden && answerBy != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.md),
                child: Text(
                  l10n.askSentUntil(askMomentText(answerBy, locale)),
                  key: const Key('ask-sent-until'),
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.ink,
                  ),
                ),
              ),
            if (hidden && priced && endsAt != null)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.md),
                child: Text(
                  askChooseUntilText(l10n, endsAt, locale),
                  key: const Key('ask-sent-choose-until'),
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.ink,
                  ),
                ),
              ),
            const SizedBox(height: AppSpacing.lg),
            RequestPrimaryButton(
              key: const Key('ask-see-prices'),
              label: l10n.askSeePrices,
              onTap: () => Navigator.of(context).pushReplacement(
                MaterialPageRoute<void>(
                  builder: (_) => PackageAskScreen(
                    token: submitted.token,
                    service: service,
                    clock: clock,
                    photoPicker: photoPicker,
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.askSentClose,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
            TextButton(
              key: const Key('ask-sent-done'),
              onPressed: () => Navigator.of(context).maybePop(),
              child: Text(l10n.done),
            ),
          ],
        ),
      ),
    );
  }
}

/// After "Send now, add the photo later" on a request sent to several
/// businesses: the customer adds the photo here, once, and every business
/// asked gets it (`addPackageRequestPhotoByToken {askToken}`). The link
/// token is the capability, so no sign-in is needed.
class AskPhotoLaterCard extends StatefulWidget {
  const AskPhotoLaterCard({
    super.key,
    required this.token,
    this.service,
    this.photoPicker = pickRequestPhoto,
    this.onSent,
  });

  final String token;
  final PackageRequestService? service;
  final RequestPhotoPicker photoPicker;

  /// The photo arrived: the page reads the ask again.
  final VoidCallback? onSent;

  @override
  State<AskPhotoLaterCard> createState() => _AskPhotoLaterCardState();
}

class _AskPhotoLaterCardState extends State<AskPhotoLaterCard> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();

  bool _busy = false;
  bool _sent = false;
  String _error = '';

  Future<void> _add() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final source = await pickLotOption<ImageSource>(
      context,
      title: l10n.pfcPhotoLaterButton,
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
      AppHaptics.refuse();
      setState(
        () => _error = problem == 'photo_too_large'
            ? l10n.prqPhotoTooLarge
            : l10n.prqPhotoNotImage,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    // Never leaves a spinner behind: a call that does not answer is a
    // failure the customer can try again.
    try {
      await _service
          .addAskPhoto(askToken: widget.token, bytes: picked.bytes)
          .timeout(
            const Duration(seconds: 75),
            onTimeout: () => throw const RequestFailure(
              RequestRefusal(code: 'deadline-exceeded'),
            ),
          );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() => _sent = true);
      widget.onSent?.call();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return RequestCard(
      key: const Key('ask-photo-later'),
      color: AppColors.mist,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(
                _sent
                    ? Icons.check_circle_outline
                    : Icons.photo_camera_outlined,
                size: 22,
                color: _sent ? AppColors.sage : AppColors.cobaltDeep,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  _sent ? l10n.pfcAskPhotoSent : l10n.pfcPhotoLaterTitle,
                  key: Key(
                    _sent ? 'ask-photo-later-sent' : 'ask-photo-later-title',
                  ),
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ],
          ),
          if (!_sent) ...[
            const SizedBox(height: 4),
            Text(
              l10n.pfcAskPhotoLaterBody,
              style: const TextStyle(
                fontSize: 14,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
            if (_error.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm),
                child: Text(
                  _error,
                  key: const Key('ask-photo-later-error'),
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.4,
                    color: AppColors.errorRed,
                  ),
                ),
              ),
            const SizedBox(height: AppSpacing.md),
            RequestPrimaryButton(
              key: const Key('ask-photo-later-add'),
              label: l10n.pfcPhotoLaterButton,
              busy: _busy,
              busyLabel: l10n.prqPhotoSending,
              onTap: _busy ? null : _add,
            ),
          ],
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// The ask page.
// ---------------------------------------------------------------------------

/// "Your prices" (docs/ASK_BUSINESSES.md §8.4-8.6): one card per business
/// with its price, a Choose button, the business's questions; then what the
/// customer chose and how to change it; or why the prices ended and Ask
/// again. Reads the ask by its link token, which is the capability, so no
/// sign-in is needed. Reads again every 30 seconds while it is open, on
/// resume and on a pull down.
class PackageAskScreen extends StatefulWidget {
  const PackageAskScreen({
    super.key,
    required this.token,
    this.service,
    this.clock = DateTime.now,
    this.photoPicker = pickRequestPhoto,
    this.openLink,
    this.signIn,
  });

  final String token;
  final PackageRequestService? service;

  /// Opens Call / WhatsApp outside the app; tests set it.
  final Future<bool> Function(Uri uri)? openLink;

  /// The app's sign-in, which comes back to this page; tests set it.
  final Future<void> Function(BuildContext context)? signIn;

  /// Now; tests set it.
  final DateTime Function() clock;

  /// The camera or the library; tests set it.
  final RequestPhotoPicker photoPicker;

  @override
  State<PackageAskScreen> createState() => _PackageAskScreenState();
}

class _PackageAskScreenState extends State<PackageAskScreen>
    with WidgetsBindingObserver {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();

  PackageAsk? _ask;
  Object? _error;
  bool _loading = true;
  String _sort = 'price';

  /// '' or the action running: `cancel`, `again`, `answer:<question id>`.
  String _busy = '';

  /// "Choose another business" was tapped on a chosen ask.
  bool _switching = false;

  /// "See the other prices" was tapped on Laawol's result.
  bool _showOthers = false;

  /// "Sign in to see their phone number" was tapped: the sign-in is open.
  bool _signingIn = false;

  /// The photo promised "later" was added on this page: its "sent" line
  /// stays after the ask is read again.
  bool _photoSent = false;
  int _ticket = 0;
  Timer? _refresh;
  Timer? _safety;
  final Map<String, TextEditingController> _answers = {};

  /// The page's own scroll: a new state starts at its top, and the other
  /// businesses are brought into view when the customer asks to switch.
  final ScrollController _scroll = ScrollController();
  final GlobalKey _switchListKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // A call that never answers is a spinner that never stops.
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && _loading) {
        setState(() {
          _loading = false;
          _error ??= const RequestFailure(RequestRefusal(code: 'unavailable'));
        });
      }
    });
    _refresh = Timer.periodic(askRefreshEvery, (_) {
      if (mounted && _busy.isEmpty && _wantsRefresh) unawaited(_fetch());
    });
    unawaited(_fetch());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _refresh?.cancel();
    _safety?.cancel();
    for (final c in _answers.values) {
      c.dispose();
    }
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) unawaited(_fetch());
  }

  /// Only a page that can still change is read on a timer.
  bool get _wantsRefresh {
    final ask = _ask;
    if (ask == null) return true;
    return ask.isOpen || (ask.isChosen && ask.canSwitch);
  }

  Future<void> _fetch({bool manual = false}) async {
    final ticket = ++_ticket;
    try {
      final ask = await _service
          .getAskByToken(widget.token)
          .timeout(const Duration(seconds: 25));
      if (!mounted || ticket != _ticket) return;
      _safety?.cancel();
      final before = _ask;
      setState(() {
        _ask = ask;
        _error = null;
        _loading = false;
      });
      // "You chose ..." is read from its top, wherever the customer had
      // scrolled to when they chose or switched.
      if (askHeadlineChanged(before, ask)) _scrollToTop();
    } catch (error) {
      if (!mounted || ticket != _ticket) return;
      _safety?.cancel();
      if (_ask == null) {
        setState(() {
          _error = error is TimeoutException
              ? const RequestFailure(RequestRefusal(code: 'unavailable'))
              : error;
          _loading = false;
        });
      } else if (manual) {
        showErrorSnackBar(
          context,
          requestErrorText(AppLocalizations.of(context)!, error),
        );
      }
    }
  }

  Future<void> _retry() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    await _fetch();
  }

  TextEditingController _answerField(String questionId) =>
      _answers[questionId] ??= TextEditingController();

  void _scrollToTop() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      _scroll.jumpTo(0);
    });
  }

  /// Opens or closes the other businesses' prices; opened, they are brought
  /// into view so the tap is seen to do something.
  void _toggleSwitching() {
    setState(() => _switching = !_switching);
    if (!_switching) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = _switchListKey.currentContext;
      if (!mounted || target == null) return;
      Scrollable.ensureVisible(
        target,
        alignment: 0.05,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Actions.
  // -------------------------------------------------------------------------

  /// A guest's "Sign in" beside a price (docs/BUSINESS_NUMBERS.md): the
  /// app's own sign-in, back here, then the page is read again on the
  /// account, which brings the companies' numbers.
  Future<void> _signIn() async {
    if (_signingIn) return;
    setState(() => _signingIn = true);
    try {
      final signIn = widget.signIn;
      if (signIn != null) {
        await signIn(context);
      } else {
        await Navigator.of(
          context,
        ).pushNamed('/login', arguments: const {'returnToPrevious': true});
      }
    } finally {
      if (mounted) setState(() => _signingIn = false);
    }
    if (mounted) await _fetch();
  }

  /// Calls through Laawol on this page (docs/LAAWOL_CALLS.md): on only
  /// when the server says so for this signed-in owner.
  LaawolCallSetup _calls(PackageAsk ask, String source) => LaawolCallSetup(
    enabled: ask.callsEnabled,
    source: source,
    askToken: widget.token,
    countryName: ask.destinationName.isEmpty
        ? ''
        : localizedCountryNameById(
            ask.destinationId,
            ask.destinationName,
            Localizations.localeOf(context),
          ),
  );

  Future<void> _choose(AskOffer offer) async {
    final l10n = AppLocalizations.of(context)!;
    final ask = _ask;
    if (_busy.isNotEmpty || ask == null) return;
    final outcome = await showLotSheet<Object?>(
      context,
      _ChooseWhenSheet(
        ask: ask,
        offer: offer,
        service: _service,
        clock: widget.clock,
      ),
    );
    if (outcome == null || !mounted) return;
    if (outcome is RequestFailure) {
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, outcome.refusal));
    } else if (outcome is AskChosenResult) {
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        outcome.switched ? l10n.askSwitched : l10n.askChosenDone,
      );
      setState(() => _switching = false);
    }
    await _fetch();
  }

  /// "Ask for a better price" (docs/ASK_DISCOUNT.md): one business, once.
  Future<void> _talk(AskOffer offer) async {
    final ask = _ask;
    if (ask == null) return;
    final chosen = ask.chosen;
    await openRequestMessages(
      context,
      requestId: offer.requestId,
      asCustomer: true,
      businessName: askOfferName(AppLocalizations.of(context)!, offer),
      token: widget.token,
      askId: ask.id,
      // Before choosing this business it has no number.
      phoneHidden: chosen?.requestId != offer.requestId,
      chosenBusinessName: chosen != null && chosen.requestId != offer.requestId
          ? chosen.businessName
          : '',
      service: _service,
    );
    if (mounted) await _fetch();
  }

  Future<void> _askBetter(AskOffer offer) async {
    final l10n = AppLocalizations.of(context)!;
    final ask = _ask;
    final total = offer.totalCents;
    if (_busy.isNotEmpty || ask == null || total == null) return;
    // The sheet sends the price itself and stays open on a refusal.
    final sent = await showBargainAskSheet(
      context,
      totalCents: total,
      businessName: offer.businessName,
      submit: (cents) async {
        try {
          await _service.askBetterPrice(
            askBetterPricePayload(
              requestId: offer.requestId,
              cents: cents,
              token: widget.token,
              askId: ask.id,
            ),
          );
        } on RequestFailure {
          AppHaptics.refuse();
          rethrow;
        }
      },
    );
    if (!mounted) return;
    if (sent == true) {
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.brgSentDone);
    }
    await _fetch();
  }

  Future<void> _cancel() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    // The busy flag stays off while the question is open: a spinner under a
    // dialog never lets a widget test settle.
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.askCancelTitle),
        content: Text(l10n.askCancelMessage),
        actions: [
          TextButton(
            key: const Key('ask-cancel-keep'),
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.askCancelKeep),
          ),
          FilledButton(
            key: const Key('ask-cancel-confirm'),
            style: FilledButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.askCancelConfirm),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _busy = 'cancel');
    try {
      await _service.cancelAsk(widget.token);
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.askCancelled);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
    if (mounted) await _fetch();
  }

  Future<void> _askAgain() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    setState(() => _busy = 'again');
    try {
      final sent = await _service.askAgain(widget.token);
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.askAgainDone);
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => PackageAskScreen(
            token: sent.token,
            service: _service,
            clock: widget.clock,
          ),
        ),
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _sendAnswer(AskOffer offer, AskQuestion question) async {
    final l10n = AppLocalizations.of(context)!;
    final field = _answerField(question.id);
    final key = 'answer:${question.id}';
    if (_busy.isNotEmpty) return;
    final problem = askAnswerProblem(field.text);
    if (problem != null) {
      AppHaptics.refuse();
      showErrorSnackBar(
        context,
        requestReasonText(l10n, problem) ?? l10n.prqErrGeneric,
      );
      return;
    }
    setState(() => _busy = key);
    try {
      await _service.answerQuestion(
        answerQuestionPayload(
          token: widget.token,
          requestId: offer.requestId,
          questionId: question.id,
          text: field.text,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      field.clear();
      showSuccessSnackBar(context, l10n.askAnswerSent);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
    if (mounted) await _fetch();
  }

  /// The photo a question about one item asked for: it lands on that item
  /// for every business still asked (docs/REQUEST_FIXES.md §1).
  Future<void> _sendQuestionPhoto(AskOffer offer, AskQuestion question) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty) return;
    final source = await pickLotOption<ImageSource>(
      context,
      title: l10n.rfxAddPhoto,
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
      AppHaptics.refuse();
      showErrorSnackBar(
        context,
        problem == 'photo_too_large'
            ? l10n.prqPhotoTooLarge
            : l10n.prqPhotoNotImage,
      );
      return;
    }
    setState(() => _busy = 'photo:${question.id}');
    // Never leaves a spinner behind: a call that does not answer is a
    // failure the customer can try again.
    try {
      await _service
          .addAskPhoto(
            askToken: widget.token,
            bytes: picked.bytes,
            requestId: offer.requestId,
            pieceId: question.pieceId,
          )
          .timeout(
            const Duration(seconds: 75),
            onTimeout: () => throw const RequestFailure(
              RequestRefusal(code: 'deadline-exceeded'),
            ),
          );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.rfxPhotoSentThanks);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
    if (mounted) await _fetch();
  }

  void _openChosenRequest(AskChosen chosen) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PackageRequestDetailScreen(
          requestId: chosen.requestId,
          token: chosen.token,
          service: _service,
        ),
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Build.
  // -------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ask = _ask;
    Widget body;
    if (_loading && ask == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (ask == null) {
      body = Center(
        child: RequestLoadFailed(
          message: requestErrorText(l10n, _error ?? 'unknown'),
          onRetry: _retry,
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: () => _fetch(manual: true),
        child: ListView(
          key: const Key('ask-page'),
          controller: _scroll,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            48,
          ),
          children: [
            // "How this page works" (docs/PAGE_VIDEOS.md): the prices page,
            // which explains comparing: not on Laawol's one price.
            if (ask.handling == null)
              const PageVideoButton(
                pageId: PageVideoIds.prices,
                padding: EdgeInsets.only(bottom: AppSpacing.md),
              ),
            ...switch (ask.status) {
              AskStatus.open =>
                ask.handling == null
                    ? _openView(l10n, ask)
                    : _handledView(l10n, ask, ask.handling!),
              AskStatus.chosen => _chosenView(l10n, ask),
              AskStatus.ended || AskStatus.cancelled => _endedView(l10n, ask),
            },
          ],
        ),
      );
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(
            title: ask?.handling != null ? l10n.lhYourPrice : l10n.askPageTitle,
            subtitle: ask != null && ask.destinationName.isNotEmpty
                ? localizedCountryNameById(
                    ask.destinationId,
                    ask.destinationName,
                    Localizations.localeOf(context),
                  )
                : null,
          ),
          Expanded(child: body),
        ],
      ),
    );
  }

  String _piecesText(AppLocalizations l10n, PackageAsk ask) =>
      requestPiecesSummary(
        l10n,
        countPieceKinds(ask.pieces.map((p) => p.kind)),
      );

  // -------------------------------------------------------------------------
  // Waiting for prices, and choosing.
  // -------------------------------------------------------------------------

  List<Widget> _openView(AppLocalizations l10n, PackageAsk ask) {
    final locale = dateLocaleOf(context);
    final left = ask.timeLeft(widget.clock());
    final parts = askTimeParts(left);
    final timeText = left == Duration.zero
        ? l10n.askTimeUp
        : parts.hours > 0
        ? l10n.askTimeLeftHours(parts.hours, parts.minutes)
        : l10n.askTimeLeftMinutes(parts.minutes);
    final offers = sortOffers(ask.offers, sort: _sort);
    final highlights = AskHighlights.of(ask.offers);
    // Names hidden (docs/HIDE_BUSINESS_NAMES.md): what to do next instead of
    // how many answered; no deadline while there is nothing to choose.
    final stillAsking = ask.stillAsking;
    return [
      Text(
        !ask.namesHidden
            ? l10n.askAnswered(ask.answeredCount)
            : stillAsking
            ? l10n.hbnAsking
            : l10n.hbnChoosePrice,
        key: const Key('ask-answered'),
        style: const TextStyle(
          fontSize: 17,
          height: 1.3,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
      ),
      const SizedBox(height: 2),
      Text(
        l10n.askPageSummary(
          _piecesText(l10n, ask),
          localizedCountryNameById(
            ask.destinationId,
            ask.destinationName,
            Localizations.localeOf(context),
          ),
        ),
        key: const Key('ask-summary'),
        style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
      ),
      for (final piece in ask.pieces)
        if (piece.car case final car?)
          Text(
            carSummaryLine(car, carWords(l10n)),
            key: Key('ask-car:${piece.id}'),
            style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
          ),
      if (!stillAsking) ...[
        if (ask.endsAt != null)
          Text(
            ask.namesHidden
                ? askChooseUntilText(l10n, ask.endsAt!, locale)
                : l10n.askHeldUntil(askMomentText(ask.endsAt!, locale)),
            key: const Key('ask-held-until'),
            style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
          ),
        const SizedBox(height: AppSpacing.sm),
        Align(
          alignment: Alignment.centerLeft,
          child: RequestBadge(
            key: const Key('ask-time-left'),
            icon: Icons.schedule,
            label: timeText,
            color: left == Duration.zero ? AppColors.errorRed : AppColors.warn,
          ),
        ),
      ],
      if (ask.photoAskOpen || _photoSent) ...[
        const SizedBox(height: AppSpacing.md),
        AskPhotoLaterCard(
          token: widget.token,
          service: _service,
          photoPicker: widget.photoPicker,
          onSent: () {
            setState(() => _photoSent = true);
            unawaited(_fetch());
          },
        ),
      ],
      if (ask.priced.length > 1) ..._sortChips(l10n),
      const SizedBox(height: AppSpacing.md),
      // docs/PRICE_PER_KG.md: said once above the prices per kg.
      if (ask.priced.where((o) => o.perKg != null).firstOrNull
          case final AskOffer kg)
        PerKgWeighNote(known: kg.perKg!.weightKnown),
      for (final offer in offers) _offerCard(ask, offer, highlights, locale),
      if (!stillAsking) ...[
        const SizedBox(height: AppSpacing.sm),
        Text(
          l10n.askFooter,
          key: const Key('ask-footer'),
          style: const TextStyle(
            fontSize: 12.5,
            height: 1.4,
            color: AppColors.muted,
          ),
        ),
      ],
      if (ask.canCancel) _cancelButton(l10n),
    ];
  }

  Widget _cancelButton(AppLocalizations l10n) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.md),
    child: TextButton(
      key: const Key('ask-cancel'),
      style: TextButton.styleFrom(foregroundColor: AppColors.errorRed),
      onPressed: _busy.isEmpty ? _cancel : null,
      child: _busy == 'cancel'
          ? const SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : Text(l10n.askCancel),
    ),
  );

  Widget _offerCard(
    PackageAsk ask,
    AskOffer offer,
    AskHighlights highlights,
    String locale,
  ) => AskOfferCard(
    key: ValueKey('ask-offer:${offer.requestId}'),
    offer: offer,
    highlights: highlights,
    collect: ask.isCollect,
    neededBy: ask.neededBy,
    locale: locale,
    canChoose: ask.canChoose,
    phonesNeedSignIn: ask.phonesNeedSignIn,
    callsOn: ask.callsOn,
    calls: _calls(ask, LaawolCallSource.offer),
    onSignIn: _signingIn ? null : _signIn,
    openLink: widget.openLink,
    busy: _busy,
    answerField: _answerField,
    onChoose: () => _choose(offer),
    onAnswer: (q) => _sendAnswer(offer, q),
    onQuestionPhoto: (q) => _sendQuestionPhoto(offer, q),
    onBargain: () => _askBetter(offer),
    onTalk: () => _talk(offer),
  );

  // -------------------------------------------------------------------------
  // Laawol collects the prices (docs/LAAWOL_HANDLES.md §6): a countdown,
  // then one price.
  // -------------------------------------------------------------------------

  List<Widget> _handledView(
    AppLocalizations l10n,
    PackageAsk ask,
    HandledAskView view,
  ) {
    final locale = dateLocaleOf(context);
    final highlights = AskHighlights.of(ask.offers);
    final result = view.result;
    final chosen = view.phase == HandledPhase.result && result != null
        ? ask.offerOf(result.requestId)
        : null;
    final others = [
      for (final o in sortOffers(ask.offers))
        if (o.hasPrice && o.requestId != chosen?.requestId) o,
    ];
    return [
      if (chosen == null)
        HandledWaitingView(
          view: view,
          skew: ask.skew,
          clock: widget.clock,
          openLink: widget.openLink,
          askToken: widget.token,
          callsEnabled: ask.callsEnabled,
          onOver: () => unawaited(_fetch()),
        )
      else ...[
        const SizedBox(height: AppSpacing.md),
        HandledResultCard(
          offer: chosen,
          tag: result!.tag,
          neededBy: ask.neededBy,
          onAccept: ask.canChoose && chosen.choosable && _busy.isEmpty
              ? () => _choose(chosen)
              : null,
        ),
      ],
      if (ask.photoAskOpen || _photoSent) ...[
        AskPhotoLaterCard(
          token: widget.token,
          service: _service,
          photoPicker: widget.photoPicker,
          onSent: () {
            setState(() => _photoSent = true);
            unawaited(_fetch());
          },
        ),
      ],
      // A company that asked something still needs its answer.
      if (chosen == null)
        for (final o in ask.offers)
          if (o.openQuestion != null) _offerCard(ask, o, highlights, locale),
      if (chosen != null) ...[
        if (chosen.openQuestion != null)
          _offerCard(ask, chosen, highlights, locale),
        if (others.isNotEmpty)
          Center(
            child: TextButton(
              key: const Key('handled-others'),
              onPressed: () => setState(() => _showOthers = !_showOthers),
              child: Text(
                _showOthers
                    ? l10n.lhHideOthers
                    : l10n.lhSeeOthers(others.length),
              ),
            ),
          ),
        if (_showOthers)
          for (final o in others) _offerCard(ask, o, highlights, locale),
      ],
      if (ask.canCancel) _cancelButton(l10n),
    ];
  }

  List<Widget> _sortChips(AppLocalizations l10n) => [
    const SizedBox(height: AppSpacing.md),
    Wrap(
      spacing: AppSpacing.sm,
      runSpacing: AppSpacing.sm,
      children: [
        for (final (sort, label) in [
          ('price', l10n.askSortPrice),
          ('soonest', l10n.askSortSoonest),
          ('rating', l10n.askSortRating),
        ])
          RequestPill(
            key: Key('ask-sort:$sort'),
            label: label,
            selected: _sort == sort,
            onTap: () => setState(() => _sort = sort),
          ),
      ],
    ),
  ];

  // -------------------------------------------------------------------------
  // Chosen.
  // -------------------------------------------------------------------------

  List<Widget> _chosenView(AppLocalizations l10n, PackageAsk ask) {
    final locale = dateLocaleOf(context);
    final chosen = ask.chosen;
    if (chosen == null) return _openView(l10n, ask);
    final when = askDayWindowText(l10n, chosen.day, chosen.window, locale);
    final where = ask.isCollect
        ? ask.pickupAddress
        : [
            chosen.locationLabel,
            chosen.locationAddress,
          ].where((s) => s.isNotEmpty).join(', ');
    final steps = [
      (l10n.askNext1Title(chosen.businessName), l10n.askNext1Body),
      (l10n.askNext2Title, l10n.askNext2Body),
      (l10n.askNext3Title, l10n.askNext3Body(chosen.businessName)),
    ];
    return [
      const SizedBox(height: AppSpacing.md),
      const Icon(Icons.check_circle_outline, size: 44, color: AppColors.sage),
      const SizedBox(height: AppSpacing.sm),
      Text(
        l10n.askChosenTitle(chosen.businessName),
        key: const Key('ask-chosen-title'),
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 22,
          height: 1.3,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
      ),
      if (chosen.day.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            ask.isCollect
                ? l10n.askChosenPickup(when, where)
                : l10n.askChosenBring(when, where),
            key: const Key('ask-chosen-when'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
        ),
      const SizedBox(height: AppSpacing.lg),
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    chosen.perKg != null && !chosen.perKg!.weightKnown
                        ? l10n.kgPriceLabel
                        : l10n.askTotal,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Text(
                  perKgOrMoney(
                    l10n,
                    chosen.perKg,
                    chosen.totalCents ?? 0,
                    locale,
                  ),
                  key: const Key('ask-chosen-total'),
                  textAlign: TextAlign.end,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: AppColors.cobaltDeep,
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.prqSentCode,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                    ),
                  ),
                ),
                SelectableText(
                  ask.chosenCode,
                  key: const Key('ask-chosen-code'),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1.2,
                    color: AppColors.ink,
                  ),
                ),
              ],
            ),
            // Call or WhatsApp the chosen company (docs/BUSINESS_NUMBERS.md);
            // Call free first while calls are on (docs/LAAWOL_CALLS.md).
            BusinessContactActions(
              keyId: 'chosen',
              businessId: chosen.businessId,
              phone: chosen.businessPhone,
              e164: chosen.businessPhoneE164,
              businessName: chosen.businessName,
              calls: _calls(ask, LaawolCallSource.chosen),
              openLink: widget.openLink,
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              ask.isCollect ? l10n.pfcPaymentNote : l10n.pfcPaymentNote,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ],
        ),
      ),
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
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      steps[i].$1,
                      key: Key('ask-next:$i'),
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppColors.ink,
                      ),
                    ),
                    Text(
                      steps[i].$2,
                      style: const TextStyle(
                        fontSize: 13,
                        height: 1.35,
                        color: AppColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      RequestPrimaryButton(
        key: const Key('ask-see-request'),
        label: l10n.askSeeRequest,
        onTap: chosen.token.isEmpty ? null : () => _openChosenRequest(chosen),
      ),
      if (ask.canSwitch) ...[
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton(
          key: const Key('ask-switch'),
          onPressed: _busy.isEmpty ? _toggleSwitching : null,
          child: Text(l10n.askSwitch),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            l10n.askSwitchHint(chosen.businessName),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 12.5,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
        ),
        if (_switching) ...[
          SizedBox(key: _switchListKey, height: AppSpacing.md),
          for (final offer in sortOffers(
            ask.offers.where((o) => o.requestId != chosen.requestId),
            sort: _sort,
          ))
            AskOfferCard(
              key: ValueKey('ask-offer:${offer.requestId}'),
              offer: offer,
              highlights: AskHighlights.of(ask.offers),
              collect: ask.isCollect,
              neededBy: ask.neededBy,
              locale: locale,
              canChoose: ask.canSwitch,
              phonesNeedSignIn: ask.phonesNeedSignIn,
              callsOn: ask.callsOn,
              calls: _calls(ask, LaawolCallSource.offer),
              onSignIn: _signingIn ? null : _signIn,
              openLink: widget.openLink,
              busy: _busy,
              answerField: _answerField,
              onChoose: () => _choose(offer),
              onAnswer: (q) => _sendAnswer(offer, q),
              onQuestionPhoto: (q) => _sendQuestionPhoto(offer, q),
              onBargain: () => _askBetter(offer),
              onTalk: () => _talk(offer),
            ),
        ],
      ],
    ];
  }

  // -------------------------------------------------------------------------
  // Ended.
  // -------------------------------------------------------------------------

  List<Widget> _endedView(AppLocalizations l10n, PackageAsk ask) {
    final locale = dateLocaleOf(context);
    final cancelled = ask.status == AskStatus.cancelled;
    final title = cancelled
        ? l10n.askCancelledTitle
        : ask.noPrices
        ? l10n.askNoPricesTitle
        : l10n.askEndedTitle;
    final body = cancelled
        ? l10n.askCancelledBody
        : ask.noPrices
        ? (ask.namesHidden ? l10n.hbnNoPricesBody : l10n.askNoPricesBody)
        : l10n.askEndedBody;
    final prices = sortOffers(ask.priced);
    return [
      const SizedBox(height: AppSpacing.md),
      Icon(
        cancelled ? Icons.cancel_outlined : Icons.schedule,
        size: 40,
        color: AppColors.muted,
      ),
      const SizedBox(height: AppSpacing.sm),
      Text(
        title,
        key: const Key('ask-ended-title'),
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 20,
          height: 1.3,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
      ),
      const SizedBox(height: 4),
      Text(
        body,
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      if (!cancelled && ask.endsAt != null)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            l10n.askEndedAt(askMomentText(ask.endsAt!, locale)),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
          ),
        ),
      const SizedBox(height: AppSpacing.lg),
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _piecesText(l10n, ask),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
            Text(
              [
                l10n.askSeeRoute(
                  localizedCountryNameById(
                    ask.destinationId,
                    ask.destinationName,
                    Localizations.localeOf(context),
                  ),
                  ask.shipMode == 'air' ? l10n.askModeAir : l10n.askModeSea,
                ),
              ].join(' · '),
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
            for (final offer in prices)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        offer.businessName,
                        style: const TextStyle(
                          fontSize: 14,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          perKgOrMoney(
                            l10n,
                            offer.perKg,
                            offer.totalCents ?? 0,
                            locale,
                          ),
                          key: Key('ask-ended-price:${offer.requestId}'),
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: AppColors.cobaltDeep,
                          ),
                        ),
                        SavingNote(
                          clarity: offer.clarity,
                          totalCents: offer.totalCents,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.lg),
      if (ask.nextAskToken.isNotEmpty) ...[
        RequestBanner(
          key: const Key('ask-moved-on'),
          text: l10n.askMovedOn,
          icon: Icons.refresh,
        ),
        RequestPrimaryButton(
          key: const Key('ask-see-new'),
          label: l10n.askSeeNewAsk,
          onTap: () => Navigator.of(context).pushReplacement(
            MaterialPageRoute<void>(
              builder: (_) => PackageAskScreen(
                token: ask.nextAskToken,
                service: _service,
                clock: widget.clock,
              ),
            ),
          ),
        ),
      ] else ...[
        if (ask.canAskAgain) ...[
          RequestPrimaryButton(
            key: const Key('ask-again'),
            label: l10n.askAgain,
            busyLabel: l10n.prqSending,
            busy: _busy == 'again',
            onTap: _busy.isEmpty ? _askAgain : null,
          ),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              ask.namesHidden ? l10n.hbnAgainHint : l10n.askAgainHint,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.35,
                color: AppColors.muted,
              ),
            ),
          ),
        ],
        if (ask.noPrices || !ask.canAskAgain)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: OutlinedButton(
              key: const Key('ask-start-new'),
              onPressed: () => Navigator.of(context).pushReplacement(
                MaterialPageRoute<void>(
                  builder: (_) => PackageRequestFormScreen(service: _service),
                ),
              ),
              child: Text(l10n.askStartNew),
            ),
          ),
      ],
    ];
  }
}

// ---------------------------------------------------------------------------
// A business's card.
// ---------------------------------------------------------------------------

/// One business's card on the ask page: its price and what is in it, how it
/// compares, a Choose button, and a question it asked.
class AskOfferCard extends StatelessWidget {
  const AskOfferCard({
    super.key,
    required this.offer,
    required this.highlights,
    required this.collect,
    required this.locale,
    required this.canChoose,
    required this.onChoose,
    required this.answerField,
    required this.onAnswer,
    this.onQuestionPhoto,
    this.onBargain,
    this.onTalk,
    this.neededBy,
    this.busy = '',
    this.phonesNeedSignIn = false,
    this.onSignIn,
    this.openLink,
    this.calls,
    this.callsOn = false,
  });

  /// A guest's page (docs/BUSINESS_NUMBERS.md): the card says "Sign in to
  /// see their phone number" where the number would be.
  final bool phonesNeedSignIn;

  /// Calls through Laawol (docs/LAAWOL_CALLS.md): Call free on the card
  /// while the server says calls are on; null or off keeps today's line.
  final LaawolCallSetup? calls;

  /// The switch is on: a guest's line says "Sign in to call".
  final bool callsOn;

  /// The guest's Sign in; null while a sign-in is open.
  final VoidCallback? onSignIn;

  /// Opens Call / WhatsApp outside the app; tests set it.
  final Future<bool> Function(Uri uri)? openLink;

  /// What the customer said she needs (docs/ARRIVE_BY.md).
  final NeededBy? neededBy;

  /// "Ask for a better price" (docs/ASK_DISCOUNT.md): opens the sheet.
  final VoidCallback? onBargain;

  /// "Talk with {business}" (docs/REQUEST_VOICE.md): opens the conversation.
  final VoidCallback? onTalk;

  /// "Add a photo" under a question that asked for one
  /// (docs/REQUEST_FIXES.md §1).
  final ValueChanged<AskQuestion>? onQuestionPhoto;

  final AskOffer offer;
  final AskHighlights highlights;
  final bool collect;
  final String locale;

  /// The customer may choose a business right now.
  final bool canChoose;
  final VoidCallback onChoose;

  /// The text field of an answer, by question id.
  final TextEditingController Function(String questionId) answerField;
  final ValueChanged<AskQuestion> onAnswer;

  /// What the page is doing (`answer:<id>`), or ''.
  final String busy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final hasPrice = offer.hasPrice;
    // docs/PRICE_PER_KG.md: the price of a kilo and each device's price.
    final perKg = hasPrice ? offer.perKg : null;
    final chosen = offer.state == AskOfferState.chosen;
    final fee = offer.pickupFeeCents;
    final departure = offer.departureKey.isEmpty
        ? null
        : l10n.askLeaves(compareDayText(offer.departureKey, locale));
    final rating = offer.hasRating
        ? l10n.spkRating(
            offer.rating!.toStringAsFixed(1),
            '${offer.reviewCount}',
          )
        : l10n.spkNoRating;
    final tags = [
      if (highlights.lowest == offer.requestId) l10n.askSortPrice,
      if (highlights.leavesFirst == offer.requestId) l10n.askSortSoonest,
      if (highlights.bestRated == offer.requestId) l10n.askSortRating,
    ];
    final question = offer.openQuestion;
    final name = askOfferName(l10n, offer);
    final leftOut = askLeftOutText(l10n, offer);
    final answered = [
      for (final q in offer.questions)
        if (q.answered) q,
    ];
    final raise = hasPrice ? offer.raise : null;
    final declinedNames = [
      for (final d in offer.declined)
        d.description.isNotEmpty
            ? d.description
            : requestPieceKindLabel(l10n, d.kind),
    ].join(', ');
    final muted = hasPrice || chosen ? AppColors.ink : AppColors.muted;
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: chosen ? AppColors.mist : AppColors.parchment,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(
          color: chosen ? AppColors.cobalt : AppColors.rule,
          width: chosen ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  name,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: muted,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Flexible(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      hasPrice && perKg != null
                          ? l10n.kgEach(perKgMoney(perKg.cents))
                          : hasPrice
                          ? formatRequestCents(offer.totalCents ?? 0)
                          : offer.state == AskOfferState.waiting &&
                                !offer.anonymous
                          ? l10n.askSentWaiting
                          : '',
                      key: Key('ask-offer-total:${offer.requestId}'),
                      textAlign: TextAlign.end,
                      style: TextStyle(
                        fontSize: hasPrice ? 17 : 13,
                        fontWeight: FontWeight.w700,
                        color: hasPrice
                            ? AppColors.cobaltDeep
                            : AppColors.muted,
                      ),
                    ),
                    if (hasPrice && perKg == null)
                      SavingNote(
                        clarity: offer.clarity,
                        totalCents: offer.totalCents,
                      ),
                    if (hasPrice && perKg == null)
                      ForAllNote(clarity: offer.clarity),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          // "A company asks": nothing else is said about it.
          if (offer.anonymous)
            const SizedBox.shrink()
          else if (offer.state == AskOfferState.waiting)
            Text(
              l10n.askHasNotAnswered,
              key: Key('ask-offer-state:${offer.requestId}'),
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            )
          else ...[
            Text(
              [rating, ?departure].join(' · '),
              key: Key('ask-offer-meta:${offer.requestId}'),
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
            if (!hasPrice)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  switch (offer.state) {
                    AskOfferState.noAnswer => l10n.askDidNotAnswer,
                    AskOfferState.declined => l10n.askNotForThem,
                    _ => l10n.askOfferClosed,
                  },
                  key: Key('ask-offer-state:${offer.requestId}'),
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.muted,
                  ),
                ),
              ),
          ],
          // The company's number with Call and WhatsApp for the ask's
          // signed-in owner; a guest is told to sign in for it
          // (docs/BUSINESS_NUMBERS.md). A company that is not named is
          // never offered.
          if (!offer.anonymous && offer.businessName.isNotEmpty)
            if (BusinessPhone.of(
                  offer.businessPhone,
                  e164: offer.businessPhoneE164,
                ) !=
                null)
              BusinessContactActions(
                keyId: offer.requestId,
                businessId: offer.businessId,
                phone: offer.businessPhone,
                e164: offer.businessPhoneE164,
                businessName: offer.businessName,
                calls: calls,
                openLink: openLink,
              )
            else if (phonesNeedSignIn)
              BusinessPhoneSignInLine(
                keyId: offer.requestId,
                onSignIn: onSignIn,
                callsOn: callsOn,
              ),
          // "Arrives about 12/28 – 01/02" and the can-arrive line
          // (docs/ARRIVE_BY.md); nothing from an app that sends no transit.
          if (hasPrice && offer.transit != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: ArrivesAboutLines(
                transit: offer.transit,
                today: dayOnly(shopToday(DateTime.now())),
                arrival: offer.arrival,
                neededBy: neededBy,
                canMeetValue: offer.canMeet,
              ),
            ),
          if (hasPrice && collect)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                fee != null && fee > 0
                    ? l10n.askWithPickup(formatRequestCents(fee))
                    : l10n.askPickupIncluded,
                style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
              ),
            ),
          if (hasPrice &&
              (tags.isNotEmpty ||
                  offer.coversLoss ||
                  offer.auto ||
                  chosen ||
                  offer.slow))
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  if (chosen)
                    RequestBadge(
                      key: Key('ask-offer-chosen:${offer.requestId}'),
                      icon: Icons.check_circle_outline,
                      label: l10n.askChosenTag,
                      color: AppColors.sage,
                    ),
                  for (final tag in tags)
                    RequestBadge(icon: Icons.star_outline, label: tag),
                  if (offer.coversLoss)
                    RequestBadge(
                      icon: Icons.verified_user_outlined,
                      label: l10n.spkFilterPaysBack,
                      color: AppColors.sage,
                    ),
                  if (offer.auto)
                    RequestBadge(
                      icon: Icons.sell_outlined,
                      label: l10n.askSentFromList,
                      color: AppColors.muted,
                    ),
                ],
              ),
            ),
          if (perKg != null) PerKgOfferBlock(price: perKg),
          if (hasPrice && leftOut.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                leftOut,
                key: Key('ask-offer-left-out:${offer.requestId}'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          if (hasPrice && offer.partial)
            Container(
              key: Key('ask-offer-takes:${offer.requestId}'),
              width: double.infinity,
              margin: const EdgeInsets.only(top: AppSpacing.sm),
              padding: const EdgeInsets.all(AppSpacing.sm),
              decoration: BoxDecoration(
                color: AppColors.paper,
                borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              ),
              child: Text(
                l10n.rfxTakes(offer.takesCount, offer.takesOf, declinedNames),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          if (raise != null)
            PriceRaiseNote(
              key: Key('ask-offer-raise:${offer.requestId}'),
              raise: raise,
              totalCents: offer.totalCents ?? 0,
            ),
          if (hasPrice && offer.note.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                offer.note,
                key: Key('ask-offer-note:${offer.requestId}'),
                style: const TextStyle(
                  fontSize: 13,
                  height: 1.35,
                  color: AppColors.ink,
                ),
              ),
            ),
          for (final q in answered) ...[
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                [
                  q.textFor(locale),
                  if (q.answer.isNotEmpty) l10n.askYourAnswer(q.answer),
                  if (q.photo) l10n.rfxPhotoSentThanks,
                ].join(' '),
                key: Key('ask-answered:${q.id}'),
                style: const TextStyle(fontSize: 13, color: AppColors.muted),
              ),
            ),
            // Answered in words, and it also asked for a photo.
            if (q.wantsPhoto && onQuestionPhoto != null)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: OutlinedButton.icon(
                  key: Key('ask-question-photo:${q.id}'),
                  onPressed: busy.isEmpty ? () => onQuestionPhoto!(q) : null,
                  icon: const Icon(Icons.photo_camera_outlined, size: 18),
                  label: Text(l10n.rfxAddPhoto),
                ),
              ),
          ],
          if (question != null) _questionBox(l10n, question),
          if (hasPrice && !chosen)
            KeyedSubtree(
              key: Key('ask-bargain:${offer.requestId}'),
              child: BargainCustomerBlock(
                view: offer.bargain,
                businessName: offer.businessName,
                totalCents: offer.totalCents,
                busy: busy.isNotEmpty,
                onAsk: onBargain,
              ),
            ),
          if (onTalk != null && offer.messages.showsTalk)
            RequestTalkButton(
              key: Key('ask-talk:${offer.requestId}'),
              businessName: name,
              unread: offer.messages.unreadForCustomer,
              onTap: onTalk!,
            ),
          if (canChoose && offer.choosable && hasPrice && !chosen)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.md),
              child: RequestPrimaryButton(
                key: Key('ask-choose:${offer.requestId}'),
                label: l10n.askChoose,
                onTap: onChoose,
              ),
            ),
        ],
      ),
    );
  }

  Widget _questionBox(AppLocalizations l10n, AskQuestion question) {
    final key = 'answer:${question.id}';
    return Container(
      key: Key('ask-question:${question.id}'),
      margin: const EdgeInsets.only(top: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.rule),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.askQuestionFrom(askOfferName(l10n, offer)),
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            question.textFor(locale),
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          if (question.wantsPhoto && onQuestionPhoto != null) ...[
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton.icon(
              key: Key('ask-question-photo:${question.id}'),
              onPressed: busy.isEmpty ? () => onQuestionPhoto!(question) : null,
              icon: busy == 'photo:${question.id}'
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.photo_camera_outlined, size: 18),
              label: Text(l10n.rfxAddPhoto),
            ),
          ],
          if (question.wantsWords) ...[
            const SizedBox(height: AppSpacing.sm),
            TextField(
              key: Key('ask-answer-field:${question.id}'),
              controller: answerField(question.id),
              maxLength: askAnswerMax,
              minLines: 1,
              maxLines: 3,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                labelText: l10n.askAnswerHint,
                counterText: '',
                isDense: true,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            RequestPrimaryButton(
              key: Key('ask-answer-send:${question.id}'),
              label: l10n.askAnswerSend,
              busyLabel: l10n.prqSending,
              busy: busy == key,
              onTap: busy.isEmpty ? () => onAnswer(question) : null,
            ),
          ],
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Day and time after choosing.
// ---------------------------------------------------------------------------

/// The business's day and time: a drop-off place, day and 2-hour window, or
/// a pickup day, window and note. Sends the choice itself and pops the
/// [AskChosenResult], or the [RequestFailure] of a refusal that leaves the
/// page out of date.
class _ChooseWhenSheet extends StatefulWidget {
  const _ChooseWhenSheet({
    required this.ask,
    required this.offer,
    required this.service,
    required this.clock,
  });

  final PackageAsk ask;
  final AskOffer offer;
  final PackageRequestService service;
  final DateTime Function() clock;

  @override
  State<_ChooseWhenSheet> createState() => _ChooseWhenSheetState();
}

class _ChooseWhenSheetState extends State<_ChooseWhenSheet> {
  String _locationId = '';
  String _day = '';
  String _window = '';
  final _note = TextEditingController();
  String _error = '';
  bool _busy = false;

  bool get _collect => widget.ask.isCollect;

  @override
  void initState() {
    super.initState();
    final locations = widget.offer.when.locations;
    if (locations.length == 1) _locationId = locations.first.id;
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  DateTime get _today => requestToday(widget.clock());

  RequestLocation? get _location {
    for (final l in widget.offer.when.locations) {
      if (l.id == _locationId) return l;
    }
    return null;
  }

  int get _nowMinutes {
    final wall = easternWall(widget.clock());
    return wall.hour * 60 + wall.minute;
  }

  List<RequestTimeWindow> _windowsOn(DateTime day) {
    final isToday = requestDayKey(day) == requestDayKey(_today);
    if (_collect) {
      return pickupWindowSlots(afterMinutes: isToday ? _nowMinutes : null);
    }
    final hours = _location?.hours?.forDate(day);
    if (hours == null) return const [];
    return dropOffWindows(hours, afterMinutes: isToday ? _nowMinutes : null);
  }

  Future<void> _chooseLocation() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.prqDropOffAt,
      selected: _locationId,
      options: [
        for (final l in widget.offer.when.locations)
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
      _day = '';
      _window = '';
      _error = '';
    });
  }

  Future<void> _chooseDay() async {
    final today = _today;
    final picked = await pickCalendarDay(
      context,
      initial: requestDayFromKey(_day) ?? today,
      first: today,
      last: requestLastPlannedDay(today),
      selectable: _collect ? null : (day) => _windowsOn(day).isNotEmpty,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _day = requestDayKey(picked);
      _window = '';
      _error = '';
    });
  }

  AskWhenChoice get _choice => _collect
      ? AskWhenChoice.pickup(day: _day, window: _window, note: _note.text)
      : AskWhenChoice.bringIn(
          locationId: _locationId,
          day: _day,
          window: _window,
        );

  Future<void> _confirm() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy) return;
    final choice = _choice;
    final problem = choice.problem;
    if (problem != null) {
      AppHaptics.refuse();
      setState(
        () => _error =
            problem == 'window_invalid' || problem == 'pickup_window_invalid'
            ? l10n.spkErrWindow
            : requestReasonText(l10n, problem) ?? l10n.prqErrGeneric,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final result = await widget.service
          .chooseOffer(
            chooseOfferPayload(
              token: widget.ask.token,
              requestId: widget.offer.requestId,
              version: widget.offer.version,
              when: choice,
            ),
          )
          .timeout(const Duration(seconds: 25));
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      if (_staleChooseReasons.any(failure.refusal.has)) {
        Navigator.of(context).pop(failure);
        return;
      }
      setState(() => _error = requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final language = Localizations.localeOf(context).languageCode;
    final offer = widget.offer;
    final leftOut = askLeftOutText(l10n, offer);
    final day = requestDayFromKey(_day);
    final windows = day == null ? null : _windowsOn(day);
    final locations = offer.when.locations;
    final location = _location;
    // Opening hours are for a customer who brings the package in. On a pickup
    // the business comes to the customer, so its shop hours say nothing here.
    final hours = askChooseHours(
      collect: _collect,
      day: day,
      location: location,
    );
    return LotSheetShell(
      title: l10n.askChooseTitle(offer.businessName),
      subtitle: l10n.askChooseSub(offer.businessName),
      footer: RequestPrimaryButton(
        key: const Key('ask-choose-confirm'),
        label: l10n.askChooseConfirm(offer.businessName),
        busyLabel: l10n.prqSending,
        busy: _busy,
        onTap: _confirm,
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Said before they confirm: this business leaves items out, and
          // its price went up (docs/REQUEST_FIXES.md).
          if (leftOut.isNotEmpty)
            Container(
              key: const Key('ask-choose-left-out'),
              margin: const EdgeInsets.only(bottom: AppSpacing.md),
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.warn.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                border: Border.all(color: AppColors.warn),
              ),
              child: Text(
                leftOut,
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          if (offer.partial)
            Container(
              key: const Key('ask-choose-leaves-out'),
              margin: const EdgeInsets.only(bottom: AppSpacing.md),
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.warn.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                border: Border.all(color: AppColors.warn),
              ),
              child: Text(
                l10n.rfxLeavesOut(
                  offer.businessName,
                  [
                    for (final d in offer.declined)
                      d.description.isNotEmpty
                          ? d.description
                          : requestPieceKindLabel(l10n, d.kind),
                  ].join(', '),
                ),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          if (offer.raise case final raise?)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.md),
              child: PriceRaiseNote(
                raise: raise,
                totalCents: offer.totalCents ?? 0,
              ),
            ),
          if (!_collect) ...[
            if (locations.length > 1)
              LotPickerField(
                key: const Key('ask-choose-location'),
                label: l10n.prqDropOffAt,
                value: location?.title,
                placeholder: l10n.prqDropOffAt,
                onTap: _chooseLocation,
              )
            else if (location != null)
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
            const SizedBox(height: AppSpacing.md),
          ],
          LotPickerField(
            key: const Key('ask-choose-day'),
            label: _collect ? l10n.prqPickupDay : l10n.prqPlannedDay,
            value: _day.isEmpty ? null : requestDayText(_day, locale),
            placeholder: l10n.prqPickDay,
            onTap: !_collect && location == null ? () {} : _chooseDay,
          ),
          if (hours != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                hours.open
                    ? l10n.prqHoursOn(
                        requestClockText(hours.from, locale),
                        requestClockText(hours.to, locale),
                      )
                    : l10n.prqClosedThatDay,
                style: TextStyle(
                  fontSize: 12.5,
                  color: hours.open ? AppColors.muted : AppColors.errorRed,
                ),
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          Text(
            l10n.spkWindowTitle,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: 6),
          if (windows == null)
            Text(
              l10n.spkPickDayFirst,
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            )
          else if (windows.isEmpty)
            Text(
              l10n.spkNoWindowsLeft,
              style: const TextStyle(fontSize: 13, color: AppColors.errorRed),
            )
          else
            RequestWindowChips(
              keyPrefix: 'ask-choose-window',
              windows: windows,
              selected: _window,
              languageCode: language,
              onChanged: (w) => setState(() {
                _window = requestWindowKey(w);
                _error = '';
              }),
            ),
          if (_collect) ...[
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('ask-choose-note'),
              controller: _note,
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
          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.md),
              child: Text(
                _error,
                key: const Key('ask-choose-error'),
                style: const TextStyle(fontSize: 13, color: AppColors.errorRed),
              ),
            ),
        ],
      ),
    );
  }
}
