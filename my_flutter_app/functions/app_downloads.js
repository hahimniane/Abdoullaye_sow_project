"use strict";

/**
 * App downloads (docs/APP_DOWNLOADS.md; owner, 2026-12-01: "I want to be
 * informed anytime someone downloads our app"; then "only when there are new
 * downloads", and option A: the stores' official figures, not the app's first
 * open). Each store's daily figures are read every morning and told only when
 * there are new downloads.
 *
 * Pure: no Firestore, no network, no clock. index.js and
 * app_downloads_handlers.js do the rest.
 */

const crypto = require("node:crypto");

const APPLE_APP_ID = "6791795025";
const PLAY_PACKAGE = "com.laawoldigital.app";
/** The stores' first recorded downloads are in September 2026. */
const FIRST_DAY = "2026-09-01";
/** The morning message goes out from this hour, New York time. */
const SUMMARY_HOUR = 9;
/** A store that fails is tried again this much later, this many times. */
const RETRY_MS = 30 * 60 * 1000;
const MAX_TRIES = 6;
/** Apple publishes a day at a time: the most read in one run. */
const MAX_APPLE_DAYS = 120;

/** The `data.type` of the message. */
const APP_DOWNLOADS_TYPE = "app_downloads";
/** Server-only collections (firestore.rules denies every client). */
const APP_DOWNLOAD_DAYS = "appDownloadDays";
const APP_DOWNLOAD_STATE = "appDownloadState";
/** appDownloadState/countries: where the downloads are from, all time. */
const COUNTRIES_DOC = "countries";
/** A store whose countries are not out yet is asked again this much later. */
const COUNTRIES_RETRY_MS = 2 * 60 * 60 * 1000;

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * @param {number} ms A time.
 * @return {{day: string, hour: number}} New York's date (2026-12-01) and
 *   hour (0-23).
 */
function newYorkTime(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  return {day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour) % 24};
}

/**
 * @param {string} day 2026-12-01.
 * @param {number} count Days to add.
 * @return {string}
 */
function addDays(day, count) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/**
 * @param {string} day 2026-12-01.
 * @return {string} "Dec 1" (month first, in both languages: owner rule).
 */
function dayText(day) {
  return new Intl.DateTimeFormat("en-US", {timeZone: "UTC", month: "short",
    day: "numeric"}).format(new Date(`${day}T12:00:00Z`));
}

/**
 * The key for Apple's reports, as saved: one JSON value, a key limited to
 * sales reports (never the release key).
 *
 * @param {string} raw The secret.
 * @return {?{issuer: string, keyId: string, vendor: string, key: string}}
 */
function appleKeyOf(raw) {
  try {
    const value = JSON.parse(raw);
    const key = {issuer: text(value.issuer, 60), keyId: text(value.keyId, 20),
      vendor: text(value.vendor, 20),
      key: String(value.key || "").replace(/\\n/g, "\n").trim()};
    return key.issuer && key.keyId && /^\d+$/.test(key.vendor) &&
      key.key.includes("PRIVATE KEY") ? key : null;
  } catch (error) {
    return null;
  }
}

/**
 * @param {object} key appleKeyOf's answer.
 * @param {number} nowMs The time.
 * @return {string} A token for Apple's reports, for 10 minutes.
 */
function appleToken(key, nowMs) {
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(nowMs / 1000);
  const signed = `${part({alg: "ES256", kid: key.keyId, typ: "JWT"})}.` +
    part({iss: key.issuer, iat, exp: iat + 600, aud: "appstoreconnect-v1"});
  const signature = crypto.sign("sha256", Buffer.from(signed),
      {key: key.key, dsaEncoding: "ieee-p1363"});
  return `${signed}.${signature.toString("base64url")}`;
}

/**
 * @param {object} key appleKeyOf's answer.
 * @param {string} day 2026-12-01.
 * @return {string} Where Apple's report for that day is.
 */
function appleReportUrl(key, day) {
  const query = new URLSearchParams({
    "filter[frequency]": "DAILY", "filter[reportType]": "SALES",
    "filter[reportSubType]": "SUMMARY", "filter[vendorNumber]": key.vendor,
    "filter[reportDate]": day});
  return `https://api.appstoreconnect.apple.com/v1/salesReports?${query}`;
}

/**
 * One day of Apple's report. Only Laawol's rows (the account has other
 * apps). "Desktop" units are left out, as Apple's own Analytics does: eight
 * of them, in France, on September 4 and 5, 2026, were not phones.
 *
 * @param {string} tsv The report.
 * @return {{first: number, again: number, countries: Object<string, number>}}
 *   `countries`: the first-time downloads by two-letter code.
 */
