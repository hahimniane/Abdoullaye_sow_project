/// A company's number with Call and WhatsApp, and the guest's "Sign in to
/// see their phone number" line (docs/BUSINESS_NUMBERS.md). One look on the
/// compare rows, the price cards and the chosen company; the rules are in
/// `services/business_phone.dart`.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../screens/laawol_call_screen.dart';
import '../services/business_phone.dart';
import '../services/laawol_call_engine.dart' show LaawolCallSupport;
import '../services/laawol_calls.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import 'app_snackbars.dart';

Future<bool> _openOutside(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// The number, then Call and (with a +E.164 number) WhatsApp. Nothing when
/// there is no number to dial. Each button is its own tap: on a card that
/// is itself a tap target, pressing one never selects the card.
class BusinessPhoneLine extends StatelessWidget {
  const BusinessPhoneLine({
    super.key,
    required this.phone,
    required this.keyId,
    this.e164 = '',
    this.businessName = '',
    this.openLink,
  });

  /// As saved (`businessPhone`).
  final String phone;

  /// `businessPhoneE164`, '' when the server sent none.
  final String e164;

  /// Names the screen-reader labels ("Call Nensona").
  final String businessName;

  /// Names the keys: `business-phone:<keyId>`, `business-call:<keyId>`,
  /// `business-whatsapp:<keyId>`.
  final String keyId;

  /// Opens a link outside the app (a `RequestLinkOpener`); tests set it.
  final Future<bool> Function(Uri uri)? openLink;

  Future<void> _open(BuildContext context, Uri uri) async {
    final l10n = AppLocalizations.of(context)!;
    var opened = false;
    try {
      opened = await (openLink ?? _openOutside)(uri);
    } catch (_) {
      opened = false;
    }
    if (!opened && context.mounted) {
      showErrorSnackBar(context, l10n.pkgCouldNotOpenApp);
    }
  }

  @override
  Widget build(BuildContext context) {
    final number = BusinessPhone.of(phone, e164: e164);
    if (number == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final name = businessName.trim();
    final whatsApp = number.whatsApp;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Wrap(
        spacing: AppSpacing.sm,
        runSpacing: AppSpacing.sm,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Padding(
            padding: const EdgeInsets.only(right: AppSpacing.xs),
            child: Text(
              number.display,
              key: Key('business-phone:$keyId'),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          ),
          _PhoneButton(
            key: Key('business-call:$keyId'),
            icon: Icons.call_outlined,
            iconColor: AppColors.cobalt,
            label: l10n.pkgCall,
            semanticsLabel: name.isEmpty
                ? l10n.pkgCall
                : l10n.prqCallBusiness(name),
            onTap: () => _open(context, number.call),
          ),
          if (whatsApp != null)
            _PhoneButton(
              key: Key('business-whatsapp:$keyId'),
              icon: Icons.chat_outlined,
              iconColor: AppColors.sage,
              label: l10n.pkgWhatsApp,
              semanticsLabel: name.isEmpty
                  ? l10n.pkgWhatsApp
                  : l10n.bphWhatsAppBusiness(name),
              onTap: () => _open(context, whatsApp),
            ),
        ],
      ),
    );
  }
}

/// A guest's price card: the number comes after signing in.
class BusinessPhoneSignInLine extends StatelessWidget {
  const BusinessPhoneSignInLine({
    super.key,
    required this.keyId,
    required this.onSignIn,
    this.callsOn = false,
  });

  /// Calls through Laawol are on (docs/LAAWOL_CALLS.md): the line says
  /// "Sign in to call" instead.
  final bool callsOn;

  /// Names the keys: `business-phone-sign-in-line:<keyId>`,
  /// `business-phone-sign-in:<keyId>`.
  final String keyId;

  /// Null while a sign-in is already on its way.
  final VoidCallback? onSignIn;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Wrap(
        spacing: AppSpacing.sm,
        runSpacing: AppSpacing.xs,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            callsOn ? l10n.lwcSignInToCall : l10n.bphSignInLine,
            key: Key('business-phone-sign-in-line:$keyId'),
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
          _PhoneButton(
            key: Key('business-phone-sign-in:$keyId'),
            icon: Icons.login,
            iconColor: AppColors.cobalt,
            label: l10n.prqSignIn,
            semanticsLabel: l10n.prqSignIn,
            onTap: onSignIn,
          ),
        ],
      ),
    );
  }
}

