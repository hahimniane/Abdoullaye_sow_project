import '../l10n/app_localizations.dart';
import 'package_requests.dart';

/// Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): the
/// requests still waiting for the business's price. The home's red bar and
/// pop-up read these; requests waiting on their customer never count: a
/// price already sent, or a photo the business asked for that has not come
/// (owner 2026-12-16: Nensona asked for a photo and was still told "1
/// customer is waiting for your price").
///
/// Pure: no Firebase, no widgets. Mirrors admin_web/src/lib/waiting-requests.ts.

/// The business asked for a photo and it has not come: the request waits on
/// the customer. The customer's own "photo later" holds nothing back.
bool businessWaitsForPhoto(PackageRequest request) {
  final ask = request.photoAsk;
  return request.status == requestStatusNew &&
      ask != null &&
      !ask.done &&
      !ask.isCustomerSourced;
}

/// The customer wrote or spoke and the business has not read it: the request
/// is "Waiting for you" while it is not over (docs/REQUEST_VOICE.md).
bool requestHasUnreadMessage(PackageRequest request) =>
    request.messages.unreadForBusiness &&
    businessStageOf(request) != BusinessRequestStage.closed;

/// Waiting for the business only because of a message (no price owed).
bool requestOnlyHasUnreadMessage(PackageRequest request) =>
    requestHasUnreadMessage(request) &&
    !(request.status == requestStatusNew && !businessWaitsForPhoto(request)) &&
    !requestHasWaitingBargain(request);

/// When the business's wait began: when the request arrived, or later, when
/// the photo it asked for came in. Null when the arrival is not known yet.
DateTime? waitingSince(PackageRequest request) {
  // A request that waits only for a customer message waits from that message
  // (docs/REQUEST_VOICE.md).
  if (requestOnlyHasUnreadMessage(request)) {
    final at = request.messages.summary.lastAtMs;
    if (at > 0) return DateTime.fromMillisecondsSinceEpoch(at);
  }
  // A customer's "better price" ask starts a new wait (docs/ASK_DISCOUNT.md).
  if (requestHasWaitingBargain(request)) {
    final at = request.bargain.bargain!.askedAtMs;
    if (at > 0) return DateTime.fromMillisecondsSinceEpoch(at);
  }
  final created = request.createdAt;
  if (created == null) return null;
  final ask = request.photoAsk;
  if (ask == null || ask.isCustomerSourced || ask.doneAtMs <= 0) {
    return created;
  }
  final came = DateTime.fromMillisecondsSinceEpoch(ask.doneAtMs);
  return came.isAfter(created) ? came : created;
}

/// Status "new" (no price sent yet) and not waiting for a photo the business
/// asked for; the longest wait first: the one to answer first.
List<PackageRequest> waitingForBusiness(Iterable<PackageRequest> requests) {
  final out = requests
      .where(
        (r) =>
            (r.status == requestStatusNew && !businessWaitsForPhoto(r)) ||
            requestHasWaitingBargain(r) ||
            requestHasUnreadMessage(r),
      )
      .toList();
  out.sort((a, b) {
    final at = waitingSince(a), bt = waitingSince(b);
    if (at == null && bt == null) return a.id.compareTo(b.id);
    if (at == null) return 1;
    if (bt == null) return -1;
    final byTime = at.compareTo(bt);
    return byTime != 0 ? byTime : a.id.compareTo(b.id);
  });
  return out;
}

/// "Later" hides the pop-up until the app comes back, or until a request
/// arrives that was not there when Later was pressed.
bool waitingPopupShouldShow(List<String> ids, Set<String>? dismissed) {
  if (ids.isEmpty) return false;
  if (dismissed == null) return true;
  return ids.any((id) => !dismissed.contains(id));
}

/// How long it has waited; null when the time is not known yet.
Duration? waitedFor(PackageRequest request, DateTime now) {
  final since = waitingSince(request);
  if (since == null) return null;
  final span = now.difference(since);
  return span.isNegative ? Duration.zero : span;
}

/// Time left on an open price comparison; null for an ordinary request or
/// once it has ended.
Duration? comparisonTimeLeft(PackageRequest request, DateTime now) {
  if (!request.isOpenAsk) return null;
  final end = request.ask?.answerBy;
  if (end == null || !end.isAfter(now)) return null;
  return end.difference(now);
}

/// "5 min", "3 h", "2 days": minutes under an hour, hours under two days.
String waitSpanText(AppLocalizations l10n, Duration span) {
  final minutes = span.inMinutes;
  if (minutes < 60) return l10n.wrqMinutes(minutes < 1 ? 1 : minutes);
  final hours = span.inHours;
  if (hours < 48) return l10n.wrqHours(hours);
  return l10n.wrqDays(span.inDays);
}
