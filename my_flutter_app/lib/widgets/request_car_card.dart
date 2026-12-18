import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/car_catalog.dart';
import '../l10n/app_localizations.dart';
import '../services/car_form_lists.dart';
import '../services/package_cars.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_request_widgets.dart' show RequestCard;

/// How long the car list may take before the card says so instead of waiting
/// for ever.
const requestCarCatalogTimeout = Duration(seconds: 10);

/// One car on the "Send a package" form (docs/ONE_DOOR.md): make, model and
/// year from the SAME cascading catalog the car transport form uses
/// (`CarCatalog`, never free text), whether it runs and drives, an optional VIN
/// and an optional open / enclosed choice. A car is always priced on request.
class RequestCarCard extends StatefulWidget {
  const RequestCarCard({
    super.key,
    required this.index,
    required this.car,
    required this.vinController,
    required this.onChanged,
    required this.onRemove,
    this.errors = const [],
    this.enabled = true,
    this.catalogLoader,
    this.photos,
  });

  final int index;
  final BasketCar car;
  final TextEditingController vinController;
  final ValueChanged<BasketCar> onChanged;
  final VoidCallback onRemove;

  /// The codes to show now: `car_invalid`, `car_vin_invalid`.
  final List<String> errors;
  final bool enabled;

  /// Loads the car list; `CarCatalog.instance.load` when null.
  final Future<void> Function()? catalogLoader;

  /// "Photo of the car": the form's own photo tiles and add button, shown
  /// under the year. The form owns the photos (their bytes and uploads).
  final Widget? photos;

  @override
  State<RequestCarCard> createState() => _RequestCarCardState();
}

class _RequestCarCardState extends State<RequestCarCard> {
  bool _ready = CarCatalog.instance.isLoaded;
  bool _failed = false;
  Timer? _timeout;

  /// "Other (type it)" was chosen for the make / the model: a text field
  /// shows instead of (under) the list. A make or model that came back from
  /// a saved draft and is not in the list starts as typed.
  bool _otherMake = false;
  bool _otherModel = false;
  late final TextEditingController _makeText = TextEditingController(
    text: widget.car.make,
  );
  late final TextEditingController _modelText = TextEditingController(
    text: widget.car.model,
  );

  @override
  void initState() {
    super.initState();
    if (!_ready) _load();
    _syncOtherFromCar();
  }

  /// Decides, once the list is known, whether the make / model the car holds
  /// is a typed one.
  void _syncOtherFromCar() {
    if (!_ready) return;
    final catalog = CarCatalog.instance;
    final makes = formCarMakes(catalog.getMakes());
    final make = widget.car.make.trim();
    if (make.isNotEmpty && canonicalListed(make, makes).isEmpty) {
      _otherMake = true;
      _otherModel = true;
    }
    final model = widget.car.model.trim();
    if (!_otherMake && model.isNotEmpty) {
      final models = formCarModels(
        canonicalListed(make, makes),
        catalog.getModels(canonicalListed(make, makes)),
      );
      if (canonicalListed(model, models).isEmpty) _otherModel = true;
    }
  }