function appleDay(tsv) {
  const [head, ...rows] = String(tsv || "").split(/\r?\n/)
      .filter((line) => line.trim()).map((line) => line.split("\t"));
  const at = (name) => (head || []).indexOf(name);
  const col = {app: at("Apple Identifier"), units: at("Units"),
    type: at("Product Type Identifier"), device: at("Device"),
    country: at("Country Code")};
  if (col.app < 0 || col.units < 0 || col.type < 0) {
    throw new Error("Apple's report has changed shape.");
  }
  const day = {first: 0, again: 0, countries: {}};
  for (const row of rows) {
    if (text(row[col.app]) !== APPLE_APP_ID) continue;
    if (col.device >= 0 && text(row[col.device]) === "Desktop") continue;
    const units = Math.round(Number(row[col.units]) || 0);
    const type = text(row[col.type]);
    if (/^(1|1F|1T|F1)$/.test(type)) {
      day.first += units;
      addCountry(day.countries, row[col.country], units);
    }
    if (/^(3|3F|3T|F3)$/.test(type)) day.again += units;
  }
  return day;
}

/**
 * @param {Object<string, number>} countries Counts by code, added to.
 * @param {*} raw The store's country; one it does not name is left out.
 * @param {number} count Downloads.
 * @return {void}
 */
function addCountry(countries, raw, count) {
  const code = text(raw, 10).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === "ZZ" || !count) return;
  countries[code] = (countries[code] || 0) + count;
}

/**
 * What an answer from Apple that is not a report means.
 *
 * @param {number} status HTTP.
 * @param {string} body The answer.
 * @return {"none"|"not_yet"|"error"} `none`: that day had no sales at all.
 */
function appleMiss(status, body) {
  if (status !== 404) return "error";
  return /no sales/i.test(String(body)) ? "none" : "not_yet";
}

/**
 * A monthly file of Google's. It is UTF-16 with a mark in front.
 *
 * @param {Buffer} bytes The file.
 * @return {{rows: Array<Array<string>>, col: {day: number, app: number,
 *   installs: number, country: number}}} Laawol's rows.
 */
function playRows(bytes) {
  const buffer = Buffer.from(bytes || "");
  const csv = buffer[0] === 0xff && buffer[1] === 0xfe ?
    buffer.subarray(2).toString("utf16le") : buffer.toString("utf8");
  const [head, ...rows] = csv.replace(/^\uFEFF/, "").split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => line.split(",").map((cell) =>
        cell.replace(/^"|"$/g, "").trim()));
  const at = (name) => (head || []).indexOf(name);
  const col = {day: at("Date"), app: at("Package Name"),
    installs: at("Daily User Installs"), country: at("Country")};
  if (col.day < 0 || col.installs < 0) {
    throw new Error("Google's report has changed shape.");
  }
  return {col, rows: rows.filter((row) =>
    (col.app < 0 || row[col.app] === PLAY_PACKAGE) &&
      /^\d{4}-\d{2}-\d{2}$/.test(row[col.day]))};
}

/**
 * @param {Buffer} bytes Google's monthly overview.
 * @return {Object<string, {first: number}>} By date.
 */
function playDays(bytes) {
  const {rows, col} = playRows(bytes);
  const days = {};
  for (const row of rows) {
    days[row[col.day]] = {first:
      Math.max(0, Math.round(Number(row[col.installs]) || 0))};
  }
  return days;
}

/**
 * @param {Buffer} bytes Google's monthly file by country.
 * @return {Object<string, {countries: Object<string, number>}>} By date.
 */
function playCountryDays(bytes) {
  const {rows, col} = playRows(bytes);
  if (col.country < 0) throw new Error("Google's report has changed shape.");
  const days = {};
  for (const row of rows) {
    const day = days[row[col.day]] = days[row[col.day]] || {countries: {}};
    addCountry(day.countries, row[col.country],
        Math.max(0, Math.round(Number(row[col.installs]) || 0)));
  }
  return days;
}

/**
 * A store's countries with the days read added, each day once. Never past
 * the totals' last day: the two always speak of the same days.
 *
 * @param {?object} store {through, byCountry} as kept.
 * @param {Object<string, {countries: object}>} days Days by date.
 * @param {string} through The last day of the store's totals.
 * @return {{through: string, byCountry: Object<string, number>,
 *   added: Array<{day: string, countries: object}>}}
 */
function mergeCountries(store, days, through) {
  const next = {through: text(store?.through, 10),
    byCountry: {...(store?.byCountry || {})}, added: []};
  for (const day of Object.keys(days || {}).sort()) {
    if (day <= next.through || day < FIRST_DAY || day > through) continue;
    const countries = days[day].countries || {};
    for (const [code, count] of Object.entries(countries)) {
      next.byCountry[code] = (next.byCountry[code] || 0) + count;
    }
    next.through = day;
    next.added.push({day, countries});
  }
  return next;
}

/**
 * @param {string} fromDay The first day still missing.
 * @param {string} today New York's date.
 * @return {string[]} The monthly files to read, as YYYYMM, oldest first.
 */
