/// The waiting screen of a request Laawol handles (docs/LAAWOL_HANDLES.md
/// §6): a big live countdown, when the price comes, and the two ways to reach
/// Laawol. No price, no company and no count.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../screens/laawol_call_screen.dart'
    show LaawolCallOutcome, openLaawolCall;
import '../services/laawol_call_engine.dart' show LaawolCallSupport;
import '../services/laawol_calls.dart'
    show LaawolCallTarget, laawolLineCallShows;
import '../services/laawol_handles.dart';
import '../services/package_codes.dart'
    show packagePhoneCallUri, packageWhatsAppUri;
import '../services/package_form_clarity.dart' show laawolHelpWhatsApp;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'business_phone_widgets.dart' show laawolCallerPhoneOf;

/// Hours : minutes : seconds in navy boxes. Only this widget ticks; one
/// timer, cancelled with it.
class HandledCountdown extends StatefulWidget {
  const HandledCountdown({
    super.key,
    required this.deadline,
    this.skew = Duration.zero,
    this.clock = DateTime.now,
    this.onOver,
  });

  final DateTime deadline;

  /// Server time minus the phone's.
  final Duration skew;
  final DateTime Function() clock;

  /// Called once when the time runs out.
  final VoidCallback? onOver;

  @override
  State<HandledCountdown> createState() => _HandledCountdownState();
}

class _HandledCountdownState extends State<HandledCountdown> {
  Timer? _timer;
  bool _told = false;

  Duration get _left {
    final left = widget.deadline.difference(widget.clock().add(widget.skew));
    return left.isNegative ? Duration.zero : left;
  }

  @override
  void initState() {
    super.initState();
    _told = _left == Duration.zero;
    _start();
  }

  void _start() {
    _timer?.cancel();
    if (_left == Duration.zero) return;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      setState(() {});
      if (_left == Duration.zero) {
        timer.cancel();
        if (!_told) {
          _told = true;
          widget.onOver?.call();
        }
      }
    });
  }

  @override
  void didUpdateWidget(HandledCountdown old) {
    super.didUpdateWidget(old);
    if (old.deadline != widget.deadline || old.skew != widget.skew) {
      _told = _left == Duration.zero;
      _start();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (_left == Duration.zero) {
      return Text(
        l10n.lhComing,
        key: const Key('handled-coming'),
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 20,
          fontWeight: FontWeight.w800,
          color: AppColors.cobalt,
        ),
      );
    }
    final parts = countdownParts(_left);
    return Semantics(
      label: l10n.lhTimeLeftLabel('${parts.hours}:${parts.minutes}'),
      child: ExcludeSemantics(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Row(
            key: const Key('handled-countdown'),
            mainAxisSize: MainAxisSize.min,
            children: [
              _box(parts.hours, 'h'),
              _colon,
              _box(parts.minutes, 'm'),
              _colon,
              _box(parts.seconds, 's'),
            ],
          ),
        ),
      ),
    );
  }

  static const _colon = Padding(
    padding: EdgeInsets.symmetric(horizontal: 6),
    child: Text(
      ':',
      style: TextStyle(
        fontSize: 36,
        fontWeight: FontWeight.w800,
        color: AppColors.cobalt,
      ),
    ),
  );

  Widget _box(String value, String id) => Container(
    constraints: const BoxConstraints(minWidth: 82),
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: AppColors.cobalt,
      borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
    ),
    child: Text(
      value,
      key: Key('handled-countdown-$id'),
      style: const TextStyle(
        fontSize: 40,
        height: 1.1,
        fontWeight: FontWeight.w800,
        color: Colors.white,
        fontFeatures: [FontFeature.tabularFigures()],
      ),
    ),
  );
}

