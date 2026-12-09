/// "Boxes stayed" (docs/PIECES_STAYED.md): tick the boxes of a package that
/// are still at the shop, by the number on their label, and save. Pops the
/// line of words to show once saved, or null when closed.
library;

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/container_manifest.dart';
import '../services/pieces_stayed.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/callable_data.dart';
import 'lot_sheets.dart';

/// Opens the sheet; returns what to tell staff once saved, else null.
Future<String?> showPiecesStayedSheet(
  BuildContext context, {
  required String businessId,
  required String containerId,
  required String containerStatus,
  required ContainerLine line,
  required String title,
}) => showLotSheet<String>(
  context,
  PiecesStayedSheet(
    businessId: businessId,
    containerId: containerId,
    containerStatus: containerStatus,
    line: line,
    title: title,
  ),
);

/// A refused save in plain words, by `details.reason`.
String piecesStayedErrorText(AppLocalizations l10n, Object error) {
  if (error is! FirebaseFunctionsException) return l10n.lotCouldNotSave;
  if (error.code == 'permission-denied') return l10n.ldgErrNotAllowed;
  final reason = callableString(callableMap(error.details)['reason']);
  return switch (reason) {
    'stayed_container_arrived' => l10n.stayContainerArrived,
    'stayed_car' => l10n.stayCarRefused,
    'stayed_numbers_invalid' => l10n.stayPickSome,
    'stayed_all' => l10n.stayPickAll,
    'line_not_found' => l10n.ldgErrNotOnContainer,
    _ => l10n.lotCouldNotSave,
  };
}

class PiecesStayedSheet extends StatefulWidget {
  const PiecesStayedSheet({
    super.key,
    required this.businessId,
    required this.containerId,
    required this.containerStatus,
    required this.line,
    required this.title,
  });

  final String businessId;
  final String containerId;
  final String containerStatus;
  final ContainerLine line;

  /// The package as the container list names it.
  final String title;

  @override
  State<PiecesStayedSheet> createState() => _PiecesStayedSheetState();
}

class _PiecesStayedSheetState extends State<PiecesStayedSheet> {
  late final List<StayedChoice> _choices = stayedChoices(widget.line);
  late final int _of = pieceNumberingOf(widget.line).of;

  /// One id per opening: a retried save after a lost answer is the same
  /// request.
  final String _requestId = newStayedRequestId();
  final List<int> _ticked = [];
  bool _busy = false;
  String _error = '';

  void _toggle(int n) {
    setState(() {
      _error = '';
      _ticked.contains(n) ? _ticked.remove(n) : _ticked.add(n);
      _ticked.sort();
    });
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    final problem = stayedSelectionProblem(_ticked, _choices.length);
    if (problem != null) {
      setState(
        () => _error = problem == 'all' ? l10n.stayPickAll : l10n.stayPickSome,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final result = await FirebaseFunctions.instance
          .httpsCallable(piecesStayedCallable)
          .call<Object?>(
            piecesStayedRequest(
              businessId: widget.businessId,
              containerId: widget.containerId,
              lineId: widget.line.id,
              pieceNumbers: _ticked,
              requestId: _requestId,
            ),
          );
      if (!mounted) return;
      final answer = PiecesStayedAnswer.fromCallable(result.data);
      final boxes = numbersText(_ticked);
      Navigator.of(context).pop(
        answer.messaged
            ? l10n.stayDoneMessaged(boxes, answer.partCode)
            : l10n.stayDone(boxes, answer.partCode),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = piecesStayedErrorText(l10n, error);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final shipped = widget.containerStatus == 'shipped';
    final problem = stayedSelectionProblem(_ticked, _choices.length);
    return LotSheetShell(
      title: l10n.stayBoxesStayed,
      subtitle: '${widget.title} · ${l10n.stayIntro}',
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_error.isNotEmpty) ...[
            Text(
              _error,
              key: const Key('stayed-error'),
              style: const TextStyle(fontSize: 13, color: AppColors.errorRed),
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          LotSheetButton(
            key: const Key('stayed-save'),
            label: l10n.staySave,
            busy: _busy,
            busyLabel: l10n.staySave,
            onTap: _busy || problem != null ? null : _save,
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final choice in _choices)
            CheckboxListTile(
              key: Key('stayed-box-${choice.number}'),
              value: _ticked.contains(choice.number),
              onChanged: _busy ? null : (_) => _toggle(choice.number),
              controlAffinity: ListTileControlAffinity.leading,
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: l10n.stayBoxOf(choice.number, _of),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    TextSpan(text: '   ${choice.name}'),
                  ],
                ),
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l10n.stayExplain,
            style: const TextStyle(
              fontSize: 13,
              height: 1.4,
              color: AppColors.muted,
            ),
          ),
          if (shipped) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.stayShippedNote,
              key: const Key('stayed-shipped-note'),
              style: const TextStyle(
                fontSize: 13,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