function playMonths(fromDay, today) {
  const months = [];
  let month = fromDay.slice(0, 7);
  while (month <= today.slice(0, 7) && months.length < 24) {
    months.push(month.replace("-", ""));
    const [year, number] = month.split("-").map(Number);
    month = number === 12 ? `${year + 1}-01` :
      `${year}-${String(number + 1).padStart(2, "0")}`;
  }
  return months;
}

/**
 * @param {string} month YYYYMM.
 * @param {string} kind overview | country.
 * @return {string} The file's path in Google's bucket.
 */
function playReportPath(month, kind = "overview") {
  return `stats/installs/installs_${PLAY_PACKAGE}_${month}_${kind}.csv`;
}

/**
 * Whether this run sends the morning message.
 *
 * @param {?object} state appDownloadState/summary.
 * @param {number} nowMs The time.
 * @return {{due: boolean, day: string, next: ?object}} `next` claims the
 *   try, so two runs never both send.
 */
function summaryDue(state, nowMs) {
  const {day, hour} = newYorkTime(nowMs);
  const no = {due: false, day, next: null};
  if (hour < SUMMARY_HOUR || state?.sentDay === day) return no;
  const tries = state?.tryDay === day ? Number(state.tries) || 0 : 0;
  if (tries >= MAX_TRIES) return no;
  if (tries > 0 && nowMs - Number(state.triedAtMs || 0) < RETRY_MS) return no;
  return {due: true, day,
    next: {tryDay: day, tries: tries + 1, triedAtMs: nowMs}};
}

/**
 * The days a store reported since the last look, and its new totals. Only
 * days from the one before the store was connected are news: its history,
 * however long it takes to read, is never announced.
 *
 * @param {?object} store {through, first, again, since} as kept.
 * @param {Object<string, object>} days Days by date.
 * @param {string} today New York's date.
 * @return {{through: string, first: number, again: number, since: string,
 *   added: object[], fresh: number}} `fresh`: the new downloads to tell.
 */
function mergeStore(store, days, today) {
  const kept = {through: text(store?.through, 10),
    first: Number(store?.first) || 0, again: Number(store?.again) || 0,
    since: text(store?.since, 10) || addDays(today, -1)};
  const added = [];
  let fresh = 0;
  for (const day of Object.keys(days || {}).sort()) {
    if (day <= kept.through || day < FIRST_DAY) continue;
    const first = Number(days[day].first) || 0;
    const again = Number(days[day].again) || 0;
    added.push({day, first, again});
    kept.first += first;
    kept.again += again;
    kept.through = day;
    if (day >= kept.since && first > 0) fresh += first;
  }
  return {...kept, added, fresh};
}

/**
 * The message about new downloads, or null when there are none: the owner
 * wants to hear only then (2026-12-01, "only when there are new downloads
 * that's all").
 *
 * @param {string} language en | fr.
 * @param {object} args {apple, play}: each mergeStore's answer, or null
 *   (not connected, or not readable today).
 * @return {?{title: string, body: string}}
 */
function summaryMessage(language, {apple, play}) {
  const fr = language === "fr";
  const news = [["iPhone", apple], ["Android", play]]
      .filter(([, store]) => store && store.fresh > 0);
  const count = news.reduce((sum, [, store]) => sum + store.fresh, 0);
  if (count === 0) return null;
  const many = count === 1 ? "" : "s";
  return {
    title: fr ? `Laawol : ${count} nouveau${count === 1 ? "" : "x"} ` +
      `téléchargement${many}` : `Laawol: ${count} new download${many}`,
    body: news.map(([name, store]) =>
      fr ? `${name} : +${store.fresh}. Total ${store.first}.` :
        `${name}: +${store.fresh}. Total ${store.first}.`).join("\n"),
  };
}

/** The most morning messages kept for a phone that is away. */
const MAX_HELD = 6;

/**
 * The held messages once [item] joins them: the newest MAX_HELD, oldest
 * first. A morning message that reached no phone waits here until a super
 * admin's phone is back (owner, 2026-12-16).
 *
 * @param {*} items What is held now.
 * @param {object} item {type, atMs, en: {title, body}, fr: {title, body}}.
 * @return {object[]} What is held next.
 */
function heldAfter(items, item) {
  const list = (Array.isArray(items) ? items : [])
      .filter((one) => one && one.en && one.en.title);
  return [...list, item].slice(-MAX_HELD);
}

module.exports = {
  MAX_HELD, heldAfter,
  APPLE_APP_ID, PLAY_PACKAGE, FIRST_DAY, MAX_APPLE_DAYS, MAX_TRIES,
  APP_DOWNLOADS_TYPE, APP_DOWNLOAD_DAYS, APP_DOWNLOAD_STATE,
  newYorkTime, addDays, dayText, appleKeyOf, appleToken, appleReportUrl,
  appleDay, appleMiss, playDays, playMonths, playReportPath, summaryDue,
  mergeStore, summaryMessage, COUNTRIES_DOC, COUNTRIES_RETRY_MS,
  playCountryDays, mergeCountries,
};
