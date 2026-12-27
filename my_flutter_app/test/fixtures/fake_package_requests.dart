import 'dart:async';
import 'dart:typed_data';

import 'package:my_flutter_app/services/business_price_list.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_bargain.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/request_messages.dart';
import 'package:my_flutter_app/services/to_us_route.dart';

/// A [PackageRequestService] for widget tests: records every call, answers
/// from what the test set, and refuses with [refuse] when it names a call.
class FakePackageRequests implements PackageRequestService {
  final List<(String, Map<String, Object?>)> calls = [];

  RequestOptions options = const RequestOptions();
  Object? optionsError;
  RequestSubmitted submitted = const RequestSubmitted(
    requestId: 'r1',
    code: 'R-K7M4P',
    token: 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
    status: 'new',
  );
  PackageRequest? byToken;
  RequestConfirmed confirmed = const RequestConfirmed(confirmedVersion: 1);
  RequestLockGrant grant = const RequestLockGrant(
    lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
    version: 0,
  );
  EstimateSent sent = const EstimateSent(
    version: 1,
    status: 'estimate_sent',
    totalCents: 0,
  );
  RequestReceived received = const RequestReceived(
    lineId: 'line1',
    trackingCode: 'CL-K7M4P2',
  );
  PackageRequestSettings settings = const PackageRequestSettings();
  RequestLinkQr qr = RequestLinkQr(
    url: 'https://laawoldigital.com/r/conakry',
    png: null,
  );

  /// Refusals by call name.
  final Map<String, RequestFailure> refuse = {};

  /// Calls that wait until the test completes them.
  final Map<String, Completer<void>> hold = {};

  final mine = StreamController<List<PackageRequest>>.broadcast();
  final open = StreamController<List<PackageRequest>>.broadcast();
  final docs = <String, StreamController<PackageRequest?>>{};
  List<PackageRequest>? initialMine;
  List<PackageRequest>? initialOpen;
  final Map<String, PackageRequest?> initialDocs = {};

  StreamController<PackageRequest?> doc(String id) =>
      docs[id] ??= StreamController<PackageRequest?>.broadcast();

  List<Map<String, Object?>> of(String name) => [
    for (final c in calls)
      if (c.$1 == name) c.$2,
  ];

  Future<void> _record(String name, Map<String, Object?> payload) async {
    calls.add((name, payload));
    final wait = hold[name];
    if (wait != null) await wait.future;
    final failure = refuse[name];
    if (failure != null) throw failure;
  }

  static RequestFailure failure(String code, [Map<String, Object?>? details]) =>
      RequestFailure(parseRequestRefusal(code, details));

  @override
  Future<RequestOptions> listOptions({String slug = ''}) async {
    await _record('listPackageRequestOptions', {'slug': slug});
    final error = optionsError;
    if (error != null) throw error;
    return options;
  }

  /// The Guinea -> USA businesses; none by default, so no test sees the
  /// choice of the way unless it asks for it.
  ToUsAnswer toUsAnswer = const ToUsAnswer();

  @override
  Future<ToUsAnswer> listToUsOptions({String slug = ''}) async {
    await _record('listToUsOptions', {'slug': slug});
    return toUsAnswer;
  }

  /// What `checkPackageRequestDraft` answers (the raw data); [onCheck],
  /// when set, answers from the input instead.
  Object? checkAnswer = const {'questions': [], 'source': 'none'};
  Object? Function(Map<String, Object?> input)? onCheck;

  @override
  Future<Object?> checkDraft(Map<String, Object?> input) async {
    await _record('checkPackageRequestDraft', input);
    return onCheck?.call(input) ?? checkAnswer;
  }

  /// Every draft save (`saveDraft`), kept apart from [calls]: saves happen
  /// all along a form.
  final List<Map<String, Object?>> drafts = [];

  @override
  Future<void> saveDraft(Map<String, Object?> payload) async {
    drafts.add(payload);
    final failure = refuse['saveDraft'];
    if (failure != null) throw failure;
  }

  @override
  Future<RequestSubmitted> submit(Map<String, Object?> payload) async {
    await _record('submitPackageRequest', payload);
    return submitted;
  }

  @override
  Future<PackageRequest> getByToken(String token) async {
    await _record('getPackageRequestByToken', {'token': token});
    final request = byToken;
    if (request == null) {
      throw failure('not-found', {'reason': 'request_not_found'});
    }
    return request;
  }

