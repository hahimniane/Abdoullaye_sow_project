"use strict";

/**
 * App downloads (docs/APP_DOWNLOADS.md; owner, 2026-12-01: "I want to be
 * informed anytime someone downloads our app"). The stores say nothing about
 * one download, so there are two sources:
 *
 *  - the app's own first open, told at once (recordFirstOpen);
 *  - each store's official daily figures, as one message every morning.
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
/** More first opens than this in a day are counted, not announced. */
const MAX_ALERTS_PER_DAY = 50;

/** The `data.type` of both messages. */
const APP_DOWNLOADS_TYPE = "app_downloads";
/** Server-only collections (firestore.rules denies every client). */
const APP_INSTALLS = "appInstalls";
const APP_DOWNLOAD_DAYS = "appDownloadDays";
const APP_DOWNLOAD_STATE = "appDownloadState";

const PLATFORMS = Object.freeze(["ios", "android"]);
/** Where a real customer's app comes from: not TestFlight, not a cable. */
const STORES = Object.freeze({ios: "com.apple",
  android: "com.android.vending"});

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * A first open as the app reports it. A random number and what the phone
 * runs: nothing about the person.
 *
 * @param {object} data The call's data.
 * @return {?object} {installId, platform, version, build, language}, or null
 *   when it is not one (including a TestFlight or development install).
 */
function firstOpenOf(data) {
  const installId = text(data?.installId, 60);
  const platform = text(data?.platform, 20);
  const version = text(data?.version, 20);
  const build = text(data?.build, 10);
  if (!/^[0-9a-f]{32}$/.test(installId) || !PLATFORMS.includes(platform) ||
      text(data?.store, 60) !== STORES[platform] ||
      !/^\d+(\.\d+){1,3}$/.test(version) || !/^\d+$/.test(build)) {
    return null;
  }
  return {installId, platform, version, build,
    language: text(data?.language, 5) === "fr" ? "fr" : "en"};
}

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
 * The counter after a first open.
 *
 * @param {?object} before The counter (appDownloadState/firstOpens).
 * @param {object} open firstOpenOf's answer.
 * @param {string} day New York's date.
 * @return {{counter: object, announce: boolean}}
 */
function countFirstOpen(before, open, day) {
  const n = (value) => Math.max(0, Math.round(Number(value) || 0));
  const today = before?.day === day ? n(before.today) + 1 : 1;
  return {
    counter: {
      total: n(before?.total) + 1,
      ios: n(before?.ios) + (open.platform === "ios" ? 1 : 0),
      android: n(before?.android) + (open.platform === "android" ? 1 : 0),
      day, today,
    },
    announce: today <= MAX_ALERTS_PER_DAY,
  };
}

/**
 * @param {string} language en | fr.
 * @param {object} open firstOpenOf's answer.
 * @param {number} total First opens counted so far.
 * @return {{title: string, body: string}}
 */
function firstOpenMessage(language, open, total) {
  const phone = open.platform === "ios" ? "iPhone" : "Android";
  const speaks = open.language === "fr" ?
    {en: "French", fr: "français"} : {en: "English", fr: "anglais"};
  return language === "fr" ? {
    title: "Nouvelle installation de Laawol",
    body: `${phone}, version ${open.version}, en ${speaks.fr}. ` +
      `Total depuis le début du comptage : ${total}.`,
  } : {
    title: "New Laawol install",
    body: `${phone}, version ${open.version}, in ${speaks.en}. ` +
      `Total since counting began: ${total}.`,
  };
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
 * @return {{first: number, again: number}}
 */
function appleDay(tsv) {
  const [head, ...rows] = String(tsv || "").split(/\r?\n/)
      .filter((line) => line.trim()).map((line) => line.split("\t"));
  const at = (name) => (head || []).indexOf(name);
  const col = {app: at("Apple Identifier"), units: at("Units"),
    type: at("Product Type Identifier"), device: at("Device")};
  if (col.app < 0 || col.units < 0 || col.type < 0) {
    throw new Error("Apple's report has changed shape.");
  }
  const day = {first: 0, again: 0};
  for (const row of rows) {
    if (text(row[col.app]) !== APPLE_APP_ID) continue;
    if (col.device >= 0 && text(row[col.device]) === "Desktop") continue;
    const units = Math.round(Number(row[col.units]) || 0);
    const type = text(row[col.type]);
    if (/^(1|1F|1T|F1)$/.test(type)) day.first += units;
    if (/^(3|3F|3T|F3)$/.test(type)) day.again += units;
  }
  return day;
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
 * Google's monthly file, by day. It is UTF-16 with a mark in front.
 *
 * @param {Buffer} bytes The file.
 * @return {Object<string, {first: number}>} By date.
 */
function playDays(bytes) {
  const buffer = Buffer.from(bytes || "");
  const csv = buffer[0] === 0xff && buffer[1] === 0xfe ?
    buffer.subarray(2).toString("utf16le") : buffer.toString("utf8");
  const [head, ...rows] = csv.replace(/^\uFEFF/, "").split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => line.split(",").map((cell) =>
        cell.replace(/^"|"$/g, "").trim()));
  const at = (name) => (head || []).indexOf(name);
  const col = {day: at("Date"), app: at("Package Name"),
    installs: at("Daily User Installs")};
  if (col.day < 0 || col.installs < 0) {
    throw new Error("Google's report has changed shape.");
  }
  const days = {};
  for (const row of rows) {
    if (col.app >= 0 && row[col.app] !== PLAY_PACKAGE) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row[col.day])) continue;
    days[row[col.day]] = {first:
      Math.max(0, Math.round(Number(row[col.installs]) || 0))};
  }
  return days;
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
 * @return {string} The file's path in Google's bucket.
 */
