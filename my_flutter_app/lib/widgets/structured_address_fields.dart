import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';

import '../data/country_catalog.dart';
import '../data/us_locations.dart';
import '../l10n/app_localizations.dart';
import '../models/structured_address.dart';
import '../services/barrel_shipment_service.dart';
import '../theme/app_colors.dart';
import '../utils/nyc_borough.dart';

/// The customer's address, search first (docs/ADDRESS_ENTRY.md section 2).
///
/// Three looks, one value:
///   * search - one field with a search icon and a spinner; below it the rows
///     "Use my current location", the suggestions (bold main text, grey
///     secondary text) and "Enter the address yourself";
///   * picked - a confirmed card with "Change", then "Apt, suite, floor";
///   * manual - Street, City, State (every US state), ZIP; no Country box
///     unless the caller sets [allowOtherCountry].
///
/// The value callers receive is unchanged: a [StructuredAddress] plus the
/// chosen [BarrelAddressSuggestion] (null when the customer typed the change).
/// The apartment is the customer's own field: a suggestion never overwrites it.
/// Typing still works when every network call fails.
///
/// Web twin: `StructuredAddressFields` in
/// admin_web/src/components/address-autocomplete.tsx.
class StructuredAddressFields extends StatefulWidget {
  const StructuredAddressFields({
    super.key,
    required this.controller,
    required this.value,
    required this.onChanged,
    this.fetchSuggestions,
    this.searchAddresses,
    this.addressDetails,
    this.streetValidator,
    this.streetLabel,
    this.streetHint,
    this.enabled = true,
    this.showLocateMe = true,
    this.allowOtherCountry = false,
    this.bigLocateButton = false,
  });

  /// Controller for the street line only (the search box and the manual
  /// street box share it). It stays with the caller so an existing screen
  /// keeps its `clear()`-on-submit and initial-value wiring.
  final TextEditingController controller;

  /// The whole address.
  final StructuredAddress value;

  /// The chosen suggestion travels with the change so a caller can apply its
  /// extras (the pickup borough) in the same state update.
  final void Function(
    StructuredAddress value,
    BarrelAddressSuggestion? suggestion,
  )
  onChanged;

  /// Legacy full-suggestion lookup (one call, rows carry every part). Used
  /// only when [searchAddresses] is null; tests and older callers inject it.
  final Future<List<BarrelAddressSuggestion>> Function(String query)?
  fetchSuggestions;

  /// Fast search: predictions only, tied to a session token.
  final Future<List<AddressPrediction>> Function(
    String query,
    String sessionToken,
  )?
  searchAddresses;

  /// The parts of a picked prediction (same session token as the search).
  final Future<BarrelAddressSuggestion> Function(
    String placeId,
    String sessionToken,
  )?
  addressDetails;

  /// Validates the street line (search box or manual street box).
  final String? Function(String?)? streetValidator;

  /// The field's label; defaults to "Pickup address".
  final String? streetLabel;

  /// Kept so callers compile; the placeholder is always "Start typing your
  /// address" (docs/ADDRESS_ENTRY.md).
  final String? streetHint;
  final bool enabled;

  /// Shows the "Use my current location" row.
  final bool showLocateMe;

  /// Pickups are in the United States, so Country is not asked. A caller that
  /// needs a non-US address sets this and gets the country picker back.
  final bool allowOtherCountry;

  /// "Use where I am now" as one big button above the search, then "or type
  /// it" (the Send-a-package pickup screen, 1.0.51), instead of the row in
  /// the suggestions. The phone asks for its location only on that tap; a
  /// failure says so and leaves the search to type in.
  final bool bigLocateButton;

  @override
  State<StructuredAddressFields> createState() =>
      _StructuredAddressFieldsState();
}

enum _Mode { search, picked, manual }

