import 'dart:async';

import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart' show ImageSource;
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../data/country_catalog.dart' show localizedCountryNameById;
import '../services/arrive_by.dart';
import '../services/eastern_clock.dart' show easternWall, shopToday;
import '../services/estimate_display.dart' show sendLessOf;
import '../services/package_bargain.dart';
import '../services/package_request_compare.dart';
import '../services/guest_tracking_service.dart'
    show GuestTrackingLookupService;
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/day_picker.dart';
import '../widgets/guest_tracking_lookup.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_bargain_widgets.dart';
import '../widgets/package_request_compare_widgets.dart';
import '../widgets/package_photo_ask_widgets.dart';
import '../widgets/arrive_by_widgets.dart';
import '../widgets/package_request_widgets.dart';
import '../services/page_videos.dart' show PageVideoIds;
import '../widgets/page_video.dart';
import '../widgets/pay_now_widgets.dart';
import '../widgets/send_less_block.dart';
import '../widgets/to_us_request_block.dart';
import 'request_messages_screen.dart';
import 'package_request_form_screen.dart'
    show PickedRequestPhoto, RequestPhotoPicker, pickRequestPhoto;

/// What `/package-request-detail` carries: the request by id (a signed-in
/// sender's own, from My requests or a notification) and/or by its link
/// token (the WhatsApp button, `/e/<token>`).
class PackageRequestDetailArguments {
  const PackageRequestDetailArguments({
    this.requestId = '',
    this.token = '',
    this.focusPhoto = false,
  });

  final String requestId;
  final String token;

  /// Opened from the "asked for a photo" notification: the photo block is
  /// brought into view and drawn to be seen.
  final bool focusPhoto;
}

/// The customer's estimate page (§8.5 "Page states"): the pieces with their
/// prices and the total, where and when, the business's phone, and Confirm /
/// No thanks - or what became of the request.
///
/// The page reads the public projection by token (it carries the business's
/// phone and hours); a signed-in sender's own document, when an id is known,
/// keeps it live - a change there fetches the projection again.
class PackageRequestDetailScreen extends StatefulWidget {
  const PackageRequestDetailScreen({
    super.key,
    this.requestId = '',
    this.token = '',
    this.service,
    this.onTrack,
    this.onCall,
    this.onOpenLink,
    this.tracking,
    this.clock = DateTime.now,
    this.focusPhoto = false,
    this.photoPicker = pickRequestPhoto,
  });

  final String requestId;
  final String token;
  final PackageRequestService? service;

  /// See [PackageRequestDetailArguments.focusPhoto].
  final bool focusPhoto;

  /// The camera or the library, compressed; tests set it.
  final RequestPhotoPicker photoPicker;

  /// Opens the card page of Pay now; the browser when null. Answers whether
  /// it opened.
  final Future<bool> Function(String url)? onOpenLink;

  /// Where a received Guinea -> USA package is; the public lookup when null.
  final GuestTrackingLookupService? tracking;

  /// Now; tests set it.
  final DateTime Function() clock;

  /// Opens the tracking page for a code; the public lookup when null.
  final void Function(BuildContext context, String code)? onTrack;

  /// Dials a phone number; the phone app when null.
  final Future<void> Function(String phone)? onCall;

  @override
  State<PackageRequestDetailScreen> createState() =>
      _PackageRequestDetailScreenState();
}

