"use strict";

/**
 * New accounts, once a day (owner, 2026-12-14: "i want to get a
 * notification on my phone" when people create new accounts; option A:
 * everyone, split by type). Pure rules and words; the reading and sending
 * live in app_downloads_handlers.js, beside the downloads message.
 *
 * Test records (platformConfig/testRecords, marked in the admin console) are
 * never counted: a test person, or anyone of a test business.
 */

const {newYorkTime} = require("./app_downloads");

const NEW_ACCOUNTS_TYPE = "new_accounts";
const NEW_ACCOUNTS_HOUR = 9;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Kinds in the order they are told. */
const KINDS = ["signedUp", "added", "owner", "staff"];

/**
 * @param {object} state {sentDay, throughMs} as kept.
 * @param {number} nowMs Now.
 * @return {{due: boolean, day: string, fromMs: number}} The window starts
 *   where the last one ended (the day before, the first time).
 */
function accountsDue(state, nowMs) {
  const {day, hour} = newYorkTime(nowMs);
  const due = hour >= NEW_ACCOUNTS_HOUR && state?.sentDay !== day;
  const kept = Number(state?.throughMs) || 0;
  const fromMs = kept > 0 && kept < nowMs ? kept : nowMs - DAY_MS;
  return {due, day, fromMs};
}

/**
 * @param {object} entries platformConfig/testRecords `entries`.
 * @return {{people: Set<string>, businesses: Set<string>}}
 */
function testSets(entries) {
  const people = new Set();
  const businesses = new Set();
  for (const key of Object.keys(entries || {})) {
    const [kind, ...rest] = key.split(":");
    const id = rest.join(":");
    if (!id) continue;
    if (kind === "person") people.add(id);
    if (kind === "business") businesses.add(id);
  }
  return {people, businesses};
}

/**
 * @param {object} user A users/{uid} profile.
 * @return {?string} signedUp | added | owner | staff, or null (admins,
 *   contacts and invitations are not new accounts).
 */
function accountKind(user) {
  const role = String(user?.role || "customer");
  if (role === "businessOwner") return "owner";
  if (role === "staff") return "staff";
  if (role !== "customer") return null;
  return user?.accountOrigin === "shipment" ? "added" : "signedUp";
}

/**
 * @param {Array<{id: string, data: object}>} users Created in the window.
 * @param {object} tests testSets' answer.
 * @return {object} Counts by kind, and `total`.
 */
function countAccounts(users, tests) {
  const counts = {signedUp: 0, added: 0, owner: 0, staff: 0, total: 0};
  for (const {id, data} of users || []) {
    if (tests.people.has(id)) continue;
    const businessId = String(data?.businessId || "");
    if (businessId && tests.businesses.has(businessId)) continue;
    const kind = accountKind(data);
    if (!kind) continue;
    counts[kind] += 1;
    counts.total += 1;
  }
  return counts;
}

/**
 * @param {string} language en | fr.
 * @param {object} counts countAccounts' answer.
 * @return {?{title: string, body: string}} Null when nobody is new: the
 *   owner hears only on days with news.
 */
function accountsMessage(language, counts) {
  const total = Number(counts?.total) || 0;
  if (total === 0) return null;
  const fr = language === "fr";
  const s = (n) => (n === 1 ? "" : "s");
  const words = {
    signedUp: (n) => fr ?
      `${n} client${s(n)} inscrit${s(n)} ` +
        `${n === 1 ? "lui" : "eux"}-même${s(n)}` :
      `${n} customer${s(n)} signed up`,
    added: (n) => fr ?
      `${n} client${s(n)} ajouté${s(n)} depuis un colis` :
      `${n} customer${s(n)} added from a package`,
    owner: (n) => fr ?
      `${n} propriétaire${s(n)} d’entreprise` :
      `${n} business owner${s(n)}`,
    staff: (n) => fr ? `${n} employé${s(n)}` : `${n} staff`,
  };
  const parts = KINDS.filter((kind) => counts[kind] > 0)
      .map((kind) => words[kind](counts[kind]));
  return {
    title: fr ?
      `Laawol : ${total} nouveau${total === 1 ? "" : "x"} compte${s(total)}` :
      `Laawol: ${total} new account${s(total)}`,
    body: `${parts.join(", ")}.`,
  };
}

module.exports = {
  NEW_ACCOUNTS_TYPE, NEW_ACCOUNTS_HOUR, DAY_MS, KINDS,
  accountsDue, testSets, accountKind, countAccounts, accountsMessage,
};
