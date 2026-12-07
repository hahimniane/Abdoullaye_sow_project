import '../l10n/app_localizations.dart';
import 'package_requests.dart';

/// Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): the
/// requests still waiting for the business's price. The home's red bar and
/// pop-up read these; requests waiting on their customer never count.
///
/// Pure: no Firebase, no widgets. Mirrors admin_web/src/lib/waiting-requests.ts.

/// Status "new" (no price sent yet), oldest first: the one to answer first.
List<PackageRequest> waitingForBusiness(Iterable<PackageRequest> requests) {
  final out = requests.where((r) => r.status == requestStatusNew).toList();
  out.sort((a, b) {
    final at = a.createdAt, bt = b.createdAt;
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
  final created = request.createdAt;
  if (created == null) return null;
  final span = now.difference(created);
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
