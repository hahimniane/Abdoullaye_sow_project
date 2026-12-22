"use strict";

// Requests a person sent as a guest follow them into their account
// (owner report 2026-12-21: a customer typed his number, sent a request, then
// signed in - "Mes demandes" stayed empty because the request carried no
// sender.uid; the app lists requests by sender.uid, and to_us by ownerUid).
//
// Who is "the person": the uid that submitted (submittedByUid). An anonymous
// guest that later confirms its phone keeps its uid (Firebase link), and a
// guest that signs in to an existing phone account hands its guest uid over
// at that moment, so both are covered by the uids the sign-in knows.

const ADOPT_COLLECTIONS = Object.freeze(["packageRequests", "packageAsks"]);
const PER_UID_LIMIT = 100;

/**
 * The fields to write on one guest-sent doc so it shows in toUid's lists,
 * or null when it is already someone's.
 *
 * @param {object} data The doc.
 * @param {string} toUid The account it now belongs to.
 * @return {?object} Firestore update (dotted paths) or null.
 */
function adoptionUpdate(data, toUid) {
  const uid = String(toUid || "").trim();
  if (!uid || !data) return null;
  const sender = data.sender && typeof data.sender === "object" ?
    data.sender : {};
  if (String(sender.uid || "").trim()) return null;
  if (String(data.ownerUid || "").trim()) return null;
  // A to_us request never carries sender.uid (an app that cannot show the
  // route reads "My requests" by sender.uid): it is listed by ownerUid.
  if (String(data.direction || "").trim() === "to_us") {
    return {ownerUid: uid};
  }
  return {"sender.uid": uid};
}

/**
 * Ties every untied doc submitted by any of fromUids to toUid. Never throws:
 * a sign-in must not fail because of this.
 *
 * @param {object} db Firestore.
 * @param {object} args {fromUids: Array<string>, toUid: string, log}.
 * @return {Promise<number>} How many docs were tied.
 */
async function adoptGuestRequests(db, {fromUids, toUid, log}) {
  const to = String(toUid || "").trim();
  const from = [...new Set((fromUids || [])
      .map((u) => String(u || "").trim()).filter(Boolean))];
  if (!to || !from.length) return 0;
  let tied = 0;
  try {
    for (const collection of ADOPT_COLLECTIONS) {
      for (const uid of from) {
        const snap = await db.collection(collection)
            .where("submittedByUid", "==", uid).limit(PER_UID_LIMIT).get();
        for (const doc of snap.docs) {
          const update = adoptionUpdate(doc.data(), to);
          if (!update) continue;
          await doc.ref.update(update);
          tied++;
        }
      }
    }
    if (tied && log) {
      log.info("Guest requests tied to account",
          {tied, fromCount: from.length});
    }
  } catch (error) {
    if (log) {
      log.warn("Guest requests not tied",
          {message: String(error?.message || error)});
    }
  }
  return tied;
}

/**
 * Ties untied asks sent from a proven number, and their company requests,
 * to toUid. Covers the text-code sign-in, where the guest session is
 * replaced by the account and the guest's uid is gone. Never throws.
 *
 * @param {object} db Firestore.
 * @param {object} args {e164: string, toUid: string, log}.
 * @return {Promise<number>} How many docs were tied.
 */
async function adoptRequestsByPhone(db, {e164, toUid, log}) {
  const phone = String(e164 || "").trim();
  const to = String(toUid || "").trim();
  if (!/^\+\d{8,15}$/.test(phone) || !to) return 0;
  let tied = 0;
  try {
    const asks = await db.collection("packageAsks")
        .where("sender.phoneE164", "==", phone).limit(PER_UID_LIMIT).get();
    for (const ask of asks.docs) {
      const data = ask.data() || {};
      const owner = String(data.sender?.uid || data.ownerUid || "").trim();
      if (owner && owner !== to) continue;
      const update = adoptionUpdate(data, to);
      if (update) {
        await ask.ref.update(update);
        tied++;
      }
      const children = await db.collection("packageRequests")
          .where("askId", "==", ask.id).limit(PER_UID_LIMIT).get();
      for (const child of children.docs) {
        const childUpdate = adoptionUpdate(child.data(), to);
        if (!childUpdate) continue;
        await child.ref.update(childUpdate);
        tied++;
      }
    }
    if (tied && log) log.info("Requests tied by proven phone", {tied});
  } catch (error) {
    if (log) {
      log.warn("Requests by phone not tied",
          {message: String(error?.message || error)});
    }
  }
  return tied;
}

module.exports = {ADOPT_COLLECTIONS, adoptGuestRequests, adoptRequestsByPhone,
  adoptionUpdate};
