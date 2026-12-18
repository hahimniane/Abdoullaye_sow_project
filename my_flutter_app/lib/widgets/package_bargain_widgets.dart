import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/app_localizations.dart';
import '../services/package_bargain.dart';
import '../services/package_request_service.dart' show RequestFailure;
import '../services/package_requests.dart' show formatRequestCents;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'lot_sheets.dart';
import 'package_request_widgets.dart';

/// Ask for a better price (docs/ASK_DISCOUNT.md). The pieces the customer
/// and business screens share: the customer's button and its answer lines,
/// the two money sheets, and the business's three-button card. Few words,
/// 44 px taps, 16 px padding.

// ---------------------------------------------------------------------------
// Customer.
// ---------------------------------------------------------------------------

/// Under an unagreed price: the "Ask for a better price" button, or what
/// happened to it ("You asked for $900. Waiting for the business.", "Was
/// $1,000, now $900", "This is their best price.", "Too late to bargain...").
/// Draws nothing when there is nothing to say.
class BargainCustomerBlock extends StatelessWidget {
  const BargainCustomerBlock({
    super.key,
    required this.view,
    required this.onAsk,
    this.busy = false,
    this.businessName = '',
    this.totalCents,
  });

  final BargainView view;

  /// For "That is too low for {business}..." once the tries are used.
  final String businessName;
  final int? totalCents;

  /// Opens the sheet; null disables the button.
  final VoidCallback? onAsk;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final bargain = view.bargain;
    if (bargain != null) {
      final text = bargain.isWaiting
          ? l10n.brgWaiting(formatRequestCents(bargain.askedCents))
          : bargain.lowered
          ? l10n.brgWas(
              formatRequestCents(bargain.fromCents),
              formatRequestCents(bargain.answeredCents!),
            )
          : bargain.isBest
          ? l10n.brgBest
          : '';
      if (text.isEmpty) return const SizedBox.shrink();
      return Container(
        key: const Key('bargain-status'),
        width: double.infinity,
        margin: const EdgeInsets.only(top: AppSpacing.sm),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(color: AppColors.rule),
        ),
        child: Row(
          children: [
            Icon(
              bargain.isWaiting
                  ? Icons.hourglass_empty
                  : bargain.lowered
                  ? Icons.trending_down
                  : Icons.sell_outlined,
              size: 20,
              color: AppColors.cobaltDeep,
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                text,
                style: const TextStyle(
                  fontSize: 14,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
          ],
        ),
      );
    }
    if (view.canAsk) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.sm),
        child: SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            key: const Key('bargain-ask'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
            onPressed: busy ? null : onAsk,
            icon: const Icon(Icons.sell_outlined, size: 18),
            label: Text(l10n.brgAskButton),
          ),
        ),
      );
    }
    if (view.triesClosed && totalCents != null) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.sm),
        child: Text(
          l10n.brgTooLowClosed(businessName, formatRequestCents(totalCents!)),
          key: const Key('bargain-tries-closed'),
          style: const TextStyle(
            fontSize: 14,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
      );
    }
    if (view.tooLate) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.sm),
        child: Text(
          l10n.brgTooLate,
          key: const Key('bargain-too-late'),
          style: const TextStyle(
            fontSize: 14,
            height: 1.35,
            color: AppColors.muted,
          ),
        ),
      );
    }
    return const SizedBox.shrink();
  }
}

/// A money field the sheets share ("$" in front, numbers and one mark only).
class _MoneyInput extends StatelessWidget {
  const _MoneyInput({
    required this.fieldKey,
    required this.controller,
    required this.label,
    required this.onChanged,
    this.error,
    this.onSubmitted,
  });

  final Key fieldKey;
  final TextEditingController controller;
  final String label;
  final ValueChanged<String> onChanged;
  final VoidCallback? onSubmitted;
  final String? error;

  @override
  Widget build(BuildContext context) => TextField(
    key: fieldKey,
    controller: controller,
    autofocus: true,
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
    onChanged: onChanged,
    onSubmitted: onSubmitted == null ? null : (_) => onSubmitted!(),
    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
    decoration: InputDecoration(
      labelText: label,
      prefixText: r'$ ',
      errorText: error,
      errorMaxLines: 3,
    ),
  );
}

