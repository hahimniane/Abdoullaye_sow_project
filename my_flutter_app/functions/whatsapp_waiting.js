"use strict";

/**
 * WhatsApp "waiting for your reply" (docs/WHATSAPP_WAITING.md).
 *
 * A conversation is WAITING when the console's "Needs reply" filter shows it
 * (admin_web/src/lib/whatsapp-conversations.ts whatsappStateOf: the same
 * rule, ported here - keep the two in step). This module keeps the counts the
 * red badges and Today cards read, and finds the conversations whose
 * customer has waited long enough for a reminder.
 *
 *   businesses/{id}/supportCounters/whatsapp
 *     {waiting, oldestWaitingAtMs, updatedAt}
 *   appConfig/whatsappWaiting
 *     {laawolWaiting, oldestLaawolWaitingAtMs, byBusiness: {id: n}, updatedAt}
 *
 * Fields it keeps on a conversation (supportCases/wa_...):
 *   waitingSinceMs   the customer's oldest unanswered message of the current
 *                    stretch (0 when nobody waits).
 *   reminderDueAtMs  when the next reminder is due (0 = none pending).
 *   reminders        {businessAt | laawolAt}: sent once per stretch.
 *
 * Everything that touches Firestore is injected, so the unit tests run on a
 * small fake. No numbers or message text is ever logged.
 */

const wa = require("./whatsapp_inbox");

const HOUR_MS = 60 * 60 * 1000;
// A business's customer waits this long before the business is reminded.
const BUSINESS_REMINDER_MS = 2 * HOUR_MS;
// A conversation that came through Laawol waits this long before Laawol is.
const LAAWOL_REMINDER_MS = 6 * HOUR_MS;
// Most conversations read to group Laawol's waiting list by business.
const LAAWOL_GROUP_SCAN = 500;
// Most reminders one run starts.
const SWEEP_BATCH = 100;
const UNASSIGNED = "unassigned";

/**
 * The state of a conversation: whatsappState, else the Support status the
 * server mirrors (whatsappStateOf in whatsapp-conversations.ts).
 *
 * @param {object} conv The supportCases record.
 * @return {string} A CONVERSATION_STATE value.
 */
function stateOf(conv) {
  const state = String(conv?.whatsappState || "");
  if (Object.values(wa.CONVERSATION_STATE).includes(state)) return state;
  const status = String(conv?.status || "");
  if (status === "resolved" || status === "closed") {
    return wa.CONVERSATION_STATE.DONE;
  }
  if (status === "waiting_for_customer") {
    return wa.CONVERSATION_STATE.WAITING_CUSTOMER;
  }
  return wa.CONVERSATION_STATE.NEEDS_REPLY;
}

/**
 * Whether the console's "Needs reply" filter shows this conversation.
 *
 * @param {object} conv The supportCases record.
 * @return {boolean} True when a customer waits.
 */
function isWaiting(conv) {
  return String(conv?.caseType || "") === "whatsapp" &&
    !isSystemConversation(conv) &&
    stateOf(conv) === wa.CONVERSATION_STATE.NEEDS_REPLY;
}

/**
 * A conversation with one of Meta's own accounts (wa.SYSTEM_SENDER_PHONES):
 * kept for reading, never waiting, never reminded.
 *
 * @param {object} conv The supportCases record.
 * @return {boolean} True for a system sender's conversation.
 */
function isSystemConversation(conv) {
  return conv?.systemSender === true ||
    wa.isSystemSender(conv?.whatsappPhone || conv?.customerPhone);
}

/**
 * What a system sender's conversation is set to: done (needs no reply),
 * marked, and out of every waiting stretch. Merge into the write.
 *
 * @return {object} The fields.
 */
function systemSenderFields() {
  return {
    whatsappState: wa.CONVERSATION_STATE.DONE,
    status: "resolved",
    systemSender: true,
    waitingSinceMs: 0,
    reminderDueAtMs: 0,
  };
}

/**
 * Where the conversation came from: "laawol" (Laawol's own inbox, or a
 * conversation about a Laawol marketplace request) or "business". No
 * conversation records a marketplace request today, so the inbox decides;
 * `laawolOrigin: true` is the marker a future link would set.
 *
 * @param {object} conv The supportCases record.
 * @return {string} laawol | business.
 */
