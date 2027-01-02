/// The small pieces the customer's "Send a package or a car" form gained with
/// the website's 2026-12 clarity pass: the step bar, the "Continue where you
/// left off?" banner, the "Add a photo first?" sheet, the one payment line and
/// the trust line above Send. Words only through `AppLocalizations`; the rules
/// are in `package_form_clarity.dart`.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_form_clarity.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'lot_sheets.dart';

/// "Step 2 of 6" with a thin bar under it, at the top of the form.
class RequestProgressBar extends StatelessWidget {
  const RequestProgressBar({super.key, required this.progress, this.fraction});

  final RequestProgress progress;

  /// How full the bar is when it is not [progress]'s own (a screen half a
  /// step past it); [RequestProgress.fraction] when null.
  final double? fraction;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final label = l10n.pfcStepOf(progress.index, progress.total);
    final filled = (fraction ?? progress.fraction).clamp(0.0, 1.0);
    return Semantics(
      container: true,
      label: label,
      value: '${(filled * 100).round()}%',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Text(
              label,
              key: const Key('request-progress-text'),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.muted,
              ),
            ),
          ),
          const SizedBox(height: 6),
          ExcludeSemantics(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(2),
              child: LinearProgressIndicator(
                key: const Key('request-progress-bar'),
                value: filled,
                minHeight: 4,
                backgroundColor: AppColors.rule,
                color: AppColors.cobalt,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// "Continue where you left off?" with Continue and Start over.
class RequestDraftBanner extends StatelessWidget {
  const RequestDraftBanner({
    super.key,
    required this.hadPhotos,
    required this.onContinue,
    required this.onStartOver,
  });

  final bool hadPhotos;
  final VoidCallback onContinue;
  final VoidCallback onStartOver;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Container(
      key: const Key('request-draft-banner'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.mist,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.cobalt.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.pfcDraftTitle,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            hadPhotos
                ? '${l10n.pfcDraftBody} ${l10n.pfcDraftPhotos}'
                : l10n.pfcDraftBody,
            style: const TextStyle(
              fontSize: 14,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              Expanded(
                child: LotSheetButton(
                  key: const Key('request-draft-continue'),
                  label: l10n.pfcDraftContinue,
                  onTap: onContinue,
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: OutlinedButton(
                  key: const Key('request-draft-start-over'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 50),
                  ),
                  onPressed: onStartOver,
                  child: Text(
                    l10n.pfcDraftStartOver,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// What the customer chose on "Add a photo first?".
enum PhotoReminderChoice { addPhoto, sendWithout, sendLater }

/// "Add a photo first?": a box or a "something else" has no photo and no
/// price of its own, so the business can only price it once it sees it.
/// Null when the sheet is dismissed (nothing is sent). [handled]: Laawol
/// collects the prices, so the words name no company's behaviour
/// (docs/LAAWOL_HANDLES.md: say less).
Future<PhotoReminderChoice?> showPhotoReminderSheet(
  BuildContext context, {
  bool handled = false,
}) {
  return showModalBottomSheet<PhotoReminderChoice>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheetContext) => PhotoReminderSheet(handled: handled),
  );
}

class PhotoReminderSheet extends StatelessWidget {
  const PhotoReminderSheet({super.key, this.handled = false});

  final bool handled;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    void pick(PhotoReminderChoice choice) => Navigator.of(context).pop(choice);
    return SingleChildScrollView(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          0,
          AppSpacing.lg,
          AppSpacing.lg,
        ),
        child: Column(
          key: const Key('photo-reminder-sheet'),
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.add_a_photo_outlined,
                  size: 22,
                  color: AppColors.cobaltDeep,
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    l10n.pfcPhotoFirstTitle,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              handled ? l10n.lhPhotoHelps : l10n.pfcPhotoFirstBody,
              key: const Key('photo-reminder-body'),
              style: const TextStyle(
                fontSize: 14,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            LotSheetButton(
              key: const Key('photo-reminder-add'),
              label: l10n.pfcPhotoFirstAdd,
              onTap: () => pick(PhotoReminderChoice.addPhoto),
            ),
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton(
              key: const Key('photo-reminder-without'),
              style: OutlinedButton.styleFrom(minimumSize: const Size(0, 50)),
              onPressed: () => pick(PhotoReminderChoice.sendWithout),
              child: Text(l10n.pfcPhotoFirstWithout),
            ),
            const SizedBox(height: AppSpacing.xs),
            TextButton(
              key: const Key('photo-reminder-later'),
              style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
              onPressed: () => pick(PhotoReminderChoice.sendLater),
              child: Text(l10n.pfcPhotoFirstLater, textAlign: TextAlign.center),
            ),
          ],
        ),
      ),
    );
  }
}

/// The one payment sentence of the customer form.
class RequestPaymentNote extends StatelessWidget {
  const RequestPaymentNote({super.key, this.keyName = 'request-payment-note'});

  final String keyName;

  @override
  Widget build(BuildContext context) {
    return Text(
      AppLocalizations.of(context)!.pfcPaymentNote,
      key: Key(keyName),
      style: const TextStyle(fontSize: 14, height: 1.4, color: AppColors.muted),
    );
  }
}

/// Directly above the final Send button: who sees the number, where the
/// answer comes, nothing paid.
class RequestTrustLine extends StatelessWidget {
  const RequestTrustLine({super.key, required this.several});

  final bool several;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Text(
        several ? l10n.pfcTrustMany : l10n.pfcTrustOne,
        key: const Key('request-trust-line'),
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 14,
          height: 1.35,
          color: AppColors.muted,
        ),
      ),
    );
  }
}

/// Every button under it is at least 44 logical px tall (text, outlined,
/// filled and icon buttons), so nothing in the request flow is a small target.
class RequestTapTargets extends StatelessWidget {
  const RequestTapTargets({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    const minimum = Size(44, 44);
    final theme = Theme.of(context);
    return Theme(
      data: theme.copyWith(
        textButtonTheme: TextButtonThemeData(
          style: TextButton.styleFrom(minimumSize: minimum),
        ),
        outlinedButtonTheme: OutlinedButtonThemeData(
          style: OutlinedButton.styleFrom(minimumSize: minimum),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(minimumSize: minimum),
        ),
        iconButtonTheme: IconButtonThemeData(
          style: IconButton.styleFrom(minimumSize: minimum),
        ),
      ),
      child: child,
    );
  }
}
