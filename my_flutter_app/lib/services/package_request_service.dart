import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';

import 'package_bargain.dart';
import 'business_activity_queries.dart'
    show
        packageAskOutcomesSpec,
        packageAsksMineSpec,
        packageRequestsMineSpec,
        packageRequestsOpenSpec,
        packageRequestsStartedSpec;
import 'business_price_list.dart';
import 'package_asks.dart';
import 'package_per_kg.dart' show KgPrice;
import 'package_requests.dart';
import 'request_draft_saver.dart'
    show requestDraftSaveAction, requestDraftSaveCallable;
import 'request_messages.dart';
import 'to_us_route.dart' show ToUsAnswer, toUsDirection, toUsDirections;
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

/// A request callable refused, or the call never got through. Screens map
/// [refusal] to their own words in both languages (`requestRefusalText`);
/// the server's English `message` is never shown.
class RequestFailure implements Exception {
  const RequestFailure(this.refusal);

  final RequestRefusal refusal;

  @override
  String toString() => 'RequestFailure(${refusal.code} ${refusal.reasons})';
}

/// What a callable threw, as the [RequestFailure] every request screen reads
/// (also `to_us_business_service.dart`).
RequestFailure requestFailureFrom(Object error) {
  if (error is RequestFailure) return error;
  if (error is FirebaseFunctionsException) {
    return RequestFailure(
      parseRequestRefusal(
        error.code,
        error.details,
        message: error.message ?? '',
      ),
    );
  }
  if (error is TimeoutException) {
    return const RequestFailure(RequestRefusal(code: 'unavailable'));
  }
  // A socket that never connected is the commonest case.
  final text = error.toString().toLowerCase();
  final offline =
      text.contains('socket') ||
      text.contains('network') ||
      text.contains('connection');
  return RequestFailure(
    RequestRefusal(code: offline ? 'unavailable' : 'unknown'),
  );
}

/// The estimate lock as `startPackageEstimate` granted it.
class RequestLockGrant {
  const RequestLockGrant({
    required this.lock,
    required this.version,
    this.usualRange,
    this.perKgPrice,
  });

  final RequestLock lock;

  /// An air request the scale prices: the price per kg this business
  /// remembered for the route (docs/PRICE_PER_KG.md), or null.
  final KgPrice? perKgPrice;

  /// A child of an ask: what similar packages usually go for (prices
  /// customers chose in the last 90 days), or null with too little history.
  final AskUsualRange? usualRange;

  /// The estimate's current version (0 when none).
  final int version;
}

class RequestConfirmed {
  const RequestConfirmed({
    required this.confirmedVersion,
    this.alreadyConfirmed = false,
  });

  final int confirmedVersion;
  final bool alreadyConfirmed;
}

class RequestSettingsSaved {
  const RequestSettingsSaved({
    required this.requestSlug,
    required this.requestLink,
    this.proof = const PackageProofSettings(),
    this.payNow,
    this.payNowChargeType = '',
    this.stripeConnected = false,
  });

  /// The Pay now switch as the server kept it (null when it did not say).
  final bool? payNow;

  /// What a card charge would be today: `direct` (the business's own
  /// Stripe) or `platform` (Laawol collects and pays out on Mondays).
  final String payNowChargeType;
  final bool stripeConnected;

  final String requestSlug;
  final String requestLink;

  /// The proof switches as the server stored them (echoed as `proof`).
  final PackageProofSettings proof;
}

class RequestLinkQr {
  const RequestLinkQr({required this.url, this.png});

  final String url;

  /// The 1024 px QR the server drew, or null when it sent none.
  final Uint8List? png;
}

