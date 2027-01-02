/// Pure rules of the customer's "Send a package or a car" form that the
/// website's form got in 2026-12 (no business counts, "Add a photo first?",
/// "Step 2 of 6", the 5-row list with "Show more", the tools shown only when
/// they have something to sort or filter by). No Flutter, no Firebase, no
/// words: the screens turn these answers into text through
/// `AppLocalizations`. Mirrors `admin_web/src/lib/package-photo-reminder.ts`,
/// `package-progress.ts` and `compareTools` / `limitedRows` in
/// `package-compare.ts`.
library;

import 'box_sizes.dart';
import 'package_codes.dart';
import 'package_request_compare.dart';
import 'package_requests.dart';

// ---------------------------------------------------------------------------
// "Add a photo first?"
// ---------------------------------------------------------------------------

/// A box or a "something else" line on the form, as the reminder reads it.
class PhotoLineInfo {
  const PhotoLineInfo({
    required this.kind,
    required this.hasPhoto,
    this.boxSize = '',
  });

  /// [requestPieceBox] or [requestPieceOther].
  final String kind;
  final bool hasPhoto;

  /// The size a box line makes ('' while none is picked).
  final String boxSize;
}

/// Which line of the form: its kind and its position among the lines of that
/// kind (so the screen can open the picker for exactly that piece).
class PhotoGap {
  const PhotoGap(this.kind, this.index);

  final String kind;
  final int index;

  @override
  bool operator ==(Object other) =>
      other is PhotoGap && other.kind == kind && other.index == index;

  @override
  int get hashCode => Object.hash(kind, index);

  @override
  String toString() => 'PhotoGap($kind, $index)';
}

/// The boxes / "something else" lines a business can only price once it
/// sees them: no photo AND no price of their own. A box has a price of its
/// own when every business that would get the request lists its size; a
/// "something else" never has one. [options] are the businesses that would
/// get the request (one when single, the ticked ones in an ask); an empty
/// list means none is known yet, so every line without a photo counts.
/// Barrels, weighed lines, listed items and cars never count.
List<PhotoGap> photoGaps({
  required List<PhotoLineInfo> boxes,
  required List<PhotoLineInfo> others,
  required List<RequestOption> options,
}) {
  bool boxWaits(PhotoLineInfo line) =>
      options.isEmpty ||
      options.any(
        (o) => boxPriceCents(o.routeFor('sea'), line.boxSize) == null,
      );
  return [
    for (var i = 0; i < boxes.length; i++)
      if (!boxes[i].hasPhoto && boxWaits(boxes[i]))
        PhotoGap(requestPieceBox, i),
    for (var i = 0; i < others.length; i++)
      if (!others[i].hasPhoto) PhotoGap(requestPieceOther, i),
  ];
}

// ---------------------------------------------------------------------------
// "Step 2 of 6"
// ---------------------------------------------------------------------------

/// The form's steps in the order a customer meets them.
enum RequestStep { where, items, handoff, how, compare, when, people }

/// The steps of the form, fixed for the whole flow so the total never
/// shrinks (customers saw "Step 1 of 6" and later "Step 4 of 5", 12/2026).
/// It depends only on how the form was opened: a business's own link has no
/// comparison (5 steps), the general form has one (6). A day and time the
/// business arranges itself (or a request asked of several businesses) keeps
/// its number: the form jumps past it, and the last part is always
/// "Step N of N". While company names are hidden ([namesHidden],
/// docs/HIDE_BUSINESS_NAMES.md) there is nothing to compare and the day comes
/// after a price (4). With "Laawol gets my best price" on offer
/// ([handled], docs/LAAWOL_HANDLES.md) its three questions count as one more
/// step, and choosing it keeps the numbers of the screens it skips. Mirrors
/// the website's `package-progress.ts`.
List<RequestStep> requestStepPath({
  required bool viaBusiness,
  bool namesHidden = false,
  bool handled = false,
}) => [
  RequestStep.where,
  RequestStep.items,
  RequestStep.handoff,
  if (handled) RequestStep.how,
  if (viaBusiness || !namesHidden) ...[
    if (!viaBusiness) RequestStep.compare,
    RequestStep.when,
  ],
  RequestStep.people,
];

class RequestProgress {
  const RequestProgress(this.index, this.total);

  /// 1-based.
  final int index;
  final int total;

  double get fraction => total <= 0 ? 0 : index / total;