class _PackageRequestDetailScreenState extends State<PackageRequestDetailScreen>
    with WidgetsBindingObserver {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();

  StreamSubscription<PackageRequest?>? _docSub;
  Timer? _safety;
  PackageRequest? _request;
  PackageRequest? _doc;
  late String _token = widget.token;
  Object? _error;
  bool _loading = true;

  /// The estimate version the customer first saw; a different one later
  /// means it changed while the page was open.
  int? _seenVersion;
  bool _changed = false;
  String _busy = '';
  int _fetchTicket = 0;

  // "Ask for a photo": what this phone sent, what is on its way or failed,
  // and the last message, all by piece id.
  final Map<String, List<Uint8List>> _sentPhotos = {};
  final Map<String, Uint8List> _pendingPhotos = {};
  final Map<String, String> _photoErrors = {};
  String _photoBusy = '';
  bool _photoDone = false;
  final GlobalKey _photoBlockKey = GlobalKey();
  bool _focused = false;

  /// Back from the card page: read the request again, so "Paid online" shows
  /// without a pull to refresh.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        _token.isNotEmpty &&
        _request?.payNow != null) {
      unawaited(_fetch());
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && _loading) {
        setState(() {
          _loading = false;
          _error ??= const RequestFailure(RequestRefusal(code: 'unavailable'));
        });
      }
    });
    if (widget.requestId.isNotEmpty) {
      _docSub = _service
          .watchRequest(widget.requestId)
          .listen(
            _onDoc,
            onError: (Object error) {
              // Not the sender's own document (or offline): the token still
              // answers.
              if (_token.isEmpty && mounted) {
                setState(() {
                  _error = error;
                  _loading = false;
                });
              }
            },
          );
    }
    if (_token.isNotEmpty) unawaited(_fetch());
    if (_token.isEmpty && widget.requestId.isEmpty) {
      _loading = false;
      _error = const RequestFailure(
        RequestRefusal(code: 'not-found', reasons: ['request_not_found']),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _docSub?.cancel();
    _safety?.cancel();
    super.dispose();
  }

  void _onDoc(PackageRequest? doc) {
    if (!mounted) return;
    final previous = _doc;
    _doc = doc;
    if (doc == null) {
      if (_token.isEmpty) {
        setState(() {
          _loading = false;
          _error = const RequestFailure(
            RequestRefusal(code: 'not-found', reasons: ['request_not_found']),
          );
        });
      }
      return;
    }
    if (_token.isEmpty && doc.token.isNotEmpty) _token = doc.token;
    final moved =
        previous == null ||
        previous.status != doc.status ||
        previous.version != doc.version ||
        previous.updatedAt != doc.updatedAt;
    if (_token.isNotEmpty) {
      if (moved) unawaited(_fetch());
    } else {
      _show(doc);
    }
  }

  void _show(PackageRequest request) {
    final version = request.version;
    setState(() {
      if (_seenVersion == null) {
        if (request.estimate != null) _seenVersion = version;
      } else if (version != _seenVersion &&
          request.status == requestStatusEstimateSent) {
        _changed = true;
        _seenVersion = version;
      }
      _request = request;
      _error = null;
      _loading = false;
    });
    _safety?.cancel();
  }

  Future<void> _fetch() async {
    final ticket = ++_fetchTicket;
    try {
      final request = await _service.getByToken(_token);
      if (!mounted || ticket != _fetchTicket) return;
      _show(request);
    } catch (error) {
      if (!mounted || ticket != _fetchTicket) return;
      final doc = _doc;
      if (doc != null) {
        _show(doc);
      } else {
        setState(() {
          _error = error;
          _loading = false;
        });
      }
    }
  }

  Future<void> _retry() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    if (_token.isNotEmpty) {
      await _fetch();
    } else if (_doc != null) {
      _show(_doc!);
    } else {
      setState(() => _loading = false);
    }
  }

  Future<void> _confirm(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || _token.isEmpty) return;
    setState(() => _busy = 'confirm');
    try {
      final result = await _service.confirmEstimate(
        token: _token,
        version: request.version,
      );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        result.alreadyConfirmed
            ? l10n.prqAlreadyConfirmed
            : l10n.prqConfirmedDone,
      );
      setState(() => _changed = false);
      await _fetch();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      if (failure.refusal.has('estimate_changed')) {
        setState(() => _changed = true);
      } else {
        showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
      }
      await _fetch();
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Ask for a better price" (docs/ASK_DISCOUNT.md).
  Future<void> _askBetter(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    final total = request.totalCents;
    if (_busy.isNotEmpty || _token.isEmpty || total == null) return;
    // The sheet sends the price itself and stays open on a refusal.
    final sent = await showBargainAskSheet(
      context,
      totalCents: total,
      businessName: _businessOf(request),
      submit: (cents) async {
        try {
          await _service.askBetterPrice(
            askBetterPricePayload(
              requestId: request.id,
              cents: cents,
              token: _token,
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

  Future<void> _talk(PackageRequest request) async {
    await openRequestMessages(
      context,
      requestId: request.id,
      asCustomer: true,
      businessName: _businessOf(request),
      token: _token,
      // Before the customer accepts, the business has no number.
      phoneHidden:
          request.status == requestStatusNew ||
          request.status == requestStatusEstimateSent,
      service: _service,
    );
    if (mounted) await _fetch();
  }

  /// "I will send less": the price shown before the tap is the one the
  /// server writes (`expectTotalCents`); when something moved meanwhile the
  /// page is read again and says so.
  Future<void> _sendLess(
    PackageRequest request,
    List<({String id, int quantity})> pieces,
    int totalCents,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || _token.isEmpty) return;
    setState(() => _busy = 'less');
    try {
      await _service.sendLess(
        token: _token,
        version: request.version,
        pieces: pieces,
        expectTotalCents: totalCents,
      );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() => _changed = false);
      await _fetch();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      const moved = [
        'estimate_changed',
        'price_changed',
        'send_less_unavailable',
        'request_closed',
      ];
      if (moved.any(failure.refusal.has)) {
        if (!failure.refusal.has('request_closed')) {
          showErrorSnackBar(context, l10n.dfeErrPriceChanged);
        }
      } else {
        showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
      }
      await _fetch();
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _decline() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || _token.isEmpty) return;
    final reason = await askRequestReason(
      context,
      title: l10n.prqNoThanksTitle,
      message: l10n.prqNoThanksMessage,
      confirmLabel: l10n.prqNoThanks,
      required: false,
    );
    if (reason == null || !mounted) return;
    setState(() => _busy = 'decline');
    try {
      await _service.declineEstimate(token: _token, reason: reason);
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.prqDeclinedDone);
      await _fetch();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, failure.refusal));
      await _fetch();
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  /// "Pick a new time": a new drop-off day and window for an open bring-in.
  Future<void> _reschedule(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || _token.isEmpty) return;
    final outcome = await showLotSheet<Object?>(
      context,
      _RescheduleSheet(
        request: request,
        service: _service,
        token: _token,
        clock: widget.clock,
      ),
    );
    if (outcome == null || !mounted) return;
    if (outcome is RequestFailure) {
      AppHaptics.refuse();
      showErrorSnackBar(context, requestRefusalText(l10n, outcome.refusal));
    } else {
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.spkRescheduleDone);
    }
    await _fetch();
  }

  void _track(String code) {
    final track = widget.onTrack;
    if (track != null) {
      track(context, code);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => GuestTrackingLookupPage(initialCode: code),
      ),
    );
  }

  /// "Pay now": opens the card page. Optional - the request stands without it.
  Future<void> _pay(PackageRequest request) async {
    final l10n = AppLocalizations.of(context)!;
    final url = request.payNow?.linkUrl ?? '';
    if (_busy.isNotEmpty || url.isEmpty) return;
    setState(() => _busy = 'pay');
    var opened = false;
    try {
      final open = widget.onOpenLink;
      opened = open != null
          ? await open(url)
          : await launchUrl(
              Uri.parse(url),
              mode: LaunchMode.externalApplication,
            );
    } catch (_) {
      opened = false;
    } finally {
      if (mounted) setState(() => _busy = '');
    }
    if (!opened && mounted) showErrorSnackBar(context, l10n.payNowOpenFailed);
  }

  /// The business's name, or "A company" while the customer may not read it.
  String _businessOf(PackageRequest request) =>
      request.toUsView?.companyHidden ?? false
      ? AppLocalizations.of(context)!.toUsFormACompany
      : request.businessName;

  /// The id the photo callable needs: the signed-in sender's own request.
  String _requestIdFor(PackageRequest request) => widget.requestId.isNotEmpty
      ? widget.requestId
      : (_doc?.id.isNotEmpty ?? false)
      ? _doc!.id
      : request.id;

  /// "Add a photo": the camera first, or the library, then straight up.
  Future<void> _addPhoto(PackageRequest request, String pieceId) async {
    final l10n = AppLocalizations.of(context)!;
    if (_photoBusy.isNotEmpty) return;
    final source = await pickLotOption<ImageSource>(
      context,
      title: l10n.prqPhotoAddButton,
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
    await _sendPhoto(request, pieceId, picked.bytes);
  }

  /// Sends [bytes]; never leaves a spinner behind (a timeout is a failure
  /// with a Try again that keeps the photo).
  Future<void> _sendPhoto(
    PackageRequest request,
    String pieceId,
    Uint8List bytes,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    if (_photoBusy.isNotEmpty) return;
    setState(() {
      _photoBusy = pieceId;
      _pendingPhotos[pieceId] = bytes;
      _photoErrors.remove(pieceId);
    });
    try {
      final result = await _service
          .addRequestPhoto(
            requestId: _requestIdFor(request),
            pieceId: pieceId,
            bytes: bytes,
            // Opened from the WhatsApp button: the link's own code, which
            // needs no account (2026-12-16: a signed-out phone was refused).
            // The sender's own request, opened from their list, keeps the
            // signed-in call.
            token: widget.token,
          )
          .timeout(
            const Duration(seconds: 75),
            onTimeout: () => throw const RequestFailure(
              RequestRefusal(code: 'deadline-exceeded'),
            ),
          );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() {
        (_sentPhotos[pieceId] ??= []).add(bytes);
        _pendingPhotos.remove(pieceId);
        if (result.done) _photoDone = true;
      });
      if (_token.isNotEmpty) unawaited(_fetch());
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      final text = requestRefusalText(l10n, failure.refusal);
      final permanent =
          failure.refusal.has('photo_not_asked') ||
          failure.refusal.has('photo_limit') ||
          failure.refusal.has('request_closed') ||
          failure.refusal.has('photo_bytes_invalid');
      setState(() {
        _photoErrors[pieceId] = text;
        // A photo that can never be accepted is not kept for a retry.
        if (permanent) _pendingPhotos.remove(pieceId);
      });
      if (_token.isNotEmpty) unawaited(_fetch());
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _photoErrors[pieceId] = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _photoBusy = '');
    }
  }

  void _retryPhoto(PackageRequest request, String pieceId) {
    final bytes = _pendingPhotos[pieceId];
    if (bytes != null) unawaited(_sendPhoto(request, pieceId, bytes));
  }

  /// Notification tap: bring the photo block into view once it is drawn.
  void _focusPhotoBlock() {
    if (_focused || !widget.focusPhoto) return;
    final context = _photoBlockKey.currentContext;
    if (context == null) return;
    _focused = true;
    Scrollable.ensureVisible(
      context,
      duration: const Duration(milliseconds: 250),
      alignment: 0.05,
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
    Widget body;
    if (_loading && request == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (request == null) {
      body = Center(
        child: RequestLoadFailed(
          message: requestErrorText(l10n, _error ?? Object()),
          onRetry: _retry,
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _retry,
        child: _content(l10n, request),
      );
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(
            title: request == null || request.code.isEmpty
                ? l10n.prqMyRequests
                : l10n.prqDetailTitle(request.code),
            subtitle: request == null ? null : _businessOf(request),
          ),
          Expanded(child: body),
        ],
      ),
    );
  }

  Widget _content(AppLocalizations l10n, PackageRequest request) {
    final locale = dateLocaleOf(context);
    final state = customerStateOf(request);
    // Guinea -> USA (docs/GUINEA_TO_USA.md §9.5): its own block says where,
    // who pays and how far it is; there is no Pay now, day or place to pick.
    final toUs = request.toUsView;
    final business = _businessOf(request);
    final answering = customerCanAnswer(request);
    // "I will send less": offered by the server only when the price is for
    // everything and the list can change (`estimate.sendLess`).
    final sendLessOptions =
        (request.status == requestStatusEstimateSent ||
                request.status == requestStatusConfirmed) &&
            !request.isCardOrder &&
            _token.isNotEmpty
        ? sendLessOf(request.estimate?.raw['sendLess'])
        : null;
    final waitingForPhoto = isWaitingForPhoto(request) && !_photoDone;
    final photoDone =
        request.photoAsk != null &&
        request.status == requestStatusNew &&
        (request.photoAsk!.done || _photoDone);
    if (waitingForPhoto && widget.focusPhoto && !_focused) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _focusPhotoBlock();
      });
    }
    return ListView(
      key: const Key('request-detail'),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      children: [
        // "How this page works" (docs/PAGE_VIDEOS.md): the prices page.
        const PageVideoButton(
          pageId: PageVideoIds.prices,
          padding: EdgeInsets.only(bottom: AppSpacing.md),
        ),
        if (waitingForPhoto)
          KeyedSubtree(
            key: _photoBlockKey,
            child: PhotoAskBlock(
              request: request,
              service: _service,
              sentBytes: _sentPhotos,
              pendingBytes: _pendingPhotos,
              errors: _photoErrors,
              busyPieceId: _photoBusy,
              highlight: widget.focusPhoto,
              onAdd: (pieceId) => _addPhoto(request, pieceId),
              onRetry: (pieceId) => _retryPhoto(request, pieceId),
            ),
          )
        else if (photoDone)
          PhotoAskDoneLine(
            business: business,
            sent: [for (final l in _sentPhotos.values) ...l],
          ),
        if (_changed && answering)
          RequestBanner(
            key: const Key('request-changed-banner'),
            text: l10n.prqChangedBanner,
            icon: Icons.update,
            color: AppColors.warn,
          ),
        _StateCard(
          request: request,
          state: state,
          business: business,
          locale: locale,
          onTrack: _track,
        ),
        if (toUs != null)
          ToUsRequestBlock(
            request: request,
            view: toUs,
            tracking: widget.tracking,
            onOpenLink: widget.onOpenLink,
          ),
        RequestSectionTitle(l10n.prqPieces),
        RequestCard(child: RequestPriceTable(request: request, explain: true)),
        // "Arrives about 12/28 – 01/02" (docs/ARRIVE_BY.md); nothing when the
        // price came without transit (an older business app).
        if (request.transit != null)
          RequestCard(
            child: ArrivesAboutLines(
              transit: request.transit,
              today: dayOnly(shopToday(DateTime.now())),
              plannedDate: request.plannedDate,
              arrival: request.arrival,
              neededBy: request.neededBy,
              canMeetValue: request.canMeet,
            ),
          ),
        // The customer took things off a list whose discount was for
        // everything: this is the normal price (docs/DISCOUNT_FOR_EVERYTHING.md).
        if (request.isOpen && requestListChange(request) != null)
          RequestBanner(
            key: const Key('request-list-changed'),
            text: l10n.dfeListChanged,
            icon: Icons.update,
            color: AppColors.warn,
          ),
        if (sendLessOptions != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            // A new estimate version is a new block, back at everything kept.
            child: SendLessBlock(
              key: ValueKey('send-less:${request.version}'),
              options: sendLessOptions,
              names: {
                for (final p in request.pieces)
                  p.id: requestPieceTitle(l10n, p),
              },
              busy: _busy == 'less',
              onSend: (pieces, total) => _sendLess(request, pieces, total),
            ),
          ),
        // "Ask for a better price" (docs/ASK_DISCOUNT.md): under a price the
        // customer has not agreed to; the server says when it may show.
        if (answering && _token.isNotEmpty && request.estimate != null)
          BargainCustomerBlock(
            key: ValueKey('bargain:${request.version}'),
            view: request.bargain,
            businessName: _businessOf(request),
            totalCents: request.totalCents,
            busy: _busy.isNotEmpty,
            onAsk: () => _askBetter(request),
          ),
        // Voice and typed messages (docs/REQUEST_VOICE.md).
        if (_token.isNotEmpty && request.messages.showsTalk)
          RequestTalkButton(
            businessName: _businessOf(request),
            unread: request.messages.unreadForCustomer,
            onTap: () => _talk(request),
          ),
        if (toUs == null)
          CustomerPayNowCard(
            request: request,
            busy: _busy == 'pay',
            onPay: () => _pay(request),
          ),
        if ((request.estimate?.note ?? '').isNotEmpty)
          RequestCard(
            color: AppColors.parchment,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.prqBusinessNote,
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
                const SizedBox(height: 2),
                Text(
                  request.estimate!.note,
                  key: const Key('request-business-note'),
                  style: const TextStyle(fontSize: 14, color: AppColors.ink),
                ),
              ],
            ),
          ),
        if (request.isOpen && toUs == null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            // One sentence: it already says the final price is set at the
            // weighing. Two more used to follow and said it again
            // (2026-12-16, seen on the simulator).
            child: Text(
              request.isCollect
                  ? l10n.prqPayAtPickup
                  // No day was planned: the business arranges the
                  // hand-over, so there is no drop-off to pay at.
                  : request.handoffToArrange
                  ? l10n.prqPayAtHandover
                  : l10n.prqPayAtDropOff,
              key: const Key('request-pay-note'),
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.35,
                color: AppColors.muted,
              ),
            ),
          ),
        if (toUs == null) RequestSectionTitle(l10n.prqWhereWhen),
        if (toUs == null)
          _WhereWhen(
            request: request,
            locale: locale,
            onReschedule:
                request.isOpen &&
                    request.isBringIn &&
                    request.location?.hours != null &&
                    _token.isNotEmpty
                ? () => _reschedule(request)
                : null,
          ),
        if (request.receiverName.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.prqToReceiver(
                request.receiverName,
                localizedCountryNameById(
                  request.destinationCountryId,
                  request.destinationCountryName,
                  Localizations.localeOf(context),
                ),
              ),
              style: const TextStyle(fontSize: 13, color: AppColors.muted),
            ),
          ),
        if (request.businessPhone.isNotEmpty &&
            !(toUs?.companyHidden ?? false)) ...[
          const SizedBox(height: AppSpacing.md),
          OutlinedButton.icon(
            key: const Key('request-call-business'),
            onPressed: () => _call(request.businessPhone),
            icon: const Icon(Icons.phone_outlined, size: 18),
            label: Text(
              l10n.prqCallBusiness(business),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
        if (answering) ...[
          const SizedBox(height: AppSpacing.lg),
          RequestPrimaryButton(
            key: const Key('request-confirm'),
            label: l10n.prqConfirm,
            busyLabel: l10n.prqSending,
            busy: _busy == 'confirm',
            onTap: _busy.isEmpty ? () => _confirm(request) : null,
          ),
          if (!request.isCardOrder)
            TextButton(
              key: const Key('request-no-thanks'),
              onPressed: _busy.isEmpty ? _decline : null,
              child: _busy == 'decline'
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(l10n.prqNoThanks),
            ),
        ],
      ],
    );
  }
}

