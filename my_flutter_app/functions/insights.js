"use strict";

/**
 * Insights (owner, 2026-12-14: "understand what works"). Six numbers about
 * package requests, computed once a night and stored in one document
 * (platformInsights/latest); the console only reads it. This file is pure:
 * the reading of Firestore and the writing live in index.js.
 *
 * Test records (platformConfig/testRecords, marked in the admin console) are
 * left out everywhere: a test business, a test person, or anything of theirs.
 */

const {testSets} = require("./new_accounts");

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;
const REPEAT_DAYS = 90;
/** Statuses that mean the customer's request ended without a package. */
const LOST_STATUSES = ["declined", "customer_declined", "cancelled",
  "expired"];
const NO_REASON = "(no reason given)";
const TOP_REASONS = 10;

/**
 * @param {*} value Anything.
 * @return {number} A finite number, 0 otherwise.
 */
function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {*} value A Timestamp, number or nothing.
 * @return {number} Epoch ms, 0 for none.
 */
function ms(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  return num(value);
}

/**
 * @param {number[]} values Numbers.
 * @return {number} The median, 0 for none.
 */
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * @param {number} part Part.
 * @param {number} whole Whole.
 * @return {number} Percent, one decimal, 0 when whole is 0.
 */
function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/**
 * @param {object} request A stored request.
 * @param {{people: Set<string>, businesses: Set<string>}} tests testSets.
 * @return {boolean} Whether it belongs to a test business or person.
 */
function isTestRequest(request, tests) {
  if (tests.businesses.has(String(request?.businessId || ""))) return true;
  return [request?.sender?.uid, request?.submittedByUid]
      .some((uid) => uid && tests.people.has(String(uid)));
}

/**
 * @param {object} line A stored containerLines document.
 * @param {object} tests testSets.
 * @return {boolean} Whether it belongs to a test business or person.
 */
function isTestLine(line, tests) {
  if (tests.businesses.has(String(line?.businessId || ""))) return true;
  return [line?.customerId, line?.customerUid]
      .some((uid) => uid && tests.people.has(String(uid)));
}

/**
 * @param {object} request A stored request.
 * @return {number} When the first estimate went out, 0 when none yet.
 */
function firstEstimateMs(request) {
  const history = Array.isArray(request?.estimateHistory) ?
    request.estimateHistory : [];
  const first = history.find((e) => ms(e?.sentAtMs || e?.sentAt) > 0);
  if (first) return ms(first.sentAtMs || first.sentAt);
  return ms(request?.estimate?.sentAtMs || request?.estimate?.sentAt);
}

/**
 * @param {object} line A stored line.
 * @return {boolean} Whether the price is fully paid.
 */
function linePaid(line) {
  const price = num(line?.priceCents);
  return price > 0 && num(line?.paidCents) >= price;
}

/**
 * @param {object[]} requests Requests of the last 30 days, test left out.
 * @param {Map<string, object>} linesById Lines by id.
 * @return {{stages: Array<{id: string, count: number, pct: number}>,
 *   delivered: number, paid: number}} The funnel.
 */
function computeFunnel(requests, linesById) {
  let priced = 0;
  let confirmed = 0;
  let received = 0;
  let delivered = 0;
  let paid = 0;
  let either = 0;
  for (const r of requests) {
    const status = String(r.status || "");
    // A request made one line, or several (a package and its cars): it is
    // delivered / paid when all of them are.
    const ids = Array.isArray(r.lineIds) && r.lineIds.length > 0 ?
      r.lineIds : (r.lineId ? [r.lineId] : []);
    const made = ids.map((id) => linesById.get(String(id))).filter(Boolean);
    const isReceived = status === "received" || Boolean(r.lineId);
    const isConfirmed = isReceived || status === "confirmed" ||
      num(r.confirmedAtMs) > 0;
    const isPriced = isConfirmed || status === "estimate_sent" ||
      firstEstimateMs(r) > 0;
    if (isPriced) priced += 1;
    if (isConfirmed) confirmed += 1;
    if (isReceived) received += 1;
    const isDelivered = made.length > 0 &&
      made.length === ids.length && made.every((l) => Boolean(l.deliveredAt));
    const isPaid = made.length > 0 &&
      made.length === ids.length && made.every((l) => linePaid(l));
    if (isDelivered) delivered += 1;
    if (isPaid) paid += 1;
    if (isDelivered || isPaid) either += 1;
  }
  const total = requests.length;
  const stage = (id, count) => ({id, count, pct: pct(count, total)});
  return {
    stages: [stage("created", total), stage("priced", priced),
      stage("confirmed", confirmed), stage("received", received),
      stage("deliveredOrPaid", either)],
    delivered,
    paid,
  };
}

