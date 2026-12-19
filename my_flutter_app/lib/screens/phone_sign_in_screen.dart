import 'dart:async';

import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuthException;
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../services/app_analytics.dart';
import '../services/phone_accounts.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/phone_number_validator.dart';
import '../widgets/app_back_button.dart';
import '../widgets/country_phone_field.dart';
import '../widgets/phone_account_widgets.dart';
import 'phone_verification_screen.dart' show phoneVerificationErrorText;

/// Everything the sign-in screen asks of the account, behind one interface
/// so the screen is widget-tested with a fake (the real one is AuthProvider).
abstract interface class PhoneSignInClient {
  Future<PhoneLoginChallenge> requestCode(PhoneCodeRequest request);

  /// Signs in (a typed or tracking request), or proves a number for the
  /// signed-in account ([LinkPhoneCodeRequest]).
  Future<PhoneCodeVerified> verifyCode({
    required PhoneCodeRequest request,
    required String challengeId,
    required String code,
  });

  /// Where the WhatsApp code got to; any error reads as pending.
  Future<WhatsAppDelivery> codeStatus(String challengeId);

  /// The SMS fallback: Firebase phone auth.
  Future<void> startSmsSignIn({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onSignedIn,
    required ValueChanged<Object> onFailed,
    required bool Function() shouldCompleteAutomaticSignIn,
    int? resendToken,
  });

  Future<void> completeSmsSignIn({
    required String verificationId,
    required String smsCode,
  });
}

class AuthPhoneSignInClient implements PhoneSignInClient {
  const AuthPhoneSignInClient(this.auth);

  final AuthProvider auth;

  @override
  Future<PhoneLoginChallenge> requestCode(PhoneCodeRequest request) =>
      auth.requestPhoneLoginCode(request);

  @override
  Future<PhoneCodeVerified> verifyCode({
    required PhoneCodeRequest request,
    required String challengeId,
    required String code,
  }) => request is LinkPhoneCodeRequest
      ? auth.linkPhoneWithLoginCode(challengeId: challengeId, code: code)
      : auth.signInWithPhoneLoginCode(challengeId: challengeId, code: code);

  @override
  Future<WhatsAppDelivery> codeStatus(String challengeId) =>
      auth.whatsAppCodeStatus(challengeId);

  @override
  Future<void> startSmsSignIn({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onSignedIn,
    required ValueChanged<Object> onFailed,
    required bool Function() shouldCompleteAutomaticSignIn,
    int? resendToken,
  }) => auth.startPhoneSmsSignIn(
    phoneNumber: phoneNumber,
    languageCode: languageCode,
    onCodeSent: onCodeSent,
    onSignedIn: onSignedIn,
    onFailed: onFailed,
    shouldCompleteAutomaticSignIn: shouldCompleteAutomaticSignIn,
    resendToken: resendToken,
  );

  @override
  Future<void> completeSmsSignIn({
    required String verificationId,
    required String smsCode,
  }) => auth.completePhoneSmsSignIn(
    verificationId: verificationId,
    smsCode: smsCode,
  );
}

/// How the screen closed: signed in, or (link) the number added.
class PhoneSignInOutcome {
  const PhoneSignInOutcome({
    this.signedIn = false,
    this.linked = false,
    this.merged = false,
  });

  final bool signedIn;
  final bool linked;
  final bool merged;
}

enum _Step { number, code }

enum _Channel { whatsapp, sms }

/// No wait on these screens is endless: after this, a short message and a
/// button for the other way.
const phoneSignInWaitLimit = Duration(seconds: 60);

