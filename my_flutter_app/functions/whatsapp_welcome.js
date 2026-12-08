"use strict";

/**
 * The "Send a package" button that answers a message about nothing in
 * particular (docs/WHATSAPP_START.md, owner 2026-12-07: "people have no
 * idea they have to type that"). Pure: whatsapp_conversations.js reads the
 * facts and sends the message.
 *
 * Any message gets the button, unless someone (Laawol or a business) is
 * chatting with that person right now, and at most once an hour. A person
 * opening the chat for the first time gets it before typing anything.
 */

// Someone wrote to the person this recently: a live chat, no button.
const LIVE_CHAT_MS = 24 * 60 * 60 * 1000;
const WELCOME_GAP_MS = 60 * 60 * 1000;
const SENT_COLLECTION = "whatsappWelcomeSent";
// A whatsappWelcomeSent doc is only needed for an hour; Firestore's TTL
// removes it a week later.
const SENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether to answer this message with the button.
 *
 * @param {object} args {lastStaffReplyMs, lastWelcomeMs, nowMs, opensForm}.
 *   Times are epoch ms, 0 when never. lastStaffReplyMs is the newest
 *   message Laawol or any business wrote to this person. opensForm is true
 *   when the message already opened the form.
 * @return {{send: boolean, reason: string}} The decision and why.
 */
function welcomeDecision({lastStaffReplyMs, lastWelcomeMs, nowMs,
  opensForm} = {}) {
  const now = Number(nowMs) || Date.now();
  if (opensForm) return {send: false, reason: "opens_form"};
  const staff = Number(lastStaffReplyMs) || 0;
  if (staff > 0 && now - staff < LIVE_CHAT_MS) {
    return {send: false, reason: "live_chat"};
  }
  const last = Number(lastWelcomeMs) || 0;
  if (last > 0 && now - last < WELCOME_GAP_MS) {
    return {send: false, reason: "welcomed_recently"};
  }
  return {send: true, reason: "welcome"};
}

/**
 * The answer, which doubles as the form message's body.
 *
 * @param {string} lang "fr" or anything else for English.
 * @param {string} businessName The business the message went to; empty for
 *   Laawol.
 * @return {string} The text.
 */
function welcomeText(lang, businessName = "") {
  const name = String(businessName || "").trim().slice(0, 80) || "Laawol";
  return lang === "fr" ?
    `Bonjour, merci d'écrire à ${name}. Nous avons bien reçu votre ` +
      "message : l'équipe vous répond ici. Pour envoyer un colis, " +
      "touchez le bouton ci-dessous." :
    `Hi, thanks for writing to ${name}. We got your message and the team ` +
      "will reply here. To send a package, tap the button below.";
}

/**
 * The first time someone opens the chat, before they type anything
 * (WhatsApp's request_welcome). Both languages: nothing tells us theirs
 * yet.
 *
 * @return {string} The text.
 */
function firstOpenText() {
  return "Hi, welcome to Laawol. To send a package, tap the button below. " +
    "You can also write to us here.\n\n" +
    "Bonjour, bienvenue chez Laawol. Pour envoyer un colis, touchez le " +
    "bouton ci-dessous. Vous pouvez aussi nous écrire ici.";
}

module.exports = {
  welcomeDecision,
  welcomeText,
  firstOpenText,
  LIVE_CHAT_MS,
  WELCOME_GAP_MS,
  SENT_COLLECTION,
  SENT_TTL_MS,
};
