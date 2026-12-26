import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'package_request_widgets.dart';

/// "Business asked for a photo": the block at the top of the customer's
/// request. For each piece asked it shows what is there already, one big
/// "Add a photo" button, and the state of what was just sent. Everything it
/// shows comes in as data; the screen owns the camera and the upload.
class PhotoAskBlock extends StatelessWidget {
  const PhotoAskBlock({
    super.key,
    required this.request,
    required this.service,
    required this.onAdd,
    required this.onRetry,
    this.sentBytes = const {},
    this.pendingBytes = const {},
    this.errors = const {},
    this.busyPieceId = '',
    this.highlight = false,
  });

  final PackageRequest request;
  final PackageRequestService service;

  /// Opens the camera / photo chooser for a piece.
  final ValueChanged<String> onAdd;

  /// Sends the photo that failed for a piece again.
  final ValueChanged<String> onRetry;

  /// Photos sent from this phone, by piece (shown at once, whether or not
  /// the customer may read the stored file).
  final Map<String, List<Uint8List>> sentBytes;

  /// The photo on its way (or that failed) for a piece.
  final Map<String, Uint8List> pendingBytes;

  /// A friendly message by piece, for the last attempt that failed.
  final Map<String, String> errors;

  /// The piece whose photo is being sent, '' when none.
  final String busyPieceId;

  /// Opened from the notification: the block is drawn to be seen.
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ask = request.photoAsk;
    if (ask == null) return const SizedBox.shrink();
    final pieces = piecesAskedForPhoto(request);
    final color = highlight ? AppColors.cobaltDeep : AppColors.warn;
    var primaryUsed = false;
    return Container(
      key: const Key('photo-ask-block'),
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(
          color: color.withValues(alpha: highlight ? 0.6 : 0.35),
          width: highlight ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.photo_camera_outlined, size: 22, color: color),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  ask.isCustomerSourced
                      ? l10n.pfcPhotoCustomerTitle
                      : l10n.prqPhotoAskTitle(request.businessName),
                  key: const Key('photo-ask-title'),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            ask.isCustomerSourced
                ? l10n.pfcPhotoLaterBody(request.businessName)
                : l10n.prqPhotoAskLead,
            style: const TextStyle(
              fontSize: 13,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
          if (ask.note.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                ask.note,
                key: const Key('photo-ask-note'),
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  fontStyle: FontStyle.italic,
                  color: AppColors.ink,
                ),
              ),
            ),
          for (final piece in pieces) ...[
            const SizedBox(height: AppSpacing.md),
            Builder(
              builder: (context) {
                final needs =
                    piece.photoPaths.isEmpty &&
                    piece.photoCount == 0 &&
                    (sentBytes[piece.id] ?? const []).isEmpty;
                final primary = needs && !primaryUsed;
                if (primary) primaryUsed = true;
                return _PiecePhotos(
                  piece: piece,
                  request: request,
                  service: service,
                  sent: sentBytes[piece.id] ?? const [],
                  pending: pendingBytes[piece.id],
                  error: errors[piece.id],
                  busy: busyPieceId == piece.id,
                  anyBusy: busyPieceId.isNotEmpty,
                  primary: primary,
                  needs: needs,
                  onAdd: () => onAdd(piece.id),
                  onRetry: () => onRetry(piece.id),
                );
              },
            ),
          ],
        ],
      ),
    );
  }
}

class _PiecePhotos extends StatelessWidget {
  const _PiecePhotos({
    required this.piece,
    required this.request,
    required this.service,
    required this.sent,
    required this.pending,
    required this.error,
    required this.busy,
    required this.anyBusy,
    required this.primary,
    required this.needs,
    required this.onAdd,
    required this.onRetry,
  });