  @override
  void dispose() {
    _timeout?.cancel();
    _makeText.dispose();
    _modelText.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    _timeout?.cancel();
    // A list that never loads is a spinner that never stops.
    _timeout = Timer(requestCarCatalogTimeout, () {
      if (mounted && !_ready) setState(() => _failed = true);
    });
    try {
      await (widget.catalogLoader ?? CarCatalog.instance.load)();
      if (!mounted) return;
      _timeout?.cancel();
      setState(() {
        _ready = CarCatalog.instance.isLoaded;
        _failed = !_ready;
        _syncOtherFromCar();
      });
    } catch (_) {
      if (!mounted) return;
      _timeout?.cancel();
      setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final car = widget.car;
    final i = widget.index;
    final catalog = CarCatalog.instance;
    final makes = _ready ? formCarMakes(catalog.getMakes()) : const <String>[];
    final listedMake = _ready ? canonicalListed(car.make, makes) : '';
    final make = _otherMake ? '' : listedMake;
    final models = _ready && listedMake.isNotEmpty && !_otherMake
        ? formCarModels(listedMake, catalog.getModels(listedMake))
        : const <String>[];
    final listedModel = canonicalListed(car.model, models);
    final model = _otherModel ? '' : listedModel;
    final hasMake = car.make.trim().isNotEmpty;
    final hasModel = car.model.trim().isNotEmpty;
    final years = formCarYears(DateTime.now().year);
    final year = years.contains(car.year) ? car.year : '';
    // The errors name the empty field, and each goes as soon as its field is
    // filled.
    final showEmpty = widget.errors.contains('car_invalid');
    final empty = emptyCarFields(
      make: car.make,
      model: car.model,
      year: car.year,
    );
    final name = car.description;
    final vinBad = vinProblem(car.vin);
    return RequestCard(
      key: Key('request-car:$i'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                Icons.directions_car_outlined,
                size: 18,
                color: AppColors.cobaltDeep,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.odrCarTitle,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.muted,
                      ),
                    ),
                    if (name.isNotEmpty)
                      Text(
                        name,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.ink,
                        ),
                      ),
                  ],
                ),
              ),
              IconButton(
                key: Key('request-remove-car:$i'),
                tooltip: l10n.odrRemoveThisCar,
                visualDensity: VisualDensity.compact,
                onPressed: widget.enabled ? widget.onRemove : null,
                icon: const Icon(Icons.close, size: 18, color: AppColors.muted),
              ),
            ],
          ),
          if (!_ready && !_failed)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                l10n.odrCarListLoading,
                key: Key('request-car-loading:$i'),
                style: const TextStyle(fontSize: 13, color: AppColors.muted),
              ),
            ),
          if (!_ready && _failed)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.odrCarListFailed,
                      key: Key('request-car-failed:$i'),
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.errorRed,
                      ),
                    ),
                  ),
                  TextButton(
                    key: Key('request-car-retry:$i'),
                    onPressed: _load,
                    child: Text(l10n.tryAgain),
                  ),
                ],
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: ValueKey(
              'request-car-make:$i:$make${_otherMake ? ':other' : ''}',
            ),
            initialValue: _otherMake
                ? carOtherValue
                : (make.isEmpty ? null : make),
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.make,
              errorText: showEmpty && empty.make && !_otherMake
                  ? l10n.pfcErrCarMake
                  : null,
            ),
            items: [
              for (final m in makes) DropdownMenuItem(value: m, child: Text(m)),
              DropdownMenuItem(
                value: carOtherValue,
                child: Text(l10n.pfcCarOther),
              ),
            ],
            onChanged: widget.enabled && _ready
                ? (value) {
                    final other = value == carOtherValue;
                    setState(() {
                      _otherMake = other;
                      _otherModel = other;
                      _makeText.clear();
                      _modelText.clear();
                    });
                    widget.onChanged(
                      car.copyWith(
                        make: other ? '' : (value ?? ''),
                        model: '',
                        year: '',
                      ),
                    );
                  }
                : null,
          ),
          if (_otherMake) ...[
            const SizedBox(height: AppSpacing.sm),
            TextField(
              key: Key('request-car-make-text:$i'),
              controller: _makeText,
              enabled: widget.enabled,
              maxLength: carTextMax,
              autocorrect: false,
              textCapitalization: TextCapitalization.words,
              onChanged: (text) =>
                  widget.onChanged(car.copyWith(make: typingCarText(text))),
              decoration: InputDecoration(
                labelText: l10n.pfcCarTypeMake,
                counterText: '',
                errorText: showEmpty && empty.make
                    ? l10n.pfcErrCarMakeTyped
                    : null,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: ValueKey(
              'request-car-model:$i:$make:$model${_otherModel ? ':other' : ''}',
            ),
            initialValue: _otherModel
                ? carOtherValue
                : (model.isEmpty ? null : model),
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.model,
              helperText: hasMake ? null : l10n.pfcChooseMakeFirst,
              errorText: showEmpty && hasMake && empty.model && !_otherModel
                  ? l10n.pfcErrCarModel
                  : null,
            ),
            items: [
              for (final m in models)
                DropdownMenuItem(value: m, child: Text(m)),
              DropdownMenuItem(
                value: carOtherValue,
                child: Text(l10n.pfcCarOther),
              ),
            ],
            onChanged: widget.enabled && hasMake
                ? (value) {
                    final other = value == carOtherValue;
                    setState(() {
                      _otherModel = other;
                      _modelText.clear();
                    });
                    widget.onChanged(
                      car.copyWith(model: other ? '' : (value ?? ''), year: ''),
                    );
                  }
                : null,
          ),
          if (_otherModel) ...[
            const SizedBox(height: AppSpacing.sm),
            TextField(
              key: Key('request-car-model-text:$i'),
              controller: _modelText,
              enabled: widget.enabled && hasMake,
              maxLength: carTextMax,
              autocorrect: false,
              textCapitalization: TextCapitalization.words,
              onChanged: (text) =>
                  widget.onChanged(car.copyWith(model: typingCarText(text))),
              decoration: InputDecoration(
                labelText: l10n.pfcCarTypeModel,
                counterText: '',
                errorText: showEmpty && empty.model
                    ? l10n.pfcErrCarModelTyped
                    : null,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: ValueKey('request-car-year:$i:$make:$model:$year'),
            initialValue: year.isEmpty ? null : year,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.year,
              helperText: hasModel ? null : l10n.pfcChooseModelFirst,
              errorText: showEmpty && hasModel && empty.year
                  ? l10n.pfcErrCarYear
                  : null,
            ),
            items: [
              for (final y in years) DropdownMenuItem(value: y, child: Text(y)),
            ],
            onChanged: widget.enabled && hasModel
                ? (value) => widget.onChanged(car.copyWith(year: value ?? ''))
                : null,
          ),
          if (widget.photos != null) ...[
            const SizedBox(height: AppSpacing.md),
            widget.photos!,
          ],
          const SizedBox(height: AppSpacing.md),
          Text(
            l10n.odrRunsQuestion,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.xs,
            children: [
              for (final runs in const [true, false])
                ChoiceChip(
                  key: Key('request-car-runs-${runs ? 'yes' : 'no'}:$i'),
                  label: Text(runs ? l10n.odrRunsYes : l10n.odrRunsNo),
                  selected: car.runs == runs,
                  onSelected: widget.enabled
                      ? (_) => widget.onChanged(car.copyWith(runs: runs))
                      : null,
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: Key('request-car-vin:$i'),
            controller: widget.vinController,
            enabled: widget.enabled,
            maxLength: 17,
            autocorrect: false,
            enableSuggestions: false,
            textCapitalization: TextCapitalization.characters,
            inputFormatters: [
              TextInputFormatter.withFunction((old, value) {
                final clean = cleanVin(value.text);
                return clean == value.text
                    ? value
                    : TextEditingValue(
                        text: clean,
                        selection: TextSelection.collapsed(
                          offset: clean.length,
                        ),
                      );
              }),
            ],
            onChanged: (text) =>
                widget.onChanged(car.copyWith(vin: cleanVin(text))),
            decoration: InputDecoration(
              labelText: l10n.vinOptional,
              counterText: '',
              errorText: vinBad ? l10n.odrVinBad : null,
              // The French wording is long: wrap, never cut it with an ellipsis.
              errorMaxLines: 3,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          DropdownButtonFormField<String>(
            key: ValueKey('request-car-transport:$i:${car.transport}'),
            initialValue: car.transport,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.odrTransportLabel),
            items: [
              DropdownMenuItem(value: '', child: Text(l10n.odrTransportNone)),
              DropdownMenuItem(
                value: 'open',
                child: Text(l10n.odrTransportOpen),
              ),
              DropdownMenuItem(
                value: 'enclosed',
                child: Text(l10n.odrTransportEnclosed),
              ),
            ],
            onChanged: widget.enabled
                ? (value) =>
                      widget.onChanged(car.copyWith(transport: value ?? ''))
                : null,
          ),
        ],
      ),
    );
  }
}

/// The cars of a request, one line each ("2015 Toyota Camry · Runs: Yes"),
/// priced on request: the review, the sent screens.
class RequestCarsList extends StatelessWidget {
  const RequestCarsList({
    super.key,
    required this.lines,
    this.title = '',
    this.icon = Icons.directions_car_outlined,
    this.keyPrefix = 'request-car-line',
  });

  final List<String> lines;
  final String title;

  /// The row icon, and the prefix of each row's key: the sent screen lists
  /// the packages of a mixed request the same way as its cars.
  final IconData icon;
  final String keyPrefix;

  @override
  Widget build(BuildContext context) {
    return RequestCard(
      key: Key(
        keyPrefix == 'request-car-line'
            ? 'request-cars-list'
            : '$keyPrefix-list',
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                title,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.muted,
                ),
              ),
            ),
          for (var i = 0; i < lines.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 2),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(icon, size: 16, color: AppColors.cobaltDeep),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      lines[i],
                      key: Key('$keyPrefix:$i'),
                      style: const TextStyle(
                        fontSize: 13.5,
                        height: 1.35,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
