import 'dart:async';

import 'package:flutter/material.dart';

import '../data/us_locations.dart';
import '../l10n/app_localizations.dart';
import '../services/business_price_list.dart';
import '../services/package_request_service.dart' show RequestFailure;
import '../services/package_requests.dart';
import '../services/to_us_business.dart';
import '../services/to_us_business_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import 'app_snackbars.dart';
import 'country_phone_field.dart';
import 'lot_sheets.dart';
import 'package_request_widgets.dart';
import 'price_route_fields.dart';
import 'request_hours_editor.dart';
import 'to_us_business_widgets.dart';

/// Guinea -> USA by air, the business's switch and its route
/// (docs/GUINEA_TO_USA.md section 9.4): the drop-off office in Conakry, the
/// US city packages arrive in, and, both optional, the air prices (the price
/// list's own editor) and the office hours. Off and never set up, it is one
/// card with the switch. It saves by itself, apart from the screen's Save.
class ToUsRouteSettings extends StatefulWidget {
  const ToUsRouteSettings({
    super.key,
    required this.businessId,
    required this.canEdit,
    this.service = const FirebaseToUsBusinessService(),
  });

  final String businessId;

  /// The owner or an admin, as on the website; the server is the judge.
  final bool canEdit;
  final ToUsBusinessService service;

  @override
  State<ToUsRouteSettings> createState() => _ToUsRouteSettingsState();
}

class _ToUsRouteSettingsState extends State<ToUsRouteSettings> {
  StreamSubscription<ToUsBizRoute>? _sub;
  Timer? _safety;

  ToUsBizRoute? _saved;
  bool _failed = false;

  /// All but the texts, which live in their controllers.
  ToUsBizRouteDraft _draft = const ToUsBizRouteDraft();
  final _label = TextEditingController();
  final _address = TextEditingController();
  final _phone = TextEditingController();
  final _city = TextEditingController();

  /// "Other city": the city is typed, not picked.
  bool _typingCity = false;