/// One row of the suggestion list. [full] is set when the row already carries
/// every part (legacy lookup, OpenStreetMap), so no details call is needed.
class _Row {
  const _Row({
    required this.placeId,
    required this.main,
    required this.secondary,
    this.full,
  });

  final String placeId;
  final String main;
  final String secondary;
  final BarrelAddressSuggestion? full;
}

const _countryUs = 'United States';

class _StructuredAddressFieldsState extends State<StructuredAddressFields> {
  late final FocusNode _focusNode;
  late final TextEditingController _apartmentController;
  late final TextEditingController _cityController;
  late final TextEditingController _postalCodeController;

  _Mode _mode = _Mode.search;
  List<_Row> _rows = const [];
  Timer? _debounce;
  var _version = 0;
  bool _searching = false;
  bool _picking = false;
  bool _failed = false;
  bool _needsNumber = false;
  bool _isLocating = false;
  String _sessionToken = _newToken();

  static String _newToken() {
    final random = Random.secure();
    return List.generate(
      24,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
  }

  @override
  void initState() {
    super.initState();
    _focusNode = FocusNode()..addListener(_onFocus);
    _apartmentController = TextEditingController(text: widget.value.apartment);
    _cityController = TextEditingController(text: widget.value.city);
    _postalCodeController = TextEditingController(
      text: widget.value.postalCode,
    );
    final v = widget.value;
    final hasParts =
        StructuredAddress.cleanPart(v.city).isNotEmpty ||
        StructuredAddress.cleanPart(v.state).isNotEmpty ||
        StructuredAddress.cleanPart(v.postalCode).isNotEmpty;
    if (StructuredAddress.cleanPart(v.streetLine).isNotEmpty && hasParts) {
      _mode = _Mode.picked;
    }
  }

  void _onFocus() {
    if (mounted) setState(() {});
  }

  @override
  void didUpdateWidget(StructuredAddressFields oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncField(_apartmentController, widget.value.apartment);
    _syncField(_cityController, widget.value.city);
    _syncField(_postalCodeController, widget.value.postalCode);
    // The owner reset the form (after checkout): start from search again.
    if (_mode != _Mode.search &&
        !oldWidget.value.isEmpty &&
        widget.value.isEmpty &&
        widget.controller.text.trim().isEmpty) {
      _mode = _Mode.search;
      _rows = const [];
    }
  }

  static void _syncField(TextEditingController controller, String value) {
    if (controller.text == value) return;
    controller.value = TextEditingValue(
      text: value,
      selection: TextSelection.collapsed(offset: value.length),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _focusNode.removeListener(_onFocus);
    _focusNode.dispose();
    _apartmentController.dispose();
    _cityController.dispose();
    _postalCodeController.dispose();
    super.dispose();
  }

  void _emit(StructuredAddress value, [BarrelAddressSuggestion? suggestion]) {
    widget.onChanged(value, suggestion);
  }

  // --- Search ---------------------------------------------------------------

  void _onQueryChanged(String text) {
    _debounce?.cancel();
    _version++;
    // Typing replaces a picked address: stale city/ZIP must not ride along.
    _emit(
      StructuredAddress(streetLine: text, apartment: widget.value.apartment),
    );
    final query = text.trim();
    setState(() {
      _needsNumber = false;
      _failed = false;
      if (query.length < 3) {
        _rows = const [];
        _searching = false;
      } else {
        _searching = true;
      }
    });
    if (query.length < 3) return;
    _debounce = Timer(
      const Duration(milliseconds: 250),
      () => _runSearch(query),
    );
  }

  Future<void> _runSearch(String query) async {
    final version = ++_version;
    List<_Row> rows = const [];
    var failed = false;
    try {
      if (widget.searchAddresses != null) {
        final found = await widget.searchAddresses!(query, _sessionToken);
        rows = [
          for (final p in found)
            _Row(
              placeId: p.placeId,
              main: p.mainText.isNotEmpty ? p.mainText : p.description,
              secondary: p.secondaryText,
            ),
        ];
      } else if (widget.fetchSuggestions != null) {
        rows = _legacyRows(await widget.fetchSuggestions!(query));
      }
    } catch (_) {
      failed = true;
    }
    if (!mounted || version != _version) return;
    if (failed && !_inTest) {
      // Only when the fast search failed: free OpenStreetMap results.
      try {
        rows = _legacyRows(await _nominatimSuggestions(query));
        failed = rows.isEmpty;
      } catch (_) {}
      if (!mounted || version != _version) return;
    }
    setState(() {
      _rows = rows;
      _failed = failed;
      _searching = false;
    });
  }

  static bool get _inTest => Platform.environment.containsKey('FLUTTER_TEST');

  List<_Row> _legacyRows(List<BarrelAddressSuggestion> list) {
    return [
      for (final s in list.take(6))
        _Row(
          placeId: s.placeId,
          main: (s.streetLine ?? '').isNotEmpty ? s.streetLine! : s.description,
          secondary: (s.streetLine ?? '').isNotEmpty
              ? _partsLine(s.city, s.stateCode ?? s.state, s.postalCode)
              : '',
          full: s,
        ),
    ];
  }

  static String _partsLine(String? city, String? state, String? zip) {
    final region = [
      StructuredAddress.cleanPart(state),
      StructuredAddress.cleanPart(zip),
    ].where((p) => p.isNotEmpty).join(' ');
    return [
      StructuredAddress.cleanPart(city),
      region,
    ].where((p) => p.isNotEmpty).join(', ');
  }

  Future<void> _pick(_Row row) async {
    if (_picking) return;
    if (row.full != null) {
      _applyPicked(row.full!);
      return;
    }
    final details = widget.addressDetails;
    if (details == null) {
      // No details service: keep what the customer sees as the street line.
      widget.controller.text = row.main;
      _emit(
        StructuredAddress(
          streetLine: row.main,
          apartment: widget.value.apartment,
        ),
      );
      setState(() => _mode = _Mode.manual);
      return;
    }
    setState(() {
      _picking = true;
      _failed = false;
      _needsNumber = false;
    });
    try {
      final result = await details(row.placeId, _sessionToken);
      if (!mounted) return;
      setState(() => _picking = false);
      _applyPicked(result);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _picking = false;
        if (e.toString().contains('address_needs_number')) {
          _needsNumber = true;
        } else {
          _failed = true;
        }
      });
    }
  }