/// The customer's sheet. [submit] sends the price; when the server refuses
/// the sheet stays open with the words (too low: "Try a higher price." and
/// the tries left; no tries left: their price stays) and pops `true` only
/// when the ask went through. The business's limit is never shown.
Future<bool?> showBargainAskSheet(
  BuildContext context, {
  required int totalCents,
  required String businessName,
  required Future<void> Function(int cents) submit,
}) => showLotSheet<bool>(
  context,
  _AskSheet(
    totalCents: totalCents,
    businessName: businessName,
    submit: submit,
  ),
);

class _AskSheet extends StatefulWidget {
  const _AskSheet({
    required this.totalCents,
    required this.businessName,
    required this.submit,
  });

  final int totalCents;
  final String businessName;
  final Future<void> Function(int cents) submit;

  @override
  State<_AskSheet> createState() => _AskSheetState();
}

class _AskSheetState extends State<_AskSheet> {
  final _controller = TextEditingController();
  String _problem = '';

  /// Words from a server refusal; '' = none.
  String _serverText = '';
  int? _triesLeft;
  bool _closed = false;
  bool _sending = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _clear() {
    if (_problem.isNotEmpty || _serverText.isNotEmpty || _triesLeft != null) {
      setState(() {
        _problem = '';
        _serverText = '';
        _triesLeft = null;
      });
    }
  }