function originOf(conv) {
  if (conv?.laawolOrigin === true) return "laawol";
  if (belongsToBusiness(conv)) return "business";
  const inbox = String(conv?.inbox || "");
  if (inbox === wa.LAAWOL_INBOX) return "laawol";
  return String(conv?.businessId || "") ? "business" : "laawol";
}

/**
 * A conversation still in Laawol's inbox that the server matched to a
 * business (a "Belongs to" conversation from before the switch to Businesses).
 * It is that business's customer (owner rule 2026-12-19): Laawol is never
 * alerted for it, and it waits to be handed over, so no reminder goes out.
 *
 * @param {object} conv The supportCases record.
 * @return {boolean} True when in Laawol's inbox with a suggested business.
 */
function belongsToBusiness(conv) {
  return String(conv?.inbox || "") === wa.LAAWOL_INBOX &&
    Boolean(String(conv?.suggestedBusinessId || ""));
}

/**
 * How long a customer waits before the reminder, by origin.
 *
 * @param {object} conv The supportCases record.
 * @return {number} Millis.
 */
function thresholdMs(conv) {
  return originOf(conv) === "laawol" ? LAAWOL_REMINDER_MS :
    BUSINESS_REMINDER_MS;
}

/**
 * Which reminder this conversation is due for, if any.
 *
 * @param {object} conv The supportCases record.
 * @param {number} nowMs Now.
 * @return {?string} "business" | "laawol" | null.
 */
function reminderDue(conv, nowMs) {
  if (!isWaiting(conv)) return null;
  if (belongsToBusiness(conv)) return null;
  const since = Number(conv.waitingSinceMs) || 0;
  if (since <= 0) return null;
  const kind = originOf(conv);
  if (conv.reminders?.[`${kind}At`]) return null;
  return nowMs >= since + thresholdMs(conv) ? kind : null;
}

/**
 * The reminder's words (push and bell), in the person's language. No name,
 * number or message text: it only says someone waits.
 *
 * @param {string} kind business | laawol.
 * @param {number} hours Whole hours the customer has waited.
 * @param {string} lang "fr" or anything else (English).
 * @return {{title: string, body: string}} The words.
 */
function reminderText(kind, hours, lang) {
  const h = Math.max(1, Math.floor(Number(hours) || 1));
  if (lang === "fr") {
    const unit = h === 1 ? "heure" : "heures";
    return {
      title: "Client en attente sur WhatsApp",
      body: kind === "laawol" ?
        `Un client attend la réponse de Laawol sur WhatsApp depuis ${h} ` +
          unit :
        `Un client attend votre réponse sur WhatsApp depuis ${h} ${unit}`,
    };
  }
  const unit = h === 1 ? "hour" : "hours";
  return {
    title: "Customer waiting on WhatsApp",
    body: kind === "laawol" ?
      `A customer has been waiting ${h} ${unit} for Laawol's reply on ` +
        "WhatsApp" :
      `A customer has been waiting ${h} ${unit} for your reply on WhatsApp`,
  };
}

/**
 * The counters of a list of conversations (the backfill and the tests): the
 * same numbers recount() reads with queries.
 *
 * @param {object[]} convs supportCases records (any type).
 * @return {{inboxes: object, laawol: object}} Per-inbox counters and
 *   Laawol's.
 */
function countersFor(convs) {
  const inboxes = {};
  const laawol = {laawolWaiting: 0, oldestLaawolWaitingAtMs: 0,
    byBusiness: {}, belongingWaiting: 0, names: {}};
  for (const conv of convs) {
    if (!isWaiting(conv)) continue;
    const inbox = String(conv.inbox || conv.businessId || wa.LAAWOL_INBOX);
    const since = Number(conv.waitingSinceMs) || 0;
    const entry = inboxes[inbox] ||
      (inboxes[inbox] = {waiting: 0, oldestWaitingAtMs: 0});
    entry.waiting += 1;
    entry.oldestWaitingAtMs = oldest(entry.oldestWaitingAtMs, since);
    if (inbox !== wa.LAAWOL_INBOX) continue;
    const key = String(conv.suggestedBusinessId || UNASSIGNED);
    laawol.byBusiness[key] = (laawol.byBusiness[key] || 0) + 1;
    if (belongsToBusiness(conv)) {
      laawol.belongingWaiting += 1;
      if (conv.suggestedBusinessName) {
        laawol.names[key] = String(conv.suggestedBusinessName).slice(0, 80);
      }
    } else {
      laawol.laawolWaiting += 1;
      laawol.oldestLaawolWaitingAtMs =
        oldest(laawol.oldestLaawolWaitingAtMs, since);
    }
  }
  return {inboxes, laawol};
}

