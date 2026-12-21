"use strict";

/**
 * "Tell me when you ship to my country" (owner, 2026-12-15): someone who
 * wants to send to a country no business serves yet leaves a WhatsApp number
 * and is told once a company ships there. Pure rules and words: nothing here
 * reads Firestore, sends a message or looks at a clock. The reading, the
 * writing and the sending live in country_waitlist_handlers.js.
 *
 * Collection `countryWaitlist/{digits}_{countryId}`: one document per phone
 * number and country, so a second submission updates the first. Written only
 * by the server (joinCountryWaitlist, the WhatsApp form); read by platform
 * admins.
 *
 * The country id is the catalog's id ("mali", "guinea"): the same id a
 * business's destination carries, so "is it served" is a plain comparison.
 */

const {ALL_COUNTRIES} = require("./country_catalog");
const {strictE164} = require("./phone_e164");

const COLLECTION = "countryWaitlist";
/**
 * {notifyEnabled: true} turns on the WhatsApp message to people who waited.
 * Absent or false: nothing is sent and nobody is marked as told (the
 * template `country_available` must be approved by Meta first).
 */
const CONFIG_DOC = "appConfig/countryWaitlist";

const ITEM_KINDS = Object.freeze(["barrel", "packages", "car", "other"]);
const SOURCES = Object.freeze(["web", "whatsapp", "app"]);
/** What a client may say about itself (WhatsApp is the server's word). */
const CLIENT_SOURCES = Object.freeze(["web", "app"]);
/** A route: the country is open one way, and the person wants the other. */
const SHIP_MODES = Object.freeze(["air", "sea"]);
const LIMITS = Object.freeze({name: 80, fromText: 80, countryName: 120});
const DEFAULT_FROM = "United States";
/** Entries per run of the notifier and per admin list. */
const NOTIFY_BATCH = 200;
const LIST_MAX = 2000;
/** A send that fails for a passing reason is tried this many times. */
const MAX_ATTEMPTS = 3;

/** Worded refusals, by the reason the callable answers. */
const REASONS = Object.freeze({
  country_invalid: "Choose a country.",
  name_required: "Enter your name.",
  phone_invalid: "Enter your WhatsApp number with its country code.",
  item_kind_invalid: "Choose what you are sending.",
  ship_mode_invalid: "Choose sea or air.",
  consent_required: "Tick the box so we can message you on WhatsApp.",
  text_too_long: "One of the answers is too long.",
  country_served: "Good news, companies already ship there.",
  rate_limited: "Too many tries. Wait a little and try again.",
});

const BY_ID = new Map(ALL_COUNTRIES.map((c) => [c.id, c]));
const BY_CODE = new Map(ALL_COUNTRIES.map((c) => [c.code, c]));

/**
 * @param {*} text Anything.
 * @return {string} Lower case, no accents, letters and digits and single
 *   spaces.
 */
