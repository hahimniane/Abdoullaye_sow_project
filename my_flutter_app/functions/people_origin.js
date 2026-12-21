"use strict";

/**
 * Who made a customer's account (owner, 2026-12-20: "can we filter customers
 * that were added by the business and customers that added themselves").
 * Pure: phone_accounts.js writes `accountOrigin` and `createdFrom` on the
 * profile; this reads them. docs/PHONE_ACCOUNTS.md §9.
 */

const ADDED_BY = Object.freeze({
  // A business typed the number on a package, a parked car, a shipment.
  BUSINESS: "business",
  // The person signed up, signed in, or sent a request of their own.
  SELF: "self",
  // Another customer named them, as the receiver of a request.
  CUSTOMER: "customer",
});

// Requests a customer sends; every other record is saved by a business.
const CUSTOMER_REQUESTS = new Set(["packageRequests", "freightQuoteRequests"]);

/**
 * @param {object} profile A users/{uid} profile.
 * @return {string} An ADDED_BY value; "" for anyone who is not a customer.
 */
function accountAddedBy(profile) {
  if (!profile || String(profile.role || "customer") !== "customer") return "";
  if (profile.accountOrigin !== "shipment") return ADDED_BY.SELF;
  const from = profile.createdFrom || {};
  if (!CUSTOMER_REQUESTS.has(String(from.collection || ""))) {
    return ADDED_BY.BUSINESS;
  }
  return String(from.field || "").startsWith("receiver") ?
    ADDED_BY.CUSTOMER : ADDED_BY.SELF;
}

/**
 * @param {*} value What the directory was asked for.
 * @return {string} An ADDED_BY value, or "" for everyone.
 */
function addedByFilter(value) {
  return Object.values(ADDED_BY).includes(value) ? value : "";
}

/**
 * @param {Array<object>} people Directory rows with `addedBy`.
 * @param {*} value The filter asked for.
 * @return {Array<object>} The rows to return.
 */
function filterByAddedBy(people, value) {
  const wanted = addedByFilter(value);
  return wanted ? people.filter((person) => person.addedBy === wanted) : people;
}

/**
 * The record that made the account, when a business saved it.
 *
 * @param {object} profile A users/{uid} profile.
 * @return {?{collection: string, recordId: string}} Null when there is none.
 */
function addedByRecord(profile) {
  if (accountAddedBy(profile) !== ADDED_BY.BUSINESS) return null;
  const collection = String(profile.createdFrom?.collection || "").trim();
  const recordId = String(profile.createdFrom?.recordId || "").trim();
  if (!collection || !recordId || /\//.test(collection + recordId)) return null;
  return {collection, recordId};
}

module.exports = {
  ADDED_BY, accountAddedBy, addedByFilter, filterByAddedBy, addedByRecord,
};
