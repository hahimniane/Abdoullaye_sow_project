/// Calls through Laawol (docs/LAAWOL_CALLS.md): a signed-in customer calls a
/// company free over the internet; the company's phone rings with Laawol's
/// number. The pure rules here (WhatsApp words, the timer, the masked
/// number, refusal codes, what the end of a call means, the Calls rows) and
/// the callables behind [LaawolCallsApi], so screens and tests need no
/// Firebase. The Twilio SDK is behind `laawol_call_engine.dart`.
library;

import 'dart:async';
import 'dart:typed_data';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_storage/firebase_storage.dart';

import '../l10n/app_localizations.dart';
import 'package_codes.dart' show packageWhatsAppUri;
import 'package_requests.dart' show PackageRequest;
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

/// Where a Call free / Their number / WhatsApp tap was made (`source`).
abstract final class LaawolCallSource {
  static const compare = 'compare';
  static const offer = 'offer';
  static const chosen = 'chosen';
  static const company = 'company';
}

/// `logBusinessContactTap` kinds.
abstract final class LaawolTapKind {
  static const number = 'number';
  static const whatsApp = 'whatsapp';
  static const tel = 'tel';
}

/// `laawolCalls/{id}.status` values.
abstract final class LaawolCallStatus {
  static const starting = 'starting';
  static const ringing = 'ringing';
  static const answered = 'answered';
  static const missed = 'missed';
}

/// Refusal codes the call screens tell apart.
abstract final class LaawolCallError {
  static const unauthenticated = 'unauthenticated';
  static const callsOff = 'calls_off';
  static const notFound = 'not_found';
  static const minutesUsed = 'minutes_used';
  static const unavailable = 'unavailable';
  static const unknown = 'unknown';

  // `startCustomerCall` only (docs/CALL_CUSTOMER.md).
  static const internationalNumber = 'international_number';
  static const noCustomerPhone = 'no_customer_phone';
  static const requestClosed = 'request_closed';
}

/// What one screen knows about calls for the companies it shows: the
/// server's `callsEnabled` (switch on AND the viewer is signed in), the
/// ask's token when there is one, the country the package goes to (for the
/// WhatsApp words) and where the tap is made.
class LaawolCallSetup {
  const LaawolCallSetup({
    required this.enabled,
    required this.source,
    this.askToken = '',
    this.countryName = '',
    this.countryId = '',
  });

  final bool enabled;
  final String source;
  final String askToken;

  /// The row's country id (the destination; the origin on a Guinea -> USA
  /// row), so a call before any request rings the company's number for that
  /// country (docs/LAAWOL_CALLS.md "One number per country"). '' when none.
  final String countryId;

  /// In the screen's language; '' when unknown.
  final String countryName;
}

/// The company a call goes to - or, with [requestId], the customer a
/// business calls about that request (docs/CALL_CUSTOMER.md).
class LaawolCallTarget {
  const LaawolCallTarget({
    required this.businessId,
    required this.businessName,
    required this.source,
    this.askToken = '',
    this.countryId = '',
    this.whatsApp,
    this.customerPhone = '',
    this.requestId = '',
    this.customerName = '',
    this.canMessage = false,
  }) : toLaawol = false;

  /// "Call Laawol" on a request Laawol handles (docs/LAAWOL_HANDLES.md
  /// §16): the same free call, rung by the server to Laawol's number.
  const LaawolCallTarget.toLaawol({
    required this.askToken,
    this.businessName = 'Laawol',
    this.whatsApp,
    this.customerPhone = '',
  }) : businessId = '',
       source = '',
       countryId = '',
       requestId = '',
       customerName = '',
       canMessage = false,
       toLaawol = true;

  /// Staff call the customer of this request through Laawol: the calling
  /// screen starts it with `startCustomerCall`.
  const LaawolCallTarget.toCustomer({
    required this.businessId,
    required this.businessName,
    required this.requestId,
    required this.customerName,
    this.canMessage = false,
  }) : source = '',
       askToken = '',
       countryId = '',
       whatsApp = null,
       customerPhone = '',
       toLaawol = false;

