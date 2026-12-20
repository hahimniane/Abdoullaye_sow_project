"use strict";

/**
 * Voice and typed messages on a package request (docs/REQUEST_VOICE.md).
 *
 * Everything here is pure: no Firestore, no Storage, no clock except the
 * `nowMs` the caller passes. index.js (the requestMessages callable) reads,
 * decides with these functions and writes; test/request-messages.test.js
 * pins every rule. This file requires nothing, so package_requests.js and
 * package_asks.js can use it for the views.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const LIMIT = Object.freeze({
  TEXT_MAX: 1000,
  VOICE_MIN_MS: 1000,
  VOICE_MAX_MS: 5 * 60 * 1000,
  VOICE_MAX_BYTES: 10 * 1024 * 1024,
  LIST_MAX: 200,
  SEND_PER_HOUR: 60,
  CLOSED_GRACE_MS: 7 * DAY_MS,
  VOICE_RETENTION_MS: 365 * DAY_MS,
  SIGNED_URL_MS: HOUR_MS,
});

const SIDE = Object.freeze({CUSTOMER: "customer", BUSINESS: "business"});
const OPEN_STATUSES = Object.freeze(["new", "estimate_sent", "confirmed",
  "received"]);

const REASON = Object.freeze({
  CLOSED: "message_closed",
  TOO_LONG: "message_too_long",
  EMPTY: "message_empty",
  VOICE_TOO_LONG: "voice_too_long",
  VOICE_TOO_SHORT: "voice_too_short",
  NOT_ALLOWED: "message_not_allowed",
});

const REASON_TEXT = Object.freeze({
  message_closed: "This conversation is closed.",
  message_too_long: "The message is too long.",
  message_empty: "The message is empty.",
  voice_too_long: "The voice message is too long.",
  voice_too_short: "The voice message is too short.",
  message_not_allowed: "You cannot write on this request.",
});

/**
 * @param {*} value Any value.
 * @return {number} A non-negative integer, 0 when it is not one.
 */
function count(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The size of a base64 string once decoded, without decoding it.
 *
 * @param {*} base64 The text.
 * @return {number} Bytes.
 */
function base64Bytes(base64) {
  const value = String(base64 || "").replace(/\s/g, "");
  if (!value) return 0;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(value.length * 3 / 4) - padding);
}

/**
 * Checks what a caller wants to send. Voice is not read for numbers or
 * anything else; typed numbers are allowed at any time (owner, 2026-12-18).
 *
 * @param {object} data {kind, text} or {kind, audioBase64, mime, durationMs}.
 * @return {{ok: boolean, reason: string, message: ?object}} The clean
 *   message: {kind:"text", text} or {kind:"voice", mime, durationMs,
 *   sizeBytes, ext}.
 */
function validateSend(data) {
  const input = data && typeof data === "object" ? data : {};
  const fail = (reason) => ({ok: false, reason, message: null});
  if (input.kind === "text") {
    const text = String(input.text ?? "").trim();
    if (!text) return fail(REASON.EMPTY);
    if (text.length > LIMIT.TEXT_MAX) return fail(REASON.TOO_LONG);
    return {ok: true, reason: "", message: {kind: "text", text}};
  }
  if (input.kind === "voice") {
    const mime = String(input.mime || "").trim().toLowerCase()
        .split(";")[0];
    if (!/^audio\/[a-z0-9.+-]{1,40}$/.test(mime)) return fail(REASON.EMPTY);
    const sizeBytes = base64Bytes(input.audioBase64);
    if (sizeBytes === 0) return fail(REASON.EMPTY);
    const durationMs = Math.round(Number(input.durationMs));
    if (!Number.isFinite(durationMs) || durationMs < LIMIT.VOICE_MIN_MS) {
      return fail(REASON.VOICE_TOO_SHORT);
    }
    if (durationMs > LIMIT.VOICE_MAX_MS ||
        sizeBytes > LIMIT.VOICE_MAX_BYTES) {
      return fail(REASON.VOICE_TOO_LONG);
    }
    return {ok: true, reason: "", message: {kind: "voice", mime, durationMs,
      sizeBytes, ext: extensionFor(mime)}};
  }
  return fail(REASON.EMPTY);
}

/**
 * @param {string} mime An audio type.
 * @return {string} The file extension to store it under.
 */
function extensionFor(mime) {
  const type = String(mime || "").toLowerCase();
  if (/mp4|m4a|aac/.test(type)) return "m4a";
  if (/webm/.test(type)) return "webm";
  if (/ogg|opus/.test(type)) return "ogg";
  if (/mpeg|mp3/.test(type)) return "mp3";
  if (/wav/.test(type)) return "wav";
  return "audio";
}

