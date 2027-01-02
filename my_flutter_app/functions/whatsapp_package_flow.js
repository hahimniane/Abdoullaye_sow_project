"use strict";

/**
 * "Send a package" inside WhatsApp (docs/PACKAGE_PRICE_LIST.md §5): a
 * WhatsApp Flow on the Laawol number, backed by a data endpoint that lives
 * on the existing `whatsappWebhook` (no new function: the CPU budget is
 * full).
 *
 * Screens: WHERE (country, Sea/Air) -> ITEMS (up to 4 kinds + something
 * else; Sea offers four box sizes with their pictures) -> AMOUNTS (how many,
 * or the pounds, per kind) -> BOXES (only when a box size was chosen:
 * optional inches per size, optional photos) -> HOW (bring
 * it / pick it up + address) -> PICK (compare the
 * businesses; skipped when the customer came from a business's QR) ->
 * WHEN (day and 2-hour window) -> PEOPLE (names, receiver phone) -> REVIEW
 * (send). The answers live server-side in `whatsappFlowSessions/{token}`;
 * the request is created by the same helper as the app and website.
 *
 * This file holds the pure parts: the Flow JSON, the encryption Meta asks
 * for, and every step's decision with its dependencies injected
 * (test/whatsapp-package-flow.test.js). Photos are decrypted by
 * whatsapp_flow_media.js, staged under whatsappFlowPhotos/{token}/ while the
 * customer is still choosing a business, and copied to the web's request
 * photo path (packageRequestPhotos/{businessId}/{uid}/{file}) at the end
 * (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §1, §4).
 */

const crypto = require("crypto");
const priceList = require("./package_price_list");
const hiddenBusinesses = require("./hidden_businesses");
const packageRequests = require("./package_requests");
const media = require("./whatsapp_flow_media");
const {BOX_SIZE_IMAGES} = require("./box_size_images");
const countryWaitlist = require("./country_waitlist");
const laawolHandles = () => require("./laawol_handles");

// Flow JSON 6.0 covers everything used: PhotoPicker (4.0), pictures on
// Dropdown items (5.0, 100 KB each from 6.0). The Flow itself is a new
// version in Meta (ops/whatsapp/package_flow.py new-version); FLOW_REVISION
// counts this file's layout so a deploy can tell which one it serves.
const FLOW_VERSION = "6.0";
// 5: the WAITLIST screen ("My country is not listed").
// 6: the LAAWOL screen ("Laawol gets my best price", LAAWOL_HANDLES.md).
const FLOW_REVISION = 6;
const DATA_API_VERSION = "3.0";
const SCREENS = Object.freeze(["WHERE", "ITEMS", "AMOUNTS", "BOXES", "HOW",
  "LAAWOL", "PICK", "WHEN", "PEOPLE", "REVIEW", "WAITLIST"]);
// The LAAWOL screen's words. WhatsApp cuts a radio label or a row title at
// 30 characters, so three French lines are said shorter than on the
// website.
const LAAWOL_WORDS = Object.freeze({
  en: Object.freeze({title: "Your price",
    choice: "How do you want your price?",
    laawol: "Laawol gets my best price", laawolLine: "One price. We do the " +
      "work.", compare: "I compare myself",
    compareLine: "See every price and pick.",
    priority: "What matters most?", both: "Both",
    bothLine: "Good price, on time", price: "Lowest price",
    priceLine: "Cheapest", fast: "Fastest", fastLine: "Arrives soonest",
    ready: "Are your things ready to send?", yes: "Yes, ready",
    yesLine: "I can bring them now", no: "Not ready yet",
    noLine: "Just the price",
    done: "Your request was sent ✅ Laawol is getting your price."}),
  fr: Object.freeze({title: "Votre prix",
    choice: "Comment avoir votre prix ?",
    laawol: "Laawol trouve le meilleur prix",
    laawolLine: "Un seul prix. On s'occupe de tout.",
    compare: "Je compare moi-même",
    compareLine: "Voyez tous les prix et choisissez.",
    priority: "Qu'est-ce qui compte le plus ?", both: "Les deux",
    bothLine: "Bon prix, à temps", price: "Prix le plus bas",
    priceLine: "Le moins cher", fast: "Le plus rapide",
    fastLine: "Arrive le plus tôt", ready: "Vos affaires sont prêtes ?",
    yes: "Oui, prêtes", yesLine: "Je peux les apporter maintenant",
    no: "Pas encore prêtes", noLine: "Juste le prix",
    done: "Votre demande est envoyée ✅ Laawol cherche votre prix."}),
});
/** WHERE's last row: nobody ships to mine yet (docs/COUNTRY_WAITLIST.md). */
const NOT_LISTED = "not-listed";
/** WAITLIST's own "type it below" row. */
const OTHER_COUNTRY = "other";
const WAITLIST_KINDS = Object.freeze([
  Object.freeze({id: "barrel", en: "Barrel", fr: "Baril"}),
  Object.freeze({id: "packages", en: "Boxes or packages",
    fr: "Cartons ou colis"}),
  Object.freeze({id: "car", en: "Car", fr: "Voiture"}),
  Object.freeze({id: "other", en: "Something else", fr: "Autre chose"}),
]);
const SLOTS = 4;
const ASK_ROWS = Object.freeze([
  Object.freeze({id: "box", en: "Box", fr: "Carton"}),
  Object.freeze({id: "suitcase", en: "Suitcase", fr: "Valise"}),
]);
const PHOTOS_MAX = 3;
const PHOTO_STAGING_ROOT = "whatsappFlowPhotos";
// A Dropdown holds 200 rows, 100 when they carry pictures.
const ITEM_ROWS_MAX = 100;
const DAYS_AHEAD = 14;
const PICKUP_DAY = Object.freeze({from: "07:00", to: "21:00"});
const SESSION_MS = 24 * 60 * 60 * 1000;
const MAX_OPTIONS = 200;
const MAX_BUSINESSES = 20;

/** Messages that open the form (whole message, accents and case ignored). */
// After fold(): accents, case and "/" are gone, so the "/send" and
// "/envoyer" commands land here too (docs/WHATSAPP_START.md). Never a bare
// "colis" or "package": that is often "where is my package", and a message
// that opens the form never reaches the business. Those get the button
// reply instead (whatsapp_welcome.js).
const OPEN_WORDS = Object.freeze(["send a package", "send package",
  "send a parcel", "send parcel", "send a box", "ship a package",
  "envoyer un colis", "envoyer colis", "envoyer un paquet", "envoi colis",
  "envoi de colis", "send", "envoyer", "ship", "expedier un colis",
  "expedier"]);

// ---------------------------------------------------------------------------
// Words. Labels have Meta's limits (labels 20, titles 30, Footer 35).
// ---------------------------------------------------------------------------