  @override
  bool operator ==(Object other) =>
      other is RequestProgress && other.index == index && other.total == total;

  @override
  int get hashCode => Object.hash(index, total);

  @override
  String toString() => 'RequestProgress($index of $total)';
}

/// The place of [step] on its path; null for a step the path does not have
/// (the comparison on a business's own link).
RequestProgress? requestProgressOf(
  RequestStep step, {
  required bool viaBusiness,
  bool namesHidden = false,
  bool handled = false,
}) {
  final path = requestStepPath(
    viaBusiness: viaBusiness,
    namesHidden: namesHidden,
    handled: handled,
  );
  final at = path.indexOf(step);
  return at < 0 ? null : RequestProgress(at + 1, path.length);
}

// ---------------------------------------------------------------------------
// One question per screen (app 1.0.51, docs/designs/send-one-question)
// ---------------------------------------------------------------------------

/// The screens of the form, one question each: "Where is it going?"
/// (country and Sea / Air), what is sent, how it gets to the company, only
/// for a pickup where they pick it up, then (app 1.0.52,
/// docs/designs/send-last-screens) who gets the request, the day, and the
/// people with Send. Between the hand-over and the companies,
/// docs/LAAWOL_HANDLES.md asks who finds the price ([RequestPage.how]) and,
/// for Laawol, [RequestPage.priority] and [RequestPage.ready].
enum RequestPage {
  where,
  items,
  handoff,
  pickup,
  how,
  priority,
  ready,
  compare,
  when,
  people,
}

/// Refusals that the "What are you sending?" screen itself shows, whoever
/// ships it: a box with no size, no pieces, a bad count. Next there stops on
/// them, so Send at the end never jumps back to it (seen on the simulator
/// 12/23: a box with no size went through Next and Send went back to
/// Step 2). Business-dependent ones (car not offered, air not offered) are
/// left to the comparison, where the company is chosen.
const itemsScreenReasons = {
  'pieces_required',
  'too_many_pieces',
  'piece_kind_invalid',
  'piece_description_required',
  'quantity_invalid',
  'category_invalid',
  'weight_invalid',
  'weight_kg_invalid',
  'box_size_invalid',
  'dims_invalid',
  'size_invalid',
  'too_many_photos',
  'car_invalid',
  'car_vin_invalid',
  'car_photo_required',
  'too_many_cars',
  'inside_invalid',
  'inside_empty',
  'inside_quantity_invalid',
  'inside_paid_required',
  'inside_paid_invalid',
  'inside_condition_required',
  'inside_condition_invalid',
  'inside_model_required',
  'inside_other_required',
};

/// The problems of [reasons] that keep the customer on the items screen.
List<String> itemsScreenProblems(Iterable<String> reasons) => [
  for (final r in reasons)
    if (itemsScreenReasons.contains(r)) r,
];

/// The step a screen stands for on the "Step N of M" path (the pickup
/// address is part of the handoff).
RequestStep requestStepOfPage(RequestPage page) => switch (page) {
  RequestPage.where => RequestStep.where,
  RequestPage.items => RequestStep.items,
  RequestPage.handoff || RequestPage.pickup => RequestStep.handoff,
  RequestPage.how ||
  RequestPage.priority ||
  RequestPage.ready => RequestStep.how,
  RequestPage.compare => RequestStep.compare,
  RequestPage.when => RequestStep.when,
  RequestPage.people => RequestStep.people,
};

