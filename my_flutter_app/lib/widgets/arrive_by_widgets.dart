import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/arrive_by.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';

// "When do you need it?" and "Arrives in about" (docs/ARRIVE_BY.md): picture
// buttons, few words. Dates are always month first.

String neededByChipLabel(AppLocalizations l10n, String reason) =>
    switch (reason) {
      'new_year' => l10n.abNewYear,
      'korite' => l10n.abKorite,
      'tabaski' => l10n.abTabaski,
      _ => l10n.abByDate,
    };

/// "Needs it by 12/31/2026 (9 days)": the business card's strong line.
String needsByLineText(
  AppLocalizations l10n,
  DateTime needed,
  DateTime today,
) {
  final count = needsByCount(needed, today);
  final date = shortDate(needed, today);
  return switch (count.when) {
    NeedsByWhen.late => l10n.abNeedsByLate(date),
    NeedsByWhen.today => l10n.abNeedsByToday(date),
    NeedsByWhen.oneDay => l10n.abNeedsByOne(date),
    NeedsByWhen.days => l10n.abNeedsByDays(date, '${count.days}'),
  };
}

/// "6–8 weeks" / "5–7 days" for one drop-down choice.
String transitLabel(AppLocalizations l10n, Transit t, String mode) {
  final u = transitUnits(t, mode);
  return u.weeks
      ? l10n.abWeeksRange('${u.from}', '${u.to}')
      : l10n.abDaysRange('${u.from}', '${u.to}');
}

