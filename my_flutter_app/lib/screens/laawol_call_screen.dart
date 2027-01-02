import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/laawol_call_engine.dart';
import '../services/laawol_calls.dart';
import '../services/whatsapp_conversations.dart'
    show voiceNoteMaxDuration, whatsAppVoiceNoteFormat;
import '../theme/app_motion.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/whatsapp_widgets.dart'
    show PackageVoiceNoteRecorder, VoiceNoteRecorder;

/// The approved look of calls (canvas "Laawol calls design"): Laawol teal.
abstract final class LaawolCallColors {
  static const teal = Color(0xFF0D9488);
  static const tealDeep = Color(0xFF0B3B38);
  static const screen = Color(0xFF082F2D);
  static const status = Color(0xFFA7F3D0);
  static const border = Color(0xFFB8D7D3);
  static const end = Color(0xFFDC2626);
  static const warnBg = Color(0xFFFEF3C7);
  static const warnText = Color(0xFF7A4B00);

  static const gradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [teal, tealDeep],
  );
}

Future<bool> _openOutside(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

Future<Uint8List> _readFile(String path) => File(path).readAsBytes();

/// What calls use, given once above the screens; tests put fakes here.
/// Without a scope the real callables, Twilio, the `record` microphone and
/// the phone's own apps are used.
class LaawolCallsScope extends InheritedWidget {
  const LaawolCallsScope({
    super.key,
    required super.child,
    this.api,
    this.engineFactory,
    this.recorderFactory,
    this.readRecording,
    this.openLink,
    this.customerPhone,
  });

  final LaawolCallsApi? api;
  final LaawolCallEngine Function()? engineFactory;
  final VoiceNoteRecorder Function()? recorderFactory;
  final Future<Uint8List> Function(String path)? readRecording;
  final Future<bool> Function(Uri uri)? openLink;

  /// The caller's own number; read from the account when null.
  final String? customerPhone;

  static LaawolCallsScope? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<LaawolCallsScope>();

  static LaawolCallsApi? _defaultApi;

  /// The callables (the scope's, else the real ones).
  static LaawolCallsApi apiOf(BuildContext context) =>
      maybeOf(context)?.api ?? (_defaultApi ??= FirebaseLaawolCallsApi());

  @override
  bool updateShouldNotify(LaawolCallsScope oldWidget) =>
      api != oldWidget.api ||
      engineFactory != oldWidget.engineFactory ||
      recorderFactory != oldWidget.recorderFactory ||
      openLink != oldWidget.openLink ||
      customerPhone != oldWidget.customerPhone;
}

/// How the calling screen closed.
enum LaawolCallOutcome {
  /// The switch is off on the server: the buttons fall back to today's.
  callsOff,
  done,

  /// A business's call to its customer: staff tapped **Send a message**;
  /// the caller opens "Messages with the customer" on the request.
  sendMessage,
}

/// Opens the full-screen call to [target]; answers how it closed.
Future<LaawolCallOutcome?> openLaawolCall(
  BuildContext context,
  LaawolCallTarget target,
) {
  final scope = LaawolCallsScope.maybeOf(context);
  final api = LaawolCallsScope.apiOf(context);
  // Root navigator: the call covers the whole screen, tab bar included.
  return Navigator.of(context, rootNavigator: true).push<LaawolCallOutcome>(
    MaterialPageRoute<LaawolCallOutcome>(
      fullscreenDialog: true,
      builder: (_) => LaawolCallScreen(
        target: target,
        api: api,
        engineFactory: scope?.engineFactory,
        recorderFactory: scope?.recorderFactory,
        readRecording: scope?.readRecording,
        openLink: scope?.openLink,
      ),
    ),
  );
}

/// Where the call is.
enum LaawolCallPhase {
  connecting,
  ringing,
  inCall,

  /// Hung up; asking the server what happened.
  ending,
  ended,
  missed,
  micDenied,
  failed,
  minutesUsed,

  /// A business's call to its customer was refused with its own words
  /// (docs/CALL_CUSTOMER.md "Errors").
  refused,
}

/// The calling screen (docs/LAAWOL_CALLS.md "Calling screen"): connecting,
/// ringing, the timer, then Call ended, or the No-answer screen with a
/// voice message, a WhatsApp and Call again.
///
/// The same screen carries a business's call to its customer
/// (docs/CALL_CUSTOMER.md, a target with a `requestId`): the customer's name
/// as title, "Call through Laawol", "Say: Hello, this is {company}.", and
/// **Send a message** in place of WhatsApp and the voice message.
class LaawolCallScreen extends StatefulWidget {
  const LaawolCallScreen({
    super.key,
    required this.target,
    required this.api,
    this.engineFactory,
    this.recorderFactory,
    this.readRecording,
    this.openLink,
    this.clock = DateTime.now,
    this.startTimeout = const Duration(seconds: 20),
    this.connectTimeout = const Duration(seconds: 45),
    this.ringTimeout = const Duration(seconds: 60),
    this.pollEvery = const Duration(seconds: 1),
  });

  final LaawolCallTarget target;
  final LaawolCallsApi api;
  final LaawolCallEngine Function()? engineFactory;
  final VoiceNoteRecorder Function()? recorderFactory;
  final Future<Uint8List> Function(String path)? readRecording;
  final Future<bool> Function(Uri uri)? openLink;
  final DateTime Function() clock;

  /// `startLaawolCall` / `startCustomerCall` answers within this.
  final Duration startTimeout;

  /// Connecting… gives up after this (never a spinner forever).
  final Duration connectTimeout;

  /// Ringing… gives up after this (the server's Dial stops at 25 s).
  final Duration ringTimeout;

  /// After hang-up `getLaawolCall` is read up to 3 times, this far apart.
  final Duration pollEvery;

  @override
  State<LaawolCallScreen> createState() => _LaawolCallScreenState();
}

class _LaawolCallScreenState extends State<LaawolCallScreen> {
  late final VoiceNoteRecorder _recorder =
      (widget.recorderFactory ?? PackageVoiceNoteRecorder.new)();
  LaawolCallEngine? _engine;
  StreamSubscription<LaawolCallEngineEvent>? _events;

  LaawolCallPhase _phase = LaawolCallPhase.connecting;

  /// The refusal of [LaawolCallPhase.refused].
  String _refusal = '';
  String _callId = '';
  int _maxSeconds = 900;
  bool _sawRinging = false;
  bool _sawConnected = false;
  bool _finishing = false;
  bool _muted = false;
  bool _speaker = false;
  DateTime? _connectedAt;
  int _elapsed = 0;
  int _endedSeconds = 0;
  Timer? _tick;
  Timer? _watchdog;

  /// Each call attempt; a late answer from an older one is dropped.
  int _attempt = 0;

  // Voice message after a missed call.
  bool _recording = false;
  bool _sendingVoice = false;
  bool _voiceSent = false;
  DateTime? _recordStartedAt;
  Duration _recordElapsed = Duration.zero;
  Timer? _recordTick;

  bool get _toCustomer => widget.target.toCustomer;

  /// Who is called: the company, or on a business's call the customer.
  String get _title =>
      _toCustomer ? widget.target.customerName : widget.target.businessName;

  bool get _live =>
      _phase == LaawolCallPhase.connecting ||
      _phase == LaawolCallPhase.ringing ||
      _phase == LaawolCallPhase.inCall;

  @override
  void initState() {
    super.initState();
    unawaited(_begin());
  }

  @override
  void dispose() {
    _tick?.cancel();
    _watchdog?.cancel();
    _recordTick?.cancel();
    unawaited(_events?.cancel());
    final engine = _engine;
    if (engine != null) {
      if (_live) unawaited(engine.hangUp().catchError((Object _) {}));
      unawaited(engine.dispose().catchError((Object _) {}));
    }
    unawaited(_recorder.cancel().catchError((Object _) {}));
    unawaited(_recorder.dispose().catchError((Object _) {}));
    super.dispose();
  }

  void _set(LaawolCallPhase phase) {
    if (mounted) setState(() => _phase = phase);
  }

  Future<void> _begin() async {
    final attempt = ++_attempt;
    _tick?.cancel();
    _watchdog?.cancel();
    final sub = _events;
    _events = null;
    if (sub != null) unawaited(sub.cancel());
    final old = _engine;
    _engine = null;
    if (old != null) unawaited(old.dispose().catchError((Object _) {}));
    // The first attempt starts from initState with everything fresh;
    // Call again / Try again start over.
    if (attempt > 1) {
      setState(() {
        _phase = LaawolCallPhase.connecting;
        _refusal = '';
        _callId = '';
        _sawRinging = false;
        _sawConnected = false;
        _finishing = false;
        _muted = false;
        _speaker = false;
        _connectedAt = null;
        _elapsed = 0;
        _endedSeconds = 0;
        _voiceSent = false;
      });
    }

    // The microphone is asked when the customer taps Call.
    bool allowed;
    try {
      allowed = await _recorder.hasPermission().timeout(
        const Duration(seconds: 60),
        onTimeout: () => false,
      );
    } catch (_) {
      allowed = false;
    }
    if (!mounted || attempt != _attempt) return;
    if (!allowed) return _set(LaawolCallPhase.micDenied);

    final LaawolCallStart start;
    try {
      start =
          await (_toCustomer
                  ? widget.api.startCustomerCall(
                      businessId: widget.target.businessId,
                      requestId: widget.target.requestId,
                    )
                  : widget.target.toLaawol
                  ? widget.api.startToLaawol(askToken: widget.target.askToken)
                  : widget.api.start(
                      businessId: widget.target.businessId,
                      source: widget.target.source,
                      askToken: widget.target.askToken,
                      countryId: widget.target.countryId,
                    ))
              .timeout(widget.startTimeout);
    } catch (error) {
      if (!mounted || attempt != _attempt) return;
      final code = laawolCallFailureFrom(error).code;
      if (_toCustomer) {
        if (!customerCallRefusals.contains(code)) {
          return _set(LaawolCallPhase.failed);
        }
        _refusal = code;
        return _set(LaawolCallPhase.refused);
      }
      if (code == LaawolCallError.callsOff) {
        Navigator.of(context).pop(LaawolCallOutcome.callsOff);
        return;
      }
      return _set(
        code == LaawolCallError.minutesUsed
            ? LaawolCallPhase.minutesUsed
            : LaawolCallPhase.failed,
      );
    }
    if (!mounted || attempt != _attempt) return;
    _callId = start.callId;
    _maxSeconds = start.maxSeconds;

    final engine = (widget.engineFactory ?? TwilioVoiceCallEngine.new)();
    _engine = engine;
    _events = engine.events.listen((e) => _onEvent(attempt, e));
    _watchdog = Timer(widget.connectTimeout, () {
      if (attempt == _attempt && _phase == LaawolCallPhase.connecting) {
        unawaited(_hangUp());
      }
    });
    try {
      await engine
          .connect(token: start.token, params: {'callId': start.callId})
          .timeout(widget.connectTimeout);
    } catch (_) {
      if (!mounted || attempt != _attempt) return;
      // Its own "ended" from this hang-up is not a call that ended.
      _finishing = true;
      _watchdog?.cancel();
      unawaited(engine.hangUp().catchError((Object _) {}));
      return _set(LaawolCallPhase.failed);
    }
  }

  void _onEvent(int attempt, LaawolCallEngineEvent event) {
    if (!mounted || attempt != _attempt || _finishing) return;
    switch (event) {
      case LaawolCallEngineEvent.ringing:
        _sawRinging = true;
        if (_phase == LaawolCallPhase.connecting) {
          _watchdog?.cancel();
          _watchdog = Timer(widget.ringTimeout, () {
            if (attempt == _attempt && _phase == LaawolCallPhase.ringing) {
              unawaited(_hangUp());
            }
          });
          _set(LaawolCallPhase.ringing);
        }
      case LaawolCallEngineEvent.connected:
        if (_sawConnected) return;
        _sawConnected = true;
        _watchdog?.cancel();
        _connectedAt = widget.clock();
        _tick = Timer.periodic(const Duration(seconds: 1), (_) => _onTick());
        _set(LaawolCallPhase.inCall);
      case LaawolCallEngineEvent.ended:
        unawaited(_finish());
      case LaawolCallEngineEvent.failed:
        if (_sawConnected || _sawRinging) {
          unawaited(_finish());
        } else {
          _watchdog?.cancel();
          _set(LaawolCallPhase.failed);
        }
    }
  }

  void _onTick() {
    final at = _connectedAt;
    if (!mounted || at == null) return;
    final elapsed = widget.clock().difference(at).inSeconds;
    setState(() => _elapsed = elapsed);
    // The server's Dial cuts the call at the limit too.
    if (elapsed >= _maxSeconds) unawaited(_hangUp());
  }

  Future<void> _hangUp() async {
    final engine = _engine;
    if (engine != null) {
      try {
        await engine.hangUp().timeout(const Duration(seconds: 5));
      } catch (_) {}
    }
    await _finish();
  }

  /// Hung up (either side): the server says whether it was answered.
  Future<void> _finish() async {
    if (_finishing || !mounted) return;
    _finishing = true;
    final attempt = _attempt;
    _tick?.cancel();
    _watchdog?.cancel();
    final at = _connectedAt;
    final localSeconds = at == null
        ? 0
        : widget.clock().difference(at).inSeconds;
    _set(LaawolCallPhase.ending);
    var state = const LaawolCallState();
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(widget.pollEvery);
      if (!mounted || attempt != _attempt) return;
      try {
        state = await widget.api
            .get(_callId)
            .timeout(const Duration(seconds: 5));
      } catch (_) {}
      if (!mounted || attempt != _attempt) return;
      if (state.settled) break;
    }
    final end = laawolCallEnd(
      serverStatus: state.status,
      sawConnected: _sawConnected,
      sawRinging: _sawRinging,
    );
    setState(() {
      _endedSeconds = state.seconds > 0 ? state.seconds : localSeconds;
      _phase = switch (end) {
        LaawolCallEnd.answered => LaawolCallPhase.ended,
        LaawolCallEnd.missed => LaawolCallPhase.missed,
        LaawolCallEnd.failed => LaawolCallPhase.failed,
      };
    });
  }

  Future<void> _toggleMute() async {
    final next = !_muted;
    setState(() => _muted = next);
    try {
      await _engine?.setMuted(next);
    } catch (_) {
      if (mounted) setState(() => _muted = !next);
    }
  }

  Future<void> _toggleSpeaker() async {
    final next = !_speaker;
    setState(() => _speaker = next);
    try {
      await _engine?.setSpeaker(next);
    } catch (_) {
      if (mounted) setState(() => _speaker = !next);
    }
  }

  Future<void> _whatsApp() async {
    final uri = widget.target.whatsApp;
    if (uri == null) return;
    // Laawol's own chat is not a company contact tap.
    if (!widget.target.toLaawol) _logWhatsAppTap();
    final l10n = AppLocalizations.of(context)!;
    var opened = false;
    try {
      opened = await (widget.openLink ?? _openOutside)(uri);
    } catch (_) {
      opened = false;
    }
    if (!opened && mounted) showErrorSnackBar(context, l10n.pkgCouldNotOpenApp);
  }

  void _logWhatsAppTap() {
    widget.api.logTap(
      businessId: widget.target.businessId,
      kind: LaawolTapKind.whatsApp,
      source: widget.target.source,
      askToken: widget.target.askToken,
      countryId: widget.target.countryId,
    );
  }

  void _close() => Navigator.of(context).pop(LaawolCallOutcome.done);

  void _sendMessage() =>
      Navigator.of(context).pop(LaawolCallOutcome.sendMessage);

  // ---- Voice message ---------------------------------------------------------

  Future<void> _startRecording() async {
    if (_recording || _sendingVoice) return;
    final l10n = AppLocalizations.of(context)!;
    try {
      if (!await _recorder.hasPermission()) {
        if (mounted) showErrorSnackBar(context, l10n.rvmMicBlocked);
        return;
      }
      await _recorder.start();
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.rvmMicBlocked);
      return;
    }
    if (!mounted) return;
    _recordStartedAt = widget.clock();
    setState(() {
      _recording = true;
      _recordElapsed = Duration.zero;
    });
    _recordTick = Timer.periodic(const Duration(milliseconds: 250), (_) {
      final at = _recordStartedAt;
      if (!mounted || at == null) return;
      final elapsed = widget.clock().difference(at);
      setState(() => _recordElapsed = elapsed);
      if (elapsed >= voiceNoteMaxDuration) unawaited(_sendRecording());
    });
  }

  Future<void> _discardRecording() async {
    _recordTick?.cancel();
    setState(() => _recording = false);
    try {
      await _recorder.cancel();
    } catch (_) {}
  }

  Future<void> _sendRecording() async {
    if (!_recording || _sendingVoice) return;
    final l10n = AppLocalizations.of(context)!;
    _recordTick?.cancel();
    final at = _recordStartedAt;
    final length = at == null ? _recordElapsed : widget.clock().difference(at);
    setState(() {
      _recording = false;
      _sendingVoice = true;
    });
    try {
      final path = await _recorder.stop();
      if (path == null || length < const Duration(seconds: 1)) {
        if (mounted) showErrorSnackBar(context, l10n.rvmErrVoiceShort);
        return;
      }
      final bytes = await (widget.readRecording ?? _readFile)(path);
      final stored = await widget.api
          .uploadVoice(
            callId: _callId,
            bytes: bytes,
            extension: whatsAppVoiceNoteFormat.extension,
            mimeType: whatsAppVoiceNoteFormat.mimeType,
          )
          .timeout(const Duration(seconds: 60));
      await widget.api
          .attachVoice(callId: _callId, storagePath: stored)
          .timeout(const Duration(seconds: 20));
      if (mounted) setState(() => _voiceSent = true);
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _sendingVoice = false);
    }
  }

  // ---- Build -----------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return PopScope(
      canPop: !_live,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_hangUp());
      },
      child: Scaffold(
        key: const Key('laawol-call-screen'),
        backgroundColor: LaawolCallColors.screen,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(child: _badge(l10n)),
                const SizedBox(height: 28),
                Expanded(child: SingleChildScrollView(child: _middle(l10n))),
                ..._bottom(l10n),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _badge(AppLocalizations l10n) => Container(
    key: const Key('laawol-call-badge'),
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
    decoration: BoxDecoration(
      color: LaawolCallColors.tealDeep,
      borderRadius: BorderRadius.circular(999),
      border: Border.all(color: LaawolCallColors.teal),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Icon(Icons.verified_outlined, size: 16, color: Colors.white),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            _toCustomer ? l10n.cclBadge : l10n.lwcFreeCallBadge,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 13,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    ),
  );

  Widget _company() {
    final name = _title;
    return Column(
      children: [
        Container(
          width: 96,
          height: 96,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: LaawolCallColors.tealDeep,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: LaawolCallColors.teal, width: 2),
          ),
          child: Text(
            laawolInitials(name),
            style: const TextStyle(
              color: Colors.white,
              fontSize: 34,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          name,
          key: const Key('laawol-call-company'),
          textAlign: TextAlign.center,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 24,
            fontWeight: FontWeight.w800,
          ),
        ),
      ],
    );
  }

  Text _status(String text, {Key? key}) => Text(
    text,
    key: key ?? const Key('laawol-call-status'),
    textAlign: TextAlign.center,
    style: const TextStyle(
      color: LaawolCallColors.status,
      fontSize: 18,
      fontWeight: FontWeight.w700,
      fontFeatures: [FontFeature.tabularFigures()],
    ),
  );

  Text _plain(String text, {Key? key, double size = 15}) => Text(
    text,
    key: key,
    textAlign: TextAlign.center,
    style: TextStyle(color: Colors.white, fontSize: size, height: 1.35),
  );

  Widget _middle(AppLocalizations l10n) {
    final name = _title;
    switch (_phase) {
      case LaawolCallPhase.connecting:
      case LaawolCallPhase.ringing:
      case LaawolCallPhase.inCall:
      case LaawolCallPhase.ending:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 10),
            _status(switch (_phase) {
              LaawolCallPhase.connecting => l10n.lwcConnecting,
              LaawolCallPhase.ringing => l10n.lwcRinging,
              LaawolCallPhase.ending => l10n.lwcCallEnded,
              _ => laawolCallClock(_elapsed),
            }),
            if (_phase == LaawolCallPhase.inCall &&
                laawolOneMinuteLeft(_elapsed, _maxSeconds))
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: _warning(
                  l10n.lwcOneMinuteLeft,
                  key: const Key('laawol-call-one-minute'),
                ),
              ),
          ],
        );
      case LaawolCallPhase.ended:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 10),
            _status(
              l10n.lwcCallEndedTime(laawolCallClock(_endedSeconds)),
              key: const Key('laawol-call-ended'),
            ),
          ],
        );
      case LaawolCallPhase.missed when _toCustomer:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 12),
            _plain(
              l10n.cclDidNotAnswer(name),
              key: const Key('laawol-call-missed'),
              size: 18,
            ),
          ],
        );
      case LaawolCallPhase.missed:
        final masked = laawolMaskedPhone(widget.target.customerPhone);
        return Column(
          children: [
            _company(),
            const SizedBox(height: 12),
            _plain(
              l10n.lwcDidNotAnswer(name),
              key: const Key('laawol-call-missed'),
              size: 18,
            ),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: LaawolCallColors.tealDeep,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: const BoxDecoration(
                      color: Color(0xFF16A34A),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.check, color: Colors.white),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.lwcCallYouBack,
                          key: const Key('laawol-call-back-line'),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          masked.isEmpty
                              ? l10n.lwcWeSentThem
                              : '${l10n.lwcWeSentThem} $masked',
                          key: const Key('laawol-call-sent-number'),
                          style: const TextStyle(
                            color: LaawolCallColors.status,
                            fontSize: 14,
                            height: 1.35,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (_voiceSent) ...[
              const SizedBox(height: 16),
              _status(
                l10n.lwcVoiceSent,
                key: const Key('laawol-call-voice-sent'),
              ),
            ],
          ],
        );
      case LaawolCallPhase.micDenied:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 24),
            const Icon(Icons.mic_off, color: LaawolCallColors.status, size: 44),
            const SizedBox(height: 12),
            _plain(
              l10n.lwcAllowMic,
              key: const Key('laawol-call-mic-denied'),
              size: 18,
            ),
          ],
        );
      case LaawolCallPhase.failed:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 24),
            const Icon(
              Icons.wifi_off,
              color: LaawolCallColors.status,
              size: 44,
            ),
            const SizedBox(height: 12),
            _plain(
              l10n.lwcCouldNotConnect,
              key: const Key('laawol-call-failed'),
              size: 18,
            ),
          ],
        );
      case LaawolCallPhase.minutesUsed:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 24),
            _warning(
              l10n.lwcMinutesUsed,
              key: const Key('laawol-call-minutes-used'),
            ),
          ],
        );
      case LaawolCallPhase.refused:
        return Column(
          children: [
            _company(),
            const SizedBox(height: 24),
            _warning(
              customerCallErrorText(l10n, _refusal),
              key: const Key('laawol-call-refused'),
            ),
          ],
        );
    }
  }

  Widget _warning(String text, {Key? key}) => Container(
    key: key,
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
    decoration: BoxDecoration(
      color: LaawolCallColors.warnBg,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Text(
      text,
      textAlign: TextAlign.center,
      style: const TextStyle(
        color: LaawolCallColors.warnText,
        fontSize: 15,
        fontWeight: FontWeight.w700,
        height: 1.35,
      ),
    ),
  );

  List<Widget> _bottom(AppLocalizations l10n) {
    final hasWhatsApp = widget.target.whatsApp != null;
    switch (_phase) {
      case LaawolCallPhase.connecting:
      case LaawolCallPhase.ringing:
      case LaawolCallPhase.inCall:
      case LaawolCallPhase.ending:
        final ending = _phase == LaawolCallPhase.ending;
        return [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _RoundButton(
                key: const Key('laawol-call-mute'),
                icon: _muted ? Icons.mic_off : Icons.mic_none,
                label: l10n.lwcMute,
                on: _muted,
                onTap: ending ? null : _toggleMute,
              ),
              _RoundButton(
                key: const Key('laawol-call-end'),
                icon: Icons.call_end,
                label: l10n.lwcEndCall,
                size: 80,
                color: LaawolCallColors.end,
                onTap: ending ? null : () => unawaited(_hangUp()),
              ),
              _RoundButton(
                key: const Key('laawol-call-speaker'),
                icon: Icons.volume_up_outlined,
                label: l10n.lwcSpeaker,
                on: _speaker,
                onTap: ending ? null : _toggleSpeaker,
              ),
            ],
          ),
          if (!_toCustomer || widget.target.businessName.isNotEmpty) ...[
            const SizedBox(height: 18),
            Text(
              // A business's call: who to say they are (the customer's phone
              // shows Laawol's number, docs/CALL_CUSTOMER.md "Known limits").
              _toCustomer
                  ? l10n.cclSayHello(widget.target.businessName)
                  : l10n.lwcFooter,
              key: const Key('laawol-call-footer'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: LaawolCallColors.status,
                fontSize: 13,
                height: 1.35,
              ),
            ),
          ],
        ];
      case LaawolCallPhase.ended:
        return [
          LaawolPrimaryButton(
            key: const Key('laawol-call-close'),
            label: l10n.close,
            onTap: _close,
          ),
        ];
      case LaawolCallPhase.missed when _toCustomer:
        return [
          if (widget.target.canMessage) ...[
            LaawolPrimaryButton(
              key: const Key('laawol-call-message'),
              icon: Icons.chat_bubble_outline,
              label: l10n.cclSendMessage,
              onTap: _sendMessage,
            ),
            const SizedBox(height: 10),
          ],
          LaawolSecondaryButton(
            key: const Key('laawol-call-retry'),
            icon: Icons.refresh,
            label: l10n.tryAgain,
            onTap: _begin,
          ),
          const SizedBox(height: 4),
          TextButton(
            key: const Key('laawol-call-close'),
            onPressed: _close,
            style: TextButton.styleFrom(minimumSize: const Size(120, 48)),
            child: Text(
              l10n.close,
              style: const TextStyle(color: Colors.white, fontSize: 15),
            ),
          ),
        ];
      case LaawolCallPhase.missed:
        return [
          if (_recording)
            _recordingBar(l10n)
          else if (!_voiceSent)
            LaawolPrimaryButton(
              key: const Key('laawol-call-voice'),
              icon: Icons.mic_none,
              label: l10n.lwcLeaveVoice,
              busy: _sendingVoice,
              onTap: _sendingVoice ? null : _startRecording,
            ),
          const SizedBox(height: 10),
          if (hasWhatsApp) ...[
            LaawolSecondaryButton(
              key: const Key('laawol-call-whatsapp'),
              icon: Icons.chat_outlined,
              label: l10n.lwcSendWhatsApp,
              onTap: _whatsApp,
            ),
            const SizedBox(height: 10),
          ],
          LaawolSecondaryButton(
            key: const Key('laawol-call-again'),
            icon: Icons.call_outlined,
            label: l10n.lwcCallAgain,
            onTap: _recording || _sendingVoice ? null : _begin,
          ),
          const SizedBox(height: 4),
          TextButton(
            key: const Key('laawol-call-close'),
            onPressed: _close,
            style: TextButton.styleFrom(minimumSize: const Size(120, 48)),
            child: Text(
              l10n.close,
              style: const TextStyle(color: Colors.white, fontSize: 15),
            ),
          ),
        ];
      case LaawolCallPhase.micDenied:
      case LaawolCallPhase.minutesUsed:
      case LaawolCallPhase.failed:
      case LaawolCallPhase.refused:
        return [
          if (_toCustomer && widget.target.canMessage) ...[
            LaawolPrimaryButton(
              key: const Key('laawol-call-message'),
              icon: Icons.chat_bubble_outline,
              label: l10n.cclSendMessage,
              onTap: _sendMessage,
            ),
            const SizedBox(height: 10),
          ],
          if (hasWhatsApp) ...[
            LaawolPrimaryButton(
              key: const Key('laawol-call-whatsapp'),
              icon: Icons.chat_outlined,
              label: l10n.lwcSendWhatsApp,
              onTap: _whatsApp,
            ),
            const SizedBox(height: 10),
          ],
          if (_phase == LaawolCallPhase.failed) ...[
            LaawolSecondaryButton(
              key: const Key('laawol-call-retry'),
              icon: Icons.refresh,
              label: l10n.tryAgain,
              onTap: _begin,
            ),
            const SizedBox(height: 10),
          ],
          LaawolSecondaryButton(
            key: const Key('laawol-call-close'),
            label: l10n.close,
            onTap: _close,
          ),
        ];
    }
  }

  Widget _recordingBar(AppLocalizations l10n) => Container(
    key: const Key('laawol-call-recording'),
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
    ),
    child: Row(
      children: [
        IconButton(
          key: const Key('laawol-voice-discard'),
          onPressed: _discardRecording,
          tooltip: l10n.waDiscardVoice,
          icon: const Icon(Icons.delete_outline),
        ),
        Container(
          width: 10,
          height: 10,
          decoration: const BoxDecoration(
            color: LaawolCallColors.end,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            l10n.waRecording(laawolCallClock(_recordElapsed.inSeconds)),
            style: const TextStyle(
              fontWeight: FontWeight.w700,
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
        ),
        IconButton.filled(
          key: const Key('laawol-voice-send'),
          onPressed: _sendRecording,
          tooltip: l10n.waSendVoice,
          style: IconButton.styleFrom(
            backgroundColor: LaawolCallColors.teal,
            minimumSize: const Size(48, 48),
          ),
          icon: const Icon(Icons.send, color: Colors.white),
        ),
      ],
    ),
  );
}

