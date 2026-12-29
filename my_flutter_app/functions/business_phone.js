"use strict";

// Company phone numbers for signed-in customers (docs/BUSINESS_NUMBERS.md).
// Pure - no Firestore, no network.
//
// A customer signed in with a real account (not a guest, not an anonymous
// session) sees each company's number with Call and WhatsApp wherever the
// sending flow names that company. Guests never get a company's number from
// the server before they choose it.

const {STATUS, strictE164, toE164} = require("./phone_e164");
const {isAnonymousCaller} = require("./guest_contact");

// What people type around a number: spaces, dashes, dots and brackets.
const FORMATTING = /[\s().\-\u00a0]/g;

/**
 * A business's saved phone as +E.164, for a WhatsApp link. The businesses
 * are in the US, so a bare 10-digit number (or 1 + 10 digits) is a US one;
 * the NANP shape is checked by phone_e164.js. Anything else is "".
 *
 * @param {*} raw businesses/{id}.phone as saved.
 * @return {string} +E.164, or "".
 */
function businessPhoneE164(raw) {
  const typed = String(raw ?? "").trim();
  if (!typed) return "";
  if (typed.startsWith("+")) return strictE164(typed);
  const digits = typed.replace(FORMATTING, "");
  if (!/^\d+$/.test(digits)) return "";
  if (digits.length !== 10 &&
      !(digits.length === 11 && digits.startsWith("1"))) {
    return "";
  }
  const parsed = toE164(digits, {regionIso: "US"});
  return parsed.status === STATUS.OK ? parsed.e164 : "";
}

/**
 * @param {*} auth A callable request's auth.
 * @return {boolean} Whether the caller is signed in with a real account.
 */
function signedInAccount(auth) {
  return Boolean(auth?.uid) && !isAnonymousCaller(auth);
}

/**
 * The prices page shows phones only to the signed-in owner of the ask (the
 * same check the Firestore rule for packageAsks uses).
 *
 * @param {*} auth A callable request's auth.
 * @param {object} ask The ask.
 * @return {boolean} Whether the viewer is the ask's signed-in sender.
 */
function ownsAsk(auth, ask) {
  return signedInAccount(auth) &&
    String(auth.uid) === String(ask?.sender?.uid || "");
}

/**
 * Compare-step rows (listPackageRequestOptions): `businessPhone` and
 * `businessPhoneE164` for a signed-in account, both "" for everyone else.
 * Never changes the rows it is given (some are cached).
 *
 * @param {object[]} rows The option rows.
 * @param {boolean} signedIn signedInAccount(request.auth).
 * @return {object[]} New rows.
 */
function optionRowsWithPhones(rows, signedIn) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const phone = signedIn ? String(row?.businessPhone || "") : "";
    return {...row, businessPhone: phone,
      businessPhoneE164: businessPhoneE164(phone)};
  });
}

module.exports = {
  businessPhoneE164,
  optionRowsWithPhones,
  ownsAsk,
  signedInAccount,
};
