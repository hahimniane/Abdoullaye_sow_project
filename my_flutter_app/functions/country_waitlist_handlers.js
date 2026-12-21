"use strict";

/**
 * "Tell me when you ship to my country": what touches Firestore and
 * WhatsApp (docs/COUNTRY_WAITLIST.md). The rules and the words are in
 * country_waitlist.js.
 */

const waitlist = require("./country_waitlist");
const {countryAvailableTemplateMessage} = require("./whatsapp_templates");

/**
 * @param {object} deps {db, FieldValue, Timestamp, logger,
 *   servedIds() -> Promise<Set<string>> (the countries somebody ships to,
 *   computed as the customer form does), servedRoutes() ->
 *   Promise<Set<string>> (the same by way: "guinea_air"),
 *   refuse(status, reason) -> HttpsError,
 *   sendWhatsApp(body) -> {ok, httpStatus, error},
 *   whatsappConfigured() -> boolean}.
 * @return {object} {join, list, notify, newEntryCounts}.
 */
function createCountryWaitlist(deps) {
  const {db, FieldValue, Timestamp, logger} = deps;
  const entries = () => db.collection(waitlist.COLLECTION);

  // Two kinds of line. A country nobody ships to: `notifiedAt` is null until
  // the person is told. One way that is missing (the country is open by sea,
  // the person wants air): `routeWaiting` holds the route until they are told
  // and `notifiedAt` stays absent, so the country query, which finds
  // `notifiedAt == null`, can never tell them that a country is open when only
  // the other way is.

  /**
   * Adds a person to a country's list, or updates the entry they already
   * have (one per number and country, and one per way when they wait for
   * one way only).
   *
   * @param {object} data The submission (country_waitlist.validateJoin).
   * @param {object} who {uid: the signed-in account or "", source}.
   * @return {Promise<object>} {success, created, countryId, countryName}.
   */
  async function join(data, who) {
    const checked = waitlist.validateJoin({...data, source: who.source});
    if (checked.errors.length > 0) {
      throw deps.refuse("invalid-argument", checked.errors[0],
          {reasons: checked.errors});
    }
    const value = checked.value;
    const {countryId, shipMode} = value;
    const route = shipMode ? waitlist.routeKey(countryId, shipMode) : "";
    const open = route ? (await deps.servedRoutes()).has(route) :
      waitlist.isServed(countryId, await deps.servedIds());
    if (open) throw deps.refuse("failed-precondition", "country_served");
    const ref = entries().doc(waitlist.docId(value.phone, countryId,
        shipMode));
    const created = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const fields = {...value, uid: who.uid || null,
        updatedAt: FieldValue.serverTimestamp()};
      if (snap.exists) {
        // Never undo a "told" mark or the first date: a repeat only
        // refreshes what the person typed.
        // The short form asks only for the number, so an empty answer never
        // wipes a name or a kind given before.
        for (const key of ["name", "itemKind"]) {
          if (!fields[key]) delete fields[key];
        }
        tx.set(ref, fields, {merge: true});
        return false;
      }
      tx.set(ref, {...fields, consentAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        ...(route ? {routeWaiting: route} : {notifiedAt: null})});
      return true;
    });
    return {success: true, created, countryId: value.countryId,
      countryName: value.countryName};
  }

  /**
   * Everybody waiting, newest first, and the count per country.
   *
   * @return {Promise<object>} {countries, people, truncated}.
   */
  async function list() {
    const snap = await entries().orderBy("createdAt", "desc")
        .limit(waitlist.LIST_MAX + 1).get();
    const truncated = snap.size > waitlist.LIST_MAX;
    const people = snap.docs.slice(0, waitlist.LIST_MAX).map((doc) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        countryId: String(d.countryId || ""),
        countryName: String(d.countryName || ""),
        name: String(d.name || ""),
        phone: String(d.phone || ""),
        itemKind: String(d.itemKind || ""),
        shipMode: String(d.shipMode || ""),
        fromText: String(d.fromText || ""),
        source: String(d.source || ""),
        createdAtMs: d.createdAt?.toMillis?.() || 0,
        notifiedAtMs: d.notifiedAt?.toMillis?.() || 0,
        notified: Boolean(d.notifiedAt),
      };
    });
    const countries = waitlist.countByCountry(people.map((p) =>
      ({data: {...p, createdAtMs: p.createdAtMs,
        notifiedAt: p.notified ? true : null}})));
    return {countries, people, truncated};
  }

  /**
   * The first look at a person's entry: claims it (notifiedAt) in a
   * transaction so a second run can never message them again.
   *
   * @param {object} ref The entry.
   * @return {Promise<?object>} The entry's data, or null when it was told
   *   already or is gone.
   */
  async function claim(ref) {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() || {} : null;
      if (!data || data.notifiedAt) return null;
      tx.update(ref, {notifiedAt: FieldValue.serverTimestamp(),
        ...(data.routeWaiting ? {routeWaiting: null} : {}),
        notifyStatus: "sending",
        notifyAttempts: (Number(data.notifyAttempts) || 0) + 1});
      return data;
    });
  }

  /**
   * Tells everyone waiting for a country that is now served, once. Off
   * until appConfig/countryWaitlist has notifyEnabled: true; while off it
   * reads nothing else and marks nobody. A send that fails for a passing
   * reason (network, Meta 5xx) puts the person back in line, three tries
   * at most; any other refusal (the person replied STOP, a bad number) is
   * kept on the entry and not retried.
   *
   * @return {Promise<object>} {outcome: off | not_configured | quiet |
   *   done, told, failed}.
   */
  async function notify() {
    const config = await db.doc(waitlist.CONFIG_DOC).get();
    if (!config.exists || config.data()?.notifyEnabled !== true) {
      return {outcome: "off", told: 0, failed: 0};
    }
    if (!deps.whatsappConfigured()) {
      return {outcome: "not_configured", told: 0, failed: 0};
    }
    // Anyone waiting at all? One read keeps a quiet run cheap.
    const anyCountry = await entries().where("notifiedAt", "==", null)
        .limit(1).get();
    const anyRoute = await entries().where("routeWaiting", ">", "")
        .limit(1).get();
    if (anyCountry.empty && anyRoute.empty) {
      return {outcome: "quiet", told: 0, failed: 0};
    }
    // Ask per served country, never "the first N waiting": a long line for
    // countries nobody serves yet must not hide the people who are due.
    const due = [];
    const collect = async (values, queryFor) => {
      for (let i = 0; i < values.length && due.length < waitlist.NOTIFY_BATCH;
        i += 30) {
        const snap = await queryFor(values.slice(i, i + 30))
            .limit(waitlist.NOTIFY_BATCH - due.length).get();
        for (const doc of snap.docs) {
          due.push({id: doc.id, ref: doc.ref, data: doc.data() || {}});
        }
      }
    };
    if (!anyCountry.empty) {
      await collect([...(await deps.servedIds())], (ids) => entries()
          .where("countryId", "in", ids).where("notifiedAt", "==", null));
    }
    if (!anyRoute.empty) {
      await collect([...(await deps.servedRoutes())], (routes) => entries()
          .where("routeWaiting", "in", routes));
    }
    if (due.length === 0) return {outcome: "quiet", told: 0, failed: 0};
    let told = 0;
    let failed = 0;
    for (const entry of due) {
      const data = await claim(entry.ref);
      if (!data) continue;
      const language = data.lang === "fr" ? "fr" : "en";
      const result = await deps.sendWhatsApp(countryAvailableTemplateMessage({
        phone: data.phone, name: data.name, language,
        country: waitlist.placeIn(data.countryId, data.shipMode, language) ||
          data.countryName,
      }));
      if (result.ok) {
        told += 1;
        await entry.ref.update({notifyStatus: "sent",
          notifyMessageId: String(result.messageId || ""),
          notifiedAt: FieldValue.serverTimestamp()});
        continue;
      }
      failed += 1;
      const passing = result.httpStatus === 0 || result.httpStatus >= 500;
      const attempts = (Number(data.notifyAttempts) || 0) + 1;
      const retry = passing && attempts < waitlist.MAX_ATTEMPTS;
      await entry.ref.update({
        notifyStatus: retry ? "retry" : "failed",
        notifyError: String(result.error || "").slice(0, 300),
        // Back in line only for a passing failure, in the line they were in.
        ...(!retry ? {notifiedAt: FieldValue.serverTimestamp()} :
          data.routeWaiting ? {notifiedAt: FieldValue.delete(),
            routeWaiting: data.routeWaiting} : {notifiedAt: null}),
      });
      logger.warn("Country waitlist message not sent", {entryId: entry.id,
        httpStatus: result.httpStatus, retry});
    }
    return {outcome: "done", told, failed};
  }

  /**
   * Who joined in a window, counted by country (the morning push).
   *
   * @param {number} fromMs Window start.
   * @param {number} toMs Window end.
   * @return {Promise<Array<object>>} countByCountry's rows.
   */
  async function newEntryCounts(fromMs, toMs) {
    const snap = await entries()
        .where("createdAt", ">=", Timestamp.fromMillis(fromMs))
        .where("createdAt", "<", Timestamp.fromMillis(toMs))
        .limit(2000).get();
    return waitlist.countByCountry(snap.docs.map((doc) => {
      const d = doc.data() || {};
      return {data: {...d, createdAtMs: d.createdAt?.toMillis?.() || 0}};
    }));
  }

  return {join, list, notify, newEntryCounts};
}

module.exports = {createCountryWaitlist};
