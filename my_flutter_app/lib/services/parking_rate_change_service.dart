import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';

import 'parking_discount_service.dart'
    show ParkingDiscountFailure, parseParkingDiscountFailure;
import 'waiting_package_service.dart'
    show ContainerCallableCaller, callContainerCallable;

/// The two rate actions on `updateBusinessParkingEntry` (no new function;
/// docs/PARKING_RATE_CHANGE.md), through the same caller the discount
/// service uses. A refusal is a [ParkingDiscountFailure] whose `reason` is
/// the server's code (`rate_same`, `rate_below_paid`...).
class ParkingRateChangeService {
  const ParkingRateChangeService({this.caller = callContainerCallable});

  static const callable = 'updateBusinessParkingEntry';

  final ContainerCallableCaller caller;

  Future<void> _call(Map<String, Object?> payload) async {
    try {
      await caller(callable, payload).timeout(const Duration(seconds: 60));
    } on FirebaseFunctionsException catch (error) {
      final failure = parseParkingDiscountFailure(
        error.code,
        error.details,
        error.message,
      );
      final message = (error.message ?? '').trim();
      // The reason is details.reason; the message is the fallback.
      throw failure.reason.isEmpty && RegExp(r'^[a-z_]+$').hasMatch(message)
          ? ParkingDiscountFailure(code: failure.code, reason: message)
          : failure;
    } on ParkingDiscountFailure {
      rethrow;
    } on TimeoutException {
      throw const ParkingDiscountFailure(code: 'unavailable');
    } catch (error) {
      final text = error.toString().toLowerCase();
      final offline =
          text.contains('socket') ||
          text.contains('network') ||
          text.contains('connection');
      throw ParkingDiscountFailure(code: offline ? 'unavailable' : 'unknown');
    }
  }

  /// `rate_change`: the daily rate becomes [dailyRateCents] from
  /// [fromDayKey]. [parkingRateId] only when a rate card was picked.
  Future<void> change({
    required String entryId,
    required String fromDayKey,
    required int dailyRateCents,
    String parkingRateId = '',
  }) => _call({
    'action': 'rate_change',
    'entryId': entryId,
    'fromDayKey': fromDayKey,
    'dailyRateCents': dailyRateCents,
    if (parkingRateId.isNotEmpty) 'parkingRateId': parkingRateId,
  });

  /// `rate_change_undo`: the change moves to history.
  Future<void> undo({required String entryId, required String changeId}) =>
      _call({
        'action': 'rate_change_undo',
        'entryId': entryId,
        'changeId': changeId,
      });
}
