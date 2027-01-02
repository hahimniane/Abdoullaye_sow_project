/// "Calls" for super admins (docs/LAAWOL_HANDLES.md Part B, §13): who
/// called whom through Laawol, how long they talked, and who to call back.
library;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../l10n/app_localizations.dart';
import '../services/eastern_clock.dart' show easternWallAsLocal, shopToday;
import '../services/laawol_call_log.dart';
import '../services/package_codes.dart' show packagePhoneCallUri;
import '../services/package_request_service.dart' show RequestFailure;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/handled_countdown.dart' show openOutside;
import '../widgets/package_request_widgets.dart';

/// US style, month first, 12-hour, New York's clock.
String callTimeText(DateTime instant, String locale) {
  final wall = easternWallAsLocal(instant);
  // Month first in both languages (owner's rule for every date).
  return '${DateFormat('MM/dd/yyyy', locale).format(wall)} '
      '${displayTime(wall, locale)}';
}

enum _Range { today, week, month, custom }

class LaawolCallLogScreen extends StatefulWidget {
  const LaawolCallLogScreen({
    super.key,
    this.api,
    this.openLink,
    this.clock = DateTime.now,
  });

  final LaawolCallLogApi? api;
  final Future<bool> Function(Uri uri)? openLink;
  final DateTime Function() clock;

  @override
  State<LaawolCallLogScreen> createState() => _LaawolCallLogScreenState();
}

class _LaawolCallLogScreenState extends State<LaawolCallLogScreen> {
  late final LaawolCallLogApi _api = widget.api ?? FirebaseLaawolCallLogApi();

  CallLogPage? _page;
  Object? _error;
  CallFilters _filters = const CallFilters();
  _Range _range = _Range.week;
  DateTimeRange? _custom;

  /// The custom range picked was wider than 31 days: its last 31 are shown
  /// and the screen says so.
  bool _customCut = false;
  bool _tests = false;
  int _ticket = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  DateTimeRange get _dates {
    final today = shopToday(widget.clock());
    DateTime back(int days) =>
        DateTime(today.year, today.month, today.day - days);
    return switch (_range) {
      _Range.today => DateTimeRange(start: today, end: today),
      _Range.week => DateTimeRange(start: back(6), end: today),
      _Range.month => DateTimeRange(start: back(29), end: today),
      _Range.custom => _custom ?? DateTimeRange(start: back(6), end: today),
    };
  }

  Future<void> _load() async {
    final ticket = ++_ticket;
    setState(() {
      _page = null;
      _error = null;
    });
    final dates = _dates;
    final ms = callRangeMs(dates.start, dates.end);
    try {
      // The api itself gives up after 30 seconds.
      final page = await _api.list(
        fromMs: ms.fromMs,
        toMs: ms.toMs,
        needsFollowUp: _filters.needsFollowUp,
        showTests: _tests,
      );
      if (!mounted || ticket != _ticket) return;
      setState(() => _page = page);
    } catch (error) {
      if (!mounted || ticket != _ticket) return;
      setState(() => _error = error);
    }
  }

  Future<void> _pickRange(_Range range) async {
    if (range == _Range.custom) {
      final today = shopToday(widget.clock());
      final picked = await showDateRangePicker(
        context: context,
        firstDate: DateTime(today.year - 2),
        lastDate: today,
        initialDateRange: _custom,
      );
      if (picked == null || !mounted) return;
      _custom = picked;
      _customCut = callRangeTooLong(picked.start, picked.end);
    }
    setState(() => _range = range);
    await _load();
  }