  /// Bumped when the fields are filled again, so the price fields restart.
  int _seed = 0;
  bool _pricesOpen = false;
  bool _hoursOpen = false;
  bool _busy = false;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _listen();
  }

  void _listen() {
    _sub?.cancel();
    _safety?.cancel();
    // A read that never answers ends in Retry, never a spinner for good.
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && _saved == null) setState(() => _failed = true);
    });
    _sub = widget.service
        .watchRoute(widget.businessId)
        .listen(
          _onRoute,
          onError: (Object _) {
            if (mounted && _saved == null) setState(() => _failed = true);
          },
        );
  }

  @override
  void dispose() {
    _sub?.cancel();
    _safety?.cancel();
    for (final c in [_label, _address, _phone, _city]) {
      c.dispose();
    }
    super.dispose();
  }

  ToUsBizRouteDraft get _typed => _draft.copyWith(
    label: _label.text,
    address: _address.text,
    phone: _phone.text,
    arrivalCity: _city.text,
  );

  void _onRoute(ToUsBizRoute route) {
    if (!mounted) return;
    _safety?.cancel();
    final before = _saved;
    // Typing in progress is kept when the route changes under it.
    if (before != null && toUsBizRouteChanged(before.draft, _typed)) {
      setState(() => _saved = route);
      return;
    }
    if (before != null && !toUsBizRouteChanged(before.draft, route.draft)) {
      setState(() => _saved = route);
      return;
    }
    _take(route);
  }

  void _take(ToUsBizRoute route) => setState(() {
    _saved = route;
    _failed = false;
    _draft = route.draft;
    _label.text = route.draft.label;
    _address.text = route.draft.address;
    _phone.text = route.draft.phone;
    _city.text = route.draft.arrivalCity;
    _typingCity = !_cityListed;
    _seed++;
  });

  List<String> get _cities =>
      citiesByUsState[_draft.arrivalState] ?? const <String>[];

  bool get _cityListed => _city.text.isEmpty || _cities.contains(_city.text);

  void _edit(ToUsBizRouteDraft Function(ToUsBizRouteDraft draft) change) =>
      setState(() {
        _draft = change(_draft);
        _error = '';
      });

  void _textEdited(String _) {
    if (_error.isNotEmpty) setState(() => _error = '');
  }

  Future<void> _pickState() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.toUsBizChooseState,
      searchHint: l10n.insPhoneSearch,
      selected: _draft.arrivalState,
      sections: [
        LotOptionSection('', [
          for (final e in usStateNames.entries)
            LotOption(e.key, e.value, detail: e.key),
        ]),
      ],
    );
    if (picked == null || !mounted || picked == _draft.arrivalState) return;
    _edit((d) => d.copyWith(arrivalState: picked));
    setState(() {
      // A city of the other state does not follow.
      if (_typingCity || !_cities.contains(_city.text)) _city.clear();
      _typingCity = false;
    });
  }

  Future<void> _pickCity() async {
    final l10n = AppLocalizations.of(context)!;
    if (_draft.arrivalState.isEmpty) return _pickState();
    final picked = await pickLotSearchableOption<String>(
      context,
      title: l10n.toUsBizChooseCity,
      searchHint: l10n.insPhoneSearch,
      selected: _typingCity ? otherCityValue : _city.text,
      sections: [
        LotOptionSection('', [
          for (final city in _cities)
            if (city != otherCityValue) LotOption(city, city),
          LotOption(otherCityValue, l10n.toUsBizOtherCity, alwaysShown: true),
        ]),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() {
      final other = picked == otherCityValue;
      if (!other) {
        _city.text = picked;
      } else if (!_typingCity) {
        _city.clear();
      }
      _typingCity = other;
      _error = '';
    });
  }

  Future<void> _save() async {
    if (_busy || !widget.canEdit) return;
    final l10n = AppLocalizations.of(context)!;
    final draft = _typed;
    final problems = toUsBizRouteProblems(draft);
    if (problems.isNotEmpty) {
      _refuse(
        toUsBizRefusalText(
          l10n,
          RequestRefusal(code: 'invalid-argument', reasons: problems),
          draft.unit,
        ),
        problems.first,
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final saved = await widget.service.saveRoute(
        toUsBizRoutePayload(widget.businessId, draft),
      );
      if (!mounted) return;
      AppHaptics.commit();
      _take(saved);
      showSuccessSnackBar(context, l10n.toUsBizSaved);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      _refuse(
        toUsBizRefusalText(l10n, failure.refusal, draft.unit),
        failure.refusal.reason,
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Says what is wrong, and opens the folded part it is about.
  void _refuse(String text, String code) {
    final l10n = AppLocalizations.of(context)!;
    AppHaptics.refuse();
    setState(() {
      _error = text;
      if (code == 'hours_invalid') {
        _hoursOpen = true;
      } else if (priceListReasonText(l10n, code) != null) {
        _pricesOpen = true;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final saved = _saved;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(l10n.toUsBizSettings),
        if (saved == null)
          _failed
              ? RequestLoadFailed(
                  message: l10n.prqCouldNotLoad,
                  onRetry: () {
                    setState(() => _failed = false);
                    _listen();
                  },
                )
              : const RequestCard(
                  child: Center(child: CircularProgressIndicator()),
                )
        else
          ..._form(l10n, saved),
      ],
    );
  }

  List<Widget> _form(AppLocalizations l10n, ToUsBizRoute saved) {
    final edit = widget.canEdit && !_busy;
    final shown = _draft.on || saved.wasSetUp;
    const title = TextStyle(
      fontSize: 15,
      fontWeight: FontWeight.w700,
      color: AppColors.ink,
    );
    const gap = SizedBox(height: AppSpacing.md);
    return [
      if (saved.updatedByLaawol)
        RequestBanner(
          key: const Key('to-us-route-by-laawol'),
          text: l10n.toUsBizByLaawol,
        ),
      RequestCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const ToUsBizRoutePill(id: toUsBizOriginId, name: 'Guinea'),
            SwitchListTile.adaptive(
              key: const Key('to-us-route-on'),
              contentPadding: EdgeInsets.zero,
              value: _draft.on,
              onChanged: edit ? (on) => _edit((d) => d.copyWith(on: on)) : null,
              title: Text(l10n.toUsBizRouteOn, style: title),
              subtitle: Text(
                l10n.toUsBizWeShip,
                style: const TextStyle(fontSize: 13),
              ),
            ),
          ],
        ),
      ),
      if (shown) ...[
        RequestCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.toUsBizOffice, style: title),
              gap,
              TextField(
                key: const Key('to-us-route-label'),
                controller: _label,
                enabled: edit,
                maxLength: toUsBizMaxLabel,
                onChanged: _textEdited,
                decoration: InputDecoration(
                  labelText: l10n.toUsBizOfficeName,
                  hintText: 'Conakry',
                  counterText: '',
                ),
              ),
              gap,
              TextField(
                key: const Key('to-us-route-address'),
                controller: _address,
                enabled: edit,
                maxLength: toUsBizMaxAddress,
                minLines: 1,
                maxLines: 3,
                onChanged: _textEdited,
                decoration: InputDecoration(
                  labelText: l10n.toUsBizAddress,
                  counterText: '',
                ),
              ),
              gap,
              CountryPhoneField(
                fieldKey: const Key('to-us-route-phone'),
                controller: _phone,
                labelText: l10n.toUsBizPhone,
                initialCountryCode: 'GN',
                enabled: edit,
                onChanged: _textEdited,
              ),
            ],
          ),
        ),
        RequestCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.toUsBizArrival, style: title),
              gap,
              LotPickerField(
                key: const Key('to-us-route-state'),
                label: l10n.toUsBizState,
                value: usStateNames[_draft.arrivalState],
                placeholder: l10n.toUsBizChooseState,
                onTap: edit ? _pickState : () {},
              ),
              gap,
              LotPickerField(
                key: const Key('to-us-route-city'),
                label: l10n.toUsBizCity,
                value: _typingCity ? l10n.toUsBizOtherCity : _city.text,
                placeholder: l10n.toUsBizChooseCity,
                onTap: edit ? _pickCity : () {},
              ),
              if (_typingCity) ...[
                gap,
                TextField(
                  key: const Key('to-us-route-city-typed'),
                  controller: _city,
                  enabled: edit,
                  maxLength: toUsBizMaxCity,
                  textCapitalization: TextCapitalization.words,
                  onChanged: _textEdited,
                  decoration: InputDecoration(
                    labelText: l10n.toUsBizTypeCity,
                    counterText: '',
                  ),
                ),
              ],
            ],
          ),
        ),
        _Fold(
          key: const Key('to-us-route-prices'),
          icon: Icons.sell_outlined,
          title: l10n.toUsBizAirPrices,
          note: l10n.toUsBizOptional,
          open: _pricesOpen,
          onTap: () => setState(() => _pricesOpen = !_pricesOpen),
        ),
        if (_pricesOpen)
          PriceRouteFields(
            key: ValueKey('to-us-route-price-fields:$_seed'),
            scope: toUsBizOriginId,
            mode: 'air',
            route: _draft.air,
            unit: _draft.unit,
            unitChanged: saved.hasPrices && _draft.unit != saved.draft.unit,
            canEdit: widget.canEdit,
            enabled: edit,
            onEdit: (PriceRouteDraft Function(PriceRouteDraft) change) {
              if (edit) _edit((d) => d.copyWith(air: change(d.air)));
            },
            onUnit: (unit) => _edit((d) => d.copyWith(unit: unit)),
          ),
        if (_pricesOpen) const SizedBox(height: AppSpacing.lg),
        _Fold(
          key: const Key('to-us-route-hours'),
          icon: Icons.schedule,
          title: l10n.toUsBizOfficeHours,
          note: l10n.toUsBizOptional,
          open: _hoursOpen,
          onTap: () => setState(() => _hoursOpen = !_hoursOpen),
        ),
        if (_hoursOpen)
          RequestCard(
            child: RequestHoursEditor(
              keyPrefix: 'to-us-route-day',
              week: _draft.hours,
              enabled: edit,
              onChanged: (week) => _edit((d) => d.copyWith(hours: week)),
            ),
          ),
        if (_error.isNotEmpty)
          RequestBanner(
            key: const Key('to-us-route-error'),
            text: _error,
            icon: Icons.error_outline,
            color: AppColors.errorRed,
          ),
        if (widget.canEdit)
          RequestPrimaryButton(
            key: const Key('to-us-route-save'),
            label: l10n.save,
            busyLabel: l10n.prqSaving,
            busy: _busy,
            onTap: _save,
          ),
      ],
    ];
  }
}

/// A part that opens on a tap: the optional ones stay folded on a phone.
class _Fold extends StatelessWidget {
  const _Fold({
    super.key,
    required this.icon,
    required this.title,
    required this.note,
    required this.open,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String note;
  final bool open;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    expanded: open,
    child: Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: AppColors.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          side: const BorderSide(color: AppColors.rule),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Row(
              children: [
                Icon(icon, size: 20, color: AppColors.cobaltDeep),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: AppColors.ink,
                        ),
                      ),
                      Text(
                        note,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(
                  open ? Icons.expand_less : Icons.expand_more,
                  color: AppColors.muted,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
