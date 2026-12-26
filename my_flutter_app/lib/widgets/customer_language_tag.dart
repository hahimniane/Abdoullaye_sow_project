import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../theme/app_colors.dart';
import 'whatsapp_widgets.dart' show WhatsAppPill;

/// "Writes in French": how to answer this customer. Nothing when we do not
/// know ([language] from services/customer_language.dart).
class CustomerLanguageTag extends StatelessWidget {
  const CustomerLanguageTag({
    super.key,
    required this.language,
    this.padding = EdgeInsets.zero,
  });

  final String language;

  /// Around the tag, and gone with it.
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    if (language.isEmpty) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: padding,
      child: WhatsAppPill(
        label: language == 'fr' ? l10n.writesInFrench : l10n.writesInEnglish,
        color: AppColors.cobalt,
        icon: Icons.translate,
      ),
    );
  }
}
