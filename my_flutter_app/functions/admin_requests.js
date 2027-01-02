/**
 * Every package request, for Laawol's super admins, with the customer's and
 * the receiver's names and numbers (docs/ADMIN_REQUESTS.md).
 *
 * A number hidden from the businesses (docs/REQUEST_CONTACT.md), or kept on
 * the ask sent to several businesses, is never hidden from Laawol itself.
 *
 * Pure: no Firestore here, so every rule is unit-tested
 * (test/admin-requests.test.js).
 */

const requestContact = require("./request_contact");
const packagePerKg = require("./package_per_kg");

// Companies' requests read for one page. One ask writes one per company.
const PAGE_ROWS = 200;

/**
 * Where a customer's request stands, over every company asked. The best
 * news wins: one company's refusal is not the customer's answer.
 */
const STAGE = Object.freeze({
  ACCEPTED: "accepted",
  PRICED: "priced",
  WAITING: "waiting",
  REFUSED: "refused",
  ENDED: "ended",
});

/**
 * @param {*} value Anything.
 * @param {number} [max] Longest kept.
 * @return {string} A trimmed string.
 */
function text(value, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * @param {Array<string>} statuses Each company's status.
 * @return {string} One of STAGE.
 */
function stageOf(statuses) {
  const has = (...wanted) => wanted.some((s) => statuses.includes(s));
  if (has("confirmed", "received")) return STAGE.ACCEPTED;
  if (has("estimate_sent")) return STAGE.PRICED;
  if (has("new")) return STAGE.WAITING;
  // Only companies said no: the customer never got to choose.
  if (statuses.length && statuses.every((s) => s === "declined")) {
    return STAGE.REFUSED;
  }
  return STAGE.ENDED;
}

/**
 * @param {Array<?object>} sources People objects, best first.
 * @return {{name: string, phone: string}} The first name and number found.
 */
function personFrom(sources) {
  const pick = (key, max) => sources.map((s) => text(s?.[key], max))
      .find(Boolean) || "";
  return {name: pick("name", 120), phone: pick("phoneE164", 40)};
}

/**
 * A guest request has no account to mark as a test, so ours say it in the
 * name ("Hassimiou Niane TEST"): the whole word, in capitals.
 *
 * @param {string} name The sender's name.
 * @return {boolean} Whether the name says it is a test.
 */
function namedTest(name) {
  return /(^|\s)TEST(\s|$)/.test(String(name || ""));
}

/**
 * One page of requests, newest first, one entry per customer request: the
 * companies of one ask are lines of the same entry.
 *
 * @param {Array<{id: string, data: object}>} rows packageRequests, newest
 *   first.
 * @param {object} extra {contacts, asks, tests}: contact documents by
 *   request id, ask documents by ask id, the marked tests
 *   ({people, businesses} sets).
 * @return {Array<object>} The entries.
 */
function buildRequests(rows, {contacts = {}, asks = {}, tests = {}} = {}) {
  const groups = new Map();
  for (const row of rows) {
    const key = text(row.data?.askId) || row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const isPerson = (id) => Boolean(id) && Boolean(tests.people?.has(id));
  return [...groups.entries()].map(([key, list]) => {
    const shown = list.map((row) =>
      requestContact.withContact(row.data || {}, contacts[row.id] || null));
    const first = shown[0];
    const ask = first.askId ? asks[key] || {} : {};
    const sender = personFrom([...shown.map((r) => r.sender), ask.sender]);
    const receiver = personFrom([...shown.map((r) => r.receiver),
      ask.receiver]);
    // The company with the most of the order describes it best: one that
    // cannot take everything holds only its part.
    const widest = shown.reduce((best, r) =>
      (r.pieces?.length || 0) > (best.pieces?.length || 0) ? r : best, first);
    const uid = text(first.submittedByUid, 128);
    return {
      id: key,
      requestId: list[0].id,
      askId: text(first.askId, 128),
      // When the customer sent it: a company Laawol added came later.
      createdAtMs: Math.min(...shown.map((r) => Number(r.createdAtMs) || 0)),
      name: sender.name,
      phone: sender.phone,
      receiverName: receiver.name,
      receiverPhone: receiver.phone,
      language: first.language === "fr" ? "fr" :
        first.language === "en" ? "en" : "",
      channel: text(first.channel, 40),
      shipMode: first.shipMode === "air" ? "air" : "sea",
      countryId: text(first.destinationCountryId, 80),
      countryName: text(first.destinationCountryName, 120),
      handoff: text(first.handoff, 40),
      // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.8): a badge.
      handledBy: text(first.handledBy || ask.handledBy, 20),
      pieces: Array.isArray(widest.pieces) ? widest.pieces : [],
      stage: stageOf(shown.map((r) => text(r.status, 40))),
      test: isPerson(uid) || isPerson(text(ask.sender?.uid, 128)) ||
        namedTest(sender.name) ||
        shown.every((r) => Boolean(tests.businesses?.has(r.businessId))),
      companies: shown.map((r, i) => ({
        requestId: list[i].id,
        code: text(r.code, 20),
        businessId: text(r.businessId, 128),
        businessName: text(r.businessName, 160),
        status: text(r.status, 40),
        totalCents: Number.isFinite(r.estimate?.totalCents) ?
          r.estimate.totalCents : null,
        // No total before the scale: the price of a kilo instead.
        perKg: packagePerKg.weightUnknown(r.estimate) ?
          packagePerKg.perKgView(r.estimate) : null,
        reason: text(r.declineReason),
        numberHidden: requestContact.isSealed(r),
      })),
    };
  });
}

/**
 * Rows of a full page that can be shown now: the last moment may be cut in
 * the middle of an ask, so it waits for the next page. One ask's companies
 * share the same createdAtMs.
 *
 * @param {Array<{id: string, data: object}>} rows Newest first.
 * @param {number} [pageRows] The page size asked for.
 * @return {{rows: Array<object>, nextBeforeMs: number}} The rows kept and
 *   where the next page starts (0: no more).
 */
function cutPage(rows, pageRows = PAGE_ROWS) {
  if (rows.length < pageRows) return {rows, nextBeforeMs: 0};
  const at = (row) => Number(row.data?.createdAtMs) || 0;
  const last = at(rows[rows.length - 1]);
  const kept = rows.filter((row) => at(row) > last);
  // One moment holding a whole page cannot happen; never loop if it does.
  if (!kept.length) return {rows, nextBeforeMs: last};
  return {rows: kept, nextBeforeMs: last + 1};
}

module.exports = {
  PAGE_ROWS, STAGE, stageOf, namedTest, buildRequests, cutPage,
};
