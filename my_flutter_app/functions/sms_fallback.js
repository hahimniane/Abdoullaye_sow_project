"use strict";

/**
 * A text when WhatsApp fails (docs/WHATSAPP_SMS_FALLBACK.md): the pure half.
 * Which package messages get a text through Twilio, the exact words, and
 * what is recorded. Everything that touches Firestore or Twilio stays in
 * index.js (textAfterWhatsAppFailure).
 */

const crypto = require("node:crypto");
const {laawolText, receiptSmsBody} = require("./package_receipt_send");

// Twilio's "this number replied STOP to us".
const TWILIO_OPTED_OUT_CODE = 21610;

const TRACKING_BASE = "https://customer.laawoldigital.com/t/";

// The updates a text can carry. `confirm` cannot ask for a reply by text, so
// it goes as `received`; `at_port` and the rest are never messages.
const FALLBACK_UPDATES = Object.freeze(
    ["received", "confirm", "shipped", "arrived", "delivered", "receipt"]);

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * @param {*} phone A phone number as stored.
 * @return {boolean} True for +1 and ten digits (United States or Canada).
 */
function isUsNumber(phone) {
  const compact = text(phone, 40).replace(/[\s().-]/g, "");
  return /^\+1\d{10}$/.test(compact);
}

/**
 * @param {*} update A row's update.
 * @return {string} The update the text is written as ("" when none):
 *   confirm is texted as received.
 */
function fallbackUpdateFor(update) {
  const value = text(update, 20);
  if (!FALLBACK_UPDATES.includes(value)) return "";
  return value === "confirm" ? "received" : value;
}

/**
 * The text, word for word (the spec's "The texts").
 *
 * @param {object} args {update, businessName, code, receiptLink}: the row's
 *   update, and for a `receipt` the receipt's own link.
 * @return {string} The body, or "" when the update has no text.
 */
function smsFallbackBody(args) {
  const update = fallbackUpdateFor(args?.update);
  if (!update) return "";
  const code = text(args?.code, 40);
  if (update === "receipt") {
    return receiptSmsBody({businessName: args?.businessName, code,
      link: text(args?.receiptLink, 1000)});
  }
  const label = code ? ` ${code}` : "";
  const link = `${TRACKING_BASE}${encodeURIComponent(code)}`;
  const from = (name) => `package${label}${name ? ` from ${name}` : ""}`;
  return laawolText({
    received: (name) =>
      `package${label} received${name ? ` at ${name}` : ""} / colis recu. ` +
      link,
    shipped: (name) => `${from(name)} has left / colis parti. ${link}`,
    arrived: (name) => `${from(name)} is ready / colis pret. ${link}`,
    delivered: (name) => `${from(name)} delivered / colis remis. ${link}`,
  }[update], args?.businessName);
}

const ASK_BASE = "https://customer.laawoldigital.com/a/";

/**
 * The two texts of "Laawol gets my best price" (docs/LAAWOL_HANDLES.md
 * §4.10), in both languages, from Laawol.
 *
 * @param {object} args {event: "handled_result" | "handled_later", token
 *   (the ask's), deadlineMs (later)}.
 * @return {string} The body, or "" for another event.
 */
function handledSmsBody(args) {
  const link = `${ASK_BASE}${encodeURIComponent(text(args?.token, 80))}`;
  const stop = "Reply STOP to opt out, HELP for help.";
  if (args?.event === "handled_result") {
    return `Laawol Digital: your price is ready / votre prix est pret. ` +
      `${link} ${stop}`;
  }
  if (args?.event === "handled_later") {
    const {shortTimeText} = require("./laawol_handles");
    const at = Number(args?.deadlineMs) || 0;
    return `Laawol Digital: your price will come by ` +
      `${shortTimeText(at, "en")} / votre prix arrivera ` +
      `${shortTimeText(at, "fr")}. ${link} ${stop}`;
  }
  return "";
}

// Which wording of the counter question the customer said yes to
// (receipt-send-dialog.tsx and laawoldigital.com/sms-en.html).
const CONSENT_WORDING = "2026-12-14";

