import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../l10n/app_localizations.dart';
import '../models/business_destination_option.dart';
import '../models/office_location.dart';
import '../models/structured_address.dart';
import '../services/barrel_shipment_service.dart';
import '../services/business_service.dart';
import '../services/freight_categories.dart';
import '../utils/freight_delivery.dart';
import '../utils/freight_payback.dart';
import '../services/service_ranking.dart';
import '../services/freight_shipment_service.dart';
import '../utils/freight_contents.dart';
import '../services/office_location_service.dart';
import '../utils/freight_localization.dart';
import '../utils/receiver_phone_rules.dart';
import 'freight_quote_request_screen.dart';
import '../widgets/box_item_editor.dart';
import '../widgets/business_reviews_sheet.dart';
import '../widgets/country_phone_field.dart';
import '../widgets/marketplace_transaction_disclosure.dart';
import '../widgets/office_location_picker.dart';
import '../widgets/rating_summary_badge.dart';
import '../widgets/recipient_name_field.dart';
import '../widgets/structured_address_fields.dart';
import '../widgets/guest_checkout_sheet.dart';
import '../services/guest_checkout_service.dart';

/// Customer screen to send a parcel/box by freight, priced by weight,
/// by air or sea. Search-first: find a business + destination, then book.
class SendFreightScreen extends StatefulWidget {
  const SendFreightScreen({
    super.key,
    this.quoteRequestId = '',
    this.agreedBusinessId = '',
    this.agreedAmountCents = 0,
    this.agreedBusinessName = '',
    this.agreedMode = '',
    this.agreedCoversLoss = false,
  });

  /// Set when this booking settles a price a business quoted. The server
  /// reads the agreed amount off that request, so nothing here decides money;
  /// these only carry the customer to the right business and let the screen
  /// say what was agreed - the deal card restates business, mode, cover and
  /// price, and the catalogue funnel stays out of the way.
  final String quoteRequestId;
  final String agreedBusinessId;
  final int agreedAmountCents;
  final String agreedBusinessName;

  /// 'air' or 'sea' as it was on the priced request - the booking opens on
  /// this mode instead of a default the customer never chose.
  final String agreedMode;
  final bool agreedCoversLoss;

  @override
  State<SendFreightScreen> createState() => _SendFreightScreenState();
}

class _SendFreightScreenState extends State<SendFreightScreen> {
  final _businessService = BusinessService();
  final _freightService = FreightShipmentService();
  // `suggestPickupAddresses` is one callable for every pickup address, not a
  // barrel-only one, so this reuses the existing client instead of adding a
  // second copy of the same call.
  final _addressSuggestionService = BarrelShipmentService();

  final _searchController = TextEditingController();
  final _senderController = TextEditingController();
  final _receiverController = TextEditingController();
  final _phoneController = TextEditingController();
  final _weightController = TextEditingController();
  // Street line only. The rest of the address lives in _pickupAddress; the
  // composed line is what reaches the pricing and checkout callables.
  final _pickupAddressController = TextEditingController();
  StructuredAddress _pickupAddress = StructuredAddress.empty;
  // Free text, one field. Conakry, Dakar and Bamako addresses are a
  // neighbourhood and a landmark rather than a house number on a named street,
  // so the structured US fields have nothing to put them in.
  final _receiverAddressController = TextEditingController();

  List<BusinessDestinationOption> _options = const [];
  BusinessDestinationOption? _selected;
  String _query = '';
  String _mode = 'sea';
  bool _loading = true;
  bool _loadFailed = false;
  bool _busy = false;
  bool _receiverPhoneIsWhatsappOnly = false;

  // The funnel's answers, taken BEFORE any business is shown - the same
  // country -> category -> item -> qualifying-businesses order as the web
  // console, so both clients walk the customer identically.
  String _funnelCountryId = '';
  String _funnelCategoryId = '';
  String _funnelItemId = '';

  /// The customer chose to pay after arrival. Only meaningful while the
  /// selected business offers it; reset on every business change.
  bool _payOnArrival = false;

  /// The receiver has it brought to their address instead of collecting it.
  /// Only meaningful while the selected business offers it; reset on every
  /// business change, like every other per-business choice on this screen.
  bool _destinationDelivery = false;

  /// Which quartier the parcel is going to, when the business prices them
  /// separately. The fee follows this, so it is reset with every other
  /// per-business choice.
  String _deliveryAreaId = '';

  /// What is in the parcel, as the funnel answered it. It is what the business
  /// charges by, and what its published table pays back by.
  String _categoryId = '';
  ServiceSort _sort = kDefaultServiceSort;