  Future<void> _send() async {
    if (_sending || _closed) return;
    final l10n = AppLocalizations.of(context)!;
    final problem = bargainAskProblem(
      typed: _controller.text,
      totalCents: widget.totalCents,
    );
    if (problem != null) {
      setState(() => _problem = problem);
      return;
    }
    final navigator = Navigator.of(context);
    setState(() => _sending = true);
    try {
      await widget.submit(readBargainCents(_controller.text)!);
      if (mounted) navigator.pop(true);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      final refusal = failure.refusal;
      final tooLow = refusal.has('bargain_too_low');
      final noTries = refusal.has('bargain_no_tries');
      setState(() {
        _sending = false;
        if (noTries || (tooLow && refusal.triesLeft == 0)) {
          _closed = true;
          _serverText = l10n.brgTooLowClosed(
            widget.businessName,
            formatRequestCents(widget.totalCents),
          );
        } else if (tooLow) {
          _triesLeft = refusal.triesLeft;
          _serverText = l10n.brgTooLowTry(widget.businessName);
        } else {
          _serverText = requestRefusalText(l10n, refusal);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final tries = _triesLeft;
    return LotSheetShell(
      title: l10n.brgSheetTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _MoneyInput(
            fieldKey: const Key('bargain-field'),
            controller: _controller,
            label: l10n.brgFieldLabel,
            error: _problem.isNotEmpty
                ? requestReasonText(l10n, _problem) ?? l10n.prqErrGeneric
                : null,
            onChanged: (_) => _clear(),
            onSubmitted: _send,
          ),
          if (_serverText.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              _serverText,
              key: const Key('bargain-server-error'),
              style: const TextStyle(
                fontSize: 14,
                height: 1.35,
                fontWeight: FontWeight.w600,
                color: AppColors.errorRed,
              ),
            ),
          ],
          if (tries != null && !_closed) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(
              tries == 1 ? l10n.brgTryLeftOne : l10n.brgTriesLeft(tries),
              key: const Key('bargain-tries-left'),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.muted,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          Text(
            l10n.brgAskNote(widget.businessName),
            key: const Key('bargain-note'),
            style: const TextStyle(
              fontSize: 14,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
        ],
      ),
      footer: RequestPrimaryButton(
        key: const Key('bargain-send'),
        label: l10n.brgSend,
        busy: _sending,
        onTap: _closed || _sending ? null : _send,
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Business.
// ---------------------------------------------------------------------------

/// The business's counter sheet ("I can do $___"): strictly between the
/// customer's price and the current total. Pops cents, or null.
Future<int?> showBargainCounterSheet(
  BuildContext context, {
  required int askedCents,
  required int totalCents,
}) => showLotSheet<int>(
  context,
  _CounterSheet(askedCents: askedCents, totalCents: totalCents),
);

class _CounterSheet extends StatefulWidget {
  const _CounterSheet({required this.askedCents, required this.totalCents});

  final int askedCents;
  final int totalCents;

  @override
  State<_CounterSheet> createState() => _CounterSheetState();
}

class _CounterSheetState extends State<_CounterSheet> {
  final _controller = TextEditingController();
  String _problem = '';

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _send() {
    final problem = bargainCounterProblem(
      typed: _controller.text,
      askedCents: widget.askedCents,
      totalCents: widget.totalCents,
    );
    if (problem != null) {
      setState(() => _problem = problem);
      return;
    }
    Navigator.of(context).pop(readBargainCents(_controller.text));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return LotSheetShell(
      title: l10n.brgCounterTitle,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _MoneyInput(
            fieldKey: const Key('bargain-counter-field'),
            controller: _controller,
            label: l10n.brgCounterField,
            error: _problem.isEmpty
                ? null
                : requestReasonText(l10n, _problem) ?? l10n.prqErrGeneric,
            onChanged: (_) {
              if (_problem.isNotEmpty) setState(() => _problem = '');
            },
            onSubmitted: _send,
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l10n.brgCounterRange(
              formatRequestCents(widget.askedCents + 1),
              formatRequestCents(widget.totalCents - 1),
            ),
            key: const Key('bargain-counter-range'),
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: AppColors.muted,
            ),
          ),
        ],
      ),
      footer: RequestPrimaryButton(
        key: const Key('bargain-counter-send'),
        label: l10n.brgSend,
        onTap: _send,
      ),
    );
  }
}

/// On the business's request: "The customer asks for $900 (your price
/// $1,000)" with Yes / "I can do $___" / "This is my best price"; once it
/// answered, one line of what it said. Draws nothing without a bargain.
class BargainBusinessCard extends StatelessWidget {
  const BargainBusinessCard({
    super.key,
    required this.bargain,
    required this.totalCents,
    required this.onAnswer,
    this.busy = false,
  });

  final Bargain? bargain;

  /// The business's current total.
  final int totalCents;

  /// `yes`, `counter` (with cents) or `best`.
  final Future<void> Function(String answer, int? cents) onAnswer;
  final bool busy;

  Future<void> _counter(BuildContext context, Bargain bargain) async {
    final cents = await showBargainCounterSheet(
      context,
      askedCents: bargain.askedCents,
      totalCents: totalCents,
    );
    if (cents == null) return;
    await onAnswer(bargainAnswerCounter, cents);
  }

  @override
  Widget build(BuildContext context) {
    final b = bargain;
    if (b == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    if (!b.isWaiting) {
      final text = b.isYes
          ? l10n.brgYouSaidYes(formatRequestCents(b.answeredCents ?? 0))
          : b.isCounter
          ? l10n.brgYouOffered(formatRequestCents(b.answeredCents ?? 0))
          : l10n.brgYouSaidBest;
      return RequestBanner(
        key: const Key('bargain-answered'),
        text: text,
        icon: Icons.sell_outlined,
        color: AppColors.muted,
      );
    }
    final button = ButtonStyle(
      minimumSize: WidgetStateProperty.all(const Size.fromHeight(48)),
    );
    return RequestCard(
      key: const Key('bargain-card'),
      color: AppColors.mist,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.sell_outlined,
                size: 22,
                color: AppColors.cobaltDeep,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l10n.brgCardTitle(
                    formatRequestCents(b.askedCents),
                    formatRequestCents(totalCents),
                  ),
                  key: const Key('bargain-card-title'),
                  style: const TextStyle(
                    fontSize: 16,
                    height: 1.3,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          FilledButton(
            key: const Key('bargain-yes'),
            style: button,
            onPressed: busy
                ? null
                : () => onAnswer(bargainAnswerYes, b.askedCents),
            child: Text(l10n.brgYes(formatRequestCents(b.askedCents))),
          ),
          if (bargainCanCounter(b, totalCents)) ...[
            const SizedBox(height: AppSpacing.sm),
            OutlinedButton(
              key: const Key('bargain-counter'),
              style: button,
              onPressed: busy ? null : () => _counter(context, b),
              child: Text(l10n.brgCounterButton),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          OutlinedButton(
            key: const Key('bargain-best'),
            style: button,
            onPressed: busy ? null : () => onAnswer(bargainAnswerBest, null),
            child: Text(l10n.brgBestButton),
          ),
        ],
      ),
    );
  }
}
