import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../models/destination_country.dart';
import '../services/business_price_list.dart';
import '../services/package_price_list.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart' show RequestRefusal;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/price_route_fields.dart';

export '../widgets/price_route_fields.dart'
    show
        PriceItemRemoved,
        formatPriceCents,
        priceCategoryLabel,
        priceListReasonText,
        readItemCents,
        showPriceItemSheet;

/// Business > Shipping > Price list (docs/PACKAGE_PRICE_LIST.md §6): per
/// destination country, Sea | Air tabs holding the items (a fixed price,
/// optionally covering up to some pounds), a price per pound for each
/// category, and the days a shipment leaves. The owner (or an admin) edits
/// and saves the whole list; staff read it. A list Laawol set up shows
/// "please check them" until the business taps "Looks right".
class PackagePriceListScreen extends StatefulWidget {
  const PackagePriceListScreen({
    super.key,
    required this.businessId,
    required this.canEdit,
    this.service,
    this.countries,
    this.startOnAir = false,
  });

  final String businessId;

  /// Open on the Air tab (a business that only ships by air); Sea stays one
  /// tap away.
  final bool startOnAir;

  /// The owner or an admin: may type, save and say "Looks right".
  final bool canEdit;
  final PackageRequestService? service;

  /// The business's destination countries; `destinationCountries` when null.
  final Stream<List<DestinationCountry>> Function(String businessId)? countries;

  @override
  State<PackagePriceListScreen> createState() => _PackagePriceListScreenState();
}

class _PackagePriceListScreenState extends State<PackagePriceListScreen> {
  late final PackageRequestService _service =
      widget.service ?? FirebasePackageRequestService();
  StreamSubscription<PackagePriceList>? _listSub;
  StreamSubscription<List<DestinationCountry>>? _countriesSub;
  Timer? _safety;

  PackagePriceList? _list;
  List<DestinationCountry>? _countries;
  bool _failed = false;

  PriceListDraft _draft = const {};
  bool _seeded = false;
  String _countryId = '';
  late String _mode = widget.startOnAir ? 'air' : 'sea';

  /// The unit the owner picked, until saved: the whole list is priced per lb
  /// or per kg (docs/SHIPPING_SIMPLE_HOME.md K1). Null = what is stored.
  String? _unitEdit;

  /// '' / 'save' / 'check'.
  String _busy = '';
  String _banner = '';

  @override
  void initState() {
    super.initState();
    // A load that never answers ends in Retry, never a spinner for good.
    _safety = Timer(const Duration(seconds: 20), () {
      if (mounted && !_loaded) setState(() => _failed = true);
    });
    _listen();
  }

  void _listen() {
    _listSub?.cancel();
    _countriesSub?.cancel();
    _listSub = _service
        .watchPriceList(widget.businessId)
        .listen(_onList, onError: _onLoadError);
    final source = widget.countries ?? _firestoreCountries;
    _countriesSub = source(
      widget.businessId,
    ).listen(_onCountries, onError: _onLoadError);
  }

  static Stream<List<DestinationCountry>> _firestoreCountries(
    String businessId,
  ) => FirebaseFirestore.instance
      .collection('businesses')
      .doc(businessId)
      .collection('destinationCountries')
      .snapshots()
      .map(
        (snap) =>
            [for (final d in snap.docs) DestinationCountry.fromFirestore(d)]
              ..sort((a, b) {
                final byOrder = a.sortOrder.compareTo(b.sortOrder);
                return byOrder != 0 ? byOrder : a.name.compareTo(b.name);
              }),
      );

  @override
  void dispose() {
    _listSub?.cancel();
    _countriesSub?.cancel();
    _safety?.cancel();
    super.dispose();
  }

  bool get _loaded => _list != null && _countries != null;

  void _onLoadError(Object _) {
    if (mounted) setState(() => _failed = true);
  }

  void _onList(PackagePriceList list) {
    if (!mounted) return;
    setState(() {
      // Typing in progress is judged against the list it started from.
      final typing = _changed;
      _list = list;
      if (_unitEdit == list.weightUnit) _unitEdit = null;
      _failed = false;
      _reseed(keepTyping: typing);
    });
  }

  void _onCountries(List<DestinationCountry> countries) {
    if (!mounted) return;
    setState(() {
      final typing = _changed;
      _countries = countries;
      _failed = false;
      _reseed(keepTyping: typing);
    });
  }

  /// The countries a price list is kept for: the ones the business ships to
  /// now, and any that still hold a stored route.
  List<DestinationCountry> get _shown {
    final list = _list ?? PackagePriceList.empty;
    return [
      for (final c in _countries ?? const <DestinationCountry>[])
        if (c.isActive || list.routes.containsKey(c.id)) c,
    ];
  }