// Sent once, when a customer's yes is recorded for their number.
const CONSENT_CONFIRMATION =
  "Laawol Digital: you agreed to texts about your package, up to about 6 " +
  "per package. Msg & data rates may apply. Reply HELP for help, STOP to " +
  "opt out.";

/**
 * The consent record's id for a number: its E.164 form ("" when it is not a
 * number we text).
 *
 * @param {*} phone A phone number.
 * @return {string}
 */
function consentId(phone) {
  return isUsNumber(phone) ?
    text(phone, 40).replace(/[\s().-]/g, "") : "";
}

/**
 * @param {object} consent The smsConsents record (or null).
 * @return {boolean} True when this number's owner said yes.
 */
function consentGiven(consent) {
  return consent?.agreed === true;
}

/**
 * Whether a just-saved package's sender is asked about texts: texting is on,
 * it is a number we text, and they have not answered yet (a recorded no is
 * an answer).
 *
 * @param {object} args {live: SMS_LIVE, phone, consent: the smsConsents
 *   record or null}.
 * @return {boolean}
 */
function textAskWanted(args) {
  return args?.live === true && consentId(args?.phone) !== "" &&
    typeof args?.consent?.agreed !== "boolean";
}

// Twilio answers "accepted" and a carrier refuses seconds later (30032, seen
// 2026-11-23), so every text carries a status callback. It comes to
// whatsappWebhook: the CPU budget has no room for another function.
const STATUS_BASE =
  "https://us-central1-laawol-a855a.cloudfunctions.net/whatsappWebhook";

/**
 * Where Twilio reports on a text. `ref` is a document id or a nonce, never a
 * phone number: the address ends up in Twilio's logs.
 *
 * @param {string} kind row (a containerUpdates id) | consent (a nonce).
 * @param {string} id The id.
 * @return {string} The address, or "" for an id that cannot travel in one.
 */
function statusCallbackUrl(kind, id) {
  const value = text(id, 200);
  if (!["row", "consent"].includes(kind) || !/^[\w-]+$/.test(value)) {
    return "";
  }
  return `${STATUS_BASE}?twilio=1&kind=${kind}&id=${value}`;
}

/**
 * Twilio's signature: HMAC-SHA1 of the address and the sorted fields.
 *
 * @param {object} args {authToken, url, params, signature}.
 * @return {boolean}
 */
function twilioSignatureValid(args) {
  const token = String(args?.authToken || "");
  const given = Buffer.from(String(args?.signature || ""));
  if (!token || !args?.url || given.length === 0) return false;
  const params = args.params || {};
  const signed = Object.keys(params).sort().reduce(
      (all, key) => all + key + String(params[key]), String(args.url));
  const wanted = Buffer.from(crypto.createHmac("sha1", token)
      .update(signed, "utf8").digest("base64"));
  return given.length === wanted.length &&
    crypto.timingSafeEqual(given, wanted);
}

/**
 * @param {object} params Twilio's status fields.
 * @return {{status: string, sid: string, code: number}} `status` is
 *   delivered, failed, or "" for a report that decides nothing (queued,
 *   sending, sent).
 */
function parseTwilioStatus(params) {
  const raw = text(params?.MessageStatus, 20);
  return {
    status: raw === "delivered" ? "delivered" :
      (raw === "undelivered" || raw === "failed" ? "failed" : ""),
    sid: text(params?.MessageSid, 80),
    code: Number(params?.ErrorCode) || 0,
  };
}

/**
 * @param {object} env The environment.
 * @return {boolean} True when `SMS_FALLBACK` is "on" (any case, trimmed).
 */
function smsFallbackSwitchOn(env = process.env) {
  return text(env?.SMS_FALLBACK, 20).toLowerCase() === "on";
}

/**
 * The rule: does this failed WhatsApp row get a text?
 *
 * @param {object} args {row: the containerUpdates row, business: its
 *   record, smsReady: Twilio is really set up, switchOn: SMS_FALLBACK}.
 * @return {{send: boolean, reason: string, record: boolean}} `reason` says
 *   why not; `record` is whether a refusal is written on the row (not for
 *   "not_configured" / "switched_off", so the text can still go once texting
 *   is on, nor for rows that never qualified).
 */