const T = Object.freeze({
  en: {
    whereTitle: "Send a package", country: "Country", mode: "Ships by",
    sea: "Sea", air: "Air", next: "Next",
    itemsTitle: "What are you sending", itemsIntro:
      "Pick from the list, or write what you're sending below. Both are " +
      "fine.",
    item: "Item", other: "Write what you send",
    amountsTitle: "How many", amountsIntro: "How many of each?",
    amountsPounds:
      "For things sold by the pound, give the pounds (a suitcase is " +
      "about 50 lb).",
    count: "How many", pounds: "Weight (lb)",
    // The same questions on a kilo price list
    // (docs/SHIPPING_SIMPLE_HOME.md K4).
    amountsKilos:
      "For things sold by the kilo, give the kilos (a suitcase is about " +
      "23 kg).",
    kilos: "Weight (kg)", perKg: "/kg",
    errQtyKg: "Check the amounts: 1 to 50 items, or kilos.",
    otherHelp: "Optional. E.g. clothes, shoes, a phone.",
    askHelp: "The business sends its price",
    howTitle: "Drop-off or pickup", how: "How", bring: "I'll bring it",
    pickup: "Pick it up from me", address: "Pickup address",
    addressHelp: "Street, city, ZIP. Needed for a pickup.",
    pickTitle: "Choose a business", business: "Business",
    pickIntro: "Best match first: full price known, then lowest total.",
    whenTitle: "When", when: "Day and time",
    peopleTitle: "Who", senderName: "Your name",
    receiverName: "Receiver's name", receiverPhone: "Receiver's phone",
    phoneHelp: "With country code, e.g. +224 620 00 00 00",
    reviewTitle: "Check and send", send: "Send request",
    toQuote: "to quote", about: "about", noPickup: "Doesn't pick up there",
    pickupFee: "pickup", nextFlight: "Next flight", nextBox:
      "Next container", around: "around", notConfirmed:
      "Departure date not confirmed", paysBack: "Pays back if lost",
    reviews: "reviews", upTo: "up to", perLb: "/lb", each: "each",
    pay: "You pay at drop-off or pickup. Weighed items are priced on the " +
      "scale.",
    total: "Total", items: "Items", from: "From", to: "To", at: "At",
    waitingPrice: "Waiting for a price", priced: "Priced",
    knownSoFar: "Known so far", notFull: "The business prices the rest " +
      "and sends you the full price on WhatsApp before you bring anything.",
    noBusinesses: "No business ships there by this way yet.",
    errItems: "Add at least one item.",
    errQty: "Check the amounts: 1 to 50 items, or pounds.",
    errAddress: "Enter the pickup address.",
    errPick: "Choose a business.", errWhen: "Choose a day and time.",
    errNames: "Enter both names.", errPhone:
      "Enter the receiver's phone with its country code.",
    errGone: "This form expired. Send \"Send a package\" again.",
    errSend: "We could not send it. Check the answers and try again.",
    errAir: "Air is not offered there. Choose Sea.",
    errSea: "Sea is not offered there. Choose Air.",
    something: "Something else",
    quotes: "The business quotes it",
    boxesTitle: "Your boxes",
    boxesIntro: "Optional. If you know the inches of a box, type them " +
      "(length x width x height): the size follows. Photos help the " +
      "business quote.",
    dimsHelp: "Optional. Inches, like 20 x 16 x 14",
    photosLabel: "Photos (optional)",
    photosHelp: "Up to 3 photos of your boxes.",
    // Air always asks for photos, at least one (owner 2026-12-08: "for air
    // shipping it doesn't ask for photos which is very important").
    airPhotosTitle: "Photos",
    airPhotosIntro: "For air, add photos of what you're sending: the " +
      "business checks what goes on the plane before it gives a price.",
    airPhotosLabel: "Photos (required)",
    airPhotosHelp: "1 to 3 photos of what you're sending.",
    errPhotoAir: "Add at least one photo of what you're sending.",
    errDims: "Use 3 numbers: 20 x 16 x 14",
    errDimsTop: "Check the inches: 3 numbers like 20 x 16 x 14, each from " +
      "1 to 120.",
    errPhoto: "We could not read a photo. Try another one or remove it.",
    errPhotoBig: "A photo is too large. Pick a smaller one or remove it.",
    errPhotoMany: "Send at most 3 photos.",
    photos: "Photos", inchesUnit: "in",
    // Ask several businesses (docs/ASK_BUSINESSES.md §8).
    pickTick: "Tick the businesses you want a price from.",
    pickBusinesses: "Businesses", slowToAnswer: "Often slow to answer",
    askAsking: "Asking",
    askPay: "Each business sends its price here on WhatsApp. You choose " +
      "one, then pick the day and time.",
    errAskOpen: "You already asked businesses for a price for this " +
      "country. Check your WhatsApp messages for the prices.",
    errAskFew: "Not enough of these businesses can take it right now. Go " +
      "back and choose again.",
    errAskMany: "Too many businesses. Go back and tick 20 at most.",
    errAskOff: "Asking several businesses is not available now. Go back " +
      "and choose one business.",
    // Company names hidden (docs/HIDE_BUSINESS_NAMES.md).
    allTitle: "Your request", allIntro: "Laawol sends your request to " +
      "approved shipping companies. They answer with a price. You see " +
      "their name with their price.",
    allPay: "The prices come here on WhatsApp. You choose one, then you " +
      "pick the day and time.",
    errNobody: "We're working on it. We are still looking for a company " +
      "that can take this.",
    errNoPickup: "Nobody picks up at this address yet. Go back and choose " +
      "I'll bring it.",
    errBusy: "Too many tries. Wait a little and try again.",
    notListed: "My country is not listed",
    notListedHelp: "My country is not listed",
    waitTitle: "Tell me when", waitIntro: "No company ships there yet. We " +
      "are vetting trusted shipping companies. Tell us your country and we " +
      "will message you here on WhatsApp as soon as one is available.",
    waitCountry: "Your country", waitOther: "Other country",
    waitOtherHelp: "Only if you chose Other country above",
    waitKind: "You are sending", waitNext: "Tell me",
    otherCountry: "Other country", defaultName: "WhatsApp customer",
    errWaitCountry: "Choose your country.",
    errWaitUnknown: "We could not find that country. Check the spelling.",
    errWaitKind: "Choose what you are sending.",
    errWaitServed: "Good news, companies already ship there. Go back and " +
      "choose it in the list.",
  },
  fr: {
    whereTitle: "Envoyer un colis", country: "Pays", mode: "Par",
    sea: "Bateau", air: "Avion", next: "Suivant",
    itemsTitle: "Que voulez-vous envoyer", itemsIntro:
      "Choisissez dans la liste, ou écrivez ce que vous envoyez plus bas. " +
      "Les deux, c'est bien aussi.",
    item: "Article", other: "Écrivez votre envoi",
    amountsTitle: "Combien", amountsIntro: "Combien de chaque ?",
    amountsPounds:
      "Pour ce qui se paie à la livre, donnez les livres (une valise fait " +
      "environ 50 lb).",
    count: "Combien", pounds: "Poids (lb)",
    amountsKilos:
      "Pour ce qui se paie au kilo, donnez les kilos (une valise fait " +
      "environ 23 kg).",
    kilos: "Poids (kg)", perKg: "/kg",
    errQtyKg: "Vérifiez les quantités : 1 à 50 articles, ou des kilos.",
    otherHelp: "Facultatif. Ex. : vêtements, chaussures, un téléphone.",
    askHelp: "L'entreprise donne son prix",
    howTitle: "Dépôt ou ramassage", how: "Comment", bring: "Je l'apporte",
    pickup: "Venez le chercher", address: "Adresse",
    addressHelp: "Rue, ville, code postal. Pour un ramassage.",
    pickTitle: "Choisir une entreprise", business: "Entreprise",
    pickIntro: "Le meilleur choix d'abord : prix complet, puis le moins cher.",
    whenTitle: "Quand", when: "Jour et heure",
    peopleTitle: "Qui", senderName: "Votre nom",
    receiverName: "Nom du destinataire", receiverPhone: "Tél. destinataire",
    phoneHelp: "Avec l'indicatif, ex. +224 620 00 00 00",
    reviewTitle: "Vérifier et envoyer", send: "Envoyer la demande",
    toQuote: "à chiffrer", about: "environ", noPickup:
      "Ne ramasse pas à cette adresse", pickupFee: "ramassage",
    nextFlight: "Prochain vol", nextBox: "Prochain conteneur",
    around: "vers le", notConfirmed: "Date de départ non confirmée",
    paysBack: "Rembourse en cas de perte", reviews: "avis", upTo:
      "jusqu'à", perLb: "/lb", each: "chacun",
    pay: "Vous payez au dépôt ou au ramassage. Les articles pesés sont " +
      "facturés à la balance.",
    total: "Total", items: "Articles", from: "De", to: "Pour", at: "À",
    waitingPrice: "En attente de prix", priced: "Prix connu",
    knownSoFar: "Connu pour l'instant", notFull: "L'entreprise chiffre le " +
      "reste et vous envoie le prix complet sur WhatsApp avant que vous " +
      "apportiez quoi que ce soit.",
    noBusinesses: "Aucune entreprise n'envoie encore là-bas de cette façon.",
    errItems: "Ajoutez au moins un article.",
    errQty: "Vérifiez les quantités : 1 à 50 articles, ou des livres.",
    errAddress: "Entrez l'adresse du ramassage.",
    errPick: "Choisissez une entreprise.",
    errWhen: "Choisissez un jour et une heure.",
    errNames: "Entrez les deux noms.",
    errPhone: "Entrez le téléphone du destinataire avec l'indicatif.",
    errGone: "Ce formulaire a expiré. Écrivez « Envoyer un colis ».",
    errSend: "Envoi impossible. Vérifiez les réponses et réessayez.",
    errAir: "L'avion n'est pas proposé là-bas. Choisissez Bateau.",
    errSea: "Le bateau n'est pas proposé là-bas. Choisissez Avion.",
    something: "Autre chose",
    quotes: "L'entreprise donne son prix",
    boxesTitle: "Vos cartons",
    boxesIntro: "Facultatif. Si vous connaissez les pouces d'un carton, " +
      "tapez-les (longueur x largeur x hauteur) : la taille suit. Les " +
      "photos aident l'entreprise à chiffrer.",
    dimsHelp: "Facultatif. Pouces, ex. 20 x 16 x 14",
    photosLabel: "Photos (facultatif)",
    photosHelp: "Jusqu'à 3 photos de vos cartons.",
    airPhotosTitle: "Photos",
    airPhotosIntro: "Pour l'avion, ajoutez des photos de ce que vous " +
      "envoyez : l'entreprise vérifie ce qui monte dans l'avion avant de " +
      "donner son prix.",
    airPhotosLabel: "Photos (obligatoire)",
    airPhotosHelp: "1 à 3 photos de ce que vous envoyez.",
    errPhotoAir: "Ajoutez au moins une photo de ce que vous envoyez.",
    errDims: "3 nombres : 20 x 16 x 14",
    errDimsTop: "Vérifiez les pouces : 3 nombres comme 20 x 16 x 14, " +
      "chacun de 1 à 120.",
    errPhoto: "Photo illisible. Essayez-en une autre ou retirez-la.",
    errPhotoBig: "Une photo est trop lourde. Choisissez-en une plus " +
      "petite ou retirez-la.",
    errPhotoMany: "Envoyez 3 photos au plus.",
    photos: "Photos", inchesUnit: "po",
    pickTick: "Cochez les entreprises dont vous voulez le prix.",
    pickBusinesses: "Entreprises", slowToAnswer: "Souvent lent à répondre",
    askAsking: "Demande à",
    askPay: "Chaque entreprise vous envoie son prix ici sur WhatsApp. " +
      "Vous en choisissez une, puis le jour et l'heure.",
    errAskOpen: "Vous avez déjà demandé un prix pour ce pays. Regardez " +
      "vos messages WhatsApp pour les prix.",
    errAskFew: "Pas assez de ces entreprises peuvent le prendre en ce " +
      "moment. Revenez en arrière et choisissez à nouveau.",
    errAskMany: "Trop d'entreprises. Revenez en arrière : 20 au plus.",
    errAskOff: "Demander à plusieurs entreprises n'est pas disponible " +
      "maintenant. Revenez en arrière et choisissez une entreprise.",
    allTitle: "Votre demande", allIntro: "Laawol envoie votre demande à " +
      "des entreprises d'envoi approuvées. Elles répondent avec un prix. " +
      "Vous voyez leur nom avec leur prix.",
    allPay: "Les prix arrivent ici sur WhatsApp. Vous en choisissez un, " +
      "puis le jour et l'heure.",
    errNobody: "Nous y travaillons. Nous cherchons encore une entreprise " +
      "qui peut prendre cet envoi.",
    errNoPickup: "Personne ne vient encore chercher à cette adresse. " +
      "Revenez en arrière et choisissez Je l'apporte.",
    errBusy: "Trop d'essais. Attendez un peu et réessayez.",
    notListed: "Mon pays n’est pas listé",
    notListedHelp: "Mon pays n’est pas dans la liste",
    waitTitle: "Prévenez-moi", waitIntro: "Aucune entreprise n’expédie " +
      "encore là-bas. Nous vérifions des entreprises de confiance. Dites-" +
      "nous votre pays et nous vous écrirons ici sur WhatsApp dès qu’une " +
      "est disponible.",
    waitCountry: "Votre pays", waitOther: "Autre pays",
    waitOtherHelp: "Seulement si vous avez choisi Autre pays",
    waitKind: "Vous envoyez", waitNext: "Prévenez-moi",
    otherCountry: "Autre pays", defaultName: "Client WhatsApp",
    errWaitCountry: "Choisissez votre pays.",
    errWaitUnknown: "Pays introuvable. Vérifiez l’orthographe.",
    errWaitKind: "Choisissez ce que vous envoyez.",
    errWaitServed: "Bonne nouvelle, des entreprises expédient déjà là-bas. " +
      "Revenez en arrière et choisissez-le dans la liste.",
  },
});
/**
 * @param {string} lang "en" | "fr".
 * @return {object} The words.
 */
function words(lang) {
  return lang === "fr" ? T.fr : T.en;
}

/**
 * The send button of an ask (Meta's Footer limit is 35 characters). It
 * never says how many businesses (owner, 2026-12-15).
 *
 * @param {string} lang "en" | "fr".
 * @param {boolean} [hidden] The companies are hidden.
 * @return {string} "Ask these businesses for a price" / "Ask for my prices".
 */
function askSendLabel(lang, hidden = false) {
  if (hidden) return lang === "fr" ? "Demander mes prix" : "Ask for my prices";
  return lang === "fr" ? "Demander un prix à ces entreprises" :
    "Ask these businesses for a price";
}

/**
 * The LAAWOL screen's three lists, in the session's language.
 *
 * @param {string} lang "en" | "fr".
 * @return {{choices: object[], priorities: object[], readies: object[]}}
 */
function laawolLists(lang) {
  const l = LAAWOL_WORDS[lang === "fr" ? "fr" : "en"];
  const row = (id, title, description) => ({id, title: clip(title, 30),
    description});
  return {
    choices: [row("laawol", l.laawol, l.laawolLine),
      row("compare", l.compare, l.compareLine)],
    priorities: [row("both", l.both, l.bothLine),
      row("price", l.price, l.priceLine), row("fast", l.fast, l.fastLine)],
    readies: [row("yes", l.yes, l.yesLine), row("no", l.no, l.noLine)],
  };
}

/**
 * The LAAWOL screen's answer.
 *
 * @param {object} data {choice, priority, ready}.
 * @return {?{priority: string, ready: boolean}} Laawol's handling, or null
 *   for "I compare myself".
 */
function laawolAnswer(data) {
  if (String(data?.choice || "laawol") !== "laawol") return null;
  const priority = ["both", "price", "fast"].includes(data?.priority) ?
    data.priority : "both";
  return {priority, ready: String(data?.ready || "yes") !== "no"};
}

/**
 * The chat message after Laawol took the request.
 *
 * @param {object} args {lang, byText (priceByLine's text), link}.
 * @return {string} The text.
 */
function handledDoneText({lang, byText, link}) {
  const l = LAAWOL_WORDS[lang === "fr" ? "fr" : "en"];
  const fr = lang === "fr";
  return `${l.done}${byText ? ` ${byText.replace(/\.?$/, ".")}` : ""}` +
    (link ? (fr ? ` Détails : ${link}` : ` Details: ${link}`) : "");
}

/**
 * The chat message after an ask was sent (WhatsApp, both languages apart).
 *
 * @param {object} args {pricedCount, lowestCents, lang, link, namesHidden
 *   (never say how many)}.
 * @return {string} The text.
 */
function askDoneText({pricedCount, lowestCents, lang, link,
  namesHidden = false}) {
  const fr = lang === "fr";
  const priced = Number(pricedCount) || 0;
  const known = priced > 0 && Number.isFinite(Number(lowestCents));
  const first = known && namesHidden ? (fr ?
    ` Premier prix reçu : ${money(lowestCents, lang)}.` :
    ` First price in: ${money(lowestCents, lang)}.`) : known ?
    (fr ? ` ${priced} prix déjà reçu${priced > 1 ? "s" : ""}, le plus bas ` +
      `: ${money(lowestCents, lang)}.` : ` ${priced} price${priced > 1 ?
      "s" : ""} already in, lowest ${money(lowestCents, lang)}.`) : "";
  return fr ?
    "Votre demande est envoyée ✅ Les prix arrivent ici sur WhatsApp." +
      `${first}${link ? ` Détails : ${link}` : ""}` :
    "Your request was sent ✅ The prices will arrive here on WhatsApp." +
      `${first}${link ? ` Details: ${link}` : ""}`;
}

/**
 * The chat message when the price came back with Send and the customer still
 * has to accept it (a barrel price that was hidden).
 *
 * @param {object} args {request: {code, businessName, estimate}, lang, link}.
 * @return {string} The text.
 */
function priceToAcceptText({request, lang, link}) {
  const total = money(request.estimate?.totalCents, lang);
  return lang === "fr" ?
    `Demande ${request.code} : le prix de ${request.businessName} est ` +
      `${total}. Ouvrez votre demande pour l'accepter : ${link}` :
    `Request ${request.code}: ${request.businessName}'s price is ` +
      `${total}. Open your request to accept it: ${link}`;
}