  final String businessId;
  final String businessName;
  final String source;
  final String askToken;

  /// See [LaawolCallSetup.countryId].
  final String countryId;

  /// The prefilled WhatsApp chat with the company, when it has a +E.164
  /// number.
  final Uri? whatsApp;

  /// The caller's own number, for "We sent them your name and number".
  final String customerPhone;

  /// The request a business calls its customer about; '' for Call free.
  final String requestId;

  /// The customer's name: the calling screen's title on a business call.
  final String customerName;

  /// The request has a "Messages with the customer" thread: the screen
  /// offers **Send a message**.
  final bool canMessage;

  /// The customer calls Laawol about the ask of [askToken].
  final bool toLaawol;

  bool get toCustomer => requestId.isNotEmpty;
}

// ---------------------------------------------------------------------------
// Pure helpers.
// ---------------------------------------------------------------------------

/// The callables' data for one company: `countryId` (the row's country) lets
/// a call made before any request ring that country's number; the server
/// uses the ask's country first when there is one (docs/LAAWOL_CALLS.md
/// "One number per country").
Map<String, Object?> laawolCallPayload({
  required String businessId,
  required String source,
  String askToken = '',
  String countryId = '',
}) {
  final country = countryId.trim();
  return {
    'businessId': businessId,
    'source': source,
    if (askToken.isNotEmpty) 'askToken': askToken,
    if (country.isNotEmpty) 'countryId': country,
  };
}

/// `startLaawolCall`'s data for "Call Laawol" on a handled request
/// (docs/LAAWOL_HANDLES.md §16).
Map<String, Object?> laawolLinePayload(String askToken) => {
  'target': 'laawol',
  'askToken': askToken.trim(),
};

/// Whether "Call Laawol" is the free call in the app: calls on for this
/// signed-in viewer, a phone that can call, the ask's token and a Laawol
/// number. Otherwise it stays the `tel:` link.
bool laawolLineCallShows({
  required bool callsEnabled,
  required bool deviceCanCall,
  required String askToken,
  required String callPhoneE164,
}) =>
    callsEnabled &&
    deviceCanCall &&
    askToken.trim().isNotEmpty &&
    RegExp(r'^\+[1-9]\d{7,14}$').hasMatch(callPhoneE164.trim());

/// "Hi, I found you on Laawol. I want to send a package to {country}." in
/// [l10n]'s language; without a country, "Hi, I found you on Laawol."
String laawolWhatsAppText(AppLocalizations l10n, String countryName) {
  final country = countryName.trim();
  if (country.isEmpty) return l10n.lwcWaHello;
  // French says "en Guinée", "au Sénégal", "aux États-Unis": the French
  // message's {country} carries its own word (same list as the website's
  // admin_web/src/lib/laawol-calls.ts frenchToCountry).
  return l10n.lwcWaHelloCountry(
    l10n.localeName.startsWith('fr') ? frenchToCountry(country) : country,
  );
}

const _frAu = {
  'Bénin',
  'Burkina Faso',
  'Burundi',
  'Cameroun',
  'Canada',
  'Cap-Vert',
  'Congo',
  'Gabon',
  'Ghana',
  'Kenya',
  'Libéria',
  'Liberia',
  'Mali',
  'Maroc',
  'Mexique',
  'Niger',
  'Nigeria',
  'Nigéria',
  'Portugal',
  'Royaume-Uni',
  'Rwanda',
  'Sénégal',
  'Soudan',
  'Tchad',
  'Togo',
  'Brésil',
  'Japon',
  'Pérou',
  'Venezuela',
  'Zimbabwe',
  'Mozambique',
  'Malawi',
  'Botswana',
  'Lesotho',
};
const _frAux = {
  'États-Unis',
  'Etats-Unis',
  'Émirats arabes unis',
  'Pays-Bas',
  'Comores',
  'Philippines',
  'Seychelles',
  'Maldives',
};

