/// The words and small pieces every package-request screen shares: status
/// labels, pieces in words, days and hours, refusals in both languages, the
/// reason dialog and the photo thumbnails.
library;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../screens/containers_screen.dart' show containerErrorText;
import '../services/container_manifest.dart' show containerRefusalCodes;
import '../services/business_price_list.dart' show priceLbText;
import '../services/package_cars.dart';
import '../services/package_price_list.dart' show unitOf;
import '../services/package_coming_today.dart' show requestWindowTextOf;
import '../services/package_price_list.dart' show priceCategoryOf;
import '../services/estimate_display.dart';
import '../services/package_asks.dart' show AskPriceRaise;
import '../services/package_request_service.dart';
import '../services/package_inside.dart' show InsideView;
import '../services/package_per_kg.dart' show PerKgOffer;
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'app_back_button.dart';
import 'box_size_widgets.dart' show boxPieceLabel;
import 'lot_sheets.dart';
import 'package_inside_picker.dart' show insideName;
import 'per_kg_widgets.dart';
import 'price_clarity.dart';
import 'proof_refusal_text.dart';

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

String requestPieceKindLabel(AppLocalizations l10n, String kind) =>
    switch (kind) {
      requestPieceBarrel => l10n.prqKindBarrel,
      requestPieceBox => l10n.prqKindBox,
      requestPieceCar => l10n.odrCarTitle,
      _ => l10n.prqKindOther,
    };

IconData requestPieceKindIcon(String kind) => switch (kind) {
  requestPieceBarrel => Icons.propane_tank_outlined,
  requestPieceBox => Icons.inventory_2_outlined,
  requestPieceCar => Icons.directions_car_outlined,
  _ => Icons.category_outlined,
};

/// The fixed words of a car summary, in the reader's language.
CarWords carWords(AppLocalizations l10n) => CarWords(
  car: l10n.odrCarTitle,
  runsYes: l10n.odrRunsYesShort,
  runsNo: l10n.odrRunsNoShort,
  vin: l10n.odrVinLine('{vin}'),
  open: l10n.odrTransportOpen,
  enclosed: l10n.odrTransportEnclosed,
);

/// What a piece is, in a word or the customer's own.
String requestPieceTitle(AppLocalizations l10n, RequestPiece piece) =>
    piece.description.isNotEmpty
    ? piece.description
    : requestPieceKindLabel(l10n, piece.kind);

/// A piece priced from a list as the customer's language writes it: "2 ×
/// Phone", "Vêtements et tissus · 50 lb"; any other piece as
/// [requestPieceTitle].
String requestPieceListTitle(
  AppLocalizations l10n,
  RequestPiece piece,
  String languageCode,
) {
  final price = piece.price;
  if (price == null) {
    if (piece.isSizedBox) {
      // A box nobody priced (Extra large, or a size the business left
      // blank): the business quotes it.
      final label = boxPieceLabel(l10n, piece.boxSize);
      final count = piece.quantity ?? 1;
      return count > 1 ? l10n.boxQuantityLine(count, label) : label;
    }
    return requestPieceTitle(l10n, piece);
  }
  switch (price['source']) {
    case 'item':
      final quantity = price['quantity'];
      final label = (price['label'] ?? '').toString();
      return quantity is num && quantity > 1
          ? '${quantity.toInt()} × $label'
          : label;
    case 'per_lb':
      final category = priceCategoryOf((price['categoryId'] ?? '').toString());
      final lb = price['weightLb'];
      return category == null || lb is! num
          ? requestPieceTitle(l10n, piece)
          : '${category.label(languageCode)} · ${priceLbText(lb)} '
                '${unitOf(price)}';
    case 'barrel':
      return l10n.prqKindBarrel;
    case 'box_size':
      // "2 × Medium box" in the reader's language (the server's label is
      // English).
      final id = (price['boxSize'] ?? piece.boxSize).toString();
      final label = boxPieceLabel(l10n, id);
      final quantity = price['quantity'];
      return quantity is num && quantity > 1
          ? l10n.boxQuantityLine(quantity.toInt(), label)
          : label;
  }
  return requestPieceTitle(l10n, piece);
}

/// A piece the customer is about to send, in the customer's language: "2 ×
/// Phone", "Clothes · 50 lb", "Medium box", "Barrel". The sent screen lists
/// them; a car is listed by its own summary line, not here.
String requestDraftPieceTitle(
  AppLocalizations l10n,
  RequestPieceDraft piece,
  String languageCode,
) {
  final count = piece.quantity ?? 1;
  if (piece.isItem) {
    return count > 1 ? '$count × ${piece.label}' : piece.label;
  }
  if (piece.isByWeight) {
    final category = priceCategoryOf(piece.categoryId);
    final weight = piece.weightLb;
    if (category != null && weight != null) {
      return '${category.label(languageCode)} · ${priceLbText(weight)} '
          '${piece.weightUnit == 'kg' ? 'kg' : 'lb'}';
    }
  }
  if (piece.isBox) {
    final label = boxPieceLabel(l10n, piece.boxSize);
    return count > 1 ? l10n.boxQuantityLine(count, label) : label;
  }
  // Air: what is inside ("Phone, Clothes"), never only "Other".
  final inside = InsideView.from(piece.inside);
  final label = piece.description.trim().isNotEmpty
      ? piece.description.trim()
      : inside != null
      ? inside.names((id) => insideName(l10n, id))
      : requestPieceKindLabel(l10n, piece.kind);
  return count > 1 ? '$count × $label' : label;
}