  List<String> get _ids => [for (final c in _shown) c.id];

  /// Opens (or re-opens, while nothing is typed) on what is stored.
  void _reseed({required bool keepTyping}) {
    final list = _list, countries = _countries;
    if (list == null || countries == null) return;
    _safety?.cancel();
    final ids = _ids;
    if (!_seeded || !keepTyping) {
      _draft = priceListDraftOf(list, ids);
      _seeded = true;
    } else {
      // Typing in progress: keep it, and give a new country an empty list.
      final fresh = priceListDraftOf(list, ids);
      _draft = {for (final id in ids) id: _draft[id] ?? fresh[id]!};
    }
    if (!ids.contains(_countryId)) _countryId = ids.isEmpty ? '' : ids.first;
  }

  /// The list's unit: what is stored, until the owner picks the other.
  String get _unit => _unitEdit ?? _list?.weightUnit ?? 'lb';

  bool get _unitChanged => _unit != (_list?.weightUnit ?? 'lb');

  bool get _changed {
    final list = _list;
    if (list == null || !_seeded) return false;
    return _unitChanged || priceListChanged(list, _draft, _ids);
  }

  PriceRouteDraft get _route =>
      _draft[_countryId]?[_mode] ?? const PriceRouteDraft();

  void _edit(PriceRouteDraft Function(PriceRouteDraft route) change) {
    if (!widget.canEdit || _countryId.isEmpty) return;
    setState(() {
      final byMode = {...?_draft[_countryId]};
      byMode[_mode] = change(byMode[_mode] ?? const PriceRouteDraft());
      _draft = {..._draft, _countryId: byMode};
      _banner = '';
    });
  }

  String _countryName(String id) {
    for (final c in _countries ?? const <DestinationCountry>[]) {
      if (c.id == id) return c.name;
    }
    return id;
  }

