import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/lot_ledger.dart' show lotDollarsToCents;
import '../services/parking_discount_service.dart' show ParkingDiscountFailure;
import '../services/parking_month_statement.dart'
    show ParkingRateSegment, parkingMoney, parkingBaseRateCents;
import '../services/parking_rate_change.dart';
import '../services/parking_rate_change_service.dart';
import '../services/parking_rates.dart' show ParkingRateChoice;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/action_confirmation.dart';
import '../utils/date_display.dart';
import 'app_snackbars.dart';
import 'lot_sheets.dart';

/// The words for a refused rate change, by the server's `details.reason`.
String parkingRateRefusalText(AppLocalizations l10n, String reason) =>
    switch (reason) {
      'rate_same' => l10n.rcrSame,
      'rate_below_paid' => l10n.rcrBelowPaid,
      'not_a_business_entry' ||
      'payment_method_not_direct' => l10n.rcrNotDirect,
      'car_voided' => l10n.rcrVoided,
      'car_not_found' => l10n.rcrCarNotFound,
      'priced_by_week_or_month' => l10n.rcrPricedByWeek,
      'rate_bad_amount' => l10n.rcrInvalidAmount,
      'rate_bad_date' ||
      'rate_date_before_start' ||
      'rate_date_after_end' => l10n.rcrInvalidDate,
      'rate_date_too_far' => l10n.rcrDateTooFar,
      'rate_card_unknown' || 'rate_card_mismatch' => l10n.rcrCardMismatch,
      'rate_change_not_found' => l10n.rcrNotFound,
      _ => l10n.lotCouldNotSave,
    };

String parkingRateFailureText(
  AppLocalizations l10n,
  ParkingDiscountFailure failure,
) {
  if (failure.reason.isNotEmpty) {
    return parkingRateRefusalText(l10n, failure.reason);
  }
  if (failure.notAllowed) return l10n.pmeNotAllowed;
  return l10n.lotCouldNotSave;
}

/// "Change rate" on a parked car (docs/PARKING_RATE_CHANGE.md): a rate
/// picker (the lot's rate cards, or "Other price"), a Starting date, a
/// preview worked out with the server's own pricing rule, a confirm, and the
/// car's rate history with "Undo rate change". Shown to anyone with the
/// parking permission, like the discount actions.
class ParkingRateChangeActions extends StatefulWidget {
  const ParkingRateChangeActions({
    super.key,
    required this.car,
    required this.entryId,
    required this.rateChoices,
    required this.staffNames,
    required this.onChanged,
    this.service = const ParkingRateChangeService(),
    this.now,
    this.pickDate,
  });

  /// The car's record fields (`parkedCars/{id}`).
  final Map<String, dynamic> car;
  final String entryId;

  /// The lot's rate cards (the standard price, id '', is left out here).
  final List<ParkingRateChoice> rateChoices;
  final Map<String, String> staffNames;
  final Future<void> Function() onChanged;
  final ParkingRateChangeService service;
  final DateTime Function()? now;

  /// The date picker, for tests.
  final Future<DateTime?> Function(
    BuildContext context,
    DateTime initial,
    DateTime first,
    DateTime last,
  )?
  pickDate;

  @override
  State<ParkingRateChangeActions> createState() =>
      _ParkingRateChangeActionsState();
}

class _ParkingRateChangeActionsState extends State<ParkingRateChangeActions> {
  bool _open = false;
  String _cardId = '';
  final _amount = TextEditingController();
  int? _day;
  bool _busy = false;
  String _error = '';

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  DateTime get _now => widget.now?.call() ?? DateTime.now();

  List<ParkingRateChoice> get _cards => [
    for (final c in widget.rateChoices)
      if (c.id.isNotEmpty) c,
  ];

  ParkingRateChoice? get _card {
    for (final c in _cards) {
      if (c.id == _cardId) return c;
    }
    return null;
  }

  /// The picked rate, in cents; -1 when none is entered yet.
  int get _rateCents {
    final card = _card;
    if (card != null) return (card.dailyRate * 100).round();
    return lotDollarsToCents(_amount.text) ?? -1;
  }

  void _openForm() {
    final bounds = rateChangeBounds(widget.car, _now);
    if (bounds == null) return;
    setState(() {
      _open = true;
      _cardId = '';
      _amount.clear();
      _day = bounds.defaultDay;
      _error = '';
    });
  }

  void _close() => setState(() {
    _open = false;
    _error = '';
  });