/// How a piece was priced, in a line: "Up to 2 lb each · Extra pounds are
/// $4.50 per lb, weighed at drop-off." Null when there is nothing to add.
String? requestPieceNote(AppLocalizations l10n, RequestPiece piece) {
  // A box says its inches too (the size is in its title).
  final inches = piece.isSizedBox ? piece.dimsIn?.text : null;
  final note = _pricingNote(l10n, piece);
  final car = piece.car == null
      ? null
      : carDetailLines(piece.car!, carWords(l10n)).join(' · ');
  // Air: how each part of the package is priced (docs/PACKAGE_INSIDE.md), in
  // the form's words: this line is the customer's, the business has its own.
  final inside = InsideView.from(piece.inside);
  final insideNote = inside == null
      ? null
      : [
          if (inside.electronics.isNotEmpty) l10n.insElecNote,
          if (inside.goods.isNotEmpty) l10n.insGoodsNote,
        ].join(' ');
  final parts = [
    ?car,
    ?inches,
    if (note != null && note.isNotEmpty) note,
    if (insideNote != null && insideNote.isNotEmpty) insideNote,
  ];
  return parts.isEmpty ? null : parts.join(' · ');
}

String? _pricingNote(AppLocalizations l10n, RequestPiece piece) {
  final price = piece.price;
  if (price == null) return null;
  String cents(Object? value) =>
      value is num ? formatRequestCents(value.toInt()) : '';
  switch (price['source']) {
    case 'item':
      final parts = <String>[];
      final quantity = price['quantity'];
      if (quantity is num && quantity > 1) {
        parts.add(
          l10n.spkNoteItem('${quantity.toInt()}', cents(price['unitCents'])),
        );
      }
      final included = price['includedLb'];
      if (included is num && included > 0) {
        final kilos = unitOf(price) == 'kg';
        parts.add(
          kilos
              ? l10n.spkUpToKgEach(priceLbText(included))
              : l10n.spkUpToLbEach(priceLbText(included)),
        );
        final extra = price['excessPerLbCents'];
        parts.add(
          extra is num && extra > 0
              ? (kilos
                    ? l10n.spkNoteExtraKg(cents(extra))
                    : l10n.spkNoteExtra(cents(extra)))
              : l10n.spkNoteExtraStaff,
        );
      }
      return parts.isEmpty ? null : parts.join(' · ');
    case 'per_lb':
      final lb = price['weightLb'];
      if (lb is! num) return null;
      return unitOf(price) == 'kg'
          ? l10n.spkNotePerKg(priceLbText(lb), cents(price['perLbCents']))
          : l10n.spkNotePerLb(priceLbText(lb), cents(price['perLbCents']));
    case 'box_size':
      final quantity = price['quantity'];
      return quantity is num && quantity > 1
          ? l10n.spkNoteItem('${quantity.toInt()}', cents(price['unitCents']))
          : null;
  }
  return null;
}

/// "2 barrels · 1 box" - only the kinds there are.
///
/// [insides] (air) names what is inside each package ("Phone, Clothes"):
/// those are said by name, not counted among the others.
String requestPiecesSummary(
  AppLocalizations l10n,
  PieceCounts counts, {
  List<String> insides = const [],
}) {
  final named = [
    for (final names in insides)
      if (names.trim().isNotEmpty) names.trim(),
  ];
  final others = counts.others - named.length;
  final parts = [
    if (counts.cars > 0) l10n.odrCarsCount(counts.cars),
    if (counts.barrels > 0) l10n.prqBarrelsCount(counts.barrels),
    if (counts.boxes > 0) l10n.prqBoxesCount(counts.boxes),
    if (others > 0) l10n.prqOthersCount(others),
    ...named,
  ];
  return parts.isEmpty ? l10n.prqPiecesCount(0) : parts.join(' · ');
}

String requestWindowLabel(AppLocalizations l10n, String window) =>
    switch (window) {
      requestWindowMorning => l10n.prqWindowMorning,
      requestWindowAfternoon => l10n.prqWindowAfternoon,
      requestWindowEvening => l10n.prqWindowEvening,
      // A 2-hour window ("14:00-16:00", docs/PACKAGE_PRICE_LIST.md §3).
      _ => requestWindowTextOf(window, l10n.localeName) ?? window,
    };

/// "Sat, Oct 24" / "sam. 24 oct." for a day key; the key itself when it is
/// not a day, so nothing vanishes.
String requestDayText(String dayKey, String locale) {
  final day = requestDayFromKey(dayKey);
  return day == null ? dayKey : displayWeekdayMonthDay(day, locale);
}

/// "9:00 AM" / "09:00" for "HH:MM".
String requestClockText(String hhmm, String locale) {
  final minutes = requestMinutesOf(hhmm);
  if (minutes == null) return hhmm;
  return displayTime(DateTime(2026, 1, 1, minutes ~/ 60, minutes % 60), locale);
}

/// The status as a customer reads it.
String requestStatusLabel(
  AppLocalizations l10n,
  String status, {
  bool forCustomer = false,
}) => switch (status) {
  requestStatusNew => l10n.prqStatusNew,
  requestStatusEstimateSent => l10n.prqStatusEstimateSent,
  requestStatusConfirmed => l10n.prqStatusConfirmed,
  requestStatusReceived => l10n.prqStatusReceived,
  requestStatusDeclined => l10n.prqStatusDeclined,
  requestStatusCustomerDeclined =>
    forCustomer ? l10n.prqStatusYouDeclined : l10n.prqStatusCustomerDeclined,
  requestStatusCancelled => l10n.prqStatusCancelled,
  requestStatusExpired => l10n.prqStatusExpired,
  _ => l10n.prqStatusNew,
};

