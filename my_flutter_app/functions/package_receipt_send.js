"use strict";

/**
 * "Send receipt": the pure half (docs/PACKAGE_RECEIPT_SEND.md). A business
 * chooses whether the package receipt goes out on its own with the "package
 * received" confirmation (`auto`) or when staff press a button (`button`,
 * the default); staff can send it by WhatsApp or, when Twilio is really set
 * up, by text message. Everything that touches Firestore, Storage, WhatsApp
 * or Twilio stays in index.js.
 */

const {
  isInternationalPhone,
  phoneWithBusinessCountry,
} = require("./container_manifest");

const SEND_MODE = Object.freeze({BUTTON: "button", AUTO: "auto"});
const SEND_MODES = Object.freeze(Object.values(SEND_MODE));

const CHANNEL = Object.freeze({WHATSAPP: "whatsapp", SMS: "sms"});
const CHANNELS = Object.freeze(Object.values(CHANNEL));

// The same channel, the same package, less than this ago: a double tap.
const RESEND_GUARD_MS = 60 * 1000;

// Refusals of receipt_send / receipt_link: `details.reason` on the
// HttpsError, English message here (the screens say it in both languages).
const RECEIPT_REFUSAL = Object.freeze({
  receipt_no_sender_phone:
    "This package has no sender phone number to send the receipt to.",
  receipt_sms_not_set_up:
    "Text messages are not set up yet. Send it on WhatsApp, or text it " +
    "from your own phone.",
  receipt_sms_us_only:
    "Laawol can only text US numbers. Send it on WhatsApp instead.",
  receipt_text_stopped:
    "This number replied STOP to Laawol's texts. The customer has to text " +
    "START to Laawol's number first.",
  receipt_text_consent:
    "Ask the customer first: no text goes out before they say yes.",
  receipt_too_soon:
    "The receipt was just sent. Wait a minute before sending it again.",
  receipt_line_gone: "That package is no longer here.",
  receipt_whatsapp_off:
    "WhatsApp is not connected yet, so nothing can be sent on it.",
  receipt_channel_invalid: "Choose WhatsApp or text message.",
  receipt_sms_failed:
    "The text message could not be sent. Try WhatsApp, or text it from " +
    "your own phone.",
});

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * @param {object} business The businesses record.
 * @return {"button"|"auto"} How its receipts go; `button` when unset.
 */
function sendModeOf(business) {
  return business?.packageReceiptSettings?.sendMode === SEND_MODE.AUTO ?
    SEND_MODE.AUTO : SEND_MODE.BUTTON;
}

/**
 * @param {*} value A sendMode a caller asked for.
 * @return {string} The mode, or "" when it is neither button nor auto.
 */
function validSendMode(value) {
  return typeof value === "string" && SEND_MODES.includes(value) ?
    value : "";
}

/**
 * Whether the sender's `received` row carries the receipt itself (the
 * receipt template, no photo header): only in `auto`, and then only when
 * the photo does not head the message (a message has one header; the photo
 * case queues a separate receipt row instead: autoReceiptRowWanted).
 *
 * @param {object} args {sendMode, update, role, set?: whether the bilingual
 *   set is on (receiptDocumentWanted's answer)}.
 * @return {boolean}
 */
function receiptRidesOnConfirmation(args) {
  return args?.sendMode === SEND_MODE.AUTO && args?.wanted === true;
}

/**
 * Whether a separate `receipt` row is queued for the sender right after
 * their confirmation went out: `auto` mode, a sender's `received`, and the
 * drop-off photo headed that message (so the receipt could not ride on it).
 *
 * @param {object} args {sendMode, update, role, photoState}.
 * @return {boolean}
 */
function autoReceiptRowWanted(args) {
  return args?.sendMode === SEND_MODE.AUTO &&
    text(args?.update, 20) === "received" &&
    text(args?.role, 20) === "sender" &&
    args?.photoState === "attached";
}

/**
 * @param {string} lineId The package.
 * @return {string} The automatic receipt row's id: one per package, so a
 *   retry or a re-sent confirmation never sends a second receipt.
 */
function autoReceiptRowId(lineId) {
  return `${text(lineId, 120).replace(/[^A-Za-z0-9_-]/g, "")}_receipt_auto`;
}

/**
 * @param {*} lastAtMs When this channel last sent this package's receipt.
 * @param {number} nowMs The time.
 * @return {boolean} True for a send the same channel made under a minute ago.
 */
function receiptTooSoon(lastAtMs, nowMs) {
  const last = Number(lastAtMs);
  return Number.isFinite(last) && last > 0 && nowMs - last < RESEND_GUARD_MS;
}

/**
 * Whether Twilio is really set up (the saved values are placeholders on the
 * live project until the owner connects an account).
 *
 * @param {{sid: string, token: string, from: string}} config The secrets.
 * @return {boolean}
 */
function smsConfigured(config) {
  return /^AC[0-9a-f]{32}$/i.test(text(config?.sid, 80)) &&
    text(config?.token, 200) !== "" && text(config?.from, 40) !== "";
}

/**
 * The deploy-time switch for texting through Twilio at all (`SMS_LIVE=on`
 * in the functions' environment; anything else is off). Real keys alone are
 * not enough: carriers block a toll-free number until its registration is
 * approved, and Twilio still answers "accepted" for a text that then never
 * arrives (seen 2026-11-23, error 30032), so texting stays off until the
 * owner says the number is approved.
 *
 * @param {object} [env] The environment.
 * @return {boolean}
 */
function smsLiveSwitchOn(env = process.env) {
  return text(env?.SMS_LIVE, 20).toLowerCase() === "on";
}

