"use strict";

/**
 * One-time backfill for docs/WHATSAPP_WAITING.md: computes the "waiting for
 * your reply" counters of every WhatsApp inbox, so the badges are right on
 * day one, and stamps `waitingSinceMs` / `reminderDueAtMs` on conversations
 * that were already waiting before the code shipped.
 *
 *   node scripts/backfill-whatsapp-waiting.js               # dry run
 *   node scripts/backfill-whatsapp-waiting.js --apply       # writes
 *   --project <id>   Firebase project (else the default credentials').
 *
 * Dry run is the default and writes nothing. It reads every WhatsApp
 * conversation once (this is a one-time job; the app never scans). Safe to
 * run again: the counters are recomputed, and a conversation that already
 * has waitingSinceMs is left alone.
 *
 * A conversation that had already waited past its threshold is NOT
 * reminded in a burst: its first reminder is due an hour after the run.
 */

const wa = require("../whatsapp_inbox");
const waiting = require("../whatsapp_waiting");

const HOUR_MS = 60 * 60 * 1000;

/**
 * What to write, from the conversations as they are.
 *
 * @param {{id: string, data: object}[]} rows Every WhatsApp conversation.
 * @param {number} nowMs Now.
 * @return {{patches: object[], counters: object, laawol: object}} Patches
 *   for conversations missing their stamp; the per-inbox counters (every
 *   inbox seen, zero included) and Laawol's.
 */
function planBackfill(rows, nowMs) {
  const patches = [];
  const stamped = [];
  const inboxes = new Set();
  for (const {id, data} of rows) {
    const conv = {...data};
    inboxes.add(String(conv.inbox || conv.businessId || wa.LAAWOL_INBOX));
    // Meta's own account (wa.SYSTEM_SENDER_PHONES) never waits: a
    // conversation still open from before the rule is marked done.
    if (waiting.isSystemConversation(conv) &&
        (waiting.stateOf(conv) === wa.CONVERSATION_STATE.NEEDS_REPLY ||
          conv.systemSender !== true)) {
      const fields = waiting.systemSenderFields();
      Object.assign(conv, fields);
      patches.push({id, fields});
    }
    if (waiting.isWaiting(conv) && !(Number(conv.waitingSinceMs) > 0)) {
      const since = Number(conv.lastCustomerMessageAtMs) ||
        Number(conv.lastActivityAtMs) || nowMs;
      const due = Math.max(since + waiting.thresholdMs(conv),
          nowMs + HOUR_MS);
      conv.waitingSinceMs = since;
      patches.push({id, fields: {waitingSinceMs: since,
        reminderDueAtMs: due}});
    }
    stamped.push(conv);
  }
  const {inboxes: counts, laawol} = waiting.countersFor(stamped);
  const counters = {};
  for (const inbox of inboxes) {
    counters[inbox] = counts[inbox] ||
      {waiting: 0, oldestWaitingAtMs: 0};
  }
  return {patches, counters, laawol};
}

function readArgs(argv) {
  const args = {apply: false, project: ""};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--apply") args.apply = true;
    else if (argv[i] === "--project") args.project = argv[i + 1] || "";
  }
  return args;
}

async function main() {
  const admin = require("firebase-admin");
  const args = readArgs(process.argv.slice(2));
  admin.initializeApp(args.project ? {projectId: args.project} : undefined);
  const db = admin.firestore();
  const rows = [];
  let last = null;
  for (;;) {
    let query = db.collection("supportCases")
        .where("caseType", "==", "whatsapp")
        .orderBy(admin.firestore.FieldPath.documentId()).limit(500);
    if (last) query = query.startAfter(last);
    const page = await query.get();
    if (page.empty) break;
    for (const doc of page.docs) rows.push({id: doc.id, data: doc.data()});
    last = page.docs[page.docs.length - 1].id;
  }
  const plan = planBackfill(rows, Date.now());
  const waitingNow = Object.values(plan.counters)
      .reduce((sum, c) => sum + c.waiting, 0);
  console.log(`${args.apply ? "APPLY" : "DRY RUN"}: ${rows.length} ` +
    `conversations, ${Object.keys(plan.counters).length} inboxes, ` +
    `${waitingNow} waiting, ${plan.patches.length} to stamp, ` +
    `${plan.laawol.laawolWaiting} waiting for Laawol.`);
  for (const [inbox, c] of Object.entries(plan.counters)) {
    if (c.waiting > 0) console.log(`  ${inbox}: ${c.waiting} waiting`);
  }
  if (!args.apply) {
    console.log("Nothing written. Run again with --apply.");
    return;
  }
  const FieldValue = admin.firestore.FieldValue;
  for (let i = 0; i < plan.patches.length; i += 400) {
    const batch = db.batch();
    for (const patch of plan.patches.slice(i, i + 400)) {
      batch.set(db.collection("supportCases").doc(patch.id), patch.fields,
          {merge: true});
    }
    await batch.commit();
  }
  for (const [inbox, c] of Object.entries(plan.counters)) {
    if (inbox === wa.LAAWOL_INBOX) continue;
    await db.collection("businesses").doc(inbox)
        .collection("supportCounters").doc("whatsapp")
        .set({...c, updatedAt: FieldValue.serverTimestamp()});
  }
  await db.collection("appConfig").doc("whatsappWaiting")
      .set({...plan.laawol, updatedAt: FieldValue.serverTimestamp()});
  console.log("Done.");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {planBackfill};