Color requestStatusTone(String status) => switch (status) {
  requestStatusNew => AppColors.warn,
  requestStatusEstimateSent => AppColors.cobalt,
  requestStatusConfirmed => AppColors.sage,
  requestStatusReceived => AppColors.cobaltDeep,
  _ => AppColors.muted,
};

/// One History line's action in words.
String requestHistoryText(AppLocalizations l10n, RequestHistoryEntry entry) =>
    switch (entry.action) {
      'submitted' => l10n.prqActSubmitted,
      'estimate_sent' => l10n.prqActEstimateSent(
        entry.version ?? 0,
        formatRequestCents(entry.totalCents ?? 0),
      ),
      'confirmed_link' => l10n.prqActConfirmedLink,
      'confirmed_phone' => l10n.prqActConfirmedPhone,
      'confirmed_card' => l10n.prqActConfirmedCard,
      'customer_declined' => l10n.prqActCustomerDeclined,
      // An ask: the customer picked this business among those asked.
      'chosen' => l10n.askActChosen,
      'declined' => l10n.prqActDeclined,
      'cancelled' => l10n.prqActCancelled,
      'expired' => l10n.prqActExpired,
      'received' => l10n.prqActReceived,
      'lock_taken_over' => l10n.prqActLockTakenOver,
      'reminder_sent' => l10n.prqActReminderSent,
      // Guinea -> USA: how the package reaches its receiver.
      'to_us_handover' => l10n.toUsBizActHandover,
      _ => l10n.prqActOther,
    };

// ---------------------------------------------------------------------------
// Refusals.
// ---------------------------------------------------------------------------