/// "My requests" is two reads: what this account sends ([mine]) and what it
/// started for somebody else ([started]), each request once, newest first.
/// The first answer of [mine] is shown at once; [started] failing leaves it
/// as it is.
Stream<List<PackageRequest>> mergeMyRequests(
  Stream<List<PackageRequest>> mine,
  Stream<List<PackageRequest>> started,
) {
  List<PackageRequest>? sent;
  var others = const <PackageRequest>[];
  StreamSubscription<List<PackageRequest>>? a;
  StreamSubscription<List<PackageRequest>>? b;
  late final StreamController<List<PackageRequest>> out;
  void emit() {
    final first = sent;
    if (first == null) return;
    final ids = {for (final r in first) r.id};
    out.add(
      sortRequestsNewestFirst([
        ...first,
        for (final r in others)
          if (!ids.contains(r.id)) r,
      ]),
    );
  }

  out = StreamController<List<PackageRequest>>(
    onListen: () {
      a = mine.listen((list) {
        sent = list;
        emit();
      }, onError: out.addError);
      b = started.listen((list) {
        others = list;
        emit();
      }, onError: (Object _) {});
    },
    onCancel: () async {
      await a?.cancel();
      await b?.cancel();
    },
  );
  return out.stream;
}

/// Every call a request screen makes, behind one interface so each screen is
/// widget-tested with a fake (`test/fixtures/fake_package_requests.dart`).
abstract interface class PackageRequestService {
  // The customer.
  Future<RequestOptions> listOptions({String slug = ''});

  /// The businesses that fly from Guinea to the USA (docs/GUINEA_TO_USA.md
  /// §4.1): `listPackageRequestOptions {direction: "to_us"}`. Empty from an
  /// older server.
  Future<ToUsAnswer> listToUsOptions({String slug = ''});
  Future<RequestSubmitted> submit(Map<String, Object?> payload);

  /// The check before Send (docs/AI_REQUEST_CHECK.md §3):
  /// `checkPackageRequestDraft` with item facts only. Answers the server's
  /// raw data; the form validates it again (`readCheckResult`).
  Future<Object?> checkDraft(Map<String, Object?> input);
  Future<PackageRequest> getByToken(String token);
  Future<RequestConfirmed> confirmEstimate({
    required String token,
    required int version,
  });
  Future<void> declineEstimate({required String token, String reason = ''});

  /// "I will send less" (docs/DISCOUNT_FOR_EVERYTHING.md):
  /// `confirmPackageEstimate {action: "send_less"}`. [expectTotalCents] is
  /// the new price the customer saw; the server refuses (`price_changed`) if
  /// it would be another.
  Future<void> sendLess({
    required String token,
    required int version,
    required List<({String id, int quantity})> pieces,
    required int expectTotalCents,
  });

  /// What each business charges to pick up from [address]
  /// (`listPackageRequestOptions {action: "pickup_quote"}`), by business id;
  /// a business the server did not answer for is absent.
  Future<Map<String, PickupQuote>> pickupQuotes({
    required String address,
    required List<String> businessIds,
  });

  /// "Pick a new time": a new drop-off day and 2-hour window for an open
  /// bring-in request (`confirmPackageEstimate {action: "reschedule"}`).
  Future<RequestRescheduled> reschedule({
    required String token,
    required String plannedDate,
    required RequestTimeWindow window,
  });

  /// The signed-in customer's own requests, newest first.
  Stream<List<PackageRequest>> watchMine(String uid);

  // Ask several businesses (docs/ASK_BUSINESSES.md).

  /// `listPackageRequestOptions {action: "saveDraft"}`
  /// (docs/UNSENT_REQUESTS.md): what is typed so
  /// far. Callers ignore its errors.
  Future<void> saveDraft(Map<String, Object?> payload);

  /// `submitPackageRequest {ask: true}` ([submitAskPayload]).
  Future<AskSubmitted> submitAsk(Map<String, Object?> payload);

  /// The ask page (`getPackageRequestByToken {askToken}`).
  Future<PackageAsk> getAskByToken(String token);

  /// `confirmPackageEstimate {askToken, action: "choose"}`: also the switch
  /// to another business.
  Future<AskChosenResult> chooseOffer(Map<String, Object?> payload);

  /// `{action: "ask_again"}`: a new ask with the same content.
  Future<AskSubmitted> askAgain(String token);

  /// `{action: "cancel"}`: every open child closes.
  Future<void> cancelAsk(String token);

  /// `{action: "answer"}`: the customer's answer to a business's question.
  Future<void> answerQuestion(Map<String, Object?> payload);

  /// `sendPackageEstimate {action: "question"}`: the business's question.
  Future<void> askQuestion(Map<String, Object?> payload);

