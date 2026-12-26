import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_inside.dart';
import '../services/phone_catalog.dart';
import '../theme/app_spacing.dart';
import 'lot_sheets.dart';

/// "Which phone?" as two lists, the brand then the model, instead of typing
/// (the website's phone-picker.tsx). A phone that is not listed is typed. What
/// is kept in [draft] stays the words the business reads ("iPhone 13").
/// Optional, like "Which one?".
class PhonePicker extends StatefulWidget {
  const PhonePicker({
    super.key,
    required this.draft,
    required this.onChanged,
    required this.keyPrefix,
    required this.focusNode,
    this.error,
  });

  final InsideDraft draft;
  final VoidCallback onChanged;
  final String keyPrefix;

  /// The brand's field: where the check before Send jumps to.
  final FocusNode focusNode;

  /// Red words when the brand or model is missing (required: R-XNVZF). Shown
  /// under the box to write in when "Other" is picked, else under the brand.
  final String? error;

  @override
  State<PhonePicker> createState() => _PhonePickerState();
}

class _PhonePickerState extends State<PhonePicker> {
  static const _unknown = '?';
  static const _unlisted = '+';

  late String _words;
  late final TextEditingController _typed;
  final _typedFocus = FocusNode();

  String get _kept => widget.draft.models['phone'] ?? '';

  /// Not in the list: the box starts empty, and an empty box keeps the brand.
  String get _typedText {
    final choice = widget.draft.phoneChoice;
    if (!choice.typed) return '';
    // Words from before the lists carry no brand picked here: shown whole.
    return widget.draft.phoneStep == 'typed'
        ? typedPhonePart(phoneBrandById(choice.brand), _kept)
        : _kept;
  }

  @override
  void initState() {
    super.initState();
    _words = _kept;
    _typed = TextEditingController(text: _typedText);
  }

  @override
  void didUpdateWidget(PhonePicker old) {
    super.didUpdateWidget(old);
    // The words can come from outside: the check moved a device here.
    if (_kept != _words) {
      _words = _kept;
      _typed.text = _typedText;
    }
  }

  @override
  void dispose() {
    _typed.dispose();
    _typedFocus.dispose();
    super.dispose();
  }

  void _keep(String words, {String step = '', String brand = ''}) {
    widget.draft
      ..models['phone'] = words
      ..phoneStep = step
      ..phoneBrand = brand;
    _words = words;
    widget.onChanged();
  }

  /// The box to write in just opened: it is empty and ready.
  void _openTyped() {
    _typed.clear();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _typedFocus.requestFocus();
    });
  }

  Future<void> _pickBrand(AppLocalizations l10n) async {
    final now = widget.draft.phoneChoice.brand;
    FocusManager.instance.primaryFocus?.unfocus();
    final id = await pickLotOption<String>(
      context,
      title: l10n.insPhoneBrand,
      selected: now,
      options: [
        for (final b in phoneBrands) LotOption(b.id, b.name),
        LotOption(otherPhoneBrand, l10n.insPhoneBrandOther),
      ],
    );
    if (!mounted || id == null || id == now) return;
    final brand = phoneBrandById(id);
    _keep(
      brand?.name ?? '',
      step: brand == null ? 'typed' : 'choose',
      brand: id,
    );
    if (brand == null) _openTyped();
  }

  Future<void> _pickModel(AppLocalizations l10n, PhoneBrand brand) async {
    final now = _modelValue;
    FocusManager.instance.primaryFocus?.unfocus();
    final model = await pickLotSearchableOption<String>(
      context,
      title: l10n.insPhoneModel,
      searchHint: l10n.insPhoneSearch,
      selected: now,
      sections: [
        LotOptionSection('', [
          LotOption(_unknown, l10n.insPhoneModelUnknown, alwaysShown: true),
          LotOption(_unlisted, l10n.insPhoneModelUnlisted, alwaysShown: true),
        ]),
        for (final group in brand.groups)
          LotOptionSection(group.name, [
            for (final m in group.models)
              // "iphone13" finds the iPhone 13 too.
              LotOption(
                m,
                m,
                searchText: '${phoneWords(brand, m)} ${phoneKey(m)}',
              ),
          ]),
      ],
    );
    if (!mounted || model == null || model == now) return;
    switch (model) {
      case _unknown:
        _keep(brand.name);
      case _unlisted:
        _keep(brand.name, step: 'typed', brand: brand.id);
        _openTyped();
      default:
        _keep(phoneWords(brand, model));
    }
  }

  /// The answer of the second list; '' when there is none yet.
  String get _modelValue {
    final choice = widget.draft.phoneChoice;
    if (choice.typed) return _unlisted;
    if (choice.model.isNotEmpty) return choice.model;
    return widget.draft.phoneStep == 'choose' ? '' : _unknown;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final choice = widget.draft.phoneChoice;
    final brand = phoneBrandById(choice.brand);
    final prefix = widget.keyPrefix;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Focus(
          focusNode: widget.focusNode,
          child: LotPickerField(
            key: Key('$prefix:model:phone'),
            label: l10n.insPhoneBrand,
            value:
                brand?.name ?? (choice.typed ? l10n.insPhoneBrandOther : null),
            placeholder: l10n.insPhoneBrandChoose,
            maxLines: 2,
            error: choice.typed ? null : widget.error,
            onTap: () => _pickBrand(l10n),
          ),
        ),
        if (brand != null) ...[
          const SizedBox(height: AppSpacing.md),
          LotPickerField(
            key: Key('$prefix:phone-model'),
            label: l10n.insPhoneModel,
            value: switch (_modelValue) {
              _unknown => l10n.insPhoneModelUnknown,
              _unlisted => l10n.insPhoneModelUnlisted,
              final model => model,
            },
            placeholder: l10n.insPhoneModelChoose,
            maxLines: 2,
            onTap: () => _pickModel(l10n, brand),
          ),
        ],
        if (choice.typed) ...[
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: Key('$prefix:phone-typed'),
            controller: _typed,
            focusNode: _typedFocus,
            maxLength: insideMaxModel,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (v) => _keep(
              typedPhoneWords(brand, v),
              step: 'typed',
              brand: choice.brand,
            ),
            decoration: InputDecoration(
              labelText: l10n.insPhoneTyped,
              // Small above the box from the start: whole on a 320 px phone.
              floatingLabelBehavior: FloatingLabelBehavior.always,
              counterText: '',
              errorText: widget.error,
              errorMaxLines: 3,
            ),
          ),
        ],
      ],
    );
  }
}
