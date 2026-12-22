import 'package:cloud_firestore/cloud_firestore.dart';

import 'arrive_by.dart';

/// The business's saved "Arrives in about" for a destination and mode
/// (docs/ARRIVE_BY.md section 3): `businesses/{id}.transitDefaults[key]`.
/// Handing one to the price screen also makes the drop-down required (an
/// older business app, or a test without one, sends no transit).
abstract interface class ArriveSource {
  Future<Transit?> defaultFor(String businessId, String key);
}

/// The saved default out of a business document's data, null when absent.
Transit? transitDefaultOf(Map<String, dynamic>? business, String key) {
  final defaults = business?['transitDefaults'];
  return defaults is Map ? Transit.read(defaults[key]) : null;
}

class FirebaseArriveSource implements ArriveSource {
  const FirebaseArriveSource();

  @override
  Future<Transit?> defaultFor(String businessId, String key) async {
    final doc = await FirebaseFirestore.instance
        .collection('businesses')
        .doc(businessId)
        .get();
    return transitDefaultOf(doc.data(), key);
  }
}
