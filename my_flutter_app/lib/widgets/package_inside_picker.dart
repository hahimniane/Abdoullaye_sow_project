import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/package_inside.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'app_snackbars.dart';
import 'package_request_compare_widgets.dart' show RequestQuantityStepper;
import 'phone_picker.dart';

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

/// The words on the amber note, dark enough to read.
const _coverInk = Color(0xFF5C3D00);

/// The icon of an "inside" picture (also on the check card's answers).
IconData insideIcon(String id) => _icons[id] ?? Icons.inventory_2_outlined;

/// Letters never appear in a number box, also from a paste or a computer
/// keyboard ([numbersOnly]). The cursor stays where the typing was.
class NumbersOnlyFormatter extends TextInputFormatter {
  const NumbersOnlyFormatter();

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final kept = numbersOnly(newValue.text);
    if (kept == newValue.text) return newValue;
    final cursor = newValue.selection.isValid
        ? newValue.selection.end
        : newValue.text.length;
    return TextEditingValue(
      text: kept,
      selection: TextSelection.collapsed(
        offset: numbersOnly(newValue.text.substring(0, cursor)).length,
      ),
    );
  }
}

/// What a business reads of an air package, in the reader's language (the
/// website's insideLines): "2 × Phone (iPhone 13) · second hand · bought for
/// $900 each", then "Clothes, Shoes", then the weight the customer said.
({List<String> electronics, String goods, String weight}) insideStaffLines(
  AppLocalizations l10n,
  InsideView inside,
) {
  String label(String id) => insideName(l10n, id);
  return (
    electronics: [
      for (final row in inside.electronics)
        (row.quantity > 1 ? l10n.insBoughtEach : l10n.insBought)(
          [
            InsideView.itemName(row, label),
            if (row.condition == 'new') l10n.insStateNew,
            if (row.condition == 'used') l10n.insStateUsed,
          ].join(' · '),
          InsideView.paidText(row, l10n.localeName),
        ),
    ],
    goods: inside.goodsLine(label),
    weight: inside.weight == null
        ? ''
        : l10n.insCustomerSays(
            inside.weightText(l10n.localeName),
            inside.weightUnit,
          ),
  );
}

