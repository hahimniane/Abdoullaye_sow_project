"use strict";

/**
 * "Remind the companies" (docs/ADMIN_DASHBOARD.md): a super admin pushes
 * "A customer is waiting for your price" to every company of a request that
 * still has to answer. The rules are pure; `createAdminRemind` reads, stamps
 * and sends through what index.js hands it (test/admin-remind.test.js).
 */

const packageRequests = require("./package_requests");

/**
 * The words of the old automatic one-hour reminder ("A customer is waiting
 * for your price"); a reminder push (the ding, the request's tag), never
 * a ring.
 */
const EVENT = "waiting_1h";
const AGAIN_MS = 60 * 60 * 1000;

const WHY = Object.freeze({
  ANSWERED: "answered",
  PHOTO: "photo",
  RECENT: "recent",
  QUIET: "quiet",
  NOBODY: "nobody",
});

/**
 * @param {object} row A company's request.
 * @param {number} nowMs Now.
 * @return {boolean} Whether the company can still send a first price.
 */
function canStillAnswer(row, nowMs) {
  if (row?.status !== packageRequests.STATUS.NEW) return false;
  if (!row.askId) return true;
  // An ask's time may be over a few minutes before the sweep closes it.
  const answerBy = Number(row.ask?.answerByMs) || 0;
  return packageRequests.askIsOpen(row) && !(answerBy && nowMs >= answerBy);
}

/**
 * @param {object} row A company's request.
 * @param {number} nowMs Now.
 * @return {string} Why this company is not reminded now; "" to remind it.
 */
function remindRefusal(row, nowMs) {
  if (!canStillAnswer(row, nowMs)) return WHY.ANSWERED;
  // The company asked the customer for a photo: it is not late.
  if (packageRequests.businessWaitsForPhoto(row)) return WHY.PHOTO;
  const last = Number(row.reminders?.adminRemindAt) || 0;
  if (last && nowMs - last < AGAIN_MS) return WHY.RECENT;
  if (packageRequests.quietAdjustedMs(nowMs, row.timeZone) !== nowMs) {
    return WHY.QUIET;
  }
  return "";
}

/**
 * @param {object} deps {HttpsError, logger, collection (packageRequests),
 *   requireSuperAdmin(user, message), roleOf(user) -> the admin's role,
 *   staffOf(db, businessId, request) -> Map of who may answer,
 *   reaches(db, person) -> whether a push gets to a phone of theirs,
 *   patch(request, fields) -> the write with its timers, notify(db,
 *   {businessId, requestId, request, event}) -> people told, audit(batch,
 *   entry)}.
 * @return {function(object, object, object): Promise<object>} The action.
 */
function createAdminRemind(deps) {
  const {HttpsError, logger, collection} = deps;

  /**
   * One company. The stamp goes first, in a transaction, so two admins
   * pressing together send one push; it is taken back when nobody was told.
   *
   * @param {object} db Firestore.
   * @param {object} doc The company's request.
   * @param {number} nowMs Now.
   * @return {Promise<{people: number, why: string}>} What happened.
   */
  async function remindOne(db, doc, nowMs) {
    const refused = remindRefusal(doc.data(), nowMs);
    if (refused) return {people: 0, why: refused};
    const businessId = String(doc.data().businessId || "");
    const staff = businessId ?
      await deps.staffOf(db, businessId, doc.data()) : new Map();
    // People without a phone that gets our alerts were not reminded: the
    // admin must know to call the company instead.
    const reached = (await Promise.all([...staff.values()].map((person) =>
      deps.reaches(db, person)))).filter(Boolean).length;
    if (!reached) return {people: 0, why: WHY.NOBODY};
    const claim = await db.runTransaction(async (tx) => {
      const row = (await tx.get(doc.ref)).data() || {};
      const why = remindRefusal(row, nowMs);
      if (why) return {why};
      tx.update(doc.ref, deps.patch(row, {
        reminders: {...(row.reminders || {}), adminRemindAt: nowMs}}));
      return {why: "", row};
    });
    if (claim.why) return {people: 0, why: claim.why};
    const people = await deps.notify(db, {businessId, requestId: doc.id,
      request: claim.row, event: EVENT});
    if (people > 0) return {people: reached, why: ""};
    await doc.ref.update({"reminders.adminRemindAt":
      Number(claim.row.reminders?.adminRemindAt) || 0});
    return {people: 0, why: WHY.NOBODY};
  }

  /**
   * @param {object} db Firestore.
   * @param {object} data {requestId}: any company's request of the ask.
   * @param {object} who {uid, user, nowMs}.
   * @return {Promise<object>} {reminded: [{businessId, businessName,
   *   people}], skipped: [{businessId, businessName, why}]}.
   */
  return async function adminRemind(db, data, {uid, user, nowMs}) {
    deps.requireSuperAdmin(user, "Only super admins can remind the companies");
    const requestId = String(data?.requestId || "").trim();
    if (!requestId || requestId.includes("/")) {
      throw new HttpsError("invalid-argument", "Missing request.");
    }
    const first = await db.collection(collection).doc(requestId).get();
    if (!first.exists) {
      throw new HttpsError("not-found", "That request was not found.");
    }
    const askId = String(first.data().askId || "").trim();
    const docs = askId ? (await db.collection(collection)
        .where("askId", "==", askId).get()).docs : [first];
    const results = await Promise.all(docs.map(async (doc) => {
      const about = {businessId: String(doc.data().businessId || ""),
        businessName: String(doc.data().businessName || "")};
      try {
        return {...about, ...(await remindOne(db, doc, nowMs))};
      } catch (error) {
        // One company's failure never hides who was reminded.
        logger.warn("Admin reminder failed", {requestId: doc.id,
          error: String(error?.message || error).slice(0, 200)});
        return {...about, people: 0, why: WHY.NOBODY};
      }
    }));
    const reminded = results.filter((r) => !r.why).map(
        ({businessId, businessName, people}) =>
          ({businessId, businessName, people}));
    const skipped = results.filter((r) => r.why).map(
        ({businessId, businessName, why}) =>
          ({businessId, businessName, why}));
    if (reminded.length) {
      const batch = db.batch();
      deps.audit(batch, {
        action: "package_request_reminded",
        actorUid: uid,
        actorRole: deps.roleOf(user),
        targetCollection: collection,
        targetId: requestId,
        targetLabel: String(first.data().code || requestId),
        requestId,
        metadata: {
          ...(askId ? {askId} : {}),
          reminded: reminded.map(({businessId, people}) =>
            ({businessId, people})),
          skipped: skipped.map(({businessId, why}) => ({businessId, why})),
        },
      });
      await batch.commit();
    }
    return {reminded, skipped};
  };
}

module.exports = {EVENT, AGAIN_MS, WHY, remindRefusal, createAdminRemind};
