import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart' show RequestRefusal;
import '../services/request_messages.dart';
import '../services/whatsapp_conversations.dart'
    show voiceNoteClock, voiceNoteMaxDuration, whatsAppVoiceNoteFormat;
import '../services/page_videos.dart' show PageVideoIds;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../widgets/customer_language_tag.dart';
import '../widgets/page_video.dart';
import '../widgets/package_request_widgets.dart' show requestRefusalText;
import '../widgets/whatsapp_widgets.dart'
    show PackageVoiceNoteRecorder, VoiceNoteRecorder, WhatsAppVoicePlayer;

/// Reads a recorded file; tests give their own.
typedef RecordingReader = Future<Uint8List> Function(String path);

Future<Uint8List> _readFile(String path) => File(path).readAsBytes();

/// "Talk with {business}". While the name is hidden the screens pass "A
/// company", and "Parler avec Une entreprise" is not French.
String talkWithWords(AppLocalizations l10n, String business) =>
    l10n.rvmTalkWith(
      business == l10n.toUsFormACompany || business == l10n.hbnCompany
          ? l10n.rvmTheCompany
          : business,
    );

/// "Talk with {business}" (customer) or "Messages with the customer"
/// (business), with a red dot while something is unread. 48 px tall.
class RequestTalkButton extends StatelessWidget {
  const RequestTalkButton({
    super.key,
    required this.onTap,
    required this.unread,
    this.businessName = '',
    this.forBusiness = false,
  });

  final VoidCallback onTap;
  final bool unread;
  final String businessName;