  String _refusalText(AppLocalizations l10n, RequestRefusal refusal) {
    for (final reason in refusal.reasons) {
      final text = priceListReasonText(l10n, reason, _unit);
      if (text != null) return text;
    }
    return requestRefusalText(l10n, refusal);
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || !widget.canEdit) return;
    final ids = _ids;
    final problems = priceListProblems(_draft, ids, unit: _unit);
    if (problems.isNotEmpty) {
      AppHaptics.refuse();
      final first = problems.first;
      setState(() {
        _countryId = first.countryId;
        _mode = first.mode;
        _banner =
            priceListReasonText(l10n, first.code, _unit) ?? l10n.prqErrGeneric;
      });
      return;
    }
    setState(() {
      _busy = 'save';
      _banner = '';
    });
    try {
      final saved = await _service.savePriceList(
        businessId: widget.businessId,
        routes: priceListRoutesPayload(_draft, ids),
        weightUnit: _unit,
      );
      if (!mounted) return;
      AppHaptics.commit();
      setState(() {
        _list = saved;
        _unitEdit = null;
      });
      showSuccessSnackBar(context, l10n.pplSaved);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() => _banner = _refusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _looksRight() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy.isNotEmpty || !widget.canEdit) return;
    setState(() {
      _busy = 'check';
      _banner = '';
    });
    try {
      final checked = await _service.markPriceListChecked(widget.businessId);
      if (!mounted) return;
      AppHaptics.commit();
      // The server answers the list as it stands; the watcher says the same
      // a moment later. Until then the banner goes at once.
      setState(
        () => _list = PackagePriceList(
          routes: checked.routes.isEmpty
              ? (_list?.routes ?? const {})
              : checked.routes,
          weightUnit: checked.weightUnit,
          needsCheck: false,
          updatedAtMs: checked.updatedAtMs,
          updatedByName: checked.updatedByName,
          updatedByLaawol: checked.updatedByLaawol,
          checkedAtMs: checked.checkedAtMs,
          checkedByName: checked.checkedByName,
          history: checked.history.isEmpty
              ? (_list?.history ?? const [])
              : checked.history,
        ),
      );
      showSuccessSnackBar(context, l10n.pplCheckedDone);
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      showErrorSnackBar(context, _refusalText(l10n, failure.refusal));
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    Widget body;
    if (!_loaded) {
      body = _failed
          ? Center(
              child: RequestLoadFailed(
                message: l10n.pplLoadFailed,
                onRetry: () {
                  setState(() => _failed = false);
                  _safety?.cancel();
                  _safety = Timer(const Duration(seconds: 20), () {
                    if (mounted && !_loaded) setState(() => _failed = true);
                  });
                  _listen();
                },
              ),
            )
          : const Center(child: CircularProgressIndicator());
    } else {
      body = _form(l10n);
    }
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: Column(
        children: [
          RequestPageHeader(title: l10n.pplTitle, subtitle: l10n.pplSubtitle),
          Expanded(child: body),
        ],
      ),
    );
  }

  Widget _form(AppLocalizations l10n) {
    final list = _list ?? PackagePriceList.empty;
    final shown = _shown;
    final edit = widget.canEdit && _busy.isEmpty;
    final locale = dateLocaleOf(context);
    return ListView(
      key: const Key('price-list'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      children: [
        if (!widget.canEdit)
          RequestBanner(
            key: const Key('ppl-read-only'),
            text: l10n.pplReadOnly,
            icon: Icons.lock_outline,
            color: AppColors.muted,
          ),
        if (list.needsCheck)
          RequestBanner(
            key: const Key('ppl-needs-check'),
            text: l10n.pplNeedsCheckBanner,
            icon: Icons.fact_check_outlined,
            color: AppColors.warn,
            action: widget.canEdit
                ? FilledButton(
                    key: const Key('ppl-looks-right'),
                    onPressed: _busy.isEmpty ? _looksRight : null,
                    child: _busy == 'check'
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : Text(l10n.pplLooksRight),
                  )
                : null,
          ),
        if (_banner.isNotEmpty)
          RequestBanner(
            key: const Key('ppl-banner'),
            text: _banner,
            icon: Icons.error_outline,
            color: AppColors.errorRed,
          ),
        if (shown.isEmpty)
          LotEmptyState(
            key: const Key('ppl-no-countries'),
            icon: Icons.public_outlined,
            title: l10n.pplNoCountries,
            hint: l10n.pplNoCountriesHint,
          )
        else ...[
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final c in shown)
                ChoiceChip(
                  key: ValueKey('ppl-country:${c.id}'),
                  label: Text(c.name),
                  selected: _countryId == c.id,
                  onSelected: (_) => setState(() => _countryId = c.id),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          // A Wrap, not a Row: in French on a 320 px phone the two chips
          // (icon + "Maritime" / "Aérien") are wider than the screen.
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final mode in priceModes)
                ChoiceChip(
                  key: ValueKey('ppl-mode:$mode'),
                  avatar: Icon(
                    mode == 'air'
                        ? Icons.flight
                        : Icons.directions_boat_outlined,
                    size: 16,
                  ),
                  label: Text(
                    mode == 'air' ? l10n.airModeAir : l10n.airModeSea,
                  ),
                  selected: _mode == mode,
                  onSelected: (_) => setState(() => _mode = mode),
                ),
            ],
          ),
          PriceRouteFields(
            scope: _countryId,
            mode: _mode,
            route: _route,
            unit: _unit,
            unitChanged: _unitChanged,
            canEdit: widget.canEdit,
            enabled: edit,
            onEdit: _edit,
            onUnit: (unit) => setState(() {
              _banner = '';
              _unitEdit = unit == (_list?.weightUnit ?? 'lb') ? null : unit;
            }),
          ),
          if (widget.canEdit) ...[
            const SizedBox(height: AppSpacing.lg),
            if (_changed)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                child: Text(
                  l10n.pplUnsaved,
                  key: const Key('ppl-unsaved'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.warn,
                  ),
                ),
              ),
            RequestPrimaryButton(
              key: const Key('ppl-save'),
              label: l10n.pplSave,
              busyLabel: l10n.pplSaving,
              busy: _busy == 'save',
              onTap: _save,
            ),
          ],
        ],
        _historySection(l10n, list, locale),
      ],
    );
  }

  Widget _historySection(
    AppLocalizations l10n,
    PackagePriceList list,
    String locale,
  ) {
    final entries = list.historyNewestFirst;
    String who(PriceListHistoryEntry e) {
      final name = e.byName.isEmpty ? '-' : e.byName;
      return e.byLaawol
          ? (e.byName.isEmpty ? 'Laawol' : l10n.pplHistoryLaawol(name))
          : name;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        RequestSectionTitle(l10n.pplHistoryTitle),
        if (entries.isEmpty)
          Text(
            l10n.pplHistoryNone,
            key: const Key('ppl-history-empty'),
            style: const TextStyle(fontSize: 13.5, color: AppColors.muted),
          ),
        for (var i = 0; i < entries.length; i++)
          Padding(
            key: ValueKey('ppl-history:$i'),
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  entries[i].isChecked
                      ? l10n.pplHistoryChecked(who(entries[i]))
                      : l10n.pplHistorySaved(who(entries[i])),
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                Text(
                  [
                    if (entries[i].atMs > 0)
                      displayDateTime(
                        DateTime.fromMillisecondsSinceEpoch(entries[i].atMs),
                        locale,
                      ),
                    if (entries[i].countries.isNotEmpty)
                      l10n.pplHistoryCountries(
                        entries[i].countries.map(_countryName).join(', '),
                      ),
                  ].join(' · '),
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AppColors.muted,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