/// A refusal reason in our words, or null when this app does not know it.
String? requestReasonText(AppLocalizations l10n, String reason) =>
    switch (reason) {
      'handling_off' => l10n.lhErrHandlingOff,
      'handling_invalid' => l10n.lhErrHandlingInvalid,
      'handled_not_ready' => l10n.lhErrHandledNotReady,
      'bargain_laawol' => l10n.lhErrBargainLaawol,
      'best_price_not_asked' => l10n.lhErrBestPriceNotAsked,
      'best_price_answered' => l10n.lhErrBestPriceAnswered,
      'best_price_closed' => l10n.lhErrBestPriceClosed,
      'best_price_not_lower' => l10n.lhErrBestPriceNotLower,
      'handled_price_final' => l10n.lhErrHandledPriceFinal,
      'handled_not_found' => l10n.lhErrHandledNotFound,
      'handled_already_sent' => l10n.lhErrHandledAlreadySent,
      'handled_settings_invalid' => l10n.lhErrHandledSettingsInvalid,
      'business_not_found' => l10n.prqErrBusinessNotFound,
      'business_unavailable' => l10n.prqErrBusinessUnavailable,
      'requests_off' => l10n.prqErrRequestsOff,
      'destination_unavailable' => l10n.prqErrDestinationUnavailable,
      'bring_in_unavailable' => l10n.prqErrBringInUnavailable,
      'collect_unavailable' => l10n.prqErrCollectUnavailable,
      'handoff_invalid' => l10n.prqErrHandoff,
      'location_invalid' => l10n.prqErrLocation,
      'planned_date_invalid' => l10n.prqErrPlannedDate,
      'planned_day_closed' => l10n.prqErrPlannedDayClosed,
      'pickup_address_required' => l10n.prqErrPickupAddress,
      'pickup_date_invalid' => l10n.prqErrPickupDate,
      'pickup_window_invalid' => l10n.prqErrPickupWindow,
      'sender_name_required' => l10n.prqErrSenderName,
      'sender_phone_invalid' => l10n.prqErrSenderPhone,
      'receiver_name_required' => l10n.prqErrReceiverName,
      'receiver_phone_invalid' => l10n.prqErrReceiverPhone,
      'pieces_required' => l10n.prqErrPiecesRequired,
      'too_many_pieces' => l10n.prqErrTooManyPieces,
      'car_invalid' => l10n.odrCarInvalid,
      'car_vin_invalid' => l10n.odrVinBad,
      'car_photo_required' => l10n.odrCarPhotoEach,
      'car_not_offered' => l10n.odrNotOffered,
      'packages_not_offered' => l10n.odrCarsOnlyNotice,
      'vin_required' => l10n.prqErrVinRequired,
      'vin_duplicate' => l10n.prqErrVinDuplicate,
      'vin_already_loaded' => l10n.prqErrVinAlreadyLoaded,
      'request_changed' => l10n.prqErrRequestChanged,
      'contact_hidden' => l10n.rctErrContactHidden,
      'send_less_unavailable' => l10n.dfeErrSendLessUnavailable,
      'nothing_changed' => l10n.dfeErrNothingChanged,
      'price_changed' => l10n.dfeErrPriceChanged,
      'too_many_cars' => l10n.odrTooManyCars,
      'piece_kind_invalid' => l10n.prqErrPieceKind,
      'piece_description_required' => l10n.prqErrPieceDescription,
      'message_closed' => l10n.rvmErrClosed,
      'message_empty' => l10n.rvmErrEmpty,
      'message_too_long' => l10n.rvmErrTooLong,
      'voice_too_short' => l10n.rvmErrVoiceShort,
      'voice_too_long' => l10n.rvmErrVoiceLong,
      'message_not_allowed' => l10n.rvmErrNotAllowed,
      'bargain_used' => l10n.brgErrUsed,
      'bargain_not_lower' => l10n.brgErrNotLower,
      'bargain_too_low' => l10n.brgErrTooLow,
      'bargain_no_tries' => l10n.brgErrTooLow,
      'bargain_off' => l10n.brgErrOff,
      'bargain_late' => l10n.brgErrLate,
      'bargain_no_price' => l10n.brgErrNoPrice,
      'bargain_agreed' => l10n.brgErrAgreed,
      'bargain_none' => l10n.brgErrNone,
      'bargain_answered' => l10n.brgErrAnswered,
      'bargain_counter_invalid' => l10n.brgErrCounterInvalid,
      'bargain_setting_invalid' => l10n.brgErrSettingInvalid,
      'bargain_amount_required' => l10n.brgErrAmount,
      'inside_invalid' => l10n.insErrInvalid,
      'inside_empty' => l10n.insErrEmptyAll,
      'inside_quantity_invalid' => l10n.insErrQuantity,
      'inside_paid_required' => l10n.insErrPaidAll,
      'inside_paid_invalid' => l10n.insErrPaidBad,
      'inside_condition_required' ||
      'inside_condition_invalid' => l10n.insErrConditionAll,
      'inside_model_required' => l10n.insErrModelAll,
      'inside_other_required' => l10n.insErrOther,
      'text_too_long' => l10n.prqErrTextTooLong,
      'size_invalid' => l10n.wpkErrSizeInvalid,
      'too_many_photos' => l10n.prqErrTooManyPhotos,
      'photo_invalid' => l10n.prqErrPhotoInvalid,
      'photo_too_large' => l10n.prqPhotoTooLarge,
      // Ask for a photo.
      'photo_bytes_invalid' => l10n.prqErrPhotoBytesInvalid,
      'photo_not_asked' => l10n.prqErrPhotoNotAsked,
      'photo_limit' => l10n.prqErrPhotoLimit,
      'photo_ask_too_soon' => l10n.prqErrPhotoAskTooSoon,
      'photo_ask_no_piece' ||
      'photo_ask_nothing_missing' ||
      'photo_ask_piece_unknown' => l10n.prqErrPhotoAskNoPiece,
      'photo_ask_not_new' => l10n.prqErrPhotoAskNotNew,
      'photo_ask_note_too_long' => l10n.prqErrPhotoAskNoteLong,
      'ship_mode_invalid' => l10n.spkErrShipMode,
      'air_unavailable' => l10n.spkErrAirUnavailable,
      'window_invalid' => l10n.spkErrWindow,
      'quantity_invalid' => l10n.spkErrQuantity,
      'weight_invalid' => l10n.spkErrWeight,
      'weight_kg_invalid' => l10n.spkErrWeightKg,
      'unit_invalid' => l10n.pplErrUnitInvalid,
      'category_invalid' => l10n.spkErrCategory,
      'box_size_invalid' => l10n.pplErrBoxSizeInvalid,
      'dims_invalid' => l10n.pplErrDimsInvalid,
      'box_sizes_sea_only' => l10n.pplErrBoxSizesSeaOnly,
      'box_price_invalid' => l10n.pplErrBoxPriceInvalid,
      'pay_not_paid' => l10n.payNowErrNotPaid,
      'refund_too_much' => l10n.payNowErrTooMuch,
      'refund_invalid' => l10n.payNowErrInvalid,
      'not_allowed' => l10n.payNowErrNotAllowed,
      'pickup_out_of_area' => l10n.spkErrPickupOutOfArea,
      'pickup_out_of_range' => l10n.spkErrPickupOutOfRange,
      'pickup_origin_missing' => l10n.spkErrPickupOrigin,
      'language_invalid' ||
      'idempotency_key_invalid' ||
      'channel_invalid' => l10n.prqErrGeneric,
      'rate_limited' => l10n.prqErrRateLimited,
      'request_not_found' => l10n.prqErrNotFound,
      'estimate_changed' => l10n.prqChangedBanner,
      'estimate_missing' => l10n.prqErrEstimateMissing,
      'request_closed' => l10n.prqClosed,
      'card_order' => l10n.prqErrCardOrder,
      'slug_invalid' => l10n.prqErrSlugInvalid,
      'slug_taken' => l10n.prqErrSlugTaken,
      'slug_locked' => l10n.prqSlugLocked,
      'slug_missing' => l10n.prqLinkNone,
      'hours_invalid' => l10n.prqErrHoursInvalid,
      'location_unknown' => l10n.prqErrLocationUnknown,
      'pickup_areas_required' => l10n.prqErrPickupAreas,
      'estimate_locked' => l10n.prqErrLocked,
      'estimate_stale' => l10n.prqStaleBanner,
      'estimate_piece_missing' => l10n.prqErrPieceMissing,
      'estimate_piece_unknown' => l10n.prqErrPieceUnknown,
      'amount_invalid' || 'price_invalid' => l10n.prqPriceInvalid,
      'pickup_fee_invalid' => l10n.prqErrPickupFee,
      'pickup_schedule_invalid' => l10n.prqErrPickupSchedule,
      'reason_required' => l10n.prqErrReasonRequired,
      // Receive: a piece has no price (`price_required`), or every price is
      // $0 (docs/PACKAGE_PRICE_REQUIRED.md).
      'price_required' || 'piece_price_required' => l10n.pcsErrPriceRequired,
      // Ask several businesses (docs/ASK_BUSINESSES.md §9).
      'ask_unavailable' => l10n.askErrUnavailable,
      'ask_too_few' => l10n.askErrTooFew,
      'ask_too_many' => l10n.askErrTooMany,
      'ask_nobody' => l10n.hbnErrNobody,
      'ask_open' => l10n.askErrOpen,
      'ask_not_found' => l10n.askErrNotFound,
      'ask_closed' => l10n.askErrClosed,
      'ask_offer_unavailable' => l10n.askErrOfferUnavailable,
      'ask_switch_closed' => l10n.askErrSwitchClosed,
      'ask_paid' => l10n.askErrPaid,
      'ask_answer_late' => l10n.askErrAnswerLate,
      // docs/REQUEST_FIXES.md.
      'ask_question_open' => l10n.rfxErrQuestionOpen,
      'question_piece_unknown' => l10n.rfxErrPieceUnknown,
      'answer_required' => l10n.rfxErrAnswerRequired,
      'estimate_all_declined' => l10n.rfxNoneTaken,
      'decline_after_agreed' => l10n.rfxDeclineAfterAgreed,
      'raise_reason_required' => l10n.rfxRaiseErrRequired,
      'raise_reason_invalid' => l10n.rfxRaiseErrInvalid,
      'ask_no_contact' => l10n.askErrNoContact,
      'ask_question_limit' => l10n.askErrQuestionLimit,
      'question_required' => l10n.askErrQuestionRequired,
      'ask_not_chosen' => l10n.askErrNotChosen,
      'package_price_required' => l10n.pcsErrPackagePriceRequired,
      // Guinea -> USA (docs/GUINEA_TO_USA.md §8).
      'started_by_invalid' => l10n.toUsFormErrStartedBy,
      'origin_invalid' => l10n.toUsFormErrOrigin,
      'payer_invalid' => l10n.toUsFormErrPayer,
      'weight_required' => l10n.toUsFormErrWeight,
      'receiver_city_required' => l10n.toUsFormErrCity,
      'receiver_state_invalid' => l10n.toUsFormErrState,
      'receiver_zip_invalid' => l10n.toUsFormErrZip,
      'handover_wish_invalid' => l10n.toUsFormErrWish,
      'to_us_route_unavailable' => l10n.toUsFormErrRoute,
      'to_us_ask_unavailable' => l10n.toUsFormErrAsk,
      'update_required' => l10n.toUsFormErrUpdate,
      // The payment taken at Received follows addWaitingPackage's rules
      // and reasons: those already have words.
      _ when containerRefusalCodes.contains(reason) => containerErrorText(
        l10n,
        reason,
      ),
      _ => null,
    };