/// "en Guinée", "au Sénégal", "aux États-Unis".
String frenchToCountry(String country) {
  final name = country.trim();
  if (_frAux.contains(name)) return 'aux $name';
  if (_frAu.contains(name)) return 'au $name';
  return 'en $name';
}

/// `https://wa.me/<digits>?text=...` for a +E.164 [e164], else null (a
/// local number never opens a chat with a stranger abroad).
Uri? laawolWhatsAppUri(String e164, String text) {
  final base = packageWhatsAppUri(e164);
  if (base == null) return null;
  final words = text.trim();
  return words.isEmpty ? base : base.replace(queryParameters: {'text': words});
}

/// "0:07", "3:25", "12:00" - minutes and seconds.
String laawolCallClock(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

/// "••35": only the last two digits of the caller's number; '' with fewer.
String laawolMaskedPhone(String phone) {
  final digits = phone.replaceAll(RegExp(r'\D'), '');
  if (digits.length < 2) return '';
  return '••${digits.substring(digits.length - 2)}';
}

/// Minutes on a Calls row: "4 min" for 3 min 10 s (a started minute
/// counts), at least 1 for an answered call.
int laawolCallMinutes(int seconds) {
  if (seconds <= 0) return 0;
  return (seconds + 59) ~/ 60;
}

/// "1 minute left" shows from [maxSeconds] - 60 (only for calls over a
/// minute long).
bool laawolOneMinuteLeft(int elapsedSeconds, int maxSeconds) =>
    maxSeconds > 60 && elapsedSeconds >= maxSeconds - 60;

/// A callable's refusal as one of [LaawolCallError].
String laawolCallErrorCode(String code, Object? details, String message) {
  final reason = details is Map ? '${details['reason'] ?? ''}'.trim() : '';
  final said = '$reason $message'.toLowerCase();
  if (said.contains(LaawolCallError.minutesUsed)) {
    return LaawolCallError.minutesUsed;
  }
  if (said.contains(LaawolCallError.callsOff)) return LaawolCallError.callsOff;
  for (final known in const [
    LaawolCallError.internationalNumber,
    LaawolCallError.noCustomerPhone,
    LaawolCallError.requestClosed,
  ]) {
    if (said.contains(known)) return known;
  }
  switch (code) {
    case 'resource-exhausted':
      return LaawolCallError.minutesUsed;
    case 'unauthenticated':
    case 'permission-denied':
      return LaawolCallError.unauthenticated;
    case 'not-found':
      return LaawolCallError.notFound;
    case 'failed-precondition':
      return LaawolCallError.callsOff;
    case 'unavailable':
    case 'deadline-exceeded':
      return LaawolCallError.unavailable;
  }
  return LaawolCallError.unknown;
}

/// The words for a refusal of `startLaawolCall`. `calls_off` is not said:
/// the buttons fall back to today's.
String laawolCallErrorText(AppLocalizations l10n, String code) =>
    code == LaawolCallError.minutesUsed
    ? l10n.lwcMinutesUsed
    : l10n.lwcCouldNotConnect;

/// docs/CALL_CUSTOMER.md "When the button shows": the customer's number is
/// hidden on this request (sealed, or an ask child without a number), the
/// request is still open, and this phone can place calls.
bool customerNumberHidden(PackageRequest request) =>
    request.contactSealed ||
    (request.askId.isNotEmpty && request.senderPhone.isEmpty);

bool customerCallShows(PackageRequest request, {required bool canCall}) =>
    canCall && request.isOpen && customerNumberHidden(request);

/// `startCustomerCall`'s refusals that have their own words (and no Try
/// again); anything else is "The call could not connect".
const customerCallRefusals = <String>{
  LaawolCallError.callsOff,
  LaawolCallError.internationalNumber,
  LaawolCallError.noCustomerPhone,
  LaawolCallError.requestClosed,
  LaawolCallError.minutesUsed,
};

/// A refusal of `startCustomerCall` in our words.
String customerCallErrorText(AppLocalizations l10n, String code) =>
    switch (code) {
      LaawolCallError.callsOff => l10n.cclErrCallsOff,
      LaawolCallError.internationalNumber => l10n.cclErrInternational,
      LaawolCallError.noCustomerPhone => l10n.cclErrNoPhone,
      LaawolCallError.requestClosed => l10n.cclErrClosed,
      LaawolCallError.minutesUsed => l10n.cclErrMinutesUsed,
      _ => l10n.lwcCouldNotConnect,
    };

/// What the end of a call shows.
enum LaawolCallEnd { answered, missed, failed }

/// The server's status after hang-up, with what this phone saw: answered
/// is answered; missed, or still ringing (the customer hung up first), is
/// missed; a call the server never saw ring did not connect - unless this
/// phone heard it connect, then it was a call.
LaawolCallEnd laawolCallEnd({
  required String serverStatus,
  required bool sawConnected,
  required bool sawRinging,
}) {
  switch (serverStatus) {
    case LaawolCallStatus.answered:
      return LaawolCallEnd.answered;
    case LaawolCallStatus.missed:
      return LaawolCallEnd.missed;
    case LaawolCallStatus.ringing:
      return sawConnected ? LaawolCallEnd.answered : LaawolCallEnd.missed;
  }
  if (sawConnected) return LaawolCallEnd.answered;
  return sawRinging ? LaawolCallEnd.missed : LaawolCallEnd.failed;
}

/// Where a missed call's voice message is stored (the Storage rule allows
/// `laawolCalls/{callId}/{file}`).
String laawolVoicePath(String callId, String extension) =>
    'laawolCalls/$callId/voice.$extension';

/// The company's initials for the calling screen: "NE" for "Nensona",
/// "KS" for "Keren Shipping".
String laawolInitials(String name) {
  final words = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty)
      .toList();
  if (words.isEmpty) return '';
  if (words.length == 1) {
    final w = words.first;
    return (w.length >= 2 ? w.substring(0, 2) : w).toUpperCase();
  }
  return '${words[0][0]}${words[1][0]}'.toUpperCase();
}