/**
 * The parking texts' own switch (`SMS_PARKING=on`). They go out on the same
 * toll-free number but are written in the lot's name, which the number's
 * registration does not cover: switching package texts on must never send
 * them.
 *
 * @param {object} [env] The environment.
 * @return {boolean}
 */
function smsParkingSwitchOn(env = process.env) {
  return text(env?.SMS_PARKING, 20).toLowerCase() === "on";
}

/**
 * The sender's number as it can be messaged ("" when there is none or it
 * has no country code).
 *
 * @param {object} line A containerLines row.
 * @param {string} businessCountry The business's country.
 * @return {string} An international number, or "".
 */
function senderPhoneOf(line, businessCountry) {
  const phone = phoneWithBusinessCountry(
      text(line?.customerPhone, 40), businessCountry);
  return phone && isInternationalPhone(phone) ? phone : "";
}

/**
 * @param {object} line A containerLines row.
 * @return {{name: string, phone: string, email: string}} The sender as the
 *   line has them (the phone as typed), for the screens' text / email
 *   buttons.
 */
function senderOf(line) {
  return {
    name: text(line?.customerName, 120),
    phone: text(line?.customerPhone, 40),
    email: text(line?.customerEmail || line?.senderEmail, 200),
  };
}

// What carriers expect at the end of a business text, and what the toll-free
// registration and laawoldigital.com/sms-en.html promise (2026-11-23).
const SMS_OPT_OUT = "Reply STOP to opt out, HELP for help.";

// The name every text opens with: the registered company, Laawol Digital LLC.
const SMS_BRAND = "Laawol Digital";

// One text is 160 characters; past that it is billed as two.
const SMS_SEGMENT = 160;

/**
 * A business's name as a text carries it: plain GSM characters, and cut at a
 * word so the whole text fits. "" when nothing is left.
 *
 * @param {*} name The business's name.
 * @param {number} room The characters it may take.
 * @return {string}
 */
function smsBusinessName(name, room) {
  const clean = text(name, 80).normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "")
      .replace(/[[\]{}^~|\\`]/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= room) return clean;
  const words = clean.split(" ");
  while (words.length > 1 && (words.join(" ").length > room ||
      /^(and|et|of|de|des|du|the|&|-)$/i.test(words[words.length - 1]))) {
    words.pop();
  }
  return words.join(" ").slice(0, Math.max(0, room)).trim();
}

/**
 * One package text. **Laawol is the sender** (Twilio registers one brand per
 * number: 2026-12-01, errors 30474 and 30499), so every text opens with
 * "Laawol Digital:" (the registered company is Laawol Digital LLC; 30488,
 * 2026-12-08) and the business is only where the package was dropped off.
 *
 * @param {function(string): string} write The words, given " at {name}"'s
 *   name ("" when there is no room for one).
 * @param {*} businessName The business.
 * @param {number} [most] The characters one name may take at most.
 * @return {string} The text, with how to stop.
 */
function laawolText(write, businessName, most = 40) {
  const whole = (name) => `${SMS_BRAND}: ${write(name)} ${SMS_OPT_OUT}`;
  const room = Math.min(most, SMS_SEGMENT - whole("x").length + 1);
  return whole(room < 3 ? "" : smsBusinessName(businessName, room));
}

/**
 * The receipt by text: from Laawol, in both languages, with the receipt's
 * link and how to stop these texts.
 *
 * @param {{businessName: string, code: string, link: string}} args
 * @return {string}
 */
function receiptSmsBody(args) {
  const code = text(args?.code, 40);
  const label = code ? ` ${code}` : "";
  const name = smsBusinessName(args?.businessName, 40);
  const at = name ? ` at ${name}` : "";
  return `${SMS_BRAND}: receipt for package${label} dropped off${at} / ` +
    `recu du colis: ${text(args?.link, 1000)} ${SMS_OPT_OUT}`;
}

/**
 * The row a receipt sent by hand writes on `containerUpdates` (WhatsApp:
 * queued, for the existing sender; text: already decided, never picked up
 * by the WhatsApp sender).
 *
 * @param {object} args {businessId, containerId, lineId, trackingCode,
 *   businessName, name, phone, channel, trigger, requestedByUid}.
 * @return {object} The fields (without timestamps and status).
 */
function receiptRowFields(args) {
  return {
    businessId: text(args.businessId, 128),
    containerId: text(args.containerId, 128),
    lineId: text(args.lineId, 128),
    update: "receipt",
    role: "sender",
    name: text(args.name, 120),
    phone: text(args.phone, 40),
    trackingCode: text(args.trackingCode, 40),
    businessName: text(args.businessName, 160),
    trigger: args.trigger === "auto" ? "auto" : "button",
    ...(args.channel === CHANNEL.SMS ? {channel: CHANNEL.SMS} : {}),
    ...(args.requestedByUid ?
      {requestedByUid: text(args.requestedByUid, 128)} : {}),
  };
}

module.exports = {
  SEND_MODE,
  SEND_MODES,
  CHANNEL,
  CHANNELS,
  RESEND_GUARD_MS,
  RECEIPT_REFUSAL,
  sendModeOf,
  validSendMode,
  receiptRidesOnConfirmation,
  autoReceiptRowWanted,
  autoReceiptRowId,
  receiptTooSoon,
  smsConfigured,
  smsLiveSwitchOn,
  smsParkingSwitchOn,
  smsBusinessName,
  laawolText,
  SMS_OPT_OUT,
  SMS_SEGMENT,
  senderPhoneOf,
  senderOf,
  receiptSmsBody,
  receiptRowFields,
};
