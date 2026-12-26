/// Device-only autosave of the customer's "Send a package or a car" form, so
/// the answers survive leaving the screen or the app being killed. Mirrors
/// `admin_web/src/lib/package-draft-store.ts`.
///
/// What is kept: the answers and the step, in `shared_preferences` under
/// `laawol.pkr.draft.v1.<scope>` (scope = the signed-in uid and the business
/// of a business's own link, else "all"), for seven days. Never sent
/// anywhere. What is not: photos (the bytes are never written; the customer
/// is told to add them again, only when they had some).
///
/// Pure where it can be: parsing takes the text and the clock; the store
/// takes a storage and never throws, whatever the storage does.
library;

import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// The storage key prefix; the scope follows. Bump the version when the
/// shape changes.
const requestDraftKey = 'laawol.pkr.draft.v1';
const requestDraftVersion = 1;

/// A draft older than this is ignored and deleted.
const requestDraftMaxAge = Duration(days: 7);

/// Text longer than this is not a form answer: the whole draft is dropped.
const _maxText = 600;

String requestDraftKeyFor(String scope) {
  final clean = scope.trim().replaceAll(RegExp(r'[^A-Za-z0-9_.-]'), '');
  final short = clean.length > 120 ? clean.substring(0, 120) : clean;
  return '$requestDraftKey.${short.isEmpty ? 'all' : short}';
}

/// A line "by weight" as the form holds it.
class DraftWeight {
  const DraftWeight({
    required this.categoryId,
    required this.unit,
    required this.sizePreset,
    required this.text,
  });

  final String categoryId;
  final String unit;
  final String sizePreset;
  final String text;

  Map<String, Object?> toJson() => {
    'categoryId': categoryId,
    'unit': unit,
    'sizePreset': sizePreset,
    'text': text,
  };
}

/// A line of boxes (the photos are not kept).
class DraftBox {
  const DraftBox({required this.sizeId, this.dims, this.quantity = 1});

  final String sizeId;

  /// Length, width, height in inches, or null.
  final List<double>? dims;
  final int quantity;

  Map<String, Object?> toJson() => {
    'sizeId': sizeId,
    if (dims != null) 'dims': dims,
    'quantity': quantity,
  };
}

/// A car being added.
class DraftCar {
  const DraftCar({
    this.make = '',
    this.model = '',
    this.year = '',
    this.runs = true,
    this.vin = '',
    this.transport = '',
  });

  final String make;
  final String model;
  final String year;
  final bool runs;
  final String vin;
  final String transport;

  Map<String, Object?> toJson() => {
    'make': make,
    'model': model,
    'year': year,
    'runs': runs,
    'vin': vin,
    'transport': transport,
  };
}

/// Everything a customer typed or chose on the form (never a photo).
class RequestFormDraft {
  const RequestFormDraft({
    this.savedAtMs = 0,
    this.step = 'where',
    this.hadPhotos = false,
    this.countryId = '',
    this.mode = '',
    this.qty = const {},
    this.weights = const [],
    this.barrels = 0,
    this.boxes = const [],
    this.others = const [],
    this.othersInside = const [],
    this.cars = const [],
    this.handoff = '',
    this.pickupStreet = '',
    this.pickupApartment = '',
    this.pickupCity = '',
    this.pickupState = '',
    this.pickupPostalCode = '',
    this.businessId = '',
    this.locationId = '',
    this.plannedDate = '',
    this.plannedWindow = '',
    this.pickupDate = '',
    this.pickupWindow = '',
    this.pickupNote = '',
    this.senderName = '',
    this.senderPhone = '',
    this.receiverName = '',
    this.receiverPhone = '',
  });

  final int savedAtMs;
  final String step;
  final bool hadPhotos;
  final String countryId;
  final String mode;
  final Map<String, int> qty;
  final List<DraftWeight> weights;
  final int barrels;
  final List<DraftBox> boxes;
  final List<String> others;

  /// Air: each "other" line's pictures (`InsideDraft.toJson`), by position;
  /// missing in drafts saved before docs/PACKAGE_INSIDE.md.
  final List<Map<String, Object?>> othersInside;
  final List<DraftCar> cars;
  final String handoff;
  final String pickupStreet;
  final String pickupApartment;
  final String pickupCity;
  final String pickupState;
  final String pickupPostalCode;
  final String businessId;
  final String locationId;
  final String plannedDate;
  final String plannedWindow;
  final String pickupDate;
  final String pickupWindow;
  final String pickupNote;
  final String senderName;
  final String senderPhone;
  final String receiverName;
  final String receiverPhone;

  /// Nothing worth keeping yet: no country chosen and nothing in the basket.
  bool get isEmpty =>
      countryId.isEmpty &&
      qty.isEmpty &&
      weights.isEmpty &&
      barrels == 0 &&
      boxes.isEmpty &&
      others.isEmpty &&
      cars.isEmpty;