  @override
  Future<RequestConfirmed> confirmEstimate({
    required String token,
    required int version,
  }) async {
    await _record('confirmPackageEstimate', {
      'token': token,
      'version': version,
    });
    return confirmed;
  }

  @override
  Future<void> sendLess({
    required String token,
    required int version,
    required List<({String id, int quantity})> pieces,
    required int expectTotalCents,
  }) => _record('confirmPackageEstimate', {
    'token': token,
    'action': 'send_less',
    'version': version,
    'pieces': [
      for (final p in pieces) {'id': p.id, 'quantity': p.quantity},
    ],
    'expectTotalCents': expectTotalCents,
  });

  @override
  Future<void> declineEstimate({required String token, String reason = ''}) =>
      _record('declinePackageEstimate', {'token': token, 'reason': reason});

  /// What a pickup-fee check answers, by business id (absent: not
  /// answered for).
  Map<String, PickupQuote> pickupQuoteAnswers = const {};

  @override
  Future<Map<String, PickupQuote>> pickupQuotes({
    required String address,
    required List<String> businessIds,
  }) async {
    await _record('listPackageRequestOptions', {
      'action': 'pickup_quote',
      'address': address,
      'businessIds': businessIds,
    });
    return pickupQuoteAnswers;
  }

  /// What a new time answers; null answers the day and window it was sent.
  RequestRescheduled? rescheduled;

  @override
  Future<RequestRescheduled> reschedule({
    required String token,
    required String plannedDate,
    required RequestTimeWindow window,
  }) async {
    await _record('confirmPackageEstimate', {
      'token': token,
      'action': 'reschedule',
      'plannedDate': plannedDate,
      'plannedWindow': {'from': window.from, 'to': window.to},
    });
    return rescheduled ??
        RequestRescheduled(plannedDate: plannedDate, window: window);
  }

  @override
  Stream<List<PackageRequest>> watchMine(String uid) async* {
    calls.add(('watchMine', {'uid': uid}));
    final first = initialMine;
    if (first != null) yield first;
    yield* mine.stream;
  }

  @override
  Stream<PackageRequest?> watchRequest(String requestId) async* {
    if (initialDocs.containsKey(requestId)) yield initialDocs[requestId];
    yield* doc(requestId).stream;
  }

  @override
  Future<String> uploadPhoto({
    required String businessId,
    required Uint8List bytes,
    required String contentType,
  }) async {
    await _record('uploadPhoto', {
      'businessId': businessId,
      'type': contentType,
    });
    return 'packageRequestPhotos/$businessId/me/photo${calls.length}.jpg';
  }

  @override
  Future<String> photoUrl(String path) async => '';

  @override
  Future<void> addAskPhoto({
    required String askToken,
    required Uint8List bytes,
    String requestId = '',
    String pieceId = '',
  }) => _record('addPackageRequestPhotoByToken', {
    'askToken': askToken,
    'bytes': bytes.length,
    if (requestId.isNotEmpty) 'requestId': requestId,
    if (pieceId.isNotEmpty) 'pieceId': pieceId,
  });

  /// What `addPackageRequestPhoto` answers.
  RequestPhotoAdded photoAdded = const RequestPhotoAdded(
    pieceId: '',
    done: false,
    photoCount: 1,
  );

  @override
  Future<RequestPhotoAdded> addRequestPhoto({
    required String requestId,
    required String pieceId,
    required Uint8List bytes,
    String token = '',
  }) async {
    await _record(
      token.isNotEmpty
          ? 'addPackageRequestPhotoByToken'
          : 'addPackageRequestPhoto',
      {
        if (token.isNotEmpty) 'token': token else 'requestId': requestId,
        'pieceId': pieceId,
        'bytes': bytes.length,
      },
    );
    return RequestPhotoAdded(
      pieceId: pieceId,
      done: photoAdded.done,
      photoCount: photoAdded.photoCount,
    );
  }

  /// What `askPackageRequestPhoto` answers.
  RequestPhotoAsked photoAsked = const RequestPhotoAsked(
    whatsappSent: true,
    pieceIds: ['p1'],
    askedAtMs: 1767225600000,
    retryAtMs: 1767229200000,
  );

  @override
  Future<RequestPhotoAsked> askForPhoto({
    required String businessId,
    required String requestId,
    String note = '',
  }) async {
    await _record('askPackageRequestPhoto', {
      'businessId': businessId,
      'requestId': requestId,
      'note': note,
    });
    return photoAsked;
  }