  /// "Ask for a better price" (docs/ASK_DISCOUNT.md): `askBetterPrice`.
  /// Answers the `bargain` the server stored.
  Future<Bargain?> askBetterPrice(Map<String, Object?> payload);

  /// The business's answer: `answerBetterPrice` (yes / counter / best).
  Future<BargainAnswered> answerBetterPrice(Map<String, Object?> payload);

  /// Voice and typed messages (docs/REQUEST_VOICE.md): `requestMessages`
  /// `action: "list"`. Marks the caller's side read.
  Future<RequestMessagesList> listRequestMessages(Map<String, Object?> payload);

  /// `requestMessages` `action: "send"` (text or voice); answers the message.
  Future<RequestMessage?> sendRequestMessage(Map<String, Object?> payload);

  /// The signed-in customer's own asks, newest first.
  Stream<List<AskSummary>> watchMyAsks(String uid);

  /// A business's recent asks that ended for it (newest first).
  Stream<List<PackageRequest>> watchAskOutcomes(String businessId);

  /// The business's own ask counters; null before the first ask.
  Stream<AskStats?> watchAskStats(String businessId);

  /// One request document (the sender, or the business's staff).
  Stream<PackageRequest?> watchRequest(String requestId);

  /// Uploads one compressed photo to the caller's own folder and answers its
  /// Storage path.
  Future<String> uploadPhoto({
    required String businessId,
    required Uint8List bytes,
    required String contentType,
  });

  /// A download URL for a photo path (staff, or its uploader).
  Future<String> photoUrl(String path);

  /// The customer sends the photo a business asked for: one compressed
  /// JPEG / PNG / WebP, under 2 MB. With the link's [token] (the page was
  /// opened from the WhatsApp button) it goes through
  /// `addPackageRequestPhotoByToken {token, pieceId, imageBase64}`, which
  /// needs no account; without one, through `addPackageRequestPhoto
  /// {requestId, pieceId, imageBase64}`.
  Future<RequestPhotoAdded> addRequestPhoto({
    required String requestId,
    required String pieceId,
    required Uint8List bytes,
    String token = '',
  });

  /// "Send now, add the photo later" on a request sent to several
  /// businesses (`addPackageRequestPhotoByToken {askToken, imageBase64}`):
  /// one photo, shared with every business asked. The link token is the
  /// capability, so no sign-in is needed.
  Future<void> addAskPhoto({
    required String askToken,
    required Uint8List bytes,
    String requestId = '',
    String pieceId = '',
  });

  /// The business asks the customer for a photo
  /// (`askPackageRequestPhoto {businessId, requestId, note}`).
  Future<RequestPhotoAsked> askForPhoto({
    required String businessId,
    required String requestId,
    String note = '',
  });

  // The business.
  Stream<List<PackageRequest>> watchOpen(String businessId);
  Future<RequestLockGrant> startEstimate({
    required String businessId,
    required String requestId,
    bool takeover = false,
  });
  Future<void> releaseEstimate({
    required String businessId,
    required String requestId,
  });
  Future<EstimateSent> sendEstimate(Map<String, Object?> payload);
  Future<RequestConfirmed> confirmByPhone({
    required String businessId,
    required String requestId,
    required int version,
  });
  Future<void> decline({
    required String businessId,
    required String requestId,
    required String reason,
  });
  Future<void> cancel({
    required String businessId,
    required String requestId,
    required String reason,
  });
  Future<RequestReceived> receive(Map<String, Object?> payload);

  /// The counter's look-up of a request by the code the customer brought
  /// (docs/AIR_PACKAGES.md §4.10): the request whatever its status, or
  /// a [RequestFailure] with reason `not_found` (also for another
  /// business's code).
  Future<PackageRequest> lookupByCode({
    required String businessId,
    required String code,
  });
  Stream<PackageRequestSettings> watchSettings(String businessId);
  Future<RequestSettingsSaved> saveSettings(Map<String, Object?> payload);
  Future<RequestLinkQr> linkQr(String businessId);

  /// The business's price list (docs/PACKAGE_PRICE_LIST.md); a business
  /// that never saved one reads as [PackagePriceList.empty].
  Stream<PackagePriceList> watchPriceList(String businessId);