// ---------------------------------------------------------------------------
// Answers.
// ---------------------------------------------------------------------------

String _text(Object? v) => v == null ? '' : '$v'.trim();

int _int(Object? v) {
  if (v is num && v.isFinite) return v.round();
  if (v is String) return int.tryParse(v.trim()) ?? 0;
  return 0;
}

Map<String, dynamic> _map(Object? v) => v is Map
    ? {for (final e in v.entries) '${e.key}': e.value}
    : <String, dynamic>{};

/// What `startLaawolCall` answers.
class LaawolCallStart {
  const LaawolCallStart({
    required this.callId,
    required this.token,
    this.identity = '',
    this.maxSeconds = 900,
  });

  factory LaawolCallStart.fromResponse(Object? raw) {
    final m = _map(raw);
    final max = _int(m['maxSeconds']);
    return LaawolCallStart(
      callId: _text(m['callId']),
      token: _text(m['token']),
      identity: _text(m['identity']),
      maxSeconds: max > 0 ? max : 900,
    );
  }

  final String callId;
  final String token;
  final String identity;
  final int maxSeconds;

  bool get valid => callId.isNotEmpty && token.isNotEmpty;
}

/// What `getLaawolCall` answers.
class LaawolCallState {
  const LaawolCallState({
    this.status = '',
    this.seconds = 0,
    this.businessName = '',
    this.customerName = '',
  });

  factory LaawolCallState.fromResponse(Object? raw) {
    final m = _map(raw);
    return LaawolCallState(
      status: _text(m['status']),
      seconds: _int(m['seconds']),
      businessName: _text(m['businessName']),
      customerName: _text(m['customerName']),
    );
  }

  final String status;
  final int seconds;
  final String businessName;

  /// A business's call to its customer only.
  final String customerName;

  /// The Dial action has written the outcome.
  bool get settled =>
      status == LaawolCallStatus.answered || status == LaawolCallStatus.missed;
}