  Map<String, Object?> toJson() => {
    'v': requestDraftVersion,
    'savedAtMs': savedAtMs,
    'step': step,
    'hadPhotos': hadPhotos,
    'countryId': countryId,
    'mode': mode,
    'qty': qty,
    'weights': [for (final w in weights) w.toJson()],
    'barrels': barrels,
    'boxes': [for (final b in boxes) b.toJson()],
    'others': others,
    'othersInside': othersInside,
    'cars': [for (final c in cars) c.toJson()],
    'handoff': handoff,
    'pickupStreet': pickupStreet,
    'pickupApartment': pickupApartment,
    'pickupCity': pickupCity,
    'pickupState': pickupState,
    'pickupPostalCode': pickupPostalCode,
    'businessId': businessId,
    'locationId': locationId,
    'plannedDate': plannedDate,
    'plannedWindow': plannedWindow,
    'pickupDate': pickupDate,
    'pickupWindow': pickupWindow,
    'pickupNote': pickupNote,
    'senderName': senderName,
    'senderPhone': senderPhone,
    'receiverName': receiverName,
    'receiverPhone': receiverPhone,
  };

  /// The text to store, or null when there is nothing to keep.
  String? serialize(int nowMs) {
    if (isEmpty) return null;
    final json = toJson()..['savedAtMs'] = nowMs;
    try {
      return jsonEncode(json);
    } catch (_) {
      return null;
    }
  }

  /// A draft read back and checked, or null: too old, from the future,
  /// another version, empty, or not a draft (a hand-edited value). Every field
  /// is checked; anything off drops the whole draft.
  static RequestFormDraft? parse(String? raw, {required int nowMs}) {
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return null;
      final m = decoded;
      if (m['v'] != requestDraftVersion) return null;
      final saved = m['savedAtMs'];
      if (saved is! int) return null;
      if (nowMs - saved > requestDraftMaxAge.inMilliseconds) return null;
      if (saved > nowMs + 60000) return null;

      String? text(Object? v) => v is String && v.length <= _maxText ? v : null;
      int? whole(Object? v, int min, int max) =>
          v is int && v >= min && v <= max ? v : null;

      final fields = <String, String>{};
      for (final name in const [
        'step',
        'countryId',
        'mode',
        'handoff',
        'pickupStreet',
        'pickupApartment',
        'pickupCity',
        'pickupState',
        'pickupPostalCode',
        'businessId',
        'locationId',
        'plannedDate',
        'plannedWindow',
        'pickupDate',
        'pickupWindow',
        'pickupNote',
        'senderName',
        'senderPhone',
        'receiverName',
        'receiverPhone',
      ]) {
        final value = text(m[name]);
        if (value == null) return null;
        fields[name] = value;
      }
      if (fields['mode'] != '' &&
          fields['mode'] != 'sea' &&
          fields['mode'] != 'air') {
        return null;
      }
      if (fields['handoff'] != '' &&
          fields['handoff'] != 'bring_in' &&
          fields['handoff'] != 'collect') {
        return null;
      }
      final barrels = whole(m['barrels'], 0, 999);
      if (barrels == null) return null;

      final qty = <String, int>{};
      final rawQty = m['qty'];
      if (rawQty is! Map) return null;
      for (final e in rawQty.entries) {
        final k = e.key;
        final v = whole(e.value, 1, 999);
        if (k is! String || k.length > 120 || v == null) return null;
        qty[k] = v;
      }
      if (qty.length > 100) return null;

      final weights = <DraftWeight>[];
      final rawWeights = m['weights'];
      if (rawWeights is! List || rawWeights.length > 50) return null;
      for (final w in rawWeights) {
        if (w is! Map) return null;
        final category = text(w['categoryId']);
        final unit = text(w['unit']);
        final preset = text(w['sizePreset']);
        final typed = text(w['text']);
        if (category == null ||
            category.isEmpty ||
            (unit != 'lb' && unit != 'kg') ||
            preset == null ||
            typed == null) {
          return null;
        }
        weights.add(
          DraftWeight(
            categoryId: category,
            unit: unit!,
            sizePreset: preset,
            text: typed,
          ),
        );
      }

      final boxes = <DraftBox>[];
      final rawBoxes = m['boxes'];
      if (rawBoxes is! List || rawBoxes.length > 50) return null;
      for (final b in rawBoxes) {
        if (b is! Map) return null;
        final size = text(b['sizeId']);
        final quantity = whole(b['quantity'], 1, 999);
        if (size == null || quantity == null) return null;
        List<double>? dims;
        final rawDims = b['dims'];
        if (rawDims != null) {
          if (rawDims is! List || rawDims.length != 3) return null;
          dims = [];
          for (final d in rawDims) {
            if (d is! num || !d.isFinite || d <= 0 || d >= 1000) return null;
            dims.add(d.toDouble());
          }
        }
        boxes.add(DraftBox(sizeId: size, dims: dims, quantity: quantity));
      }

      final others = <String>[];
      final rawOthers = m['others'];
      if (rawOthers is! List || rawOthers.length > 50) return null;
      for (final o in rawOthers) {
        final t = text(o);
        if (t == null) return null;
        others.add(t);
      }
      final othersInside = <Map<String, Object?>>[];
      final rawInside = m['othersInside'];
      if (rawInside is List && rawInside.length <= 50) {
        for (final o in rawInside) {
          othersInside.add(o is Map ? Map<String, Object?>.from(o) : {});
        }
      }

      final cars = <DraftCar>[];
      final rawCars = m['cars'];
      if (rawCars is! List || rawCars.length > 10) return null;
      for (final c in rawCars) {
        if (c is! Map) return null;
        final make = text(c['make']);
        final model = text(c['model']);
        final year = text(c['year']);
        final vin = text(c['vin']);
        final transport = text(c['transport']);
        if (make == null ||
            model == null ||
            year == null ||
            vin == null ||
            transport == null ||
            c['runs'] is! bool) {
          return null;
        }
        cars.add(
          DraftCar(
            make: make,
            model: model,
            year: year,
            runs: c['runs'] as bool,
            vin: vin,
            transport: transport,
          ),
        );
      }

      final draft = RequestFormDraft(
        savedAtMs: saved,
        step: fields['step']!,
        hadPhotos: m['hadPhotos'] == true,
        countryId: fields['countryId']!,
        mode: fields['mode']!,
        qty: qty,
        weights: weights,
        barrels: barrels,
        boxes: boxes,
        others: others,
        othersInside: othersInside,
        cars: cars,
        handoff: fields['handoff']!,
        pickupStreet: fields['pickupStreet']!,
        pickupApartment: fields['pickupApartment']!,
        pickupCity: fields['pickupCity']!,
        pickupState: fields['pickupState']!,
        pickupPostalCode: fields['pickupPostalCode']!,
        businessId: fields['businessId']!,
        locationId: fields['locationId']!,
        plannedDate: fields['plannedDate']!,
        plannedWindow: fields['plannedWindow']!,
        pickupDate: fields['pickupDate']!,
        pickupWindow: fields['pickupWindow']!,
        pickupNote: fields['pickupNote']!,
        senderName: fields['senderName']!,
        senderPhone: fields['senderPhone']!,
        receiverName: fields['receiverName']!,
        receiverPhone: fields['receiverPhone']!,
      );
      return draft.isEmpty ? null : draft;
    } catch (_) {
      return null;
    }
  }
}

