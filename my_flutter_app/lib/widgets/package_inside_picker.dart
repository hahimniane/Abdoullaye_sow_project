import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/package_inside.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_request_compare_widgets.dart' show RequestQuantityStepper;

/// The name of an "inside" picture in the reader's language.
String insideName(AppLocalizations l10n, String id) => switch (id) {
  'phone' => l10n.insPhone,
  'laptop' => l10n.insLaptop,
  'tablet' => l10n.insTablet,
  'electronics' => l10n.insElectronics,
  'clothes' => l10n.insClothes,
  'shoes' => l10n.insShoes,
  'food' => l10n.insFood,
  'beauty' => l10n.insBeauty,
  'medicine' => l10n.insMedicine,
  _ => l10n.insOther,
};

const _icons = <String, IconData>{
  'phone': Icons.smartphone_outlined,
  'laptop': Icons.laptop_outlined,
  'tablet': Icons.tablet_mac_outlined,
  'electronics': Icons.headphones_outlined,
  'clothes': Icons.checkroom_outlined,
  'shoes': Icons.directions_walk_outlined,
  'food': Icons.restaurant_outlined,
  'beauty': Icons.auto_awesome_outlined,
  'medicine': Icons.medication_outlined,
  'other': Icons.inventory_2_outlined,
};

/// The icon of an "inside" picture (also on the check card's answers).
IconData insideIcon(String id) => _icons[id] ?? Icons.inventory_2_outlined;

/// Air: "What is inside?" as pictures to tap (docs/PACKAGE_INSIDE.md, canvas
/// boards 18-20). Electronics ask how many and the price paid; the rest is
/// weighed at drop-off, with an optional weight. The caller owns [draft] and
/// rebuilds on [onChanged].
class PackageInsidePicker extends StatefulWidget {
  const PackageInsidePicker({
    super.key,
    required this.draft,
    required this.onChanged,
    required this.keyPrefix,
    this.showErrors = false,
    this.focusField = '',
    this.onFocused,
    this.onOtherDone,
    this.otherQuestion,
  });

  final InsideDraft draft;
  final VoidCallback onChanged;
  final String keyPrefix;
  final bool showErrors;

  /// A field to focus once (the check before Send opens it):
  /// `paid:<id>`, `model:<id>` or `other`. '' = none.
  final String focusField;

  /// [focusField] was focused (or cannot be): the caller clears it.
  final VoidCallback? onFocused;

  /// The customer is done with the words under Other: the field lost the
  /// focus, or something else on the page was touched (on a phone that alone
  /// keeps the focus and the keyboard).
  final VoidCallback? onOtherDone;

  /// "Is this a phone?", right under the Other field (null = nothing to ask).
  final Widget? otherQuestion;

  @override
  State<PackageInsidePicker> createState() => _PackageInsidePickerState();
}

class _PackageInsidePickerState extends State<PackageInsidePicker> {
  final _paid = <String, TextEditingController>{};
  final _model = <String, TextEditingController>{};
  late final _other = TextEditingController(text: widget.draft.otherText);
  late final _weight = TextEditingController(text: widget.draft.weight);
  final _focus = <String, FocusNode>{};

  FocusNode _focusFor(String field) => _focus.putIfAbsent(field, FocusNode.new);

  @override
  void initState() {
    super.initState();
    _focusFor('other').addListener(_otherFocusChanged);
    _focusSoon();
  }

  bool _otherHadFocus = false;

  void _otherFocusChanged() {
    final focused = _focusFor('other').hasFocus;
    if (_otherHadFocus && !focused) widget.onOtherDone?.call();
    _otherHadFocus = focused;
  }

  @override
  void didUpdateWidget(PackageInsidePicker old) {
    super.didUpdateWidget(old);
    // The words under Other can be cleared from outside (the check moved
    // the item to another picture).
    if (_other.text != widget.draft.otherText) {
      _other.text = widget.draft.otherText;
    }
    // A device moved out of Other brings its words along as "Which one?".
    for (final MapEntry(key: id, value: field) in _model.entries) {
      final model = widget.draft.models[id] ?? '';
      if (field.text != model) field.text = model;
    }
    if (widget.focusField != old.focusField) _focusSoon();
  }

