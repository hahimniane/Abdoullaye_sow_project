import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/country_waitlist.dart';
import '../services/package_form_start.dart' show startCountryFlag;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'country_phone_field.dart';

/// The box that opens on a ringing bell, and its still for "Done!" and for
/// people who turned motion off.
const waitlistPicture = 'assets/images/country-soon.webp';
const waitlistStillPicture = 'assets/images/country-soon-still.webp';

/// "We're working on it": a country no business ships to yet, or not the way
/// the customer picked ([way], 12/21)
/// (docs/COUNTRY_WAITLIST.md, the website's country-waitlist-form.tsx). Takes
/// the whole step: the picture edge to edge, then one question, the WhatsApp
/// number (owner 12/19). Draws it; the call is [joiner] (a fake in tests).
/// Goes in a scroll view with no padding of its own at the sides.
class CountryWaitlistForm extends StatefulWidget {
  const CountryWaitlistForm({
    super.key,
    required this.countryId,
    required this.countryName,
    required this.language,
    required this.joiner,
    required this.onServed,
    required this.onChooseAnother,
    this.countryFlag = '',
    this.seedName = '',
    this.seedPhone = '',
    this.way = '',
    this.otherWays,
  });

  /// `air` / `sea`: only that way is missing (the country is open the other
  /// way); it goes with the number. '' for a country nobody ships to.
  final String way;

  /// The ways to send it today, under the button and after "Done!".
  final Widget? otherWays;

  final String countryId;

  /// The country's name in the reader's language.
  final String countryName;

  /// Its flag emoji, '' when it has none.
  final String countryFlag;

  /// `en` or `fr`.
  final String language;
  final WaitlistJoiner joiner;

  /// "Continue" after "Good news": the screen reloads its options.
  final VoidCallback onServed;

  /// "Choose another destination": back to the country list.
  final VoidCallback onChooseAnother;

  /// A name already known goes along; it is not asked.
  final String seedName;
  final String seedPhone;

  @override
  State<CountryWaitlistForm> createState() => _CountryWaitlistFormState();
}

class _CountryWaitlistFormState extends State<CountryWaitlistForm> {
  late final _phone = TextEditingController(text: widget.seedPhone);
  final _phoneFocus = FocusNode();
  bool _sending = false;
  bool _done = false;
  bool _served = false;
  bool _tried = false;

  /// Why the last send was refused (a reason code), '' when it was not. The
  /// words are picked while drawing, so they follow a language change.
  String _refusal = '';

  @override
  void dispose() {
    _phone.dispose();
    _phoneFocus.dispose();
    super.dispose();
  }

  WaitlistForm get _form {
    final name = widget.seedName.trim();
    return WaitlistForm(
      // Not on the screen, so it must never be what refuses the send.
      name: name.length > waitlistMaxText
          ? name.substring(0, waitlistMaxText)
          : name,
      phone: _phone.text,
      // Pressing the button is the consent (the sentence under it says so).
      consent: true,
    );
  }

  String _message(AppLocalizations l10n, String reason) => switch (reason) {
    'country_invalid' => l10n.cwlErrCountry,
    'phone_invalid' => l10n.cwlErrPhone,
    'consent_required' => l10n.cwlErrConsent,
    'text_too_long' => l10n.cwlErrTooLong,
    'rate_limited' => l10n.cwlErrRate,
    _ => l10n.cwlErrGeneric,
  };