/// A round call control: 68 (Mute, Speaker) or 80 (End call), its word
/// under it.
class _RoundButton extends StatelessWidget {
  const _RoundButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.size = 68,
    this.color = LaawolCallColors.tealDeep,
    this.on = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final double size;
  final Color color;
  final bool on;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      toggled: size == 68 ? on : null,
      label: label,
      excludeSemantics: true,
      child: SizedBox(
        width: 92,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            PressableScale(
              onTap: onTap,
              scale: 0.94,
              child: Opacity(
                opacity: onTap == null ? 0.5 : 1,
                child: Container(
                  width: size,
                  height: size,
                  decoration: BoxDecoration(
                    color: on ? Colors.white : color,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    icon,
                    size: size * 0.4,
                    color: on ? LaawolCallColors.tealDeep : Colors.white,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The teal gradient button (Call free, Leave a voice message).
class LaawolPrimaryButton extends StatelessWidget {
  const LaawolPrimaryButton({
    super.key,
    required this.label,
    required this.onTap,
    this.icon,
    this.subtitle,
    this.height = 60,
    this.busy = false,
    this.shrinkLabel = false,
  });

  final String label;
  final String? subtitle;
  final IconData? icon;
  final VoidCallback? onTap;
  final double height;
  final bool busy;

  /// A compare row: the label shrinks to stay whole on one line ("Appel
  /// gratuit dans l'app" at 375 px, 12/30 tester) instead of ending in "…".
  /// A label that fits keeps its size.
  final bool shrinkLabel;

  Widget _title() {
    final text = Text(
      label,
      maxLines: 1,
      overflow: shrinkLabel ? TextOverflow.visible : TextOverflow.ellipsis,
      softWrap: !shrinkLabel,
      style: const TextStyle(
        color: Colors.white,
        fontSize: 17,
        fontWeight: FontWeight.w800,
      ),
    );
    if (!shrinkLabel) return text;
    return FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: text,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      enabled: onTap != null,
      label: subtitle == null ? label : '$label. $subtitle',
      excludeSemantics: true,
      child: PressableScale(
        onTap: onTap,
        scale: 0.98,
        child: Opacity(
          opacity: onTap == null && !busy ? 0.5 : 1,
          child: Container(
            constraints: BoxConstraints(minHeight: height),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              gradient: LaawolCallColors.gradient,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (busy)
                  const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                    ),
                  )
                else if (icon != null)
                  Icon(icon, color: Colors.white, size: 22),
                if (busy || icon != null) const SizedBox(width: 10),
                Flexible(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _title(),
                      if (subtitle != null)
                        Text(
                          subtitle!,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                            height: 1.25,
                          ),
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

/// The white button with the teal border (WhatsApp, Their number).
class LaawolSecondaryButton extends StatelessWidget {
  const LaawolSecondaryButton({
    super.key,
    required this.label,
    required this.onTap,
    this.icon,
    this.height = 48,
    this.semanticsLabel,
  });

  final String label;
  final IconData? icon;
  final VoidCallback? onTap;
  final double height;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      enabled: onTap != null,
      label: semanticsLabel ?? label,
      excludeSemantics: true,
      child: PressableScale(
        onTap: onTap,
        scale: 0.97,
        child: Opacity(
          opacity: onTap == null ? 0.5 : 1,
          child: Container(
            constraints: BoxConstraints(minHeight: height, minWidth: 44),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: LaawolCallColors.border),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 18, color: LaawolCallColors.tealDeep),
                  const SizedBox(width: 6),
                ],
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: LaawolCallColors.tealDeep,
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                    ),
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
