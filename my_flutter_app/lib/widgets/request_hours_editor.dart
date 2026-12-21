import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../utils/date_display.dart';
import 'package_request_widgets.dart';

/// A week of opening hours, one line per day: open or closed, and the two
/// times. Used by the request settings (each location) and the Guinea -> USA
/// office (docs/GUINEA_TO_USA.md section 9.4).
class RequestHoursEditor extends StatelessWidget {
  const RequestHoursEditor({
    super.key,
    required this.keyPrefix,
    required this.week,
    required this.enabled,
    required this.onChanged,
  });

  /// Each day's row is keyed "[keyPrefix]:mon".
  final String keyPrefix;
  final RequestWeekHours week;
  final bool enabled;
  final ValueChanged<RequestWeekHours> onChanged;

  void _setOpen(String day, bool open) {
    final hours = week.day(day);
    onChanged(
      week.withDay(
        day,
        hours.copyWith(
          open: open,
          from: hours.from.isEmpty ? '09:00' : hours.from,
          to: hours.to.isEmpty ? '18:00' : hours.to,
        ),
      ),
    );
  }

  Future<void> _pickTime(
    BuildContext context,
    String day, {
    required bool from,
  }) async {
    final hours = week.day(day);
    final minutes =
        requestMinutesOf(from ? hours.from : hours.to) ?? (from ? 540 : 1080);
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(hour: minutes ~/ 60, minute: minutes % 60),
    );
    if (picked == null || !context.mounted) return;
    final value = requestHhmm(picked.hour * 60 + picked.minute);
    onChanged(
      week.withDay(
        day,
        from ? hours.copyWith(from: value) : hours.copyWith(to: value),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final locale = dateLocaleOf(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, day) in requestWeekdays.indexed)
          _DayRow(
            key: Key('$keyPrefix:$day'),
            // 2026-01-05 is a Monday.
            dayLabel: displayWeekdayShort(DateTime(2026, 1, 5 + i), locale),
            hours: week.day(day),
            locale: locale,
            enabled: enabled,
            onOpen: (open) => _setOpen(day, open),
            onFrom: () => _pickTime(context, day, from: true),
            onTo: () => _pickTime(context, day, from: false),
          ),
      ],
    );
  }
}

class _DayRow extends StatelessWidget {
  const _DayRow({
    super.key,
    required this.dayLabel,
    required this.hours,
    required this.locale,
    required this.enabled,
    required this.onOpen,
    required this.onFrom,
    required this.onTo,
  });

  final String dayLabel;
  final RequestDayHours hours;
  final String locale;
  final bool enabled;
  final ValueChanged<bool> onOpen;
  final VoidCallback onFrom;
  final VoidCallback onTo;

  static final _timeStyle = TextButton.styleFrom(
    minimumSize: const Size(44, 44),
    padding: const EdgeInsets.symmetric(horizontal: 4),
  );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Row(
        children: [
          SizedBox(
            width: 44,
            child: Text(
              dayLabel,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          ),
          Switch.adaptive(
            value: hours.open,
            onChanged: enabled ? onOpen : null,
          ),
          const SizedBox(width: 4),
          Expanded(
            child: hours.open
                ? Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 2,
                    children: [
                      TextButton(
                        onPressed: enabled ? onFrom : null,
                        style: _timeStyle,
                        child: Text(requestClockText(hours.from, locale)),
                      ),
                      const Text('–'),
                      TextButton(
                        onPressed: enabled ? onTo : null,
                        style: _timeStyle,
                        child: Text(requestClockText(hours.to, locale)),
                      ),
                    ],
                  )
                : Text(
                    l10n.prqDayClosed,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