function fold(text) {
  return String(text ?? "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const BY_NAME = new Map(ALL_COUNTRIES.map((c) => [fold(c.name), c]));

const AFRICA_CODES = Object.freeze(("DZ AO BJ BW BF BI CV CM CF TD KM CG " +
  "CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA " +
  "MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW").split(" "));

/**
 * @return {Array<{id: string, name: string, code: string}>} The African
 *   countries of the catalog, by name (the WhatsApp form's list: a Flow
 *   dropdown holds 200 rows and the catalog has more).
 */
function africanCountries() {
  return AFRICA_CODES.map((code) => BY_CODE.get(code)).filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/**
 * @param {*} id A country id.
 * @return {?{id: string, name: string, code: string}} The catalog entry.
 */
function countryById(id) {
  return BY_ID.get(String(id ?? "").trim()) || null;
}

/**
 * @param {*} typed What a person typed for a country (any language we can
 *   compare: the English name, or the French name).
 * @return {?{id: string, name: string, code: string}} The catalog entry.
 */
function countryByTypedName(typed) {
  const key = fold(typed);
  if (!key) return null;
  const direct = BY_NAME.get(key);
  if (direct) return direct;
  for (const entry of ALL_COUNTRIES) {
    if (frenchName(entry) && fold(frenchName(entry)) === key) return entry;
  }
  return null;
}

let frenchNames = null;
/**
 * @param {{code: string, name: string}} entry A catalog entry.
 * @return {string} Its French name ("" when this runtime has none).
 */
function frenchName(entry) {
  try {
    frenchNames = frenchNames || new Intl.DisplayNames(["fr"],
        {type: "region"});
    const name = frenchNames.of(entry.code);
    return name && name !== entry.code ? name : "";
  } catch (error) {
    return "";
  }
}

/**
 * @param {string} countryId A catalog id.
 * @param {string} language en | fr.
 * @return {string} The country's name in that language.
 */
function countryNameIn(countryId, language) {
  const entry = countryById(countryId);
  if (!entry) return String(countryId || "");
  return language === "fr" ? frenchName(entry) || entry.name : entry.name;
}

/**
 * The catalog id of a served destination. A business's destination id is
 * normally the catalog's; an old one may differ (a different spelling), so
 * the name is tried too.
 *
 * @param {{id: *, name: *}} country An option's country.
 * @return {string} The catalog id when known, else the id as stored.
 */
function servedKey(country) {
  const id = String(country?.id ?? "").trim();
  if (BY_ID.has(id)) return id;
  const byName = BY_NAME.get(fold(country?.name));
  return byName ? byName.id : id;
}

/**
 * @param {Array<{country: {id: *, name: *}}>} options The comparison
 *   options the customer form shows (every business's every destination).
 * @return {Set<string>} The catalog ids somebody ships to.
 */
function servedCountryIds(options) {
  const served = new Set();
  for (const option of options || []) {
    if (option?.country) served.add(servedKey(option.country));
  }
  return served;
}

/**
 * @param {string} countryId A catalog id.
 * @param {string} shipMode air | sea.
 * @return {string} One way to one country: "c-te-d-ivoire_air".
 */
function routeKey(countryId, shipMode) {
  return `${countryId}_${shipMode}`;
}

/**
 * The routes somebody offers, read as the customer form reads them: air only
 * when the business says so, sea unless it says it does not.
 *
 * @param {Array<object>} options The comparison options.
 * @return {Set<string>} routeKey values.
 */
function servedRoutes(options) {
  const routes = new Set();
  for (const option of options || []) {
    if (!option?.country) continue;
    const id = servedKey(option.country);
    if (option.shipsByAir === true) routes.add(routeKey(id, "air"));
    if (option.shipsBySea !== false) routes.add(routeKey(id, "sea"));
  }
  return routes;
}

/**
 * @param {string} countryId A catalog id.
 * @param {Set<string>} served servedCountryIds' answer.
 * @return {boolean} Some business ships there (any mode).
 */
function isServed(countryId, served) {
  return served.has(String(countryId || ""));
}

/**
 * @param {string} phoneE164 A strict E.164 number.
 * @param {string} countryId A catalog id.
 * @param {string=} shipMode air | sea when they wait for one way only.
 * @return {string} The document id: "{digits}_{countryId}", or
 *   "{digits}_{countryId}_{air|sea}" for one way.
 */
function docId(phoneE164, countryId, shipMode = "") {
  return `${String(phoneE164).replace(/\D/g, "")}_` +
    (shipMode ? routeKey(countryId, shipMode) : countryId);
}

/**
 * @param {string} countryId A catalog id.
 * @param {string} shipMode air | sea, or "" for any way.
 * @param {string} language en | fr.
 * @return {string} "Côte d'Ivoire by air": what they wait for, in words.
 */
function placeIn(countryId, shipMode, language) {
  const name = countryNameIn(countryId, language);
  if (!name || !SHIP_MODES.includes(shipMode)) return name;
  if (language === "fr") {
    return `${name} ${shipMode === "air" ? "par avion" : "par bateau"}`;
  }
  return `${name} by ${shipMode}`;
}

/**
 * @param {*} value Anything.
 * @param {number} max Longest.
 * @return {string} Trimmed, single-spaced, at most `max` characters.
 */
function clean(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Checks one submission, from any source.
 *
 * @param {object} data {countryId, name, phone, fromText, itemKind,
 *   shipMode (only when one way is missing), consent, lang, source}.
 * @return {{errors: string[], value: ?object}} The reasons it is refused
 *   (REASONS keys), or the cleaned values.
 */
function validateJoin(data) {
  const raw = data || {};
  const errors = [];
  const country = countryById(raw.countryId);
  if (!country) errors.push("country_invalid");
  const name = clean(raw.name, LIMITS.name + 1);
  const phone = strictE164(raw.phone);
  if (!phone) errors.push("phone_invalid");
  const itemKind = String(raw.itemKind || "").trim();
  // Only the number is asked since 12/19: a name and what they send are
  // kept when an older app or the WhatsApp form gives them.
  if (itemKind && !ITEM_KINDS.includes(itemKind)) {
    errors.push("item_kind_invalid");
  }
  const shipMode = String(raw.shipMode || "").trim();
  if (shipMode && !SHIP_MODES.includes(shipMode)) {
    errors.push("ship_mode_invalid");
  }
  if (raw.consent !== true) errors.push("consent_required");
  const fromText = clean(raw.fromText, LIMITS.fromText + 1) || DEFAULT_FROM;
  if (name.length > LIMITS.name || fromText.length > LIMITS.fromText) {
    errors.push("text_too_long");
  }
  if (errors.length > 0) return {errors, value: null};
  const source = SOURCES.includes(raw.source) ? raw.source : "web";
  return {errors, value: {
    countryId: country.id,
    countryCode: country.code,
    countryName: country.name,
    name,
    phone,
    fromText,
    itemKind,
    shipMode,
    lang: raw.lang === "fr" ? "fr" : "en",
    source,
  }};
}

/**
 * The entries to tell now: not told yet, and somebody ships there.
 *
 * @param {Array<{id: string, data: object}>} entries Waiting entries.
 * @param {Set<string>} servedIds servedCountryIds' answer.
 * @return {Array<{id: string, data: object}>} The entries to message.
 */
function waitlistDue(entries, servedIds) {
  return (entries || []).filter(({data}) => data &&
    !data.notifiedAt && isServed(data.countryId, servedIds));
}

/**
 * @param {Array<{id: string, data: object}>} entries Waitlist entries.
 * @return {Array<object>} One row per country and way, most people first:
 *   {countryId, countryName, shipMode ("" = any way), count, notified,
 *   latestMs}.
 */
function countByCountry(entries) {
  const rows = new Map();
  for (const {data} of entries || []) {
    const id = String(data?.countryId || "");
    if (!id) continue;
    const shipMode = SHIP_MODES.includes(data.shipMode) ? data.shipMode : "";
    const key = shipMode ? routeKey(id, shipMode) : id;
    const row = rows.get(key) || {countryId: id,
      countryName: String(data.countryName || id), shipMode, count: 0,
      notified: 0, latestMs: 0};
    row.count += 1;
    if (data.notifiedAt) row.notified += 1;
    row.latestMs = Math.max(row.latestMs, Number(data.createdAtMs) || 0);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count ||
    b.latestMs - a.latestMs || a.countryName.localeCompare(b.countryName));
}

/**
 * The thank-you the person sees after leaving their number.
 *
 * @param {string} language en | fr.
 * @param {string} countryName The country, in that language.
 * @return {string} The sentence.
 */
function thankYouText(language, countryName) {
  return language === "fr" ?
    `Merci. Nous vous écrirons sur WhatsApp dès qu’une entreprise ` +
      `expédie vers ${countryName}.` :
    `Thanks. We'll message you on WhatsApp as soon as a company ships to ` +
      `${countryName}.`;
}

/**
 * @param {string} language en | fr.
 * @param {string} countryName The country, in that language.
 * @return {string} What the form says before it asks for a number.
 */
function vettingText(language, countryName) {
  return language === "fr" ?
    `Nous vérifions des entreprises d’expédition de confiance pour ` +
      `${countryName}. Laissez votre numéro WhatsApp et nous vous ` +
      `préviendrons dès qu’une est disponible.` :
    `We're vetting trusted shipping companies for ${countryName}. Leave ` +
      `your WhatsApp number and we'll tell you as soon as one is available.`;
}

/**
 * The super admins' morning line about the people who joined in the window:
 * "2 people are waiting for Mali, 1 for Ghana."
 *
 * @param {string} language en | fr.
 * @param {Array<object>} rows countByCountry's answer for the new entries.
 * @return {string} The sentence, or "" when nobody joined.
 */
function waitlistSentence(language, rows) {
  const list = (rows || []).filter((row) => row.count > 0);
  if (list.length === 0) return "";
  const fr = language === "fr";
  const shown = list.slice(0, 5);
  const more = list.length - shown.length;
  const name = (row) => placeIn(row.countryId, row.shipMode, language) ||
    row.countryName;
  const [first, ...rest] = shown;
  const lead = fr ?
    `${first.count} personne${first.count === 1 ? " attend" :
      "s attendent"} un envoi vers ${name(first)}` :
    `${first.count} ${first.count === 1 ? "person is" : "people are"} ` +
      `waiting for ${name(first)}`;
  const tail = rest.map((row) => fr ?
    `${row.count} vers ${name(row)}` : `${row.count} for ${name(row)}`);
  if (more > 0) {
    tail.push(fr ? `${more} autre${more === 1 ? "" : "s"} pays` :
      `${more} more countr${more === 1 ? "y" : "ies"}`);
  }
  return `${[lead, ...tail].join(", ")}.`;
}

/**
 * The morning push with the waitlist sentence added. The accounts message
 * keeps its own words; with no new accounts, the waitlist alone is the
 * message.
 *
 * @param {string} language en | fr.
 * @param {?{title: string, body: string}} accountsMessage new_accounts'
 *   message, or null when nobody signed up.
 * @param {Array<object>} rows countByCountry's answer for the new entries.
 * @return {?{title: string, body: string}} Null when there is no news.
 */
function morningMessage(language, accountsMessage, rows) {
  const sentence = waitlistSentence(language, rows);
  if (!sentence) return accountsMessage;
  if (accountsMessage) {
    return {title: accountsMessage.title,
      body: `${accountsMessage.body} ${sentence}`};
  }
  return {
    title: language === "fr" ? "Laawol : en attente d’un pays" :
      "Laawol: waiting for a country",
    body: sentence,
  };
}

module.exports = {
  COLLECTION, CONFIG_DOC, ITEM_KINDS, SOURCES, CLIENT_SOURCES, LIMITS,
  DEFAULT_FROM, NOTIFY_BATCH, LIST_MAX, MAX_ATTEMPTS, REASONS, AFRICA_CODES,
  fold, africanCountries, countryById, countryByTypedName, countryNameIn,
  SHIP_MODES, servedKey, servedCountryIds, routeKey, servedRoutes, isServed,
  docId, placeIn, validateJoin, waitlistDue,
  countByCountry, thankYouText, vettingText, waitlistSentence, morningMessage,
};