class _Pick extends StatelessWidget {
  const _Pick({
    super.key,
    required this.icon,
    required this.label,
    required this.active,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: active,
    child: PressableScale(
      scale: 0.98,
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 88),
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          border: Border.all(
            color: active ? AppColors.cobalt : AppColors.rule,
            width: active ? 2 : 1,
          ),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 36, color: AppColors.cobalt),
            const SizedBox(height: AppSpacing.sm),
            Text(
              label,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// The customer's optional "When do you need it?". [value] null = No rush.
class NeededByQuestion extends StatefulWidget {
  const NeededByQuestion({
    super.key,
    required this.value,
    required this.today,
    required this.mode,
    required this.onChanged,
    this.airAvailable = false,
    this.onSwitchToAir,
  });

  final NeededBy? value;
  final DateTime today;

  /// `sea` or `air`: which too-soon warning applies.
  final String mode;
  final ValueChanged<NeededBy?> onChanged;

  /// Air exists for this route: the sea warning offers Switch to Air.
  final bool airAvailable;
  final VoidCallback? onSwitchToAir;

  @override
  State<NeededByQuestion> createState() => _NeededByQuestionState();
}

class _NeededByQuestionState extends State<NeededByQuestion> {
  late bool _byDate = widget.value != null;

  Future<void> _pick() async {
    final t = dayOnly(widget.today);
    final first = DateTime(t.year, t.month, t.day);
    final current = widget.value?.date;
    final picked = await showDatePicker(
      context: context,
      initialDate: current == null
          ? first.add(const Duration(days: 30))
          : DateTime(current.year, current.month, current.day),
      firstDate: first,
      lastDate: first.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;
    widget.onChanged(
      NeededBy(date: DateTime.utc(picked.year, picked.month, picked.day)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final value = widget.value;
    final warning = tooSoonWarning(
      mode: widget.mode,
      needed: value?.date,
      today: widget.today,
    );
    return Column(
      key: const Key('needed-by'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: _Pick(
                key: const Key('needed-by:no-rush'),
                icon: Icons.all_inclusive,
                label: l10n.abNoRush,
                active: !_byDate,
                onTap: () {
                  setState(() => _byDate = false);
                  widget.onChanged(null);
                },
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: _Pick(
                key: const Key('needed-by:date'),
                icon: Icons.event,
                label: l10n.abByDate,
                active: _byDate,
                onTap: () => setState(() => _byDate = true),
              ),
            ),
          ],
        ),
        if (_byDate) ...[
          const SizedBox(height: AppSpacing.md),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final chip in neededByChips(widget.today))
                ChoiceChip(
                  key: Key('needed-by:chip:${chip.reason}'),
                  selected: value == chip,
                  label: Text(
                    chip.reason == 'new_year'
                        ? neededByChipLabel(l10n, chip.reason)
                        : '${neededByChipLabel(l10n, chip.reason)} '
                              '(${l10n.abAboutDate(shortDate(chip.date, widget.today))})',
                  ),
                  onSelected: (_) => widget.onChanged(chip),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          OutlinedButton.icon(
            key: const Key('needed-by:pick'),
            onPressed: _pick,
            icon: const Icon(Icons.calendar_month),
            label: Text(
              value == null ? l10n.abPickDate : fullDate(value.date),
            ),
          ),
        ],
        if (warning != TooSoon.none) ...[
          const SizedBox(height: AppSpacing.md),
          Container(
            key: Key('needed-by:warn:${warning.name}'),
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              color: AppColors.warn.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
              border: Border.all(color: AppColors.warn),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.warning_amber, color: AppColors.warn),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Text(
                        warning == TooSoon.sea
                            ? l10n.abSeaSoon
                            : l10n.abAirSoon,
                        style: const TextStyle(
                          fontSize: 15,
                          height: 1.4,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                  ],
                ),
                if (warning == TooSoon.sea &&
                    widget.airAvailable &&
                    widget.onSwitchToAir != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  FilledButton.icon(
                    key: const Key('needed-by:switch-air'),
                    onPressed: widget.onSwitchToAir,
                    icon: const Icon(Icons.flight),
                    label: Text(l10n.abSwitchAir),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}

/// A customer's price card lines: "Arrives about 12/28 – 01/02", the grey
/// "Estimate, not a promise", and the can-arrive line. Nothing without
/// [transit] (an old business app).
class ArrivesAboutLines extends StatelessWidget {
  const ArrivesAboutLines({
    super.key,
    required this.transit,
    required this.today,
    this.plannedDate = '',
    this.neededBy,
    this.canMeetValue,
    this.arrival,
  });

  final Transit? transit;
  final DateTime today;
  final String plannedDate;
  final NeededBy? neededBy;
  final CanMeet? canMeetValue;

  /// The server's own count, shown when it sends one.
  final ArrivalRange? arrival;

  @override
  Widget build(BuildContext context) {
    final t = transit;
    if (t == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final range =
        arrival?.text(today) ??
        arrivalRangeText(
          arrivalStart(plannedDate: plannedDate, today: today),
          t,
          today,
        );
    final needed = neededBy;
    final can = canMeetValue;
    final (icon, text, color) = needed == null || can == null
        ? (null, '', AppColors.ink)
        : switch (can) {
            CanMeet.yes => (
              Icons.check_circle,
              l10n.abCanYes(shortDate(needed.date, today)),
              Colors.green.shade700,
            ),
            CanMeet.maybe => (
              Icons.help,
              l10n.abCanMaybe(shortDate(needed.date, today)),
              AppColors.warn,
            ),
            CanMeet.no => (
              Icons.cancel,
              l10n.abCanNo(shortDate(needed.date, today)),
              Colors.red.shade700,
            ),
          };
    return Column(
      key: const Key('arrives-about'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.event_available, size: 20, color: AppColors.ink),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(
                l10n.abArrivesAbout(range),
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                  color: AppColors.ink,
                ),
              ),
            ),
          ],
        ),
        Text(
          l10n.abEstimate,
          style: const TextStyle(fontSize: 12.5, color: Colors.grey),
        ),
        if (icon != null) ...[
          const SizedBox(height: AppSpacing.xs),
          Row(
            key: const Key('arrives-about:can'),
            children: [
              Icon(icon, size: 20, color: color),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w700,
                    color: color,
                  ),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }
}

/// The business's price form: the required "Arrives in about" drop-down
/// (counted from drop-off) and, when the customer gave a day, "Can it arrive
/// by 12/31?" with Yes / Maybe / Too late.
class ArriveInAboutField extends StatelessWidget {
  const ArriveInAboutField({
    super.key,
    required this.mode,
    required this.transit,
    required this.onTransit,
    required this.today,
    this.neededBy,
    this.canMeetValue,
    this.onCanMeet,
    this.enabled = true,
    this.showError = false,
  });

  /// `air` or `sea` (a car request uses sea).
  final String mode;
  final Transit? transit;
  final ValueChanged<Transit?> onTransit;
  final DateTime today;
  final NeededBy? neededBy;
  final CanMeet? canMeetValue;
  final ValueChanged<CanMeet>? onCanMeet;
  final bool enabled;

  /// Send was tapped without a choice.
  final bool showError;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final needed = neededBy;
    return Column(
      key: const Key('arrive-in-about'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<Transit>(
          key: ValueKey('arrive-in-about:menu:${transit?.minDays}'),
          initialValue: transit,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: '${l10n.abArrivesIn} (${l10n.abFromDropoff})',
            prefixIcon: const Icon(Icons.event_available),
            errorText: showError && transit == null
                ? l10n.abArrivesRequired
                : null,
          ),
          hint: Text(l10n.abChoose),
          items: [
            for (final t in transitOptionsFor(mode))
              DropdownMenuItem(
                value: t,
                child: Text(transitLabel(l10n, t, mode)),
              ),
          ],
          onChanged: enabled ? onTransit : null,
        ),
        if (needed != null) ...[
          const SizedBox(height: AppSpacing.md),
          Text(
            l10n.abCanItTitle(shortDate(needed.date, today)),
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              for (final (i, c) in CanMeet.values.indexed) ...[
                if (i > 0) const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: _Pick(
                    key: Key('can-meet:${c.name}'),
                    icon: switch (c) {
                      CanMeet.yes => Icons.check_circle,
                      CanMeet.maybe => Icons.help,
                      CanMeet.no => Icons.cancel,
                    },
                    label: switch (c) {
                      CanMeet.yes => l10n.abYes,
                      CanMeet.maybe => l10n.abMaybe,
                      CanMeet.no => l10n.abTooLate,
                    },
                    active: canMeetValue == c,
                    onTap: enabled && onCanMeet != null
                        ? () => onCanMeet!(c)
                        : () {},
                  ),
                ),
              ],
            ],
          ),
        ],
      ],
    );
  }
}

/// The business's strong line: "Needs it by 12/31 (9 days)". Nothing when
/// the customer gave no day.
class NeedsByLine extends StatelessWidget {
  const NeedsByLine({super.key, required this.neededBy, required this.today});

  final NeededBy? neededBy;
  final DateTime today;

  @override
  Widget build(BuildContext context) {
    final needed = neededBy;
    if (needed == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final count = needsByCount(needed.date, today);
    final urgent = count.when != NeedsByWhen.days || count.days <= 7;
    final color = urgent ? AppColors.warn : AppColors.ink;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        key: const Key('needs-by-line'),
        children: [
          Icon(Icons.event, size: 18, color: color),
          const SizedBox(width: AppSpacing.xs),
          Expanded(
            child: Text(
              needsByLineText(l10n, needed.date, today),
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