  // Ask several businesses.

  AskSubmitted askSubmitted = const AskSubmitted(
    askId: 'ask1',
    token: 'ask_tok_abcdefghijklmnopqrstuvwxyz0123456789ABC',
    count: 3,
  );

  /// What the ask page answers; null refuses with `ask_not_found`. A list
  /// answers one page per call, the last one repeating.
  PackageAsk? askByToken;
  final List<PackageAsk> askPages = [];
  AskChosenResult askChosen = const AskChosenResult(
    requestId: 'child1',
    token: 'chosen_tok_abcdefghijklmnopqrstuvwxyz0123456789',
    code: 'R-YS86B',
  );

  @override
  Future<AskSubmitted> submitAsk(Map<String, Object?> payload) async {
    await _record('submitPackageRequest', payload);
    return askSubmitted;
  }

  @override
  Future<PackageAsk> getAskByToken(String token) async {
    await _record('getPackageRequestByToken', {'askToken': token});
    if (askPages.isNotEmpty) {
      return askPages.length > 1 ? askPages.removeAt(0) : askPages.first;
    }
    final ask = askByToken;
    if (ask == null) {
      throw failure('failed-precondition', {'reason': 'ask_not_found'});
    }
    return ask;
  }

  @override
  Future<AskChosenResult> chooseOffer(Map<String, Object?> payload) async {
    await _record('confirmPackageEstimate', payload);
    return askChosen;
  }

  @override
  Future<AskSubmitted> askAgain(String token) async {
    await _record('confirmPackageEstimate', askAgainPayload(token));
    return askSubmitted;
  }

  @override
  Future<void> cancelAsk(String token) =>
      _record('confirmPackageEstimate', cancelAskPayload(token));

  @override
  Future<void> answerQuestion(Map<String, Object?> payload) =>
      _record('confirmPackageEstimate', payload);

  @override
  Future<void> askQuestion(Map<String, Object?> payload) =>
      _record('sendPackageEstimate', payload);

  /// What `askBetterPrice` / `answerBetterPrice` answer.
  Bargain? bargainAsked;
  BargainAnswered bargainAnswered = const BargainAnswered();

  @override
  Future<Bargain?> askBetterPrice(Map<String, Object?> payload) async {
    await _record('askBetterPrice', payload);
    return bargainAsked;
  }

  @override
  Future<BargainAnswered> answerBetterPrice(
    Map<String, Object?> payload,
  ) async {
    await _record('answerBetterPrice', payload);
    return bargainAnswered;
  }

  /// What `requestMessages` answers: the list, and the refusal a send gets.
  RequestMessagesList messagesList = const RequestMessagesList();
  RequestFailure? messageRefusal;

  @override
  Future<RequestMessagesList> listRequestMessages(
    Map<String, Object?> payload,
  ) async {
    await _record('requestMessages', payload);
    return messagesList;
  }

  @override
  Future<RequestMessage?> sendRequestMessage(
    Map<String, Object?> payload,
  ) async {
    await _record('requestMessages', payload);
    final refusal = messageRefusal;
    if (refusal != null) throw refusal;
    return RequestMessage(
      id: 'm${calls.length}',
      fromCustomer: true,
      isVoice: payload['kind'] == 'voice',
      text: '${payload['text'] ?? ''}',
    );
  }

  final myAsks = StreamController<List<AskSummary>>.broadcast();
  List<AskSummary>? initialMyAsks;
  final outcomes = StreamController<List<PackageRequest>>.broadcast();
  List<PackageRequest>? initialOutcomes;
  final askStats = StreamController<AskStats?>.broadcast();
  AskStats? initialAskStats;

  @override
  Stream<List<AskSummary>> watchMyAsks(String uid) async* {
    calls.add(('watchMyAsks', {'uid': uid}));
    final first = initialMyAsks;
    if (first != null) yield first;
    yield* myAsks.stream;
  }

  @override
  Stream<List<PackageRequest>> watchAskOutcomes(String businessId) async* {
    final first = initialOutcomes;
    if (first != null) yield first;
    yield* outcomes.stream;
  }

  @override
  Stream<AskStats?> watchAskStats(String businessId) async* {
    yield initialAskStats;
    yield* askStats.stream;
  }

  @override
  Stream<List<PackageRequest>> watchOpen(String businessId) async* {
    final first = initialOpen;
    if (first != null) yield first;
    yield* open.stream;
  }