function smsFallbackWanted(args) {
  const row = args?.row || {};
  const no = (reason, record = false) => ({send: false, reason, record});
  if (row.smsFallback) return no("already_texted");
  if (text(row.channel, 20) === "sms") return no("channel_sms");
  if (text(row.role, 20) !== "sender") return no("not_sender");
  if (!fallbackUpdateFor(row.update)) return no("not_a_text_update");
  // Texting off (the deploy switch, or Twilio not set up) comes before any
  // reason that is written on the row: while it is off nothing is recorded,
  // so the code ships dark and the text can still go once it is on.
  if (args?.switchOn !== true) return no("switched_off");
  if (args?.smsReady !== true) return no("not_configured");
  if (!isUsNumber(row.phone)) return no("not_us_number", true);
  if (args?.business?.packageTextFallback === false) {
    return no("business_off", true);
  }
  return {send: true, reason: "", record: false};
}

/**
 * The `smsFallback` field for the row, from sendTwilioSms's answer.
 *
 * @param {object} result sendTwilioSms's answer {ok, skipped, sid, error,
 *   code}.
 * @param {number} nowMs The time.
 * @return {{status: string, reason: string, twilioSid: string,
 *   atMs: number}}
 */
function smsFallbackRecord(result, nowMs) {
  const atMs = Number(nowMs) || 0;
  if (result?.ok) {
    return {status: "sent", reason: "", twilioSid: text(result.sid, 80), atMs};
  }
  if (result?.skipped) {
    return {status: "skipped", reason: text(result.error, 60) ||
      "not_configured", twilioSid: "", atMs};
  }
  const reason = Number(result?.code) === TWILIO_OPTED_OUT_CODE ?
    "opted_out" : "twilio_error";
  return {status: "failed", reason, twilioSid: "", atMs};
}

/**
 * A skipped refusal as the row records it.
 *
 * @param {string} reason not_us_number | business_off.
 * @param {number} nowMs The time.
 * @return {object} The `smsFallback` field.
 */
function smsFallbackSkipRecord(reason, nowMs) {
  return {status: "skipped", reason: text(reason, 60), twilioSid: "",
    atMs: Number(nowMs) || 0};
}

/**
 * The line's `lastCustomerUpdate` with `sms` on the sender's entry, so the
 * lists can say "Sent by text". The WhatsApp failure stays as it is.
 *
 * @param {object} previous The line's lastCustomerUpdate.
 * @param {string} update The row's update.
 * @param {string} role sender | receiver.
 * @param {string} sms sent | delivered | failed.
 * @return {object|null} The new value, or null when nothing changes (a later
 *   update replaced it, the role is not on it, or a receipt).
 */
function withSmsResult(previous, update, role, sms) {
  if (!previous || typeof previous !== "object") return null;
  if (text(update, 20) === "receipt" ||
      !["sent", "delivered", "failed"].includes(sms)) {
    return null;
  }
  if (text(previous.update, 20) !== fallbackUpdateFor(update)) return null;
  const who = text(role, 20);
  let changed = false;
  const results = (Array.isArray(previous.results) ? previous.results : [])
      .map((entry) => {
        if (text(entry?.role, 20) !== who || entry.sms === sms) return entry;
        changed = true;
        return {...entry, sms};
      });
  return changed ? {...previous, results} : null;
}

module.exports = {
  TWILIO_OPTED_OUT_CODE,
  FALLBACK_UPDATES,
  CONSENT_WORDING,
  CONSENT_CONFIRMATION,
  consentId,
  consentGiven,
  textAskWanted,
  statusCallbackUrl,
  twilioSignatureValid,
  parseTwilioStatus,
  isUsNumber,
  fallbackUpdateFor,
  smsFallbackBody,
  handledSmsBody,
  smsFallbackSwitchOn,
  smsFallbackWanted,
  smsFallbackRecord,
  smsFallbackSkipRecord,
  withSmsResult,
};
