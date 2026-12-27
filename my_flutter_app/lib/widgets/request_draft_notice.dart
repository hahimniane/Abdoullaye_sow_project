import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// "We keep what you type ..." under the first step of a request form
/// (docs/UNSENT_REQUESTS.md §3).
class RequestDraftNotice extends StatelessWidget {
  const RequestDraftNotice({super.key});

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.lg),
    child: Text(
      AppLocalizations.of(context)!.requestDraftNotice,
      key: const Key('request-draft-notice'),
      textAlign: TextAlign.center,
      style: const TextStyle(
        fontSize: 13,
        height: 1.35,
        color: AppColors.muted,
      ),
    ),
  );
}