  @override
  Future<RequestLockGrant> startEstimate({
    required String businessId,
    required String requestId,
    bool takeover = false,
  }) async {
    await _record('startPackageEstimate', {
      'businessId': businessId,
      'requestId': requestId,
      'takeover': takeover,
    });
    return grant;
  }

  @override
  Future<void> releaseEstimate({
    required String businessId,
    required String requestId,
  }) => _record('releasePackageEstimate', {'requestId': requestId});

  @override
  Future<EstimateSent> sendEstimate(Map<String, Object?> payload) async {
    await _record('sendPackageEstimate', payload);
    return sent;
  }

  @override
  Future<RequestConfirmed> confirmByPhone({
    required String businessId,
    required String requestId,
    required int version,
  }) async {
    await _record('confirmPackageRequestByPhone', {
      'requestId': requestId,
      'version': version,
    });
    return RequestConfirmed(confirmedVersion: version);
  }

  @override
  Future<void> decline({
    required String businessId,
    required String requestId,
    required String reason,
  }) => _record('declinePackageRequest', {
    'requestId': requestId,
    'reason': reason,
  });

  @override
  Future<void> cancel({
    required String businessId,
    required String requestId,
    required String reason,
  }) => _record('cancelPackageRequest', {
    'requestId': requestId,
    'reason': reason,
  });

  @override
  Future<RequestReceived> receive(Map<String, Object?> payload) async {
    await _record('receivePackageRequest', payload);
    return received;
  }

  /// What a code look-up finds; null refuses with `not_found`.
  PackageRequest? lookedUp;

  @override
  Future<PackageRequest> lookupByCode({
    required String businessId,
    required String code,
  }) async {
    await _record('receivePackageRequest', {
      'businessId': businessId,
      'action': 'lookup_code',
      'code': normalizeRequestCode(code),
    });
    final found = lookedUp;
    if (found == null) {
      throw const RequestFailure(
        RequestRefusal(code: 'not-found', reasons: ['not_found']),
      );
    }
    return found;
  }

  @override
  Stream<PackageRequestSettings> watchSettings(String businessId) =>
      Stream.value(settings);

  @override
  Future<RequestSettingsSaved> saveSettings(
    Map<String, Object?> payload,
  ) async {
    await _record('setPackageRequestSettings', payload);
    return const RequestSettingsSaved(
      requestSlug: 'conakry',
      requestLink: 'https://laawoldigital.com/r/conakry',
    );
  }

  @override
  Future<RequestLinkQr> linkQr(String businessId) async {
    await _record('getPackageRequestLinkQr', {'businessId': businessId});
    return qr;
  }

  /// The business's price list as the watcher first answers it.
  PackagePriceList priceList = PackagePriceList.empty;

  /// Pushes a newer price list to the open screen.
  final priceLists = StreamController<PackagePriceList>.broadcast();

  @override
  Stream<PackagePriceList> watchPriceList(String businessId) async* {
    yield priceList;
    yield* priceLists.stream;
  }

  @override
  Future<PackagePriceList> savePriceList({
    required String businessId,
    required Map<String, Object?> routes,
    required String weightUnit,
  }) async {
    await _record('setPackageRequestSettings', {
      'action': 'price_list',
      'businessId': businessId,
      'routes': routes,
      'weightUnit': weightUnit,
    });
    return priceList;
  }

  @override
  Future<PackagePriceList> markPriceListChecked(String businessId) async {
    await _record('setPackageRequestSettings', {
      'action': 'price_list_checked',
      'businessId': businessId,
    });
    return priceList;
  }

  /// What a refund or a resend answers (`payNow` as it then stands).
  RequestPayNow? payNowAnswer;

  @override
  Future<RequestPayNow?> payRefund({
    required String businessId,
    required String requestId,
    required int amountCents,
    required String reason,
  }) async {
    await _record('setPackageRequestSettings', {
      'action': 'pay_refund',
      'businessId': businessId,
      'requestId': requestId,
      'amountCents': amountCents,
      'reason': reason,
    });
    return payNowAnswer;
  }

  @override
  Future<RequestPayNow?> payResend({
    required String businessId,
    required String requestId,
  }) async {
    await _record('setPackageRequestSettings', {
      'action': 'pay_resend',
      'businessId': businessId,
      'requestId': requestId,
    });
    return payNowAnswer;
  }
}