/**
 * How a business answered one request. A price the server sent at once
 * (every piece already priced) is apart: nobody answered by hand.
 *
 * @param {object} request A stored request.
 * @return {{kind: string, minutes: number}} kind: "waiting" (no price yet),
 *   "automatic", "answered" (with the minutes it took), or "" (it ended
 *   with no price).
 */
function answerOf(request) {
  const created = ms(request.createdAtMs || request.createdAt);
  const sent = firstEstimateMs(request);
  if (!sent) {
    return {kind: request.status === "new" ? "waiting" : "", minutes: 0};
  }
  if (sent - created < 1000) return {kind: "automatic", minutes: 0};
  return {kind: "answered", minutes: (sent - created) / 60000};
}

/**
 * Median minutes from request to first estimate, per business. Estimates
 * the server sent at once (every piece already priced) are counted apart:
 * they say nothing about how fast the business answers.
 *
 * @param {object[]} requests Requests of the last 30 days, test left out.
 * @param {Object<string, string>} names Business names by id.
 * @return {object[]} One row per business, most answered first.
 */
function computeResponseSpeed(requests, names) {
  const by = new Map();
  for (const r of requests) {
    const id = String(r.businessId || "");
    if (!id) continue;
    const row = by.get(id) || {businessId: id,
      businessName: names[id] || String(r.businessName || id),
      answered: 0, automatic: 0, waiting: 0, minutes: []};
    by.set(id, row);
    const answer = answerOf(r);
    if (answer.kind) row[answer.kind] += 1;
    if (answer.kind === "answered") row.minutes.push(answer.minutes);
  }
  return [...by.values()].map((row) => ({
    businessId: row.businessId,
    businessName: row.businessName,
    answered: row.answered,
    automatic: row.automatic,
    waiting: row.waiting,
    medianMinutes: Math.round(median(row.minutes) * 10) / 10,
  })).sort((a, b) => b.answered - a.answered ||
    a.businessName.localeCompare(b.businessName));
}

/**
 * Customers (by sender phone) with two or more requests or packages in 90
 * days. A package that came from a request is the same send, counted once.
 *
 * @param {object[]} requests Requests of the last 90 days, test left out.
 * @param {object[]} lines Lines of the last 90 days, test left out.
 * @return {{windowDays: number, customers: number, repeatCustomers: number,
 *   sharePct: number}} The share.
 */
function computeRepeat(requests, lines) {
  const sends = new Map();
  const add = (phone) => {
    const key = String(phone || "").trim();
    if (key) sends.set(key, (sends.get(key) || 0) + 1);
  };
  for (const r of requests) add(r.sender?.phoneE164);
  for (const line of lines) {
    if (line.requestId) continue;
    if (line.ownerKind === "stock") continue;
    add(line.customerPhone);
  }
  const customers = sends.size;
  const repeatCustomers = [...sends.values()].filter((n) => n >= 2).length;
  return {windowDays: REPEAT_DAYS, customers, repeatCustomers,
    sharePct: pct(repeatCustomers, customers)};
}

/**
 * @param {object[]} lines Lines of the last 30 days, test left out.
 * @param {Object<string, string>} names Business names by id.
 * @return {{totalPriceCents: number, totalPaidCents: number,
 *   byBusiness: object[], byRoute: object[]}} Money, biggest first.
 */
function computeMoney(lines, names) {
  const sum = (rows, key, label) => {
    const by = new Map();
    for (const line of lines) {
      if (line.ownerKind === "stock") continue;
      const id = key(line);
      if (!id) continue;
      const row = by.get(id) || {id, name: label(line, id), packages: 0,
        priceCents: 0, paidCents: 0};
      by.set(id, row);
      row.packages += 1;
      row.priceCents += Math.max(0, num(line.priceCents));
      row.paidCents += Math.max(0, num(line.paidCents));
    }
    return [...by.values()].sort((a, b) => b.priceCents - a.priceCents ||
      a.name.localeCompare(b.name));
  };
  const byBusiness = sum(lines,
      (l) => String(l.businessId || ""), (l, id) => names[id] || id);
  const byRoute = sum(lines,
      (l) => String(l.destinationCountryId || l.destinationCountryName || ""),
      (l, id) => String(l.destinationCountryName || id));
  return {
    totalPriceCents: byBusiness.reduce((s, r) => s + r.priceCents, 0),
    totalPaidCents: byBusiness.reduce((s, r) => s + r.paidCents, 0),
    byBusiness: byBusiness.map(({id, name, ...rest}) =>
      ({businessId: id, businessName: name, ...rest})),
    byRoute: byRoute.map(({id, name, ...rest}) =>
      ({countryId: id, countryName: name, ...rest})),
  };
}

