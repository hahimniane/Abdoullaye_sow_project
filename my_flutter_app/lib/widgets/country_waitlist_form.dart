import 'dart:async';

import 'package:flutter/material.dart';

import '../data/country_catalog.dart';
import '../l10n/app_localizations.dart';
import '../services/country_waitlist.dart';
import '../services/package_requests.dart' show requestMaxName;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'country_phone_field.dart';
import 'lot_sheets.dart';

/// "Tell me when you ship to my country": shown in place of the normal next
/// steps when the picked country has no business. Draws the form; the call
/// is [joiner] (a fake in tests).
class CountryWaitlistForm extends StatefulWidget {
  const CountryWaitlistForm({
    super.key,
    required this.countryId,
    required this.countryName,
    required this.language,
    required this.joiner,
    required this.onServed,
    this.onChooseAnother,
    this.seedName = '',
    this.seedPhone = '',
  });

  final String countryId;
  final String countryName;

  /// `en` or `fr`.
  final String language;
  final WaitlistJoiner joiner;

  /// "Continue" after "Good news": the screen reloads its options.
  final VoidCallback onServed;

  /// "Choose another country": opens the country picker again.
  final VoidCallback? onChooseAnother;
  final String seedName;
  final String seedPhone;

  @override
  State<CountryWaitlistForm> createState() => _CountryWaitlistFormState();
}

class _CountryWaitlistFormState extends State<CountryWaitlistForm> {
  late final _name = TextEditingController(text: widget.seedName);
  late final _phone = TextEditingController(text: widget.seedPhone);
  String _from = waitlistDefaultFrom;
  String _kind = '';
  bool _sending = false;
  bool _done = false;
  bool _served = false;
  bool _tried = false;
  String _error = '';

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  WaitlistForm get _form => WaitlistForm(
    name: _name.text,
    phone: _phone.text,
    fromText: _from,
    itemKind: _kind,
    // Pressing the button is the consent (the sentence under it says so).
    consent: true,
  );

  List<String> get _problems => _tried ? waitlistProblems(_form) : const [];

  String _message(AppLocalizations l10n, String reason) => switch (reason) {
    'country_invalid' => l10n.cwlErrCountry,
    'name_required' => l10n.cwlErrName,
    'phone_invalid' => l10n.cwlErrPhone,
    'item_kind_invalid' => l10n.cwlErrKind,
    'consent_required' => l10n.cwlErrConsent,
    'text_too_long' => l10n.cwlErrTooLong,
    'rate_limited' => l10n.cwlErrRate,
    _ => l10n.cwlErrGeneric,
  };

  String _kindLabel(AppLocalizations l10n, String kind) => switch (kind) {
    'barrel' => l10n.cwlKindBarrel,
    'packages' => l10n.cwlKindPackages,
    'car' => l10n.cwlKindCar,
    _ => l10n.cwlKindOther,
  };

  Future<void> _chooseFrom() async {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context);
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.cwlFrom,
      searchHint: l10n.prqSearchCountry,
      selected: _from,
      sections: [
        LotOptionSection(l10n.cwlFrom, [
          for (final c in CountryCatalog.all)
            LotOption(
              c.name,
              localizedCountryName(c.displayCode, c.name, locale),
              searchText: c.name,
            ),
        ]),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() => _from = picked);
  }

  Future<void> _chooseKind() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.cwlWhat,
      selected: _kind,
      options: [
        for (final kind in waitlistItemKinds)
          LotOption(kind, _kindLabel(l10n, kind)),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() => _kind = picked);
  }

  Future<void> _submit() async {
    if (_sending) return;
    setState(() {
      _tried = true;
      _error = '';
    });
    if (waitlistProblems(_form).isNotEmpty) return;
    setState(() => _sending = true);
    try {
      // The call that never answers is a button that never comes back.
      await widget
          .joiner(waitlistPayload(widget.countryId, _form, widget.language))
          .timeout(waitlistTimeout);
      if (!mounted) return;
      setState(() => _done = true);
    } catch (error) {
      if (!mounted) return;
      final reason = waitlistReasonOf(error);
      setState(() {
        if (reason == 'country_served') {
          _served = true;
        } else {
          _error = _message(AppLocalizations.of(context)!, reason);
        }
      });
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Widget _notice(String text, {Key? key, IconData? icon}) => Container(
    key: key,
    width: double.infinity,
    padding: const EdgeInsets.all(AppSpacing.lg),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: AppColors.hairline),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 20, color: AppColors.ink),
          const SizedBox(width: AppSpacing.md),
        ],
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 14,
              height: 1.4,
              color: AppColors.ink,
            ),
          ),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (_done) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.lg),
        child: _notice(
          l10n.cwlThanks(widget.countryName),
          key: const Key('waitlist-done'),
          icon: Icons.check_circle_outline_rounded,
        ),
      );
    }
    if (_served) {
      return Padding(
        padding: const EdgeInsets.only(top: AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _notice(l10n.cwlServed, key: const Key('waitlist-served')),
            const SizedBox(height: AppSpacing.md),
            FilledButton(
              key: const Key('waitlist-continue'),
              style: FilledButton.styleFrom(minimumSize: const Size(0, 48)),
              onPressed: widget.onServed,
              child: Text(l10n.cwlContinue),
            ),
          ],
        ),
      );
    }
    final problems = _problems;
    String? error(String code, String text) =>
        problems.contains(code) ? text : null;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.lg),
      child: Column(
        key: const Key('waitlist-form'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _notice(
            l10n.cwlNotice(widget.countryName),
            key: const Key('waitlist-notice'),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const Key('waitlist-name'),
            controller: _name,
            maxLength: requestMaxName,
            textCapitalization: TextCapitalization.words,
            autofillHints: const [AutofillHints.name],
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: l10n.cwlName,
              counterText: '',
              errorText: error('name_required', l10n.cwlErrName),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          CountryPhoneField(
            key: const Key('waitlist-phone'),
            controller: _phone,
            labelText: l10n.cwlPhone,
            errorText: error('phone_invalid', l10n.cwlErrPhone),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: const Key('waitlist-from'),
            label: l10n.cwlFrom,
            value: localizedCountryName(
              CountryCatalog.all
                  .where((c) => c.name == _from)
                  .firstOrNull
                  ?.displayCode,
              _from,
              Localizations.localeOf(context),
            ),
            placeholder: l10n.cwlFrom,
            onTap: _chooseFrom,
          ),
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: const Key('waitlist-kind'),
            label: l10n.cwlWhat,
            value: _kind.isEmpty ? '' : _kindLabel(l10n, _kind),
            placeholder: l10n.cwlWhat,
            error: error('item_kind_invalid', l10n.cwlErrKind),
            onTap: _chooseKind,
          ),
          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                _error,
                key: const Key('waitlist-error'),
                style: const TextStyle(color: AppColors.errorRed),
              ),
            ),
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            key: const Key('waitlist-submit'),
            style: FilledButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: _sending ? null : _submit,
            child: _sending
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(l10n.cwlSubmit),
          ),
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: Text(
              l10n.cwlConsentNote,
              key: const Key('waitlist-consent-note'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 14,
                height: 1.4,
                color: AppColors.muted,
              ),
            ),
          ),
          if (widget.onChooseAnother != null)
            TextButton(
              key: const Key('waitlist-choose-another'),
              style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
              onPressed: widget.onChooseAnother,
              child: Text(l10n.cwlChooseAnother),
            ),
        ],
      ),
    );
  }
}
