import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/estimate_display.dart';
import '../services/package_requests.dart' show formatRequestCents;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// "This price is for everything on your list" and "I will send less"
/// (docs/DISCOUNT_FOR_EVERYTHING.md section 2; the web's `SendLessBlock`).
///
/// Most customers do not read well: one short line, big minus and plus
/// buttons, and the new price shown before anything is sent. A row says
/// "Not sending" at zero.
class SendLessBlock extends StatefulWidget {
  const SendLessBlock({
    super.key,
    required this.options,
    required this.names,
    required this.onSend,
    this.busy = false,
  });

  final SendLessOptions options;

  /// Each row's name by piece id.
  final Map<String, String> names;
  final bool busy;

  /// The pieces kept and the total the customer saw: sent as
  /// `expectTotalCents`, so a price that moved meanwhile is refused.
  final void Function(List<({String id, int quantity})> pieces, int totalCents)
  onSend;

  @override
  State<SendLessBlock> createState() => _SendLessBlockState();
}

class _SendLessBlockState extends State<SendLessBlock> {
  bool _open = false;
  late final Map<String, int> _kept = {
    for (final row in widget.options.rows) row.id: row.max,
  };

  void _step(SendLessRow row, int by) => setState(() {
    final next = (_kept[row.id] ?? row.max) + by;
    _kept[row.id] = next < 0 ? 0 : (next > row.max ? row.max : next);
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (!_open) {
      return Container(
        key: const Key('send-less-closed'),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: _box(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l10n.dfeForAllLine,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              l10n.dfeSendingLess,
              style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
            ),
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton(
              key: const Key('send-less-open'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              onPressed: widget.busy ? null : () => setState(() => _open = true),
              child: Text(l10n.dfeIWillSendLess),
            ),
          ],
        ),
      );
    }
    final options = widget.options;
    final total = sendLessTotal(options, _kept);
    final count = sendLessCount(options, _kept);
    final changed = sendLessChanged(options, _kept);
    return Container(
      key: const Key('send-less-open-block'),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: _box(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.dfeWhatWillYouSend,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final row in options.rows)
            _row(l10n, row, _kept[row.id] ?? row.max),
          if (changed && count > 0) ...[
            const SizedBox(height: AppSpacing.sm),
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.dfeNewPrice,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                Text(
                  formatRequestCents(total),
                  key: const Key('send-less-new-price'),
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: AppColors.cobaltDeep,
                  ),
                ),
              ],
            ),
            Text(
              l10n.dfeDiscountWasForAll,
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
          ],
          if (count < 1)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                l10n.dfeKeepOne,
                key: const Key('send-less-keep-one'),
                style: const TextStyle(fontSize: 13, color: AppColors.warn),
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  key: const Key('send-less-back'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: widget.busy
                      ? null
                      : () => setState(() => _open = false),
                  child: Text(l10n.back),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                flex: 2,
                child: FilledButton(
                  key: const Key('send-less-send'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: widget.busy || !changed || count < 1
                      ? null
                      : () => widget.onSend([
                          for (final row in options.rows)
                            (id: row.id, quantity: _kept[row.id] ?? row.max),
                        ], total),
                  child: widget.busy
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Text(l10n.dfeSendOnlyThese),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _row(AppLocalizations l10n, SendLessRow row, int quantity) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        key: Key('send-less-row:${row.id}'),
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.names[row.id] ?? '',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: quantity < 1 ? AppColors.muted : AppColors.ink,
                  ),
                ),
                if (quantity < 1)
                  Text(
                    l10n.dfeNotSending,
                    key: Key('send-less-gone:${row.id}'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.warn,
                    ),
                  ),
              ],
            ),
          ),
          IconButton(
            key: Key('send-less-minus:${row.id}'),
            tooltip: l10n.dfeOneLess,
            iconSize: 26,
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: widget.busy || quantity < 1 ? null : () => _step(row, -1),
            icon: const Icon(Icons.remove_circle_outline),
          ),
          SizedBox(
            width: 28,
            child: Text(
              '$quantity',
              key: Key('send-less-count:${row.id}'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
          ),
          IconButton(
            key: Key('send-less-plus:${row.id}'),
            tooltip: l10n.dfeOneMore,
            iconSize: 26,
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: widget.busy || quantity >= row.max
                ? null
                : () => _step(row, 1),
            icon: const Icon(Icons.add_circle_outline),
          ),
        ],
      ),
    );
  }

  BoxDecoration _box() => BoxDecoration(
    color: AppColors.parchment,
    borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
    border: Border.all(color: AppColors.rule),
  );
}