  /// The answer starts at the picture, wherever the page was scrolled.
  void _showTop() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      Scrollable.ensureVisible(
        context,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    });
  }

  Future<void> _submit() async {
    if (_sending) return;
    setState(() {
      _tried = true;
      _refusal = '';
    });
    if (waitlistProblems(_form).isNotEmpty) {
      _phoneFocus.requestFocus();
      return;
    }
    _phoneFocus.unfocus();
    setState(() => _sending = true);
    try {
      // The call that never answers is a button that never comes back.
      await widget
          .joiner(
            waitlistPayload(
              widget.countryId,
              _form,
              widget.language,
              way: widget.way,
            ),
          )
          .timeout(waitlistTimeout);
      if (!mounted) return;
      setState(() => _done = true);
      _showTop();
    } catch (error) {
      if (!mounted) return;
      final reason = waitlistReasonOf(error);
      setState(() {
        if (reason == 'country_served') {
          _served = true;
        } else {
          _refusal = reason;
        }
      });
      if (_served) _showTop();
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  /// Android says "no animations", an iPhone says "reduce motion".
  bool _motionOff(BuildContext context) =>
      MediaQuery.disableAnimationsOf(context) ||
      View.of(context).platformDispatcher.accessibilityFeatures.reduceMotion;

  Widget _picture(BuildContext context) => AspectRatio(
    aspectRatio: 900 / 504,
    child: ColoredBox(
      color: const Color(0xFFCBD9DE),
      child: Image.asset(
        _done || _motionOff(context) ? waitlistStillPicture : waitlistPicture,
        key: const Key('waitlist-picture'),
        fit: BoxFit.cover,
        gaplessPlayback: true,
        excludeFromSemantics: true,
      ),
    ),
  );

  /// 🇺🇸 USA -> flag + country.
  Widget _route(AppLocalizations l10n) {
    Widget place(String flag, String name) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (flag.isNotEmpty) ...[
          ExcludeSemantics(
            child: Text(
              flag,
              style: const TextStyle(fontSize: 24, height: 1.1),
            ),
          ),
          const SizedBox(width: 10),
        ],
        Flexible(
          child: Text(name, style: _bold.copyWith(color: AppColors.cobalt)),
        ),
      ],
    );
    return Container(
      key: const Key('waitlist-route'),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: AppColors.hairline)),
      ),
      child: Wrap(
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 14,
        runSpacing: 6,
        children: [
          place(
            startCountryFlag('united-states', 'United States'),
            l10n.cwlUsa,
          ),
          Icon(
            switch (widget.way) {
              'air' => Icons.flight_rounded,
              'sea' => Icons.directions_boat_filled_rounded,
              _ => Icons.arrow_forward_rounded,
            },
            key: Key('waitlist-route-way:${widget.way}'),
            size: 22,
            color: AppColors.muted,
          ),
          place(widget.countryFlag, widget.countryName),
        ],
      ),
    );
  }

  // From the theme: the typeface's own bold.
  TextStyle get _title => Theme.of(
    context,
  ).textTheme.displayLarge!.copyWith(height: 1.2, color: AppColors.cobalt);
  TextStyle get _bold => Theme.of(context).textTheme.headlineMedium!;
  static const _text = TextStyle(
    fontSize: 17,
    height: 1.4,
    color: AppColors.ink,
  );
  static final _button = FilledButton.styleFrom(
    minimumSize: const Size(double.infinity, 56),
  );

  // On the words, not in the button's style: there it would replace the
  // app's typeface.
  static const _buttonText = TextStyle(
    fontSize: 18,
    fontWeight: FontWeight.w700,
  );

  Widget _another(AppLocalizations l10n) => TextButton(
    key: const Key('waitlist-choose-another'),
    style: TextButton.styleFrom(
      minimumSize: const Size(0, 48),
      foregroundColor: AppColors.sage,
    ),
    onPressed: widget.onChooseAnother,
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Flexible(
          child: Text(
            l10n.cwlChooseAnother,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(width: AppSpacing.sm),
        const Icon(Icons.arrow_forward_rounded, size: 20),
      ],
    ),
  );

  List<Widget> _doneBody(AppLocalizations l10n) => [
    Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.check_circle_rounded, size: 30, color: AppColors.sage),
        const SizedBox(width: 10),
        Flexible(child: Text(l10n.cwlDone, style: _title)),
      ],
    ),
    const SizedBox(height: AppSpacing.md),
    Text(
      switch (widget.way) {
        'air' => l10n.cwlDoneBodyAir(widget.countryName),
        'sea' => l10n.cwlDoneBodySea(widget.countryName),
        _ => l10n.cwlDoneBody(widget.countryName),
      },
      textAlign: TextAlign.center,
      style: _text,
    ),
    const SizedBox(height: AppSpacing.md),
    ?widget.otherWays,
    _another(l10n),
  ];

  List<Widget> _servedBody(AppLocalizations l10n) => [
    Text(l10n.cwlServed, textAlign: TextAlign.center, style: _text),
    const SizedBox(height: AppSpacing.lg),
    FilledButton(
      key: const Key('waitlist-continue'),
      style: _button,
      onPressed: widget.onServed,
      child: Text(l10n.cwlContinue, style: _buttonText),
    ),
  ];

  List<Widget> _formBody(AppLocalizations l10n) {
    final badPhone =
        _tried && waitlistProblems(_form).contains('phone_invalid');
    return [
      Text(l10n.cwlTitle, textAlign: TextAlign.center, style: _title),
      const SizedBox(height: 6),
      Text(
        switch (widget.way) {
          'air' => l10n.cwlSorryAir,
          'sea' => l10n.cwlSorrySea,
          _ => l10n.cwlSorry,
        },
        key: const Key('waitlist-sorry'),
        textAlign: TextAlign.center,
        style: _text.copyWith(color: AppColors.muted),
      ),
      const SizedBox(height: AppSpacing.md),
      Text.rich(
        TextSpan(
          children: [
            TextSpan(
              text: l10n.cwlCounts,
              style: _bold.copyWith(
                fontSize: 17,
                height: 1.4,
                letterSpacing: 0,
                color: AppColors.sage,
              ),
            ),
            TextSpan(
              text:
                  ' ${widget.way.isEmpty ? l10n.cwlCountsWhy : l10n.cwlCountsWhyWay}',
            ),
          ],
        ),
        key: const Key('waitlist-counts'),
        textAlign: TextAlign.center,
        style: _text,
      ),
      const SizedBox(height: AppSpacing.lg),
      CountryPhoneField(
        key: const Key('waitlist-phone'),
        controller: _phone,
        focusNode: _phoneFocus,
        labelText: l10n.cwlPhone,
        errorText: badPhone ? l10n.cwlErrPhone : null,
        textInputAction: TextInputAction.done,
        onChanged: (_) => setState(() {}),
      ),
      if (_refusal.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: AppSpacing.md),
          child: Semantics(
            liveRegion: true,
            child: Text(
              _message(l10n, _refusal),
              key: const Key('waitlist-error'),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 15, color: AppColors.errorRed),
            ),
          ),
        ),
      const SizedBox(height: AppSpacing.md),
      FilledButton(
        key: const Key('waitlist-submit'),
        style: _button,
        onPressed: _sending ? null : _submit,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (_sending)
              const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            else
              const Icon(Icons.notifications_none_rounded, size: 24),
            const SizedBox(width: 10),
            Flexible(
              child: Text(
                _sending ? l10n.prqSending : l10n.cwlSubmit,
                textAlign: TextAlign.center,
                style: _buttonText,
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      Text(
        l10n.cwlConsentNote,
        key: const Key('waitlist-consent-note'),
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.muted,
        ),
      ),
      const SizedBox(height: AppSpacing.xs),
      ?widget.otherWays,
      _another(l10n),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final (key, body) = _done
        ? ('waitlist-done', _doneBody(l10n))
        : _served
        ? ('waitlist-served', _servedBody(l10n))
        : ('waitlist-form', _formBody(l10n));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _picture(context),
        _route(l10n),
        Center(
          child: ConstrainedBox(
            // A tablet: the question stays a readable width.
            constraints: const BoxConstraints(maxWidth: 480),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Semantics(
                liveRegion: _done || _served,
                child: Column(
                  key: Key(key),
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: body,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