/// The screen the form shows when the customer asked for [wanted]: never a
/// screen whose question cannot be answered yet. Nothing chosen to send
/// stays on the items; a pickup with no prices for its address yet stays on
/// the address; the country screen is passed when it has no question
/// ([whereHasQuestion]: one country it cannot change and no Sea / Air).
///
/// After the prices: while company names are hidden ([namesHidden]) there
/// is nobody to choose and no day, so only the people screen. Otherwise the
/// day and the people wait for a company ([companyChosen]: one chosen, or
/// an ask of several, and nothing on the list blocks it); a business's own
/// link ([viaBusiness]) has its one company chosen for it and no companies
/// screen. The day is passed when [skipsWhen] (the company arranges the
/// hand-over, or the request goes to several), and the people wait for it
/// otherwise ([whenAnswered]).
///
/// Idempotent: settling a settled page changes nothing.
RequestPage settleRequestPage(
  RequestPage wanted, {
  required bool whereAnswered,
  required bool whereHasQuestion,
  required bool hasItems,
  required String handoff,
  required bool pricesReady,
  bool namesHidden = false,
  bool viaBusiness = false,
  bool companyChosen = false,
  bool skipsWhen = false,
  bool whenAnswered = false,
  bool handled = false,
  bool? laawol,
  bool readyAnswered = false,
}) {
  if (!whereAnswered) return RequestPage.where;
  var page = wanted;
  if (page == RequestPage.where && !whereHasQuestion) page = RequestPage.items;
  if (page.index > RequestPage.items.index && !hasItems) {
    return RequestPage.items;
  }
  if (page == RequestPage.pickup && handoff != requestHandoffCollect) {
    page = RequestPage.handoff;
  }
  if (page.index < RequestPage.how.index) return page;
  if (handoff.isEmpty) return RequestPage.handoff;
  if (!pricesReady) {
    return handoff == requestHandoffCollect
        ? RequestPage.pickup
        : RequestPage.handoff;
  }
  // Laawol's questions (docs/LAAWOL_HANDLES.md), only while on offer.
  final laawolPage = page == RequestPage.priority || page == RequestPage.ready;
  if (!handled) {
    if (page == RequestPage.how || laawolPage) page = RequestPage.compare;
  } else {
    if (laawol == null || page == RequestPage.how) return RequestPage.how;
    if (laawol) {
      // No companies and no day: the names and Send, once "ready" is said.
      if (laawolPage) return page;
      return readyAnswered ? RequestPage.people : RequestPage.ready;
    }
    if (laawolPage) page = RequestPage.compare;
  }
  if (namesHidden) return RequestPage.people;
  if (page != RequestPage.compare && !companyChosen) page = RequestPage.compare;
  if (page == RequestPage.compare && viaBusiness && companyChosen) {
    page = RequestPage.when;
  }
  if (page == RequestPage.when && skipsWhen) page = RequestPage.people;
  if (page == RequestPage.people && !skipsWhen && !whenAnswered) {
    page = RequestPage.when;
  }
  return page;
}

/// Where Back goes from [page]; null leaves the form. Back never lands on a
/// screen the forward way passes ([settleRequestPage]): no companies screen
/// on a business's own link ([viaBusiness]) or while names are hidden, no
/// day when [skipsWhen].
RequestPage? previousRequestPage(
  RequestPage page, {
  required String handoff,
  required bool whereHasQuestion,
  bool namesHidden = false,
  bool viaBusiness = false,
  bool skipsWhen = false,
  bool handled = false,
  bool? laawol,
}) {
  final afterPrices = handoff == requestHandoffCollect
      ? RequestPage.pickup
      : RequestPage.handoff;
  final beforeWhen = viaBusiness ? afterPrices : RequestPage.compare;
  final beforeCompare = handled ? RequestPage.how : afterPrices;
  return switch (page) {
    RequestPage.where => null,
    RequestPage.items => whereHasQuestion ? RequestPage.where : null,
    RequestPage.handoff => RequestPage.items,
    RequestPage.pickup => RequestPage.handoff,
    RequestPage.how => afterPrices,
    RequestPage.priority => RequestPage.how,
    RequestPage.ready => RequestPage.priority,
    RequestPage.compare => beforeCompare,
    RequestPage.when => beforeWhen,
    RequestPage.people =>
      handled && laawol == true
          ? RequestPage.ready
          : namesHidden
          ? beforeCompare
          : skipsWhen
          ? beforeWhen
          : RequestPage.when,
  };
}

/// The screen a kept draft opens on, from the step it was saved at (the
/// screen is settled after, so a step the answers no longer reach is not
/// opened).
RequestPage requestPageOfDraftStep(
  String step, {
  required String handoff,
  bool whereAnswered = false,
}) => switch (step) {
  // Past the country and the way when both were kept (a tap on the way
  // moves on: a draft kept on that screen with both is an old one).
  'where' || '' => whereAnswered ? RequestPage.items : RequestPage.where,
  'items' => RequestPage.items,
  'handoff' =>
    handoff == requestHandoffCollect ? RequestPage.pickup : RequestPage.handoff,
  'when' => RequestPage.when,
  'people' => RequestPage.people,
  // 'compare', and any step an older app kept.
  _ => RequestPage.compare,
};

