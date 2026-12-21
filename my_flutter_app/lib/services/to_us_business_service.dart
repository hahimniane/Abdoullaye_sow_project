import 'package:cloud_firestore/cloud_firestore.dart';

import 'package_request_service.dart' show requestFailureFrom;
import 'to_us_business.dart';
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

/// The business's Guinea -> USA calls (docs/GUINEA_TO_USA.md sections 4.4 and
/// 4.5), behind an interface so the screens are tested with a fake. Both
/// saves throw a `RequestFailure` when the server refuses.
abstract interface class ToUsBusinessService {
  /// The business's route, kept current.
  Stream<ToUsBizRoute> watchRoute(String businessId);

  /// Saves the route ([toUsBizRoutePayload]); answers it as stored.
  Future<ToUsBizRoute> saveRoute(Map<String, Object?> payload);

  /// Saves how one package reaches its receiver ([toUsBizHandoverPayload]).
  Future<void> saveHandover(Map<String, Object?> payload);
}

class FirebaseToUsBusinessService implements ToUsBusinessService {
  const FirebaseToUsBusinessService({
    ContainerCallableCaller caller = callContainerCallable,
    FirebaseFirestore? firestore,
  }) : _caller = caller,
       _firestore = firestore;

  final ContainerCallableCaller _caller;
  final FirebaseFirestore? _firestore;

  Future<Object?> _call(Map<String, Object?> payload) async {
    try {
      return await _caller('setPackageRequestSettings', payload);
    } catch (error) {
      throw requestFailureFrom(error);
    }
  }

  /// From the business document, which every staff member may read (the
  /// callable's read is the owner's alone).
  @override
  Stream<ToUsBizRoute> watchRoute(String businessId) =>
      (_firestore ?? FirebaseFirestore.instance)
          .collection('businesses')
          .doc(businessId)
          .snapshots()
          .map((doc) => ToUsBizRoute.fromRoutes(doc.data()?['toUsRoutes']));

  @override
  Future<ToUsBizRoute> saveRoute(Map<String, Object?> payload) async {
    final data = await _call(payload);
    return ToUsBizRoute.fromRoutes(data is Map ? data['routes'] : null);
  }

  @override
  Future<void> saveHandover(Map<String, Object?> payload) async {
    await _call(payload);
  }
}