/// The coarse, number-free reason a sign-in step failed, for analytics.
String signInFailureReason(Object error) {
  if (error is TimeoutException) return 'timeout';
  if (error is PhoneAccountFailure) {
    final r = error.refusal;
    return switch (r.reason) {
      PhoneRefusalReason.rateLimited => 'rate_limited',
      PhoneRefusalReason.whatsappUnavailable => 'whatsapp_unavailable',
      PhoneRefusalReason.phoneInvalid ||
      PhoneRefusalReason.needsCountryCode => 'invalid_number',
      PhoneRefusalReason.codeWrong => 'wrong_code',
      PhoneRefusalReason.codeExpired => 'expired_code',
      PhoneRefusalReason.tooManyAttempts => 'too_many_attempts',
      _ => r.offline ? 'offline' : 'other',
    };
  }
  if (error is FirebaseAuthException) {
    return switch (error.code) {
      'invalid-phone-number' => 'invalid_number',
      'too-many-requests' => 'rate_limited',
      'network-request-failed' => 'offline',
      'invalid-verification-code' => 'wrong_code',
      'session-expired' => 'expired_code',
      'app-not-authorized' ||
      'invalid-app-credential' ||
      'missing-client-identifier' => 'not_allowed',
      _ => 'other',
    };
  }
  return 'other';
}

/// Phone sign-in (docs/PHONE_ACCOUNTS.md §5): a WhatsApp code first, "Send
/// it by text instead" as the fallback (and automatically when WhatsApp is
/// unavailable). Pops with a [PhoneSignInOutcome]; the caller decides where
/// to go next.
///
/// Without [request] the person types their number (the login screen's
/// "Sign in with your phone"). A [TrackingPhoneCodeRequest] (the tracking
/// page's "Sign in as the number ending in ••35"), an
/// [InvitePhoneCodeRequest] (a staff invitation's "Accept with the number
/// ending in ••35") and a
/// [LinkPhoneCodeRequest] (phone verification's WhatsApp alternative) send
/// at once and open on the code.
class PhoneSignInScreen extends StatefulWidget {
  const PhoneSignInScreen({
    super.key,
    this.request,
    this.client,
    this.waitLimit = phoneSignInWaitLimit,
  });

  final PhoneCodeRequest? request;
  final PhoneSignInClient? client;

  /// How long a send or a check may take before the person gets a message
  /// and the other way (text <-> WhatsApp).
  final Duration waitLimit;

  @override
  State<PhoneSignInScreen> createState() => _PhoneSignInScreenState();
}

class _PhoneSignInScreenState extends State<PhoneSignInScreen> {
  final _phoneController = TextEditingController();
  final _codeController = TextEditingController();
  final _codeFocus = FocusNode();
  final _countdown = ResendCountdown();
  PhoneSignInClient? _providerClient;
  Timer? _ticker;
  Timer? _waitTimer;
  Timer? _statusTimer;

  _Step _step = _Step.number;
  _Channel _channel = _Channel.whatsapp;

  /// The selected country's calling code in the number field (before a
  /// number is typed it decides which way the code goes first).
  String _callingCode = '1';

  /// The masked flow fell back to text: the person types their own number
  /// (the app never had the record's).
  bool _textOnly = false;
  PhoneLoginChallenge? _challenge;
  PhoneVerificationSession? _smsSession;
  int _attempt = 0;
  bool _sending = false;
  bool _verifying = false;
  bool _done = false;

  /// An Android auto-check of the text is signing in: typed checks wait.
  bool _autoSigningIn = false;
  String? _error;
  String? _note;

  PhoneSignInClient get _client =>
      widget.client ??
      (_providerClient ??= AuthPhoneSignInClient(context.read<AuthProvider>()));

  bool get _busy => _sending || _verifying || _done || _autoSigningIn;

  /// Which way the code goes first for the number on the screen: text for
  /// +1 numbers only (cost), WhatsApp elsewhere.
  CodeChannel get _numberStepChannel => _textOnly
      ? CodeChannel.sms
      : defaultCodeChannel(
          e164: PhoneNumberValidator.normalized(_phoneController.text),
          callingCode: _callingCode,
        );
  bool get _isLink => widget.request is LinkPhoneCodeRequest;