  /// The business's own screen: "Messages with the customer".
  final bool forBusiness;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: SizedBox(
        width: double.infinity,
        child: OutlinedButton.icon(
          key: const Key('request-talk'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: onTap,
          icon: Stack(
            clipBehavior: Clip.none,
            children: [
              const Icon(Icons.chat_bubble_outline, size: 20),
              if (unread)
                Positioned(
                  right: -4,
                  top: -4,
                  child: Container(
                    key: const Key('request-talk-dot'),
                    width: 10,
                    height: 10,
                    decoration: const BoxDecoration(
                      color: AppColors.errorRed,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
            ],
          ),
          label: Text(
            forBusiness
                ? l10n.rvmBusinessTitle
                : talkWithWords(l10n, businessName),
          ),
        ),
      ),
    );
  }
}

/// Opens the conversation; answers when it closes.
Future<void> openRequestMessages(
  BuildContext context, {
  required String requestId,
  required bool asCustomer,
  String businessName = '',
  String businessId = '',
  String token = '',
  String askId = '',
  bool phoneHidden = false,
  String chosenBusinessName = '',
  String customerLanguage = '',
  PackageRequestService? service,
}) => Navigator.of(context).push<void>(
  MaterialPageRoute<void>(
    builder: (_) => RequestMessagesScreen(
      requestId: requestId,
      asCustomer: asCustomer,
      businessName: businessName,
      businessId: businessId,
      token: token,
      askId: askId,
      phoneHidden: phoneHidden,
      chosenBusinessName: chosenBusinessName,
      customerLanguage: customerLanguage,
      service: service,
    ),
  ),
);

/// The conversation of one request (docs/REQUEST_VOICE.md): bubbles, a slim
/// composer with a 64 px hold-to-talk microphone. Read again every 15 s while
/// it is open.
class RequestMessagesScreen extends StatefulWidget {
  const RequestMessagesScreen({
    super.key,
    required this.requestId,
    required this.asCustomer,
    this.businessName = '',
    this.businessId = '',
    this.token = '',
    this.askId = '',
    this.phoneHidden = false,
    this.chosenBusinessName = '',
    this.customerLanguage = '',
    this.service,
    this.recorderFactory,
    this.readRecording = _readFile,
    this.refreshEvery = requestMessagesRefreshEvery,
    this.clock = DateTime.now,
  });

  final String requestId;
  final bool asCustomer;
  final String businessName;
  final String businessId;
  final String token;
  final String askId;

  /// Customer, before choosing this business: "Your phone number stays
  /// hidden until you choose a business."
  final bool phoneHidden;

  /// The business the customer chose instead, for "You chose {business}".
  final String chosenBusinessName;

  /// Business: the language the customer writes in, so staff know how to
  /// answer. Never shown to the customer.
  final String customerLanguage;
  final PackageRequestService? service;
  final VoiceNoteRecorder Function()? recorderFactory;
  final RecordingReader readRecording;
  final Duration refreshEvery;

  /// Now; tests set it.
  final DateTime Function() clock;

  @override
  State<RequestMessagesScreen> createState() => _RequestMessagesScreenState();
}

class _RequestMessagesScreenState extends State<RequestMessagesScreen> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();
  late final VoiceNoteRecorder _recorder =
      (widget.recorderFactory ?? PackageVoiceNoteRecorder.new)();
  final _text = TextEditingController();
  final _scroll = ScrollController();

  RequestMessagesList? _list;
  bool _loadFailed = false;
  bool _sending = false;
  String _problem = '';
  int _ticket = 0;
  Timer? _refresh;
  Timer? _tick;

  // Recording.
  bool _holding = false;
  bool _recording = false;
  bool _cancelArmed = false;
  DateTime? _startedAt;
  Duration _elapsed = Duration.zero;

  @override
  void initState() {
    super.initState();
    _text.addListener(() => setState(() {}));
    _refresh = Timer.periodic(widget.refreshEvery, (_) {
      if (mounted && !_sending && !_recording) unawaited(_fetch());
    });
    unawaited(_fetch());
  }

  @override
  void dispose() {
    _refresh?.cancel();
    _tick?.cancel();
    _text.dispose();
    _scroll.dispose();
    unawaited(_recorder.cancel().catchError((Object _) {}));
    unawaited(_recorder.dispose());
    super.dispose();
  }

  Future<void> _fetch() async {
    final ticket = ++_ticket;
    try {
      final list = await _service
          .listRequestMessages(
            requestMessagesListPayload(
              requestId: widget.requestId,
              businessId: widget.businessId,
              token: widget.token,
              askId: widget.askId,
            ),
          )
          .timeout(const Duration(seconds: 25));
      if (!mounted || ticket != _ticket) return;
      final grew = list.messages.length != (_list?.messages.length ?? -1);
      setState(() {
        _list = list;
        _loadFailed = false;
      });
      if (grew) _toBottom();
    } catch (_) {
      if (!mounted || ticket != _ticket) return;
      // A later read that fails keeps what is on screen.
      if (_list == null) setState(() => _loadFailed = true);
    }
  }

  void _toBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      }
    });
  }

  String _words(Object error) {
    final l10n = AppLocalizations.of(context)!;
    if (error is RequestFailure) return requestRefusalText(l10n, error.refusal);
    return requestRefusalText(l10n, const RequestRefusal(code: 'unknown'));
  }

  Future<void> _sendPayload(Map<String, Object?> payload) async {
    setState(() {
      _sending = true;
      _problem = '';
    });
    try {
      await _service.sendRequestMessage(payload);
      if (!mounted) return;
      setState(() => _sending = false);
      await _fetch();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _problem = _words(error);
      });
    }
  }

  Future<void> _sendText() async {
    if (_sending) return;
    final l10n = AppLocalizations.of(context)!;
    final code = requestMessageTextProblem(_text.text);
    if (code != null) {
      setState(
        () => _problem = code == 'message_empty'
            ? l10n.rvmErrEmpty
            : l10n.rvmErrTooLong,
      );
      return;
    }
    final text = _text.text;
    _text.clear();
    await _sendPayload(
      requestMessageTextPayload(
        requestId: widget.requestId,
        text: text,
        businessId: widget.businessId,
        token: widget.token,
        askId: widget.askId,
      ),
    );
    // A refused text comes back to be edited.
    if (mounted && _problem.isNotEmpty && _text.text.isEmpty) {
      _text.text = text;
    }
  }

  // -------------------------------------------------------------------------
  // Hold to talk.
  // -------------------------------------------------------------------------

  Future<void> _startHold() async {
    if (_sending || _recording || _holding) return;
    final l10n = AppLocalizations.of(context)!;
    _holding = true;
    try {
      if (!await _recorder.hasPermission()) {
        _holding = false;
        if (mounted) setState(() => _problem = l10n.rvmMicBlocked);
        return;
      }
      await _recorder.start();
    } catch (_) {
      _holding = false;
      if (mounted) setState(() => _problem = l10n.rvmMicBlocked);
      return;
    }
    if (!mounted) return;
    // Let go before the microphone was ready: nothing to keep.
    if (!_holding) {
      await _recorder.cancel();
      return;
    }
    _startedAt = widget.clock();
    setState(() {
      _recording = true;
      _cancelArmed = false;
      _elapsed = Duration.zero;
      _problem = '';
    });
    _tick = Timer.periodic(const Duration(milliseconds: 250), (_) {
      final at = _startedAt;
      if (!mounted || at == null) return;
      final elapsed = widget.clock().difference(at);
      setState(() => _elapsed = elapsed);
      if (elapsed >= voiceNoteMaxDuration) unawaited(_endHold(cancel: false));
    });
  }

  void _moveHold(LongPressMoveUpdateDetails details) {
    if (!_recording) return;
    final armed = details.offsetFromOrigin.dx < -80;
    if (armed != _cancelArmed) setState(() => _cancelArmed = armed);
  }

  Future<void> _endHold({required bool cancel}) async {
    _holding = false;
    if (!_recording) return;
    final l10n = AppLocalizations.of(context)!;
    final at = _startedAt;
    final length = at == null ? _elapsed : widget.clock().difference(at);
    _tick?.cancel();
    setState(() {
      _recording = false;
      _cancelArmed = false;
      _startedAt = null;
    });
    if (cancel) {
      await _recorder.cancel();
      return;
    }
    final path = await _recorder.stop();
    final code = requestVoiceProblem(length);
    if (path == null || code != null) {
      if (mounted) {
        setState(
          () => _problem = code == 'voice_too_long'
              ? l10n.rvmErrVoiceLong
              : l10n.rvmErrVoiceShort,
        );
      }
      return;
    }
    final Uint8List bytes;
    try {
      bytes = await widget.readRecording(path);
    } catch (_) {
      if (mounted) setState(() => _problem = l10n.prqErrGeneric);
      return;
    }
    if (!mounted) return;
    await _sendPayload(
      requestMessageVoicePayload(
        requestId: widget.requestId,
        audio: bytes,
        mime: whatsAppVoiceNoteFormat.mimeType,
        durationMs: length.inMilliseconds,
        businessId: widget.businessId,
        token: widget.token,
        askId: widget.askId,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Build.
  // -------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final list = _list;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.asCustomer
              ? talkWithWords(l10n, widget.businessName)
              : l10n.rvmBusinessTitle,
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            // "How this page works" (docs/PAGE_VIDEOS.md), customers only.
            if (widget.asCustomer)
              const PageVideoButton(
                pageId: PageVideoIds.messages,
                padding: EdgeInsets.fromLTRB(16, 12, 16, 0),
              ),
            if (widget.asCustomer)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Text(
                  [
                    l10n.rvmOnlyYouAnd(widget.businessName),
                    if (widget.phoneHidden) l10n.rvmPhoneHidden,
                  ].join(' '),
                  key: const Key('messages-note'),
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.35,
                    color: AppColors.muted,
                  ),
                ),
              )
            else if (widget.customerLanguage.isNotEmpty)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: CustomerLanguageTag(
                  language: widget.customerLanguage,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                ),
              ),
            Expanded(child: _body(l10n, list)),
            if (list != null && !list.open) _closedBox(l10n, list),
            if (list != null && list.composerOpen) _composer(l10n),
          ],
        ),
      ),
    );
  }

  Widget _body(AppLocalizations l10n, RequestMessagesList? list) {
    if (list == null) {
      if (_loadFailed) {
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  l10n.prqErrGeneric,
                  key: const Key('messages-load-failed'),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.md),
                OutlinedButton(
                  onPressed: () {
                    setState(() => _loadFailed = false);
                    unawaited(_fetch());
                  },
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(120, 48),
                  ),
                  child: Text(l10n.prqRetry),
                ),
              ],
            ),
          ),
        );
      }
      return const Center(child: CircularProgressIndicator());
    }
    if (list.messages.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Text(
            l10n.rvmEmpty,
            key: const Key('messages-empty'),
            style: const TextStyle(fontSize: 14, color: AppColors.muted),
          ),
        ),
      );
    }
    return ListView.builder(
      key: const Key('messages-list'),
      controller: _scroll,
      padding: const EdgeInsets.all(16),
      itemCount: list.messages.length,
      itemBuilder: (context, i) => _Bubble(
        message: list.messages[i],
        mine: list.messages[i].mineFor(asCustomer: widget.asCustomer),
      ),
    );
  }

  Widget _closedBox(AppLocalizations l10n, RequestMessagesList list) {
    final note = requestMessagesClosedNote(
      open: list.open,
      closedReason: list.closedReason,
    );
    final chosen = widget.chosenBusinessName.trim();
    final text = widget.asCustomer
        ? (note == RequestMessagesClosedNote.choseOther && chosen.isNotEmpty
              ? l10n.rvmChoseClosed(chosen)
              : l10n.rvmClosedSupport)
        : l10n.rvmClosedBusiness;
    final support =
        widget.asCustomer &&
        !(note == RequestMessagesClosedNote.choseOther && chosen.isNotEmpty);
    return Container(
      key: const Key('messages-closed'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      color: AppColors.cream,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            text,
            style: const TextStyle(
              fontSize: 14,
              height: 1.35,
              color: AppColors.ink,
            ),
          ),
          if (support)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: OutlinedButton(
                key: const Key('messages-support'),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48)),
                onPressed: () => Navigator.of(context).pushNamed('/support'),
                child: Text(l10n.rvmContactSupport),
              ),
            ),
        ],
      ),
    );
  }

  Widget _composer(AppLocalizations l10n) {
    final typed = _text.text.trim().isNotEmpty;
    return Container(
      key: const Key('messages-composer'),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      decoration: const BoxDecoration(
        color: AppColors.paper,
        border: Border(top: BorderSide(color: AppColors.rule)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_problem.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: Text(
                _problem,
                key: const Key('messages-problem'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.errorRed,
                ),
              ),
            ),
          Row(
            children: [
              Expanded(child: _recording ? _recordingBox(l10n) : _field(l10n)),
              const SizedBox(width: AppSpacing.sm),
              if (typed && !_recording) _sendButton(l10n) else _mic(),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              _recording
                  ? l10n.rvmLetGoSend
                  : typed
                  ? ''
                  : l10n.rvmHoldToTalk,
              key: const Key('messages-hint'),
              textAlign: TextAlign.end,
              style: const TextStyle(fontSize: 14, color: AppColors.muted),
            ),
          ),
        ],
      ),
    );
  }

  Widget _field(AppLocalizations l10n) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 48),
    child: TextField(
      key: const Key('messages-field'),
      controller: _text,
      minLines: 1,
      maxLines: 4,
      textCapitalization: TextCapitalization.sentences,
      style: const TextStyle(fontSize: 16),
      decoration: InputDecoration(
        hintText: l10n.rvmTypeHint,
        isDense: false,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
      ),
    ),
  );

  /// Replaces the text box while the mic is held: same height, no card.
  Widget _recordingBox(AppLocalizations l10n) => Container(
    key: const Key('messages-recording'),
    constraints: const BoxConstraints(minHeight: 48),
    padding: const EdgeInsets.symmetric(horizontal: 16),
    decoration: BoxDecoration(
      border: Border.all(
        color: _cancelArmed ? AppColors.errorRed : AppColors.rule,
      ),
      borderRadius: BorderRadius.circular(24),
    ),
    child: Row(
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: const BoxDecoration(
            color: AppColors.errorRed,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(width: 8),
        Text(
          voiceNoteClock(_elapsed),
          key: const Key('messages-timer'),
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w700,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            l10n.rvmSlideCancel,
            key: const Key('messages-slide'),
            textAlign: TextAlign.end,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: _cancelArmed ? AppColors.errorRed : AppColors.muted,
            ),
          ),
        ),
      ],
    ),
  );

  Widget _sendButton(AppLocalizations l10n) => SizedBox(
    width: 64,
    height: 64,
    child: IconButton.filled(
      key: const Key('messages-send'),
      tooltip: l10n.rvmSend,
      onPressed: _sending ? null : _sendText,
      icon: _sending
          ? const SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
              ),
            )
          : const Icon(Icons.send, size: 28),
    ),
  );

  Widget _mic() => GestureDetector(
    key: const Key('messages-mic'),
    behavior: HitTestBehavior.opaque,
    onLongPressStart: (_) => unawaited(_startHold()),
    onLongPressMoveUpdate: _moveHold,
    onLongPressEnd: (_) => unawaited(_endHold(cancel: _cancelArmed)),
    onLongPressCancel: () => unawaited(_endHold(cancel: true)),
    child: Semantics(
      button: true,
      label: AppLocalizations.of(context)!.rvmHoldToTalk,
      child: Container(
        width: 64,
        height: 64,
        decoration: BoxDecoration(
          color: _recording ? AppColors.errorRed : AppColors.cobalt,
          shape: BoxShape.circle,
        ),
        child: _sending
            ? const Padding(
                padding: EdgeInsets.all(20),
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                ),
              )
            : const Icon(Icons.mic, color: Colors.white, size: 30),
      ),
    ),
  );
}

