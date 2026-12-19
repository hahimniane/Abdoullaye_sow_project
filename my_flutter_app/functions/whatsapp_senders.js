"use strict";

/**
 * Per-business WhatsApp sender numbers (docs/WHATSAPP_BUSINESS_NUMBERS.md).
 *
 * Shipments a business saved itself must not look like Laawol's, so a chosen
 * business gets its own number on Laawol's WhatsApp Business Account. Laawol's
 * main number (the WHATSAPP_PHONE_NUMBER_ID secret) stays for everything that
 * belongs to the Laawol marketplace.
 *
 * Data (server-written only):
 *   businesses/{id}.whatsappSender = {phoneNumberId, displayPhone,
 *     displayName, enabled}
 *   appConfig/whatsappSenders =
 *     {byPhoneNumberId: {<phoneNumberId>: businessId}}
 *
 * Nothing here changes behaviour until a business has an ENABLED sender: with
 * no senders every function answers "" (the default Laawol number) and every
 * inbound message is routed as it always was.
 */

const CACHE_MS = 5 * 60 * 1000;
const MIRROR_PATH = {collection: "appConfig", doc: "whatsappSenders"};

// Messages that are records of a business's own work: they go out from the
// business's number when it has an enabled one.
const BUSINESS_KINDS = Object.freeze([
  "container_update", // line updates, receipts, arrival, delivery, barrels
  "shipment_update", // barrel / freight shipment updates
  "parking", // parked car, left, welcome, receipts
  "parking_invoice", // monthly invoices and bill receipts
  "package_delivery", // destination staff marked a package delivered
  "conversation_reply", // staff replies inside the business's conversation
  "conversation_template", // the "you have a message" template
  "business_photo_ask", // ask-for-photo on a business-saved shipment
]);

// Laawol marketplace messages: always the main number.
const MARKETPLACE_KINDS = Object.freeze([
  "package_request", // requests from the app or website, asks, estimates
  "request_message",
  "photo_ask",
  "sign_in_code",
  "staff_invite",
  "support",
  "waitlist",
  "points",
  "package_flow",
  "fleet",
]);

/**
 * A stored sender, or null when it is not a usable one.
 *
 * @param {*} raw businesses/{id}.whatsappSender.
 * @return {?{phoneNumberId: string, displayPhone: string,
 *   displayName: string, enabled: boolean}} The sender.
 */
function normalizeSender(raw) {
  if (!raw || typeof raw !== "object") return null;
  const phoneNumberId = String(raw.phoneNumberId || "").trim();
  if (!/^\d{5,25}$/.test(phoneNumberId)) return null;
  return {
    phoneNumberId,
    displayPhone: String(raw.displayPhone || "").trim().slice(0, 40),
    displayName: String(raw.displayName || "").trim().slice(0, 80),
    enabled: raw.enabled === true,
  };
}

/**
 * Whether a message kind is the business's own record.
 *
 * @param {string} kind The kind.
 * @return {boolean} True for the kinds in BUSINESS_KINDS.
 */
function isBusinessKind(kind) {
  return BUSINESS_KINDS.includes(String(kind || ""));
}

/**
 * The number a free-form message in a conversation goes out from: the one
 * the customer last wrote to ("" = Laawol's main number).
 *
 * @param {object} conv The conversation.
 * @return {string} A phone number id, or "".
 */
function conversationNumber(conv) {
  return String(conv?.viaPhoneNumberId || "").trim();
}

/**
 * When the customer last wrote to ONE of our numbers. Meta's 24-hour
 * customer-service window belongs to the pair (customer, our number), so a
 * message to Nensona's number never opens the window on Laawol's, and the
 * other way round.
 *
 * `contact.lastInboundAtMs` is the main number's (it is only written for
 * messages to the main number); `contact.inboundByNumber` holds the business
 * numbers'. A conversation's own `lastCustomerMessageAtMs` counts when the
 * conversation lives on that number.
 *
 * @param {object} args {contact, conv, phoneNumberId}: phoneNumberId "" is
 *   the main number.
 * @return {number} Epoch ms, 0 when never.
 */
function lastInboundAtMs({contact, conv, phoneNumberId}) {
  const number = String(phoneNumberId || "").trim();
  const fromContact = number ?
    Number(contact?.inboundByNumber?.[number]) || 0 :
    Number(contact?.lastInboundAtMs) || 0;
  const onThisNumber = conversationNumber(conv) === number;
  const fromConv = onThisNumber ?
    Number(conv?.lastCustomerMessageAtMs) || 0 : 0;
  return Math.max(fromContact, fromConv);
}

/**
 * The fields a received message adds to the customer's contact record.
 *
 * @param {object} args {phoneNumberId, nowMs}: "" = main number.
 * @return {object} For a merge-set.
 */