  Future<void> _followUp(CallLogRow row) async {
    final l10n = AppLocalizations.of(context)!;
    final note = await showDialog<String>(
      context: context,
      builder: (_) => const _NoteDialog(),
    );
    if (note == null || !mounted) return;
    try {
      await _api.followUp(row.rowId, note);
      if (!mounted) return;
      AppHaptics.commit();
      await _load();
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(
        context,
        failure.refusal.has('note_too_long')
            ? l10n.clNoteTooLong
            : failure.refusal.has('call_not_found')
            ? l10n.clNotFound
            : requestRefusalText(l10n, failure.refusal),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final page = _page;
    return Scaffold(
      backgroundColor: AppColors.cream,
      appBar: AppBar(title: Text(l10n.clTitle)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          key: const Key('call-log'),
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            for (final child in _children(l10n, page))
              Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 720),
                  child: SizedBox(width: double.infinity, child: child),
                ),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _children(AppLocalizations l10n, CallLogPage? page) {
    final rows = page == null
        ? const <CallLogRow>[]
        : filterCallRows(page.rows, _filters);
    final companies = page == null
        ? const <({String id, String name})>[]
        : companiesInRows(page.rows);
    final percent = page?.totals.answeredPercent;
    return [
      if (page != null)
        Wrap(
          key: const Key('call-totals'),
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final text in [
              l10n.clToday(page.totals.today),
              l10n.clWeek(page.totals.week),
              if (percent != null) l10n.clAnsweredPercent('$percent'),
              l10n.clTalkTime(page.totals.talkMinutes),
            ])
              Chip(label: Text(text), backgroundColor: AppColors.paper),
          ],
        ),
      const SizedBox(height: AppSpacing.sm),
      Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final (range, label) in [
            (_Range.today, l10n.clRangeToday),
            (_Range.week, l10n.clRange7),
            (_Range.month, l10n.clRange30),
            (_Range.custom, l10n.clRangeCustom),
          ])
            ChoiceChip(
              key: Key('call-range:${range.name}'),
              label: Text(label),
              selected: _range == range,
              onSelected: (_) => _pickRange(range),
            ),
        ],
      ),
      if (_range == _Range.custom && _customCut)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            l10n.clRangeMax,
            key: const Key('call-range-too-long'),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.warn,
            ),
          ),
        ),
      const SizedBox(height: AppSpacing.sm),
      DropdownButtonFormField<String>(
        key: const Key('call-company'),
        isExpanded: true,
        initialValue: companies.any((c) => c.id == _filters.businessId)
            ? _filters.businessId
            : '',
        decoration: InputDecoration(labelText: l10n.clCompany),
        items: [
          DropdownMenuItem(value: '', child: Text(l10n.clAll)),
          for (final c in companies)
            DropdownMenuItem(
              value: c.id,
              child: Text(c.name, overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (id) =>
            setState(() => _filters = _filters.copyWith(businessId: id ?? '')),
      ),
      const SizedBox(height: AppSpacing.sm),
      Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final (direction, label) in [
            (CallDirection.all, l10n.clAll),
            (CallDirection.customerCalled, l10n.clCustomerCalled),
            (CallDirection.companyCalled, l10n.clCompanyCalled),
          ])
            ChoiceChip(
              key: Key('call-direction:${direction.name}'),
              label: Text(label),
              selected: _filters.direction == direction,
              onSelected: (_) => setState(
                () => _filters = _filters.copyWith(direction: direction),
              ),
            ),
        ],
      ),
      const SizedBox(height: AppSpacing.sm),
      Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final (outcome, label) in [
            (CallOutcomeFilter.all, l10n.clAll),
            (CallOutcomeFilter.answered, l10n.clAnswered),
            (CallOutcomeFilter.missed, l10n.clMissed),
          ])
            ChoiceChip(
              key: Key('call-outcome:${outcome.name}'),
              label: Text(label),
              selected: _filters.outcome == outcome,
              onSelected: (_) => setState(
                () => _filters = _filters.copyWith(outcome: outcome),
              ),
            ),
        ],
      ),
      SwitchListTile(
        key: const Key('call-follow-up-only'),
        contentPadding: EdgeInsets.zero,
        title: Text(l10n.clNeedsFollowUp),
        value: _filters.needsFollowUp,
        onChanged: (v) {
          setState(() => _filters = _filters.copyWith(needsFollowUp: v));
          _load();
        },
      ),
      SwitchListTile(
        key: const Key('call-tests'),
        contentPadding: EdgeInsets.zero,
        title: Text(l10n.clShowTests),
        value: _tests,
        onChanged: (v) {
          setState(() => _tests = v);
          _load();
        },
      ),
      if (page == null)
        Padding(
          padding: const EdgeInsets.only(top: 48),
          child: Center(
            child: _error == null
                ? const CircularProgressIndicator()
                : RequestLoadFailed(message: l10n.clLoadFailed, onRetry: _load),
          ),
        )
      else if (rows.isEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 48),
          child: Text(
            l10n.clEmpty,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted),
          ),
        )
      else
        for (final row in rows) _rowCard(l10n, row),
    ];
  }

  String _outcomeText(AppLocalizations l10n, CallLogRow row) {
    if (row.tap) {
      return switch (row.tapKind) {
        'whatsapp' => l10n.clTappedWhatsApp,
        'number' => l10n.clTappedNumber,
        _ => l10n.clTappedCall,
      };
    }
    final talk = callTalkText(row.talkSeconds) ?? '';
    return switch (row.outcome) {
      'busy' => l10n.clBusy,
      'failed' => l10n.clFailed,
      'missed' => l10n.clMissed,
      'fallback_answered' => [
        l10n.clByLaawol,
        talk,
      ].where((s) => s.isNotEmpty).join(' · '),
      _ => talk,
    };
  }

  Widget _rowCard(AppLocalizations l10n, CallLogRow row) {
    final locale = dateLocaleOf(context);
    final at = row.at;
    final follow = row.followUp;
    final call = packagePhoneCallUri(row.customerPhone);
    final bad = !row.tap && !row.answered && row.outcome != 'ringing';
    const small = TextStyle(fontSize: 13, height: 1.4, color: AppColors.muted);
    return RequestCard(
      key: Key('call-row:${row.rowId}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (at != null) Text(callTimeText(at, locale), style: small),
          Text(
            row.who,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          Text(
            _outcomeText(l10n, row),
            key: Key('call-outcome-text:${row.rowId}'),
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: bad ? AppColors.errorRed : AppColors.ink,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          if (row.ringSeconds case final int ring)
            Text(l10n.clRang(ring), style: small),
          if (row.voiceMessage)
            Row(
              children: [
                const Icon(Icons.voicemail, size: 16, color: AppColors.cobalt),
                const SizedBox(width: 4),
                Flexible(child: Text(l10n.clVoiceMessage, style: small)),
              ],
            ),
          // Words only: the customer's own page has Accept and Cancel on it.
          if (row.requestCode.isNotEmpty)
            SelectableText(row.requestCode, style: small),
          if (row.customerPhone.isNotEmpty)
            Text(row.customerPhone, style: small),
          if (row.needsFollowUp && follow == null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: RequestBadge(
                icon: Icons.phone_callback,
                label: l10n.clNeedsFollowUp,
                color: AppColors.warn,
              ),
            ),
          if (follow != null) ...[
            const SizedBox(height: 4),
            Text(
              l10n.clFollowedUpBy(
                follow.byName,
                follow.at == null ? '' : callTimeText(follow.at!, locale),
              ),
              style: small.copyWith(color: AppColors.sage),
            ),
            if (follow.note.isNotEmpty) Text(follow.note, style: small),
          ],
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              if (call != null)
                OutlinedButton.icon(
                  key: Key('call-back:${row.rowId}'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                  ),
                  onPressed: () => (widget.openLink ?? openOutside)(call),
                  icon: const Icon(Icons.phone, size: 18),
                  label: Text(l10n.pkgCall),
                ),
              if (follow == null)
                OutlinedButton(
                  key: Key('call-follow:${row.rowId}'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                  ),
                  onPressed: () => _followUp(row),
                  child: Text(l10n.clMarkFollowedUp),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _NoteDialog extends StatefulWidget {
  const _NoteDialog();

  @override
  State<_NoteDialog> createState() => _NoteDialogState();
}

class _NoteDialogState extends State<_NoteDialog> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return AlertDialog(
      title: Text(l10n.clMarkFollowedUp),
      content: TextField(
        key: const Key('call-note'),
        controller: _note,
        maxLength: callNoteMax,
        maxLines: 3,
        // Typed words never touch the box's edge.
        decoration: InputDecoration(
          labelText: l10n.clNote,
          border: const OutlineInputBorder(),
          contentPadding: const EdgeInsets.all(14),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        FilledButton(
          key: const Key('call-note-save'),
          onPressed: () => Navigator.of(context).pop(_note.text),
          child: Text(l10n.save),
        ),
      ],
    );
  }
}