function playReportPath(month) {
  return `stats/installs/installs_${PLAY_PACKAGE}_${month}_overview.csv`;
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
 * The days a store reported since the last message, and its new totals.
 *
 * @param {?object} store {through, first, again} as kept.
 * @param {Object<string, object>} days Days by date.
 * @return {{through: string, first: number, again: number, added: object[]}}
 */
function mergeStore(store, days) {
  const kept = {through: text(store?.through, 10),
    first: Number(store?.first) || 0, again: Number(store?.again) || 0};
  const added = [];
  for (const day of Object.keys(days || {}).sort()) {
    if (day <= kept.through || day < FIRST_DAY) continue;
    const first = Number(days[day].first) || 0;
    const again = Number(days[day].again) || 0;
    added.push({day, first, again});
    kept.first += first;
    kept.again += again;
    kept.through = day;
  }
  return {...kept, added};
}

/**
 * The morning message.
 *
 * @param {string} language en | fr.
 * @param {object} args {apple, play}: each null (not connected) or
 *   mergeStore's answer, or {error: true}.
 * @param {boolean} starting True for the first message: the totals only.
 * @return {{title: string, body: string}}
 */
function summaryMessage(language, {apple, play, starting}) {
  const fr = language === "fr";
  const lines = [];
  let news = 0;
  let total = 0;
  for (const [name, store] of [["iPhone", apple], ["Android", play]]) {
    if (!store) continue;
    if (store.error) {
      lines.push(fr ? `${name} : chiffres indisponibles aujourd’hui.` :
        `${name}: figures not available today.`);
      continue;
    }
    const fresh = store.added.reduce((sum, day) => sum + day.first, 0);
    total += store.first;
    news += fresh;
    const through = store.through ? dayText(store.through) : "";
    if (starting) {
      lines.push(fr ? `${name} : ${store.first} (au ${through}).` :
        `${name}: ${store.first} (through ${through}).`);
    } else if (store.added.length === 0) {
      lines.push(fr ? `${name} : pas de nouveaux chiffres depuis le ` +
        `${through}. Total ${store.first}.` :
        `${name}: no new figures since ${through}. Total ${store.first}.`);
    } else {
      lines.push(fr ? `${name} : +${fresh} (au ${through}). Total ` +
        `${store.first}.` :
        `${name}: +${fresh} (through ${through}). Total ${store.first}.`);
    }
  }
  const title = starting || news === 0 ?
    (fr ? `Téléchargements de Laawol : ${total} au total` :
      `Laawol downloads: ${total} in total`) :
    (fr ? `Laawol : ${news} ` +
      `nouveau${news === 1 ? "" : "x"} téléchargement${news === 1 ? "" : "s"}` :
      `Laawol: ${news} new download${news === 1 ? "" : "s"}`);
  return {title, body: lines.join("\n")};
}

module.exports = {
  APPLE_APP_ID, PLAY_PACKAGE, FIRST_DAY, MAX_APPLE_DAYS, MAX_TRIES,
  MAX_ALERTS_PER_DAY,
  APP_DOWNLOADS_TYPE, APP_INSTALLS, APP_DOWNLOAD_DAYS, APP_DOWNLOAD_STATE,
  firstOpenOf, newYorkTime, addDays, dayText, countFirstOpen,
  firstOpenMessage, appleKeyOf, appleToken, appleReportUrl, appleDay,
  appleMiss, playDays, playMonths, playReportPath, summaryDue, mergeStore,
  summaryMessage,
};