  /// Saves the whole `routes` map and the list's one [weightUnit] ("lb" or
  /// "kg", docs/SHIPPING_SIMPLE_HOME.md K1; owner / admin); answers what the server
  /// stored, or throws a [RequestFailure] whose reasons are the
  /// `PRICE_LIST_MESSAGES` codes.
  Future<PackagePriceList> savePriceList({
    required String businessId,
    required Map<String, Object?> routes,
    required String weightUnit,
  });

  /// "Looks right": the business checked a list Laawol set up.
  Future<PackagePriceList> markPriceListChecked(String businessId);

  /// Pay now (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §3): refunds [amountCents]
  /// of what the card paid (`setPackageRequestSettings {action:
  /// "pay_refund"}`); answers the request's `payNow` as it now stands.
  Future<RequestPayNow?> payRefund({
    required String businessId,
    required String requestId,
    required int amountCents,
    required String reason,
  });

  /// Sends the payment link again (`{action: "pay_resend"}`).
  Future<RequestPayNow?> payResend({
    required String businessId,
    required String requestId,
  });
}

/// The real thing: the callables of §8.5 / §8.6 (through
/// [callContainerCallable], which retries one App Check refusal with a fresh
/// token), Firestore for live documents, Storage for photos.
class FirebasePackageRequestService implements PackageRequestService {
  FirebasePackageRequestService({
    ContainerCallableCaller? caller,
    FirebaseFirestore? firestore,
    FirebaseStorage? storage,
    FirebaseAuth? auth,
  }) : _caller = caller ?? callContainerCallable,
       _firestoreOverride = firestore,
       _storageOverride = storage,
       _authOverride = auth;

  final ContainerCallableCaller _caller;
  final FirebaseFirestore? _firestoreOverride;
  final FirebaseStorage? _storageOverride;
  final FirebaseAuth? _authOverride;

  FirebaseFirestore get _db => _firestoreOverride ?? FirebaseFirestore.instance;
  FirebaseStorage get _storage => _storageOverride ?? FirebaseStorage.instance;
  FirebaseAuth get _auth => _authOverride ?? FirebaseAuth.instance;

  Future<Object?> _call(String name, Map<String, Object?> payload) async {
    try {
      return await _caller(name, payload);
    } catch (error) {
      throw requestFailureFrom(error);
    }
  }

  // The token callables (get / confirm / decline) need no sign-in: the
  // token is the capability (§8.1), so a phone with no session calls them
  // as it is.

  @override
  Future<ToUsAnswer> listToUsOptions({String slug = ''}) async =>
      ToUsAnswer.fromResponse(
        await _call('listPackageRequestOptions', {
          'direction': toUsDirection,
          'hidesBusinessNames': true,
          if (slug.trim().isNotEmpty) 'slug': slug.trim(),
        }),
      );

  @override
  Future<RequestOptions> listOptions({String slug = ''}) async =>
      RequestOptions.fromResponse(
        await _call('listPackageRequestOptions', {
          ...requestOptionsAbilities,
          if (slug.trim().isNotEmpty) 'slug': slug.trim(),
        }),
      );

  /// A signed-out phone gets a guest (anonymous) session before its first
  /// photo or its Send, so asking for an estimate never needs an account.
  Future<void> _ensureSession() async {
    if (_auth.currentUser == null) await _auth.signInAnonymously();
  }

  @override
  Future<Object?> checkDraft(Map<String, Object?> input) async {
    await _ensureSession();
    return _call('checkPackageRequestDraft', input);
  }

  @override
  Future<RequestSubmitted> submit(Map<String, Object?> payload) async {
    await _ensureSession();
    return RequestSubmitted.fromResponse(
      await _call('submitPackageRequest', payload),
    );
  }

  @override
  Future<void> saveDraft(Map<String, Object?> payload) async {
    await _ensureSession();
    await _call(requestDraftSaveCallable, {
      'action': requestDraftSaveAction,
      ...payload,
    });
  }

