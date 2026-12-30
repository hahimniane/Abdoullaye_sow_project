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
const {ALL_COUNTRIES} = require("./country_catalog");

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

/**
 * A country id or name as one key: lower case, no accents, words joined by
 * "-" ("Côte d'Ivoire" -> "cote-d-ivoire").
 *
 * @param {*} raw An id, a name or an ISO code.
 * @return {string} The key, or "".
 */
function countryKey(raw) {
  return String(raw ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Other ways the same countries are written (French names, the old slug).
const COUNTRY_ALIASES = Object.freeze({
  "ivory-coast": "CI", "cote-divoire": "CI", "guinee": "GN",
  "guinee-conakry": "GN", "guinea-conakry": "GN",
  "usa": "US", "etats-unis": "US",
});

// Every catalog country by its id and by its name (country_catalog.js), so
// "guinea", "Guinea" and "gn" are one country, and "c-te-d-ivoire" (the
// stored id), "Côte d'Ivoire" and "ci" another. Exact keys only: "Equatorial
// Guinea" and "Guinea-Bissau" are not Guinea.
const ISO_BY_KEY = (() => {
  const map = new Map(Object.entries(COUNTRY_ALIASES));
  ALL_COUNTRIES.forEach((country) => {
    map.set(countryKey(country.id), country.code);
    map.set(countryKey(country.name), country.code);
  });
  return map;
})();
const ISO_CODES = new Set(ALL_COUNTRIES.map((country) => country.code));

/**
 * @param {*} country A destination as stored ({id, name, code}) or one
 *   id / name / ISO code.
 * @return {string} Its ISO alpha-2 code, or "" when it is not a country.
 */
function countryIso(country) {
  const value = country && typeof country === "object" ? country :
    {id: country};
  for (const raw of [value.code, value.id, value.name]) {
    const key = countryKey(raw);
    if (!key) continue;
    if (/^[a-z]{2}$/.test(key) && ISO_CODES.has(key.toUpperCase())) {
      return key.toUpperCase();
    }
    const iso = ISO_BY_KEY.get(key);
    if (iso) return iso;
  }
  return "";
}

/**
 * The number a customer of one country gets for a company
 * (docs/BUSINESS_NUMBERS.md "One number per country"): the business's
 * `countryPhones` entry for that country when it is a usable number, else
 * the business's `phone`. Keys of `countryPhones` may be ids, names or ISO
 * codes ("guinea", "gn", "c-te-d-ivoire", "ci").
 *
 * @param {object} business businesses/{id}.
 * @param {*} country The customer's country (see countryIso), or nothing.
 * @return {string} The number as saved, or "".
 */
function phoneForCountry(business, country) {
  const fallback = String(business?.phone ?? "").trim();
  const map = business?.countryPhones;
  const iso = countryIso(country);
  if (!iso || !map || typeof map !== "object" || Array.isArray(map)) {
    return fallback;
  }
  for (const [key, value] of Object.entries(map)) {
    if (countryIso(key) === iso && businessPhoneE164(value)) {
      return String(value).trim();
    }
  }
  return fallback;
}

/**
 * The country whose number a request's customer gets: where it goes, or,
 * on the Guinea -> USA route, where it comes from (the customer is there).
 *
 * @param {object} request A stored request or ask.
 * @return {{id: string, name: string}} The country (may be empty).
 */
function requestCountryOf(request) {
  const toUs = String(request?.direction || "") === "to_us";
  return toUs ?
    {id: String(request?.originCountryId || ""),
      name: String(request?.originCountryName || "")} :
    {id: String(request?.destinationCountryId || ""),
      name: String(request?.destinationCountryName || "")};
}

module.exports = {
  businessPhoneE164,
  countryIso,
  phoneForCountry,
  requestCountryOf,
  optionRowsWithPhones,
  ownsAsk,
  signedInAccount,
};