/**
 * Where requests came from. Only what is stored: the channel (web, app,
 * WhatsApp) and "found on Laawol" or "business's own link". No ad or
 * campaign field is stored on a request, so ads are reported as not
 * tracked, never guessed.
 *
 * @param {object[]} requests Requests of the last 30 days, test left out.
 * @return {object} Counts.
 */
function computeSources(requests) {
  const count = (pick) => {
    const by = new Map();
    for (const r of requests) {
      const id = pick(r) || "unknown";
      by.set(id, (by.get(id) || 0) + 1);
    }
    return [...by.entries()].map(([id, n]) => ({id, count: n}))
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  };
  return {
    total: requests.length,
    byChannel: count((r) => String(r.channel || "")),
    byFoundVia: count((r) => String(r.foundVia || "")),
    adTracked: false,
  };
}

/**
 * Requests that ended without a package, closed in the last 30 days (or
 * since the moment asked for).
 *
 * @param {object[]} requests Requests (last 90 days created), test left out.
 * @param {Object<string, string>} names Business names by id.
 * @param {number} nowMs Now.
 * @param {number} [sinceMs] Closed from this moment on.
 * @return {object} Totals, by reason and by business.
 */
function computeLost(requests, names, nowMs,
    sinceMs = nowMs - WINDOW_DAYS * DAY_MS) {
  const byStatus = {declined: 0, customer_declined: 0, cancelled: 0,
    expired: 0};
  const reasons = new Map();
  const businesses = new Map();
  let total = 0;
  for (const r of requests) {
    const status = String(r.status || "");
    if (!LOST_STATUSES.includes(status)) continue;
    const closed = num(r.closedAtMs) || ms(r.createdAtMs);
    if (closed < sinceMs) continue;
    total += 1;
    byStatus[status] += 1;
    const text = String(r.declineReason || "").trim().slice(0, 80);
    const key = text ? text.toLowerCase() : NO_REASON;
    const reason = reasons.get(key) || {reason: text || NO_REASON, count: 0};
    reason.count += 1;
    reasons.set(key, reason);
    const id = String(r.businessId || "");
    const row = businesses.get(id) || {businessId: id,
      businessName: names[id] || String(r.businessName || id),
      declined: 0, customerDeclined: 0, cancelled: 0, expired: 0, total: 0};
    businesses.set(id, row);
    const field = status === "customer_declined" ? "customerDeclined" : status;
    row[field] += 1;
    row.total += 1;
  }
  return {
    total,
    byStatus: {declined: byStatus.declined,
      customerDeclined: byStatus.customer_declined,
      cancelled: byStatus.cancelled, expired: byStatus.expired},
    byReason: [...reasons.values()]
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
        .slice(0, TOP_REASONS),
    byBusiness: [...businesses.values()]
        .sort((a, b) => b.total - a.total ||
          a.businessName.localeCompare(b.businessName)),
  };
}

/**
 * @param {object} input {requests (created in the last 90 days), lines
 *   (created in the last 90 days), names {businessId: name}, testEntries
 *   (platformConfig/testRecords `entries`), nowMs}.
 * @return {object} The platformInsights/latest body (without computedAt).
 */
function computeInsights(input) {
  const nowMs = num(input.nowMs);
  const tests = testSets(input.testEntries);
  const names = input.names || {};
  const from30 = nowMs - WINDOW_DAYS * DAY_MS;
  const requests90 = (input.requests || [])
      .filter((r) => !isTestRequest(r, tests));
  const lines90 = (input.lines || []).filter((l) => !isTestLine(l, tests));
  const requests30 = requests90
      .filter((r) => ms(r.createdAtMs || r.createdAt) >= from30);
  const lines30 = lines90.filter((l) => ms(l.createdAt) >= from30);
  const linesById = new Map(lines90.map((l) => [String(l.id), l]));
  return {
    windowDays: WINDOW_DAYS,
    funnel: computeFunnel(requests30, linesById),
    responseSpeed: computeResponseSpeed(requests30, names),
    repeat: computeRepeat(requests90, lines90),
    money: computeMoney(lines30, names),
    sources: computeSources(requests30),
    lost: computeLost(requests90, names, nowMs),
  };
}

module.exports = {
  DAY_MS, WINDOW_DAYS, REPEAT_DAYS, LOST_STATUSES, NO_REASON,
  num, ms, pct, median, firstEstimateMs, answerOf,
  isTestRequest, isTestLine, computeFunnel, computeResponseSpeed,
  computeRepeat, computeMoney, computeSources,
  computeLost, computeInsights,
};