  @override
  Future<PackageRequest> getByToken(String token) async {
    final data = await _call('getPackageRequestByToken', {
      'token': token,
      'directions': toUsDirections,
      'perKgAware': true,
    });
    final m = data is Map ? data : const {};
    final request = m['request'];
    if (request is! Map) {
      throw const RequestFailure(
        RequestRefusal(code: 'not-found', reasons: ['request_not_found']),
      );
    }
    return PackageRequest.fromMap('', {
      for (final e in request.entries) e.key.toString(): e.value,
    });
  }

  @override
  Future<RequestConfirmed> confirmEstimate({
    required String token,
    required int version,
  }) async {
    final data = await _call('confirmPackageEstimate', {
      'token': token,
      'version': version,
    });
    final m = data is Map ? data : const {};
    return RequestConfirmed(
      confirmedVersion: (m['confirmedVersion'] as num?)?.toInt() ?? version,
      alreadyConfirmed: m['alreadyConfirmed'] == true,
    );
  }

  @override
  Future<void> sendLess({
    required String token,
    required int version,
    required List<({String id, int quantity})> pieces,
    required int expectTotalCents,
  }) async {
    await _call('confirmPackageEstimate', {
      'token': token,
      'action': 'send_less',
      'version': version,
      'pieces': [
        for (final p in pieces) {'id': p.id, 'quantity': p.quantity},
      ],
      'expectTotalCents': expectTotalCents,
    });
  }

