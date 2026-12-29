/// A company's number with Call and WhatsApp, and the guest's "Sign in to
/// see their phone number" line (docs/BUSINESS_NUMBERS.md). One look on the
/// compare rows, the price cards and the chosen company; the rules are in
/// `services/business_phone.dart`.
library;

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/business_phone.dart';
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
  });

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
            l10n.bphSignInLine,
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
