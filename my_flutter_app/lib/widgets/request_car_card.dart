import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/car_catalog.dart';
import '../l10n/app_localizations.dart';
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

  @override
  State<RequestCarCard> createState() => _RequestCarCardState();
}

class _RequestCarCardState extends State<RequestCarCard> {
  bool _ready = CarCatalog.instance.isLoaded;
  bool _failed = false;
  Timer? _timeout;

  @override
  void initState() {
    super.initState();
    if (!_ready) _load();
  }

  @override
  void dispose() {
    _timeout?.cancel();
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
    final makes = _ready ? catalog.getMakes() : const <String>[];
    final make = _ready ? catalog.canonicalMake(car.make) : '';
    final models = _ready && make.isNotEmpty
        ? catalog.getModels(make)
        : const <String>[];
    final model = _ready && make.isNotEmpty
        ? catalog.canonicalModel(make, car.model)
        : '';
    final years = _ready && model.isNotEmpty
        ? catalog.getYears(make, model)
        : const <String>[];
    final year = years.contains(car.year) ? car.year : '';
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
            key: ValueKey('request-car-make:$i:$make'),
            initialValue: make.isEmpty ? null : make,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.make),
            items: [
              for (final m in makes) DropdownMenuItem(value: m, child: Text(m)),
            ],
            onChanged: widget.enabled && _ready
                ? (value) => widget.onChanged(
                    car.copyWith(make: value ?? '', model: '', year: ''),
                  )
                : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: ValueKey('request-car-model:$i:$make:$model'),
            initialValue: model.isEmpty ? null : model,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.model),
            items: [
              for (final m in models)
                DropdownMenuItem(value: m, child: Text(m)),
            ],
            onChanged: widget.enabled && make.isNotEmpty
                ? (value) => widget.onChanged(
                    car.copyWith(model: value ?? '', year: ''),
                  )
                : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          DropdownButtonFormField<String>(
            key: ValueKey('request-car-year:$i:$make:$model:$year'),
            initialValue: year.isEmpty ? null : year,
            isExpanded: true,
            decoration: InputDecoration(labelText: l10n.year),
            items: [
              for (final y in years) DropdownMenuItem(value: y, child: Text(y)),
            ],
            onChanged: widget.enabled && model.isNotEmpty
                ? (value) => widget.onChanged(car.copyWith(year: value ?? ''))
                : null,
          ),
          if (widget.errors.contains('car_invalid'))
            Padding(
              padding: const EdgeInsets.only(top: 5, left: 4),
              child: Text(
                l10n.odrCarInvalid,
                key: Key('request-car-error:$i'),
                style: const TextStyle(fontSize: 12, color: AppColors.errorRed),
              ),
            ),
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
