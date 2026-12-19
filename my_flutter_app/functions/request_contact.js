/**
 * The customer's and the receiver's numbers on a package request the
 * customer found on Laawol (docs/REQUEST_CONTACT.md).
 *
 * Staff read `packageRequests` straight from Firestore, so a number the
 * business must not see yet cannot be on the request at all. Until the
 * customer accepts the price (or the package is received) the numbers live
 * in `packageRequestContacts/{requestId}`, which no client can read, and the
 * request carries `contactSealed: true` with empty numbers. The server puts
 * them back on the request the moment the customer accepts.
 *
 * Pure: no Firestore here, so every rule is unit-tested
 * (test/request-contact.test.js).
 */

const COLLECTION = "packageRequestContacts";

/**
 * @param {*} value Anything.
 * @return {string} A trimmed string.
 */
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Whether a new request's numbers are kept from the business.
 *
 * A request sent through the business's own link or QR code is the
 * business's own customer: nothing is hidden. A request priced in full and
 * agreed in the form is already accepted: nothing is hidden.
 *
 * @param {object} record The request about to be written.
 * @param {object} [opts] {confirmedByForm}.
 * @return {boolean} True to seal.
 */
function shouldSeal(record, {confirmedByForm = false} = {}) {
  if (confirmedByForm) return false;
  if (!record || typeof record !== "object") return false;
  // Only a request that says it came through Laawol: one from the
  // business's own link ("business") or from a client older than price
  // lists ("") is left as it always was.
  if (text(record.foundVia) !== "laawol") return false;
  // An ask to several businesses hides the contact its own way.
  if (text(record.askId)) return false;
  return Boolean(text(record.sender?.phoneE164) ||
    text(record.receiver?.phoneE164));
}

/**
 * Splits a request into what the business may read and the numbers kept
 * aside.
 *
 * @param {object} record The request about to be written.
 * @return {{record: object, contact: object}} The sealed request and its
 *   contact document.
 */
function seal(record) {
  const sender = record?.sender && typeof record.sender === "object" ?
    record.sender : {};
  const receiver = record?.receiver && typeof record.receiver === "object" ?
    record.receiver : {};
  return {
    record: {...record,
      sender: {...sender, phoneE164: ""},
      receiver: {...receiver, phoneE164: ""},
      contactSealed: true},
    contact: {
      businessId: text(record?.businessId),
      sender: {phoneE164: text(sender.phoneE164)},
      receiver: {phoneE164: text(receiver.phoneE164)},
    },
  };
}

/**
 * @param {object} request A stored request.
 * @return {boolean} True while its numbers are kept aside.
 */
function isSealed(request) {
  return request?.contactSealed === true;
}

/**
 * The request as the server needs it: with its numbers.
 *
 * @param {object} request A stored request.
 * @param {?object} contact Its contact document (null when missing).
 * @return {object} The request, numbers put back when it is sealed.
 */
function withContact(request, contact) {
  if (!isSealed(request)) return request;
  return {...request,
    sender: {...(request.sender || {}),
      phoneE164: text(contact?.sender?.phoneE164)},
    receiver: {...(request.receiver || {}),
      phoneE164: text(contact?.receiver?.phoneE164)}};
}

/**
 * What to write on the request when its numbers may be shown.
 *
 * @param {object} request A stored request.
 * @param {?object} contact Its contact document.
 * @param {number} nowMs Now.
 * @return {object} The fields to update ({} when it is not sealed).
 */
function unsealPatch(request, contact, nowMs) {
  if (!isSealed(request)) return {};
  const shown = withContact(request, contact);
  return {sender: shown.sender, receiver: shown.receiver,
    contactSealed: false, contactShownAtMs: Number(nowMs) || 0};
}

/**
 * The customer's number for a message about a request.
 *
 * @param {object} request A stored request.
 * @param {?object} contact Its contact document.
 * @return {string} The sender's number, "" when there is none.
 */
function senderPhone(request, contact) {
  return text(withContact(request, contact).sender?.phoneE164);
}

/**
 * The number of the person the request's own messages go to: the sender,
 * except on a Guinea -> USA request the receiver in the USA started
 * (docs/GUINEA_TO_USA.md §6: whoever filled the form is the customer).
 *
 * @param {object} request A stored request.
 * @param {?object} contact Its contact document.
 * @return {string} The number, "" when there is none.
 */
function customerPhone(request, contact) {
  const shown = withContact(request, contact);
  // Loaded here: to_us_route.js loads package_requests.js, which is heavy.
  const side = require("./to_us_route").customerSide(shown);
  return text(shown?.[side]?.phoneE164);
}

module.exports = {
  COLLECTION,
  customerPhone,
  shouldSeal,
  seal,
  isSealed,
  withContact,
  unsealPatch,
  senderPhone,
};
