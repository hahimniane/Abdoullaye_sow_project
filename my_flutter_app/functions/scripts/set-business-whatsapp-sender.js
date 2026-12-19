"use strict";

/**
 * Sets or clears a business's own WhatsApp sender number
 * (docs/WHATSAPP_BUSINESS_NUMBERS.md). It writes both halves together:
 *   businesses/{id}.whatsappSender
 *   appConfig/whatsappSenders.byPhoneNumberId.<phoneNumberId> = businessId
 *
 * Dry run by default: it prints what it would change. Add --apply to write.
 *
 *   node scripts/set-business-whatsapp-sender.js --project laawol-a855a \
 *     --business nensona --phone-number-id 123456789012345 \
 *     --display-phone "+1 (914) 555-0100" \
 *     --display-name "Nensona Shipping by Laawol" [--enabled|--disabled] \
 *     [--apply]
 *
 *   node scripts/set-business-whatsapp-sender.js --project laawol-a855a \
 *     --business nensona --clear [--apply]
 *
 * New senders start DISABLED unless --enabled is given: register the number
 * with Meta, check it, then switch it on with --enabled (the business keeps
 * the same phone number id). With nothing enabled, every message goes out
 * from Laawol's main number as it always did.
 */

const {normalizeSender, MIRROR_PATH} = require("../whatsapp_senders");

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const [rawKey, inline] = token.slice(2).split("=", 2);
    const key = rawKey.replace(/-([a-z])/g, (_, l) => l.toUpperCase());
    if (inline != null) {
      args[key] = inline;
    } else if (argv[i + 1] && !argv[i + 1].startsWith("--")) {
      args[key] = argv[i + 1];
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

/**
 * What the change would do, with every refusal named. Pure.
 *
 * @param {object} args {businessId, clear, phoneNumberId, displayPhone,
 *   displayName, enabled (true|false|undefined), mainPhoneNumberId}.
 * @param {object} state {current: the business's stored whatsappSender,
 *   map: the current byPhoneNumberId}.
 * @return {{error: string, sender: ?object, map: object, removed: string[]}}
 *   The new sender (null when clearing) and the new map.
 */
function planChange(args, state) {
  const businessId = String(args.businessId || "").trim();
  const map = {...(state.map || {})};
  if (!businessId) return {error: "Pass --business <businessId>", map};
  const currentSender = normalizeSender(state.current);
  if (args.clear) {
    const removed = Object.keys(map).filter((id) => map[id] === businessId);
    for (const id of removed) delete map[id];
    return {error: "", sender: null, map, removed};
  }
  const merged = {
    phoneNumberId: args.phoneNumberId || currentSender?.phoneNumberId || "",
    displayPhone: args.displayPhone || currentSender?.displayPhone || "",
    displayName: args.displayName || currentSender?.displayName || "",
    // A new sender starts off; an existing one keeps its state unless told.
    enabled: args.enabled === undefined ?
      currentSender?.enabled === true : args.enabled === true,
  };
  const sender = normalizeSender(merged);
  if (!sender) {
    return {error: "A numeric --phone-number-id (Meta's id, not the phone " +
      "number) is required.", map};
  }
  if (!sender.displayPhone || !sender.displayName) {
    return {error: "--display-phone and --display-name are required " +
      "(they are shown in the console).", map};
  }
  if (args.mainPhoneNumberId &&
      sender.phoneNumberId === String(args.mainPhoneNumberId)) {
    return {error: "That is Laawol's main number id.", map};
  }
  const owner = map[sender.phoneNumberId];
  if (owner && owner !== businessId) {
    return {error: `That number id already belongs to "${owner}".`, map};
  }
  // One number per business: a different old id for this business goes.
  const removed = Object.keys(map).filter((id) =>
    map[id] === businessId && id !== sender.phoneNumberId);
  for (const id of removed) delete map[id];
  map[sender.phoneNumberId] = businessId;
  return {error: "", sender, map, removed};
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const admin = require("firebase-admin");
  const projectId = String(args.project || process.env.GCLOUD_PROJECT || "")
      .trim();
  if (!projectId) throw new Error("Pass --project <project-id>");
  admin.initializeApp({projectId});
  const db = admin.firestore();
  const businessId = String(args.business || "").trim();
  const businessRef = db.collection("businesses").doc(businessId || "-");
  const mapRef = db.collection(MIRROR_PATH.collection).doc(MIRROR_PATH.doc);
  const [businessSnap, mapSnap] = await Promise.all([businessRef.get(),
    mapRef.get()]);
  if (!businessSnap.exists) throw new Error(`No business "${businessId}".`);
  const plan = planChange({
    businessId,
    clear: args.clear === true,
    phoneNumberId: args.phoneNumberId ? String(args.phoneNumberId) : "",
    displayPhone: args.displayPhone ? String(args.displayPhone) : "",
    displayName: args.displayName ? String(args.displayName) : "",
    enabled: args.enabled === true ? true :
      (args.disabled === true ? false : undefined),
    mainPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
  }, {current: businessSnap.data()?.whatsappSender,
    map: mapSnap.data()?.byPhoneNumberId || {}});
  if (plan.error) throw new Error(plan.error);
  console.log(`Business: ${businessId} (${businessSnap.data()?.name || ""})`);
  console.log("Sender now:", JSON.stringify(
      businessSnap.data()?.whatsappSender || null));
  console.log("Sender after:", JSON.stringify(plan.sender));
  console.log("Map after:", JSON.stringify(plan.map));
  if (!args.apply) {
    console.log("\nDry run. Nothing written. Add --apply to write it.");
    return;
  }
  const batch = db.batch();
  batch.update(businessRef, {whatsappSender: plan.sender ||
    admin.firestore.FieldValue.delete()});
  batch.set(mapRef, {byPhoneNumberId: plan.map,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()});
  await batch.commit();
  console.log("\nWritten. Functions pick it up within 5 minutes.");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(String(error?.message || error));
    process.exitCode = 1;
  });
}

module.exports = {planChange, readArgs};