  /// Focuses [PackageInsidePicker.focusField] after this frame (its field
  /// may appear in it).
  void _focusSoon() {
    final field = widget.focusField;
    if (field.isEmpty) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || widget.focusField != field) return;
      final node = _focus[field];
      if (node != null && node.context != null) node.requestFocus();
      widget.onFocused?.call();
    });
  }

  TextEditingController _paidFor(String id) => _paid.putIfAbsent(
    id,
    () => TextEditingController(text: widget.draft.paid[id] ?? ''),
  );

  TextEditingController _modelFor(String id) => _model.putIfAbsent(
    id,
    () => TextEditingController(text: widget.draft.models[id] ?? ''),
  );

  @override
  void dispose() {
    for (final c in [..._paid.values, ..._model.values]) {
      c.dispose();
    }
    for (final f in _focus.values) {
      f.dispose();
    }
    _other.dispose();
    _weight.dispose();
    super.dispose();
  }

  void _changed() {
    setState(() {});
    widget.onChanged();
  }

  Widget _tile(AppLocalizations l10n, String id) {
    final on = widget.draft.picked(id);
    return Semantics(
      button: true,
      selected: on,
      child: InkWell(
        key: Key('${widget.keyPrefix}:tile:$id'),
        borderRadius: BorderRadius.circular(10),
        onTap: () {
          widget.draft.toggle(id);
          _changed();
        },
        child: Container(
          constraints: const BoxConstraints(minHeight: 88),
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
          decoration: BoxDecoration(
            color: on ? AppColors.mist : AppColors.paper,
            border: Border.all(
              color: on ? AppColors.cobalt : AppColors.rule,
              width: 2,
            ),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Stack(
            children: [
              Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(_icons[id], size: 30, color: AppColors.cobalt),
                    const SizedBox(height: 6),
                    Text(
                      insideName(l10n, id),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        height: 1.2,
                      ),
                    ),
                  ],
                ),
              ),
              if (on)
                const Positioned(
                  top: 0,
                  right: 0,
                  child: CircleAvatar(
                    radius: 11,
                    backgroundColor: AppColors.cobalt,
                    child: Icon(Icons.check, size: 14, color: Colors.white),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _grid(AppLocalizations l10n, List<String> ids) => LayoutBuilder(
    builder: (context, box) {
      final columns = box.maxWidth >= 480 ? 3 : 2;
      final width = (box.maxWidth - (columns - 1) * 10) / columns;
      return Wrap(
        spacing: 10,
        runSpacing: 10,
        children: [
          for (final id in ids) SizedBox(width: width, child: _tile(l10n, id)),
        ],
      );
    },
  );

  Widget _head(String title, String note) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.sm, bottom: 6),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        Text(
          note,
          style: const TextStyle(fontSize: 14, color: AppColors.muted),
        ),
      ],
    ),
  );

  Widget _electronic(AppLocalizations l10n, String id) {
    final draft = widget.draft;
    final typed = (draft.paid[id] ?? '').trim();
    final missing = widget.showErrors && typed.isEmpty;
    final bad =
        widget.showErrors && typed.isNotEmpty && readPaidCents(typed) == null;
    final count = draft.countOf(id);
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.cream,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            insideName(l10n, id),
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.insHowMany,
                  style: const TextStyle(fontSize: 14),
                ),
              ),
              RequestQuantityStepper(
                keyPrefix: '${widget.keyPrefix}:count:$id',
                quantity: count,
                max: insideMaxQuantity,
                onChanged: (n) {
                  draft.counts[id] = n.clamp(1, insideMaxQuantity);
                  _changed();
                },
              ),
            ],
          ),
          TextField(
            key: Key('${widget.keyPrefix}:paid:$id'),
            controller: _paidFor(id),
            focusNode: _focusFor('paid:$id'),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            maxLength: 12,
            onChanged: (v) {
              draft.paid[id] = v;
              _changed();
            },
            decoration: InputDecoration(
              labelText: count > 1 ? l10n.insPaidEach : l10n.insPaidOne,
              prefixText: r'$ ',
              helperText: l10n.insPaidHelp,
              helperMaxLines: 3,
              counterText: '',
              errorText: missing
                  ? l10n.insErrPaid
                  : bad
                  ? l10n.insErrPaidBad
                  : null,
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            key: Key('${widget.keyPrefix}:model:$id'),
            controller: _modelFor(id),
            focusNode: _focusFor('model:$id'),
            maxLength: insideMaxModel,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (v) {
              draft.models[id] = v;
              _changed();
            },
            decoration: InputDecoration(
              labelText: l10n.insModelLabel,
              hintText: switch (id) {
                'phone' => l10n.insModelHintPhone,
                'laptop' => l10n.insModelHintLaptop,
                'tablet' => l10n.insModelHintTablet,
                _ => l10n.insModelHintElectronics,
              },
              counterText: '',
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final draft = widget.draft;
    final otherMissing =
        widget.showErrors &&
        draft.picked('other') &&
        draft.otherText.trim().isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.insTitle,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
        ),
        Text(
          l10n.insTapHint,
          style: const TextStyle(fontSize: 14, color: AppColors.muted),
        ),
        _head(l10n.insElecTitle, l10n.insElecNote),
        _grid(l10n, insideElectronics),
        for (final id in insideElectronics)
          if (draft.picked(id)) _electronic(l10n, id),
        _head(l10n.insGoodsTitle, l10n.insGoodsNote),
        _grid(l10n, insideGoods),
        if (draft.picked('other'))
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: TextField(
              key: Key('${widget.keyPrefix}:other'),
              controller: _other,
              focusNode: _focusFor('other'),
              onTapOutside: (_) => widget.onOtherDone?.call(),
              maxLength: insideMaxOtherText,
              textCapitalization: TextCapitalization.sentences,
              onChanged: (v) {
                draft.otherText = v;
                _changed();
              },
              decoration: InputDecoration(
                labelText: l10n.insOtherLabel,
                hintText: l10n.insOtherHint,
                counterText: '',
                errorText: otherMissing ? l10n.insErrOther : null,
              ),
            ),
          ),
        ?widget.otherQuestion,
        if (draft.hasGoods) ...[
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: TextField(
                  key: Key('${widget.keyPrefix}:weight'),
                  controller: _weight,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  maxLength: 7,
                  onChanged: (v) {
                    draft.weight = v;
                    _changed();
                  },
                  decoration: InputDecoration(
                    labelText: l10n.insWeightLabel,
                    helperText: l10n.insWeightHelp,
                    helperMaxLines: 3,
                    counterText: '',
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              SegmentedButton<String>(
                key: Key('${widget.keyPrefix}:unit'),
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'lb', label: Text('lb')),
                  ButtonSegment(value: 'kg', label: Text('kg')),
                ],
                selected: {draft.weightUnit},
                onSelectionChanged: (v) {
                  draft.weightUnit = v.first;
                  _changed();
                },
              ),
            ],
          ),
        ],
        if (widget.showErrors && draft.picks.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              l10n.insErrEmpty,
              key: Key('${widget.keyPrefix}:empty'),
              style: TextStyle(
                color: Theme.of(context).colorScheme.error,
                fontSize: 13,
              ),
            ),
          ),
      ],
    );
  }
}