  @override
  Future<void> declineEstimate({
    required String token,
    String reason = '',
  }) async {
    await _call('declinePackageEstimate', {
      'token': token,
      if (reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
  }

  @override
  Future<Map<String, PickupQuote>> pickupQuotes({
    required String address,
    required List<String> businessIds,
  }) async => PickupQuote.fromResponse(
    await _call('listPackageRequestOptions', {
      'action': 'pickup_quote',
      'address': address,
      'businessIds': businessIds,
    }),
  );

  @override
  Future<RequestRescheduled> reschedule({
    required String token,
    required String plannedDate,
    required RequestTimeWindow window,
  }) async => RequestRescheduled.fromResponse(
    await _call('confirmPackageEstimate', {
      'token': token,
      'action': 'reschedule',
      'plannedDate': plannedDate,
      'plannedWindow': {'from': window.from, 'to': window.to},
    }),
  );

  @override
  Future<AskSubmitted> submitAsk(Map<String, Object?> payload) async {
    await _ensureSession();
    return AskSubmitted.fromResponse(
      await _call('submitPackageRequest', payload),
    );
  }

  @override
  Future<PackageAsk> getAskByToken(String token) async {
    // partialAware: this app shows refused lines itself, so the server
    // keeps "Cannot take: X." out of the note (docs/REQUEST_FIXES.md §3).
    final data = await _call('getPackageRequestByToken', {
      'askToken': token,
      'partialAware': true,
      // This app shows a price per kg and each device's price itself, so
      // the server keeps the words for older apps out of the note
      // (docs/PRICE_PER_KG.md).
      'perKgAware': true,
    });
    final m = data is Map ? data : const {};
    final ask = m['ask'];
    if (ask is! Map) {
      throw const RequestFailure(
        RequestRefusal(code: 'not-found', reasons: ['ask_not_found']),
      );
    }
    return PackageAsk.fromMap(ask, deviceNow: DateTime.now());
  }

  @override
  Future<AskChosenResult> chooseOffer(Map<String, Object?> payload) async =>
      AskChosenResult.fromResponse(
        await _call('confirmPackageEstimate', payload),
      );

  @override
  Future<AskSubmitted> askAgain(String token) async =>
      AskSubmitted.fromResponse(
        await _call('confirmPackageEstimate', askAgainPayload(token)),
      );

  @override
  Future<void> cancelAsk(String token) async {
    await _call('confirmPackageEstimate', cancelAskPayload(token));
  }

  @override
  Future<void> answerQuestion(Map<String, Object?> payload) async {
    await _call('confirmPackageEstimate', payload);
  }

  @override
  Future<void> askQuestion(Map<String, Object?> payload) async {
    await _call('sendPackageEstimate', payload);
  }

  @override
  Future<Bargain?> askBetterPrice(Map<String, Object?> payload) async {
    final data = await _call('askBetterPrice', payload);
    return Bargain.fromMap(data is Map ? data['bargain'] : null);
  }

  @override
  Future<BargainAnswered> answerBetterPrice(
    Map<String, Object?> payload,
  ) async =>
      BargainAnswered.fromResponse(await _call('answerBetterPrice', payload));

  @override
  Future<RequestMessagesList> listRequestMessages(
    Map<String, Object?> payload,
  ) async =>
      RequestMessagesList.fromResponse(await _call('requestMessages', payload));

  @override
  Future<RequestMessage?> sendRequestMessage(
    Map<String, Object?> payload,
  ) async {
    final data = await _call('requestMessages', payload);
    return RequestMessage.fromMap(data is Map ? data['message'] : null);
  }

  @override
  Stream<List<AskSummary>> watchMyAsks(String uid) => packageAsksMineSpec(uid)
      .build(_db)
      .snapshots()
      .map(
        (snap) => [
          for (final d in snap.docs) AskSummary.fromMap(d.id, d.data()),
        ],
      );

  @override
  Stream<List<PackageRequest>> watchAskOutcomes(String businessId) =>
      packageAskOutcomesSpec(businessId)
          .build(_db)
          .snapshots()
          .map(
            (snap) => [
              for (final d in snap.docs) PackageRequest.fromMap(d.id, d.data()),
            ],
          );

  @override
  Stream<AskStats?> watchAskStats(String businessId) => _db
      .collection('packageAskStats')
      .doc(businessId)
      .snapshots()
      .map((doc) => doc.exists ? AskStats.fromMap(doc.data()) : null);

  List<PackageRequest> _rows(QuerySnapshot<Map<String, dynamic>> snap) =>
      sortRequestsNewestFirst([
        for (final d in snap.docs) PackageRequest.fromMap(d.id, d.data()),
      ]);

  @override
  Stream<List<PackageRequest>> watchMine(String uid) => mergeMyRequests(
    packageRequestsMineSpec(uid).build(_db).snapshots().map(_rows),
    packageRequestsStartedSpec(uid).build(_db).snapshots().map(_rows),
  );

  @override
  Stream<PackageRequest?> watchRequest(String requestId) =>
      _db.collection('packageRequests').doc(requestId).snapshots().map((doc) {
        final data = doc.data();
        return data == null ? null : PackageRequest.fromMap(doc.id, data);
      });

  @override
  Future<String> uploadPhoto({
    required String businessId,
    required Uint8List bytes,
    required String contentType,
  }) async {
    await _ensureSession();
    final uid = _auth.currentUser?.uid ?? '';
    if (uid.isEmpty) {
      throw const RequestFailure(RequestRefusal(code: 'unauthenticated'));
    }
    final path = requestPhotoPath(
      businessId: businessId,
      uploaderUid: uid,
      fileId: newRequestPhotoId(),
      contentType: contentType,
    );
    try {
      await _storage
          .ref(path)
          .putData(bytes, SettableMetadata(contentType: contentType))
          .timeout(const Duration(seconds: 60));
    } on TimeoutException {
      throw const RequestFailure(RequestRefusal(code: 'unavailable'));
    } on FirebaseException catch (error) {
      throw RequestFailure(
        RequestRefusal(
          code: error.code == 'unauthorized'
              ? 'permission-denied'
              : 'unavailable',
          reasons: const ['photo_invalid'],
        ),
      );
    }
    return path;
  }

  /// One lookup per photo path for the whole app session: every screen
  /// makes its own service, and the thumbnails were asking Storage for the
  /// same path's metadata again on every rebuild (~8 times per screen).
  static final RequestPhotoUrlCache _photoUrls = RequestPhotoUrlCache(
    (path) => FirebaseStorage.instance.ref(path).getDownloadURL(),
  );

  @override
  Future<String> photoUrl(String path) => _storageOverride == null
      ? _photoUrls.get(path)
      : _storage.ref(path).getDownloadURL();

  @override
  Future<RequestPhotoAdded> addRequestPhoto({
    required String requestId,
    required String pieceId,
    required Uint8List bytes,
    String token = '',
  }) async => RequestPhotoAdded.fromResponse(
    token.isNotEmpty
        ? await _call('addPackageRequestPhotoByToken', {
            'token': token,
            'pieceId': pieceId,
            'imageBase64': base64Encode(bytes),
          })
        : await _call('addPackageRequestPhoto', {
            'requestId': requestId,
            'pieceId': pieceId,
            'imageBase64': base64Encode(bytes),
          }),
    pieceId,
  );

  @override
  Future<void> addAskPhoto({
    required String askToken,
    required Uint8List bytes,
    String requestId = '',
    String pieceId = '',
  }) async {
    await _call('addPackageRequestPhotoByToken', {
      'askToken': askToken,
      'imageBase64': base64Encode(bytes),
      // The photo a question about one item asked for
      // (docs/REQUEST_FIXES.md §1): the server puts it on that item.
      if (requestId.isNotEmpty && pieceId.isNotEmpty) 'requestId': requestId,
      if (requestId.isNotEmpty && pieceId.isNotEmpty) 'pieceId': pieceId,
    });
  }

  @override
  Future<RequestPhotoAsked> askForPhoto({
    required String businessId,
    required String requestId,
    String note = '',
  }) async => RequestPhotoAsked.fromResponse(
    await _call('askPackageRequestPhoto', {
      'businessId': businessId,
      'requestId': requestId,
      if (note.trim().isNotEmpty) 'note': note.trim(),
    }),
  );

  @override
  Stream<List<PackageRequest>> watchOpen(String businessId) =>
      packageRequestsOpenSpec(businessId).build(_db).snapshots().map(_rows);

  @override
  Future<RequestLockGrant> startEstimate({
    required String businessId,
    required String requestId,
    bool takeover = false,
  }) async {
    final data = await _call('startPackageEstimate', {
      'businessId': businessId,
      'requestId': requestId,
      if (takeover) 'takeover': true,
    });
    final m = data is Map ? data : const {};
    final lock =
        RequestLock.fromMap(m['lock']) ??
        const RequestLock(uid: '', name: '', untilMs: 0);
    return RequestLockGrant(
      lock: lock,
      version: (m['version'] as num?)?.toInt() ?? 0,
      usualRange: AskUsualRange.fromMap(m['usualRange']),
      perKgPrice: KgPrice.read(m['perKgPrice']),
    );
  }

  @override
  Future<void> releaseEstimate({
    required String businessId,
    required String requestId,
  }) async {
    await _call('releasePackageEstimate', {
      'businessId': businessId,
      'requestId': requestId,
    });
  }

  @override
  Future<EstimateSent> sendEstimate(Map<String, Object?> payload) async =>
      EstimateSent.fromResponse(await _call('sendPackageEstimate', payload));

  @override
  Future<RequestConfirmed> confirmByPhone({
    required String businessId,
    required String requestId,
    required int version,
  }) async {
    final data = await _call('confirmPackageRequestByPhone', {
      'businessId': businessId,
      'requestId': requestId,
      'version': version,
    });
    final m = data is Map ? data : const {};
    return RequestConfirmed(
      confirmedVersion: version,
      alreadyConfirmed: m['alreadyConfirmed'] == true,
    );
  }

  @override
  Future<void> decline({
    required String businessId,
    required String requestId,
    required String reason,
  }) async {
    await _call('declinePackageRequest', {
      'businessId': businessId,
      'requestId': requestId,
      'reason': reason.trim(),
    });
  }

  @override
  Future<void> cancel({
    required String businessId,
    required String requestId,
    required String reason,
  }) async {
    await _call('cancelPackageRequest', {
      'businessId': businessId,
      'requestId': requestId,
      'reason': reason.trim(),
    });
  }

  @override
  Future<RequestReceived> receive(Map<String, Object?> payload) async =>
      RequestReceived.fromResponse(
        await _call('receivePackageRequest', payload),
      );

  @override
  Future<PackageRequest> lookupByCode({
    required String businessId,
    required String code,
  }) async => requestFromLookup(
    await _call(
      'receivePackageRequest',
      lookupRequestCodePayload(businessId: businessId, code: code),
    ),
  );

  @override
  Stream<PackageRequestSettings> watchSettings(String businessId) => _db
      .collection('businesses')
      .doc(businessId)
      .snapshots()
      .map(
        (doc) => PackageRequestSettings.fromBusiness(doc.data() ?? const {}),
      );

  @override
  Future<RequestSettingsSaved> saveSettings(
    Map<String, Object?> payload,
  ) async {
    final data = await _call('setPackageRequestSettings', payload);
    final m = data is Map ? data : const {};
    return RequestSettingsSaved(
      requestSlug: (m['requestSlug'] ?? '').toString(),
      requestLink: (m['requestLink'] ?? '').toString(),
      proof: PackageProofSettings.fromMap(m['proof']),
      payNow: m['payNow'] is bool ? m['payNow'] as bool : null,
      payNowChargeType: (m['payNowChargeType'] ?? '').toString(),
      stripeConnected: m['stripeConnected'] == true,
    );
  }

  @override
  Future<RequestLinkQr> linkQr(String businessId) async {
    final data = await _call('getPackageRequestLinkQr', {
      'businessId': businessId,
    });
    final m = data is Map ? data : const {};
    return RequestLinkQr(
      url: (m['url'] ?? '').toString(),
      png: decodePngDataUrl((m['pngDataUrl'] ?? '').toString()),
    );
  }

  @override
  Stream<PackagePriceList> watchPriceList(String businessId) => _db
      .collection('packagePriceLists')
      .doc(businessId)
      .snapshots()
      .map(
        (doc) => doc.exists
            ? PackagePriceList.fromMap(doc.data())
            : PackagePriceList.empty,
      );

  @override
  Future<PackagePriceList> savePriceList({
    required String businessId,
    required Map<String, Object?> routes,
    required String weightUnit,
  }) async {
    final data = await _call('setPackageRequestSettings', {
      'action': 'price_list',
      'businessId': businessId,
      'routes': routes,
      'weightUnit': weightUnit,
    });
    return PackagePriceList.fromMap(data is Map ? data['priceList'] : null);
  }

  @override
  Future<PackagePriceList> markPriceListChecked(String businessId) async {
    final data = await _call('setPackageRequestSettings', {
      'action': 'price_list_checked',
      'businessId': businessId,
    });
    return PackagePriceList.fromMap(data is Map ? data['priceList'] : null);
  }

  @override
  Future<RequestPayNow?> payRefund({
    required String businessId,
    required String requestId,
    required int amountCents,
    required String reason,
  }) async {
    final data = await _call('setPackageRequestSettings', {
      'action': 'pay_refund',
      'businessId': businessId,
      'requestId': requestId,
      'amountCents': amountCents,
      'reason': reason.trim(),
    });
    return RequestPayNow.fromMap(data is Map ? data['payNow'] : null);
  }

  @override
  Future<RequestPayNow?> payResend({
    required String businessId,
    required String requestId,
  }) async {
    final data = await _call('setPackageRequestSettings', {
      'action': 'pay_resend',
      'businessId': businessId,
      'requestId': requestId,
    });
    return RequestPayNow.fromMap(data is Map ? data['payNow'] : null);
  }
}

/// The bytes of a `data:image/png;base64,...` URL, or null.
Uint8List? decodePngDataUrl(String dataUrl) {
  final comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:image/') || comma < 0) return null;
  try {
    return base64Decode(dataUrl.substring(comma + 1));
  } catch (_) {
    return null;
  }
}

/// Download URLs of request photos by Storage path, each looked up once:
/// the same path asked again shares the first lookup. A failed lookup is
/// forgotten so the next ask tries again. Holds at most [maxEntries] paths,
/// dropping the oldest.
class RequestPhotoUrlCache {
  RequestPhotoUrlCache(this._fetch, {this.maxEntries = 300});

  final Future<String> Function(String path) _fetch;
  final int maxEntries;
  final Map<String, Future<String>> _byPath = {};

  /// Paths looked up (or being looked up) right now.
  int get length => _byPath.length;

  Future<String> get(String path) {
    final known = _byPath[path];
    if (known != null) return known;
    while (_byPath.length >= maxEntries && _byPath.isNotEmpty) {
      _byPath.remove(_byPath.keys.first);
    }
    final lookup = _fetch(path).catchError((Object error, StackTrace stack) {
      _byPath.remove(path);
      Error.throwWithStackTrace(error, stack);
    });
    _byPath[path] = lookup;
    return lookup;
  }
}
