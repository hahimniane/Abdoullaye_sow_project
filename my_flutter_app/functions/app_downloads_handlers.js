"use strict";

/**
 * App downloads: what touches Firestore, the stores and the admins' phones
 * (docs/APP_DOWNLOADS.md). The rules and the words are in app_downloads.js.
 */

const zlib = require("node:zlib");
const downloads = require("./app_downloads");
const accounts = require("./new_accounts");
const countryWaitlist = require("./country_waitlist");
const {recipientLanguage} = require("./notification_settings");
const {planPlatformRecipients} = require("./platform_activity_alerts");

const APPLE_TIMEOUT_MS = 20 * 1000;
const APPLE_AT_ONCE = 6;
/** The flush has two minutes: the stores get most of one. */
const BUDGET_MS = 75 * 1000;

/**
 * @param {object} deps {db, admins(db), notify({uid, title, body, data}),
 *   isBlocked, logger, fetch, readPlayFile(path) -> Buffer or null, now(),
 *   waitlistCounts(fromMs, toMs) (optional: the country waiting list's new
 *   entries by country)}.
 * @return {object} {sendMorningSummary}.
 */
function createAppDownloads(deps) {
  const {db, logger} = deps;
  const now = deps.now || Date.now;

  /**
   * Super admins only, each in their language.
   *
   * @param {function(string): object} words {title, body} for a language.
   * @param {string} type The push's data type.
   * @return {Promise<number>} How many were told.
   */
  async function tellSuperAdmins(words, type = downloads.APP_DOWNLOADS_TYPE) {
    const people = planPlatformRecipients({admins: await deps.admins(db),
      isBlocked: deps.isBlocked})
        .filter(({user}) => user.adminRole === "superAdmin");
    await Promise.all(people.map(({uid, user}) => deps.notify({uid,
      ...words(recipientLanguage(user)),
      data: {type}})));
    return people.length;
  }

  /**
   * Apple's days that are still missing, oldest first. Stops at the first
   * day Apple has not published, so a day is never skipped.
   *
   * @param {object} key appleKeyOf's answer.
   * @param {string} fromDay The first missing day.
   * @param {string} today New York's date.
   * @param {number} deadlineMs When to stop.
   * @return {Promise<object>} Days by date.
   */
  async function appleDays(key, fromDay, today, deadlineMs) {
    const days = {};
    const wanted = [];
    for (let day = fromDay; day < today &&
        wanted.length < downloads.MAX_APPLE_DAYS;
      day = downloads.addDays(day, 1)) wanted.push(day);
    const token = wanted.length ? downloads.appleToken(key, now()) : "";
    const readOne = async (day) => {
      const response = await deps.fetch(downloads.appleReportUrl(key, day), {
        headers: {Authorization: `Bearer ${token}`},
        signal: AbortSignal.timeout(APPLE_TIMEOUT_MS)});
      if (response.status === 200) {
        return downloads.appleDay(zlib.gunzipSync(
            Buffer.from(await response.arrayBuffer())).toString("utf8"));
      }
      const miss = downloads.appleMiss(response.status,
          await response.text().catch(() => ""));
      if (miss === "none") return {first: 0, again: 0};
      if (miss === "not_yet") return null;
      throw new Error(`Apple answered ${response.status}`);
    };
    for (let i = 0; i < wanted.length; i += APPLE_AT_ONCE) {
      if (now() > deadlineMs) break;
      const some = wanted.slice(i, i + APPLE_AT_ONCE);
      const read = await Promise.all(some.map(readOne));
      for (const [n, day] of some.entries()) {
        if (!read[n]) return days;
        days[day] = read[n];
      }
    }
    return days;
  }

  /**
   * @param {string} fromDay The first missing day.
   * @param {string} today New York's date.
   * @return {Promise<object>} Google's days by date.
   */
  async function playDays(fromDay, today) {
    const days = {};
    for (const month of downloads.playMonths(fromDay, today)) {
      const bytes = await deps.readPlayFile(downloads.playReportPath(month));
      if (bytes) Object.assign(days, downloads.playDays(bytes));
    }
    return days;
  }

  /**
   * The morning look, once a day from 9:00 AM in New York: a message only
   * when there are new downloads. A store that fails is tried again half an
   * hour later, then left for the next morning (its days are not lost).
   * Nothing at all while neither store is connected.
   *
   * @param {object} config {appleKey: the secret, playBucket}.
   * @return {Promise<string>} off | not_due | retry | quiet | sent.
   */
  async function sendMorningSummary(config) {
    const appleKey = downloads.appleKeyOf(config.appleKey);
    const playOn = Boolean(config.playBucket);
    if (!appleKey && !playOn) return "off";
    const stateRef = db.collection(downloads.APP_DOWNLOAD_STATE)
        .doc("summary");
    const claim = await db.runTransaction(async (tx) => {
      const doc = await tx.get(stateRef);
      const state = doc.exists ? doc.data() || {} : {};
      const step = downloads.summaryDue(state, now());
      if (!step.due) return null;
      tx.set(stateRef, step.next, {merge: true});
      return {state, day: step.day, tries: step.next.tries};
    });
    if (!claim) return "not_due";
    const deadlineMs = now() + BUDGET_MS;
    const read = async (name, on, load) => {
      if (!on) return null;
      const kept = claim.state[name] || null;
      const from = kept?.through ? downloads.addDays(kept.through, 1) :
        downloads.FIRST_DAY;
      try {
        return downloads.mergeStore(kept, await load(from), claim.day);
      } catch (error) {
        logger.warn("Store figures not read", {store: name,
          error: String(error?.message || error).slice(0, 200)});
        return {error: true};
      }
    };
    const [apple, play] = await Promise.all([
      read("apple", Boolean(appleKey),
          (from) => appleDays(appleKey, from, claim.day, deadlineMs)),
      read("play", playOn, (from) => playDays(from, claim.day)),
    ]);
    const failed = [apple, play].some((store) => store?.error);
    if (failed && claim.tries < downloads.MAX_TRIES) return "retry";
    const [iphone, android] = [apple, play].map((store) =>
      store && !store.error ? store : null);
    // The days and the totals are kept first: a message that cannot go out
    // is not sent twice with the same news.
    const batch = db.batch();
    const keep = {sentDay: claim.day};
    for (const [name, store] of [["apple", iphone], ["play", android]]) {
      if (!store) continue;
      keep[name] = {through: store.through, first: store.first,
        again: store.again, since: store.since};
      for (const day of store.added) {
        batch.set(db.collection(downloads.APP_DOWNLOAD_DAYS)
            .doc(`${name}_${day.day}`), {store: name, ...day});
      }
    }
    batch.set(stateRef, keep, {merge: true});
    await batch.commit();
    const words = (language) => downloads.summaryMessage(language,
        {apple: iphone, play: android});
    if (!words("en")) return "quiet";
    await tellSuperAdmins(words);
    return "sent";
  }

  /**
   * The accounts made since the last look, counted by kind, test records
   * left out (new_accounts.js).
   *
   * @param {number} fromMs Window start.
   * @param {number} toMs Window end.
   * @return {Promise<object>} countAccounts' answer.
   */
  async function countNewAccounts(fromMs, toMs) {
    const [snap, testsDoc] = await Promise.all([
      db.collection("users")
          .where("createdAt", ">=", new Date(fromMs))
          .where("createdAt", "<", new Date(toMs))
          .limit(2000).get(),
      db.collection("platformConfig").doc("testRecords").get(),
    ]);
    const tests = accounts.testSets(testsDoc.exists ?
      testsDoc.data()?.entries : {});
    return accounts.countAccounts(
        snap.docs.map((doc) => ({id: doc.id, data: doc.data() || {}})), tests);
  }

  /**
   * Once a day from 9:00 AM in New York: how many accounts were made since
   * the last message, to the super admins, only when there are any. The
   * window is kept before sending, so it is never told twice.
   *
   * @return {Promise<string>} not_due | quiet | sent.
   */
  async function sendNewAccountsSummary() {
    const stateRef = db.collection(downloads.APP_DOWNLOAD_STATE)
        .doc("newAccounts");
    const at = now();
    const claim = await db.runTransaction(async (tx) => {
      const doc = await tx.get(stateRef);
      const step = accounts.accountsDue(doc.exists ? doc.data() : {}, at);
      if (!step.due) return null;
      tx.set(stateRef, {sentDay: step.day, throughMs: at}, {merge: true});
      return step;
    });
    if (!claim) return "not_due";
    const counts = await countNewAccounts(claim.fromMs, at);
    logger.info("New accounts", {...counts, fromMs: claim.fromMs, toMs: at});
    // People who joined a country's waiting list in the same window ride on
    // the same push (docs/COUNTRY_WAITLIST.md). Never allowed to hold the
    // accounts message back: a failed read is just no waitlist sentence.
    let waiting = [];
    if (typeof deps.waitlistCounts === "function") {
      try {
        waiting = await deps.waitlistCounts(claim.fromMs, at);
      } catch (error) {
        logger.warn("Country waitlist counts not read",
            {error: String(error?.message || error).slice(0, 200)});
      }
    }
    const words = (language) => countryWaitlist.morningMessage(language,
        accounts.accountsMessage(language, counts), waiting);
    if (!words("en")) return "quiet";
    await tellSuperAdmins(words, accounts.NEW_ACCOUNTS_TYPE);
    return "sent";
  }

  return {sendMorningSummary, sendNewAccountsSummary, countNewAccounts};
}

module.exports = {createAppDownloads};
