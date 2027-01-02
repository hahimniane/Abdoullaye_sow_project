/// The company's side of a request Laawol handles (docs/LAAWOL_HANDLES.md
/// §6-§7): the tags on the request and the one "Send your best price"
/// question. It never sees another company's price.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/laawol_handles.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/money_input.dart' show parseMoneyCents;
import 'app_snackbars.dart';
import 'package_request_widgets.dart';

/// "Ready to send now", "Customer needs it fast", and what became of the
/// best-price question. Nothing on an ordinary request.
class HandledRequestTags extends StatelessWidget {
  const HandledRequestTags({super.key, required this.request});

  final PackageRequest request;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final handling = request.handling;
    if (handling == null) return const SizedBox.shrink();
    final ask = handling.bestPriceAsk;
    final answered = ask != null && !ask.open;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (handling.ready || handling.fast)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if (handling.ready)
                  RequestBadge(
                    key: const Key('handled-tag-ready'),
                    icon: Icons.inventory_2_outlined,
                    label: l10n.lhReadyToSend,
                    color: AppColors.sage,
                  ),
                if (handling.fast)
                  RequestBadge(
                    key: const Key('handled-tag-fast'),
                    icon: Icons.bolt,
                    label: l10n.lhNeedsFast,
                    color: AppColors.warn,
                  ),
              ],
            ),
          ),
        if (answered && ask.priceCents != null)
          Text(
            l10n.lhBestSent(formatRequestCents(ask.priceCents!)),
            key: const Key('handled-best-sent'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppColors.sage,
            ),
          ),
        // Said with the best price too, as on the website.
        if (handling.isFinal)
          Text(
            l10n.lhBestFinal,
            key: const Key('handled-final'),
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
      ],
    );
  }
}

/// The price box with "Send this price" and "This is my best price".
class BestPriceCard extends StatefulWidget {
  const BestPriceCard({
    super.key,
    required this.businessId,
    required this.requestId,
    required this.ask,
    required this.service,
    this.answerByMs,
    this.onAnswered,
  });

  final String businessId;
  final String requestId;
  final BestPriceAsk ask;
  final PackageRequestService service;
  final int? answerByMs;

  /// The answer was accepted.
  final VoidCallback? onAnswered;

  @override
  State<BestPriceCard> createState() => _BestPriceCardState();
}

class _BestPriceCardState extends State<BestPriceCard> {
  final _price = TextEditingController();
  String _busy = '';
  String _error = '';

  @override
  void dispose() {
    _price.dispose();
    super.dispose();
  }

  Future<void> _answer(bool keep) async {
    if (_busy.isNotEmpty) return;
    final l10n = AppLocalizations.of(context)!;
    String answer = 'best';
    int? cents;
    if (!keep) {
      final decision = bestPriceDecision(
        widget.ask,
        parseMoneyCents(_price.text),
      );
      if (decision.reason case final reason?) {
        AppHaptics.refuse();
        setState(
          () => _error = reason == 'best_price_too_low'
              ? l10n.lhErrBestPriceTooLow(
                  formatRequestCents(widget.ask.floorCents),
                )
              : l10n.lhErrBestPriceNotLower,
        );
        return;
      }
      answer = decision.answer;
      cents = decision.cents;
    }
    setState(() {
      _busy = keep ? 'keep' : 'send';
      _error = '';
    });
    try {
      await widget.service
          .answerBetterPrice(
            bestPricePayload(
              businessId: widget.businessId,
              requestId: widget.requestId,
              answer: answer,
              cents: cents,
            ),
          )
          .timeout(
            const Duration(seconds: 30),
            onTimeout: () => throw const RequestFailure(
              RequestRefusal(code: 'deadline-exceeded'),
            ),
          );
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(
        context,
        l10n.lhBestSent(formatRequestCents(cents ?? widget.ask.fromCents)),
      );
      widget.onAnswered?.call();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = requestRefusalText(l10n, failure.refusal));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = l10n.prqErrGeneric);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final by = widget.answerByMs;
    return RequestCard(
      key: const Key('best-price-card'),
      color: AppColors.mist,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.lhBestTitle,
            style: const TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.lhBestLine,
            style: const TextStyle(
              fontSize: 14,
              height: 1.35,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('best-price-input'),
            controller: _price,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) {
              if (_error.isNotEmpty) setState(() => _error = '');
            },
            decoration: InputDecoration(
              labelText: l10n.lhYourPrice,
              prefixText: r'$ ',
              hintText: (widget.ask.fromCents / 100).toStringAsFixed(2),
              filled: true,
              fillColor: AppColors.paper,
              errorText: _error.isEmpty ? null : _error,
              errorMaxLines: 3,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          RequestPrimaryButton(
            key: const Key('best-price-send'),
            label: l10n.lhBestSend,
            busy: _busy == 'send',
            onTap: _busy.isEmpty ? () => _answer(false) : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          OutlinedButton(
            key: const Key('best-price-keep'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 48),
              backgroundColor: AppColors.paper,
            ),
            onPressed: _busy.isEmpty ? () => _answer(true) : null,
            child: _busy == 'keep'
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(l10n.lhBestKeep, textAlign: TextAlign.center),
          ),
          if (by != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.lhBestAnswerBy(
                handledDateTimeText(
                  DateTime.fromMillisecondsSinceEpoch(by, isUtc: true),
                  Localizations.localeOf(context).languageCode,
                ),
              ),
              key: const Key('best-price-by'),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 13, color: AppColors.ink),
            ),
          ],
        ],
      ),
    );
  }
}

/// The card as a sheet, opened right after the first price or from the
/// request's card. True once answered.
Future<bool> showBestPriceSheet(
  BuildContext context, {
  required String businessId,
  required String requestId,
  required BestPriceAsk ask,
  required PackageRequestService service,
  int? answerByMs,
}) async {
  final answered = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: AppColors.mist,
    builder: (sheet) => SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.lg + MediaQuery.viewInsetsOf(sheet).bottom,
      ),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: BestPriceCard(
            businessId: businessId,
            requestId: requestId,
            ask: ask,
            service: service,
            answerByMs: answerByMs,
            onAnswered: () => Navigator.of(sheet).pop(true),
          ),
        ),
      ),
    ),
  );
  return answered ?? false;
}