/// One row of the business's Calls (`listLaawolCalls`).
class LaawolCallRow {
  const LaawolCallRow({
    required this.callId,
    this.customerName = '',
    this.customerPhone = '',
    this.customerPhoneE164 = '',
    this.customerCountry = '',
    this.status = '',
    this.seconds = 0,
    this.createdAtMs = 0,
    this.voiceMessageUrl = '',
  });

  static LaawolCallRow? fromMap(Object? raw) {
    final m = _map(raw);
    final id = _text(m['callId']);
    if (id.isEmpty) return null;
    return LaawolCallRow(
      callId: id,
      customerName: _text(m['customerName']),
      customerPhone: _text(m['customerPhone']),
      customerPhoneE164: _text(m['customerPhoneE164']),
      customerCountry: _text(m['customerCountry']),
      status: _text(m['status']),
      seconds: _int(m['seconds']),
      createdAtMs: _int(m['createdAt']),
      voiceMessageUrl: _text(m['voiceMessageUrl']),
    );
  }

  final String callId;
  final String customerName;
  final String customerPhone;
  final String customerPhoneE164;
  final String customerCountry;
  final String status;
  final int seconds;
  final int createdAtMs;

  /// A one-hour link; '' without a voice message.
  final String voiceMessageUrl;

  bool get answered => status == LaawolCallStatus.answered;

  /// A call that never reached the company's phone (the customer's
  /// internet failed before it rang) is not shown to the company.
  bool get reachedBusiness => status != LaawolCallStatus.starting;
}

/// One page of `listLaawolCalls`.
class LaawolCallsPage {
  const LaawolCallsPage({this.calls = const [], this.nextCursor = ''});

  factory LaawolCallsPage.fromResponse(Object? raw) {
    final m = _map(raw);
    final list = m['calls'] ?? m['rows'];
    return LaawolCallsPage(
      calls: [
        for (final r in list is List ? list : const [])
          if (LaawolCallRow.fromMap(r) case final LaawolCallRow row) row,
      ],
      nextCursor: _text(m['nextCursor'] ?? m['cursor']),
    );
  }

  final List<LaawolCallRow> calls;

  /// '' on the last page.
  final String nextCursor;
}

/// What `/business-calls` carries: the call a push is about.
class BusinessCallsArguments {
  const BusinessCallsArguments({this.callId = ''});

  final String callId;
}

/// A refused call callable, as one of [LaawolCallError].
class LaawolCallFailure implements Exception {
  const LaawolCallFailure(this.code);

  final String code;

  @override
  String toString() => 'LaawolCallFailure($code)';
}

LaawolCallFailure laawolCallFailureFrom(Object error) {
  if (error is LaawolCallFailure) return error;
  if (error is FirebaseFunctionsException) {
    return LaawolCallFailure(
      laawolCallErrorCode(error.code, error.details, error.message ?? ''),
    );
  }
  if (error is TimeoutException) {
    return const LaawolCallFailure(LaawolCallError.unavailable);
  }
  return const LaawolCallFailure(LaawolCallError.unknown);
}

// ---------------------------------------------------------------------------
// The callables.
// ---------------------------------------------------------------------------

/// The server side of calls. Behind an interface so the screens are tested
/// with a fake.
abstract interface class LaawolCallsApi {
  Future<LaawolCallStart> start({
    required String businessId,
    required String source,
    String askToken = '',
    String countryId = '',
  });

  /// A business calls the customer of [requestId] through Laawol
  /// (docs/CALL_CUSTOMER.md); the number stays on the server.
  Future<LaawolCallStart> startCustomerCall({
    required String businessId,
    required String requestId,
  });

  /// The customer calls Laawol about their handled ask
  /// (docs/LAAWOL_HANDLES.md §16).
  Future<LaawolCallStart> startToLaawol({required String askToken});

  Future<LaawolCallState> get(String callId);

  /// Uploads a missed call's voice message; returns its Storage path.
  Future<String> uploadVoice({
    required String callId,
    required Uint8List bytes,
    required String extension,
    required String mimeType,
  });