  /// The masked flows: a tracking link's or a staff invitation's number,
  /// which the app never sees. The text fallback asks for the full number.
  bool get _isMasked =>
      widget.request is TrackingPhoneCodeRequest ||
      widget.request is InvitePhoneCodeRequest;

  /// The number the person typed (or the link's), for the SMS fallback.
  String get _typedPhone => switch (widget.request) {
    LinkPhoneCodeRequest(:final phone) => phone,
    TypedPhoneCodeRequest(:final phone) => phone,
    _ => PhoneNumberValidator.normalized(_phoneController.text),
  };

  @override
  void initState() {
    super.initState();
    final request = widget.request;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) AppAnalytics.screen('Customer sign-in');
    });
    if (request is TypedPhoneCodeRequest) _phoneController.text = request.phone;
    if (request is TrackingPhoneCodeRequest ||
        request is InvitePhoneCodeRequest ||
        request is LinkPhoneCodeRequest) {
      _step = _Step.code;
      _sending = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _sendWhatsApp(request!, initial: true);
      });
    }
  }

  @override
  void dispose() {
    _attempt += 1;
    _ticker?.cancel();
    _waitTimer?.cancel();
    _statusTimer?.cancel();
    _phoneController.dispose();
    _codeController.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

  // ---- countdown ---------------------------------------------------------

  void _startCountdown(int seconds) {
    _ticker?.cancel();
    _countdown.start(seconds);
    if (!_countdown.waiting) return;
    _ticker = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      final ended = _countdown.tick();
      setState(() {});
      if (ended || !_countdown.waiting) timer.cancel();
    });
  }

  void _stopCountdown() {
    _ticker?.cancel();
    _countdown.clear();
  }

  // ---- waiting never lasts forever --------------------------------------

  /// Starts the wait limit for the step running now. When it passes with
  /// the step still running, it ends: a short message and the other way.
  /// Late answers of an ended send are ignored; a late sign-in is not (the
  /// person really is in then).
  void _armWait(int attempt) {
    _waitTimer?.cancel();
    _waitTimer = Timer(widget.waitLimit, () {
      if (!mounted || _done || attempt != _attempt) return;
      if (!(_sending || _verifying)) return;
      final l10n = AppLocalizations.of(context)!;
      _attempt += 1;
      AppAnalytics.capture(AnalyticsEvent.signInCodeFailed, {
        'channel': _channel == _Channel.sms ? 'sms' : 'whatsapp',
        'reason': 'timeout',
      });
      setState(() {
        if (_verifying) _codeController.clear();
        _sending = false;
        _verifying = false;
        _autoSigningIn = false;
        _error = l10n.phaSlowError;
      });
    });
  }

  void _track(String event, _Channel channel, [String? reason]) {
    AppAnalytics.capture(event, {
      'channel': channel == _Channel.sms ? 'sms' : 'whatsapp',
      'reason': ?reason,
    });
  }

  // ---- did the WhatsApp message arrive? ----------------------------------

  /// Asks the server every 3 s, for 45 s, where this code got to. "failed"
  /// moves the person to the text at once; "delivered" or "read" stops the
  /// asking. Anything else (or an error) changes nothing.
  void _watchDelivery(PhoneLoginChallenge challenge) {
    _statusTimer?.cancel();
    if (_isLink) return;
    var polls = 0;
    var asking = false;
    _statusTimer = Timer.periodic(const Duration(seconds: 3), (timer) async {
      polls += 1;
      if (!mounted ||
          _done ||
          _challenge != challenge ||
          _channel != _Channel.whatsapp ||
          polls > 15) {
        timer.cancel();
        return;
      }
      if (asking) return;
      asking = true;
      WhatsAppDelivery status;
      try {
        status = await _client.codeStatus(challenge.challengeId);
      } catch (_) {
        status = WhatsAppDelivery.pending;
      }
      asking = false;
      if (!mounted || _done || _challenge != challenge) {
        timer.cancel();
        return;
      }
      if (status == WhatsAppDelivery.delivered ||
          status == WhatsAppDelivery.read) {
        timer.cancel();
      } else if (status == WhatsAppDelivery.failed) {
        timer.cancel();
        if (_busy || _channel != _Channel.whatsapp) return;
        _track(
          AnalyticsEvent.signInCodeFailed,
          _Channel.whatsapp,
          'whatsapp_unavailable',
        );
        setState(
          () => _note = AppLocalizations.of(context)!.phaWhatsAppFailedNote,
        );
        _switchToText(keepNote: true);
      }
    });
  }

  // ---- WhatsApp ----------------------------------------------------------

  PhoneCodeRequest? _whatsAppRequest() {
    final request = widget.request;
    if (request != null) return request;
    final phone = PhoneNumberValidator.normalized(_phoneController.text);
    if (!PhoneNumberValidator.isValidE164(phone)) return null;
    return TypedPhoneCodeRequest(phone);
  }

  Future<void> _sendWhatsApp(
    PhoneCodeRequest request, {
    bool initial = false,
  }) async {
    if (!initial && _busy) return;
    final attempt = ++_attempt;
    setState(() {
      _sending = true;
      _error = null;
      _note = null;
    });
    _armWait(attempt);
    final resent = _challenge != null || _smsSession != null;
    try {
      final challenge = await _client.requestCode(request);
      if (!mounted || attempt != _attempt || _done) return;
      _waitTimer?.cancel();
      _track(AnalyticsEvent.signInCodeSent, _Channel.whatsapp);
      setState(() {
        // Always the newest challenge: an older code no longer works.
        if (resent) _note = AppLocalizations.of(context)!.phaUseNewestCode;
        _challenge = challenge;
        _channel = _Channel.whatsapp;
        _step = _Step.code;
        _textOnly = false;
        _sending = false;
        _codeController.clear();
      });
      _startCountdown(challenge.resendAfterSeconds);
      _watchDelivery(challenge);
      _focusCode();
    } on PhoneAccountFailure catch (failure) {
      if (!mounted || attempt != _attempt || _done) return;
      _waitTimer?.cancel();
      _track(
        AnalyticsEvent.signInCodeFailed,
        _Channel.whatsapp,
        signInFailureReason(failure),
      );
      final l10n = AppLocalizations.of(context)!;
      if (failure.reason == PhoneRefusalReason.whatsappUnavailable &&
          !_isLink &&
          _smsSession == null) {
        // No WhatsApp code today: the text message is the way in.
        setState(() {
          _sending = false;
          _note = l10n.phaWhatsAppUnavailableNote;
        });
        _switchToText(keepNote: true);
        return;
      }
      setState(() {
        _sending = false;
        _error = phoneAccountRefusalText(l10n, failure.refusal);
        // Nothing was sent on a refused first request: a typed number goes
        // back to its field; a tracking or link request stays on the code
        // step, where Resend (or the text message) can try again.
        if (_challenge == null &&
            _smsSession == null &&
            widget.request == null) {
          _step = _Step.number;
        }
      });
      if (failure.reason == PhoneRefusalReason.rateLimited) {
        _startCountdown(failure.refusal.retryAfterSeconds);
      }
    } catch (error) {
      if (!mounted || attempt != _attempt || _done) return;
      _waitTimer?.cancel();
      _track(
        AnalyticsEvent.signInCodeFailed,
        _Channel.whatsapp,
        signInFailureReason(error),
      );
      setState(() {
        _sending = false;
        _error = phoneAccountErrorText(AppLocalizations.of(context)!, error);
        if (_challenge == null &&
            _smsSession == null &&
            widget.request == null) {
          _step = _Step.number;
        }
      });
    }
  }

  Future<void> _submitNumber() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    if (_numberStepChannel == CodeChannel.sms) {
      await _sendSms();
      return;
    }
    final request = _whatsAppRequest();
    if (request == null) {
      setState(() => _error = l10n.phaErrPhoneInvalid);
      return;
    }
    await _sendWhatsApp(request);
  }

  /// "Send it on WhatsApp instead".
  void _switchToWhatsApp() {
    if (_busy) return;
    final request = _whatsAppRequest();
    if (request == null) {
      setState(() => _error = AppLocalizations.of(context)!.phaErrPhoneInvalid);
      return;
    }
    unawaited(_sendWhatsApp(request));
  }

  // ---- SMS ---------------------------------------------------------------

  /// "Send it by text instead". A typed number is texted at once; the masked
  /// flow first asks for the person's full number.
  void _switchToText({bool keepNote = false}) {
    if (_isMasked && !_textOnly) {
      _attempt += 1;
      _stopCountdown();
      setState(() {
        _textOnly = true;
        _step = _Step.number;
        _challenge = null;
        _codeController.clear();
        _error = null;
        if (!keepNote) _note = null;
      });
      return;
    }
    if (_isMasked) {
      setState(() => _step = _Step.number);
      return;
    }
    unawaited(_sendSms(keepNote: keepNote));
  }

  Future<void> _sendSms({bool resend = false, bool keepNote = false}) async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final phone = _typedPhone;
    if (!PhoneNumberValidator.isValidE164(phone)) {
      setState(() {
        _step = _Step.number;
        _error = l10n.phaErrPhoneInvalid;
      });
      return;
    }
    final attempt = ++_attempt;
    _textOnly = _isMasked ? true : _textOnly;
    setState(() {
      _sending = true;
      _error = null;
      if (!keepNote) _note = null;
    });
    _armWait(attempt);
    // Claimed by the first of: the Android auto-check or a typed code.
    var autoClaimed = false;
    try {
      await _client.startSmsSignIn(
        phoneNumber: phone,
        languageCode: Localizations.localeOf(context).languageCode,
        resendToken: resend ? _smsSession?.resendToken : null,
        shouldCompleteAutomaticSignIn: () {
          if (!mounted || attempt != _attempt || _done) return false;
          if (autoClaimed) return true;
          // A typed code is being checked: two sign-ins on one code make
          // the second one fail as "expired" (docs: the cause of the
          // "expired, then signed in" report). Only one runs.
          if (_verifying) return false;
          autoClaimed = true;
          setState(() {
            _autoSigningIn = true;
            _verifying = true;
            _sending = false;
            _error = null;
          });
          _armWait(attempt);
          return true;
        },
        onCodeSent: (session) {
          if (!mounted || attempt != _attempt || _done) return;
          _waitTimer?.cancel();
          _track(AnalyticsEvent.signInCodeSent, _Channel.sms);
          _statusTimer?.cancel();
          setState(() {
            if (resend) _note = l10n.phaUseNewestCode;
            _smsSession = session;
            _channel = _Channel.sms;
            _step = _Step.code;
            _sending = false;
            _codeController.clear();
          });
          _startCountdown(defaultResendAfterMs ~/ 1000);
          _focusCode();
        },
        onSignedIn: () async {
          if (!mounted || attempt != _attempt) return;
          _finish(const PhoneSignInOutcome(signedIn: true));
        },
        onFailed: (error) {
          if (!mounted || attempt != _attempt || _done) return;
          _waitTimer?.cancel();
          _track(
            AnalyticsEvent.signInCodeFailed,
            _Channel.sms,
            signInFailureReason(error),
          );
          setState(() {
            _sending = false;
            _verifying = false;
            _autoSigningIn = false;
            _error = _errorText(error);
          });
        },
      );
    } catch (error) {
      if (!mounted || attempt != _attempt || _done) return;
      _waitTimer?.cancel();
      _track(
        AnalyticsEvent.signInCodeFailed,
        _Channel.sms,
        signInFailureReason(error),
      );
      setState(() {
        _sending = false;
        _error = _errorText(error);
      });
    }
  }

  // ---- the code ----------------------------------------------------------

  Future<void> _verify() async {
    if (_busy) return;
    final l10n = AppLocalizations.of(context)!;
    final code = _codeController.text.trim();
    if (!isCompleteLoginCode(code)) {
      setState(() => _error = l10n.phoneVerificationEnterCode);
      return;
    }
    // The one check running: taps, "done" on the keyboard and autofill that
    // arrive while it runs are all ignored by the _busy guard above.
    setState(() {
      _verifying = true;
      _error = null;
    });
    final attempt = _attempt;
    _armWait(attempt);
    try {
      if (_channel == _Channel.sms) {
        final session = _smsSession;
        if (session == null) throw StateError('No SMS session');
        await _client.completeSmsSignIn(
          verificationId: session.verificationId,
          smsCode: code,
        );
        if (!mounted) return;
        _finish(const PhoneSignInOutcome(signedIn: true));
        return;
      }
      final challenge = _challenge;
      final request = _whatsAppRequest();
      if (challenge == null || request == null) {
        throw const PhoneAccountFailure(
          PhoneAccountRefusal(
            code: 'failed-precondition',
            reason: PhoneRefusalReason.challengeNotFound,
          ),
        );
      }
      final verified = await _client.verifyCode(
        request: request,
        challengeId: challenge.challengeId,
        code: code,
      );
      if (!mounted) return;
      _finish(
        PhoneSignInOutcome(
          signedIn: !_isLink,
          linked: _isLink && verified.linked,
          merged: verified.merged,
        ),
      );
    } on PhoneAccountFailure catch (failure) {
      // Never an error once signed in, nor from a check that was given up.
      if (!mounted || _done || attempt != _attempt) return;
      _waitTimer?.cancel();
      _track(
        AnalyticsEvent.signInCodeFailed,
        _channel,
        signInFailureReason(failure),
      );
      setState(() {
        _verifying = false;
        _error = phoneAccountRefusalText(l10n, failure.refusal);
        if (failure.refusal.needsNewCode) {
          _codeController.clear();
          _stopCountdown();
        }
      });
    } catch (error) {
      if (!mounted || _done || attempt != _attempt) return;
      _waitTimer?.cancel();
      _track(
        AnalyticsEvent.signInCodeFailed,
        _channel,
        signInFailureReason(error),
      );
      setState(() {
        _verifying = false;
        _error = _errorText(error);
      });
    }
  }

  void _resend() {
    if (_busy || _countdown.waiting) return;
    if (_channel == _Channel.sms) {
      unawaited(_sendSms(resend: true));
      return;
    }
    final request = _whatsAppRequest();
    if (request != null) unawaited(_sendWhatsApp(request));
  }

  void _changeNumber() {
    _attempt += 1;
    _stopCountdown();
    _waitTimer?.cancel();
    setState(() {
      _step = _Step.number;
      _challenge = null;
      _smsSession = null;
      _sending = false;
      _verifying = false;
      _autoSigningIn = false;
      _codeController.clear();
      _error = null;
    });
  }

  void _finish(PhoneSignInOutcome outcome) {
    if (_done) return;
    _attempt += 1;
    _stopCountdown();
    _waitTimer?.cancel();
    _statusTimer?.cancel();
    FocusManager.instance.primaryFocus?.unfocus();
    if (outcome.signedIn) {
      _track(AnalyticsEvent.signedIn, _channel);
    }
    setState(() {
      _done = true;
      _verifying = false;
      _sending = false;
      _autoSigningIn = false;
      _error = null;
      _note = null;
    });
    Navigator.of(context).pop(outcome);
  }

  void _focusCode() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _codeFocus.requestFocus();
    });
  }

  String _errorText(Object error) {
    final l10n = AppLocalizations.of(context)!;
    if (error is PhoneAccountFailure || error is AuthFailure) {
      return phoneAccountErrorText(l10n, error);
    }
    return phoneVerificationErrorText(l10n, error);
  }

  // ---- UI ----------------------------------------------------------------

  String _codeSentText(AppLocalizations l10n) {
    if (_channel == _Channel.sms) {
      return l10n.phoneVerificationCodeSent(_typedPhone);
    }
    final lastTwo = _challenge?.lastTwo.isNotEmpty == true
        ? _challenge!.lastTwo
        : switch (widget.request) {
            TrackingPhoneCodeRequest(:final lastTwo) => lastTwo,
            InvitePhoneCodeRequest(:final lastTwo) => lastTwo,
            _ => '',
          };
    return lastTwo.isEmpty
        ? l10n.phaCodeSentWhatsAppPlain
        : l10n.phaCodeSentWhatsApp(lastTwo);
  }

  Widget _progressLabel(String label, {required bool loading, Color? color}) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (loading) ...[
          SizedBox.square(
            dimension: 18,
            child: CircularProgressIndicator(strokeWidth: 2, color: color),
          ),
          const SizedBox(width: 10),
        ],
        Flexible(child: Text(label, textAlign: TextAlign.center)),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final onPrimary = Theme.of(context).colorScheme.onPrimary;
    final codeStep = _step == _Step.code;
    final typedFlow =
        widget.request == null ||
        widget.request is TypedPhoneCodeRequest ||
        _textOnly;
    final numberByText = _numberStepChannel == CodeChannel.sms;
    return PopScope(
      canPop: !_verifying,
      child: Scaffold(
        backgroundColor: AppColors.lightBg,
        appBar: AppBar(
          leading: _verifying
              ? const IconButton(
                  onPressed: null,
                  icon: Icon(Icons.arrow_back_ios_new, size: 22),
                )
              : const AppBackButton(),
          title: Text(
            _isLink ? l10n.phoneVerificationTitle : l10n.phaSignInTitle,
          ),
        ),
        body: SafeArea(
          child: ListView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.all(20),
            children: [
              Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 480),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Icon(
                        codeStep && _channel == _Channel.whatsapp
                            ? Icons.chat_outlined
                            : Icons.phone_iphone_rounded,
                        size: 48,
                        color: AppColors.cobalt,
                      ),
                      const SizedBox(height: AppSpacing.md),
                      if (!codeStep) ...[
                        Text(
                          _textOnly
                              ? l10n.phaTextFullNumberIntro
                              : numberByText
                              ? l10n.phaSignInIntroText
                              : l10n.phaSignInIntro,
                          key: const Key('phone-sign-in-intro'),
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        CountryPhoneField(
                          fieldKey: const Key('phone-sign-in-number'),
                          controller: _phoneController,
                          enabled: !_busy,
                          labelText: l10n.phoneNumber,
                          helperText: l10n.phoneVerificationCountryCodeHelp,
                          showClearButton: true,
                          textInputAction: TextInputAction.done,
                          onCallingCodeChanged: (code) {
                            if (code != _callingCode) {
                              setState(() => _callingCode = code);
                            }
                          },
                          onChanged: (_) {
                            // The typed number decides the first way.
                            setState(() => _error = null);
                          },
                        ),
                      ] else ...[
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppColors.sage.withValues(alpha: 0.10),
                            borderRadius: BorderRadius.circular(
                              AppSpacing.radiusMd,
                            ),
                          ),
                          child: Text(
                            _sending &&
                                    _challenge == null &&
                                    _smsSession == null
                                ? l10n.phoneVerificationSendingCode
                                : _codeSentText(l10n),
                            key: const Key('phone-sign-in-code-sent'),
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          key: const Key('phone-sign-in-code'),
                          controller: _codeController,
                          focusNode: _codeFocus,
                          enabled: !_busy,
                          keyboardType: TextInputType.number,
                          textInputAction: TextInputAction.done,
                          autofillHints: const [AutofillHints.oneTimeCode],
                          scrollPadding: const EdgeInsets.only(bottom: 160),
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                            LengthLimitingTextInputFormatter(6),
                          ],
                          onChanged: (_) {
                            if (_error != null) setState(() => _error = null);
                          },
                          onSubmitted: (_) => _busy ? null : _verify(),
                          decoration: InputDecoration(
                            labelText: l10n.phoneVerificationCode,
                            prefixIcon: const Icon(Icons.password_outlined),
                          ),
                        ),
                      ],
                      if (_note != null) ...[
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            _note!,
                            key: const Key('phone-sign-in-note'),
                            style: const TextStyle(
                              color: AppColors.cobaltDeep,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                      if (_error != null && !_done) ...[
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Container(
                            key: const Key('phone-sign-in-error'),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.errorRed.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(
                                AppSpacing.radiusMd,
                              ),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Icon(
                                  Icons.error_outline,
                                  color: AppColors.errorRed,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _error!,
                                    style: const TextStyle(
                                      color: AppColors.errorRed,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),
                      SizedBox(
                        height: 50,
                        child: FilledButton(
                          key: const Key('phone-sign-in-primary'),
                          onPressed: _busy || (codeStep && _sending)
                              ? null
                              : codeStep
                              ? _verify
                              : _submitNumber,
                          child: _progressLabel(
                            codeStep
                                ? (_verifying
                                      ? l10n.phoneVerificationVerifying
                                      : _isLink
                                      ? l10n.verifyPhone
                                      : l10n.signIn)
                                : (_sending
                                      ? l10n.phoneVerificationSendingCode
                                      : numberByText
                                      ? l10n.phaSendTextCode
                                      : l10n.phaSendWhatsAppCode),
                            loading: _verifying || (!codeStep && _sending),
                            color: onPrimary,
                          ),
                        ),
                      ),
                      if (!codeStep && !_isLink) ...[
                        const SizedBox(height: 8),
                        if (numberByText)
                          TextButton(
                            key: const Key('phone-sign-in-whatsapp-instead'),
                            onPressed: _busy ? null : _switchToWhatsApp,
                            child: Text(l10n.phaSendByWhatsApp),
                          )
                        else
                          TextButton(
                            key: const Key('phone-sign-in-text-instead'),
                            onPressed: _busy ? null : () => _switchToText(),
                            child: Text(l10n.phaSendByText),
                          ),
                      ],
                      if (codeStep) ...[
                        const SizedBox(height: 8),
                        TextButton(
                          key: const Key('phone-sign-in-resend'),
                          onPressed: _busy || _sending || _countdown.waiting
                              ? null
                              : _resend,
                          child: _progressLabel(
                            _sending &&
                                    (_challenge != null || _smsSession != null)
                                ? l10n.phoneVerificationResending
                                : _countdown.waiting
                                ? l10n.phoneVerificationResendIn(
                                    _countdown.secondsLeft,
                                  )
                                : l10n.phoneVerificationResend,
                            loading:
                                _sending &&
                                (_challenge != null || _smsSession != null),
                          ),
                        ),
                        if (_channel == _Channel.whatsapp && !_isLink)
                          TextButton(
                            key: const Key('phone-sign-in-text-instead'),
                            onPressed: _busy ? null : () => _switchToText(),
                            child: Text(l10n.phaSendByText),
                          ),
                        if (_channel == _Channel.sms && !_isLink)
                          TextButton(
                            key: const Key('phone-sign-in-whatsapp-instead'),
                            onPressed: _busy ? null : _switchToWhatsApp,
                            child: Text(l10n.phaSendByWhatsApp),
                          ),
                        if (typedFlow)
                          TextButton(
                            key: const Key('phone-sign-in-change-number'),
                            onPressed: _busy ? null : _changeNumber,
                            child: Text(l10n.phoneVerificationChangeNumber),
                          ),
                      ],
                      if (_channel == _Channel.sms && codeStep ||
                          (!codeStep && numberByText)) ...[
                        const SizedBox(height: 8),
                        Text(
                          l10n.phoneVerificationSmsNotice,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ],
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