Future<bool> _openExternally(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// Those lines as the business prices the package: what goes on value, then
/// what gets weighed at drop-off.
class InsideStaffDetail extends StatelessWidget {
  const InsideStaffDetail({
    super.key,
    required this.inside,
    this.openLink = _openExternally,
  });

  final InsideView inside;

  /// Opens "See today's price" in the browser; tests pass their own.
  final Future<bool> Function(Uri uri) openLink;

  Future<void> _seePrice(BuildContext context, Uri uri) async {
    final failed = AppLocalizations.of(context)!.pkgCouldNotOpenApp;
    var opened = false;
    try {
      opened = await openLink(uri);
    } catch (_) {
      opened = false;
    }
    if (!opened && context.mounted) showErrorSnackBar(context, failed);
  }

  /// What the item sells for today: some customers write less than they paid.
  Widget _price(BuildContext context, AppLocalizations l10n, Uri uri) =>
      Semantics(
        link: true,
        child: InkWell(
          key: Key('inside-market-price:$uri'),
          onTap: () => _seePrice(context, uri),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    l10n.insSeePrice,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.cobalt,
                      decoration: TextDecoration.underline,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                const Icon(
                  Icons.open_in_new,
                  size: 16,
                  color: AppColors.cobalt,
                ),
              ],
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final lines = insideStaffLines(l10n, inside);
    Widget line(String text, String note) => Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (text.isNotEmpty)
            Text(
              text,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          Text(
            note,
            style: const TextStyle(fontSize: 12, color: AppColors.muted),
          ),
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (i, text) in lines.electronics.indexed) ...[
          line(text, l10n.insPriceOnValue),
          if (marketPriceUrl(inside.electronics[i]) case final uri?)
            _price(context, l10n, uri),
        ],
        // A weight is said even for a box holding only a phone; goods with no
        // weight say so (the customer may answer "I don't know").
        if (lines.goods.isNotEmpty || lines.weight.isNotEmpty)
          line(
            lines.goods,
            lines.weight.isNotEmpty
                ? '${lines.weight} · ${l10n.insWeighAtDropoff}'
                : '${l10n.toUsBizNoWeight} ${l10n.insWeighAtDropoff}',
          ),
      ],
    );
  }
}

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
  /// `paid:<id>`, `condition:<id>`, `model:<id>`, `other` or `weight`.
  /// '' = none.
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
      if (node?.context case final target?) {
        node!.requestFocus();
        // A text field scrolls itself into view, a button or a list does not.
        if (field.startsWith('condition:') || field == 'model:phone') {
          Scrollable.ensureVisible(
            target,
            alignment: 0.5,
            duration: const Duration(milliseconds: 250),
            curve: Curves.easeOutCubic,
          );
        }
      }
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
    // A phone, tablet or laptop needs its brand or model (R-XNVZF).
    final noModel =
        widget.showErrors &&
        !insideModelGiven(
          id,
          draft.models[id],
          readPaidIn(typed, draft.currencies[id]),
        );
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
            inputFormatters: const [NumbersOnlyFormatter()],
            maxLength: 12,
            // Room for the red words under the box above the keyboard.
            scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 96),
            onChanged: (v) {
              draft.paid[id] = v;
              _changed();
            },
            decoration: InputDecoration(
              labelText: count > 1 ? l10n.insPaidEach : l10n.insPaidOne,
              // Where it is too long to be whole inside the box, the question
              // stays small above it.
              floatingLabelBehavior:
                  count > 1 || MediaQuery.sizeOf(context).width < 360
                  ? FloatingLabelBehavior.always
                  : null,
              prefixText: r'$ ',
              counterText: '',
              errorText: missing
                  ? l10n.insErrPaid
                  : bad
                  ? l10n.insErrPaidBad
                  : null,
            ),
          ),
          const SizedBox(height: 6),
          InsideRealPrice(keyPrefix: '${widget.keyPrefix}:cover:$id'),
          const SizedBox(height: AppSpacing.md),
          InsideConditionButtons(
            value: widget.draft.conditions[id] ?? '',
            showErrors: widget.showErrors,
            keyPrefix: '${widget.keyPrefix}:condition:$id',
            focusNode: _focusFor('condition:$id'),
            onChanged: (value) {
              widget.draft.conditions[id] = value;
              _changed();
            },
          ),
          const SizedBox(height: AppSpacing.lg),
          if (id == 'phone')
            PhonePicker(
              draft: draft,
              keyPrefix: widget.keyPrefix,
              focusNode: _focusFor('model:phone'),
              onChanged: _changed,
              error: noModel ? l10n.insErrModel : null,
            )
          else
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
                  'laptop' => l10n.insModelHintLaptop,
                  'tablet' => l10n.insModelHintTablet,
                  _ => l10n.insModelHintElectronics,
                },
                counterText: '',
                errorText: noModel ? l10n.insErrModel : null,
                errorMaxLines: 3,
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
          // Above the box, like the website: beside lb / kg the question is
          // too long to be whole inside it.
          ExcludeSemantics(
            child: Text(
              l10n.insWeightLabel,
              key: Key('${widget.keyPrefix}:weight:label'),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Semantics(
                  label: l10n.insWeightLabel,
                  child: TextField(
                    key: Key('${widget.keyPrefix}:weight'),
                    controller: _weight,
                    focusNode: _focusFor('weight'),
                    inputFormatters: const [NumbersOnlyFormatter()],
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    maxLength: 7,
                    onChanged: (v) {
                      draft.weight = v;
                      _changed();
                    },
                    decoration: InputDecoration(
                      errorMaxLines: 3,
                      errorText: widget.showErrors && draft.weightUnreadable
                          ? (draft.weightUnit == 'kg'
                                ? l10n.spkErrWeightKg
                                : l10n.spkErrWeight)
                          : null,
                      counterText: '',
                    ),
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
          const SizedBox(height: 6),
          Text(
            l10n.insWeightHelp,
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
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

/// "New or second hand?": two big buttons, one tap answers. Shared with the
/// Guinea -> USA form.
class InsideConditionButtons extends StatelessWidget {
  const InsideConditionButtons({
    super.key,
    required this.value,
    required this.onChanged,
    required this.keyPrefix,
    this.showErrors = false,
    this.focusNode,
  });

  /// `new`, `used` or '' before an answer.
  final String value;
  final ValueChanged<String> onChanged;
  final String keyPrefix;
  final bool showErrors;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final missing = showErrors && value.isEmpty;
    final error = Theme.of(context).colorScheme.error;
    Widget button(String value, IconData icon, String words) {
      final on = this.value == value;
      final color = on ? Colors.white : AppColors.cobalt;
      return Expanded(
        child: Semantics(
          button: true,
          selected: on,
          child: Material(
            color: on ? AppColors.cobalt : AppColors.paper,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10),
              side: BorderSide(
                color: missing
                    ? error
                    : on
                    ? AppColors.cobalt
                    : AppColors.rule,
                width: 2,
              ),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              key: Key('$keyPrefix:$value'),
              focusNode: value == insideConditions.first ? focusNode : null,
              onTap: () => onChanged(value),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 56),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 8,
                  ),
                  // On a narrow phone the words go under the picture, whole.
                  child: Wrap(
                    alignment: WrapAlignment.center,
                    runAlignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 6,
                    children: [
                      Icon(icon, size: 22, color: color),
                      Text(
                        words,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          height: 1.2,
                          color: color,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.insCondition,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            button('new', Icons.verified_outlined, l10n.insConditionNew),
            const SizedBox(width: 10),
            button('used', Icons.repeat_rounded, l10n.insConditionUsed),
          ],
        ),
        if (missing)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              l10n.insErrCondition,
              key: Key('$keyPrefix:error'),
              style: TextStyle(color: error, fontSize: 13),
            ),
          ),
      ],
    );
  }
}

/// Under the price: a low one is also the most the customer can get back. A
/// limit, never a promise to pay (docs/PACKAGE_INSIDE.md, "The real price").
class InsideRealPrice extends StatelessWidget {
  const InsideRealPrice({super.key, required this.keyPrefix});

  final String keyPrefix;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.insPaidReal,
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
        const SizedBox(height: AppSpacing.sm),
        Container(
          key: Key(keyPrefix),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: const Color(0xFFFFF7E6),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            children: [
              const Icon(Icons.gpp_maybe_outlined, size: 20, color: _coverInk),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  l10n.insPaidLimit,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    height: 1.35,
                    color: _coverInk,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