  void _applyPicked(BarrelAddressSuggestion picked) {
    _debounce?.cancel();
    _version++;
    // `current:` protects the apartment the customer already typed.
    final next = picked.toStructuredAddress(current: widget.value);
    widget.controller.text = next.streetLine;
    _emit(next, picked);
    _focusNode.unfocus();
    setState(() {
      _mode = _Mode.picked;
      _rows = const [];
      _searching = false;
      _failed = false;
      _needsNumber = false;
      // A new search session starts after every pick.
      _sessionToken = _newToken();
    });
  }

  void _change() {
    setState(() {
      _mode = _Mode.search;
      _rows = const [];
    });
    _focusNode.requestFocus();
  }

  void _goManual() {
    _debounce?.cancel();
    _version++;
    setState(() {
      _mode = _Mode.manual;
      _rows = const [];
      _searching = false;
      _failed = false;
      _needsNumber = false;
    });
    _emit(_manual(widget.value));
  }

  void _goSearch() {
    setState(() => _mode = _Mode.search);
    _focusNode.requestFocus();
  }

  StructuredAddress _manual(StructuredAddress v) {
    if (widget.allowOtherCountry || v.country.isNotEmpty) return v;
    return v.copyWith(country: _countryUs);
  }

  // --- OpenStreetMap fallback (only when the fast search fails) -------------