  final RequestPiece piece;
  final PackageRequest request;
  final PackageRequestService service;
  final List<Uint8List> sent;
  final Uint8List? pending;
  final String? error;
  final bool busy;
  final bool anyBusy;
  final bool primary;
  final bool needs;
  final VoidCallback onAdd;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final id = piece.id;
    final failed = error != null && !busy;
    final olderPaths = (piece.photoPaths.length - sent.length).clamp(
      0,
      piece.photoPaths.length,
    );
    final canAdd =
        canAddPhotoTo(request, piece) &&
        piece.photoPaths.length + sent.length < requestMaxPhotosPerPiece;
    return RequestCard(
      color: AppColors.paper,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            requestPieceTitle(l10n, piece),
            key: Key('photo-ask-piece:$id'),
            style: const TextStyle(
              fontSize: 14.5,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          if (piece.photoPaths.isNotEmpty ||
              sent.isNotEmpty ||
              pending != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                // Photos sent from this phone are in the list already once
                // the request is read again: show them once.
                for (var i = 0; i < olderPaths; i++)
                  RequestPhotoThumb(
                    key: Key('photo-ask-thumb:$id:$i'),
                    path: piece.photoPaths[i],
                    service: service,
                    size: 64,
                  ),
                for (var i = 0; i < sent.length; i++)
                  _MemoryThumb(
                    key: Key('photo-ask-sent:$id:$i'),
                    bytes: sent[i],
                  ),
                if (pending != null)
                  _MemoryThumb(
                    key: Key('photo-ask-pending:$id'),
                    bytes: pending!,
                    dim: busy,
                  ),
              ],
            ),
          ],
          if (busy) ...[
            const SizedBox(height: AppSpacing.sm),
            const LinearProgressIndicator(
              key: Key('photo-ask-progress'),
              minHeight: 3,
            ),
            const SizedBox(height: 4),
            Text(
              l10n.prqPhotoSending,
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
          ] else if (failed) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              error!,
              key: Key('photo-ask-error:$id'),
              style: const TextStyle(fontSize: 13, color: AppColors.errorRed),
            ),
            if (pending != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: Key('photo-ask-retry:$id'),
                  onPressed: anyBusy ? null : onRetry,
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text(l10n.prqPhotoRetry),
                ),
              ),
          ] else if (sent.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Row(
              children: [
                const Icon(
                  Icons.check_circle_outline,
                  size: 16,
                  color: AppColors.sage,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    l10n.prqPhotoSentLine,
                    key: Key('photo-ask-sent-line:$id'),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.sage,
                    ),
                  ),
                ),
              ],
            ),
          ],
          if (canAdd && pending == null) ...[
            const SizedBox(height: AppSpacing.sm),
            if (primary)
              RequestPrimaryButton(
                key: Key('photo-ask-add:$id'),
                label: l10n.prqPhotoAddButton,
                busyLabel: l10n.prqPhotoSending,
                busy: busy,
                onTap: anyBusy ? null : onAdd,
              )
            else
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: Key('photo-ask-add:$id'),
                  onPressed: anyBusy ? null : onAdd,
                  icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                  label: Text(
                    needs ? l10n.prqPhotoAddButton : l10n.prqPhotoAddAnother,
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _MemoryThumb extends StatelessWidget {
  const _MemoryThumb({super.key, required this.bytes, this.dim = false});

  final Uint8List bytes;
  final bool dim;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      child: Opacity(
        opacity: dim ? 0.55 : 1,
        child: SizedBox(
          width: 64,
          height: 64,
          child: Image.memory(
            bytes,
            fit: BoxFit.cover,
            gaplessPlayback: true,
            errorBuilder: (_, _, _) => const ColoredBox(
              color: AppColors.parchment,
              child: Icon(
                Icons.image_outlined,
                size: 20,
                color: AppColors.muted,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Once the photo is in: one quiet line, no block.
class PhotoAskDoneLine extends StatelessWidget {
  const PhotoAskDoneLine({
    super.key,
    required this.business,
    this.sent = const [],
  });

  final String business;

  /// Photos sent from this phone this time: shown under the line.
  final List<Uint8List> sent;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      key: const Key('photo-ask-done'),
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.check_circle_outline,
                size: 18,
                color: AppColors.sage,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l10n.prqPhotoDoneLine(business),
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AppColors.sage,
                  ),
                ),
              ),
            ],
          ),
          if (sent.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (var i = 0; i < sent.length; i++)
                  _MemoryThumb(
                    key: Key('photo-ask-done-thumb:$i'),
                    bytes: sent[i],
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// The small "Photo needed" chip on a request in the customer's list.
class PhotoNeededChip extends StatelessWidget {
  const PhotoNeededChip({super.key});

  @override
  Widget build(BuildContext context) {
    return RequestBadge(
      key: const Key('request-card-photo-needed'),
      icon: Icons.photo_camera_outlined,
      label: AppLocalizations.of(context)!.prqPhotoNeededChip,
      color: AppColors.warn,
    );
  }
}

/// The staff side of "Ask for a photo", on the estimate screen: the button,
/// whether the customer was asked and when, and whether WhatsApp went out.
/// Pricing never waits for it: the estimate can be sent with or without the
/// photo.
class StaffPhotoAskCard extends StatelessWidget {
  const StaffPhotoAskCard({
    super.key,
    required this.request,
    required this.locale,
    required this.nowMs,
    required this.onAsk,
    this.busy = false,
    this.retryAtMs = 0,
    this.answer,
  });

  final PackageRequest request;
  final String locale;
  final int nowMs;
  final VoidCallback onAsk;
  final bool busy;

  /// When "Ask again" opens (the server's, from its answer or refusal).
  final int retryAtMs;

  /// What the last ask answered on this screen, if any.
  final RequestPhotoAsked? answer;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ask = request.photoAsk;
    final canAsk = canAskForPhoto(request);
    if (ask == null && !canAsk) return const SizedBox.shrink();
    final waiting = ask != null && !ask.done;
    final retryAt = retryAtMs > (ask?.retryAtMs ?? 0)
        ? retryAtMs
        : (ask?.retryAtMs ?? 0);
    final tooSoon = photoAskTooSoon(retryAt, nowMs);
    final askedAt = ask?.askedAt;
    return RequestCard(
      key: const Key('photo-ask-staff'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.prqAskPhotoTitle,
                  style: const TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
              if (ask != null)
                RequestBadge(
                  key: const Key('photo-ask-status'),
                  icon: waiting
                      ? Icons.hourglass_empty
                      : Icons.check_circle_outline,
                  label: waiting
                      ? l10n.prqAskPhotoWaitingChip
                      : l10n.prqAskPhotoDoneChip,
                  color: waiting ? AppColors.warn : AppColors.sage,
                ),
            ],
          ),
          if (askedAt != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.prqAskPhotoAsked(displayMonthDayTime(askedAt, locale)),
                key: const Key('photo-ask-asked-at'),
                style: const TextStyle(fontSize: 13, color: AppColors.muted),
              ),
            ),
          if (answer != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs),
              child: Text(
                answer!.whatsappSent
                    ? l10n.prqAskPhotoSentWhatsapp
                    : l10n.prqAskPhotoNotSent,
                key: Key(
                  answer!.whatsappSent
                      ? 'photo-ask-whatsapp-sent'
                      : 'photo-ask-whatsapp-not-sent',
                ),
                style: TextStyle(
                  fontSize: 13,
                  height: 1.35,
                  color: answer!.whatsappSent ? AppColors.sage : AppColors.warn,
                ),
              ),
            ),
          if (canAsk) ...[
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton.icon(
              key: const Key('photo-ask-button'),
              onPressed: busy || tooSoon ? null : onAsk,
              icon: busy
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.photo_camera_outlined, size: 18),
              label: Text(
                ask == null ? l10n.prqAskPhotoButton : l10n.prqAskPhotoAgain,
              ),
            ),
            if (tooSoon)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  l10n.prqAskPhotoAgainAt(
                    displayMonthDayTime(
                      DateTime.fromMillisecondsSinceEpoch(retryAt),
                      locale,
                    ),
                  ),
                  key: const Key('photo-ask-retry-at'),
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AppColors.muted,
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// The "Waiting for photo" chip on a request in the business's list.
class PhotoWaitingChip extends StatelessWidget {
  const PhotoWaitingChip({super.key});

  @override
  Widget build(BuildContext context) {
    return RequestBadge(
      key: const Key('request-card-photo-waiting'),
      icon: Icons.hourglass_empty,
      label: AppLocalizations.of(context)!.prqAskPhotoWaitingChip,
      color: AppColors.warn,
    );
  }
}