/// Where the text lives: a thin seam so tests need no plugin.
abstract class RequestDraftStorage {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> remove(String key);
}

/// `shared_preferences`, the device's own storage.
class SharedPrefsDraftStorage implements RequestDraftStorage {
  const SharedPrefsDraftStorage();

  @override
  Future<String?> read(String key) async =>
      (await SharedPreferences.getInstance()).getString(key);

  @override
  Future<void> write(String key, String value) async {
    await (await SharedPreferences.getInstance()).setString(key, value);
  }

  @override
  Future<void> remove(String key) async {
    await (await SharedPreferences.getInstance()).remove(key);
  }
}

/// Keeps one draft per scope. Best effort: nothing here ever throws.
class RequestDraftStore {
  const RequestDraftStore({
    this.storage = const SharedPrefsDraftStorage(),
    this.clock = DateTime.now,
  });

  final RequestDraftStorage storage;
  final DateTime Function() clock;

  int get _nowMs => clock().millisecondsSinceEpoch;

  /// The kept draft; one that is too old or fails the checks is deleted.
  Future<RequestFormDraft?> load(String scope) async {
    final key = requestDraftKeyFor(scope);
    try {
      final raw = await storage.read(key);
      if (raw == null) return null;
      final draft = RequestFormDraft.parse(raw, nowMs: _nowMs);
      if (draft == null) await storage.remove(key);
      return draft;
    } catch (_) {
      return null;
    }
  }

  /// Keeps the draft; false for an empty draft or blocked storage.
  Future<bool> save(String scope, RequestFormDraft draft) async {
    try {
      final text = draft.serialize(_nowMs);
      if (text == null) return false;
      await storage.write(requestDraftKeyFor(scope), text);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> clear(String scope) async {
    try {
      await storage.remove(requestDraftKeyFor(scope));
    } catch (_) {
      // Blocked storage: nothing was kept to clear.
    }
  }
}