/// The analytics name of the screen on show ("Send a package - pickup"):
/// one per screen, fixed words only.
String requestScreenName(RequestPage page) => switch (page) {
  RequestPage.pickup ||
  RequestPage.priority ||
  RequestPage.ready => page.name,
  _ => requestStepOfPage(page).name,
};

/// The handoff photo buttons shown, in order: only the ways somebody here
/// offers (a way nobody offers is hidden, never grayed).
List<String> handoffChoicesShown({
  required bool dropOff,
  required bool pickup,
}) => [if (dropOff) requestHandoffBringIn, if (pickup) requestHandoffCollect];

/// Laawol's own WhatsApp, where "Need help?" goes (the website's
/// `LAAWOL_WHATSAPP_DIGITS`, admin_web/src/lib/package-photo-ask.ts).
const laawolHelpWhatsApp = '+13475596214';

/// The chat with Laawol on WhatsApp.
final Uri requestHelpUri = packageWhatsAppUri(laawolHelpWhatsApp)!;

// ---------------------------------------------------------------------------
// The list: five rows, then "Show more"
// ---------------------------------------------------------------------------

/// How many businesses the compare step shows before "Show more".
const compareRowsLimit = 5;

class LimitedRows<T> {
  const LimitedRows(this.shown, this.hasMore);

  final List<T> shown;

  /// More rows wait behind "Show more" (never counted anywhere).
  final bool hasMore;
}

/// The rows the list draws: all of them once [expanded], or when a business
/// the customer already chose / ticked sits past [limit] (never hidden);
/// otherwise the first [limit].
LimitedRows<T> limitRows<T>(
  List<T> rows, {
  required bool expanded,
  required String Function(T row) idOf,
  Iterable<String> keepIds = const [],
  int limit = compareRowsLimit,
}) {
  if (rows.length <= limit) return LimitedRows(rows, false);
  final keep = keepIds.toSet();
  final keptBeyond = rows.skip(limit).any((r) => keep.contains(idOf(r)));
  if (expanded || keptBeyond) return LimitedRows(rows, false);
  return LimitedRows(rows.take(limit).toList(), true);
}

// ---------------------------------------------------------------------------
// Sort and filter tools
// ---------------------------------------------------------------------------

/// Fewer rows than this: nothing to sort or filter.
const compareToolsMinRows = 3;

class CompareTools {
  const CompareTools({
    this.sorts = const ['best'],
    this.picksUp = false,
    this.paysBack = false,
    this.rated = false,
  });

  /// The sorts worth offering (always at least `best`).
  final List<String> sorts;
  final bool picksUp;
  final bool paysBack;
  final bool rated;

  bool get anyFilter => picksUp || paysBack || rated;

  /// Whether the controls show at all.
  bool get show => sorts.length > 1 || anyFilter;
}

/// The tools worth offering: none under [compareToolsMinRows] rows, and never
/// one no row has data behind (no rating anywhere: no "Highest rated" and no
/// "Has a rating"; no departure date anywhere: no "Soonest departure").
/// "Offers pickup" is not offered once the customer chose to be collected.
CompareTools compareToolsFor(
  List<ComparisonRow> rows, {
  required bool collecting,
}) {
  if (rows.length < compareToolsMinRows) return const CompareTools();
  final open = [
    for (final r in rows)
      if (r.available) r,
  ];
  final anyRating = open.any((r) => r.option.hasRating);
  final anyDeparture = open.any((r) => r.departure.dateKey.isNotEmpty);
  return CompareTools(
    sorts: [
      'best',
      'price',
      if (anyRating) 'rating',
      if (anyDeparture) 'soonest',
    ],
    picksUp: !collecting && open.any((r) => r.option.collectAvailable),
    paysBack: open.any((r) => r.option.coversLoss),
    rated: anyRating,
  );
}

// ---------------------------------------------------------------------------
// Words from data that the ARB cannot hold
// ---------------------------------------------------------------------------

/// "24 × 18 × 18" for a size's longest-side-first limits, or '' for the size
/// that has none (extra large).
String boxLimitInches(List<int>? maxIn) =>
    maxIn == null ? '' : maxIn.join(' × ');

/// The same limits in centimetres, rounded: "61 × 46 × 46".
String boxLimitCentimetres(List<int>? maxIn) =>
    maxIn == null ? '' : maxIn.map((n) => (n * 2.54).round()).join(' × ');