/// A refusal in our words: its first known reason (with the lock holder's
/// name when it is the lock), else what its code means.
String requestRefusalText(AppLocalizations l10n, RequestRefusal refusal) {
  if (refusal.has('estimate_locked') && refusal.lockedByName.isNotEmpty) {
    return l10n.prqLockedBy(refusal.lockedByName);
  }
  if (refusal.has('vin_already_loaded') && refusal.vin.isNotEmpty) {
    return l10n.prqErrVinAlreadyLoadedNamed(refusal.vin);
  }
  if (refusal.has('best_price_too_low')) {
    return l10n.lhErrBestPriceTooLow(
      formatRequestCents(refusal.floorCents ?? 0),
    );
  }
  for (final reason in refusal.reasons) {
    final text =
        requestReasonText(l10n, reason) ?? proofRefusalText(l10n, reason);
    if (text != null) return text;
  }
  return switch (requestFailureKind(refusal.code)) {
    RequestFailureKind.offline => l10n.prqErrOffline,
    RequestFailureKind.appCheck => l10n.prqErrAppCheck,
    RequestFailureKind.permission => l10n.prqErrPermission,
    RequestFailureKind.notFound => l10n.prqErrNotFound,
    RequestFailureKind.rateLimited => l10n.prqErrRateLimited,
    RequestFailureKind.generic => l10n.prqErrGeneric,
  };
}

/// Any error from a request call, in our words.
String requestErrorText(AppLocalizations l10n, Object error) =>
    error is RequestFailure
    ? requestRefusalText(l10n, error.refusal)
    : l10n.prqErrGeneric;

// ---------------------------------------------------------------------------
// Small pieces of UI.
// ---------------------------------------------------------------------------