/// One message: mine on the right, theirs on the left.
class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.mine});

  final RequestMessage message;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final fg = mine ? Colors.white : AppColors.ink;
    final Widget body;
    if (message.isVoice) {
      body = message.voiceGone
          ? Text(
              l10n.rvmVoiceExpired,
              key: Key('message-expired:${message.id}'),
              style: TextStyle(
                fontSize: 14,
                fontStyle: FontStyle.italic,
                color: fg,
              ),
            )
          : WhatsAppVoicePlayer(
              url: message.audioUrl,
              color: fg,
              durationSeconds: (message.durationMs / 1000).round(),
            );
    } else {
      body = Text(
        message.text,
        style: TextStyle(fontSize: 16, height: 1.35, color: fg),
      );
    }
    final sender = !message.fromCustomer && message.byName.isNotEmpty
        ? l10n.rvmSentBy(message.byName)
        : '';
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        key: Key('message:${message.id}'),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.8,
        ),
        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: mine ? AppColors.cobalt : AppColors.cream,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm + 4),
          border: mine ? null : Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (sender.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 2),
                child: Text(
                  sender,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: fg.withValues(alpha: 0.8),
                  ),
                ),
              ),
            body,
            const SizedBox(height: 4),
            Text(
              requestMessageStamp(message.createdAtMs),
              style: TextStyle(fontSize: 14, color: fg.withValues(alpha: 0.75)),
            ),
          ],
        ),
      ),
    );
  }
}