function inboundContactFields({phoneNumberId, nowMs}) {
  const number = String(phoneNumberId || "").trim();
  return number ? {inboundByNumber: {[number]: nowMs}} :
    {lastInboundAtMs: nowMs};
}

/**
 * Whether a stored conversation is served by the number a customer just
 * wrote to (so what was held for them can go out from it now).
 *
 * @param {object} conv The conversation.
 * @param {string} eventNumber The number written to ("" = main).
 * @return {boolean} True when it is the same number.
 */
function sameNumber(conv, eventNumber) {
  return conversationNumber(conv) === String(eventNumber || "").trim();
}

/**
 * The sender lookup, with the two documents it reads cached for 5 minutes.
 *
 * @param {object} deps {db(): Firestore, now(), logger}.
 * @return {object} {senderFor, businessForPhoneNumberId, senderOf,
 *   clearCache}.
 */
function createWhatsAppSenders(deps) {
  const now = deps.now || (() => Date.now());
  const ttl = deps.cacheMs || CACHE_MS;
  let mirror = null; // {at, byPhoneNumberId, businessIds}
  const senders = new Map(); // businessId -> {at, sender}

  async function readMirror() {
    const t = now();
    if (mirror && t - mirror.at < ttl) return mirror;
    try {
      const snap = await deps.db().collection(MIRROR_PATH.collection)
          .doc(MIRROR_PATH.doc).get();
      const raw = snap.exists ? snap.data()?.byPhoneNumberId || {} : {};
      const byPhoneNumberId = {};
      for (const [id, businessId] of Object.entries(raw)) {
        if (id && businessId) byPhoneNumberId[String(id)] = String(businessId);
      }
      mirror = {at: t, byPhoneNumberId,
        businessIds: new Set(Object.values(byPhoneNumberId))};
    } catch (error) {
      deps.logger?.warn?.("WhatsApp sender map not read", {
        error: String(error?.message || error).slice(0, 200)});
      // Keep what we knew; never invent senders.
      if (!mirror) {
        mirror = {at: t - ttl + 30 * 1000, byPhoneNumberId: {},
          businessIds: new Set()};
      }
    }
    return mirror;
  }

  /**
   * The business that owns one of our numbers.
   *
   * @param {string} phoneNumberId A number id from Meta's webhook.
   * @return {Promise<string>} The business id, or "" for Laawol's own
   *   number (and any number we do not know).
   */
  async function businessForPhoneNumberId(phoneNumberId) {
    const id = String(phoneNumberId || "").trim();
    if (!id) return "";
    return (await readMirror()).byPhoneNumberId[id] || "";
  }

  /**
   * A business's stored sender (enabled or not), or null.
   *
   * @param {string} businessId The business.
   * @param {object} [business] Its document, when the caller has it.
   * @return {Promise<?object>} The sender.
   */
  async function senderOf(businessId, business) {
    const id = String(businessId || "").trim();
    if (!id) return null;
    if (business) return normalizeSender(business.whatsappSender);
    const hit = senders.get(id);
    if (hit && now() - hit.at < ttl) return hit.sender;
    const snap = await deps.db().collection("businesses").doc(id).get();
    const sender = snap.exists ? normalizeSender(snap.data()?.whatsappSender) :
      null;
    senders.set(id, {at: now(), sender});
    return sender;
  }

  /**
   * Which of our numbers sends a message.
   *
   * @param {object} args {businessId, kind, business?}.
   * @return {Promise<string>} The phone number id to send from, or "" for
   *   Laawol's main number (the default; also every marketplace kind, a
   *   business without a sender, and a sender that is switched off).
   */
  async function senderFor({businessId, kind, business}) {
    if (!isBusinessKind(kind)) return "";
    const id = String(businessId || "").trim();
    if (!id) return "";
    // One cached document answers "does any business have a number?" so a
    // project with no senders costs no extra read per message.
    const known = await readMirror();
    if (!known.businessIds.has(id)) return "";
    const sender = await senderOf(id, business);
    if (!sender || !sender.enabled) return "";
    // The map is what the webhook trusts: a number it does not list for this
    // business is not used.
    if (known.byPhoneNumberId[sender.phoneNumberId] !== id) return "";
    return sender.phoneNumberId;
  }

  return {
    senderFor,
    businessForPhoneNumberId,
    senderOf,
    clearCache: () => {
      mirror = null;
      senders.clear();
    },
  };
}

module.exports = {
  BUSINESS_KINDS,
  CACHE_MS,
  MARKETPLACE_KINDS,
  MIRROR_PATH,
  conversationNumber,
  createWhatsAppSenders,
  inboundContactFields,
  isBusinessKind,
  lastInboundAtMs,
  normalizeSender,
  sameNumber,
};