/// In place of the customer's number while it is hidden
/// (docs/REQUEST_CONTACT.md; the web's `ContactLockLine`).
class RequestContactLockLine extends StatelessWidget {
  const RequestContactLockLine({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 2),
            child: Icon(Icons.lock_outline, size: 13, color: AppColors.muted),
          ),
          const SizedBox(width: 4),
          Expanded(
            child: Text(
              l10n.rctLockLine,
              key: const Key('request-contact-lock'),
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.3,
                color: AppColors.muted,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// "The customer is sending less. The price is back to normal. You can still
/// send a discount." (docs/DISCOUNT_FOR_EVERYTHING.md): on a request whose
/// customer took items off a list whose discount was for everything.
class RequestListChangeLine extends StatelessWidget {
  const RequestListChangeLine({super.key, required this.request});

  final PackageRequest request;

  @override
  Widget build(BuildContext context) {
    if (requestListChange(request) == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Text(
        AppLocalizations.of(context)!.dfeBizSendingLess,
        key: const Key('request-list-change'),
        style: const TextStyle(
          fontSize: 12.5,
          height: 1.3,
          fontWeight: FontWeight.w600,
          color: AppColors.warn,
        ),
      ),
    );
  }
}

class RequestStatusPill extends StatelessWidget {
  const RequestStatusPill({
    super.key,
    required this.status,
    this.forCustomer = false,
  });

  final String status;
  final bool forCustomer;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final color = requestStatusTone(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(
        requestStatusLabel(l10n, status, forCustomer: forCustomer),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.2,
          color: color,
        ),
      ),
    );
  }
}

/// A small coloured note: a lock, "Paid online", "not reachable".
class RequestBadge extends StatelessWidget {
  const RequestBadge({
    super.key,
    required this.icon,
    required this.label,
    this.color = AppColors.cobaltDeep,
  });

  final IconData icon;
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A banner across the top of a section: information, or a warning.
class RequestBanner extends StatelessWidget {
  const RequestBanner({
    super.key,
    required this.text,
    this.icon = Icons.info_outline,
    this.color = AppColors.cobaltDeep,
    this.action,
  });

  final String text;
  final IconData icon;
  final Color color;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon, size: 18, color: color),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(
                    fontSize: 13.5,
                    height: 1.35,
                    fontWeight: FontWeight.w600,
                    color: color,
                  ),
                ),
              ),
            ],
          ),
          if (action != null) ...[
            const SizedBox(height: AppSpacing.sm),
            Align(alignment: Alignment.centerRight, child: action!),
          ],
        ],
      ),
    );
  }
}

/// A section title inside a request screen.
class RequestSectionTitle extends StatelessWidget {
  const RequestSectionTitle(this.text, {super.key, this.leading});

  final String text;

  /// A small picture before the words (the items part of Send a package:
  /// most customers read the picture, not the title).
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final title = Text(
      text,
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w700,
        color: AppColors.ink,
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.lg, bottom: AppSpacing.sm),
      child: leading == null
          ? title
          : Row(
              children: [
                leading!,
                const SizedBox(width: AppSpacing.md),
                Expanded(child: title),
              ],
            ),
    );
  }
}

/// A white card holding one part of a request screen.
class RequestCard extends StatelessWidget {
  const RequestCard({super.key, required this.child, this.color});

  final Widget child;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    // A Material, not a coloured box: switches and list tiles inside paint
    // their ink on it.
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: color ?? AppColors.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          side: const BorderSide(color: AppColors.rule),
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: SizedBox(width: double.infinity, child: child),
        ),
      ),
    );
  }
}

/// The pieces with their prices and the total: the estimate as the customer
/// reads it, and the summary staff see.
class RequestPriceTable extends StatelessWidget {
  const RequestPriceTable({
    super.key,
    required this.request,
    this.explain = false,
  });

  final PackageRequest request;

  /// Under each piece priced from a price list, how it was priced ("up to
  /// 2 lb each", "weighed when received") - the customer's page.
  final bool explain;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final estimate = request.estimate;
    TextStyle style({bool strong = false}) => TextStyle(
      fontSize: strong ? 15 : 14,
      fontWeight: strong ? FontWeight.w700 : FontWeight.w500,
      color: AppColors.ink,
    );
    Widget row(
      String label,
      String value, {
      bool strong = false,
      Key? key,
      String? note,
      Widget? valueWidget,
    }) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: style(strong: strong)),
                if (note != null && note.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      note,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.3,
                        color: AppColors.muted,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          if (valueWidget != null)
            Flexible(
              child: KeyedSubtree(key: key, child: valueWidget),
            )
          else
            Text(
              value,
              key: key,
              style: style(strong: strong),
            ),
        ],
      ),
    );
    final clarity = estimate == null ? null : estimateSavings(estimate.raw);
    final language = Localizations.localeOf(context).languageCode;
    // docs/PRICE_PER_KG.md: the scale prices some pieces; each device has
    // its own price; while nobody knows the weight the total is only an
    // example, so the price per kg stands in its place.
    final perKg = estimate == null
        ? null
        : PerKgOffer.read(
            estimate.raw['perKg'],
            totalCents: estimate.totalCents,
          );
    final weightUnknown = perKg != null && !perKg.weightKnown;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final piece in request.pieces)
          row(
            explain
                ? requestPieceListTitle(l10n, piece, language)
                : requestPieceTitle(l10n, piece),
            perKg != null && perKg.weighedIds.contains(piece.id)
                ? l10n.kgByWeight
                : '',
            key: Key('request-line:${piece.id}'),
            valueWidget: perKg != null && perKg.weighedIds.contains(piece.id)
                ? null
                : LinePriceText(
                    clarity: clarity,
                    id: piece.id,
                    cents:
                        estimate?.pieceCents[piece.id] ??
                        (explain ? requestPieceKnownCents(piece) : null),
                    style: style(),
                  ),
            note: explain ? requestPieceNote(l10n, piece) : null,
          ),
        if (clarity != null && clarity.oneTotal)
          PriceForEverythingRow(clarity: clarity, style: style(strong: true)),
        if (estimate?.pickupFeeCents case final int fee when fee > 0)
          row(l10n.prqPickupFee, formatRequestCents(fee)),
        const Divider(height: AppSpacing.lg, color: AppColors.rule),
        if (weightUnknown)
          row(
            l10n.kgPriceLabel,
            '',
            strong: true,
            key: const Key('request-total'),
            valueWidget: Text(
              perKgShortText(l10n, perKg, language == 'fr' ? 'fr' : 'en'),
              textAlign: TextAlign.end,
              style: style(strong: true),
            ),
          )
        else
          row(
            l10n.prqTotal,
            estimate == null
                ? l10n.prqPriceToCome
                : formatRequestCents(estimate.totalCents),
            strong: true,
            key: const Key('request-total'),
          ),
        if (perKg == null) YouSaveRow(clarity: clarity),
        if (perKg != null) ...[
          PerKgOfferBlock(price: perKg),
          PerKgWeighNote(known: perKg.weightKnown),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Asking for a reason.
// ---------------------------------------------------------------------------

/// Asks for a reason in a dialog. Answers the text, or null when dismissed.
/// With [required] the confirm button waits for a reason.
Future<String?> askRequestReason(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  bool required = true,
  bool destructive = true,
  int maxLength = requestMaxReason,
  String? label,
}) {
  return showDialog<String>(
    context: context,
    builder: (_) => _ReasonDialog(
      title: title,
      message: message,
      confirmLabel: confirmLabel,
      required: required,
      destructive: destructive,
      maxLength: maxLength,
      label: label,
    ),
  );
}