  // Freight home-pickup state for the selected business.
  bool _pickupOffered = false;
  bool _pickupRequested = false;
  DateTime? _pickupDateTime;
  double? _pickupFee;
  double? _pickupDistanceKm;
  bool _pickupQuoting = false;
  String? _pickupError;
  Timer? _pickupDebounce;
  StreamSubscription<List<BusinessDestinationOption>>? _optionsSub;
  // Which of the business's office locations to drop off at (when the
  // business has more than one and pickup isn't requested).
  String _officeLocationId = '';
  int _pickupQuoteId = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pickupDebounce?.cancel();
    _optionsSub?.cancel();
    _searchController.dispose();
    _senderController.dispose();
    _receiverController.dispose();
    _phoneController.dispose();
    _weightController.dispose();
    _boxOtherKgController.dispose();
    _pickupAddressController.dispose();
    _receiverAddressController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _loadFailed = false;
      });
    }
    // A subscription, not a one-shot read: a business switching freight or
    // pickup off must reach this screen without the customer restarting it.
    await _optionsSub?.cancel();
    _optionsSub = _businessService.activeDestinationOptions().listen(
      (all) {
        final options = freightEligibleOptions(all)
          ..sort((a, b) => a.businessName.compareTo(b.businessName));
        if (!mounted) return;
        setState(() {
          _options = options;
          _loading = false;
          _loadFailed = false;
          _refreshSelectionFrom(options);
          // An accepted price names its business; asking the customer to
          // find it again in the list would re-ask an answered question.
          if (_selected == null && widget.agreedBusinessId.isNotEmpty) {
            final agreed = options
                .where((o) => o.businessId == widget.agreedBusinessId)
                .toList();
            if (agreed.isNotEmpty) _select(agreed.first);
          }
        });
      },
      onError: (_) {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _loadFailed = true;
        });
      },
    );
  }

  /// Re-points the open selection at the freshly loaded option so a business
  /// that turned pickup off (or stopped serving the route) takes effect on a
  /// screen the customer is already looking at.
  void _refreshSelectionFrom(List<BusinessDestinationOption> options) {
    final selected = _selected;
    if (selected == null) return;
    final fresh = options
        .where((o) => o.id == selected.id)
        .cast<BusinessDestinationOption?>()
        .firstWhere((o) => o != null, orElse: () => null);
    if (fresh == null) {
      // This business no longer serves the route at all.
      _selected = null;
      _resetPickup();
      return;
    }
    _selected = fresh;
    if (!fresh.freightPickupAvailable && _pickupRequested) {
      _pickupRequested = false;
      _pickupFee = null;
      _pickupError = null;
    }
    _pickupOffered = fresh.freightPickupAvailable;
    // A business can withdraw destination delivery while this screen is open;
    // the address goes with it so a stale one cannot reach the callable.
    if (!fresh.freightDelivery.offered) _resetDestinationDelivery();
    // The category is the funnel's answer and survives a refresh verbatim -
    // it is what names the row the business priced and pays back by. Only a
    // flow with no funnel answer falls back to the default.
    if (_activeFunnelCategoryId.isEmpty &&
        freightCategoryLookup(fresh.freightCategories, _categoryId) == null) {
      _categoryId = defaultFreightCategoryId(fresh.freightCategories);
    }
  }

  void _resetDestinationDelivery() {
    _destinationDelivery = false;
    _deliveryAreaId = '';
    _receiverAddressController.clear();
  }

  /// The chip label for a sort. Declared here rather than in the ranking
  /// module so the wording stays with the screen that shows it.
  static String _sortLabel(AppLocalizations l10n, ServiceSort sort) =>
      switch (sort) {
        ServiceSort.cheapest => l10n.freightSortCheapest,
        ServiceSort.coverage => l10n.freightSortBestCover,
        ServiceSort.fastest => l10n.freightSortFastest,
        ServiceSort.rated => l10n.freightSortBestRated,
      };

  List<BusinessDestinationOption> get _countryOptions =>
      _funnelCountryId.isEmpty
      ? const <BusinessDestinationOption>[]
      : _options.where((o) => o.country.id == _funnelCountryId).toList();

  /// Every category anyone on the route sorts parcels into. None of them is a
  /// dead end: an item nobody has priced becomes a question the businesses
  /// answer, so there is nothing to filter out here.
  List<FreightCategory> get _funnelCategoryChoices {
    final seen = <String, FreightCategory>{};
    for (final o in _countryOptions) {
      for (final category in o.freightCategories) {
        seen.putIfAbsent(category.id, () => category);
      }
    }
    return seen.values.toList();
  }

  /// The stored selection, unless a data refresh withdrew it from the
  /// offered list - then it counts as unanswered rather than dangling.
  String get _activeFunnelCategoryId =>
      _funnelCategoryChoices.any((c) => c.id == _funnelCategoryId)
      ? _funnelCategoryId
      : '';

  List<FreightItemChoice> get _funnelItems {
    final categoryId = _activeFunnelCategoryId;
    return categoryId.isEmpty
        ? const <FreightItemChoice>[]
        : freightItemChoicesFor([
            for (final o in _countryOptions) o.freightPaybackTable,
          ], categoryId);
  }

  String get _activeFunnelItemId =>
      _funnelItems.any((i) => i.id == _funnelItemId) ? _funnelItemId : '';

  /// The funnel is answered only by an actual item choice. Every offered
  /// category has at least one - "Something else" stands in for catch-alls
  /// and legacy businesses - so there is no empty-items shortcut.
  bool get _funnelSatisfied =>
      _funnelCountryId.isNotEmpty && _activeFunnelItemId.isNotEmpty;

  List<BusinessDestinationOption> get _filtered {
    if (!_funnelSatisfied) return const <BusinessDestinationOption>[];
    final q = _query.trim().toLowerCase();
    final qualified = _countryOptions
        .where(
          (o) =>
              // The business whose price was accepted is qualified by that
              // acceptance - its catalogue may have no row for this item,
              // and the agreed number replaces the catalogue anyway.
              (_hasAgreedPrice && o.businessId == widget.agreedBusinessId) ||
              providerQualifiesForItem(
                o.freightPaybackTable,
                _activeFunnelCategoryId,
                _activeFunnelItemId,
              ),
        )
        .toList();
    final matches = q.isEmpty
        ? qualified
        : qualified
              .where(
                (o) =>
                    o.businessName.toLowerCase().contains(q) ||
                    o.country.name.toLowerCase().contains(q),
              )
              .toList();
    // Ranked on the parcel as described so far. At this step the customer has
    // not said what they are sending or how, so an empty mode judges each
    // business on whichever of air or sea it does best, and the weight stands
    // in at one kilo - enough to order the per-kg rates against each other.
    return sortServiceOptions(
      matches,
      service: 'freight',
      sort: _sort,
      weightKg: _weightKg > 0 ? _weightKg : 1,
      mode: '',
    );
  }

  List<String> _availableModes(BusinessDestinationOption? o) {
    if (o == null) return const [];
    return [
      if (o.country.freightAvailable('air')) 'air',
      if (o.country.freightAvailable('sea')) 'sea',
    ];
  }

  double get _weightKg => double.tryParse(_weightController.text.trim()) ?? 0;
  double get _ratePerKg => _selected?.country.freightRatePerKg(_mode) ?? 0;

  List<FreightCategory> get _categories =>
      _selected?.freightCategories ?? const <FreightCategory>[];

  FreightCategory? get _category =>
      freightCategoryLookup(_categories, _categoryId);

  /// How this business charges for the thing the funnel picked: one set
  /// price, the scale, or nothing at all. Same resolution the callable prices
  /// with, so the figure on the button is the figure on the card statement.
  FreightItemPricing get _itemPricing => freightItemPricing(
    table: _selected?.freightPaybackTable,
    categoryId: _categoryId,
    itemId: _submittedItemId ?? '',
  );

  /// Whether this business has put a number on this item at all. When it has
  /// not, the customer asks it for one instead of being shown a guess.
  /// A price already agreed with a business is a price, even when the
  /// pricing table still has no number for the parcel - asking again would
  /// send the customer round the loop they just came out of.
  bool get _hasAgreedPrice => widget.quoteRequestId.trim().isNotEmpty;

  /// The rest of the box: more set-price items from THIS business, plus one
  /// weighed line. Reset when the business changes - the box was priced
  /// against the previous business's list.
  List<ContentsItem> _extraItems = const [];
  final _boxOtherKgController = TextEditingController();

  /// Every item this business sells at a set price, flattened for a picker.
  List<({String categoryId, String itemId, String label, int priceCents})>
  get _businessFlatItems {
    final table = _selected?.freightPaybackTable;
    if (table == null) return const [];
    final rows =
        <({String categoryId, String itemId, String label, int priceCents})>[];
    for (final entry in table.entries) {
      final items = entry.value is Map ? entry.value['items'] : null;
      if (items is! List) continue;
      for (final row in items) {
        if (row is! Map) continue;
        if ((row['pricingMode'] ?? '') != 'flat') continue;
        final price = row['flatPrice'];
        final priceCents = price is num ? (price * 100).round() : 0;
        if (priceCents <= 0) continue;
        rows.add((
          categoryId: entry.key,
          itemId: (row['id'] ?? '').toString(),
          label: (row['label'] ?? row['id'] ?? '').toString(),
          priceCents: priceCents,
        ));
      }
    }
    return rows;
  }

  double get _boxOtherKg =>
      double.tryParse(_boxOtherKgController.text.trim()) ?? 0;

  int _priceCentsFor(ContentsItem item) {
    for (final row in _businessFlatItems) {
      if (row.categoryId == item.categoryId && row.itemId == item.itemId) {
        return row.priceCents;
      }
    }
    return 0;
  }

  /// This business's set-price list in one sheet; tapping an item already
  /// in the box counts it up instead of listing it twice.
  Future<void> _addExtraItem() async {
    final l10n = AppLocalizations.of(context)!;
    final flatItems = _businessFlatItems;
    final sections = <BoxPickerSection>[];
    for (final row in flatItems) {
      final index = sections.indexWhere(
        (section) => section.categoryId == row.categoryId,
      );
      final entry = (
        itemId: row.itemId,
        label: row.label,
        priceCents: (row.priceCents as int?),
      );
      if (index >= 0) {
        sections[index] = BoxPickerSection(
          categoryId: sections[index].categoryId,
          label: sections[index].label,
          items: [...sections[index].items, entry],
        );
      } else {
        sections.add(
          BoxPickerSection(
            categoryId: row.categoryId,
            label: freightCategoryLabelForId(l10n, row.categoryId),
            items: [entry],
          ),
        );
      }
    }
    final picked = await showBoxItemPicker(context, sections: sections);
    if (picked == null || !mounted) return;
    setState(() {
      final index = _extraItems.indexWhere(
        (row) =>
            row.categoryId == picked.categoryId && row.itemId == picked.itemId,
      );
      if (index >= 0) {
        final bumped = _extraItems[index].quantity + 1;
        if (bumped <= maxItemQuantity) {
          _extraItems = [..._extraItems]
            ..[index] = _extraItems[index].copyWith(quantity: bumped);
        }
      } else {
        _extraItems = [..._extraItems, picked];
      }
    });
  }

  FreightContents get _boxContents {
    // One line per item: the funnel's own item and a matching extra row
    // merge, so the business reads "4 x iPhone", never "1 x, 3 x".
    final merged = <ContentsItem>[
      if (_setPrice && _itemPricing.priced)
        ContentsItem(
          categoryId: _categoryId,
          itemId: _submittedItemId ?? '',
          label: _primaryItemLabel,
        ),
    ];
    for (final item in _extraItems) {
      final index = merged.indexWhere(
        (row) =>
            row.itemId.isNotEmpty &&
            row.categoryId == item.categoryId &&
            row.itemId == item.itemId,
      );
      if (index >= 0) {
        final total = merged[index].quantity + item.quantity;
        merged[index] = merged[index].copyWith(
          quantity: total > maxItemQuantity ? maxItemQuantity : total,
        );
      } else {
        merged.add(item);
      }
    }
    return FreightContents(
      items: merged,
      otherGoodsKg: _setPrice ? (_boxOtherKg > 0 ? _boxOtherKg : 0) : _weightKg,
      otherCategoryId: _setPrice ? 'general' : _categoryId,
    );
  }

  String get _primaryItemLabel {
    final wanted = _submittedItemId ?? '';
    for (final row in _businessFlatItems) {
      if (row.itemId == wanted && row.categoryId == _categoryId) {
        return row.label;
      }
    }
    return _category?.label ?? 'This item';
  }

  /// The single-item flow IS a manifest of one; the builder takes over only
  /// once the box holds more than the funnel asked about.
  bool get _manifestActive =>
      !_hasAgreedPrice &&
      _itemPricing.priced &&
      (_extraItems.isNotEmpty || (_setPrice && _boxOtherKg > 0));

  ContentsPricing? get _manifestPricing => _manifestActive
      ? priceContentsForBusiness(
          table: _selected?.freightPaybackTable,
          ratePerKgCents: (_ratePerKg * 100).round(),
          contents: _boxContents,
        )
      : null;

  bool get _itemPriced => _hasAgreedPrice || _itemPricing.priced;

  /// A known object, priced once by the business. Nothing here is weighed.
  bool get _setPrice => _itemPricing.isFlat;

  double get _price {
    // The price the customer ACCEPTED wins over everything the catalogue
    // says. The server charges the agreed amount off the request either
    // way; showing the catalogue's number here once quoted $25 on screen
    // for a booking the card was about to be charged $100 for.
    if (_hasAgreedPrice && widget.agreedAmountCents > 0) {
      return widget.agreedAmountCents / 100;
    }
    final manifest = _manifestPricing;
    if (manifest != null) {
      return manifest.ok ? manifest.estimateCents / 100 : 0;
    }
    return !_itemPriced
        ? 0
        : _setPrice
        ? _itemPricing.flatPrice
        : freightShippingFee(weightKg: _weightKg, ratePerKg: _ratePerKg);
  }

  /// The business publishes the items it carries; the customer only says
  /// which one this is. Mirrors the web console exactly - see freight_payback.
  bool get _usesItemPricing =>
      (_selected?.freightPaybackTable?.isNotEmpty ?? false);

  /// The item as the callable takes it: null for a business that publishes no
  /// table at all, and empty for the category catch-all the funnel offers as
  /// "Something else".
  String? get _submittedItemId => _usesItemPricing
      ? (_activeFunnelItemId == otherItemId ? '' : _activeFunnelItemId)
      : null;

  /// The choice only survives while the chosen business actually offers it -
  /// a business switch submits pay-now, whatever the toggle said before.
  bool get _payOnArrivalChosen =>
      (_selected?.freightPayOnArrival ?? false) && _payOnArrival;

  FreightDeliveryPolicy get _deliveryPolicy =>
      _selected?.freightDelivery ??
      const FreightDeliveryPolicy(
        offered: false,
        areas: [],
        fee: 0,
        feeCents: 0,
      );

  /// Same rule as pay-on-arrival: a business that does not deliver gets a
  /// booking with no delivery on it, whatever the radio said before the swap.
  bool get _deliveryChosen => _deliveryPolicy.offered && _destinationDelivery;

  String get _receiverAddress => _receiverAddressController.text.trim();

  double get _appliedPickupFee => _pickupRequested ? (_pickupFee ?? 0) : 0;

  /// What this delivery costs: the quartier's own price where the business
  /// lists them, or its single price for the whole country where it does not.
  double get _appliedDeliveryFee {
    if (!_deliveryChosen) return 0;
    if (!_deliveryPolicy.pricesByArea) return _deliveryPolicy.fee;
    for (final area in _deliveryPolicy.areas) {
      if (area.id == _deliveryAreaId) return area.fee;
    }
    return 0;
  }

  /// Cover is not a line here: the business already priced the risk into what
  /// it charges to carry this item.
  double get _totalPrice => _price + _appliedPickupFee + _appliedDeliveryFee;

  /// Pickup is blocking the order only when it's requested but not yet resolved
  /// (still quoting, errored, or missing required details).
  bool get _pickupBlocksSubmit {
    if (!_pickupRequested) return false;
    if (_pickupQuoting || _pickupError != null || _pickupFee == null) {
      return true;
    }
    if (_pickupDateTime == null) return true;
    if (_pickupAddress.composeLine().isEmpty) return true;
    return false;
  }

  /// An address is the whole point of choosing delivery, so an incomplete one
  /// holds the order here rather than being refused at the callable.
  bool get _deliveryBlocksSubmit => !deliveryChoiceIsComplete(
    wantsDelivery: _deliveryChosen,
    receiverAddress: _receiverAddress,
    policy: _deliveryPolicy,
    areaId: _deliveryAreaId,
  );

  void _select(BusinessDestinationOption o) {
    setState(() {
      _selected = o;
      _receiverPhoneIsWhatsappOnly = false;
      _payOnArrival = false;
      _extraItems = const [];
      _boxOtherKgController.clear();
      final modes = _availableModes(o);
      // An accepted price was quoted for one mode; opening the booking on
      // any other would restate the deal wrongly.
      _mode = _hasAgreedPrice && modes.contains(widget.agreedMode)
          ? widget.agreedMode
          : modes.contains(_mode)
          ? _mode
          : (modes.isNotEmpty ? modes.first : 'sea');
      // The funnel already answered what is being sent, and the server
      // resolves both the price and the cover answer from the submitted
      // category. Substituting the business's default here moved a listed
      // item under the wrong category and got the booking refused at payment
      // - the funnel's answer travels verbatim, exactly as on web.
      _categoryId = _activeFunnelCategoryId.isNotEmpty
          ? _activeFunnelCategoryId
          : defaultFreightCategoryId(o.freightCategories);
      _resetDestinationDelivery();
      _resetPickup();
      // Pickup availability + model are resolved server-side and travel with
      // the option, so no extra (rule-blocked) business read is needed here.
      _pickupOffered = o.freightPickupAvailable;
    });
  }

  void _resetPickup() {
    _pickupDebounce?.cancel();
    _pickupQuoteId++;
    _pickupOffered = false;
    _pickupRequested = false;
    _pickupDateTime = null;
    _pickupFee = null;
    _pickupDistanceKm = null;
    _pickupQuoting = false;
    _pickupError = null;
    _pickupAddressController.clear();
    _pickupAddress = StructuredAddress.empty;
    _officeLocationId = '';
  }

  void _schedulePickupQuote() {
    _pickupDebounce?.cancel();
    final address = _pickupAddress.composeLine();
    if (address.isEmpty) {
      setState(() {
        _pickupFee = null;
        _pickupDistanceKm = null;
        _pickupQuoting = false;
        _pickupError = null;
      });
      return;
    }
    setState(() {
      _pickupQuoting = true;
      _pickupError = null;
    });
    _pickupDebounce = Timer(
      const Duration(milliseconds: 700),
      _requestPickupQuote,
    );
  }

  Future<void> _requestPickupQuote() async {
    final option = _selected;
    if (option == null) return;
    final l10n = AppLocalizations.of(context)!;
    final quoteId = ++_pickupQuoteId;
    try {
      // The server derives the borough from the geocoded address; the client
      // never chooses it (whoever supplies the borough chooses the price).
      final quote = await _freightService.quoteFreightPickup(
        businessId: option.businessId,
        pickupAddress: _pickupAddress.composeLine(),
      );
      if (!mounted || quoteId != _pickupQuoteId) return;
      setState(() {
        _pickupFee = quote.fee;
        _pickupDistanceKm = quote.distanceKm;
        _pickupQuoting = false;
        _pickupError = null;
      });
    } catch (error) {
      if (!mounted || quoteId != _pickupQuoteId) return;
      setState(() {
        _pickupQuoting = false;
        _pickupFee = null;
        _pickupDistanceKm = null;
        _pickupError = _pickupErrorMessage(error, l10n);
      });
    }
  }

  String _pickupErrorMessage(Object error, AppLocalizations l10n) {
    final details = error is FirebaseFunctionsException && error.details is Map
        ? Map<String, dynamic>.from(error.details as Map)
        : const <String, dynamic>{};
    final reason = details['reason'];
    if (reason == 'freight_pickup_unavailable') {
      return l10n.freightPickupUnavailableCustomer;
    }
    if (reason == 'freight_pickup_out_of_range' ||
        reason == 'freight_pickup_out_of_area') {
      return l10n.freightPickupOutOfRangeCustomer;
    }
    return l10n.freightPickupQuoteFailed;
  }

  Future<void> _pickPickupDateTime() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _pickupDateTime ?? now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 60)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(
        _pickupDateTime ?? now.add(const Duration(hours: 1)),
      ),
    );
    if (time == null || !mounted) return;
    setState(() {
      _pickupDateTime = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      );
    });
  }

  /// Set from the first tap until the booking flow ends. _busy only goes up
  /// after the confirmation, so the office lookup and the sheet before it
  /// were a window where a second tap started a second booking and charge.
  bool _submitInFlight = false;

  Future<void> _submit() async {
    if (_submitInFlight || _busy) return;
    _submitInFlight = true;
    try {
      await _submitOnce();
    } finally {
      _submitInFlight = false;
    }
  }

  Future<void> _submitOnce() async {
    final l10n = AppLocalizations.of(context)!;
    // A returning guest still has their anonymous session but not the
    // details that went with it, so "signed in" is not the same as "we can
    // reach them".
    if (FirebaseAuth.instance.currentUser == null ||
        guestCheckout.needsContact) {
      // A guest books from here without leaving the screen; anyone who would
      // rather use an account still goes to the sign-in route.
      final continued = await showGuestCheckoutSheet(
        context,
        onUseAccount: () => Navigator.pushNamed(context, '/login'),
        initialName: _senderController.text,
      );
      if (!continued || !mounted) return;
    }
    final option = _selected;
    if (option == null) return;
    // A price nobody set cannot be charged. The button is already hidden for
    // this; the callable would refuse it too.
    if (!_itemPriced) return;
    if (_senderController.text.trim().isEmpty ||
        _receiverController.text.trim().isEmpty) {
      _snack(l10n.fillSenderReceiverPhone);
      return;
    }
    final phoneError = ReceiverPhoneRules.validate(
      value: _phoneController.text,
      destination: option.country,
      allowDifferentCountry: _receiverPhoneIsWhatsappOnly,
      requiredMessage: l10n.pleaseEnterReceiverPhone,
      invalidPhoneMessage: l10n.invalidPhoneWithCountryCode,
      invalidInternationalPhoneMessage: l10n.invalidInternationalPhone,
      whatsAppCountryCodeMessage: l10n.whatsAppDifferentCountryRequiresCode,
      destinationMismatchMessage: l10n.receiverPhoneMustMatchDestination,
    );
    if (phoneError != null) {
      _snack(phoneError);
      return;
    }
    // Only a parcel the business charges by the kilo has a weight to give.
    // An agreed price is whole: the server freezes it flat and never weighs
    // this parcel, so demanding a weight here blocked the booking on a
    // number nothing would ever be charged against.
    if (!_setPrice && !_hasAgreedPrice && _weightKg <= 0) {
      _snack(l10n.enterParcelWeightKg);
      return;
    }
    if (_deliveryBlocksSubmit) {
      _snack(
        _receiverAddress.length > maxReceiverAddressLength
            ? l10n.freightReceiverAddressTooLong
            : l10n.freightReceiverAddressRequired,
      );
      return;
    }
    if (_pickupRequested) {
      if (_pickupAddress.composeLine().isEmpty) {
        _snack(l10n.freightPickupEnterDetailsForFee);
        return;
      }
      if (_pickupDateTime == null) {
        _snack(l10n.freightPickupSelectDateTime);
        return;
      }
      if (_pickupQuoting || _pickupFee == null || _pickupError != null) {
        _snack(_pickupError ?? l10n.freightPickupQuoteFailed);
        return;
      }
    } else {
      // OfficeLocationPicker auto-selects the first location via a
      // post-frame callback once its stream first resolves, so
      // _officeLocationId can still be empty here if the user reaches "Pay
      // estimate" before that callback runs (e.g. a business with multiple
      // locations on a slow connection) - the server then rejects the
      // request for lacking a chosen location. Resolve it directly instead
      // of relying on that timing.
      final locations = await OfficeLocationService()
          .activeLocations(option.businessId)
          .first;
      if (!mounted) return;
      _officeLocationId = OfficeLocation.resolveSelectedId(
        locations,
        _officeLocationId,
      );
    }
    final marketplaceAcceptance = await confirmMarketplaceTransaction(
      context,
      providerNames: option.businessName,
      transactionSummary: l10n.sendFreight,
      // Pay-on-arrival saves a card instead of charging one, so the hold
      // notice and the weight-adjustment auto-charge copy would both be
      // describing a payment that is not happening today.
      additionalBody: _payOnArrivalChosen
          ? l10n.payOnArrivalExplainer(option.businessName)
          : l10n.freightAutoChargeDisclosureBody,
      showHoldNotice: !_payOnArrivalChosen,
    );
    if (marketplaceAcceptance == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final shipment = await _freightService.payForFreight(
        senderName: _senderController.text.trim(),
        receiverName: _receiverController.text.trim(),
        receiverPhone: _phoneController.text.trim(),
        destinationCountryId: option.country.id,
        businessId: option.businessId,
        quoteRequestId: widget.quoteRequestId,
        mode: _mode,
        weightKg: _setPrice ? 0 : _weightKg,
        itemCategoryId: _categoryId,
        itemId: _submittedItemId,
        destinationDelivery: _deliveryChosen,
        deliveryAreaId: _deliveryChosen ? _deliveryAreaId : null,
        receiverAddress: _deliveryChosen ? _receiverAddress : null,
        pickupRequested: _pickupRequested,
        pickupAddress: _pickupRequested ? _pickupAddress.composeLine() : null,
        pickupDateTime: _pickupRequested
            ? _pickupDateTime!.toUtc().toIso8601String()
            : null,
        officeLocationId: _pickupRequested ? null : _officeLocationId,
        paymentTiming: _payOnArrivalChosen ? 'arrival' : null,
        marketplaceAcceptance: marketplaceAcceptance,
        contents: _manifestActive ? _boxContents : null,
      );
      if (!mounted) return;
      final code = shipment['trackingCode']?.toString() ?? '';
      final messenger = ScaffoldMessenger.of(context);
      Navigator.pop(context);
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.freightEstimatePaidTracking(code))),
      );
    } catch (error) {
      if (!mounted) return;
      final details =
          error is FirebaseFunctionsException && error.details is Map
          ? Map<String, dynamic>.from(error.details as Map)
          : const <String, dynamic>{};
      final message = details['reason'] == 'invalid_freight_mode'
          ? l10n.invalidFreightMode
          // The server refuses in its own words, because only it has read the
          // live business document ("This business does not deliver to the
          // receiver's address"). Replacing that with a generic failure would
          // leave the customer changing random fields.
          : _serverRefusal(error) ?? l10n.freightBookingFailed;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// The server's own sentence when it turned the booking down on the terms it
  /// alone can check, or null when this failure was about something else. Shown
  /// verbatim: a paraphrase would risk contradicting the one party that read
  /// the live business document.
  String? _serverRefusal(Object error) {
    if (error is! FirebaseFunctionsException) return null;
    if (error.code != 'failed-precondition') return null;
    final message = (error.message ?? '').trim();
    return message.isEmpty ? null : message;
  }

  /// Air, sea, or both - whichever the businesses on this route offer between
  /// them. A request has to name one, and offering a mode nobody flies is how
  /// a customer waits a week for an answer that was never coming.
  List<String> get _routeModes {
    final modes = <String>[];
    for (final o in _countryOptions) {
      if (o.country.freightAvailable('air') && !modes.contains('air')) {
        modes.add('air');
      }
      if (o.country.freightAvailable('sea') && !modes.contains('sea')) {
        modes.add('sea');
      }
    }
    return modes;
  }

  /// What the funnel called the thing, so the businesses answering see the
  /// parcel the customer was looking at. Empty for the catch-all, which names
  /// nothing in particular.
  String get _funnelItemLabel {
    final id = _activeFunnelItemId;
    if (id.isEmpty || id == otherItemId) return '';
    for (final item in _funnelItems) {
      if (item.id == id) return item.label;
    }
    return '';
  }

  /// Hands the parcel to the businesses on the route to price themselves.
  Future<void> _askForPrice() async {
    // A returning guest still has their anonymous session but not the
    // details that went with it, so "signed in" is not the same as "we can
    // reach them".
    if (FirebaseAuth.instance.currentUser == null ||
        guestCheckout.needsContact) {
      final continued = await showGuestCheckoutSheet(
        context,
        onUseAccount: () => Navigator.pushNamed(context, '/login'),
      );
      if (!continued || !mounted) return;
    }
    final options = _countryOptions;
    final country =
        _selected?.country ?? (options.isEmpty ? null : options.first.country);
    if (country == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => FreightQuoteRequestScreen(
          destinationCountryId: country.id,
          destinationCountryName: country.name,
          availableModes: _selected != null
              ? _availableModes(_selected)
              : _routeModes,
          itemCategoryId: _activeFunnelCategoryId,
          itemLabel: _funnelItemLabel,
        ),
      ),
    );
  }

  /// Said wherever a price would otherwise be: this business, or nobody on
  /// this route, has quoted the thing the customer picked.
  Widget _askForPriceCard(
    ThemeData theme,
    AppLocalizations l10n, {
    required String message,
  }) {
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(
                  Icons.price_change_outlined,
                  size: 18,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.freightNoPriceForItemTitle,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              message,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.hintColor,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: _busy ? null : _askForPrice,
              icon: const Icon(Icons.forum_outlined),
              label: Text(l10n.freightAskForPriceCta),
            ),
          ],
        ),
      ),
    );
  }

  void _snack(String m) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.sendFreight)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _loadFailed
          ? _loadErrorState(theme)
          : _options.isEmpty
          ? _emptyState(theme)
          : (_selected == null ? _searchList(theme) : _bookingForm(theme)),
    );
  }

  Widget _loadErrorState(ThemeData theme) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off_outlined, size: 56, color: theme.hintColor),
            const SizedBox(height: 14),
            Text(
              l10n.couldNotLoadFreightOptions,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: _load,
              icon: const Icon(Icons.refresh),
              label: Text(l10n.retry),
            ),
          ],
        ),
      ),
    );
  }

  Widget _emptyState(ThemeData theme) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.inventory_2_outlined, size: 56, color: theme.hintColor),
            const SizedBox(height: 14),
            Text(
              l10n.noFreightBusinessesYet,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 6),
            Text(
              l10n.noFreightBusinessesSubtitle,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.hintColor,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }

  // ---- Step 1: the funnel - country, category, item - then businesses ----
  Widget _funnelDropdowns(ThemeData theme, AppLocalizations l10n) {
    final countries = <String, String>{};
    for (final o in _options) {
      countries.putIfAbsent(o.country.id, () => o.country.name);
    }
    final categories = _funnelCategoryChoices;
    final items = _funnelItems;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DropdownButtonFormField<String>(
            initialValue: _funnelCountryId.isEmpty ? null : _funnelCountryId,
            decoration: InputDecoration(labelText: l10n.destinationCountry),
            items: [
              for (final entry in countries.entries)
                DropdownMenuItem(value: entry.key, child: Text(entry.value)),
            ],
            onChanged: (value) => setState(() {
              _funnelCountryId = value ?? '';
              _funnelCategoryId = '';
              _funnelItemId = '';
            }),
          ),
          if (_funnelCountryId.isNotEmpty && categories.isNotEmpty) ...[
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              initialValue: _activeFunnelCategoryId.isEmpty
                  ? null
                  : _activeFunnelCategoryId,
              decoration: InputDecoration(
                labelText: l10n.freightCategoryQuestion,
              ),
              items: [
                for (final category in categories)
                  DropdownMenuItem(
                    value: category.id,
                    child: Text(freightCategoryLabel(l10n, category)),
                  ),
              ],
              onChanged: (value) => setState(() {
                _funnelCategoryId = value ?? '';
                _funnelItemId = '';
              }),
            ),
          ],
          if (_activeFunnelCategoryId.isNotEmpty && items.isNotEmpty) ...[
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              initialValue: _activeFunnelItemId.isEmpty
                  ? null
                  : _activeFunnelItemId,
              decoration: InputDecoration(labelText: l10n.whatIsTheItem),
              items: [
                for (final item in items)
                  DropdownMenuItem(
                    value: item.id,
                    child: Text(
                      item.id == otherItemId
                          ? l10n.somethingElseInCategory
                          : item.label,
                    ),
                  ),
              ],
              onChanged: (value) => setState(() => _funnelItemId = value ?? ''),
            ),
          ],
          // Nobody has a price for this, which is a question rather than a
          // refusal: the businesses on the route answer it themselves.
          if (_funnelSatisfied && _filtered.isEmpty && _query.isEmpty) ...[
            const SizedBox(height: 14),
            _askForPriceCard(
              theme,
              l10n,
              message: l10n.freightNoBusinessPricedItem(
                _countryOptions.isEmpty
                    ? ''
                    : _countryOptions.first.country.name,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _searchList(ThemeData theme) {
    final l10n = AppLocalizations.of(context)!;
    final results = _filtered;
    return Column(
      children: [
        _funnelDropdowns(theme, l10n),
        // The search box exists to narrow a list. With no businesses and no
        // query there is nothing to narrow - showing it under the dead-end
        // note would pair two empty-states on one screen.
        if (!_funnelSatisfied || (results.isEmpty && _query.isEmpty))
          const Expanded(child: SizedBox.shrink())
        else ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
            child: TextField(
              controller: _searchController,
              onChanged: (v) => setState(() => _query = v),
              decoration: InputDecoration(
                hintText: l10n.searchBusinessOrCountry,
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.clear),
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _query = '');
                        },
                      ),
              ),
            ),
          ),
          // Only worth offering once there is genuinely something to order. A
          // sort control over one result advertises a choice that does not
          // exist.
          if (shouldOfferServiceSort(results, 'freight'))
            Align(
              alignment: Alignment.centerLeft,
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Row(
                  children: [
                    for (final entry in <(ServiceSort, String)>[
                      for (final sort in sortsForService('freight'))
                        (sort, _sortLabel(l10n, sort)),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(entry.$2),
                          selected: _sort == entry.$1,
                          onSelected: (_) => setState(() => _sort = entry.$1),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          Expanded(
            child: results.isEmpty
                ? Center(
                    child: Text(
                      l10n.noMatchFor(_query),
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.hintColor,
                      ),
                    ),
                  )
                : ListView.separated(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                    itemCount: results.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (context, i) => _optionCard(theme, results[i]),
                  ),
          ),
        ],
      ],
    );
  }

  Widget _optionCard(ThemeData theme, BusinessDestinationOption o) {
    final l10n = AppLocalizations.of(context)!;
    final air = o.country.freightAvailable('air');
    final sea = o.country.freightAvailable('sea');
    final airDepartureDays = _localizedDepartureDays(
      l10n,
      o.country.freightAirDepartureDays,
    );
    final seaDepartureDays = _localizedDepartureDays(
      l10n,
      o.country.freightSeaDepartureDays,
    );
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => _select(o),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Text(o.country.flagEmoji, style: const TextStyle(fontSize: 28)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      o.businessName,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (o.reviewCount > 0) ...[
                      const SizedBox(height: 2),
                      RatingSummaryBadge(
                        average: o.reviewAverage,
                        count: o.reviewCount,
                        onTap: () => showBusinessReviewsSheet(
                          context,
                          businessId: o.businessId,
                          businessName: o.businessName,
                        ),
                      ),
                    ],
                    const SizedBox(height: 2),
                    Text(
                      l10n.toDestination(o.country.name),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.hintColor,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        if (air)
                          _ratePill(
                            theme,
                            Icons.flight_takeoff,
                            l10n.airRatePerKg(
                              '\$${o.country.freightAirPricePerKg.toStringAsFixed(2)}',
                            ),
                          ),
                        if (sea)
                          _ratePill(
                            theme,
                            Icons.directions_boat,
                            l10n.seaRatePerKg(
                              '\$${o.country.freightSeaPricePerKg.toStringAsFixed(2)}',
                            ),
                          ),
                        // Before the business is chosen, not after: a customer
                        // should be able to pick partly on whether anyone
                        // stands behind the parcel, and the business that does
                        // not has to say so while it can still be avoided.
                        if (o.freightCoverage != null) _coveragePill(theme, o),
                        _ratePill(
                          theme,
                          Icons.verified_outlined,
                          l10n.approvedBusiness,
                        ),
                        if (air &&
                            o.country.hasDeliveryEstimateFor('freightAir'))
                          _ratePill(
                            theme,
                            Icons.schedule_outlined,
                            l10n.freightAirDeliveryEstimateDays(
                              o.country.freightAirDeliveryEstimateMinDays!,
                              o.country.freightAirDeliveryEstimateMaxDays!,
                            ),
                          ),
                        if (sea &&
                            o.country.hasDeliveryEstimateFor('freightSea'))
                          _ratePill(
                            theme,
                            Icons.schedule_outlined,
                            l10n.freightSeaDeliveryEstimateDays(
                              o.country.freightSeaDeliveryEstimateMinDays!,
                              o.country.freightSeaDeliveryEstimateMaxDays!,
                            ),
                          ),
                        if (air && airDepartureDays.isNotEmpty)
                          _ratePill(
                            theme,
                            Icons.flight_takeoff_outlined,
                            l10n.regularDepartureDays(airDepartureDays),
                          ),
                        if (sea && seaDepartureDays.isNotEmpty)
                          _ratePill(
                            theme,
                            Icons.directions_boat_outlined,
                            l10n.regularDepartureDays(seaDepartureDays),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: theme.hintColor),
            ],
          ),
        ),
      ),
    );
  }

  String _localizedDepartureDays(AppLocalizations l10n, List<String> days) {
    String label(String day) => switch (day) {
      'monday' => l10n.mondayShort,
      'tuesday' => l10n.tuesdayShort,
      'wednesday' => l10n.wednesdayShort,
      'thursday' => l10n.thursdayShort,
      'friday' => l10n.fridayShort,
      'saturday' => l10n.saturdayShort,
      'sunday' => l10n.sundayShort,
      _ => day,
    };
    return days.map(label).join(', ');
  }

  Widget _ratePill(
    ThemeData theme,
    IconData icon,
    String label, {
    Color? background,
    Color? foreground,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background ?? theme.colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: foreground),
          const SizedBox(width: 6),
          Text(
            label,
            style: theme.textTheme.labelMedium?.copyWith(color: foreground),
          ),
        ],
      ),
    );
  }

  /// "Covers loss" against "No coverage", on the card the customer chooses
  /// from.
  Widget _coveragePill(ThemeData theme, BusinessDestinationOption o) {
    final l10n = AppLocalizations.of(context)!;
    final covers = o.freightCoverage?.coversLoss == true;
    return _ratePill(
      theme,
      covers ? Icons.shield_outlined : Icons.gpp_maybe_outlined,
      freightCoverageSummaryText(l10n, o.freightCoverage),
      background: covers
          ? theme.colorScheme.primaryContainer
          : theme.colorScheme.surfaceContainerHighest,
      foreground: covers
          ? theme.colorScheme.onPrimaryContainer
          : theme.hintColor,
    );
  }

  Widget _pickupSection(ThemeData theme, AppLocalizations l10n) {
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _pickupRequested,
              onChanged: _busy
                  ? null
                  : (value) {
                      setState(() => _pickupRequested = value);
                      if (value) _schedulePickupQuote();
                    },
              title: Text(
                l10n.freightPickupCustomerToggle,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              secondary: const Icon(Icons.home_outlined),
            ),
            if (_pickupRequested) ...[
              StructuredAddressFields(
                controller: _pickupAddressController,
                value: _pickupAddress,
                enabled: !_busy,
                streetLabel: l10n.freightPickupAddressLabel,
                fetchSuggestions: _addressSuggestionService.addressSuggestions,
                searchAddresses: _addressSuggestionService.searchAddresses,
                addressDetails: _addressSuggestionService.addressDetails,
                onChanged: (address, _) {
                  setState(() => _pickupAddress = address);
                  _schedulePickupQuote();
                },
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _busy ? null : _pickPickupDateTime,
                icon: const Icon(Icons.event_outlined),
                label: Text(
                  _pickupDateTime == null
                      ? l10n.freightPickupChooseDateTime
                      : DateFormat(
                          'EEE, MMM d • h:mm a',
                        ).format(_pickupDateTime!),
                ),
              ),
              const SizedBox(height: 10),
              _pickupFeeStatus(theme, l10n),
            ] else if (_selected != null) ...[
              const SizedBox(height: 12),
              OfficeLocationPicker(
                businessId: _selected!.businessId,
                fallbackAddress: _selected!.businessAddress ?? '',
                selectedLocationId: _officeLocationId,
                onChanged: (value) => setState(() => _officeLocationId = value),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _pickupFeeStatus(ThemeData theme, AppLocalizations l10n) {
    if (_pickupQuoting) {
      return Row(
        children: [
          const SizedBox(
            width: 14,
            height: 14,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
          const SizedBox(width: 8),
          Text(l10n.freightPickupCalculating, style: theme.textTheme.bodySmall),
        ],
      );
    }
    if (_pickupError != null) {
      return Text(
        _pickupError!,
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.error,
          fontWeight: FontWeight.w600,
        ),
      );
    }
    if (_pickupFee != null) {
      final feeLabel = _pickupFee == 0
          ? l10n.freightPickupFreeLabel
          : '\$${_pickupFee!.toStringAsFixed(2)}';
      final distance = _pickupDistanceKm;
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              distance != null
                  ? l10n.freightPickupDistanceAway(distance.toStringAsFixed(1))
                  : l10n.freightPickupFeeLabel,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.hintColor,
              ),
            ),
          ),
          Text(
            feeLabel,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      );
    }
    return Text(
      l10n.freightPickupEnterDetailsForFee,
      style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
    );
  }

  /// What is in the parcel, as the funnel already answered it. The question
  /// is asked exactly once - re-asking here let the customer switch to a
  /// category no business on the route takes, contradicting the item they
  /// picked. This card only states the price effect of their answer.
  Widget _categorySection(ThemeData theme, AppLocalizations l10n) {
    final selected = _category;
    if (selected == null) return const SizedBox.shrink();
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.inventory_2_outlined,
                  size: 18,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    freightCategoryLabel(l10n, selected),
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            if (freightCategoryHint(l10n, selected).isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                freightCategoryHint(l10n, selected),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.hintColor,
                ),
              ),
            ],
            // A set price is stated on its own card, in dollars. Quoting a
            // per-kg rate alongside it would offer the customer two prices
            // for one parcel and let them pick the wrong one - and an item
            // this business has not quoted has no rate to state at all.
            if (!_setPrice && _itemPriced) ...[
              const SizedBox(height: 4),
              Text(
                l10n.pricePerKg('\$${_ratePerKg.toStringAsFixed(2)}'),
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: theme.colorScheme.primary,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// What a known object costs: one price the business published for this
  /// item, and what that price covers by weight.
  Widget _boxBuilderSection(ThemeData theme, AppLocalizations l10n) {
    final flatItems = _businessFlatItems;
    final manifest = _manifestPricing;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l10n.freightWhatElseInBox, style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        for (var index = 0; index < _extraItems.length; index++)
          BoxItemTile(
            key: ValueKey(
              'extra-${_extraItems[index].categoryId}-'
              '${_extraItems[index].itemId}',
            ),
            label: _extraItems[index].label,
            subtitle: l10n.freightPriceEach(
              '\$${(_priceCentsFor(_extraItems[index]) / 100).toStringAsFixed(2)}',
            ),
            quantity: _extraItems[index].quantity,
            enabled: !_busy,
            onQuantity: (quantity) => setState(() {
              _extraItems = quantity <= 0
                  ? ([..._extraItems]..removeAt(index))
                  : ([..._extraItems]
                      ..[index] = _extraItems[index].copyWith(
                        quantity: quantity,
                      ));
            }),
          ),
        AddBoxItemButton(
          enabled: !_busy && _extraItems.length < 9 && flatItems.isNotEmpty,
          onTap: _addExtraItem,
        ),
        const SizedBox(height: 12),
        if (_setPrice)
          TextField(
            controller: _boxOtherKgController,
            enabled: !_busy,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: l10n.freightOtherGoodsLabel,
              helperText: l10n.freightWeighedAtRateHelper,
              helperMaxLines: 2,
              prefixIcon: const Icon(Icons.scale_outlined),
            ),
          ),
        if (manifest != null &&
            !manifest.ok &&
            manifest.error != 'contents_empty') ...[
          const SizedBox(height: 8),
          Text(
            manifest.error == 'contents_item_weighed'
                ? l10n.freightItemWeighedByBusiness(manifest.itemLabel)
                : l10n.freightItemUnpricedByBusiness(manifest.itemLabel),
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ],
      ],
    );
  }

  String _agreedBusinessLabel(BusinessDestinationOption o) =>
      widget.agreedBusinessName.trim().isNotEmpty
      ? widget.agreedBusinessName.trim()
      : o.businessName;

  /// The deal, restated whole: business, price, and whether it makes good
  /// on a lost parcel. Everything the catalogue funnel would ask again is
  /// already settled, so this card stands where those questions stood.
  Widget _agreedDealSection(
    ThemeData theme,
    AppLocalizations l10n,
    BusinessDestinationOption o,
  ) {
    final name = _agreedBusinessLabel(o);
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.verified_outlined,
                  size: 18,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.freightQuoteChosenTitle,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  freightMoney(_price),
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: theme.colorScheme.primary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              l10n.freightQuoteChosenMessage(name, freightMoney(_price)),
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Icon(
                  widget.agreedCoversLoss
                      ? Icons.verified_user_outlined
                      : Icons.gpp_maybe_outlined,
                  size: 16,
                  color: widget.agreedCoversLoss
                      ? theme.colorScheme.primary
                      : theme.hintColor,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    widget.agreedCoversLoss
                        ? l10n.freightQuoteCoversLoss(name)
                        : l10n.freightQuoteDoesNotCoverLoss(name),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: widget.agreedCoversLoss
                          ? theme.colorScheme.onSurface
                          : theme.hintColor,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              l10n.freightAgreedPriceFinal,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.hintColor,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _setPriceSection(ThemeData theme, AppLocalizations l10n) {
    final pricing = _itemPricing;
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.sell_outlined,
                  size: 18,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.freightSetPriceTitle,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  freightMoney(pricing.flatPrice),
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: theme.colorScheme.primary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              // An allowance is the one thing that can still move this price
              // at the counter, so it is said here rather than discovered
              // when the parcel is on the scale.
              pricing.includedKg > 0
                  ? l10n.freightSetPriceCoversUpTo(
                      _kgText(pricing.includedKg),
                      '\$${_ratePerKg.toStringAsFixed(2)}',
                    )
                  : l10n.freightSetPriceCoversAnyWeight,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.hintColor,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// An allowance the way a business writes it: `2 kg`, `1.5 kg`.
  static String _kgText(double kg) =>
      kg == kg.roundToDouble() ? kg.toStringAsFixed(0) : kg.toStringAsFixed(1);

  /// When the customer pays - only shown for a business that opted in to
  /// being paid after the parcel reaches the destination.
  Widget _paymentTimingSection(
    ThemeData theme,
    AppLocalizations l10n,
    BusinessDestinationOption option,
  ) {
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 8, 14, 0),
              child: Text(
                l10n.whenDoYouPay,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            RadioListTile<bool>(
              value: false,
              // ignore: deprecated_member_use
              groupValue: _payOnArrival,
              dense: true,
              title: Text(l10n.payNowOption),
              // ignore: deprecated_member_use
              onChanged: _busy
                  ? null
                  : (value) => setState(() => _payOnArrival = value ?? false),
            ),
            RadioListTile<bool>(
              value: true,
              // ignore: deprecated_member_use
              groupValue: _payOnArrival,
              dense: true,
              title: Text(l10n.payOnArrivalOption),
              subtitle: _payOnArrival
                  ? Text(l10n.payOnArrivalExplainer(option.businessName))
                  : null,
              // ignore: deprecated_member_use
              onChanged: _busy
                  ? null
                  : (value) => setState(() => _payOnArrival = value ?? false),
            ),
          ],
        ),
      ),
    );
  }

  /// Who stands behind the parcel. There is nothing to ask and nothing to
  /// charge: one flag states the promise - or its absence - while the business
  /// can still be swapped for another.
  Widget _coverageSection(ThemeData theme, AppLocalizations l10n) {
    final option = _selected!;
    final policy = option.freightCoverage;
    if (policy == null) return const SizedBox.shrink();

    final covers = policy.coversLoss;
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  covers
                      ? Icons.verified_user_outlined
                      : Icons.gpp_maybe_outlined,
                  size: 18,
                  color: covers ? theme.colorScheme.primary : theme.hintColor,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.freightCoverageSectionTitle,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            // A business that will not pay for a lost parcel says so here,
            // before the parcel is handed over, rather than after it is lost.
            if (!covers)
              Text(
                l10n.freightCoverageNotOffered(option.businessName),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.hintColor,
                ),
              )
            else ...[
              Text(
                // No sum. A figure beside cover turns a reassurance into a
                // headline, and into the number a customer expects to argue
                // over. What they need before choosing is whether this
                // business stands behind the parcel at all.
                l10n.freightCoveragePaysForLoss(option.businessName),
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                l10n.freightCoverageNoExtraCharge,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.hintColor,
                ),
              ),
              const SizedBox(height: 2),
              // The platform is not the insurer, and the customer should know
              // whose promise this is before relying on it.
              Text(
                l10n.freightCoverageWhoPays(option.businessName),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.hintColor,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// How the receiver gets the parcel at the other end: they collect it from
  /// the business, or the business brings it to them for a flat published fee.
  ///
  /// The address is one free-text field on purpose. A destination address is a
  /// neighbourhood and a landmark rather than a house number on a named street,
  /// so the structured fields the US pickup flow uses have nowhere to put it.
  Widget _destinationDeliverySection(ThemeData theme, AppLocalizations l10n) {
    final option = _selected!;
    return Card(
      margin: EdgeInsets.zero,
      elevation: 0,
      color: theme.colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 8, 14, 0),
              child: Text(
                l10n.freightDestinationDeliveryTitle,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            RadioListTile<bool>(
              value: false,
              // ignore: deprecated_member_use
              groupValue: _destinationDelivery,
              dense: true,
              title: Text(l10n.freightDestinationDeliveryCollect),
              subtitle: Text(
                l10n.freightDestinationDeliveryCollectHelp(option.businessName),
              ),
              // ignore: deprecated_member_use
              onChanged: _busy
                  ? null
                  : (value) => setState(() {
                      _destinationDelivery = value ?? false;
                      if (!_destinationDelivery) {
                        _receiverAddressController.clear();
                      }
                    }),
            ),
            RadioListTile<bool>(
              value: true,
              // ignore: deprecated_member_use
              groupValue: _destinationDelivery,
              dense: true,
              title: Text(
                _deliveryPolicy.pricesByArea
                    ? l10n.freightDestinationDeliveryToAddressByArea
                    : l10n.freightDestinationDeliveryToAddress(
                        freightMoney(_deliveryPolicy.fee),
                      ),
              ),
              // ignore: deprecated_member_use
              onChanged: _busy
                  ? null
                  : (value) =>
                        setState(() => _destinationDelivery = value ?? false),
            ),
            // Where it is going decides what it costs, so the quartier is
            // asked before the address rather than left for the business to
            // work out from a street name.
            if (_destinationDelivery && _deliveryPolicy.pricesByArea)
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
                child: DropdownButtonFormField<String>(
                  initialValue: _deliveryAreaId.isEmpty
                      ? null
                      : _deliveryAreaId,
                  decoration: InputDecoration(
                    labelText: l10n.freightDeliveryAreaLabel,
                  ),
                  items: [
                    for (final area in _deliveryPolicy.areas)
                      DropdownMenuItem(
                        value: area.id,
                        child: Text('${area.name} · ${freightMoney(area.fee)}'),
                      ),
                  ],
                  onChanged: _busy
                      ? null
                      : (value) =>
                            setState(() => _deliveryAreaId = value ?? ''),
                ),
              ),
            if (_destinationDelivery)
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
                child: TextField(
                  controller: _receiverAddressController,
                  enabled: !_busy,
                  minLines: 3,
                  maxLines: 5,
                  maxLength: maxReceiverAddressLength,
                  textCapitalization: TextCapitalization.sentences,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: l10n.freightReceiverAddressLabel,
                    hintText: l10n.freightReceiverAddressHint,
                    helperText: l10n.freightReceiverAddressHelper,
                    helperMaxLines: 3,
                    alignLabelWithHint: true,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  // ---- Step 2: booking form for the selected option ----
  Widget _bookingForm(ThemeData theme) {
    final l10n = AppLocalizations.of(context)!;
    final o = _selected!;
    final modes = _availableModes(o);
    final showWhatsapp = ReceiverPhoneRules.isDifferentCountryNumber(
      value: _phoneController.text,
      destination: o.country,
    );
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
      children: [
        Card(
          margin: EdgeInsets.zero,
          child: ListTile(
            leading: Text(
              o.country.flagEmoji,
              style: const TextStyle(fontSize: 26),
            ),
            title: Text(
              o.businessName,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(l10n.toDestination(o.country.name)),
            trailing: TextButton(
              onPressed: _busy ? null : () => setState(() => _selected = null),
              child: Text(l10n.change),
            ),
          ),
        ),
        const SizedBox(height: 16),
        // The mode cards quote this route's per-kg rates, so they only
        // belong on a form that is going to charge one of them. An
        // unpriced item names its mode on the request instead, and an
        // agreed price was quoted for one mode - offering the other would
        // dangle a rate that cannot apply.
        if (_itemPriced && !_hasAgreedPrice) ...[
          Text(l10n.shippingMode, style: theme.textTheme.labelLarge),
          const SizedBox(height: 10),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < modes.length; i++) ...[
                  if (i > 0) const SizedBox(width: 12),
                  Expanded(
                    child: _ModeCard(
                      mode: modes[i],
                      rate: o.country.freightRatePerKg(modes[i]),
                      selected: modes[i] == _mode,
                      onTap: _busy
                          ? null
                          : () => setState(() => _mode = modes[i]),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
        const SizedBox(height: 14),
        // A known object has a price, not a weight: asking the customer to
        // guess what an iPhone weighs would put a number in the booking that
        // nothing is ever charged against. An item this business has never
        // quoted has neither, and gets a question instead.
        if (!_itemPriced)
          _askForPriceCard(
            theme,
            l10n,
            message: l10n.freightBusinessHasNotPricedItem(o.businessName),
          )
        else if (_hasAgreedPrice)
          _agreedDealSection(theme, l10n, o)
        else if (_setPrice)
          _setPriceSection(theme, l10n)
        else
          TextField(
            controller: _weightController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: l10n.estimatedWeightKg,
              prefixIcon: const Icon(Icons.scale_outlined),
            ),
          ),
        if (_itemPriced &&
            !_hasAgreedPrice &&
            _businessFlatItems.isNotEmpty) ...[
          const SizedBox(height: 14),
          _boxBuilderSection(theme, l10n),
        ],
        // The agreed-deal card already states the category, the cover
        // answer and the price; the catalogue's own sections would restate
        // all three from the wrong source.
        if (!_hasAgreedPrice && _categories.isNotEmpty) ...[
          const SizedBox(height: 14),
          _categorySection(theme, l10n),
        ],
        if (!_hasAgreedPrice && o.freightCoverage != null) ...[
          const SizedBox(height: 14),
          _coverageSection(theme, l10n),
        ],
        if (o.freightPayOnArrival) ...[
          const SizedBox(height: 14),
          _paymentTimingSection(theme, l10n, o),
        ],
        const SizedBox(height: 14),
        TextField(
          controller: _senderController,
          decoration: InputDecoration(labelText: l10n.senderName),
        ),
        const SizedBox(height: 14),
        RecipientNameField(
          controller: _receiverController,
          labelText: l10n.receiverName,
          onRecipientSelected: (recipient) {
            setState(() {
              _phoneController.text = recipient.phone;
              _receiverPhoneIsWhatsappOnly = recipient.whatsappOnly;
            });
          },
        ),
        const SizedBox(height: 14),
        CountryPhoneField(
          controller: _phoneController,
          labelText: l10n.receiverPhone,
          initialCountryCode: o.country.displayCode,
          onChanged: (_) => setState(() {
            if (!ReceiverPhoneRules.isDifferentCountryNumber(
              value: _phoneController.text,
              destination: o.country,
            )) {
              _receiverPhoneIsWhatsappOnly = false;
            }
          }),
        ),
        if (showWhatsapp)
          CheckboxListTile(
            value: _receiverPhoneIsWhatsappOnly,
            onChanged: _busy
                ? null
                : (checked) => setState(
                    () => _receiverPhoneIsWhatsappOnly = checked ?? false,
                  ),
            contentPadding: EdgeInsets.zero,
            dense: true,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(
              l10n.receiverWhatsAppNumberTitle,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: Text(l10n.receiverWhatsAppNumberSubtitle),
          ),
        if (_pickupOffered) ...[
          const SizedBox(height: 8),
          _pickupSection(theme, l10n),
        ],
        if (_deliveryPolicy.offered) ...[
          const SizedBox(height: 8),
          _destinationDeliverySection(theme, l10n),
        ],
        // Nothing here can be shown for an item this business has not
        // put a number on: a total, a per-kg line and a Book button all
        // assert a price nobody set.
        if (_itemPriced) ...[
          const SizedBox(height: 18),
          Card(
            elevation: 0,
            color: theme.colorScheme.surfaceContainerHighest,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.estimatedTotal,
                          style: theme.textTheme.labelMedium,
                        ),
                        Text(
                          _hasAgreedPrice
                              ? l10n.freightQuoteChosenMessage(
                                  _agreedBusinessLabel(o),
                                  freightMoney(_price),
                                )
                              : _manifestActive &&
                                    (_manifestPricing?.ok ?? false)
                              ? _boxContents.summary()
                              : _setPrice
                              ? l10n.freightSetPriceLine(
                                  freightMoney(_itemPricing.flatPrice),
                                )
                              : _weightKg > 0
                              ? '${_weightKg.toStringAsFixed(1)} kg × '
                                    '\$${_ratePerKg.toStringAsFixed(2)}'
                              : l10n.enterWeightToSeePrice,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.hintColor,
                          ),
                        ),
                        if (_setPrice && _itemPricing.includedKg > 0)
                          Text(
                            l10n.freightSetPriceCoversUpTo(
                              _kgText(_itemPricing.includedKg),
                              '\$${_ratePerKg.toStringAsFixed(2)}',
                            ),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.hintColor,
                            ),
                          ),
                        if (_appliedPickupFee > 0)
                          Text(
                            '+ \$${_appliedPickupFee.toStringAsFixed(2)} '
                            '${l10n.freightPickupFeeLabel}',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.hintColor,
                            ),
                          ),
                        if (_appliedDeliveryFee > 0)
                          Text(
                            '+ \$${_appliedDeliveryFee.toStringAsFixed(2)} '
                            '${l10n.freightDestinationDeliveryFeeLabel}',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.hintColor,
                            ),
                          ),
                      ],
                    ),
                  ),
                  Text(
                    '\$${_totalPrice.toStringAsFixed(2)}',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Text(
            // A set price is settled at booking unless an allowance leaves the
            // excess to be weighed, so promising a weight confirmation would
            // describe a step that does not happen to this parcel. An agreed
            // price goes further: it is the whole price, frozen by the
            // server, never re-weighed.
            _hasAgreedPrice
                ? l10n.freightAgreedPriceFinal
                : !_setPrice
                ? l10n.freightEstimateExplanation
                : _itemPricing.includedKg > 0
                ? l10n.freightSetPriceOverAllowanceNote
                : l10n.freightSetPriceFinal,
            style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 18),
          FilledButton.icon(
            onPressed:
                _busy ||
                    _price <= 0 ||
                    _pickupBlocksSubmit ||
                    _deliveryBlocksSubmit
                ? null
                : _submit,
            icon: _busy
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.local_shipping_outlined),
            label: Text(
              _payOnArrivalChosen
                  ? l10n.saveCardAndBook
                  : _setPrice || _hasAgreedPrice
                  ? l10n.bookAndPay
                  : l10n.payEstimate,
            ),
          ),
        ],
        const SizedBox(height: 8),
        Text(
          l10n.freightDropOffNote,
          style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
          textAlign: TextAlign.center,
        ),
        if ((o.businessAddress ?? '').trim().isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            l10n.freightDropOffAddress(o.businessAddress!.trim()),
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurface,
              fontWeight: FontWeight.w700,
            ),
            textAlign: TextAlign.center,
          ),
        ],
        if ((o.businessPhone ?? '').trim().isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            l10n.freightBusinessPhone(o.businessPhone!.trim()),
            style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
            textAlign: TextAlign.center,
          ),
        ],
      ],
    );
  }
}