  Future<void> _pickRate() async {
    final l10n = AppLocalizations.of(context)!;
    const other = '__other__';
    final picked = await pickLotOption<String>(
      context,
      title: l10n.rcrNewRate,
      selected: _card == null ? other : _cardId,
      options: [
        for (final c in _cards) LotOption(c.id, c.optionLabel),
        LotOption(other, l10n.rcrOtherPrice),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() {
      _cardId = picked == other ? '' : picked;
      _error = '';
    });
  }

  Future<void> _pickDay(RateChangeBounds bounds) async {
    final initial = rateDayDate(_day ?? bounds.defaultDay);
    final first = rateDayDate(bounds.firstDay);
    final last = rateDayDate(bounds.lastDay);
    final picked = widget.pickDate != null
        ? await widget.pickDate!(context, initial, first, last)
        : await showDatePicker(
            context: context,
            initialDate: initial,
            firstDate: first,
            lastDate: last,
          );
    if (picked != null && mounted) {
      setState(() {
        _day = rateDayOfDate(picked);
        _error = '';
      });
    }
  }

  String _previewText(AppLocalizations l10n, RateChangePreview p) {
    final locale = dateLocaleOf(context);
    String day(String key) => displayDay(key, locale);
    if (!p.closed) {
      return p.wholeStay
          ? l10n.rcrPreviewWhole(parkingMoney(p.newRateCents))
          : l10n.rcrPreviewOpen(
              displayDate(rateDayDate(p.fromDay), locale),
              parkingMoney(p.newRateCents),
            );
    }
    String line(ParkingRateSegment g) => l10n.rcrSegment(
      day(g.fromDayKey),
      day(g.toDayKey),
      l10n.pmeParkingLine(g.days, parkingMoney(g.rateCents)),
    );
    return l10n.rcrPreviewClosed(
      p.lines.map(line).join(' · '),
      parkingMoney(p.newTotalCents),
      parkingMoney(p.oldTotalCents),
    );
  }

  Future<void> _save(RateChangePreview preview) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy) return;
    final locale = dateLocaleOf(context);
    final base = preview.wholeStay
        ? l10n.rcrConfirmWhole(parkingMoney(preview.newRateCents))
        : l10n.rcrConfirmFrom(
            parkingMoney(preview.newRateCents),
            displayDate(rateDayDate(preview.fromDay), locale),
          );
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.rcrConfirmTitle,
      message:
          base +
          (preview.closed
              ? l10n.rcrConfirmTotal(
                  parkingMoney(preview.oldTotalCents),
                  parkingMoney(preview.newTotalCents),
                )
              : ''),
      confirmLabel: l10n.rcrChange,
      icon: Icons.sell_outlined,
    );
    if (!confirmed || !mounted) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.service.change(
        entryId: widget.entryId,
        fromDayKey: rateDayKey(preview.fromDay),
        dailyRateCents: preview.newRateCents,
        parkingRateId: _cardId,
      );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() => _open = false);
      showSuccessSnackBar(context, l10n.rcrDone);
      await widget.onChanged();
    } on ParkingDiscountFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = parkingRateFailureText(l10n, failure));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _undo(ParkingRateChangeEntry change) async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy) return;
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.rcrUndoTitle,
      message: l10n.rcrUndoBody(
        displayDay(change.fromDayKey, dateLocaleOf(context)),
      ),
      confirmLabel: l10n.rcrUndo,
      icon: Icons.undo,
      destructive: true,
    );
    if (!confirmed || !mounted) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.service.undo(entryId: widget.entryId, changeId: change.id);
      if (!mounted) return;
      AppHaptics.commit();
      showSuccessSnackBar(context, l10n.rcrUndoneDone);
      await widget.onChanged();
    } on ParkingDiscountFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = parkingRateFailureText(l10n, failure));
    } catch (_) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _error = l10n.lotCouldNotSave);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final car = widget.car;
    final locale = dateLocaleOf(context);
    final blocked = rateChangeBlockedReason(car);
    final live = liveRateChanges(car);
    final past = pastRateChanges(car);
    final bounds = rateChangeBounds(car, _now);
    final canChange = blocked.isEmpty && bounds != null;
    // Cars that are not the business's own direct ones have nothing to show.
    if (blocked == 'payment_method_not_direct' || blocked == 'car_voided') {
      if (live.isEmpty && past.isEmpty) return const SizedBox.shrink();
    }
    final base = parkingBaseRateCents(car);
    String when(int ms) => ms > 0
        ? displayDateTime(DateTime.fromMillisecondsSinceEpoch(ms), locale)
        : '';
    final preview = _open && bounds != null && _day != null && _rateCents > 0
        ? ratePreview(car, rateCents: _rateCents, fromDay: _day!, now: _now)
        : null;
    final muted = const TextStyle(fontSize: 11.5, color: AppColors.muted);
    return Column(
      key: const Key('parking-rate-change'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (live.isNotEmpty || past.isNotEmpty) ...[
          Text(
            l10n.rcrHistory,
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: AppColors.muted,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.rcrStartedAt(parkingMoney(base)),
            key: const Key('rate-base'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          for (final c in live)
            Padding(
              key: Key('rate-change-${c.id}'),
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.rcrChangeLine(
                            parkingMoney(c.dailyRateCents),
                            displayDay(c.fromDayKey, locale),
                          ),
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.ink,
                          ),
                        ),
                        Text(
                          [
                            if (c.label.isNotEmpty) c.label,
                            if ((widget.staffNames[c.byUid] ?? '').isNotEmpty)
                              l10n.pmeDiscLineBy(widget.staffNames[c.byUid]!),
                            when(c.atMs),
                          ].where((x) => x.isNotEmpty).join(' · '),
                          style: muted,
                        ),
                      ],
                    ),
                  ),
                  if (canChange)
                    TextButton(
                      key: Key('rate-undo-${c.id}'),
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        minimumSize: const Size(0, 32),
                        foregroundColor: AppColors.errorRed,
                      ),
                      onPressed: _busy ? null : () => _undo(c),
                      child: Text(l10n.rcrUndo),
                    ),
                ],
              ),
            ),
          for (final c in past)
            Padding(
              key: Key('rate-past-${c.id}'),
              padding: const EdgeInsets.only(top: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.rcrChangeLine(
                      parkingMoney(c.dailyRateCents),
                      displayDay(c.fromDayKey, locale),
                    ),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.muted,
                      decoration: TextDecoration.lineThrough,
                    ),
                  ),
                  Text(
                    c.why == 'undone'
                        ? l10n.pmeDiscUndone(when(c.atMs))
                        : l10n.rcrReplacedOn(when(c.atMs)),
                    style: muted.copyWith(fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
        ],
        if (!canChange && blocked == 'priced_by_week_or_month')
          Text(
            l10n.rcrPricedByWeek,
            key: const Key('rate-priced-by-week'),
            style: muted,
          ),
        if (canChange && !_open)
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: const Key('rate-open'),
              onPressed: _busy ? null : _openForm,
              icon: const Icon(Icons.sell_outlined, size: 18),
              label: Text(l10n.rcrChange),
            ),
          ),
        if (canChange && _open) ...[
          if (_cards.isNotEmpty) ...[
            LotPickerField(
              key: const Key('rate-picker'),
              label: l10n.rcrNewRate,
              value: _card?.optionLabel ?? l10n.rcrOtherPrice,
              placeholder: l10n.rcrNewRate,
              onTap: _busy ? () {} : _pickRate,
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          if (_card == null)
            TextField(
              key: const Key('rate-amount'),
              controller: _amount,
              enabled: !_busy,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              onChanged: (_) => setState(() => _error = ''),
              decoration: InputDecoration(
                labelText: _cards.isEmpty
                    ? l10n.rcrNewRate
                    : l10n.rcrPricePerDay,
                prefixText: r'$ ',
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
          LotPickerField(
            key: const Key('rate-start'),
            label: l10n.rcrStarting,
            value: displayDate(rateDayDate(_day ?? bounds.defaultDay), locale),
            placeholder: l10n.rcrStarting,
            onTap: _busy ? () {} : () => _pickDay(bounds),
          ),
          const SizedBox(height: 4),
          Text(l10n.rcrWholeStayNote, style: muted),
          const SizedBox(height: AppSpacing.sm),
          if (preview != null && preview.ok)
            Text(
              _previewText(l10n, preview),
              key: const Key('rate-preview'),
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          if (preview != null && !preview.ok)
            Text(
              parkingRateRefusalText(l10n, preview.reason),
              key: const Key('rate-preview-refusal'),
              style: const TextStyle(fontSize: 12.5, color: AppColors.errorRed),
            ),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              Expanded(
                child: LotSheetButton(
                  key: const Key('rate-save'),
                  label: l10n.rcrChange,
                  busy: _busy,
                  tone: LotTone.good,
                  onTap: preview != null && preview.ok
                      ? () => _save(preview)
                      : null,
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              TextButton(
                key: const Key('rate-cancel'),
                onPressed: _busy ? null : _close,
                child: Text(l10n.cancel),
              ),
            ],
          ),
        ],
        if (_error.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            _error,
            key: const Key('rate-error'),
            style: const TextStyle(fontSize: 12.5, color: AppColors.errorRed),
          ),
        ],
      ],
    );
  }
}