/// Opens a `tel:` or `wa.me` link outside the app.
Future<bool> openOutside(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// "Call Laawol" (only with a number set) and "WhatsApp Laawol".
///
/// Call Laawol is the same free call in the app as calling a company
/// (docs/LAAWOL_HANDLES.md §16): customers are often abroad, where a `tel:`
/// call to Laawol's US number costs money. Without calls for this viewer
/// (signed out, switch off, a phone that cannot call, `calls_off` from the
/// server) it is today's `tel:` link.
class LaawolReachButtons extends StatefulWidget {
  const LaawolReachButtons({
    super.key,
    required this.callPhoneE164,
    this.whatsappE164 = '',
    this.askToken = '',
    this.callsEnabled = false,
    this.canCall,
    this.openLink,
  });

  final String callPhoneE164;
  final String whatsappE164;

  /// The ask's link token: the free call is about this request.
  final String askToken;

  /// The server's `callsEnabled` (switch on and signed in).
  final bool callsEnabled;

  /// [LaawolCallSupport.deviceCanCall] when null.
  final bool? canCall;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<LaawolReachButtons> createState() => _LaawolReachButtonsState();
}

class _LaawolReachButtonsState extends State<LaawolReachButtons> {
  bool _off = false;
  bool _calling = false;

  Future<void> _callInApp(Uri? chat) async {
    if (_calling) return;
    setState(() => _calling = true);
    try {
      final outcome = await openLaawolCall(
        context,
        LaawolCallTarget.toLaawol(
          askToken: widget.askToken,
          whatsApp: chat,
          customerPhone: laawolCallerPhoneOf(context),
        ),
      );
      if (outcome == LaawolCallOutcome.callsOff && mounted) {
        setState(() => _off = true);
      }
    } finally {
      if (mounted) setState(() => _calling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final open = widget.openLink ?? openOutside;
    final call = widget.callPhoneE164.isEmpty
        ? null
        : packagePhoneCallUri(widget.callPhoneE164);
    final chat = packageWhatsAppUri(
      widget.whatsappE164.isEmpty ? laawolHelpWhatsApp : widget.whatsappE164,
    );
    final inApp =
        !_off &&
        laawolLineCallShows(
          callsEnabled: widget.callsEnabled,
          deviceCanCall: widget.canCall ?? LaawolCallSupport.deviceCanCall,
          askToken: widget.askToken,
          callPhoneE164: widget.callPhoneE164,
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (inApp) ...[
          SizedBox(
            height: 52,
            child: FilledButton.icon(
              key: const Key('handled-call-laawol-free'),
              onPressed: _calling ? null : () => unawaited(_callInApp(chat)),
              icon: const Icon(Icons.call),
              label: Text(l10n.lhCallLaawol),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ] else if (call != null) ...[
          SizedBox(
            height: 52,
            child: FilledButton.icon(
              key: const Key('handled-call-laawol'),
              onPressed: () => open(call),
              icon: const Icon(Icons.phone),
              label: Text(l10n.lhCallLaawol),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
        if (chat != null)
          SizedBox(
            height: 52,
            child: OutlinedButton.icon(
              key: const Key('handled-whatsapp-laawol'),
              onPressed: () => open(chat),
              icon: const Icon(Icons.chat_outlined),
              label: Text(l10n.lhWhatsAppLaawol),
            ),
          ),
      ],
    );
  }
}

/// The one line under the countdown (see [handledDeadlineLine]).
String handledDeadlineText(
  AppLocalizations l10n,
  HandledAskView view,
  DateTime deadline,
  String locale,
) => switch (handledDeadlineLine(
  extended: view.extended,
  pausedKind: view.pausedKind,
)) {
  HandledDeadlineLine.later => l10n.lhLaterBy(
    handledDateTimeText(deadline, locale),
  ),
  HandledDeadlineLine.weekend => l10n.lhWeekendBy(
    handledDayTimeText(deadline, locale),
  ),
  HandledDeadlineLine.holiday => l10n.lhHolidayBy(
    handledDayTimeText(deadline, locale),
  ),
  HandledDeadlineLine.by => l10n.lhBy(handledDateTimeText(deadline, locale)),
};

/// Everything the customer sees while Laawol collects the prices.
class HandledWaitingView extends StatelessWidget {
  const HandledWaitingView({
    super.key,
    required this.view,
    this.skew = Duration.zero,
    this.clock = DateTime.now,
    this.openLink,
    this.onOver,
    this.askToken = '',
    this.callsEnabled = false,
    this.canCall,
  });

  final HandledAskView view;

  /// For Call Laawol in the app (see [LaawolReachButtons]).
  final String askToken;
  final bool callsEnabled;
  final bool? canCall;
  final Duration skew;
  final DateTime Function() clock;
  final Future<bool> Function(Uri uri)? openLink;

  /// The time ran out: the page reads itself again.
  final VoidCallback? onOver;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).languageCode;
    final deadline = view.deadline;
    return Column(
      key: const Key('handled-waiting'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: AppSpacing.md),
        Text(
          l10n.lhWaitingTitle,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 22,
            height: 1.25,
            fontWeight: FontWeight.w800,
            color: AppColors.ink,
          ),
        ),
        if (deadline != null) ...[
          const SizedBox(height: AppSpacing.lg),
          Text(
            l10n.lhTimeLeft,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 14, color: AppColors.muted),
          ),
          const SizedBox(height: AppSpacing.sm),
          HandledCountdown(
            deadline: deadline,
            skew: skew,
            clock: clock,
            onOver: onOver,
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            handledDeadlineText(l10n, view, deadline, locale),
            key: const Key('handled-by'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.xl),
        LaawolReachButtons(
          callPhoneE164: view.callPhoneE164,
          whatsappE164: view.whatsappE164,
          askToken: askToken,
          callsEnabled: callsEnabled,
          canCall: canCall,
          openLink: openLink,
        ),
        if (view.code.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.md),
          Text(
            '${l10n.lhCode} ${view.code}',
            key: const Key('handled-code'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
        ],
        const SizedBox(height: AppSpacing.md),
      ],
    );
  }
}