/**
 * @param {string} businessId The business.
 * @param {string} requestId The request.
 * @param {string} messageId The message.
 * @param {string} ext The extension.
 * @return {string} The Storage path of a voice file.
 */
function audioPath(businessId, requestId, messageId, ext) {
  return `requestMessages/${businessId}/${requestId}/${messageId}.${ext}`;
}

/**
 * Whether the conversation of a request is open, and why not.
 *
 * Open while the request is open (new, priced, confirmed, received) and
 * until 7 days after it ends (declined, cancelled, expired, delivered). A
 * child of an ask whose customer chose another business is closed at once.
 *
 * @param {object} request The stored request (a child of an ask carries
 *   `ask.state`).
 * @param {number} nowMs Now.
 * @return {{open: boolean, closedReason: string}} closedReason is
 *   "chosen_other" | "done" | "".
 */
function conversationState(request, nowMs) {
  const row = request || {};
  if (row.askId && row.ask?.state === "lost") {
    return {open: false, closedReason: "chosen_other"};
  }
  const status = String(row.status || "");
  const delivered = count(row.deliveredAtMs);
  if (OPEN_STATUSES.includes(status) && !delivered) {
    return {open: true, closedReason: ""};
  }
  const ended = delivered || count(row.closedAtMs) || count(row.updatedAtMs) ||
    count(row.createdAtMs);
  if (!ended) return {open: false, closedReason: "done"};
  return nowMs < ended + LIMIT.CLOSED_GRACE_MS ?
    {open: true, closedReason: ""} : {open: false, closedReason: "done"};
}

/**
 * @param {?object} summary A stored `messages` summary.
 * @return {object} {count, lastAtMs, lastFrom, unreadForBusiness,
 *   unreadForCustomer}, all present.
 */
function summaryOf(summary) {
  const s = summary && typeof summary === "object" ? summary : {};
  return {
    count: count(s.count),
    lastAtMs: count(s.lastAtMs),
    lastFrom: s.lastFrom === SIDE.CUSTOMER || s.lastFrom === SIDE.BUSINESS ?
      s.lastFrom : "",
    unreadForBusiness: count(s.unreadForBusiness),
    unreadForCustomer: count(s.unreadForCustomer),
  };
}

/**
 * The summary after one message is sent: the other side has one more unread.
 *
 * @param {?object} summary The stored summary.
 * @param {string} from "customer" | "business".
 * @param {number} nowMs Now.
 * @return {object} The new summary.
 */
function summaryAfterSend(summary, from, nowMs) {
  const s = summaryOf(summary);
  return {
    ...s,
    count: s.count + 1,
    lastAtMs: nowMs,
    lastFrom: from,
    unreadForBusiness: s.unreadForBusiness +
      (from === SIDE.CUSTOMER ? 1 : 0),
    unreadForCustomer: s.unreadForCustomer +
      (from === SIDE.BUSINESS ? 1 : 0),
  };
}

/**
 * The summary after one side opens the conversation: its unread is 0.
 *
 * @param {?object} summary The stored summary.
 * @param {string} side "customer" | "business" (anything else reads only).
 * @return {object} The new summary.
 */
function summaryAfterRead(summary, side) {
  const s = summaryOf(summary);
  if (side === SIDE.CUSTOMER) return {...s, unreadForCustomer: 0};
  if (side === SIDE.BUSINESS) return {...s, unreadForBusiness: 0};
  return s;
}

/**
 * The fields every request view adds (customer view, ask offers).
 *
 * @param {object} request The stored request.
 * @param {number} nowMs Now.
 * @return {{messages: object, messagesOpen: boolean,
 *   messagesClosedReason: string}} The fields.
 */
function viewFields(request, nowMs) {
  const state = conversationState(request, nowMs);
  return {
    messages: summaryOf(request?.messages),
    messagesOpen: state.open,
    messagesClosedReason: state.closedReason,
  };
}

/**
 * A request is waiting for the business while a customer message is unread.
 *
 * @param {object} request The stored request.
 * @return {boolean} Whether the business has an unread customer message.
 */
function waitingForBusiness(request) {
  return summaryOf(request?.messages).unreadForBusiness > 0;
}

/**
 * @param {string} id The message id.
 * @param {object} data The stored message.
 * @param {string} [audioUrl] A signed URL for a voice message.
 * @return {object} What a client sees.
 */
