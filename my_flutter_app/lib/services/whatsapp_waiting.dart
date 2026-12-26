import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';

// WhatsApp "waiting for your reply" counters (docs/WHATSAPP_WAITING.md).
// The server keeps the numbers; the app only reads them live:
//   businesses/{businessId}/supportCounters/whatsapp {waiting}
//   appConfig/whatsappWaiting {laawolWaiting}
// A missing doc, a missing field or a read error all mean 0.

/// What a badge shows for [count]: nothing at 0, the number up to 9, "9+"
/// above.
String waitingBadgeText(int count) {
  if (count <= 0) return '';
  return count > 9 ? '9+' : '$count';
}

/// A counter field as a whole number >= 0 (anything else is 0).
int waitingCountFrom(Object? value) {
  if (value is num && value.isFinite && value > 0) return value.floor();
  return 0;
}

/// The live counters. Streams never error: a failed read is 0.
abstract interface class WhatsAppWaitingFeed {
  /// How many of the business's customers wait for its reply.
  Stream<int> businessWaiting(String businessId);

  /// How many conversations that came through Laawol wait (platform admins).
  Stream<int> laawolWaiting();
}

class FirestoreWhatsAppWaitingFeed implements WhatsAppWaitingFeed {
  FirestoreWhatsAppWaitingFeed({FirebaseFirestore? firestore})
    : _firestore = firestore;

  final FirebaseFirestore? _firestore;

  FirebaseFirestore get _db => _firestore ?? FirebaseFirestore.instance;

  Stream<int> _count(
    DocumentReference<Map<String, dynamic>> ref,
    String field,
  ) {
    return ref
        .snapshots()
        .map((snap) => waitingCountFrom(snap.data()?[field]))
        .transform(
          StreamTransformer<int, int>.fromHandlers(
            handleError: (_, _, sink) => sink.add(0),
          ),
        );
  }

  @override
  Stream<int> businessWaiting(String businessId) => _count(
    _db
        .collection('businesses')
        .doc(businessId)
        .collection('supportCounters')
        .doc('whatsapp'),
    'waiting',
  );

  @override
  Stream<int> laawolWaiting() => _count(
    _db.collection('appConfig').doc('whatsappWaiting'),
    'laawolWaiting',
  );
}