class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog({
    required this.title,
    required this.message,
    required this.confirmLabel,
    required this.required,
    required this.destructive,
    this.maxLength = requestMaxReason,
    this.label,
  });

  final int maxLength;
  final String? label;
  final String title;
  final String message;
  final String confirmLabel;
  final bool required;
  final bool destructive;

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final _reason = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  void _submit() {
    final l10n = AppLocalizations.of(context)!;
    final problem = reasonProblem(_reason.text, required: widget.required);
    final tooLong = _reason.text.trim().length > widget.maxLength;
    if (problem != null || tooLong) {
      setState(
        () => _error = requestReasonText(l10n, problem ?? 'text_too_long'),
      );
      return;
    }
    Navigator.of(context).pop(_reason.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return AlertDialog(
      title: Text(widget.title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(widget.message),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('request-reason'),
              controller: _reason,
              maxLines: 3,
              minLines: 1,
              maxLength: widget.maxLength,
              textCapitalization: TextCapitalization.sentences,
              onChanged: (_) {
                if (_error != null) setState(() => _error = null);
              },
              decoration: InputDecoration(
                labelText:
                    widget.label ??
                    (widget.required
                        ? l10n.prqReasonLabel
                        : l10n.prqReasonOptional),
                errorText: _error,
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        FilledButton(
          key: const Key('request-reason-confirm'),
          style: FilledButton.styleFrom(
            backgroundColor: widget.destructive
                ? AppColors.errorRed
                : AppColors.cobaltDeep,
            foregroundColor: Colors.white,
          ),
          onPressed: _submit,
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}

/// A collect request's pickup note, labelled ("Note: ring twice"), under the
/// pickup line of every staff card (Requests, Expected, the estimate and
/// Received). Nothing when there is none.
class RequestPickupNote extends StatelessWidget {
  const RequestPickupNote({super.key, required this.request});

  final PackageRequest request;

  @override
  Widget build(BuildContext context) {
    final note = request.pickupNote;
    if (note.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Text(
        AppLocalizations.of(context)!.prqPickupNoteLine(note),
        key: ValueKey('request-pickup-note:${request.id}'),
        style: const TextStyle(
          fontSize: 12.5,
          height: 1.35,
          fontStyle: FontStyle.italic,
          color: AppColors.ink,
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Photos (staff and the uploader only).
// ---------------------------------------------------------------------------

/// A request photo by its Storage path, the download URL looked up once per
/// widget (never in build).
class RequestPhotoThumb extends StatefulWidget {
  const RequestPhotoThumb({
    super.key,
    required this.path,
    required this.service,
    this.size = 56,
    this.onTap,
  });

  final String path;
  final PackageRequestService service;
  final double size;
  final VoidCallback? onTap;

  @override
  State<RequestPhotoThumb> createState() => _RequestPhotoThumbState();
}

class _RequestPhotoThumbState extends State<RequestPhotoThumb> {
  late Future<String> _url = widget.service.photoUrl(widget.path);

  @override
  void didUpdateWidget(RequestPhotoThumb oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.path != widget.path) {
      _url = widget.service.photoUrl(widget.path);
    }
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: widget.onTap,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        child: Container(
          width: widget.size,
          height: widget.size,
          color: AppColors.parchment,
          child: FutureBuilder<String>(
            future: _url,
            builder: (context, snap) {
              final url = snap.data;
              if (url == null || url.isEmpty) {
                return Icon(
                  snap.hasError
                      ? Icons.broken_image_outlined
                      : Icons.image_outlined,
                  size: 20,
                  color: AppColors.muted,
                );
              }
              return Image.network(
                url,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const Icon(
                  Icons.broken_image_outlined,
                  size: 20,
                  color: AppColors.muted,
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

/// The photos full screen, swiped one by one, pinch to zoom.
Future<void> showRequestPhotos(
  BuildContext context, {
  required List<String> paths,
  required PackageRequestService service,
  int initial = 0,
}) {
  return Navigator.of(context).push(
    MaterialPageRoute<void>(
      fullscreenDialog: true,
      builder: (_) =>
          _RequestPhotoViewer(paths: paths, service: service, initial: initial),
    ),
  );
}

class _RequestPhotoViewer extends StatefulWidget {
  const _RequestPhotoViewer({
    required this.paths,
    required this.service,
    required this.initial,
  });

  final List<String> paths;
  final PackageRequestService service;
  final int initial;

  @override
  State<_RequestPhotoViewer> createState() => _RequestPhotoViewerState();
}

class _RequestPhotoViewerState extends State<_RequestPhotoViewer> {
  late final PageController _pages = PageController(
    initialPage: widget.initial,
  );
  late int _index = widget.initial;
  late final List<Future<String>> _urls = [
    for (final p in widget.paths) widget.service.photoUrl(p),
  ];

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(
          l10n.prqPhotoOf(_index + 1, widget.paths.length),
          style: const TextStyle(fontSize: 16),
        ),
      ),
      body: PageView.builder(
        controller: _pages,
        itemCount: widget.paths.length,
        onPageChanged: (i) => setState(() => _index = i),
        itemBuilder: (context, i) => FutureBuilder<String>(
          future: _urls[i],
          builder: (context, snap) {
            final url = snap.data;
            if (url == null) {
              return Center(
                child: snap.hasError
                    ? const Icon(
                        Icons.broken_image_outlined,
                        color: Colors.white54,
                        size: 40,
                      )
                    : const CircularProgressIndicator(color: Colors.white),
              );
            }
            return InteractiveViewer(
              maxScale: 5,
              child: Center(child: Image.network(url, fit: BoxFit.contain)),
            );
          },
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// The page frame every request screen uses.
// ---------------------------------------------------------------------------

/// The header of a request screen: back, a title, an optional line under it
/// and an optional action - the Waiting list's own header, so the screens
/// read as one family.
class RequestPageHeader extends StatelessWidget {
  const RequestPageHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.trailing,
    this.bottom,
  });

  final String title;
  final String? subtitle;
  final Widget? trailing;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border(
          bottom: BorderSide(color: AppColors.rule.withValues(alpha: 0.8)),
        ),
      ),
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            4,
            4,
            AppSpacing.md,
            AppSpacing.md,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const AppBackButton(),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            height: 1.1,
                            letterSpacing: -0.4,
                            color: AppColors.ink,
                          ),
                        ),
                        if (subtitle != null && subtitle!.isNotEmpty)
                          Text(
                            subtitle!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              height: 1.3,
                              color: AppColors.muted,
                            ),
                          ),
                      ],
                    ),
                  ),
                  ?trailing,
                ],
              ),
              if (bottom != null)
                Padding(
                  padding: const EdgeInsets.only(
                    left: AppSpacing.md,
                    top: AppSpacing.md,
                  ),
                  child: bottom!,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A full-width primary action that refuses repeat taps and shows its busy
/// label while [busy].
class RequestPrimaryButton extends StatelessWidget {
  const RequestPrimaryButton({
    super.key,
    required this.label,
    required this.onTap,
    this.busy = false,
    this.busyLabel,
    this.destructive = false,
    this.icon,
  });

  final String label;
  final VoidCallback? onTap;
  final bool busy;
  final String? busyLabel;
  final bool destructive;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return LotSheetButton(
      label: label,
      busy: busy,
      busyLabel: busyLabel,
      tone: destructive ? LotTone.warn : LotTone.neutral,
      onTap: busy ? null : onTap,
      icon: icon,
    );
  }
}

/// A failed load with a Retry.
class RequestLoadFailed extends StatelessWidget {
  const RequestLoadFailed({
    super.key,
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 30,
            color: AppColors.muted,
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            message,
            key: const Key('request-load-failed'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 14, color: AppColors.ink),
          ),
          const SizedBox(height: AppSpacing.md),
          OutlinedButton(
            key: const Key('request-retry'),
            onPressed: onRetry,
            child: Text(l10n.prqRetry),
          ),
        ],
      ),
    );
  }
}

/// "Price corrected: was $75.00, now $1,015.00." and why
/// (docs/REQUEST_FIXES.md §2), beside a price that went up.
class PriceRaiseNote extends StatelessWidget {
  const PriceRaiseNote({
    super.key,
    required this.raise,
    required this.totalCents,
  });

  final AskPriceRaise raise;
  final int totalCents;

  /// The ready reason in the customer's words, then the business's own.
  static String reasonText(AppLocalizations l10n, AskPriceRaise raise) {
    final ready = switch (raise.reason) {
      'more_items' => l10n.rfxSeenMoreItems,
      'bigger' => l10n.rfxSeenBigger,
      'typo' => l10n.rfxSeenTypo,
      _ => '',
    };
    if (ready.isEmpty) return raise.text;
    return raise.text.isEmpty ? ready : '$ready. ${raise.text}';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final why = reasonText(l10n, raise);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: AppSpacing.sm),
      padding: const EdgeInsets.all(AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.warn.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
        border: Border.all(color: AppColors.warn),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.rfxPriceCorrected(
              formatRequestCents(raise.fromCents),
              formatRequestCents(totalCents),
            ),
            style: const TextStyle(
              fontSize: 14,
              height: 1.3,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          if (why.isNotEmpty)
            Text(
              l10n.rfxWhy(why),
              style: const TextStyle(
                fontSize: 14,
                height: 1.3,
                color: AppColors.ink,
              ),
            ),
        ],
      ),
    );
  }
}