function oldest(current, since) {
  if (since <= 0) return current;
  return current > 0 ? Math.min(current, since) : since;
}

/**
 * Builds the waiting service.
 *
 * @param {object} deps {db, FieldValue, logger, now()}.
 * @return {object} The service.
 */
function createWhatsAppWaiting(deps) {
  const {db, FieldValue, logger} = deps;
  const now = deps.now || (() => Date.now());
  const conversations = () => db.collection("supportCases");
  const inbox = (inboxId) => conversations()
      .where("caseType", "==", "whatsapp")
      .where("inbox", "==", inboxId)
      .where("whatsappState", "==", wa.CONVERSATION_STATE.NEEDS_REPLY);

  /**
   * The conversation fields that start, keep or end a waiting stretch when
   * its state becomes `state`. Merge them into the same write that changes
   * the state.
   *
   * @param {object} previous The conversation before ({} when new).
   * @param {string} state The new whatsappState.
   * @param {number} atMs When the customer's message arrived (or now).
   * @param {object} conv The conversation as it will be (inbox/businessId).
   * @return {object} Fields to merge.
   */
  function stretchFields(previous, state, atMs, conv) {
    if (state !== wa.CONVERSATION_STATE.NEEDS_REPLY) {
      return {waitingSinceMs: 0, reminderDueAtMs: 0};
    }
    const continuing = previous &&
      stateOf(previous) === wa.CONVERSATION_STATE.NEEDS_REPLY &&
      Number(previous.waitingSinceMs) > 0;
    if (continuing) return {waitingSinceMs: Number(previous.waitingSinceMs)};
    return {
      waitingSinceMs: atMs,
      reminderDueAtMs: atMs + thresholdMs(conv),
      reminders: FieldValue.delete(),
    };
  }

  /**
   * Recounts one inbox with aggregate queries and writes its counter.
   * Idempotent; never throws (a badge must not break a message).
   *
   * @param {string} inboxId A business id, or the Laawol inbox.
   * @return {Promise<?object>} The counter written, or null on failure.
   */
  async function recount(inboxId) {
    const id = String(inboxId || wa.LAAWOL_INBOX);
    try {
      const [countSnap, oldestSnap] = await Promise.all([
        inbox(id).count().get(),
        inbox(id).where("waitingSinceMs", ">", 0)
            .orderBy("waitingSinceMs", "asc").limit(1).get(),
      ]);
      const waiting = Number(countSnap.data().count) || 0;
      const oldestAt = oldestSnap.docs[0] ?
        Number(oldestSnap.docs[0].data().waitingSinceMs) || 0 : 0;
      if (id === wa.LAAWOL_INBOX) {
        let out = {laawolWaiting: waiting, oldestLaawolWaitingAtMs: oldestAt,
          byBusiness: {}, belongingWaiting: 0, names: {}};
        if (waiting > 0) {
          const rows = await inbox(id).limit(LAAWOL_GROUP_SCAN).get();
          const split = countersFor(rows.docs.map((d) => d.data() || {}));
          out = {...split.laawol};
          if (waiting > rows.size) {
            // Past the read limit the rest count as Laawol's own.
            out.laawolWaiting += waiting - rows.size;
          }
        }
        await db.collection("appConfig").doc("whatsappWaiting")
            .set({...out, updatedAt: FieldValue.serverTimestamp()});
        return out;
      }
      const out = {waiting, oldestWaitingAtMs: oldestAt};
      await db.collection("businesses").doc(id)
          .collection("supportCounters").doc("whatsapp")
          .set({...out, updatedAt: FieldValue.serverTimestamp()});
      return out;
    } catch (error) {
      logger?.warn?.("WhatsApp waiting recount failed",
          {inbox: id, error: String(error?.message || error).slice(0, 200)});
      return null;
    }
  }

  /**
   * Recounts several inboxes (each once).
   *
   * @param {string[]} inboxIds Inbox ids.
   * @return {Promise<void>}
   */
  async function recountMany(inboxIds) {
    const ids = new Set(inboxIds.map((id) => String(id || "")).filter(Boolean));
    for (const id of ids) await recount(id);
  }

  /**
   * Sends the reminders that are due: claims each one in a transaction
   * (once per stretch), then calls `notify`. Also recounts the inboxes it
   * saw, as a safety net for a counter a write path missed.
   *
   * @param {object} args {notify({kind, conv}), limit, deadlineMs}.
   * @return {Promise<{checked: number, sent: number, recounted: number}>}
   */
  async function sweepReminders({notify, limit = SWEEP_BATCH,
    deadlineMs = Infinity}) {
    const nowMs = now();
    // Conversations with Meta's own accounts that still wait from before
    // the rule (or from a write path that missed it) are closed first, so
    // they neither remind nor count.
    const settled = await settleSystemSenders();
    const due = await conversations()
        .where("reminderDueAtMs", ">", 0)
        .where("reminderDueAtMs", "<=", nowMs).limit(limit).get();
    const seen = new Set([wa.LAAWOL_INBOX, ...settled]);
    let sent = 0;
    for (const doc of due.docs) {
      if (now() >= deadlineMs) break;
      const first = doc.data() || {};
      if (first.inbox) seen.add(String(first.inbox));
      try {
        const claimed = await db.runTransaction(async (tx) => {
          const snap = await tx.get(doc.ref);
          const conv = snap.data();
          if (!conv) return null;
          const kind = reminderDue(conv, nowMs);
          if (!kind) {
            // Answered, done, or already reminded: nothing pending.
            if (Number(conv.reminderDueAtMs) > 0) {
              tx.set(doc.ref, {reminderDueAtMs: 0}, {merge: true});
            }
            return null;
          }
          tx.set(doc.ref, {reminders: {[`${kind}At`]: nowMs},
            reminderDueAtMs: 0}, {merge: true});
          return {kind, conv: {id: snap.id, ...conv}};
        });
        if (!claimed) continue;
        await notify(claimed);
        sent += 1;
      } catch (error) {
        logger?.warn?.("WhatsApp waiting reminder failed", {
          caseId: doc.id,
          error: String(error?.message || error).slice(0, 200)});
      }
    }
    await recountMany([...seen]);
    return {checked: due.size, sent, recounted: seen.size};
  }

  /**
   * Marks every still-open conversation with a system sender done
   * (systemSenderFields). The same query shape as the webhook's own look-up
   * of a number's threads (whatsappPhone + caseType), so no new index.
   * Never throws.
   *
   * @return {Promise<string[]>} The inboxes whose counters changed.
   */
  async function settleSystemSenders() {
    const inboxes = [];
    for (const phone of wa.SYSTEM_SENDER_PHONES) {
      try {
        const snap = await conversations()
            .where("whatsappPhone", "==", phone)
            .where("caseType", "==", "whatsapp").limit(50).get();
        for (const doc of snap.docs) {
          const conv = doc.data() || {};
          const open = stateOf(conv) === wa.CONVERSATION_STATE.NEEDS_REPLY ||
            Number(conv.reminderDueAtMs) > 0 ||
            Number(conv.waitingSinceMs) > 0 || conv.systemSender !== true;
          if (!open) continue;
          await doc.ref.set(systemSenderFields(), {merge: true});
          inboxes.push(String(conv.inbox || conv.businessId ||
            wa.LAAWOL_INBOX));
        }
      } catch (error) {
        logger?.warn?.("WhatsApp system sender settle failed",
            {error: String(error?.message || error).slice(0, 200)});
      }
    }
    return inboxes;
  }

  return {stretchFields, recount, recountMany, sweepReminders,
    settleSystemSenders};
}

module.exports = {
  BUSINESS_REMINDER_MS,
  LAAWOL_REMINDER_MS,
  UNASSIGNED,
  belongsToBusiness,
  countersFor,
  createWhatsAppWaiting,
  isSystemConversation,
  isWaiting,
  originOf,
  reminderDue,
  reminderText,
  stateOf,
  systemSenderFields,
  thresholdMs,
};