const clip = (value, max) => {
  const s = String(value ?? "").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/**
 * @param {number} cents Whole cents.
 * @param {string} lang "en" | "fr".
 * @return {string} "$1,234.50" / "1 234,50 $".
 */
function money(cents, lang) {
  const value = (Number(cents) || 0) / 100;
  const whole = Number.isInteger(value);
  if (lang === "fr") {
    return `${value.toLocaleString("fr-FR", {minimumFractionDigits:
      whole ? 0 : 2, maximumFractionDigits: 2})} $`.replace(/\u202f/g, " ");
  }
  return `$${value.toLocaleString("en-US", {minimumFractionDigits:
    whole ? 0 : 2, maximumFractionDigits: 2})}`;
}

/**
 * @param {string} hhmm "14:00".
 * @param {string} lang "en" | "fr".
 * @return {string} "2 PM" / "14 h".
 */
function clock(hhmm, lang) {
  const [h, m] = String(hhmm).split(":").map(Number);
  if (lang === "fr") {
    return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
  }
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ?
    "AM" : "PM"}`;
}

const EN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FR_DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug",
  "Sep", "Oct", "Nov", "Dec"];
const FR_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.",
  "août", "sept.", "oct.", "nov.", "déc."];

/**
 * @param {string} key "YYYY-MM-DD".
 * @param {string} lang "en" | "fr".
 * @return {string} "Thu, Nov 6" / "jeu. 6 nov.".
 */
function dayText(key, lang) {
  const [, m, d] = key.split("-").map(Number);
  const i = priceList.WEEK_DAYS.indexOf(priceList.weekdayOf(key));
  return lang === "fr" ? `${FR_DAYS[i]} ${d} ${FR_MONTHS[m - 1]}` :
    `${EN_DAYS[i]}, ${EN_MONTHS[m - 1]} ${d}`;
}

// ---------------------------------------------------------------------------
// The Flow JSON (uploaded once by ops/create_package_flow.py).
// ---------------------------------------------------------------------------

const str = (example) => ({type: "string", __example__: example});
const bool = (example) => ({type: "boolean", __example__: example});
const list = () => ({type: "array", items: {type: "object", properties: {
  id: {type: "string"}, title: {type: "string"},
  description: {type: "string"}}},
__example__: [{id: "a", title: "A", description: ""}]});
// A 1x1 PNG: the example for a row's picture.
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4" +
  "z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
// The item list: boxes carry a picture (Flow JSON 5.0+).
const pictureList = () => ({type: "array", items: {type: "object",
  properties: {id: {type: "string"}, title: {type: "string"},
    description: {type: "string"}, image: {type: "string"},
    "alt-text": {type: "string"}}},
__example__: [{id: "a", title: "A", description: "", image: PIXEL,
  "alt-text": "A"}]});

/**
 * The Flow definition. Every text comes from the endpoint's data, so one
 * Flow serves both languages.
 *
 * @return {object} Flow JSON.
 */
function flowJson() {
  const footer = (screen, payload) => ({type: "Footer",
    label: "${data.l_next}",
    "on-click-action": {name: "data_exchange", payload: {screen,
      ...payload}}});
  const slot = (n) => [
    {type: "Dropdown", name: `item_${n}`, label: `\${data.l_item_${n}}`,
      "data-source": "${data.items}", required: false},
  ];
  // One box per chosen item, labelled for it: "How many" for things
  // counted, "Weight (lb)" for things sold by the pound.
  const amount = (n) => ({type: "TextInput", name: `qty_${n}`,
    label: `\${data.l_qty_${n}}`, "helper-text": `\${data.h_qty_${n}}`,
    "input-type": "number", required: `\${data.show_${n}}`,
    visible: `\${data.show_${n}}`});
  // One optional "inches" box per chosen box size; one picker for photos.
  const dimsInput = (n) => ({type: "TextInput", name: `dims_${n}`,
    label: `\${data.l_dims_${n}}`, "helper-text": `\${data.h_dims_${n}}`,
    "error-message": `\${data.e_dims_${n}}`, "input-type": "text",
    required: false, "max-chars": 30, visible: `\${data.show_dims_${n}}`});
  const itemsPayload = {};
  const amountsPayload = {};
  const amountData = {};
  const boxesPayload = {photos: "${form.photos}"};
  const boxesData = {};
  for (let n = 1; n <= SLOTS; n++) {
    boxesPayload[`dims_${n}`] = `\${form.dims_${n}}`;
    boxesData[`show_dims_${n}`] = {type: "boolean", __example__: n === 1};
    boxesData[`l_dims_${n}`] = str("Medium box");
    boxesData[`h_dims_${n}`] = str("Optional. Inches, like 20 x 16 x 14");
    boxesData[`e_dims_${n}`] = str("");
    itemsPayload[`item_${n}`] = `\${form.item_${n}}`;
    amountsPayload[`qty_${n}`] = `\${form.qty_${n}}`;
    amountData[`l_qty_${n}`] = str("How many");
    amountData[`h_qty_${n}`] = str("Barrel");
    amountData[`show_${n}`] = {type: "boolean", __example__: n === 1};
  }
  itemsPayload.other = "${form.other}";
  const itemLabels = {};
  for (let n = 1; n <= SLOTS; n++) itemLabels[`l_item_${n}`] = str("Item");
  return {
    version: FLOW_VERSION,
    data_api_version: DATA_API_VERSION,
    routing_model: {
      WHERE: ["ITEMS", "WAITLIST"], ITEMS: ["AMOUNTS", "BOXES", "HOW"],
      AMOUNTS: ["BOXES", "HOW"], BOXES: ["HOW"],
      HOW: ["LAAWOL", "PICK", "WHEN"],
      LAAWOL: ["PICK", "WHEN", "PEOPLE"],
      PICK: ["WHEN", "PEOPLE"], WHEN: ["PEOPLE"], PEOPLE: ["REVIEW"],
      REVIEW: [], WAITLIST: [],
    },
    screens: [
      {id: "WHERE", title: "Laawol", data: {
        l_title: str("Send a package"), l_country: str("Country"),
        l_mode: str("Ships by"), l_next: str("Next"),
        countries: list(), modes: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "Dropdown", name: "country", label: "${data.l_country}",
          "data-source": "${data.countries}", required: true},
        {type: "RadioButtonsGroup", name: "mode", label: "${data.l_mode}",
          "data-source": "${data.modes}", required: true},
        footer("WHERE", {country: "${form.country}",
          mode: "${form.mode}"}),
      ]}},
      {id: "ITEMS", title: "Laawol", data: {
        l_title: str("What are you sending"), l_intro: str("Pick"),
        ...itemLabels, l_other: str("Other"),
        l_other_help: str("Anything else"), l_next: str("Next"),
        items: pictureList()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextBody", text: "${data.l_intro}"},
        ...slot(1), ...slot(2), ...slot(3), ...slot(4),
        {type: "TextArea", name: "other", label: "${data.l_other}",
          "helper-text": "${data.l_other_help}", required: false,
          "max-length": 120},
        footer("ITEMS", itemsPayload),
      ]}},
      {id: "AMOUNTS", title: "Laawol", data: {
        l_title: str("How many"), l_intro: str("For things sold by the lb"),
        l_next: str("Next"), ...amountData},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextBody", text: "${data.l_intro}"},
        amount(1), amount(2), amount(3), amount(4),
        footer("AMOUNTS", amountsPayload),
      ]}},
      {id: "BOXES", title: "Laawol", data: {
        l_title: str("Your boxes"), l_intro: str("Inches and photos"),
        l_photos: str("Photos (optional)"), d_photos: str("Up to 3 photos"),
        l_next: str("Next"), ...boxesData},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextBody", text: "${data.l_intro}"},
        dimsInput(1), dimsInput(2), dimsInput(3), dimsInput(4),
        {type: "PhotoPicker", name: "photos", label: "${data.l_photos}",
          description: "${data.d_photos}", "photo-source": "camera_gallery",
          "min-uploaded-photos": 0, "max-uploaded-photos": PHOTOS_MAX,
          "max-file-size-kb": Math.floor((packageRequests.PHOTO_MAX_BYTES -
            1) / 1024)},
        footer("BOXES", boxesPayload),
      ]}},
      {id: "HOW", title: "Laawol", data: {
        l_title: str("Drop-off or pickup"), l_how: str("How"),
        l_address: str("Pickup address"), l_address_help: str("Street"),
        l_next: str("Next"), hows: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "RadioButtonsGroup", name: "how", label: "${data.l_how}",
          "data-source": "${data.hows}", required: true},
        {type: "TextArea", name: "address", label: "${data.l_address}",
          "helper-text": "${data.l_address_help}", required: false,
          "max-length": 200},
        footer("HOW", {how: "${form.how}", address: "${form.address}"}),
      ]}},
      // "Laawol gets my best price": the three choices on one screen,
      // pre-set to Laawol / Both / Yes, ready (the form cannot move on a
      // tap).
      {id: "LAAWOL", title: "Laawol", data: {
        l_title: str("Your price"), l_choice: str("How do you want it?"),
        l_priority: str("What matters most?"),
        l_ready: str("Ready to send?"), l_next: str("Next"),
        choices: list(), priorities: list(), readies: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "RadioButtonsGroup", name: "choice",
          label: "${data.l_choice}", "data-source": "${data.choices}",
          required: true, "init-value": "laawol"},
        {type: "RadioButtonsGroup", name: "priority",
          label: "${data.l_priority}", "data-source": "${data.priorities}",
          required: false, "init-value": "both"},
        {type: "RadioButtonsGroup", name: "ready",
          label: "${data.l_ready}", "data-source": "${data.readies}",
          required: false, "init-value": "yes"},
        footer("LAAWOL", {choice: "${form.choice}",
          priority: "${form.priority}", ready: "${form.ready}"}),
      ]}},
      {id: "PICK", title: "Laawol", data: {
        l_title: str("Choose a business"), l_intro: str("Best match"),
        l_business: str("Business"), l_businesses: str("Businesses"),
        l_tick: str("Tick the businesses you want a price from."),
        l_next: str("Next"), single: bool(true), multi: bool(false),
        businesses: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextCaption", text: "${data.l_intro}"},
        // A published Flow is static: both pickers are in it and the data
        // switches them. One business (radio) is today's way; several
        // (tick boxes, 20 at most) only when the endpoint says multi.
        {type: "TextCaption", text: "${data.l_tick}",
          visible: "${data.multi}"},
        {type: "RadioButtonsGroup", name: "business",
          label: "${data.l_business}", "data-source": "${data.businesses}",
          required: "${data.single}", visible: "${data.single}"},
        {type: "CheckboxGroup", name: "businesses",
          label: "${data.l_businesses}",
          "data-source": "${data.businesses}",
          required: "${data.multi}", visible: "${data.multi}",
          "min-selected-items": 1, "max-selected-items": MAX_BUSINESSES},
        footer("PICK", {business: "${form.business}",
          businesses: "${form.businesses}"}),
      ]}},
      {id: "WHEN", title: "Laawol", data: {
        l_title: str("When"), l_when: str("Day and time"),
        l_next: str("Next"), whens: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "Dropdown", name: "when", label: "${data.l_when}",
          "data-source": "${data.whens}", required: true},
        footer("WHEN", {when: "${form.when}"}),
      ]}},
      {id: "PEOPLE", title: "Laawol", data: {
        l_title: str("Who"), l_sender: str("Your name"),
        l_receiver: str("Receiver's name"), l_phone: str("Phone"),
        l_phone_help: str("+224"), l_next: str("Next"),
        sender_name: str("Fatou")},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextInput", name: "sender_name", label: "${data.l_sender}",
          "input-type": "text", required: true,
          "init-value": "${data.sender_name}"},
        {type: "TextInput", name: "receiver_name",
          label: "${data.l_receiver}", "input-type": "text", required: true},
        {type: "TextInput", name: "receiver_phone", label: "${data.l_phone}",
          "input-type": "phone", required: true,
          "helper-text": "${data.l_phone_help}"},
        footer("PEOPLE", {sender_name: "${form.sender_name}",
          receiver_name: "${form.receiver_name}",
          receiver_phone: "${form.receiver_phone}"}),
      ]}},
      {id: "REVIEW", title: "Laawol", terminal: true, data: {
        l_title: str("Check and send"), summary: str("2 × Phone"),
        l_pay: str("You pay at drop-off"), l_next: str("Send request"),
        show_pay: bool(true)},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextBody", text: "${data.summary}"},
        {type: "TextCaption", text: "${data.l_pay}",
          visible: "${data.show_pay}"},
        footer("REVIEW", {}),
      ]}},
      // Nobody ships to the customer's country yet: leave a country and
      // what they send; the number and name are the chat's own.
      {id: "WAITLIST", title: "Laawol", terminal: true, data: {
        l_title: str("Tell me when"), l_intro: str("No company ships yet"),
        l_country: str("Your country"), l_other: str("Other country"),
        l_other_help: str("Only if you chose Other"),
        l_kind: str("You are sending"), l_next: str("Tell me"),
        wl_countries: list(), wl_kinds: list()},
      layout: {type: "SingleColumnLayout", children: [
        {type: "TextHeading", text: "${data.l_title}"},
        {type: "TextBody", text: "${data.l_intro}"},
        {type: "Dropdown", name: "wl_country", label: "${data.l_country}",
          "data-source": "${data.wl_countries}", required: true},
        {type: "TextInput", name: "wl_other", label: "${data.l_other}",
          "helper-text": "${data.l_other_help}", "input-type": "text",
          required: false, "max-chars": 60},
        {type: "Dropdown", name: "wl_kind", label: "${data.l_kind}",
          "data-source": "${data.wl_kinds}", required: true},
        footer("WAITLIST", {country: "${form.wl_country}",
          other: "${form.wl_other}", kind: "${form.wl_kind}"}),
      ]}},
    ],
  };
}

// ---------------------------------------------------------------------------
// Encryption (Meta's Flows endpoint scheme).
// ---------------------------------------------------------------------------

/**
 * Decrypts a Flows endpoint request.
 *
 * @param {object} body {encrypted_flow_data, encrypted_aes_key,
 *   initial_vector}.
 * @param {string} privatePem The RSA private key (PEM).
 * @return {{payload: object, aesKey: Buffer, iv: Buffer}}
 */
function decryptFlowRequest(body, privatePem) {
  const aesKey = crypto.privateDecrypt({
    key: crypto.createPrivateKey(privatePem),
    padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
    oaepHash: "sha256",
  }, Buffer.from(String(body.encrypted_aes_key || ""), "base64"));
  const data = Buffer.from(String(body.encrypted_flow_data || ""), "base64");
  const iv = Buffer.from(String(body.initial_vector || ""), "base64");
  const tag = data.subarray(data.length - 16);
  const decipher = crypto.createDecipheriv("aes-128-gcm", aesKey, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data.subarray(0,
      data.length - 16)), decipher.final()]).toString("utf8");
  return {payload: JSON.parse(plain), aesKey, iv};
}

/**
 * Encrypts a Flows endpoint response: same key, the IV's bits flipped.
 *
 * @param {object} response The response object.
 * @param {Buffer} aesKey The request's AES key.
 * @param {Buffer} iv The request's IV.
 * @return {string} Base64 body (sent as text/plain).
 */
function encryptFlowResponse(response, aesKey, iv) {
  const flipped = Buffer.from(iv.map((byte) => ~byte & 0xff));
  const cipher = crypto.createCipheriv("aes-128-gcm", aesKey, flipped);
  return Buffer.concat([cipher.update(JSON.stringify(response), "utf8"),
    cipher.final(), cipher.getAuthTag()]).toString("base64");
}

// ---------------------------------------------------------------------------
// Opening the form.
// ---------------------------------------------------------------------------

/**
 * Whether a customer's message asks to send a package, and which business
 * it names ("SEND nensona" from a business's QR).
 *
 * @param {string} folded The message after whatsapp_inbox.fold().
 * @return {?{slug: string}} null when it is not a request to send.
 */
function openRequest(folded) {
  const text = String(folded || "").trim();
  if (!text || text.length > 60) return null;
  if (OPEN_WORDS.includes(text)) return {slug: ""};
  const match = /^(?:send|envoyer)\s+([a-z0-9][a-z0-9 -]{1,40})$/.exec(text);
  if (!match) return null;
  const slug = match[1].trim().replace(/\s+/g, "-");
  return /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(slug) ?
    {slug} : null;
}

/**
 * The interactive message that opens the Flow.
 *
 * @param {object} args {phone, flowId, flowToken, lang, businessName,
 *   bodyText}. bodyText replaces the default body (the welcome uses it).
 * @return {object} A /messages body.
 */
function flowMessageBody({phone, flowId, flowToken, lang, businessName,
  bodyText}) {
  const fr = lang === "fr";
  const body = bodyText ? String(bodyText).slice(0, 1024) : businessName ?
    (fr ? `Envoyez un colis avec ${businessName} : choisissez vos ` +
      "articles, voyez le prix et dites quand vous l'apportez." :
      `Send a package with ${businessName}: pick your items, see the ` +
      "price and say when you'll bring it.") :
    (fr ? "Envoyez un colis : choisissez vos articles, comparez les prix " +
      "des entreprises et dites quand vous l'apportez." :
      "Send a package: pick your items, compare the businesses' prices " +
      "and say when you'll bring it.");
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: String(phone).replace(/\D/g, ""),
    type: "interactive",
    interactive: {
      type: "flow",
      body: {text: body},
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_token: flowToken,
          flow_id: flowId,
          flow_cta: fr ? "Envoyer un colis" : "Send a package",
          flow_action: "data_exchange",
        },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// The steps.
// ---------------------------------------------------------------------------

/**
 * The item catalog for a country and mode: every item any business there
 * lists (same name and category = one line), the categories sold by the
 * pound, barrels by sea, and "something else" (asked separately).
 *
 * Rates and included weights are shown in `unit`: the business's own on a
 * single-business link (kilos for a kilo list), pounds when several
 * businesses are compared - a kilo business's numbers are then converted so
 * the "From" price is comparable.
 *
 * @param {object[]} options The country's options.
 * @param {string} mode "sea" | "air".
 * @param {string} lang "en" | "fr".
 * @param {string} [unit] "lb" (default) | "kg": the unit shown.
 * @return {object[]} [{id, kind, label, categoryId, title, description}].
 */
function catalogFor(options, mode, lang, unit = "lb") {
  const w = words(lang);
  const per = unit === "kg" ? w.perKg : w.perLb;
  const items = new Map();
  const perLb = new Map();
  let barrel = false;
  let barrelPriced = false;
  for (const option of options) {
    const route = option.routes?.[mode];
    for (const item of route?.items || []) {
      const key = `${item.categoryId}|${item.label.toLowerCase()}`;
      const prev = items.get(key);
      // No price on the merged rows of hidden companies.
      const known = [prev?.from, item.priceCents].filter(Number.isFinite);
      const from = known.length > 0 ? Math.min(...known) : null;
      items.set(key, {label: item.label, categoryId: item.categoryId, from,
        includedLb: priceList.convertWeight(item.includedLb || 0,
            priceList.unitOf(route), unit) || 0});
    }
    for (const [categoryId, rate] of Object.entries(route?.perLbCents ||
        {})) {
      const cents = priceList.rateIn(rate, priceList.unitOf(route), unit);
      const prev = perLb.get(categoryId);
      perLb.set(categoryId, prev === undefined ? cents : Math.min(prev,
          cents));
    }
    for (const categoryId of route?.weightCategories || []) {
      if (!perLb.has(categoryId)) perLb.set(categoryId, null);
    }
    // Offered by who takes barrels; the price itself may be hidden
    // (docs/HIDE_BARREL_PRICES.md).
    if (mode === "sea" && Number.isInteger(option.barrelPriceCents)) {
      barrel = true;
      barrelPriced = true;
    } else if (mode === "sea" && option.takesBarrels === true) {
      barrel = true;
    }
  }
  const head = [];
  const tail = [];
  for (const [key, item] of [...items.entries()].sort((a, b) =>
    a[1].label.localeCompare(b[1].label))) {
    head.push({id: `i:${key}`, kind: "item", label: item.label,
      categoryId: item.categoryId, title: clip(item.label, 30),
      description: clip((item.from === null ? "" :
        `${w.from} ${money(item.from, lang)}`) +
        (item.includedLb ? ` (${w.upTo} ${item.includedLb} ${unit} ` +
          `${w.each})` : ""), 300)});
  }
  for (const category of priceList.CATEGORIES) {
    if (!perLb.has(category.id)) continue;
    head.push({id: `lb:${category.id}`, kind: "per_lb",
      label: category[lang === "fr" ? "fr" : "en"], categoryId: category.id,
      title: clip(`${category[lang === "fr" ? "fr" : "en"]} (${unit})`, 30),
      description: perLb.get(category.id) === null ? "" :
        `${w.from} ${money(perLb.get(category.id), lang)}` + per});
  }
  if (barrel) {
    tail.push({id: "barrel", kind: "barrel", label: lang === "fr" ?
      "Baril" : "Barrel", categoryId: "", title: lang === "fr" ? "Baril" :
      "Barrel", description: barrelPriced ? "" : w.quotes});
  }
  // Sea boxes are sold by size (four pictures); a size no business there
  // prices is quoted. Air keeps one "Box" that the business quotes.
  if (mode === "sea") {
    const priced = (size) => options
        .map((o) => o.routes?.sea?.boxPricesCents?.[size])
        .filter((cents) => Number.isInteger(cents) && cents > 0);
    const businesses = new Set(options.map((o) => o.businessId));
    for (const size of priceList.BOX_SIZES) {
      const prices = priced(size.id);
      const label = priceList.BOX_LABELS[size.id][lang === "fr" ? "fr" :
        "en"];
      const price = prices.length === 0 ? w.quotes :
        `${businesses.size > 1 ? `${w.from} ` : ""}` +
        money(Math.min(...prices), lang);
      tail.push({id: `box:${size.id}`, kind: "box_size", boxSize: size.id,
        label, categoryId: "", title: clip(label, 30),
        description: clip(`${size[lang === "fr" ? "exampleFr" :
          "exampleEn"]} · ${price}`, 300)});
    }
  }
  // Boxes (Air) and suitcases are always offered: a business without a
  // price for them sends one (the request waits for its quote).
  for (const ask of ASK_ROWS) {
    if (ask.id === "box" && mode === "sea") continue;
    tail.push({id: `ask:${ask.id}`, kind: "ask", label: ask[lang === "fr" ?
      "fr" : "en"], categoryId: "", title: ask[lang === "fr" ? "fr" : "en"],
    description: w.askHelp});
  }
  return [...head.slice(0, Math.max(0, ITEM_ROWS_MAX - tail.length)),
    ...tail];
}

/**
 * The picture of an ITEMS row: each box size and the barrel (owner
 * 2026-12-07: "the barrel photo is not showing").
 *
 * @param {string} id A row id ("box:small", "barrel", ...).
 * @return {string} The base64 picture, or "".
 */
function rowPicture(id) {
  const value = String(id || "");
  if (value === "barrel") return BOX_SIZE_IMAGES.barrel || "";
  return value.startsWith("box:") ?
    BOX_SIZE_IMAGES[value.slice(4)] || "" : "";
}

/**
 * The ITEMS dropdown's rows: each box size and the barrel carry a picture.
 *
 * @param {object[]} catalog catalogFor's rows.
 * @return {object[]} [{id, title, description, image?, "alt-text"?}].
 */
function itemRows(catalog) {
  return catalog.map((row) => {
    const image = rowPicture(row.id);
    return {id: row.id, title: row.title, description: row.description,
      ...(image ? {image, "alt-text": row.title} : {})};
  });
}

/**
 * A screen's data without pictures (the session keeps the words, not the
 * pictures: they are put back when the screen is shown again).
 *
 * @param {object} data A screen's data.
 * @return {object} Same, items without image / alt-text.
 */
function withoutPictures(data) {
  if (!Array.isArray(data?.items)) return data;
  return {...data, items: data.items.map(({id, title, description}) =>
    ({id, title, description}))};
}

/**
 * @param {object} data A stored screen's data.
 * @return {object} Same, box and barrel rows with their pictures again.
 */
function withPictures(data) {
  if (!Array.isArray(data?.items)) return data;
  return {...data, items: data.items.map((row) => {
    const image = rowPicture(row.id);
    return image ? {...row, image, "alt-text": row.title} : row;
  })};
}

/**
 * Inches as a customer types them: "20x16x14", "20 x 16 x 14", "20*16*14",
 * "20,16,14", "20 16 14", with or without "in" / "po".
 *
 * @param {*} raw What was typed.
 * @return {{blank: boolean, invalid: boolean, dims: ?object}} blank: nothing
 *   typed; invalid: typed but not three sides of 1..120 inches.
 */
function parseDims(raw) {
  const typed = String(raw ?? "").toLowerCase().replace(/["”“″]/g, " ")
      .replace(/(pouces?|inches|inch|in|po)\b/g, " ").trim();
  if (!typed) return {blank: true, invalid: false, dims: null};
  const parts = /[x×*]/.test(typed) ?
    typed.split(/[x×*]/).map((part) => part.trim().replace(",", ".")) :
    typed.split(/[\s,;]+/);
  const number = /^\d+(\.\d+)?$/;
  if (parts.length !== 3 || !parts.every((part) => number.test(part))) {
    return {blank: false, invalid: true, dims: null};
  }
  const dims = priceList.cleanDims({l: Number(parts[0]), w: Number(parts[1]),
    h: Number(parts[2])});
  return dims ? {blank: false, invalid: false, dims} :
    {blank: false, invalid: true, dims: null};
}

/**
 * @param {object} dims {l, w, h}.
 * @param {string} lang "en" | "fr".
 * @return {string} "20 × 16 × 14 in" / "20 × 16 × 14 po".
 */
function dimsText(dims, lang) {
  const side = (n) => String(n).replace(".", lang === "fr" ? "," : ".");
  return `${[dims.l, dims.w, dims.h].map(side).join(" × ")} ` +
    words(lang).inchesUnit;
}

/**
 * How a line reads in the review ("2 × Medium box (20 × 16 × 14 in →
 * Medium)").
 *
 * @param {object} line A line.
 * @param {string} lang "en" | "fr".
 * @return {string} The text.
 */
function lineText(line, lang) {
  const w = words(lang);
  if (line.kind === "per_lb") {
    return `${line.label} · ${line.amount} ` +
      `${line.unit === "kg" ? "kg" : "lb"}`;
  }
  if (line.kind !== "box_size") return `${line.amount} × ${line.label}`;
  const key = lang === "fr" ? "fr" : "en";
  const name = priceList.BOX_LABELS[line.boxSize][key];
  if (!line.dimsIn) return `${line.amount} × ${name}`;
  const size = priceList.BOX_SIZES.find((b) => b.id === line.boxSize)[key];
  return `${line.amount} × ${name} (${dimsText(line.dimsIn, lang)} → ` +
    `${size}${line.boxSize === "xl" ? `, ${w.quotes.toLowerCase()}` : ""})`;
}

/**
 * Where a customer's request photos live: the web's own folder for that
 * business, under this WhatsApp number's uid (the one createRequest uses).
 *
 * @param {string} phone The customer's WhatsApp number.
 * @return {string} "whatsapp:16465550100".
 */
function requestUid(phone) {
  return `whatsapp:${String(phone || "").replace(/\D/g, "")}`;
}

/**
 * The customer's lines as one business prices them: its own item with the
 * same name, else "ask me".
 *
 * @param {object[]} lines [{kind, label, categoryId, amount}] + other text.
 * @param {?object} route The business's route.
 * @param {string} other "Something else" text.
 * @param {string[]} [photoPaths] The request photo paths (all go on the
 *   first box size, else the first piece: a path may appear once in a
 *   request).
 * @return {object[]} Pieces for priceBasket / submitPackageRequest.
 */
function piecesFor(lines, route, other, photoPaths = []) {
  const pieces = [];
  let photosLeft = photoPaths.length > 0;
  for (const line of lines) {
    if (line.kind === "item") {
      const match = (route?.items || []).find((item) =>
        item.categoryId === line.categoryId &&
        item.label.toLowerCase() === line.label.toLowerCase());
      pieces.push({priceItemId: match ? match.id : "i_not_listed",
        quantity: line.amount, label: line.label, kind: "other"});
    } else if (line.kind === "per_lb") {
      // The number typed and the unit it was typed in: each business prices
      // it in its own unit (pricePiece converts), so a pounds customer can
      // compare a kilo business.
      pieces.push({categoryId: line.categoryId, weightLb: line.amount,
        weightUnit: line.unit === "kg" ? "kg" : "lb", kind: "other"});
    } else if (line.kind === "box_size") {
      // Typed inches win over the size picked: the server derives it.
      pieces.push({kind: "box", boxSize: line.boxSize,
        ...(line.dimsIn ? {dimsIn: line.dimsIn} : {}),
        quantity: line.amount,
        ...(photosLeft ? {photoPaths: [...photoPaths]} : {})});
      photosLeft = false;
    } else if (line.kind === "barrel") {
      for (let i = 0; i < line.amount; i++) pieces.push({kind: "barrel"});
    } else if (line.kind === "ask") {
      for (let i = 0; i < line.amount; i++) {
        pieces.push({kind: "box", description: line.label});
      }
    }
  }
  const text = String(other || "").trim();
  if (text) pieces.push({kind: "box", description: text.slice(0, 120)});
  // No box size (Air: Box, Suitcase, typed text): the photos go on the
  // first piece, so the business always sees them.
  if (photosLeft && pieces.length) {
    pieces[0] = {...pieces[0], photoPaths: [...photoPaths]};
  }
  return pieces;
}

/**
 * The day-and-window choices: the next open days, 2-hour windows.
 *
 * @param {object} args {handoff, locations, todayKey, nowMinutes, lang}.
 * @return {object[]} [{id: "date|from|to|locationId", title, description}].
 */
function whenChoices({handoff, locations, todayKey, nowMinutes, lang}) {
  const rows = [];
  const spots = handoff === "collect" ? [{id: "", label: "",
    hours: null}] : (locations || []);
  const minutes = (hhmm) => {
    const [h, m] = String(hhmm).split(":").map(Number);
    return h * 60 + m;
  };
  const hhmm = (total) => `${String(Math.floor(total / 60)).padStart(2,
      "0")}:${String(total % 60).padStart(2, "0")}`;
  for (let i = 0; i < DAYS_AHEAD && rows.length < MAX_OPTIONS; i++) {
    const key = priceList.addDays(todayKey, i);
    for (const spot of spots) {
      const day = handoff === "collect" ? {open: true, ...PICKUP_DAY} :
        spot.hours?.[priceList.weekdayOf(key)];
      if (!day || day.open !== true) continue;
      const open = minutes(day.from);
      const close = minutes(day.to);
      for (let start = open; start + 30 <= close; start += 120) {
        const end = Math.min(start + 120, close);
        if (i === 0 && start <= nowMinutes) continue;
        const where = spots.length > 1 ? `${clip(spot.label, 40)} · ` : "";
        rows.push({id: `${key}|${hhmm(start)}|${hhmm(end)}|${spot.id}`,
          title: clip(`${dayText(key, lang)}, ${clock(hhmm(start), lang)}` +
            `–${clock(hhmm(end), lang)}`, 30),
          description: where ? where.slice(0, -3) : ""});
        if (rows.length >= MAX_OPTIONS) break;
      }
    }
  }
  return rows;
}

/**
 * The name of each piece piecesFor() makes, in the same order, so a
 * comparison row can say which pieces are priced and which wait for the
 * business's price (owner 2026-12-12: "$100 + 1 to quote" was vague).
 *
 * @param {object[]} lines The session's lines.
 * @param {string} other The typed "something else".
 * @return {string[]} One name per piece.
 */
function pieceNames(lines, other) {
  const names = [];
  for (const line of lines || []) {
    const label = String(line.label || "").trim();
    if (line.kind === "barrel" || line.kind === "ask") {
      for (let i = 0; i < line.amount; i++) names.push(label);
    } else if (line.kind === "item" || line.kind === "box_size") {
      names.push(line.amount > 1 ? `${line.amount} × ${label}` : label);
    } else if (line.kind === "per_lb") {
      names.push(label);
    }
  }
  const text = String(other || "").trim();
  if (text) names.push(text.slice(0, 40));
  return names;
}

/**
 * "Barrel $100" for the priced pieces and "Box, Suitcase" for the ones
 * waiting, with repeats counted ("Barrel ×2 $200").
 *
 * @param {object} basket priceList.priceBasket() result.
 * @param {string[]} names pieceNames() for the same pieces.
 * @param {string} lang "en" | "fr".
 * @return {{priced: string, waiting: string}} Both may be empty.
 */
function basketBreakdown(basket, names, lang) {
  const priced = new Map();
  const waiting = new Map();
  (basket.pieces || []).forEach((row, index) => {
    const name = names[index] || "";
    if (!name) return;
    if (Number.isInteger(row.estimateCents)) {
      const was = priced.get(name) || {count: 0, cents: 0};
      priced.set(name, {count: was.count + 1,
        cents: was.cents + row.estimateCents});
    } else {
      waiting.set(name, (waiting.get(name) || 0) + 1);
    }
  });
  const times = (count) => count > 1 ? ` ×${count}` : "";
  return {
    priced: [...priced.entries()].map(([name, v]) =>
      `${name}${times(v.count)} ${money(v.cents, lang)}`).join(", "),
    waiting: [...waiting.entries()].map(([name, count]) =>
      `${name}${times(count)}`).join(", "),
  };
}

/**
 * What one comparison row says.
 *
 * @param {object} args {option, basket, mode, quote, lang, names}.
 * @return {string} The description line.
 */
function rowDescription({option, basket, mode, quote, lang, names = []}) {
  const w = words(lang);
  const parts = [];
  if (basket.allPriced) {
    parts.push(`${basket.weighsAtCounter ? `${w.about} ` : ""}` +
      money(basket.totalCents, lang));
  } else {
    const split = basketBreakdown(basket, names, lang);
    if (split.priced) parts.push(`${w.priced}: ${split.priced}`);
    parts.push(split.waiting ? `${w.waitingPrice}: ${split.waiting}` :
      `${basket.unpricedCount} ${w.toQuote}`);
  }
  if (quote && quote.priced) {
    parts.push(`${w.pickupFee} ${money(quote.feeCents, lang)}`);
  }
  const departure = option.departures?.[mode];
  if (departure?.source === "unconfirmed") {
    parts.push(w.notConfirmed);
  } else if (departure?.dateKey) {
    parts.push(`${mode === "air" ? w.nextFlight : w.nextBox}: ` +
      `${departure.approximate ? `${w.around} ` : ""}` +
      dayText(departure.dateKey, lang));
  }
  if (Number.isFinite(option.rating) && option.reviewCount > 0) {
    parts.push(`★ ${option.rating} (${option.reviewCount} ${w.reviews})`);
  }
  if (option.coversLoss) parts.push(w.paysBack);
  return clip(parts.join(" · "), 300);
}

/**
 * Builds the label data a screen needs in the session's language.
 *
 * @param {string} screen The screen id.
 * @param {string} lang "en" | "fr".
 * @return {object} l_* fields.
 */
function labels(screen, lang) {
  const w = words(lang);
  switch (screen) {
    case "WHERE":
      return {l_title: w.whereTitle, l_country: w.country, l_mode: w.mode,
        l_next: w.next};
    case "ITEMS": {
      const out = {l_title: w.itemsTitle, l_intro: w.itemsIntro,
        l_other: w.other, l_other_help: w.otherHelp, l_next: w.next};
      for (let n = 1; n <= SLOTS; n++) out[`l_item_${n}`] = `${w.item} ${n}`;
      return out;
    }
    case "AMOUNTS":
      return {l_title: w.amountsTitle, l_intro: w.amountsIntro,
        l_next: w.next};
    case "BOXES": {
      const out = {l_title: w.boxesTitle, l_intro: w.boxesIntro,
        l_photos: w.photosLabel, d_photos: w.photosHelp, l_next: w.next};
      for (let n = 1; n <= SLOTS; n++) {
        out[`show_dims_${n}`] = false;
        out[`l_dims_${n}`] = w.item;
        out[`h_dims_${n}`] = w.dimsHelp;
        out[`e_dims_${n}`] = "";
      }
      return out;
    }
    case "HOW":
      return {l_title: w.howTitle, l_how: w.how, l_address: w.address,
        l_address_help: w.addressHelp, l_next: w.next};
    case "LAAWOL": {
      const l = LAAWOL_WORDS[lang === "fr" ? "fr" : "en"];
      return {l_title: l.title, l_choice: l.choice, l_priority: l.priority,
        l_ready: l.ready, l_next: w.next};
    }
    case "PICK":
      return {l_title: w.pickTitle, l_intro: w.pickIntro,
        l_business: w.business, l_businesses: w.pickBusinesses,
        l_tick: w.pickTick, l_next: w.next, single: true, multi: false};
    case "WHEN":
      return {l_title: w.whenTitle, l_when: w.when, l_next: w.next};
    case "PEOPLE":
      return {l_title: w.peopleTitle, l_sender: w.senderName,
        l_receiver: w.receiverName, l_phone: w.receiverPhone,
        l_phone_help: w.phoneHelp, l_next: w.next};
    case "REVIEW":
      return {l_title: w.reviewTitle, l_pay: w.pay, l_next: w.send,
        show_pay: true};
    case "WAITLIST":
      return {l_title: w.waitTitle, l_intro: w.waitIntro,
        l_country: w.waitCountry, l_other: w.waitOther,
        l_other_help: w.waitOtherHelp, l_kind: w.waitKind,
        l_next: w.waitNext};
    default:
      return {};
  }
}

/**
 * The unit the weight questions and prices are said in. On a business's own
 * link (one business), that business's price list unit; when several
 * businesses are compared the customer types pounds as before and each
 * business converts to its own unit (docs/SHIPPING_SIMPLE_HOME.md K4).
 *
 * @param {boolean} single Whether the customer came through one business.
 * @param {object[]} options The country's options.
 * @return {string} "lb" | "kg".
 */
function flowWeightUnit(single, options) {
  if (!single) return "lb";
  const kilos = options.some((o) => ["sea", "air"].some((mode) =>
    priceList.unitOf(o.routes?.[mode]) === "kg"));
  return kilos ? "kg" : "lb";
}

/**
 * What a refused ask says (docs/ASK_BUSINESSES.md §9). The Flow's last
 * screen cannot route back, so every refusal is shown there.
 *
 * @param {object} error What createAsk threw (an HttpsError: details.reason
 *   and details.reasons[]).
 * @param {object} w The words.
 * @return {string} The sentence.
 */
function askRefusalText(error, w) {
  const details = error?.details || {};
  const codes = [details.reason, ...(Array.isArray(details.reasons) ?
    details.reasons : [])].map((c) => String(c || ""));
  const code = codes.find(Boolean) || "";
  if (code === "ask_open") return w.errAskOpen;
  if (code === "ask_too_few") return w.errAskFew;
  if (code === "ask_nobody") return w.errNobody;
  if (code === "pickup_out_of_area") return w.errNoPickup;
  if (code === "ask_too_many") return w.errAskMany;
  if (code === "ask_unavailable" || code === "handling_off" ||
      code === "handling_invalid") {
    return w.errAskOff;
  }
  if (code === "rate_limited") return w.errBusy;
  if (code.startsWith("receiver_phone")) return w.errPhone;
  if (code.startsWith("sender_") || code.startsWith("receiver_")) {
    return w.errNames;
  }
  if (code === "pickup_address_required") return w.errAddress;
  return w.errSend;
}

/**
 * The Flow endpoint's brain.
 *
 * @param {object} deps {
 *   loadSession(token) -> session|null,
 *   saveSession(token, patch),
 *   loadOptions({slug, hasAccount}) -> {business|null, options:
 *     requestOption[], namesHidden (the companies are hidden: merged rows,
 *     one ask to all)}; `hasAccount()`: the writer has an account with us,
 *   hasAccount(phone) -> Promise<boolean>,
 *   handlesEnabled() -> settings|null ("Laawol gets my best price": on,
 *     asks on and the published Flow has the LAAWOL screen),
 *   pickupQuotes(address, businessIds) -> quote[],
 *   createRequest(data, session) -> {code, token, status, totalCents},
 *   askEnabled() -> Promise<boolean> (the gate, appConfig/packageAsks;
 *     absent = off),
 *   createAsk(ask, session) -> {token, count, pricedCount, lowestCents,
 *     skipped} (docs/ASK_BUSINESSES.md §5.2; refusals carry
 *     details.reason),
 *   nowMs() -> number, todayKey(zone) -> "YYYY-MM-DD",
 *   nowMinutes(zone) -> number,
 *   storePhoto(path, buffer, contentType), copyPhoto(from, to),
 *   deletePhoto(path) (Storage; needed for photos only),
 *   downloadMedia(url, {maxBytes}) -> Buffer (default: WhatsApp's CDN)}.
 * @return {{handle: function(object): Promise<object>}}
 */
function createPackageFlow(deps) {
  const screenOut = async (token, session, screen, data) => {
    const full = {...labels(screen, session.lang), ...data};
    await deps.saveSession(token, {[`screens.${screen}`]:
      withoutPictures(full), lastScreen: screen});
    return {screen, data: full};
  };
  const dropPhotos = async (paths) => {
    if (!deps.deletePhoto) return;
    await Promise.all((paths || []).map((path) =>
      Promise.resolve(deps.deletePhoto(path)).catch(() => null)));
  };
  const fail = (session, screen, message) => ({screen, data: {
    ...withPictures(session.screens?.[screen] ||
      labels(screen, session.lang)),
    error_message: message}});

  const countryOptions = (session, all) => all.filter((o) =>
    o.country.id === session.country &&
    (session.mode === "air" ? o.shipsByAir : o.shipsBySea !== false));

  // LAAWOL_HANDLES: the settings when Laawol may take a request (switch on,
  // asks on, the published Flow has the screen), else null.
  const handlesGate = async () => {
    if (typeof deps.handlesEnabled !== "function") return null;
    try {
      return (await deps.handlesEnabled()) || null;
    } catch (error) {
      return null;
    }
  };
  const askGate = async () => {
    if (typeof deps.askEnabled !== "function") return false;
    try {
      return (await deps.askEnabled()) === true;
    } catch (error) {
      return false;
    }
  };
  // The ticked businesses of an ask, in the order they were shown.
  const askOptions = (session, all) => {
    const ids = Array.isArray(session.askBusinessIds) ?
      session.askBusinessIds : [];
    const here = countryOptions(session, all);
    return session.askMode && ids.length >= 2 ?
      ids.map((id) => here.find((o) => o.businessId === id))
          .filter(Boolean) : [];
  };

  async function handle(payload) {
    const action = String(payload?.action || "");
    if (action === "ping") return {data: {status: "active"}};
    if (payload?.data?.error) return {data: {acknowledged: true}};
    const token = String(payload?.flow_token || "");
    const session = token ? await deps.loadSession(token) : null;
    if (!session || Number(session.expiresAtMs || 0) < deps.nowMs()) {
      const lang = session?.lang === "fr" ? "fr" : "en";
      return {screen: "WHERE", data: {...labels("WHERE", lang),
        countries: [{id: "none", title: "—", description: ""}],
        modes: [{id: "sea", title: words(lang).sea, description: ""}],
        error_message: words(lang).errGone}};
    }
    const lang = session.lang === "fr" ? "fr" : "en";
    const w = words(lang);
    if (action === "BACK") {
      const screen = SCREENS.includes(payload.screen) ? payload.screen :
        session.lastScreen || "WHERE";
      return {screen, data: withPictures(session.screens?.[screen] ||
        labels(screen, lang))};
    }
    // Looked up once and kept: the whole form follows one answer.
    const hasAccount = async () => {
      if (typeof session.hasAccount !== "boolean") {
        session.hasAccount = typeof deps.hasAccount === "function" &&
          (await deps.hasAccount(session.phone)) === true;
        await deps.saveSession(token, {hasAccount: session.hasAccount});
      }
      return session.hasAccount;
    };
    const {business, options, namesHidden} = await deps.loadOptions({slug:
      session.slug || "", hasAccount});
    if (action === "INIT") {
      const countries = [...new Map(options.map((o) => [o.country.id,
        o.country.name])).entries()]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([id, name]) => ({id, title: clip(name, 30),
            description: ""}));
      // The last row: a country nobody ships to yet (not on a business's own
      // link, where the list is that business's).
      // Only once the published Flow has the WAITLIST screen
      // (deps.waitlistEnabled): an older Flow cannot open it.
      if (!business && typeof deps.waitlistEnabled === "function" &&
          await deps.waitlistEnabled()) {
        countries.push({id: NOT_LISTED, title: w.notListed,
          description: w.notListedHelp});
      }
      if (countries.length === 0) {
        countries.push({id: "none", title: "—", description: ""});
      }
      return screenOut(token, session, "WHERE", {countries,
        modes: [{id: "sea", title: w.sea, description: ""},
          {id: "air", title: w.air, description: ""}]});
    }
    if (action !== "data_exchange") {
      return fail(session, session.lastScreen || "WHERE", w.errSend);
    }
    const data = payload.data || {};
    const screen = String(data.screen || payload.screen || "");

    // Inches per chosen box size (optional) and photos: optional by Sea,
    // required by Air (docs/WHATSAPP_AIR_PHOTOS.md).
    const boxesScreen = (current, boxes) => {
      const air = current.mode === "air";
      const boxData = air ? {l_title: w.airPhotosTitle,
        l_intro: w.airPhotosIntro, l_photos: w.airPhotosLabel,
        d_photos: w.airPhotosHelp} : {};
      for (let n = 1; n <= SLOTS; n++) {
        const line = boxes[n - 1];
        boxData[`show_dims_${n}`] = Boolean(line);
        boxData[`l_dims_${n}`] = line ? clip(line.label, 20) : w.item;
        boxData[`h_dims_${n}`] = w.dimsHelp;
        boxData[`e_dims_${n}`] = "";
      }
      return screenOut(token, current, "BOXES", boxData);
    };

    // Bring it in / pick it up: only the ways a business there offers.
    const howScreen = (current, from = "ITEMS") => {
      const here = countryOptions(current, options);
      const hows = [];
      if (here.some((o) => o.bringIn?.available)) {
        hows.push({id: "bring_in", title: w.bring, description: ""});
      }
      if (here.some((o) => o.collect?.available)) {
        hows.push({id: "collect", title: w.pickup, description: ""});
      }
      if (!hows.length) return fail(current, from, w.noBusinesses);
      return screenOut(token, current, "HOW", {hows});
    };

    if (screen === "WHERE") {
      const country = String(data.country || "");
      const mode = data.mode === "air" ? "air" : "sea";
      if (country === NOT_LISTED && !business) {
        const served = countryWaitlist.servedCountryIds(options);
        const rows = countryWaitlist.africanCountries()
            .filter((c) => !served.has(c.id))
            .map((c) => ({id: c.id, title: clip(
                countryWaitlist.countryNameIn(c.id, lang), 30),
            description: ""}))
            .sort((a, b) => a.title.localeCompare(b.title, lang));
        rows.push({id: OTHER_COUNTRY, title: w.otherCountry,
          description: ""});
        return screenOut(token, session, "WAITLIST", {wl_countries: rows,
          wl_kinds: WAITLIST_KINDS.map((k) => ({id: k.id,
            title: k[lang], description: ""}))});
      }
      const here = options.filter((o) => o.country.id === country);
      if (!here.length) return fail(session, "WHERE", w.noBusinesses);
      if (mode === "air" && !here.some((o) => o.shipsByAir)) {
        return fail(session, "WHERE", w.errAir);
      }
      const byMode = here.filter((o) => mode === "air" ? o.shipsByAir :
        o.shipsBySea !== false);
      if (!byMode.length) return fail(session, "WHERE", w.errSea);
      const weightUnit = flowWeightUnit(Boolean(business), here);
      const catalog = catalogFor(byMode, mode, lang, weightUnit);
      await deps.saveSession(token, {country, mode, catalog, weightUnit,
        countryName: here[0].country.name});
      const items = catalog.length ? itemRows(catalog) :
        [{id: "none", title: w.something, description: w.otherHelp}];
      return screenOut(token, {...session, country, mode}, "ITEMS", {items});
    }

    if (screen === "WAITLIST") {
      const picked = String(data.country || "").trim();
      const entry = picked === OTHER_COUNTRY ?
        countryWaitlist.countryByTypedName(data.other) :
        countryWaitlist.countryById(picked);
      if (!picked) return fail(session, "WAITLIST", w.errWaitCountry);
      if (!entry) return fail(session, "WAITLIST", w.errWaitUnknown);
      const kind = String(data.kind || "").trim();
      if (!WAITLIST_KINDS.some((k) => k.id === kind)) {
        return fail(session, "WAITLIST", w.errWaitKind);
      }
      if (typeof deps.joinWaitlist !== "function") {
        return fail(session, "WAITLIST", w.errSend);
      }
      try {
        await deps.joinWaitlist({countryId: entry.id,
          name: clip(session.profileName || "", 80) || w.defaultName,
          phone: session.phone, fromText: countryWaitlist.DEFAULT_FROM,
          itemKind: kind, lang, consent: true});
      } catch (error) {
        const reason = String(error?.details?.reason || "");
        return fail(session, "WAITLIST", reason === "country_served" ?
          w.errWaitServed : reason === "rate_limited" ? w.errBusy :
            w.errSend);
      }
      await deps.saveSession(token, {waitlistCountry: entry.id,
        doneAtMs: deps.nowMs()});
      return {screen: "SUCCESS", data: {extension_message_response: {
        params: {flow_token: token, waitlist_country: entry.id}}}};
    }

    if (screen === "ITEMS") {
      const catalog = Array.isArray(session.catalog) ? session.catalog : [];
      const picked = [];
      for (let n = 1; n <= SLOTS; n++) {
        const id = String(data[`item_${n}`] || "");
        if (!id || id === "none") continue;
        const row = catalog.find((c) => c.id === id);
        // The same kind twice is one line.
        if (row && !picked.includes(id)) picked.push(id);
      }
      const other = String(data.other || "").trim().slice(0, 120);
      if (!picked.length && !other) return fail(session, "ITEMS", w.errItems);
      // A new choice starts the boxes over (photos staged before go).
      await dropPhotos(session.boxPhotos);
      await deps.saveSession(token, {picked, other, lines: [], boxSlots: [],
        boxPhotos: []});
      if (!picked.length) {
        return session.mode === "air" ?
          boxesScreen({...session, other}, []) :
          howScreen({...session, other});
      }
      const rows = picked.map((id) => catalog.find((c) => c.id === id));
      // The pounds hint only when something is sold by the pound.
      // A session from before kilos has no unit: pounds.
      const kilos = session.weightUnit === "kg";
      const amounts = {l_intro: rows.some((row) => row?.kind === "per_lb") ?
        (kilos ? w.amountsKilos : w.amountsPounds) : w.amountsIntro};
      for (let n = 1; n <= SLOTS; n++) {
        const row = catalog.find((c) => c.id === picked[n - 1]);
        amounts[`show_${n}`] = Boolean(row);
        amounts[`l_qty_${n}`] = row?.kind === "per_lb" ?
          (kilos ? w.kilos : w.pounds) : w.count;
        amounts[`h_qty_${n}`] = row ? clip(row.title, 80) : "";
      }
      return screenOut(token, session, "AMOUNTS", amounts);
    }

    if (screen === "AMOUNTS") {
      const catalog = Array.isArray(session.catalog) ? session.catalog : [];
      const picked = Array.isArray(session.picked) ? session.picked : [];
      const unit = session.weightUnit === "kg" ? "kg" : "lb";
      const lines = [];
      for (let n = 1; n <= picked.length && n <= SLOTS; n++) {
        const row = catalog.find((c) => c.id === picked[n - 1]);
        if (!row) continue;
        const amount = Number(String(data[`qty_${n}`] ?? "")
            .replace(",", "."));
        const ok = row.kind === "per_lb" ?
          amount >= 0.1 && amount <= (unit === "kg" ?
            priceList.LIMIT.WEIGHT_KG : priceList.LIMIT.WEIGHT_LB) :
          Number.isInteger(amount) && amount >= 1 &&
            amount <= priceList.LIMIT.QUANTITY;
        if (!ok) {
          return fail(session, "AMOUNTS",
              unit === "kg" ? w.errQtyKg : w.errQty);
        }
        lines.push({kind: row.kind, label: row.label,
          categoryId: row.categoryId, amount: row.kind === "per_lb" ?
            Math.round(amount * 10) / 10 : amount,
          ...(row.kind === "per_lb" ? {unit} : {}),
          ...(row.kind === "box_size" ? {boxSize: row.boxSize,
            chosenSize: row.boxSize} : {})});
      }
      if (!lines.length && !session.other) {
        return fail(session, "AMOUNTS", w.errQty);
      }
      const boxes = lines.filter((line) => line.kind === "box_size");
      await dropPhotos(session.boxPhotos);
      await deps.saveSession(token, {lines, boxPhotos: [],
        boxSlots: boxes.map((line) => line.chosenSize)});
      if (!boxes.length && session.mode !== "air") {
        return howScreen(session, "AMOUNTS");
      }
      return boxesScreen(session, boxes);
    }

    if (screen === "BOXES") {
      const slots = Array.isArray(session.boxSlots) ? session.boxSlots : [];
      const stored = session.screens?.BOXES || labels("BOXES", lang);
      const typed = {};
      slots.forEach((size, i) => {
        typed[size] = parseDims(data[`dims_${i + 1}`]);
      });
      if (Object.values(typed).some((t) => t.invalid)) {
        const errors = {};
        slots.forEach((size, i) => {
          errors[`e_dims_${i + 1}`] = typed[size].invalid ? w.errDims : "";
        });
        return {screen: "BOXES", data: {...stored, ...errors,
          error_message: w.errDimsTop}};
      }
      const picked = Array.isArray(data.photos) ? data.photos : [];
      if (picked.length > PHOTOS_MAX) {
        return fail(session, "BOXES", w.errPhotoMany);
      }
      if (session.mode === "air" && picked.length === 0) {
        return fail(session, "BOXES", w.errPhotoAir);
      }
      let staged = [];
      if (picked.length) {
        if (!deps.storePhoto) return fail(session, "BOXES", w.errPhoto);
        const results = await Promise.allSettled(picked.map(async (item) => {
          const photo = await media.readPickedPhoto(item, {maxBytes:
            packageRequests.PHOTO_MAX_BYTES, ...(deps.downloadMedia ?
            {download: deps.downloadMedia} : {})});
          const path = `${PHOTO_STAGING_ROOT}/${token}/` +
            `${crypto.randomBytes(15).toString("base64url")}.${photo.ext}`;
          await deps.storePhoto(path, photo.bytes, photo.contentType);
          return path;
        }));
        staged = results.filter((r) => r.status === "fulfilled")
            .map((r) => r.value);
        const failed = results.find((r) => r.status === "rejected");
        if (failed) {
          await dropPhotos(staged);
          return fail(session, "BOXES", failed.reason?.code ===
            "media_too_large" ? w.errPhotoBig : w.errPhoto);
        }
      }
      await dropPhotos(session.boxPhotos);
      // The inches win: the size follows them. Typing again starts over.
      const withBoxes = (session.lines || []).map((line) => {
        if (line.kind !== "box_size") return line;
        const rest = {...line};
        delete rest.dimsIn;
        const dims = typed[line.chosenSize]?.dims;
        return dims ? {...rest, dimsIn: dims, boxSize:
          priceList.boxSizeFor(dims)} : {...rest, boxSize: line.chosenSize};
      });
      await deps.saveSession(token, {lines: withBoxes, boxPhotos: staged});
      return howScreen({...session, lines: withBoxes}, "BOXES");
    }

    // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): Laawol takes
    // it to every company (no PICK, no WHEN); "I compare myself" goes on
    // exactly as after HOW.
    let howData = data;
    let howFrom = "HOW";
    if (screen === "LAAWOL") {
      const handling = laawolAnswer(data);
      if (handling) {
        const gate = await handlesGate();
        if (!gate) return fail(session, "LAAWOL", w.errAskOff);
        const by = laawolHandles().priceByLine({...handling,
          settings: gate, nowMs: deps.nowMs(), lang});
        await deps.saveSession(token, {handling, handlingBy: by.text,
          askMode: false, askAll: true, askBusinessIds: [],
          businessId: ""});
        return screenOut(token, session, "PEOPLE", {sender_name:
          clip(session.profileName || "", 80)});
      }
      await deps.saveSession(token, {handling: null, handlingBy: ""});
      howData = {how: session.handoff, address: session.address};
      howFrom = "LAAWOL";
    }

    if (screen === "HOW" || howFrom === "LAAWOL") {
      const handoff = howData.how === "collect" ? "collect" : "bring_in";
      const address = String(howData.address || "").trim().slice(0, 200);
      if (handoff === "collect" && !address) {
        return fail(session, howFrom, w.errAddress);
      }
      const here = countryOptions(session, options).filter((o) =>
        handoff === "collect" ? o.collect?.available :
          o.bringIn?.available);
      if (!here.length) return fail(session, howFrom, w.noBusinesses);
      // Off a company's own link, once the published Flow has the screen.
      if (howFrom === "HOW" && !business && !session.slug &&
          await handlesGate()) {
        await deps.saveSession(token, {handoff, address, handling: null,
          handlingBy: ""});
        return screenOut(token, session, "LAAWOL", laawolLists(lang));
      }
      if (namesHidden === true) {
        // Nothing to choose: the request goes to every company that can
        // take it. The published Flow has no way from HOW to PEOPLE, so
        // PICK says it, with neither of its two pickers.
        await deps.saveSession(token, {handoff, address, askMode: false,
          askAll: true, askBusinessIds: [], businessId: ""});
        return screenOut(token, session, "PICK", {l_title: w.allTitle,
          l_intro: w.allIntro, single: false, multi: false,
          businesses: [{id: "all", title: "—", description: ""}]});
      }
      const quotes = handoff === "collect" ? await deps.pickupQuotes(address,
          here.map((o) => o.businessId)) : [];
      const quoteOf = (id) => quotes.find((q) => q.businessId === id) ||
        null;
      const rows = here.map((option) => {
        const quote = quoteOf(option.businessId);
        const route = priceList.routeOf({routes: {[option.country.id]:
          option.routes}}, option.country.id, session.mode);
        const basket = priceList.priceBasket(route,
            piecesFor(session.lines || [], route, session.other),
            {barrelPriceCents: option.barrelPriceCents,
              pickupFeeCents: quote?.priced ? quote.feeCents : 0});
        return {option, quote, basket, businessId: option.businessId,
          businessName: option.businessName, allPriced: basket.allPriced &&
            (handoff !== "collect" || Boolean(quote?.priced)),
          unpricedCount: basket.unpricedCount, totalCents: basket.totalCents,
          pricedCents: basket.pricedCents, rating: option.rating,
          reviewCount: option.reviewCount,
          departureKey: option.departures?.[session.mode]?.dateKey || "",
          reachable: handoff !== "collect" || quote?.available !== false};
      }).filter((row) => row.reachable);
      if (!rows.length) return fail(session, howFrom, w.noPickup);
      // Several businesses can be asked at once (docs/ASK_BUSINESSES.md):
      // only with the gate on, off a business's own link, with 2+ rows.
      const askOn = !business && !session.slug && rows.length >= 2 &&
        await askGate();
      await deps.saveSession(token, {handoff, address, askMode: askOn,
        askAll: false, askBusinessIds: []});
      if (business || rows.length === 1) {
        const only = rows[0];
        await deps.saveSession(token, {businessId: only.businessId});
        return screenOut(token, session, "WHEN", {whens: whenChoices({
          handoff, locations: only.option.bringIn?.locations,
          todayKey: deps.todayKey(only.option.timeZone),
          nowMinutes: deps.nowMinutes(only.option.timeZone), lang})});
      }
      const slowOf = (row) => askOn && row.option.ask?.slow === true;
      let ranked = priceList.rankOptions(rows.map((row) => ({...row,
        slow: slowOf(row)})), "best");
      // Slow businesses come last (kept in order), whatever the sort said.
      if (askOn) {
        ranked = [...ranked.filter((row) => !slowOf(row)),
          ...ranked.filter(slowOf)];
      }
      ranked = ranked.slice(0, MAX_BUSINESSES);
      const businesses = ranked.map((row) => {
        const text = rowDescription({option: row.option,
          basket: row.basket, mode: session.mode, quote: row.quote, lang,
          names: pieceNames(session.lines, session.other)});
        return {id: row.businessId, title: clip(row.businessName, 30),
          description: slowOf(row) ? clip(`${w.slowToAnswer} · ${text}`,
              300) : text};
      });
      if (askOn) {
        await deps.saveSession(token, {pickOrder: businesses.map((b) =>
          b.id)});
      }
      return screenOut(token, session, "PICK", {businesses, single: !askOn,
        multi: askOn});
    }

    if (screen === "PICK" && session.askAll === true) {
      return screenOut(token, session, "PEOPLE", {sender_name:
        clip(session.profileName || "", 80)});
    }

    if (screen === "PICK" && session.askMode) {
      const here = countryOptions(session, options);
      const order = Array.isArray(session.pickOrder) ? session.pickOrder : [];
      const many = Array.isArray(data.businesses) ? data.businesses :
        String(data.businesses || "").split(",");
      // A customer still on the Flow version from before tick boxes sends
      // the one business its radio list holds: that is one tick.
      const raw = many.some((id) => String(id).trim()) ? many :
        [data.business];
      const ticked = [...new Set(raw.map((id) => String(id || "").trim())
          .filter(Boolean))]
          .filter((id) => order.includes(id) &&
            here.some((o) => o.businessId === id))
          .sort((a, b) => order.indexOf(a) - order.indexOf(b));
      if (!ticked.length) return fail(session, "PICK", w.errPick);
      if (ticked.length > MAX_BUSINESSES) {
        return fail(session, "PICK", w.errAskMany);
      }
      if (ticked.length === 1) {
        // One business: today's way (its day and time next).
        const only = here.find((o) => o.businessId === ticked[0]);
        await deps.saveSession(token, {businessId: only.businessId,
          askBusinessIds: []});
        return screenOut(token, session, "WHEN", {whens: whenChoices({
          handoff: session.handoff, locations: only.bringIn?.locations,
          todayKey: deps.todayKey(only.timeZone),
          nowMinutes: deps.nowMinutes(only.timeZone), lang})});
      }
      if (!await askGate()) return fail(session, "PICK", w.errAskOff);
      // Two or more: no day and time yet (they come after choosing).
      await deps.saveSession(token, {askBusinessIds: ticked,
        businessId: ""});
      return screenOut(token, session, "PEOPLE", {sender_name:
        clip(session.profileName || "", 80)});
    }

    if (screen === "PICK") {
      const option = countryOptions(session, options)
          .find((o) => o.businessId === String(data.business || ""));
      if (!option) return fail(session, "PICK", w.errPick);
      await deps.saveSession(token, {businessId: option.businessId});
      return screenOut(token, session, "WHEN", {whens: whenChoices({
        handoff: session.handoff, locations: option.bringIn?.locations,
        todayKey: deps.todayKey(option.timeZone),
        nowMinutes: deps.nowMinutes(option.timeZone), lang})});
    }

    if (screen === "WHEN") {
      const [date, from, to, locationId] = String(data.when || "")
          .split("|");
      if (!priceList.dateKeyValid(date) || !from || !to) {
        return fail(session, "WHEN", w.errWhen);
      }
      await deps.saveSession(token, {when: {date, from, to,
        locationId: locationId || ""}});
      return screenOut(token, session, "PEOPLE", {sender_name:
        clip(session.profileName || "", 80)});
    }

    if (screen === "PEOPLE") {
      const sender = String(data.sender_name || "").trim().slice(0, 80);
      const receiver = String(data.receiver_name || "").trim().slice(0, 80);
      const digits = String(data.receiver_phone || "").replace(/[^\d+]/g,
          "");
      const phone = digits.startsWith("+") ? digits :
        (digits.startsWith("00") ? `+${digits.slice(2)}` : `+${digits}`);
      if (!sender || !receiver) return fail(session, "PEOPLE", w.errNames);
      if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        return fail(session, "PEOPLE", w.errPhone);
      }
      const asked = askOptions(session, options);
      const askAll = session.askAll === true;
      if (askAll || (session.askMode && asked.length >= 2)) {
        const lineTexts = (session.lines || []).map((l) => lineText(l,
            lang));
        if (session.other) lineTexts.push(session.other);
        const photoCount = (session.boxPhotos || []).length;
        const summary = [
          ...(askAll ? [] : [askSendLabel(lang),
            asked.map((o) => o.businessName).join(", ")]),
          `${session.countryName || ""} · ${session.mode === "air" ?
            w.air : w.sea}`,
          `${w.items}: ${lineTexts.join(", ")}`,
          ...(photoCount ? [`${w.photos}: ${photoCount}`] : []),
          `${session.handoff === "collect" ? w.pickup : w.bring}` +
            (session.handoff === "collect" ? `: ${session.address}` : ""),
          `${w.from}: ${sender} · ${w.to}: ${receiver} (${phone})`,
        ].join("\n");
        await deps.saveSession(token, {senderName: sender,
          receiverName: receiver, receiverPhone: phone});
        // Laawol's: when the price comes (the weekend line when it waits).
        const handledBy = askAll && session.handling ?
          laawolHandles().priceByLine({...session.handling,
            settings: await handlesGate(), nowMs: deps.nowMs(), lang}).text :
          "";
        return screenOut(token, session, "REVIEW", {summary: clip(summary,
            4000), l_pay: handledBy || (askAll ? w.allPay : w.askPay),
        l_next: askSendLabel(lang, askAll)});
      }
      const option = countryOptions(session, options)
          .find((o) => o.businessId === session.businessId);
      if (!option) return fail(session, "PEOPLE", w.errPick);
      const route = priceList.routeOf({routes: {[option.country.id]:
        option.routes}}, option.country.id, session.mode);
      const basket = priceList.priceBasket(route,
          piecesFor(session.lines || [], route, session.other),
          {barrelPriceCents: option.barrelPriceCents});
      const lineTexts = (session.lines || []).map((l) => lineText(l, lang));
      if (session.other) lineTexts.push(session.other);
      const photoCount = (session.boxPhotos || []).length;
      const when = session.when || {};
      const summary = [
        `${option.businessName} · ${session.countryName || ""} · ` +
          `${session.mode === "air" ? w.air : w.sea}`,
        `${w.items}: ${lineTexts.join(", ")}`,
        ...(photoCount ? [`${w.photos}: ${photoCount}`] : []),
        reviewTotalText(basket, lang,
            pieceNames(session.lines, session.other)),
        `${session.handoff === "collect" ? w.pickup : w.bring}: ` +
          `${priceList.dateKeyValid(when.date) ? dayText(when.date, lang) :
            ""}, ${clock(when.from, lang)}–${clock(when.to, lang)}` +
          (session.handoff === "collect" ? ` · ${session.address}` : ""),
        `${w.from}: ${sender} · ${w.to}: ${receiver} (${phone})`,
      ].join("\n");
      await deps.saveSession(token, {senderName: sender,
        receiverName: receiver, receiverPhone: phone});
      return screenOut(token, session, "REVIEW", {summary: clip(summary,
          4000)});
    }

    const askAll = session.askAll === true;
    if (screen === "REVIEW" && (askAll ||
        askOptions(session, options).length >= 2)) {
      const asked = askAll ? [] : askOptions(session, options);
      // The photos were staged before any business was known: copy them
      // once, into the first asked business's folder; the server copies
      // them into the others (docs/ASK_BUSINESSES.md §5.2).
      const photoBusinessId = askAll ? hiddenBusinesses.PHOTO_FOLDER :
        asked[0].businessId;
      const staged = Array.isArray(session.boxPhotos) ? session.boxPhotos :
        [];
      const photoPaths = staged.map((path) =>
        `${packageRequests.PHOTO_ROOT}/${photoBusinessId}/` +
        `${requestUid(session.phone)}/${path.split("/").pop()}`);
      try {
        for (let i = 0; i < staged.length; i++) {
          await deps.copyPhoto(staged[i], photoPaths[i]);
        }
      } catch (error) {
        return fail(session, "REVIEW", w.errSend);
      }
      const piecesByBusiness = {};
      for (const option of asked) {
        const route = priceList.routeOf({routes: {[option.country.id]:
          option.routes}}, option.country.id, session.mode);
        piecesByBusiness[option.businessId] = piecesFor(session.lines || [],
            route, session.other, photoPaths);
      }
      // One basket for all of them: each item by its name's key, which the
      // server turns into each company's own item.
      const anyRoute = {items: (session.lines || [])
          .filter((line) => line.kind === "item")
          .map((line) => ({id: hiddenBusinesses.itemKey(line.categoryId,
              line.label), categoryId: line.categoryId, label: line.label}))};
      const ask = {
        ask: true,
        ...(askAll ? {askAll: true, pieces: piecesFor(session.lines || [],
            anyRoute, session.other, photoPaths)} : {
              businessIds: asked.map((o) => o.businessId), piecesByBusiness}),
        destinationCountryId: askAll ? session.country :
          asked[0].country.id,
        handoff: session.handoff,
        shipMode: session.mode,
        channel: "whatsapp",
        ...(session.handoff === "collect" ? {pickup: {address:
          session.address}} : {}),
        sender: {name: session.senderName, phoneE164: session.phone},
        receiver: {name: session.receiverName,
          phoneE164: session.receiverPhone},
        photoBusinessId,
        language: lang,
        idempotencyKey: `wa-${token.slice(0, 40)}`,
        ...(askAll && session.handling ? {handling: session.handling} : {}),
      };
      let created = null;
      try {
        created = await deps.createAsk(ask, session);
      } catch (error) {
        return fail(session, "REVIEW", askRefusalText(error, w));
      }
      const deadlineMs = Date.parse(created.handling?.deadline || "");
      await deps.saveSession(token, {askToken: created.token,
        askCount: created.count ?? 0, askAll,
        ...(created.handling ? {askHandled: true,
          askHandledDeadlineMs: Number.isFinite(deadlineMs) ? deadlineMs :
            0} : {}),
        askPricedCount: created.pricedCount || 0,
        askLowestCents: Number.isFinite(created.lowestCents) ?
          created.lowestCents : null, doneAtMs: deps.nowMs()});
      await dropPhotos(staged);
      return {screen: "SUCCESS", data: {extension_message_response: {
        params: {flow_token: token, ask_token: created.token}}}};
    }

    if (screen === "REVIEW") {
      const option = countryOptions(session, options)
          .find((o) => o.businessId === session.businessId);
      if (!option) return fail(session, "REVIEW", w.errPick);
      const route = priceList.routeOf({routes: {[option.country.id]:
        option.routes}}, option.country.id, session.mode);
      const when = session.when || {};
      // Photos move from the staging folder to the web's request photos
      // (the business is known now). Same name on a retry: same file.
      const staged = Array.isArray(session.boxPhotos) ? session.boxPhotos :
        [];
      const photoPaths = staged.map((path) =>
        `${packageRequests.PHOTO_ROOT}/${option.businessId}/` +
        `${requestUid(session.phone)}/${path.split("/").pop()}`);
      try {
        for (let i = 0; i < staged.length; i++) {
          await deps.copyPhoto(staged[i], photoPaths[i]);
        }
      } catch (error) {
        return fail(session, "REVIEW", w.errSend);
      }
      const request = {
        businessId: option.businessId,
        destinationCountryId: option.country.id,
        handoff: session.handoff,
        shipMode: session.mode,
        channel: "whatsapp",
        foundVia: session.slug ? "business" : "laawol",
        ...(session.handoff === "collect" ? {pickup: {address:
          session.address, date: when.date,
        window: `${when.from}-${when.to}`, note: ""}} : {
          locationId: when.locationId || undefined,
          plannedDate: when.date,
          plannedWindow: {from: when.from, to: when.to}}),
        sender: {name: session.senderName, phoneE164: session.phone},
        receiver: {name: session.receiverName,
          phoneE164: session.receiverPhone},
        pieces: piecesFor(session.lines || [], route, session.other,
            photoPaths),
        language: lang,
        idempotencyKey: `wa-${token.slice(0, 40)}`,
      };
      let created = null;
      try {
        created = await deps.createRequest(request, session);
      } catch (error) {
        return fail(session, "REVIEW", w.errSend);
      }
      await deps.saveSession(token, {requestCode: created.code,
        requestToken: created.token, doneAtMs: deps.nowMs()});
      await dropPhotos(staged);
      return {screen: "SUCCESS", data: {extension_message_response: {
        params: {flow_token: token, request_code: created.code,
          request_token: created.token}}}};
    }
    return fail(session, session.lastScreen || "WHERE", w.errSend);
  }
  return {handle};
}

/**
 * The REVIEW screen's price line (docs/PRICE_CLARITY.md): a partial total
 * is never shown as the price; the business prices the rest before
 * anything is due.
 *
 * @param {object} basket priceList.priceBasket() result.
 * @param {string} lang "en" | "fr".
 * @param {string[]} names pieceNames() for the same pieces.
 * @return {string} The price lines.
 */
function reviewTotalText(basket, lang, names = []) {
  const w = words(lang);
  if (basket.allPriced) {
    return `${w.total}: ${basket.weighsAtCounter ? `${w.about} ` : ""}` +
      money(basket.totalCents, lang);
  }
  const split = basketBreakdown(basket, names, lang);
  const waiting = split.waiting ? `${w.waitingPrice}: ${split.waiting}` :
    `${basket.unpricedCount} ${w.toQuote}`;
  if (basket.pricedCents > 0) {
    const known = split.priced ? `${w.priced}: ${split.priced}` :
      `${w.knownSoFar}: ${money(basket.pricedCents, lang)}`;
    return `${known}\n${waiting}\n${w.notFull}`;
  }
  return `${w.total}: ${w.notFull}`;
}

module.exports = {
  reviewTotalText,
  pieceNames,
  FLOW_VERSION,
  FLOW_REVISION,
  SCREENS,
  NOT_LISTED,
  OTHER_COUNTRY,
  WAITLIST_KINDS,
  SESSION_MS,
  OPEN_WORDS,
  flowJson,
  askSendLabel,
  askDoneText,
  handledDoneText,
  laawolLists,
  laawolAnswer,
  LAAWOL_WORDS,
  priceToAcceptText,
  askRefusalText,
  decryptFlowRequest,
  encryptFlowResponse,
  openRequest,
  flowMessageBody,
  catalogFor,
  flowWeightUnit,
  itemRows,
  withPictures,
  parseDims,
  dimsText,
  requestUid,
  PHOTOS_MAX,
  PHOTO_STAGING_ROOT,
  piecesFor,
  whenChoices,
  rowDescription,
  labels,
  words,
  money,
  dayText,
  createPackageFlow,
};