/// A selectable card for choosing air vs sea freight, showing the mode, its
/// per-kg rate, and a one-line trade-off, with a clear selected state.
class _ModeCard extends StatelessWidget {
  const _ModeCard({
    required this.mode,
    required this.rate,
    required this.selected,
    required this.onTap,
  });

  final String mode;
  final double rate;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final l10n = AppLocalizations.of(context)!;
    final isAir = mode == 'air';
    final accent = cs.primary;
    return Material(
      color: selected ? accent.withValues(alpha: 0.10) : cs.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: selected ? accent : cs.outlineVariant,
              width: selected ? 2 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: accent.withValues(alpha: selected ? 0.18 : 0.10),
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: Icon(
                      isAir ? Icons.flight_takeoff : Icons.directions_boat,
                      color: accent,
                      size: 20,
                    ),
                  ),
                  const Spacer(),
                  Icon(
                    selected
                        ? Icons.check_circle_rounded
                        : Icons.circle_outlined,
                    color: selected ? accent : cs.outline,
                    size: 22,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                isAir ? l10n.airFreight : l10n.seaFreight,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                l10n.pricePerKg('\$${rate.toStringAsFixed(2)}'),
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: accent,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                isAir ? l10n.fasterDelivery : l10n.lowerCost,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: theme.hintColor,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
