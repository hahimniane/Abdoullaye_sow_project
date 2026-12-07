"use strict";

/**
 * The welcome a person gets the first time in a day they write to the
 * Laawol WhatsApp number about nothing in particular. Pure:
 * whatsapp_conversations.js reads the facts and sends the message.
 *
 * Never when the person already deals with a business (a conversation,
 * request, price ask or shipment touched in the last 7 days), and at most
 * once a day.
 */

const BUSINESS_CONTACT_MS = 7 * 24 * 60 * 60 * 1000;
const WELCOME_GAP_MS = 24 * 60 * 60 * 1000;
const SENT_COLLECTION = "whatsappWelcomeSent";
// A whatsappWelcomeSent doc is only needed for a day; Firestore's TTL
// removes it a week later.
const SENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether to welcome this message.
 *
 * @param {object} args {lastBusinessContactMs, lastWelcomeMs, nowMs,
 *   opensForm}. Times are epoch ms, 0 when never. opensForm is true when
 *   the message already opened the form.
 * @return {{send: boolean, reason: string}} The decision and why.
 */
function welcomeDecision({lastBusinessContactMs, lastWelcomeMs, nowMs,
  opensForm} = {}) {
  const now = Number(nowMs) || Date.now();
  if (opensForm) return {send: false, reason: "opens_form"};
  if (now - (Number(lastBusinessContactMs) || 0) < BUSINESS_CONTACT_MS &&
      Number(lastBusinessContactMs) > 0) {
    return {send: false, reason: "business_contact"};
  }
  if (Number(lastWelcomeMs) > 0 &&
      now - Number(lastWelcomeMs) < WELCOME_GAP_MS) {
    return {send: false, reason: "welcomed_today"};
  }
  return {send: true, reason: "welcome"};
}

/**
 * The welcome, which doubles as the Flow message's body.
 *
 * @param {string} lang "fr" or anything else for English.
 * @return {string} The text.
 */
function welcomeText(lang) {
  return lang === "fr" ?
    "Bonjour, merci d'écrire à Laawol. Nous avons bien reçu votre " +
      "message : l'équipe vous répond ici. Pour envoyer un colis, " +
      "touchez le bouton ci-dessous." :
    "Hi, thanks for writing to Laawol. We got your message and the team " +
      "will reply here. To send a package, tap the button below.";
}

module.exports = {
  welcomeDecision,
  welcomeText,
  BUSINESS_CONTACT_MS,
  WELCOME_GAP_MS,
  SENT_COLLECTION,
  SENT_TTL_MS,
};
