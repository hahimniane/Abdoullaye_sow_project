/// "Didn't send" (docs/UNSENT_REQUESTS.md §3): what is typed into a request
/// form is kept on our server as the person goes, so we can help them if they
/// do not finish. Saving is fire and forget: it never blocks, slows or breaks
/// the form, and no error is ever shown.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../data/calling_code_catalog.dart';
import '../utils/phone_number_validator.dart';
import 'package_requests.dart' show newRequestIdempotencyKey;

/// Where a save goes (the one place these names live): an action of the
/// existing guest callable.
const requestDraftSaveCallable = 'listPackageRequestOptions';
const requestDraftSaveAction = 'saveDraft';

const requestDraftFormToAfrica = 'to_africa';
const requestDraftFormToUs = 'to_us';

/// A save goes out this long after the last keystroke.
const requestDraftSaveDebounce = Duration(seconds: 4);

const _maxValue = 500;
const _maxKeys = 80;

/// The boxes a person types in: one of these changing is "typed something".
/// A tap (a country, a count) is not.
const requestDraftTypedKeys = {
  'senderName',
  'senderPhone',
  'senderPhoneRaw',
  'receiverName',
  'receiverPhone',
  'receiverPhoneRaw',
  'receiverCity',
  'receiverStreet',
  'receiverApartment',
  'receiverZip',
  'pickupAddress',
  'itemsOther',
  'carVin',
  'weight',
  'pricePaid',
  'deviceModel',
  'note',
};

/// What a phone box showed the last time it was typed in.
typedef DraftPhoneTyped = ({String raw, String iso});

/// `<who>Phone` (composed), `<who>PhoneRaw` (the digits as typed in the box)
/// and `<who>Country` (the calling country, ISO). A number put into the form
/// by the app (the account's own) has no typed digits: they are read from the
/// composed value.
Map<String, String> requestDraftPhoneFields(
  String who,
  String composed,
  DraftPhoneTyped? typed, {
  String fallbackIso = 'US',
}) {
  final digits = PhoneNumberValidator.digitsOnly(composed);
  var raw = typed?.raw.trim() ?? '';
  var iso = typed?.iso ?? '';
  final rawDigits = PhoneNumberValidator.digitsOnly(
    raw,
  ).replaceFirst(RegExp('^0+'), '');
  // Changed from outside the box since it was typed in.
  final stale =
      typed != null && digits.isNotEmpty && !digits.endsWith(rawDigits);
  if ((typed == null || stale) && digits.isNotEmpty) {
    final option = CallingCodeCatalog.optionForPhoneNumber(
      composed,
      fallbackCountryCode: fallbackIso,
    );
    iso = option?.countryCode ?? fallbackIso;
    final code = option?.callingCode ?? '';
    raw = code.isNotEmpty && digits.startsWith(code)
        ? digits.substring(code.length)
        : digits;
  }
  if (composed.trim().isEmpty && raw.isEmpty) return const {};
  return {
    '${who}Phone': composed.trim(),
    '${who}PhoneRaw': raw,
    '${who}Country': iso,
  };
}

Future<String> _packageVersion() async {
  final info = await PackageInfo.fromPlatform();
  return '${info.version}+${info.buildNumber}';
}

/// One per opening of a form. The form reports what is on screen with
/// [update] (every build), refusals with [refused], the app leaving with
/// [background] and a successful Send with [sent].
class RequestDraftSaver {
  RequestDraftSaver({
    required this.form,
    required this.send,
    Future<String> Function() appVersion = _packageVersion,
    String? platform,
    this.newId = newRequestIdempotencyKey,
    this.debounce = requestDraftSaveDebounce,
  }) : platform =
           platform ??
           (defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'),
       draftId = newId() {
    // Never waited for: a save made before it is read says ''.
    unawaited(
      Future.sync(
        appVersion,
      ).then<void>((v) => _appVersion = v, onError: (Object _) {}),
    );
  }

  /// [requestDraftFormToAfrica] or [requestDraftFormToUs].
  final String form;
  final Future<void> Function(Map<String, Object?> payload) send;
  final String platform;
  final String Function() newId;
  final Duration debounce;

  /// Sent with the request on Send.
  String draftId;

  String _appVersion = '';
  String _lang = 'en';
  String? _step;
  Map<String, String> _fields = const {};
  Map<String, String> _baseline = const {};
  final _savedKeys = <String>{};
  final _errors = <Map<String, Object?>>[];
  Timer? _timer;

  /// Something was typed, or the first step was passed.
  bool _unlocked = false;

  /// Something changed since the last save.
  bool _dirty = false;
  bool _absorb = false;
  bool _disposed = false;

  /// The next [update] holds values the app filled in itself: not typing.
  void absorb() => _absorb = true;

  void update({
    required String step,
    required Map<String, String> fields,
    required String lang,
  }) {
    if (_disposed) return;
    _lang = lang;
    final next = _clean(fields);
    if (_step == null) {
      _step = step;
      _fields = _baseline = next;
      _absorb = false;
      return;
    }
    if (_absorb) {
      _absorb = false;
      _fields = _baseline = next;
    }
    final changed = !mapEquals(next, _fields);
    if (changed) {
      _fields = next;
      _dirty = true;
      _unlocked =
          _unlocked ||
          requestDraftTypedKeys.any((k) => next[k] != _baseline[k]);
    }
    if (step != _step) {
      _step = step;
      _unlocked = true;
      _save();
    } else if (changed) {
      _timer?.cancel();
      _timer = Timer(debounce, _save);
    }
  }

  /// Continue or Send was refused, on the device or by the server.
  void refused(Iterable<String> codes, {String? step}) {
    if (_disposed || codes.isEmpty) return;
    _errors.add({'step': step ?? _step ?? '', 'codes': codes.toList()});
    if (_errors.length > 40) _errors.removeAt(0);
    _dirty = true;
    _save();
  }

  /// The app left the screen: the phone may kill it from here.
  void background() {
    if (!_disposed && _dirty) _save();
  }

  /// The request went out with [draftId]: a new one, and nothing more to say
  /// until something changes again.
  void sent() {
    _timer?.cancel();
    draftId = newId();
    _baseline = _fields;
    _savedKeys.clear();
    _errors.clear();
    _unlocked = false;
    _dirty = false;
  }

  /// The form closed: what was typed in the last seconds still goes.
  void dispose() {
    background();
    _timer?.cancel();
    _disposed = true;
  }

  Map<String, String> _clean(Map<String, String> fields) {
    final out = <String, String>{};
    for (final e in fields.entries) {
      if (out.length >= _maxKeys) break;
      var value = e.value.trim();
      if (value.isEmpty) continue;
      if (value.length > _maxValue) value = value.substring(0, _maxValue);
      out[e.key] = value;
    }
    return out;
  }

  void _save() {
    _timer?.cancel();
    if (!_unlocked) return;
    _dirty = false;
    final payload = <String, Object?>{
      'draftId': draftId,
      'form': form,
      'source': 'app',
      'platform': platform,
      'appVersion': _appVersion,
      'lang': _lang,
      'step': _step,
      'fields': <String, Object?>{
        // A key sent before and now empty is cleared.
        for (final key in _savedKeys)
          if (!_fields.containsKey(key)) key: '',
        ..._fields,
      },
      'errors': [..._errors],
    };
    _savedKeys.addAll(_fields.keys);
    _errors.clear();
    scheduleMicrotask(() async {
      try {
        await send(payload);
      } catch (_) {
        // Never the person's problem.
      }
    });
  }
}