  Future<void> attachVoice({
    required String callId,
    required String storagePath,
  });

  /// Fire-and-forget: never awaited, never throws.
  void logTap({
    required String businessId,
    required String kind,
    required String source,
    String askToken = '',
    String countryId = '',
  });

  Future<LaawolCallsPage> list({
    required String businessId,
    String cursor = '',
  });
}

/// The real thing: the callables of docs/LAAWOL_CALLS.md through
/// [callContainerCallable] (one App Check retry), Storage for voice.
class FirebaseLaawolCallsApi implements LaawolCallsApi {
  FirebaseLaawolCallsApi({
    ContainerCallableCaller? caller,
    FirebaseStorage? storage,
  }) : _caller = caller ?? callContainerCallable,
       _storageOverride = storage;

  final ContainerCallableCaller _caller;
  final FirebaseStorage? _storageOverride;

  FirebaseStorage get _storage => _storageOverride ?? FirebaseStorage.instance;

  Future<Object?> _call(String name, Map<String, Object?> payload) async {
    try {
      return await _caller(name, payload);
    } catch (error) {
      throw laawolCallFailureFrom(error);
    }
  }

  @override
  Future<LaawolCallStart> start({
    required String businessId,
    required String source,
    String askToken = '',
    String countryId = '',
  }) async {
    final answer = LaawolCallStart.fromResponse(
      await _call(
        'startLaawolCall',
        laawolCallPayload(
          businessId: businessId,
          source: source,
          askToken: askToken,
          countryId: countryId,
        ),
      ),
    );
    if (!answer.valid) {
      throw const LaawolCallFailure(LaawolCallError.unknown);
    }
    return answer;
  }

  @override
  Future<LaawolCallStart> startCustomerCall({
    required String businessId,
    required String requestId,
  }) async {
    final answer = LaawolCallStart.fromResponse(
      await _call('startCustomerCall', {
        'businessId': businessId,
        'requestId': requestId,
      }),
    );
    if (!answer.valid) {
      throw const LaawolCallFailure(LaawolCallError.unknown);
    }
    return answer;
  }

  @override
  Future<LaawolCallStart> startToLaawol({required String askToken}) async {
    final answer = LaawolCallStart.fromResponse(
      await _call('startLaawolCall', laawolLinePayload(askToken)),
    );
    if (!answer.valid) {
      throw const LaawolCallFailure(LaawolCallError.unknown);
    }
    return answer;
  }

  @override
  Future<LaawolCallState> get(String callId) async =>
      LaawolCallState.fromResponse(
        await _call('getLaawolCall', {'callId': callId}),
      );

  @override
  Future<String> uploadVoice({
    required String callId,
    required Uint8List bytes,
    required String extension,
    required String mimeType,
  }) async {
    final path = laawolVoicePath(callId, extension);
    try {
      await _storage
          .ref(path)
          .putData(bytes, SettableMetadata(contentType: mimeType));
    } catch (error) {
      throw laawolCallFailureFrom(error);
    }
    return path;
  }

  @override
  Future<void> attachVoice({
    required String callId,
    required String storagePath,
  }) async {
    await _call('attachLaawolCallVoice', {
      'callId': callId,
      'storagePath': storagePath,
    });
  }

  @override
  void logTap({
    required String businessId,
    required String kind,
    required String source,
    String askToken = '',
    String countryId = '',
  }) {
    unawaited(
      _caller('logBusinessContactTap', {
        ...laawolCallPayload(
          businessId: businessId,
          source: source,
          askToken: askToken,
          countryId: countryId,
        ),
        'kind': kind,
      }).then((_) {}, onError: (Object _) {}),
    );
  }

  @override
  Future<LaawolCallsPage> list({
    required String businessId,
    String cursor = '',
  }) async => LaawolCallsPage.fromResponse(
    await _call('listLaawolCalls', {
      'businessId': businessId,
      if (cursor.isNotEmpty) 'cursor': cursor,
    }),
  );
}
