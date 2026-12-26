import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/whatsapp_waiting.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// The red number: hidden at 0, "9+" above 9.
class WaitingCountBubble extends StatelessWidget {
  const WaitingCountBubble({super.key, required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    final text = waitingBadgeText(count);
    if (text.isEmpty) return const SizedBox.shrink();
    return Container(
      constraints: const BoxConstraints(minWidth: 18),
      height: 18,
      padding: const EdgeInsets.symmetric(horizontal: 5),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.errorRed,
        borderRadius: BorderRadius.circular(9),
      ),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 11,
          height: 1.1,
          fontWeight: FontWeight.w700,
          color: Colors.white,
        ),
      ),
    );
  }
}

/// Which counter a badge reads.
enum WhatsAppWaitingScope { business, laawol }

/// A live red count of WhatsApp customers waiting. Silent (nothing drawn)
/// at 0, while loading, and when Firebase is not up.
class WhatsAppWaitingBadge extends StatefulWidget {
  const WhatsAppWaitingBadge({
    super.key,
    required this.scope,
    this.businessId = '',
    this.feed,
    this.builder,
  });

  final WhatsAppWaitingScope scope;
  final String businessId;
  final WhatsAppWaitingFeed? feed;

  /// Draws the count when it is above 0; the red number when null.
  final Widget Function(BuildContext context, int count)? builder;

  @override
  State<WhatsAppWaitingBadge> createState() => _WhatsAppWaitingBadgeState();
}

class _WhatsAppWaitingBadgeState extends State<WhatsAppWaitingBadge> {
  Stream<int>? _stream;

  @override
  void initState() {
    super.initState();
    _stream = _open();
  }

  @override
  void didUpdateWidget(WhatsAppWaitingBadge old) {
    super.didUpdateWidget(old);
    if (old.businessId != widget.businessId ||
        old.scope != widget.scope ||
        old.feed != widget.feed) {
      _stream = _open();
    }
  }

  Stream<int>? _open() {
    try {
      final feed = widget.feed ?? FirestoreWhatsAppWaitingFeed();
      if (widget.scope == WhatsAppWaitingScope.laawol) {
        return feed.laawolWaiting();
      }
      if (widget.businessId.isEmpty) return null;
      return feed.businessWaiting(widget.businessId);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final stream = _stream;
    if (stream == null) return const SizedBox.shrink();
    return StreamBuilder<int>(
      stream: stream,
      builder: (context, snap) {
        final count = snap.hasError ? 0 : (snap.data ?? 0);
        if (count <= 0) return const SizedBox.shrink();
        final custom = widget.builder;
        if (custom != null) return custom(context, count);
        return Semantics(
          label: AppLocalizations.of(context)!.waWaitingCount(count),
          child: ExcludeSemantics(
            child: KeyedSubtree(
              key: const Key('whatsapp-waiting-badge'),
              child: WaitingCountBubble(count: count),
            ),
          ),
        );
      },
    );
  }
}

/// "N customers waiting for your reply" - a 56px-high tap that opens
/// Support > Needs reply. Hidden at 0.
class WhatsAppWaitingCard extends StatelessWidget {
  const WhatsAppWaitingCard({
    super.key,
    required this.businessId,
    required this.onOpen,
    this.feed,
  });

  final String businessId;
  final VoidCallback onOpen;
  final WhatsAppWaitingFeed? feed;

  @override
  Widget build(BuildContext context) {
    return WhatsAppWaitingBadge(
      scope: WhatsAppWaitingScope.business,
      businessId: businessId,
      feed: feed,
      builder: (context, count) {
        final l10n = AppLocalizations.of(context)!;
        return Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Material(
            color: AppColors.errorRed.withValues(alpha: 0.08),
            borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
            child: InkWell(
              key: const Key('whatsapp-waiting-card'),
              borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
              onTap: onOpen,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 56),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 10,
                  ),
                  child: Row(
                    children: [
                      WaitingCountBubble(count: count),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          l10n.waWaitingCard(count),
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                      ),
                      const Icon(Icons.chevron_right, color: AppColors.muted),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