class _StateCard extends StatelessWidget {
  const _StateCard({
    required this.request,
    required this.state,
    required this.business,
    required this.locale,
    required this.onTrack,
  });

  final PackageRequest request;
  final CustomerRequestState state;
  final String business;
  final String locale;
  final ValueChanged<String> onTrack;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final (
      String title,
      String? hint,
      Color color,
      IconData icon,
    ) = switch (state) {
      CustomerRequestState.waitingForEstimate => (
        l10n.prqStateWaiting(business),
        l10n.prqStateWaitingHint,
        AppColors.warn,
        Icons.hourglass_top,
      ),
      CustomerRequestState.awaitingConfirmation => (
        l10n.prqStateAwaiting,
        l10n.prqStateAwaitingHint,
        AppColors.cobalt,
        Icons.receipt_long_outlined,
      ),
      CustomerRequestState.confirmed => (
        request.confirmedVia == 'staff_phone'
            ? l10n.prqStateConfirmedByPhone(business)
            : request.confirmedVia == 'card'
            ? l10n.prqPaidOnline
            : request.confirmedVia == 'form'
            ? l10n.spkStateConfirmedForm
            : l10n.prqStateConfirmed,
        request.priceDropped ? l10n.prqPriceDropped : null,
        AppColors.sage,
        Icons.check_circle_outline,
      ),
      CustomerRequestState.received => (
        l10n.prqStateReceived(business),
        request.trackingCodes.isEmpty
            ? null
            : request.trackingCodes.length > 1
            ? l10n.prqTrackingCodes(request.trackingCodes.join(', '))
            : l10n.prqTrackingCode(request.trackingCodes.single),
        AppColors.cobaltDeep,
        Icons.inventory_2_outlined,
      ),
      CustomerRequestState.declined => (
        l10n.prqStateDeclined(business),
        request.declineReason.isEmpty
            ? null
            : l10n.prqReason(request.declineReason),
        AppColors.muted,
        Icons.block,
      ),
      CustomerRequestState.cancelled => (
        l10n.prqStateCancelled(business),
        request.declineReason.isEmpty
            ? null
            : l10n.prqReason(request.declineReason),
        AppColors.muted,
        Icons.cancel_outlined,
      ),
      CustomerRequestState.customerDeclined => (
        l10n.prqStateCustomerDeclined,
        null,
        AppColors.muted,
        Icons.do_not_disturb_on_outlined,
      ),
      CustomerRequestState.expired => (
        l10n.prqStateExpired,
        l10n.prqStateExpiredHint,
        AppColors.muted,
        Icons.timer_off_outlined,
      ),
    };
    final expires = request.expiresAt;
    return Container(
      key: Key('request-state:${state.name}'),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 22),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                if (hint != null) ...[
                  const SizedBox(height: 3),
                  Text(
                    hint,
                    key: const Key('request-state-hint'),
                    style: const TextStyle(
                      fontSize: 13.5,
                      height: 1.35,
                      color: AppColors.ink,
                    ),
                  ),
                ],
                if (state == CustomerRequestState.awaitingConfirmation &&
                    expires != null) ...[
                  const SizedBox(height: 3),
                  Text(
                    l10n.prqAnswerBy(displayDate(expires, locale)),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.muted,
                    ),
                  ),
                ],
                if (state == CustomerRequestState.received &&
                    request.trackingCodes.length == 1) ...[
                  const SizedBox(height: AppSpacing.sm),
                  OutlinedButton(
                    key: const Key('request-track'),
                    onPressed: () => onTrack(request.trackingCodes.single),
                    child: Text(l10n.prqTrack),
                  ),
                ],
                // Received made several lines (a package and each car): one
                // code, one Track button each.
                if (state == CustomerRequestState.received &&
                    request.trackingCodes.length > 1)
                  for (final line in request.lines) ...[
                    const SizedBox(height: AppSpacing.sm),
                    OutlinedButton(
                      key: Key('request-track:${line.trackingCode}'),
                      onPressed: () => onTrack(line.trackingCode),
                      child: Text(
                        line.label.isEmpty
                            ? l10n.prqTrackCode(line.trackingCode)
                            : l10n.prqTrackLine(line.label, line.trackingCode),
                      ),
                    ),
                  ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _WhereWhen extends StatelessWidget {
  const _WhereWhen({
    required this.request,
    required this.locale,
    this.onReschedule,
  });

  final PackageRequest request;
  final String locale;

  /// "Pick a new time"; null when the request cannot be moved.
  final VoidCallback? onReschedule;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final language = Localizations.localeOf(context).languageCode;
    final lines = <String>[];
    String label;
    if (request.isCollect) {
      label = l10n.prqPickupAt;
      final pickup = request.pickup;
      if (pickup != null && pickup.address.isNotEmpty) {
        lines.add(pickup.address);
      }
      final day = request.handoffDay;
      if (day.isNotEmpty) {
        final window = request.handoffWindow;
        final range = requestPickupRange(window);
        final windowText = range == null
            ? requestWindowLabel(l10n, window)
            : requestWindowShortText(range.from, range.to, language) ?? window;
        lines.add(
          window.isEmpty
              ? requestDayText(day, locale)
              : l10n.prqDayWindow(requestDayText(day, locale), windowText),
        );
      }
      final fee = pickup?.feeCents;
      if (fee != null && fee > 0) {
        lines.add(l10n.spkPickupFeeLine(formatRequestCents(fee)));
      }
      if (pickup != null && pickup.note.isNotEmpty) lines.add(pickup.note);
    } else {
      label = l10n.prqBringTo;
      final location = request.location;
      if (location != null) {
        lines.addAll(
          [location.label, location.address].where((s) => s.isNotEmpty),
        );
      }
      if (request.plannedDate.isEmpty && request.handoffToArrange) {
        // No hours: the business arranges the hand-over.
        lines.add(l10n.odrArrangeHandover);
      }
      if (request.plannedDate.isNotEmpty) {
        final window = request.plannedWindow;
        final windowText = window == null
            ? null
            : requestWindowShortText(window.from, window.to, language);
        final dayText = requestDayText(request.plannedDate, locale);
        lines.add(
          windowText == null
              ? l10n.prqPlannedFor(dayText)
              : l10n.spkPlannedForWindow(dayText, windowText),
        );
        final day = requestDayFromKey(request.plannedDate);
        final hours = day == null ? null : location?.hours?.forDate(day);
        if (hours != null) {
          lines.add(
            hours.open
                ? l10n.prqHoursRange(
                    requestClockText(hours.from, locale),
                    requestClockText(hours.to, locale),
                  )
                : l10n.prqClosedThatDay,
          );
        }
      }
    }
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.muted),
          ),
          const SizedBox(height: 2),
          for (final line in lines)
            Text(
              line,
              style: const TextStyle(
                fontSize: 14,
                height: 1.35,
                color: AppColors.ink,
              ),
            ),
          if (request.shipMode.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.spkShippingLabel,
              style: const TextStyle(fontSize: 12, color: AppColors.muted),
            ),
            const SizedBox(height: 2),
            Text(
              request.isAirRequest ? l10n.spkModeByAir : l10n.spkModeBySea,
              key: const Key('request-ship-mode'),
              style: const TextStyle(fontSize: 14, color: AppColors.ink),
            ),
          ],
          if (onReschedule != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                key: const Key('request-reschedule'),
                onPressed: onReschedule,
                icon: const Icon(Icons.event_repeat_outlined, size: 18),
                label: Text(l10n.spkReschedule),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// "Pick a new time": a day the shop is open and one of its 2-hour windows.
/// Pops the [RequestRescheduled] answer, or the [RequestFailure] of a refusal
/// that ends the request's chance of moving.
class _RescheduleSheet extends StatefulWidget {
  const _RescheduleSheet({
    required this.request,
    required this.service,
    required this.token,
    required this.clock,
  });

  final PackageRequest request;
  final PackageRequestService service;
  final String token;
  final DateTime Function() clock;

  @override
  State<_RescheduleSheet> createState() => _RescheduleSheetState();
}

class _RescheduleSheetState extends State<_RescheduleSheet> {
  String _day = '';
  String _window = '';
  String _error = '';
  bool _busy = false;

  DateTime get _today => requestToday(widget.clock());

  List<RequestTimeWindow> _windowsOn(DateTime day) {
    final hours = widget.request.location?.hours?.forDate(day);
    if (hours == null) return const [];
    final wall = easternWall(widget.clock());
    final isToday = requestDayKey(day) == requestDayKey(_today);
    return dropOffWindows(
      hours,
      afterMinutes: isToday ? wall.hour * 60 + wall.minute : null,
    );
  }

  Future<void> _chooseDay() async {
    final today = _today;
    final picked = await pickCalendarDay(
      context,
      initial: requestDayFromKey(_day) ?? today,
      first: today,
      last: requestLastPlannedDay(today),
      selectable: (day) => _windowsOn(day).isNotEmpty,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _day = requestDayKey(picked);
      _window = '';
      _error = '';
    });
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    final parts = _window.split('-');
    if (_busy) return;
    if (_day.isEmpty || parts.length != 2) {
      setState(
        () => _error = _day.isEmpty
            ? requestReasonText(l10n, 'planned_date_invalid') ?? ''
            : l10n.spkErrWindow,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final result = await widget.service
          .reschedule(
            token: widget.token,
            plannedDate: _day,
            window: RequestTimeWindow(from: parts[0], to: parts[1]),
          )
          .timeout(const Duration(seconds: 25));
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      // A request that closed or changed kind cannot be moved: leave.
      if (failure.refusal.has('request_closed') ||
          failure.refusal.has('handoff_invalid')) {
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
    final day = requestDayFromKey(_day);
    final windows = day == null ? null : _windowsOn(day);
    return LotSheetShell(
      title: l10n.spkReschedule,
      subtitle: l10n.spkWindowNote,
      footer: RequestPrimaryButton(
        key: const Key('request-reschedule-save'),
        label: l10n.spkRescheduleSave,
        busyLabel: l10n.prqSending,
        busy: _busy,
        onTap: _save,
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LotPickerField(
            key: const Key('request-reschedule-day'),
            label: l10n.prqPlannedDay,
            value: _day.isEmpty ? null : requestDayText(_day, locale),
            placeholder: l10n.prqPickDay,
            onTap: _chooseDay,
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
              keyPrefix: 'request-reschedule-window',
              windows: windows,
              selected: _window,
              languageCode: language,
              onChanged: (w) => setState(() {
                _window = requestWindowKey(w);
                _error = '';
              }),
            ),
          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.md),
              child: Text(
                _error,
                key: const Key('request-reschedule-error'),
                style: const TextStyle(fontSize: 13, color: AppColors.errorRed),
              ),
            ),
        ],
      ),
    );
  }
}
