"use strict";

/**
 * The language a customer WRITES in, from their own words (owner
 * 2026-12-19), so staff know how to answer. Free: a word list, no AI. Short
 * item lists are full of brand names ("Eau de parfum", "Le Creuset"), so
 * only words that are French and nothing else count alone.
 */

// One is enough.
const FRENCH = new Set(("bonjour bonsoir salut merci oui svp je vous nous " +
  "votre vos mes mon_ami j'ai c'est est-ce s'il pourquoi combien quand " +
  "comment avez voudrais veux bien_sur colis baril barils conteneur reçu " +
  "recu livraison envoyer habits habit vêtements vetements vêtement " +
  "vetement chaussures chaussure nourriture riz sucre savon savons " +
  "ordinateur ordinateurs téléphone téléphones médicaments medicaments " +
  "pommade pantalon pantalons enfants enfant bébé mère père frère sœur " +
  "soeur maman couvertures draps rideaux jouets livres assiettes bijoux " +
  "neuf neuve cahiers fournitures").split(" ").filter((w) =>
  !w.includes("_")));
// Little words an English text or a brand can hold too: three are needed.
const FRENCH_SMALL = new Set(("des les une un pour avec et dans sur mon ma " +
  "du au aux est sont pas non deux trois quatre").split(" "));
const ENGLISH = new Set(("hello hi hey thanks thank yes please my your the " +
  "and for with when where is are was what how i i'm it's have want need " +
  "send clothes shoes food rice sugar soap package packages barrel barrels " +
  "container received delivery mother father brother sister kids baby " +
  "children books toys medicine used").split(" "));

/**
 * @param {string|string[]} texts What the customer typed.
 * @return {"fr"|"en"|""} The language the words show; "" when they do not.
 */
function writtenLanguage(texts) {
  const value = (Array.isArray(texts) ? texts : [texts])
      .filter((t) => typeof t === "string").join(" \n ").slice(0, 4000)
      .normalize("NFC").toLowerCase().replace(/[\u2019\u02bc]/g, "'");
  const words = value.match(/[\p{L}]+(?:['-][\p{L}]+)*/gu) || [];
  const found = new Set(words);
  const count = (list) => [...found].filter((w) => list.has(w)).length;
  const small = count(FRENCH_SMALL);
  const strong = count(FRENCH);
  const fr = strong || small >= 3 ? strong + small : 0;
  const en = count(ENGLISH);
  if (fr > en) return "fr";
  return en > fr ? "en" : "";
}

const known = (value) => value === "fr" || value === "en" ? value : "";

/**
 * A package request: the language on the customer's screen when they pressed
 * Send, unless it was English and what they typed is French (a French
 * speaker on an English phone). Never the other way round: choosing French
 * is already a clear answer.
 *
 * @param {object} data The submission as the customer's device sent it.
 * @return {"fr"|"en"|""} What staff are told.
 */
function requestCustomerLanguage(data) {
  const screen = known(data?.language);
  if (screen === "fr") return "fr";
  const pieces = Array.isArray(data?.pieces) ? data.pieces : [];
  const typed = pieces.flatMap((p) => [p?.description, p?.inside?.otherText]);
  return writtenLanguage([...typed, data?.pickup?.note]) === "fr" ? "fr" :
    screen;
}

/**
 * A support conversation in the app or on the website: the customer's words,
 * else what we knew, else the language on their screen. An old app sends no
 * language: its profile then only counts when French, because English there
 * may be a guess from the phone number.
 *
 * @param {object} args {text, previous, screen, profile}.
 * @return {"fr"|"en"|""} What staff are told.
 */
function supportCustomerLanguage({text, previous, screen, profile} = {}) {
  return writtenLanguage(text) || known(previous) || known(screen) ||
    (profile === "fr" ? "fr" : "");
}

module.exports = {
  requestCustomerLanguage,
  supportCustomerLanguage,
  writtenLanguage,
};
