import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/push_notification_service.dart';
import '../services/request_ringer.dart';
import '../theme/app_colors.dart';

/// Wraps the whole app: while a new request rings in the open app, a bar
/// sits on top of every screen until somebody opens or silences it.
class RequestRingHost extends StatelessWidget {
  const RequestRingHost({super.key, required this.child, this.ringer});

  final Widget child;
  final RequestRinger? ringer;

  @override
  Widget build(BuildContext context) {
    final r = ringer ?? RequestRinger.instance;
    return Stack(
      children: [
        child,
        ValueListenableBuilder<List<RingingRequest>>(
          valueListenable: r.ringing,
          builder: (context, rings, _) {
            if (rings.isEmpty) return const SizedBox.shrink();
            return Positioned(
              left: 12,
              right: 12,
              top: MediaQuery.of(context).padding.top + 8,
              child: RequestRingBanner(
                ring: rings.last,
                count: rings.length,
                ringer: r,
              ),
            );
          },
        ),
      ],
    );
  }
}

class RequestRingBanner extends StatelessWidget {
  const RequestRingBanner({
    super.key,
    required this.ring,
    required this.ringer,
    this.count = 1,
    this.onOpen,
  });

  /// The newest ringing request (the one "Open request" opens).
  final RingingRequest ring;

  /// How many requests ring at once.
  final int count;
  final RequestRinger ringer;

  /// Tests replace the navigation.
  final void Function(RingingRequest ring)? onOpen;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    // Two or more at once: say so, so nobody thinks there is only one.
    final title = count > 1
        ? (l10n?.requestRingTitleMany(count) ?? '$count new package requests')
        : ring.title.isNotEmpty
        ? ring.title
        : (l10n?.requestRingTitle ?? 'New package request');
    return Material(
      key: const Key('request-ring-banner'),
      color: AppColors.cobalt,
      elevation: 8,
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.notifications_active_outlined,
                  color: Colors.white,
                  size: 22,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            if (ring.body.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                ring.body,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: AppColors.mist, fontSize: 14),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  key: const Key('request-ring-silence'),
                  style: TextButton.styleFrom(
                    foregroundColor: Colors.white,
                    minimumSize: const Size(48, 44),
                  ),
                  onPressed: ringer.silence,
                  child: Text(l10n?.requestRingSilence ?? 'Silence'),
                ),
                const SizedBox(width: 6),
                FilledButton(
                  key: const Key('request-ring-open'),
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: AppColors.cobalt,
                    minimumSize: const Size(48, 44),
                  ),
                  onPressed: () {
                    // Only this one stops; the others keep ringing.
                    ringer.dismiss(ring.requestId);
                    if (onOpen != null) {
                      onOpen!(ring);
                    } else {
                      PushNotificationService.instance.openFromData(ring.data);
                    }
                  },
                  child: Text(l10n?.requestRingOpen ?? 'Open request'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