  Future<List<BarrelAddressSuggestion>> _nominatimSuggestions(
    String query,
  ) async {
    final uri = Uri.https('nominatim.openstreetmap.org', '/search', {
      'q': '$query, New York',
      'format': 'jsonv2',
      'limit': '6',
      'countrycodes': 'us',
      'addressdetails': '1',
    });
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 7);
    try {
      final req = await client.getUrl(uri);
      req.headers.set(HttpHeaders.userAgentHeader, 'Laawol-App/1.0');
      req.headers.set(HttpHeaders.acceptLanguageHeader, 'en-US,en;q=0.9');
      final res = await req.close();
      if (res.statusCode != 200) return const [];
      final body = await res.transform(utf8.decoder).join();
      final data = jsonDecode(body) as List<dynamic>;
      return data
          .whereType<Map<String, dynamic>>()
          .map(_formatNominatim)
          .whereType<BarrelAddressSuggestion>()
          .take(5)
          .toList();
    } finally {
      client.close();
    }
  }

  BarrelAddressSuggestion? _formatNominatim(Map<String, dynamic> result) {
    final addr = (result['address'] as Map?)?.cast<String, dynamic>();
    if (addr == null) return null;
    final houseNo = addr['house_number'] as String? ?? '';
    final road = addr['road'] as String? ?? '';
    final postcode = addr['postcode'] as String? ?? '';
    final borough =
        nycBoroughFromAddress(
          [
            addr['borough'] as String? ?? '',
            addr['city_district'] as String? ?? '',
            addr['county'] as String? ?? '',
            postcode,
          ].where((s) => s.isNotEmpty).join(', '),
        ) ??
        nycBoroughFromAddress(result['display_name'] as String? ?? '');
    if (houseNo.isEmpty || road.isEmpty || borough == null) return null;
    final street = [houseNo, road].where((s) => s.isNotEmpty).join(' ');
    final description = [
      street,
      borough,
      'NY',
      postcode,
    ].where((s) => s.isNotEmpty).join(', ');
    final lat = double.tryParse(result['lat'] as String? ?? '');
    final lon = double.tryParse(result['lon'] as String? ?? '');
    return BarrelAddressSuggestion(
      description: description,
      placeId: result['place_id']?.toString() ?? '',
      borough: borough,
      postalCode: postcode.isEmpty ? null : postcode,
      formattedAddress: result['display_name'] as String?,
      latitude: lat,
      longitude: lon,
      // Nominatim already hands back the parts, so the split fields fill in
      // even on the fallback path instead of dumping one line in the street
      // box.
      streetLine: street,
      city: borough,
      stateCode: 'NY',
      country: addr['country'] as String?,
    );
  }

  // ─── GPS locate ──────────────────────────────────────────────────────────

  Future<void> _locateMe() async {
    if (_isLocating) return;
    setState(() => _isLocating = true);
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.deniedForever) {
        if (mounted) await Geolocator.openAppSettings();
        return;
      }
      if (permission == LocationPermission.denied) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                AppLocalizations.of(context)!.locationPermissionDenied,
              ),
            ),
          );
        }
        return;
      }

      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
        ),
      );
      final placemarks = await Geocoding().placemarkFromCoordinates(
        position.latitude,
        position.longitude,
      );
      if (placemarks.isEmpty || !mounted) return;

      final p = placemarks.first;
      // The apartment is kept: GPS resolves a building, never a unit, so
      // overwriting it here would drop what the customer typed — the same bug
      // a suggestion is barred from causing.
      final located = StructuredAddress(
        streetLine: p.street ?? '',
        apartment: widget.value.apartment,
        city: p.locality?.isNotEmpty == true
            ? p.locality!
            : (p.subLocality ?? ''),
        state: p.administrativeArea ?? '',
        postalCode: p.postalCode ?? '',
        country: p.country ?? '',
      );

      widget.controller.text = located.streetLine;
      _emit(located);
      _focusNode.unfocus();
      setState(() {
        _rows = const [];
        _failed = false;
        _needsNumber = false;
        // A located address with a city is a confirmed one; anything thinner
        // opens the fields so the customer can finish it.
        _mode = located.streetLine.isNotEmpty && located.city.isNotEmpty
            ? _Mode.picked
            : _Mode.manual;
      });
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(AppLocalizations.of(context)!.couldNotGetLocation),
        ),
      );
    } finally {
      if (mounted) setState(() => _isLocating = false);
    }
  }

  // --- Build ----------------------------------------------------------------

  static const _stateNames = usStateNames;

  Widget _stateField(AppLocalizations l10n) {
    final normalized = normalizeUsState(widget.value.state);
    final options = usStateOptions(widget.value.state);
    final current = normalized ?? widget.value.state.trim();
    return DropdownButtonFormField<String>(
      key: ValueKey('adr-state-$current'),
      isExpanded: true,
      initialValue: current.isEmpty ? null : current,
      decoration: InputDecoration(labelText: l10n.adrStateLabel),
      items: [
        for (final option in options)
          DropdownMenuItem(
            value: option,
            child: Text(_stateNames[option] ?? option),
          ),
      ],
      onChanged: widget.enabled
          ? (selected) =>
                _emit(_manual(widget.value.copyWith(state: selected ?? '')))
          : null,
    );
  }

  Widget _countryField(AppLocalizations l10n) {
    if (!widget.allowOtherCountry) {
      return InputDecorator(
        decoration: InputDecoration(labelText: l10n.adrCountryLabel),
        child: Text(
          l10n.adrUnitedStates,
          key: const Key('address-country-us'),
          style: const TextStyle(fontSize: 16),
        ),
      );
    }
    final current = widget.value.country.trim();
    final names = [for (final c in CountryCatalog.all) c.name];
    final all = [
      if (current.isNotEmpty && !names.contains(current)) current,
      ...names,
    ];
    return DropdownButtonFormField<String>(
      key: ValueKey('adr-country-$current'),
      isExpanded: true,
      initialValue: current.isEmpty ? null : current,
      decoration: InputDecoration(labelText: l10n.adrCountryLabel),
      items: [
        for (final name in all)
          DropdownMenuItem(value: name, child: Text(name)),
      ],
      onChanged: widget.enabled
          ? (selected) => _emit(widget.value.copyWith(country: selected ?? ''))
          : null,
    );
  }

  Widget _partField({
    required TextEditingController controller,
    required String label,
    required StructuredAddress Function(String) apply,
    required String autofill,
    TextInputType? keyboardType,
    TextCapitalization capitalization = TextCapitalization.words,
    Key? fieldKey,
  }) {
    return TextFormField(
      key: fieldKey,
      controller: controller,
      enabled: widget.enabled,
      keyboardType: keyboardType,
      textCapitalization: capitalization,
      autofillHints: [autofill],
      style: const TextStyle(fontSize: 16),
      onChanged: (value) => _emit(apply(value)),
      decoration: InputDecoration(labelText: label),
    );
  }

  Widget _aptField(AppLocalizations l10n) {
    return _partField(
      fieldKey: const Key('address-apartment'),
      controller: _apartmentController,
      label: l10n.adrAptLabel,
      autofill: AutofillHints.streetAddressLine2,
      capitalization: TextCapitalization.characters,
      apply: (value) => widget.value.copyWith(apartment: value),
    );
  }

  Widget _searchField(AppLocalizations l10n) {
    final busy = _searching || _picking || _isLocating;
    return TextFormField(
      key: const Key('address-search'),
      controller: widget.controller,
      focusNode: _focusNode,
      enabled: widget.enabled,
      validator: widget.streetValidator,
      keyboardType: TextInputType.streetAddress,
      textInputAction: TextInputAction.search,
      autofillHints: const [AutofillHints.streetAddressLine1],
      style: const TextStyle(fontSize: 16),
      onChanged: _onQueryChanged,
      decoration: InputDecoration(
        labelText: widget.streetLabel ?? l10n.adrPickupLabel,
        hintText: l10n.adrSearchHint,
        prefixIcon: const Icon(Icons.search),
        suffixIcon: busy
            ? const Padding(
                padding: EdgeInsets.all(14),
                child: SizedBox(
                  key: Key('address-spinner'),
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              )
            : null,
      ),
    );
  }

  Widget _panel(AppLocalizations l10n) {
    final rows = <Widget>[
      if (widget.showLocateMe && !widget.bigLocateButton)
        _AddressRow(
          key: const Key('address-use-location'),
          icon: Icons.my_location,
          title: _isLocating ? l10n.adrLocating : l10n.adrUseCurrentLocation,
          onTap: widget.enabled && !_isLocating ? _locateMe : null,
          accent: true,
        ),
      for (var i = 0; i < _rows.length; i++)
        _AddressRow(
          key: Key('address-suggestion-$i'),
          icon: Icons.place_outlined,
          title: _rows[i].main,
          subtitle: _rows[i].secondary,
          boldTitle: true,
          onTap: widget.enabled && !_picking ? () => _pick(_rows[i]) : null,
        ),
      _AddressRow(
        key: const Key('address-enter-yourself'),
        icon: Icons.edit_outlined,
        title: l10n.adrEnterYourself,
        onTap: widget.enabled ? _goManual : null,
      ),
    ];
    return Container(
      margin: const EdgeInsets.only(top: 8),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.rule),
      ),
      clipBehavior: Clip.antiAlias,
      child: Semantics(
        label: l10n.adrSuggestionsLabel,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (var i = 0; i < rows.length; i++) ...[
              if (i > 0) const Divider(height: 1, color: AppColors.rule),
              rows[i],
            ],
          ],
        ),
      ),
    );
  }

  List<Widget> _bigLocate(AppLocalizations l10n) {
    return [
      SizedBox(
        height: 56,
        child: FilledButton.icon(
          key: const Key('address-locate-big'),
          style: FilledButton.styleFrom(
            backgroundColor: AppColors.mist,
            foregroundColor: AppColors.cobalt,
            disabledBackgroundColor: AppColors.mist,
            disabledForegroundColor: AppColors.cobalt,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            textStyle: const TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
            ),
          ),
          onPressed: widget.enabled && !_isLocating ? _locateMe : null,
          icon: _isLocating
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.my_location, size: 22),
          label: Text(
            _isLocating ? l10n.adrLocating : l10n.adrUseWhereIAmNow,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Row(
          children: [
            const Expanded(child: Divider(color: AppColors.hairline)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(
                l10n.adrOrTypeIt,
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppColors.muted,
                ),
              ),
            ),
            const Expanded(child: Divider(color: AppColors.hairline)),
          ],
        ),
      ),
    ];
  }

  Widget _quietLine(String text, Key key, {Color color = AppColors.muted}) {
    return Padding(
      padding: const EdgeInsets.only(top: 8, left: 4, right: 4),
      child: Text(
        text,
        key: key,
        style: TextStyle(fontSize: 14, color: color),
      ),
    );
  }

  Widget _pickedCard(AppLocalizations l10n) {
    final v = widget.value;
    final sub = _partsLine(v.city, v.state, v.postalCode);
    return Container(
      key: const Key('address-card'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.lightSurfaceVariant,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.rule),
      ),
      child: Row(
        children: [
          const Icon(Icons.place, color: AppColors.cobaltDeep),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  v.streetLine,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink,
                  ),
                ),
                if (sub.isNotEmpty)
                  Text(
                    sub,
                    style: const TextStyle(
                      fontSize: 14,
                      color: AppColors.muted,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          TextButton(
            key: const Key('address-change'),
            style: TextButton.styleFrom(minimumSize: const Size(48, 44)),
            onPressed: widget.enabled ? _change : null,
            child: Text(
              l10n.adrChange,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _manualFields(AppLocalizations l10n) {
    return [
      TextFormField(
        key: const Key('address-street'),
        controller: widget.controller,
        enabled: widget.enabled,
        validator: widget.streetValidator,
        keyboardType: TextInputType.streetAddress,
        textCapitalization: TextCapitalization.words,
        autofillHints: const [AutofillHints.streetAddressLine1],
        style: const TextStyle(fontSize: 16),
        onChanged: (value) =>
            _emit(_manual(widget.value.withStreetLine(value))),
        decoration: InputDecoration(labelText: l10n.adrStreetLabel),
      ),
      const SizedBox(height: 12),
      _aptField(l10n),
      const SizedBox(height: 12),
      _partField(
        fieldKey: const Key('address-city'),
        controller: _cityController,
        label: l10n.adrCityLabel,
        autofill: AutofillHints.addressCity,
        apply: (value) => _manual(widget.value.copyWith(city: value)),
      ),
      const SizedBox(height: 12),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: 3, child: _stateField(l10n)),
          const SizedBox(width: 12),
          Expanded(
            flex: 2,
            child: _partField(
              fieldKey: const Key('address-zip'),
              controller: _postalCodeController,
              label: l10n.adrZipLabel,
              autofill: AutofillHints.postalCode,
              keyboardType: TextInputType.number,
              capitalization: TextCapitalization.none,
              apply: (value) =>
                  _manual(widget.value.copyWith(postalCode: value)),
            ),
          ),
        ],
      ),
      const SizedBox(height: 12),
      _countryField(l10n),
      const SizedBox(height: 4),
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          key: const Key('address-search-instead'),
          style: TextButton.styleFrom(minimumSize: const Size(48, 44)),
          onPressed: widget.enabled ? _goSearch : null,
          icon: const Icon(Icons.search, size: 18),
          label: Text(
            l10n.adrSearchInstead,
            style: const TextStyle(fontSize: 14),
          ),
        ),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final children = <Widget>[];
    switch (_mode) {
      case _Mode.search:
        if (widget.bigLocateButton) children.addAll(_bigLocate(l10n));
        children.add(_searchField(l10n));
        if (_focusNode.hasFocus || _rows.isNotEmpty) {
          children.add(_panel(l10n));
        }
        if (_failed) {
          children.add(
            _quietLine(
              l10n.adrNoSuggestions,
              const Key('address-no-suggestions'),
            ),
          );
        }
        if (_needsNumber) {
          children.add(
            _quietLine(
              l10n.adrNeedsNumber,
              const Key('address-needs-number'),
              color: AppColors.errorRed,
            ),
          );
        }
      case _Mode.picked:
        children
          ..add(_pickedCard(l10n))
          ..add(const SizedBox(height: 12))
          ..add(_aptField(l10n));
      case _Mode.manual:
        children.addAll(_manualFields(l10n));
    }
    return AutofillGroup(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
  }
}

/// A tappable list row, at least 48 px high: icon, title (bold for a
/// suggestion), grey secondary text under it.
class _AddressRow extends StatelessWidget {
  const _AddressRow({
    super.key,
    required this.icon,
    required this.title,
    required this.onTap,
    this.subtitle = '',
    this.boldTitle = false,
    this.accent = false,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final bool boldTitle;
  final bool accent;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      canRequestFocus: false,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              Icon(
                icon,
                size: 22,
                color: accent ? AppColors.cobaltDeep : AppColors.muted,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: boldTitle || accent
                            ? FontWeight.w700
                            : FontWeight.w500,
                        color: accent ? AppColors.cobaltDeep : AppColors.ink,
                      ),
                    ),
                    if (subtitle.isNotEmpty)
                      Text(
                        subtitle,
                        style: const TextStyle(
                          fontSize: 14,
                          color: AppColors.muted,
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