/// A compact button with its picture and word, 44 high.
class _PhoneButton extends StatelessWidget {
  const _PhoneButton({
    super.key,
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.semanticsLabel,
    required this.onTap,
  });

  final IconData icon;
  final Color iconColor;
  final String label;
  final String semanticsLabel;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Semantics(
      button: true,
      enabled: enabled,
      label: semanticsLabel,
      excludeSemantics: true,
      child: PressableScale(
        onTap: onTap,
        scale: 0.96,
        child: Opacity(
          opacity: enabled ? 1 : 0.45,
          child: Container(
            constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(
              color: AppColors.paper,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              border: Border.all(color: AppColors.rule),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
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
    );
  }
}

// ---------------------------------------------------------------------------
// Calls through Laawol (docs/LAAWOL_CALLS.md).
// ---------------------------------------------------------------------------

/// The caller's own number for "We sent them your name and number": the
/// scope's (tests), else the account's.
String _customerPhone(BuildContext context) {
  final scoped = LaawolCallsScope.maybeOf(context)?.customerPhone;
  if (scoped != null) return scoped;
  try {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    return auth.customerPhone ?? auth.linkedPhoneNumber ?? '';
  } catch (_) {
    return '';
  }
}

/// A company's contact when calls are on: **Call free** first (through
/// Laawol, from anywhere), then WhatsApp and Their number. On a price card
/// or the chosen company it is a big button ([compact] false); on a
/// compare row a small row under "Need an answer now?" with the tip to send
/// the package first ([compact] true).
///
/// With calls off ([calls] null or not enabled, or the server said
/// `calls_off` at a tap) it is today's [BusinessPhoneLine], unchanged.
/// Nothing at all without a number. Every button is its own tap: pressing
/// one never ticks or chooses the row it sits on.
class BusinessContactActions extends StatefulWidget {
  const BusinessContactActions({
    super.key,
    required this.keyId,
    required this.businessId,
    required this.phone,
    this.e164 = '',
    this.businessName = '',
    this.calls,
    this.compact = false,
    this.openLink,
  });

  /// Names the keys: `laawol-call:<keyId>`, `laawol-whatsapp:<keyId>`,
  /// `laawol-number:<keyId>`, `laawol-dial:<keyId>`, and today's
  /// `business-*:<keyId>`.
  final String keyId;
  final String businessId;

  /// As saved (`businessPhone`).
  final String phone;

  /// `businessPhoneE164`, '' when the server sent none.
  final String e164;
  final String businessName;
  final LaawolCallSetup? calls;
  final bool compact;

  /// Opens a link outside the app; tests set it.
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<BusinessContactActions> createState() => _BusinessContactActionsState();
}

class _BusinessContactActionsState extends State<BusinessContactActions> {
  /// The server said `calls_off` when Call free was tapped.
  bool _off = false;
  bool _revealed = false;
  bool _calling = false;

  Future<bool> Function(Uri uri) get _opener =>
      widget.openLink ??
      LaawolCallsScope.maybeOf(context)?.openLink ??
      _openOutside;

  void _log(String kind) {
    final calls = widget.calls;
    if (calls == null) return;
    LaawolCallsScope.apiOf(context).logTap(
      businessId: widget.businessId,
      kind: kind,
      source: calls.source,
      askToken: calls.askToken,
      countryId: calls.countryId,
    );
  }

  Future<void> _open(Uri uri) async {
    final l10n = AppLocalizations.of(context)!;
    var opened = false;
    try {
      opened = await _opener(uri);
    } catch (_) {
      opened = false;
    }
    if (!opened && mounted) showErrorSnackBar(context, l10n.pkgCouldNotOpenApp);
  }

  Uri? _whatsApp(AppLocalizations l10n) => laawolWhatsAppUri(
    widget.e164,
    laawolWhatsAppText(l10n, widget.calls?.countryName ?? ''),
  );

  Future<void> _callFree(AppLocalizations l10n) async {
    final calls = widget.calls;
    if (calls == null || _calling) return;
    AppHaptics.commit();
    setState(() => _calling = true);
    try {
      final outcome = await openLaawolCall(
        context,
        LaawolCallTarget(
          businessId: widget.businessId,
          businessName: widget.businessName,
          source: calls.source,
          askToken: calls.askToken,
          countryId: calls.countryId,
          whatsApp: _whatsApp(l10n),
          customerPhone: _customerPhone(context),
        ),
      );
      if (outcome == LaawolCallOutcome.callsOff && mounted) {
        setState(() => _off = true);
      }
    } finally {
      if (mounted) setState(() => _calling = false);
    }
  }

  void _toggleNumber() {
    AppHaptics.selection();
    if (!_revealed) _log(LaawolTapKind.number);
    setState(() => _revealed = !_revealed);
  }

  @override
  Widget build(BuildContext context) {
    final calls = widget.calls;
    final number = BusinessPhone.of(widget.phone, e164: widget.e164);
    if (calls == null ||
        !calls.enabled ||
        _off ||
        !LaawolCallSupport.deviceCanCall ||
        number == null) {
      return BusinessPhoneLine(
        keyId: widget.keyId,
        phone: widget.phone,
        e164: widget.e164,
        businessName: widget.businessName,
        openLink: widget.openLink,
      );
    }
    final l10n = AppLocalizations.of(context)!;
    final whatsApp = _whatsApp(l10n);
    final id = widget.keyId;
    final whatsAppButton = whatsApp == null
        ? null
        : LaawolSecondaryButton(
            key: Key('laawol-whatsapp:$id'),
            icon: Icons.chat_outlined,
            label: l10n.pkgWhatsApp,
            height: widget.compact ? 44 : 48,
            semanticsLabel: widget.businessName.isEmpty
                ? null
                : l10n.bphWhatsAppBusiness(widget.businessName),
            onTap: () {
              _log(LaawolTapKind.whatsApp);
              unawaited(_open(whatsApp));
            },
          );
    final numberButton = LaawolSecondaryButton(
      key: Key('laawol-number:$id'),
      icon: Icons.phone_outlined,
      label: l10n.lwcTheirNumber,
      height: widget.compact ? 44 : 48,
      onTap: _toggleNumber,
    );
    final reveal = _revealed
        ? _NumberReveal(
            keyId: id,
            display: number.display,
            onDial: () {
              _log(LaawolTapKind.tel);
              unawaited(_open(number.call));
            },
          )
        : null;

    if (widget.compact) {
      return Padding(
        key: Key('laawol-row:$id'),
        padding: const EdgeInsets.only(top: AppSpacing.sm),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.lwcNeedAnswerNow,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                LaawolPrimaryButton(
                  key: Key('laawol-call:$id'),
                  icon: Icons.call,
                  label: l10n.lwcCallFree,
                  height: 44,
                  busy: _calling,
                  onTap: _calling ? null : () => _callFree(l10n),
                ),
                ?whatsAppButton,
                numberButton,
              ],
            ),
            ?reveal,
            const SizedBox(height: 6),
            Text(
              l10n.lwcSendFirstTip,
              key: Key('laawol-tip:$id'),
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.3,
                color: AppColors.muted,
              ),
            ),
          ],
        ),
      );
    }
    return Padding(
      key: Key('laawol-card:$id'),
      padding: const EdgeInsets.only(top: AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LaawolPrimaryButton(
            key: Key('laawol-call:$id'),
            icon: Icons.call,
            label: l10n.lwcCallFree,
            subtitle: l10n.lwcThroughLaawol,
            busy: _calling,
            onTap: _calling ? null : () => _callFree(l10n),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              if (whatsAppButton != null) ...[
                Expanded(child: whatsAppButton),
                const SizedBox(width: AppSpacing.sm),
              ],
              Expanded(child: numberButton),
            ],
          ),
          ?reveal,
        ],
      ),
    );
  }
}

/// "Their number": the number with Dial, the international-call warning
/// and what to say.
class _NumberReveal extends StatelessWidget {
  const _NumberReveal({
    required this.keyId,
    required this.display,
    required this.onDial,
  });

  final String keyId;
  final String display;
  final VoidCallback onDial;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      key: Key('laawol-reveal:$keyId'),
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  display,
                  key: Key('laawol-number-text:$keyId'),
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: AppColors.ink,
                  ),
                ),
              ),
              LaawolSecondaryButton(
                key: Key('laawol-dial:$keyId'),
                icon: Icons.dialpad,
                label: l10n.lwcDial,
                height: 44,
                onTap: onDial,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Container(
            key: Key('laawol-warning:$keyId'),
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: LaawolCallColors.warnBg,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.lwcIntlWarning,
                  style: const TextStyle(
                    fontSize: 13.5,
                    height: 1.35,
                    color: LaawolCallColors.warnText,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  l10n.lwcSayFoundYou,
                  style: const TextStyle(
                    fontSize: 13.5,
                    height: 1.35,
                    fontWeight: FontWeight.w700,
                    color: LaawolCallColors.warnText,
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