function messageView(id, data, audioUrl = "") {
  const m = data || {};
  const voice = m.kind === "voice";
  return {
    id,
    from: m.from === SIDE.BUSINESS ? SIDE.BUSINESS : SIDE.CUSTOMER,
    byName: m.from === SIDE.BUSINESS ? String(m.byName || "") : "",
    kind: voice ? "voice" : "text",
    ...(voice ? {
      durationMs: count(m.durationMs),
      ...(m.expired === true ? {expired: true} :
        {audioUrl: String(audioUrl || "")}),
    } : {text: String(m.text || "")}),
    createdAtMs: count(m.createdAtMs),
  };
}

/**
 * The stored message of a validated send.
 *
 * @param {object} args {from, uid, name, message, path, nowMs}.
 * @return {object} The document to create.
 */
function messageDoc({from, uid, name, message, path, nowMs}) {
  const business = from === SIDE.BUSINESS;
  return {
    from: business ? SIDE.BUSINESS : SIDE.CUSTOMER,
    byUid: String(uid || ""),
    byName: business ? String(name || "").slice(0, 120) : "",
    kind: message.kind,
    ...(message.kind === "text" ? {text: message.text} : {
      audioPath: path, mime: message.mime, durationMs: message.durationMs,
      sizeBytes: message.sizeBytes,
      // The sweep reads this one field (docs/REQUEST_VOICE.md, rule 6).
      expireAtMs: nowMs + LIMIT.VOICE_RETENTION_MS}),
    createdAtMs: nowMs,
  };
}

/**
 * @param {object} message A stored voice message.
 * @return {object} The update that expires it: the file is gone.
 */
function expiredPatch(message) {
  return {expired: true, audioPath: "", audioToken: "", expireAtMs: 0,
    sizeBytes: count(message?.sizeBytes)};
}

/**
 * The staff push for a customer message.
 *
 * @param {string} kind "voice" | "text".
 * @param {string} language "en" | "fr".
 * @return {{title: string, body: string}} The words.
 */
function staffPushText(kind, language) {
  const fr = language === "fr";
  if (kind === "voice") {
    return {title: fr ? "Nouveau message vocal d'un client" :
      "New voice message from a customer", body: ""};
  }
  return {title: fr ? "Nouveau message d'un client" :
    "New message from a customer", body: ""};
}

/**
 * The customer's push for a business message.
 *
 * @param {string} business The business name.
 * @param {string} kind "voice" | "text".
 * @param {string} language "en" | "fr".
 * @return {{title: string, body: string}} The words.
 */
function customerPushText(business, kind, language) {
  const name = String(business || "").trim() || (language === "fr" ?
    "L'entreprise" : "The business");
  const fr = language === "fr";
  if (kind === "voice") {
    return {title: name, body: fr ?
      `${name} vous a envoyé un message vocal à propos de votre demande.` :
      `${name} sent you a voice message about your request.`};
  }
  return {title: name, body: fr ?
    `${name} vous a envoyé un message à propos de votre demande.` :
    `${name} sent you a message about your request.`};
}

/**
 * The free-form WhatsApp text (inside the customer's 24 hours). Outside
 * the window a template is needed: TODO `request_voice_message` (not
 * created yet).
 *
 * @param {string} business The business name.
 * @param {string} kind "voice" | "text".
 * @param {string} language "en" | "fr".
 * @return {{body: string, button: string}} The words.
 */
function whatsappText(business, kind, language) {
  const name = String(business || "").trim() || (language === "fr" ?
    "L'entreprise" : "The business");
  if (language === "fr") {
    return {body: kind === "voice" ?
      `${name} vous a envoyé un message vocal à propos de votre demande. ` +
      "Touchez pour l'écouter." :
      `${name} vous a envoyé un message à propos de votre demande.`,
    button: kind === "voice" ? "Écouter" : "Lire"};
  }
  return {body: kind === "voice" ?
    `${name} sent you a voice message about your request. Tap to listen.` :
    `${name} sent you a message about your request.`,
  button: kind === "voice" ? "Listen" : "Read"};
}

module.exports = {
  LIMIT,
  SIDE,
  REASON,
  REASON_TEXT,
  validateSend,
  base64Bytes,
  extensionFor,
  audioPath,
  conversationState,
  summaryOf,
  summaryAfterSend,
  summaryAfterRead,
  viewFields,
  waitingForBusiness,
  messageView,
  messageDoc,
  expiredPatch,
  staffPushText,
  customerPushText,
  whatsappText,
};
