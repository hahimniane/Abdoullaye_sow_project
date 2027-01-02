"use strict";

/**
 * The WhatsApp templates customers receive about their goods, and the one
 * place that knows each template's name and the order of its variables.
 *
 * WhatsApp only lets a business start a conversation with a template Meta
 * has approved, so this module never composes free text: it fills the
 * approved template's numbered variables. Meta numbers variables in the
 * order they appear in the body, so the order here must follow the
 * approved wording exactly (docs/WHATSAPP_CONTAINER_UPDATES.md carries the
 * full text of each one).
 *
 * Two sets of templates exist; WHATSAPP_TEMPLATE_SET picks one.
 *
 * "bilingual" (the default) - ONE message per update with an English block
 * and then a French block, registered in Meta under language "en":
 *   shipment_received_2lang      - the package is registered.
 *   shipment_departed_2lang      - the container has sailed.
 *   shipment_ready_pickup_2lang  - staff marked it ready for pickup; carries
 *                                  the pickup place, address and phone.
 *   shipment_delivered_2lang     - destination staff handed it over (who
 *                                  collected it, and the day). It has no
 *                                  legacy version: the legacy set sends it
 *                                  too.
 *   package_confirm_2lang        - the sender is asked to confirm what was
 *                                  dropped off (docs/AIR_PACKAGES.md §3):
 *                                  the first photo as the header, the item
 *                                  list and weight, and two quick replies
 *                                  (OK / Something's wrong) instead of the
 *                                  tracking button. No legacy version.
 *   shipment_received_doc_2lang  - the sender's `received` with the package
 *                                  receipt PDF as a DOCUMENT header (the
 *                                  body is shipment_received_2lang's); sent
 *                                  instead of it, and the plain template
 *                                  goes out when this one is not usable yet
 *                                  (docs/WHATSAPP_CONTAINER_UPDATES.md).
 *   shipment_received_photo_2lang - `received` with the first drop-off
 *                                  photo as an IMAGE header, for the sender
 *                                  and the receiver alike, whenever the
 *                                  line has a photo; it goes before the
 *                                  receipt PDF (one header per message),
 *                                  and falls back the same way.
 *   shipment_delivered_photo_2lang - `delivered` with the handover photo
 *                                  as an IMAGE header, for the sender and
 *                                  the receiver alike, whenever the agent
 *                                  took one (the body is
 *                                  shipment_delivered_2lang's variables);
 *                                  the plain template goes out when this
 *                                  one is not usable yet.
 *   (A line with a pickupCode sends shipment_ready_pickup_2lang too: Meta's
 *   classifier rejects any template that carries a "code to show" as an
 *   authentication message, so the pickup number rides in the address
 *   parameter - container_updates.pickupAddressWithCode.)
 *
 * "legacy" - one template per update, in the reader's language (en or fr),
 * kept as the fallback in case Meta rejects the bilingual set:
 *   package_received, container_departed, container_arrived.
 *
 * Every template but the confirmation carries one dynamic URL button,
 * https://customer.laawoldigital.com/t/{{1}}, whose only parameter is the
 * tracking code (TEMPLATE_SHAPE lists the exceptions). The template
 * `container_status_update` is retired.
 *
 * Pure: no Firestore, no network.
 */

const {CONFIRM_PAYLOAD} = require("./package_proof");

const TEMPLATE = Object.freeze({
  // Bilingual (default).
  SHIPMENT_RECEIVED_2LANG: "shipment_received_2lang",
  SHIPMENT_DEPARTED_2LANG: "shipment_departed_2lang",
  SHIPMENT_READY_PICKUP_2LANG: "shipment_ready_pickup_2lang",
  SHIPMENT_DELIVERED_2LANG: "shipment_delivered_2lang",
  PACKAGE_CONFIRM_2LANG: "package_confirm_2lang",
  // The sender's `received` with the package receipt PDF as a DOCUMENT
  // header: the same body as SHIPMENT_RECEIVED_2LANG. Only ever picked by
  // templateMessage's `receiptDocument` flag, never by an update.
  SHIPMENT_RECEIVED_DOC_2LANG: "shipment_received_doc_2lang",
  // The package receipt on its own (the `receipt` update, Send receipt):
  // "Here is your receipt from ... for your package ...", the receipt PDF
  // as a DOCUMENT header. It says nothing about the package having been
  // received: the sender already heard that (owner, 2026-11-23).
  PACKAGE_RECEIPT_DOC_2LANG: "package_receipt_doc_2lang",
  // `received` with the first drop-off photo as an IMAGE header, for the
  // sender and the receiver alike: the same variables as
  // SHIPMENT_RECEIVED_2LANG. Only ever picked by templateMessage's
  // `photoHeader` flag, never by an update.
  SHIPMENT_RECEIVED_PHOTO_2LANG: "shipment_received_photo_2lang",
  // `delivered` with the handover photo as an IMAGE header, for the sender
  // and the receiver alike: the same variables as SHIPMENT_DELIVERED_2LANG.
  // Only ever picked by templateMessage's `photoHeader` flag.
  SHIPMENT_DELIVERED_PHOTO_2LANG: "shipment_delivered_photo_2lang",
  // Legacy, one language per message.
  PACKAGE_RECEIVED: "package_received",
  CONTAINER_DEPARTED: "container_departed",
  CONTAINER_ARRIVED: "container_arrived",
});

const TEMPLATE_SET = Object.freeze({
  BILINGUAL: "bilingual",
  LEGACY: "legacy",
});

const BILINGUAL_TEMPLATES = Object.freeze([
  TEMPLATE.SHIPMENT_RECEIVED_2LANG,
  TEMPLATE.SHIPMENT_DEPARTED_2LANG,
  TEMPLATE.SHIPMENT_READY_PICKUP_2LANG,
  TEMPLATE.SHIPMENT_DELIVERED_2LANG,
  TEMPLATE.PACKAGE_CONFIRM_2LANG,
  TEMPLATE.SHIPMENT_RECEIVED_DOC_2LANG,
  TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG,
  TEMPLATE.SHIPMENT_RECEIVED_PHOTO_2LANG,
  TEMPLATE.SHIPMENT_DELIVERED_PHOTO_2LANG,
]);
const LEGACY_TEMPLATES = Object.freeze([
  TEMPLATE.PACKAGE_RECEIVED,
  TEMPLATE.CONTAINER_DEPARTED,
  TEMPLATE.CONTAINER_ARRIVED,
]);

// The variables a template can carry, by the name the builder fills them
// from. The *_EN / *_FR ones are always in that language, whoever reads.
const VARIABLE = Object.freeze({
  NAME: "name",
  BUSINESS: "business",
  WHAT: "what",
  DESTINATION: "destination",
  BUSINESS_PHONE: "businessPhone",
  TRACKING_CODE: "trackingCode",
  WHAT_EN: "whatEn",
  WHAT_FR: "whatFr",
  DESTINATION_EN: "destinationEn",
  DESTINATION_FR: "destinationFr",
  PICKUP_PLACE_EN: "pickupPlaceEn",
  PICKUP_PLACE_FR: "pickupPlaceFr",
  PICKUP_ADDRESS: "pickupAddress",
  PICKUP_PHONE: "pickupPhone",
  // Delivered at destination: the day ("October 21, 2026" / "21 octobre
  // 2026") and who collected it.
  DELIVERED_ON_EN: "deliveredOnEn",
  DELIVERED_ON_FR: "deliveredOnFr",
  COLLECTED_BY_EN: "collectedByEn",
  COLLECTED_BY_FR: "collectedByFr",
  // Proof on a package (docs/AIR_PACKAGES.md): what is inside and how
  // heavy, the pickup code shown at handover, and the first drop-off photo
  // (a time-limited link; the confirmation's header, never a body text).
  CONTENTS_EN: "contentsEn",
  CONTENTS_FR: "contentsFr",
  WEIGHT_EN: "weightEn",
  WEIGHT_FR: "weightFr",
  PICKUP_CODE: "pickupCode",
  PHOTO_LINK: "photoLink",
  // Package requests (docs/PACKAGE_REQUESTS.md §7 "WhatsApp templates").
  TOTAL_EN: "totalEn",
  TOTAL_FR: "totalFr",
  PIECES_EN: "piecesEn",
  PIECES_FR: "piecesFr",
  HOURS_EN: "hoursEn",
  HOURS_FR: "hoursFr",
  REQUEST_CODE: "requestCode",
  TOKEN: "token",
  // Guinea -> USA (docs/GUINEA_TO_USA.md §7): who in the USA asked for the
  // package, and the business's drop-off office in the start country.
  ASKED_BY: "askedBy",
  DROPOFF_ADDRESS: "dropoffAddress",
  DROPOFF_PHONE: "dropoffPhone",
  // "Ask for a photo": the asked pieces' titles + the staff note.
  PHOTO_ASK_EN: "photoAskEn",
  PHOTO_ASK_FR: "photoAskFr",
  // Asking several businesses (docs/ASK_BUSINESSES.md §7): "2 prices are
  // ready", how many answered, the lowest price, when the prices end, and a
  // business's question.
  PRICES_EN: "pricesEn",
  PRICES_FR: "pricesFr",
  COUNT_EN: "countEn",
  COUNT_FR: "countFr",
  LOWEST_EN: "lowestEn",
  LOWEST_FR: "lowestFr",
  ENDS_EN: "endsEn",
  ENDS_FR: "endsFr",
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.10): the one
  // price, and when it will come.
  PRICE_EN: "priceEn",
  PRICE_FR: "priceFr",
  TIME_EN: "timeEn",
  TIME_FR: "timeFr",
  QUESTION: "question",
  // The French half of a question about one item (the same words as
  // QUESTION for a question a business typed itself).
  QUESTION_FR: "questionFr",
  // The French half's company, when its words differ ("Une entreprise").
  BUSINESS_FR: "businessFr",
  // Parked cars (docs/PARKING_WHATSAPP.md): the car ("2014 Toyota
  // Corolla"), the day it was parked, its daily rate, a payment's amount,
  // what has been paid in all, the balance sentence ("Balance owed: $45.00"
  // / "Paid in full") and the list of a customer's cars. The document
  // header's link and file name ride on DOCUMENT_LINK / DOCUMENT_FILENAME.
  CAR_EN: "carEn",
  CAR_FR: "carFr",
  CARS_EN: "carsEn",
  CARS_FR: "carsFr",
  PARKED_ON_EN: "parkedOnEn",
  PARKED_ON_FR: "parkedOnFr",
  RATE_EN: "rateEn",
  RATE_FR: "rateFr",
  AMOUNT_EN: "amountEn",
  AMOUNT_FR: "amountFr",
  PAID_TOTAL_EN: "paidTotalEn",
  PAID_TOTAL_FR: "paidTotalFr",
  BALANCE_EN: "balanceEn",
  BALANCE_FR: "balanceFr",
  // Monthly parking invoices (docs/PARKING_INVOICES.md): the month
  // ("October 2026" / "octobre 2026"), the balance due as money ("$45.00" /
  // "45,00 $") and the owner's "how to pay" text.
  MONTH_EN: "monthEn",
  MONTH_FR: "monthFr",
  DUE_EN: "dueEn",
  DUE_FR: "dueFr",
  PAYMENT_INSTRUCTIONS: "paymentInstructions",
  // A parked car that left (docs/PARKING_LEFT_WHATSAPP.md): the day it left
  // ("Nov 9, 2026" / "9 nov. 2026"), how long it stayed ("12 days" /
  // "12 jours") and the closing line - what is owed and how to pay, or
  // "Paid in full. Thank you!".
  LEFT_ON_EN: "leftOnEn",
  LEFT_ON_FR: "leftOnFr",
  DAYS_EN: "daysEn",
  DAYS_FR: "daysFr",
  CLOSING_EN: "closingEn",
  CLOSING_FR: "closingFr",
  DOCUMENT_LINK: "documentLink",
  DOCUMENT_FILENAME: "documentFilename",
});

// A variable that is always written in one language, whatever the template
// or the reader.
const VARIABLE_LANGUAGE = Object.freeze({
  [VARIABLE.WHAT_EN]: "en",
  [VARIABLE.WHAT_FR]: "fr",
  [VARIABLE.DESTINATION_EN]: "en",
  [VARIABLE.DESTINATION_FR]: "fr",
  [VARIABLE.PICKUP_PLACE_EN]: "en",
  [VARIABLE.PICKUP_PLACE_FR]: "fr",
  [VARIABLE.DELIVERED_ON_EN]: "en",
  [VARIABLE.DELIVERED_ON_FR]: "fr",
  [VARIABLE.COLLECTED_BY_EN]: "en",
  [VARIABLE.COLLECTED_BY_FR]: "fr",
  [VARIABLE.CONTENTS_EN]: "en",
  [VARIABLE.CONTENTS_FR]: "fr",
  [VARIABLE.WEIGHT_EN]: "en",
  [VARIABLE.WEIGHT_FR]: "fr",
  [VARIABLE.TOTAL_EN]: "en",
  [VARIABLE.TOTAL_FR]: "fr",
  [VARIABLE.PIECES_EN]: "en",
  [VARIABLE.PIECES_FR]: "fr",
  [VARIABLE.HOURS_EN]: "en",
  [VARIABLE.HOURS_FR]: "fr",
  [VARIABLE.PRICES_EN]: "en",
  [VARIABLE.PRICES_FR]: "fr",
  [VARIABLE.COUNT_EN]: "en",
  [VARIABLE.COUNT_FR]: "fr",
  [VARIABLE.LOWEST_EN]: "en",
  [VARIABLE.LOWEST_FR]: "fr",
  [VARIABLE.ENDS_EN]: "en",
  [VARIABLE.ENDS_FR]: "fr",
  [VARIABLE.PRICE_EN]: "en",
  [VARIABLE.PRICE_FR]: "fr",
  [VARIABLE.TIME_EN]: "en",
  [VARIABLE.TIME_FR]: "fr",
  [VARIABLE.CAR_EN]: "en",
  [VARIABLE.CAR_FR]: "fr",
  [VARIABLE.CARS_EN]: "en",
  [VARIABLE.CARS_FR]: "fr",
  [VARIABLE.PARKED_ON_EN]: "en",
  [VARIABLE.PARKED_ON_FR]: "fr",
  [VARIABLE.RATE_EN]: "en",
  [VARIABLE.RATE_FR]: "fr",
  [VARIABLE.AMOUNT_EN]: "en",
  [VARIABLE.AMOUNT_FR]: "fr",
  [VARIABLE.PAID_TOTAL_EN]: "en",
  [VARIABLE.PAID_TOTAL_FR]: "fr",
  [VARIABLE.BALANCE_EN]: "en",
  [VARIABLE.BALANCE_FR]: "fr",
  [VARIABLE.MONTH_EN]: "en",
  [VARIABLE.MONTH_FR]: "fr",
  [VARIABLE.DUE_EN]: "en",
  [VARIABLE.DUE_FR]: "fr",
  [VARIABLE.LEFT_ON_EN]: "en",
  [VARIABLE.LEFT_ON_FR]: "fr",
  [VARIABLE.DAYS_EN]: "en",
  [VARIABLE.DAYS_FR]: "fr",
  [VARIABLE.CLOSING_EN]: "en",
  [VARIABLE.CLOSING_FR]: "fr",
});

// {{1}}, {{2}}, ... in the order the approved body uses them.
const TEMPLATE_VARIABLES = Object.freeze({
  [TEMPLATE.SHIPMENT_RECEIVED_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.WHAT_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.BUSINESS, VARIABLE.WHAT_FR, VARIABLE.DESTINATION_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  // Exactly shipment_received_2lang's body; the receipt rides as a header.
  [TEMPLATE.SHIPMENT_RECEIVED_DOC_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.WHAT_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.BUSINESS, VARIABLE.WHAT_FR, VARIABLE.DESTINATION_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  // 1 name, 2 business, 3 tracking code, 4 business, 5 tracking code; the
  // receipt PDF is the header.
  [TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.TRACKING_CODE,
    VARIABLE.BUSINESS, VARIABLE.TRACKING_CODE,
  ]),
  // The same variables as shipment_received_2lang; the photo is the header.
  [TEMPLATE.SHIPMENT_RECEIVED_PHOTO_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.WHAT_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.BUSINESS, VARIABLE.WHAT_FR, VARIABLE.DESTINATION_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.SHIPMENT_DEPARTED_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.WHAT_EN, VARIABLE.BUSINESS, VARIABLE.DESTINATION_EN,
    VARIABLE.WHAT_FR, VARIABLE.BUSINESS, VARIABLE.DESTINATION_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.SHIPMENT_READY_PICKUP_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.WHAT_EN, VARIABLE.BUSINESS, VARIABLE.PICKUP_PLACE_EN,
    VARIABLE.WHAT_FR, VARIABLE.BUSINESS, VARIABLE.PICKUP_PLACE_FR,
    VARIABLE.PICKUP_ADDRESS, VARIABLE.PICKUP_PHONE, VARIABLE.TRACKING_CODE,
  ]),
  // 1 name, 2 business, 3 contents EN, 4 weight EN, 5 business,
  // 6 contents FR, 7 weight FR, 8 tracking code.
  [TEMPLATE.PACKAGE_CONFIRM_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.CONTENTS_EN, VARIABLE.WEIGHT_EN,
    VARIABLE.BUSINESS, VARIABLE.CONTENTS_FR, VARIABLE.WEIGHT_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.SHIPMENT_DELIVERED_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.WHAT_EN, VARIABLE.DELIVERED_ON_EN,
    VARIABLE.COLLECTED_BY_EN,
    VARIABLE.BUSINESS, VARIABLE.WHAT_FR, VARIABLE.DELIVERED_ON_FR,
    VARIABLE.COLLECTED_BY_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  // The same variables as shipment_delivered_2lang; the photo is the header.
  [TEMPLATE.SHIPMENT_DELIVERED_PHOTO_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.WHAT_EN, VARIABLE.DELIVERED_ON_EN,
    VARIABLE.COLLECTED_BY_EN,
    VARIABLE.BUSINESS, VARIABLE.WHAT_FR, VARIABLE.DELIVERED_ON_FR,
    VARIABLE.COLLECTED_BY_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.PACKAGE_RECEIVED]: Object.freeze([
    VARIABLE.NAME, VARIABLE.BUSINESS, VARIABLE.WHAT, VARIABLE.DESTINATION,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.CONTAINER_DEPARTED]: Object.freeze([
    VARIABLE.NAME, VARIABLE.WHAT, VARIABLE.BUSINESS, VARIABLE.DESTINATION,
    VARIABLE.TRACKING_CODE,
  ]),
  [TEMPLATE.CONTAINER_ARRIVED]: Object.freeze([
    VARIABLE.NAME, VARIABLE.WHAT, VARIABLE.BUSINESS, VARIABLE.DESTINATION,
    VARIABLE.BUSINESS_PHONE, VARIABLE.TRACKING_CODE,
  ]),
});

// The update a row is about -> its template, in the default (bilingual)
// set. `arrived` now means ready for pickup: staff mark it when the goods
// can be collected. The carrier's "at the port" is not ready for pickup,
// so it has no bilingual message (see messageUpdateFor in
// container_updates.js); an old `at_port` row sends nothing.
const TEMPLATE_BY_UPDATE = Object.freeze({
  received: TEMPLATE.SHIPMENT_RECEIVED_2LANG,
  // The sender's `received`, when the business asks senders to confirm.
  confirm: TEMPLATE.PACKAGE_CONFIRM_2LANG,
  shipped: TEMPLATE.SHIPMENT_DEPARTED_2LANG,
  // The pickup number, when the line has one, rides in the address line.
  arrived: TEMPLATE.SHIPMENT_READY_PICKUP_2LANG,
  delivered: TEMPLATE.SHIPMENT_DELIVERED_2LANG,
  // The sender's package receipt on its own (docs/PACKAGE_RECEIPT_SEND.md):
  // a receipt-only body with the receipt PDF as the document header.
  receipt: TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG,
});

// The fallback set. `at_port` is a legacy row written before the two
// arrival moments shared one message; it reads as the arrival.
const LEGACY_TEMPLATE_BY_UPDATE = Object.freeze({
  received: TEMPLATE.PACKAGE_RECEIVED,
  shipped: TEMPLATE.CONTAINER_DEPARTED,
  at_port: TEMPLATE.CONTAINER_ARRIVED,
  arrived: TEMPLATE.CONTAINER_ARRIVED,
  // No legacy version exists: the delivered message is always the bilingual
  // one, whichever set is switched on. The same for the confirmation.
  delivered: TEMPLATE.SHIPMENT_DELIVERED_2LANG,
  confirm: TEMPLATE.PACKAGE_CONFIRM_2LANG,
  // Likewise bilingual-only: the receipt message has no legacy version.
  receipt: TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG,
});

// What a template carries besides its body. Every template has the
// tracking URL button unless listed here: the confirmation has the first
// drop-off photo as an image header and two quick replies, whose payloads
// (package_proof.CONFIRM_PAYLOAD) come back in the customer's button reply.
const TEMPLATE_SHAPE = Object.freeze({
  [TEMPLATE.PACKAGE_CONFIRM_2LANG]: Object.freeze({
    header: "image", buttons: "quick_reply",
  }),
  // The package receipt PDF (a 30-day signed link plus a file name) and the
  // tracking button.
  [TEMPLATE.SHIPMENT_RECEIVED_DOC_2LANG]: Object.freeze({
    header: "document", buttons: "url", documentName: "Receipt.pdf",
  }),
  // The same header and button, under the receipt-only body.
  [TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG]: Object.freeze({
    header: "document", buttons: "url", documentName: "Receipt.pdf",
  }),
  // The first drop-off photo (a 30-day signed link) and the tracking button.
  [TEMPLATE.SHIPMENT_RECEIVED_PHOTO_2LANG]: Object.freeze({
    header: "image", buttons: "url",
  }),
  // The handover photo (a 30-day signed link) and the tracking button.
  [TEMPLATE.SHIPMENT_DELIVERED_PHOTO_2LANG]: Object.freeze({
    header: "image", buttons: "url",
  }),
});
const QUICK_REPLY_PAYLOADS = Object.freeze(
    [CONFIRM_PAYLOAD.OK, CONFIRM_PAYLOAD.PROBLEM]);

// Legacy templates exist in each reader's language; the bilingual ones are
// registered once, under "en".
const TEMPLATE_LANGUAGES = Object.freeze(["en", "fr"]);
const BILINGUAL_TEMPLATE_LANGUAGE = "en";

// What a variable reads as when the record has nothing for it. WhatsApp
// refuses an empty parameter, so each one has words that still read right
// inside the approved sentence: `en`/`fr` for the legacy templates (and the
// fixed-language variables), `both` for a shared variable in a bilingual
// template ("Hello / Bonjour {{1}}").
const FALLBACK = Object.freeze({
  // "Hello there," / "Bonjour à vous," / "Hello / Bonjour Client"
  [VARIABLE.NAME]: {en: "there", fr: "à vous", both: "Client"},
  [VARIABLE.BUSINESS]: {en: "Laawol", fr: "Laawol", both: "Laawol"},
  [VARIABLE.BUSINESS_FR]: {en: "Laawol", fr: "Laawol", both: "Laawol"},
  [VARIABLE.WHAT]: {en: "goods", fr: "marchandises"},
  [VARIABLE.WHAT_EN]: {en: "goods"},
  [VARIABLE.WHAT_FR]: {fr: "marchandises"},
  // "going to its destination country" / "à destination de son pays de
  // destination" - only for a box that has no destination yet.
  [VARIABLE.DESTINATION]: {
    en: "its destination country",
    fr: "son pays de destination",
  },
  [VARIABLE.DESTINATION_EN]: {en: "its destination country"},
  [VARIABLE.DESTINATION_FR]: {fr: "son pays de destination"},
  // "ready for pickup in the destination country" / "prêt à être récupéré
  // à destination".
  [VARIABLE.PICKUP_PLACE_EN]: {en: "the destination country"},
  [VARIABLE.PICKUP_PLACE_FR]: {fr: "destination"},
  // "Pickup address / Adresse : —"
  [VARIABLE.PICKUP_ADDRESS]: {en: "—", fr: "—", both: "—"},
  [VARIABLE.PICKUP_PHONE]: {en: "—", fr: "—", both: "—"},
  // "delivered your shipment of 3 barrels on the day it was collected" -
  // never reached in practice: a delivered line always has its day.
  [VARIABLE.DELIVERED_ON_EN]: {en: "the day it was collected"},
  [VARIABLE.DELIVERED_ON_FR]: {fr: "le jour de son retrait"},
  // "It was collected by the receiver." - a line that names nobody.
  [VARIABLE.COLLECTED_BY_EN]: {en: "the receiver"},
  [VARIABLE.COLLECTED_BY_FR]: {fr: "le destinataire"},
  // "received your package: your package (—)" - the builder already falls
  // back to the line's description, so these are the last resort.
  [VARIABLE.CONTENTS_EN]: {en: "your package"},
  [VARIABLE.CONTENTS_FR]: {fr: "votre colis"},
  [VARIABLE.WEIGHT_EN]: {en: "—"},
  [VARIABLE.WEIGHT_FR]: {fr: "—"},
  // Only sent for a line that has a code; never reached.
  [VARIABLE.PICKUP_CODE]: {en: "—", fr: "—", both: "—"},
  // "you can reach them on the number on your receipt" / "vous pouvez la
  // joindre au numéro indiqué sur votre reçu" - the French body reads
  // "joindre au {{5}}", so the fallback starts after "au".
  [VARIABLE.BUSINESS_PHONE]: {
    en: "the number on your receipt",
    fr: "numéro indiqué sur votre reçu",
    // The parking messages print the phone on a line of its own.
    both: "—",
  },
  [VARIABLE.TRACKING_CODE]: {en: "-", fr: "-", both: "-"},
  // "your estimate of to be confirmed" never reads; a request always has a
  // total when its estimate is sent. These keep a blank from being refused.
  [VARIABLE.TOTAL_EN]: {en: "to be confirmed"},
  [VARIABLE.TOTAL_FR]: {fr: "à confirmer"},
  [VARIABLE.PIECES_EN]: {en: "your goods"},
  [VARIABLE.PIECES_FR]: {fr: "vos colis"},
  [VARIABLE.HOURS_EN]: {en: "during opening hours"},
  [VARIABLE.HOURS_FR]: {fr: "aux heures d'ouverture"},
  [VARIABLE.REQUEST_CODE]: {en: "-", fr: "-", both: "-"},
  [VARIABLE.TOKEN]: {en: "-", fr: "-", both: "-"},
  // "your family in the USA asked ..." - a request always names its
  // receiver; the office always has an address once the route is on.
  [VARIABLE.ASKED_BY]: {en: "Your family in the USA",
    fr: "Votre famille aux USA", both: "Your family / Votre famille"},
  [VARIABLE.DROPOFF_ADDRESS]: {en: "—", fr: "—", both: "—"},
  [VARIABLE.DROPOFF_PHONE]: {en: "—", fr: "—", both: "—"},
  [VARIABLE.PHOTO_ASK_EN]: {en: "your package"},
  [VARIABLE.PHOTO_ASK_FR]: {fr: "votre colis"},
  // Never reached in practice: an ask message always has them. These keep a
  // blank from being refused.
  [VARIABLE.PRICES_EN]: {en: "Your prices are ready"},
  [VARIABLE.PRICES_FR]: {fr: "Vos prix sont prêts"},
  [VARIABLE.COUNT_EN]: {en: "the businesses"},
  [VARIABLE.COUNT_FR]: {fr: "les entreprises"},
  [VARIABLE.LOWEST_EN]: {en: "see the link"},
  [VARIABLE.LOWEST_FR]: {fr: "voir le lien"},
  [VARIABLE.ENDS_EN]: {en: "soon"},
  [VARIABLE.ENDS_FR]: {fr: "bientôt"},
  [VARIABLE.PRICE_EN]: {en: "see the link"},
  [VARIABLE.PRICE_FR]: {fr: "voir le lien"},
  [VARIABLE.TIME_EN]: {en: "soon"},
  [VARIABLE.TIME_FR]: {fr: "bientôt"},
  [VARIABLE.QUESTION]: {en: "a question", fr: "une question",
    both: "a question / une question"},
  [VARIABLE.QUESTION_FR]: {en: "une question", fr: "une question",
    both: "une question"},
  // Never reached in practice: a parked car always has a make, a day and a
  // rate. These keep a blank from being refused.
  [VARIABLE.CAR_EN]: {en: "car"},
  [VARIABLE.CAR_FR]: {fr: "voiture"},
  [VARIABLE.CARS_EN]: {en: "your car"},
  [VARIABLE.CARS_FR]: {fr: "votre voiture"},
  [VARIABLE.PARKED_ON_EN]: {en: "the day it arrived"},
  [VARIABLE.PARKED_ON_FR]: {fr: "le jour de son arrivée"},
  [VARIABLE.RATE_EN]: {en: "the daily rate"},
  [VARIABLE.RATE_FR]: {fr: "le tarif journalier"},
  [VARIABLE.AMOUNT_EN]: {en: "$0.00"},
  [VARIABLE.AMOUNT_FR]: {fr: "0,00 $"},
  [VARIABLE.PAID_TOTAL_EN]: {en: "$0.00"},
  [VARIABLE.PAID_TOTAL_FR]: {fr: "0,00 $"},
  [VARIABLE.BALANCE_EN]: {en: "Balance owed: $0.00"},
  [VARIABLE.BALANCE_FR]: {fr: "Solde à payer : 0,00 $"},
  // An invoice always has its month and its total; these keep a blank from
  // being refused. No "how to pay" text: a dash, the way a missing phone is.
  [VARIABLE.MONTH_EN]: {en: "last month"},
  [VARIABLE.MONTH_FR]: {fr: "le mois dernier"},
  [VARIABLE.DUE_EN]: {en: "$0.00"},
  [VARIABLE.DUE_FR]: {fr: "0,00 $"},
  [VARIABLE.PAYMENT_INSTRUCTIONS]: {en: "—", fr: "—", both: "—"},
  // A car that left always has its day, its days and its closing line;
  // these keep a blank from being refused.
  [VARIABLE.LEFT_ON_EN]: {en: "the day it left"},
  [VARIABLE.LEFT_ON_FR]: {fr: "le jour de sa sortie"},
  [VARIABLE.DAYS_EN]: {en: "its stay"},
  [VARIABLE.DAYS_FR]: {fr: "son séjour"},
  [VARIABLE.CLOSING_EN]: {en: "Thank you!"},
  [VARIABLE.CLOSING_FR]: {fr: "Merci !"},
});

const MAX_PARAMETER = {
  [VARIABLE.NAME]: 60,
  [VARIABLE.BUSINESS]: 80,
  [VARIABLE.BUSINESS_FR]: 80,
  [VARIABLE.WHAT]: 160,
  [VARIABLE.WHAT_EN]: 160,
  [VARIABLE.WHAT_FR]: 160,
  [VARIABLE.DESTINATION]: 80,
  [VARIABLE.DESTINATION_EN]: 80,
  [VARIABLE.DESTINATION_FR]: 80,
  [VARIABLE.PICKUP_PLACE_EN]: 120,
  [VARIABLE.PICKUP_PLACE_FR]: 120,
  [VARIABLE.PICKUP_ADDRESS]: 200,
  [VARIABLE.PICKUP_PHONE]: 40,
  [VARIABLE.DELIVERED_ON_EN]: 40,
  [VARIABLE.DELIVERED_ON_FR]: 40,
  [VARIABLE.COLLECTED_BY_EN]: 120,
  [VARIABLE.COLLECTED_BY_FR]: 120,
  [VARIABLE.BUSINESS_PHONE]: 40,
  [VARIABLE.TRACKING_CODE]: 40,
  [VARIABLE.CONTENTS_EN]: 160,
  [VARIABLE.CONTENTS_FR]: 160,
  [VARIABLE.WEIGHT_EN]: 20,
  [VARIABLE.WEIGHT_FR]: 20,
  [VARIABLE.PICKUP_CODE]: 10,
  [VARIABLE.TOTAL_EN]: 40,
  [VARIABLE.TOTAL_FR]: 40,
  [VARIABLE.PIECES_EN]: 160,
  [VARIABLE.PIECES_FR]: 160,
  [VARIABLE.HOURS_EN]: 200,
  [VARIABLE.HOURS_FR]: 200,
  [VARIABLE.REQUEST_CODE]: 20,
  [VARIABLE.TOKEN]: 80,
  [VARIABLE.ASKED_BY]: 60,
  [VARIABLE.DROPOFF_ADDRESS]: 300,
  [VARIABLE.DROPOFF_PHONE]: 40,
  [VARIABLE.PHOTO_ASK_EN]: 300,
  [VARIABLE.PHOTO_ASK_FR]: 300,
  [VARIABLE.PRICES_EN]: 60,
  [VARIABLE.PRICES_FR]: 60,
  [VARIABLE.COUNT_EN]: 60,
  [VARIABLE.COUNT_FR]: 60,
  [VARIABLE.LOWEST_EN]: 40,
  [VARIABLE.LOWEST_FR]: 40,
  [VARIABLE.ENDS_EN]: 40,
  [VARIABLE.ENDS_FR]: 40,
  [VARIABLE.PRICE_EN]: 40,
  [VARIABLE.PRICE_FR]: 40,
  [VARIABLE.TIME_EN]: 40,
  [VARIABLE.TIME_FR]: 40,
  [VARIABLE.QUESTION]: 300,
  [VARIABLE.QUESTION_FR]: 300,
  [VARIABLE.CAR_EN]: 100,
  [VARIABLE.CAR_FR]: 100,
  [VARIABLE.CARS_EN]: 160,
  [VARIABLE.CARS_FR]: 160,
  [VARIABLE.PARKED_ON_EN]: 40,
  [VARIABLE.PARKED_ON_FR]: 40,
  [VARIABLE.RATE_EN]: 40,
  [VARIABLE.RATE_FR]: 40,
  [VARIABLE.AMOUNT_EN]: 30,
  [VARIABLE.AMOUNT_FR]: 30,
  [VARIABLE.PAID_TOTAL_EN]: 30,
  [VARIABLE.PAID_TOTAL_FR]: 30,
  [VARIABLE.BALANCE_EN]: 60,
  [VARIABLE.BALANCE_FR]: 60,
  [VARIABLE.MONTH_EN]: 30,
  [VARIABLE.MONTH_FR]: 30,
  [VARIABLE.DUE_EN]: 30,
  [VARIABLE.DUE_FR]: 30,
  [VARIABLE.PAYMENT_INSTRUCTIONS]: 300,
  [VARIABLE.LEFT_ON_EN]: 40,
  [VARIABLE.LEFT_ON_FR]: 40,
  [VARIABLE.DAYS_EN]: 30,
  [VARIABLE.DAYS_FR]: 30,
  // "Balance due: $1,234.56. How to pay: " + the owner's 300 characters.
  [VARIABLE.CLOSING_EN]: 400,
  [VARIABLE.CLOSING_FR]: 400,
  [VARIABLE.DOCUMENT_FILENAME]: 100,
};

// WhatsApp also refuses a parameter with a newline, a tab, or more than
// four spaces in a row.
const clean = (value, max) => String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, max);

/**
 * Which set of templates to send. One switch, read at send time, so a
 * rejected bilingual set is undone by setting WHATSAPP_TEMPLATE_SET=legacy
 * and redeploying the sender - no code change.
 *
 * @param {object} [env] The environment (process.env).
 * @return {"bilingual"|"legacy"} Anything but "legacy" is bilingual.
 */
function whatsappTemplateSet(env = process.env) {
  const value = String(env?.WHATSAPP_TEMPLATE_SET ?? "").trim().toLowerCase();
  return value === TEMPLATE_SET.LEGACY ?
    TEMPLATE_SET.LEGACY : TEMPLATE_SET.BILINGUAL;
}

/**
 * @param {string} template A TEMPLATE name.
 * @return {boolean} Whether it is one of the bilingual templates.
 */
function isBilingualTemplate(template) {
  return BILINGUAL_TEMPLATES.includes(template);
}

/**
 * @param {string} update A row's update (received, confirm, shipped,
 *   at_port, arrived, delivered).
 * @param {string} [templateSet] "bilingual" or "legacy"; the switch when
 *   omitted.
 * @return {string|null} The template's name, or null for an update that has
 *   no message.
 */
function templateForUpdate(update, templateSet = whatsappTemplateSet()) {
  const legacy = templateSet === TEMPLATE_SET.LEGACY;
  const map = legacy ? LEGACY_TEMPLATE_BY_UPDATE : TEMPLATE_BY_UPDATE;
  return map[String(update ?? "").trim()] || null;
}

/**
 * @param {string} language "en" or "fr".
 * @return {"en"|"fr"} The template language; anything else is English.
 */
function templateLanguage(language) {
  return language === "fr" ? "fr" : "en";
}

/**
 * One variable's text: the value, or its fallback when the value is blank.
 *
 * @param {string} variable A VARIABLE.
 * @param {object} values The values by variable name.
 * @param {"en"|"fr"|"both"} language The reader's language, or "both" for
 *   a bilingual template. A fixed-language variable ignores it.
 * @return {string} Never empty.
 */
function variableText(variable, values, language) {
  const max = MAX_PARAMETER[variable] || 120;
  const fallback = FALLBACK[variable] || {};
  const own = VARIABLE_LANGUAGE[variable];
  const lang = own || (language === "both" ? "both" :
    templateLanguage(language));
  return clean(values?.[variable], max) ||
    fallback[lang] || fallback.en || "-";
}

/**
 * The parts of one template message: the header when the shape has one
 * (an image or a document, filled from the values' links), the body's
 * variables in the approved order, and the buttons - the tracking URL
 * button, or the quick replies.
 *
 * @param {string[]} order The body's variables, in {{n}} order.
 * @param {object} shape TEMPLATE_SHAPE-like {header, buttons}.
 * @param {object} values By VARIABLE name; blanks fall back.
 * @param {"en"|"fr"|"both"} lang The reader's language, or "both".
 * @return {object[]} The Cloud API components.
 */
function componentParts(order, shape, values, lang) {
  const parameter = (text) => ({type: "text", text});
  const parts = [];
  if (shape.header === "image") {
    parts.push({
      type: "header",
      parameters: [{type: "image", image: {
        link: String(values?.[VARIABLE.PHOTO_LINK] ?? "").trim(),
      }}],
    });
  } else if (shape.header === "document") {
    parts.push({
      type: "header",
      parameters: [{type: "document", document: {
        link: String(values?.[VARIABLE.DOCUMENT_LINK] ?? "").trim(),
        filename: clean(values?.[VARIABLE.DOCUMENT_FILENAME],
            MAX_PARAMETER[VARIABLE.DOCUMENT_FILENAME]) ||
          shape.documentName || "Receipt.pdf",
      }}],
    });
  }
  parts.push({
    type: "body",
    parameters: order.map((variable) =>
      parameter(variableText(variable, values, lang))),
  });
  if (shape.buttons === "quick_reply") {
    QUICK_REPLY_PAYLOADS.forEach((payload, index) => parts.push({
      type: "button",
      sub_type: "quick_reply",
      index: String(index),
      parameters: [{type: "payload", payload}],
    }));
  } else if (shape.buttons !== "none") {
    parts.push({
      // https://customer.laawoldigital.com/t/{{1}}
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [parameter(
          variableText(VARIABLE.TRACKING_CODE, values, lang))],
    });
  }
  return parts;
}

/**
 * The template's `components` for one person: the image header when the
 * template has one, the body's variables in the approved order, and its
 * buttons - the tracking URL button, or the quick replies (TEMPLATE_SHAPE).
 *
 * @param {string} template A TEMPLATE name.
 * @param {object} values By VARIABLE name; blanks fall back. `photoLink`
 *   fills an image header.
 * @param {"en"|"fr"} language The reader's language (ignored by a bilingual
 *   template, which fills both).
 * @return {object[]} The Cloud API components.
 */
function templateComponents(template, values, language) {
  const order = TEMPLATE_VARIABLES[template];
  if (!order) throw new Error(`Unknown WhatsApp template: ${template}`);
  const shape = TEMPLATE_SHAPE[template] || {header: "", buttons: "url"};
  const lang = isBilingualTemplate(template) ? "both" : language;
  return componentParts(order, shape, values, lang);
}

/**
 * The whole /messages request body for one person and one update.
 *
 * @param {object} args {phone, update, language, values, templateSet?,
 *   photoHeader?, receiptDocument?, receiptFallback?}. `receiptFallback:
 *   true` sends the `receipt` update as shipment_received_doc_2lang (the
 *   older "package received" body with the same PDF header), for when
 *   package_receipt_doc_2lang cannot be used. `photoHeader: true` sends
 *   `received` as shipment_received_photo_2lang (the drop-off photo
 *   header, from the values' photoLink). `receiptDocument: true` sends
 *   the sender's `received` as shipment_received_doc_2lang (the PDF header,
 *   from the values' documentLink / documentFilename). A message has one
 *   header: the photo goes before the receipt. Both apply to the bilingual
 *   set's `received` only - any other update, and the legacy set, ignore
 *   them - but for `photoHeader: true` on `delivered`, which sends
 *   shipment_delivered_photo_2lang (the handover photo header) in either
 *   set: `delivered` has one template for both.
 * @return {object|null} The request body, or null for an update that has no
 *   template.
 */
function templateMessage(args) {
  const templateSet = args?.templateSet || whatsappTemplateSet();
  let template = templateForUpdate(args?.update, templateSet);
  if (!template) return null;
  if (templateSet === TEMPLATE_SET.BILINGUAL &&
      template === TEMPLATE.SHIPMENT_RECEIVED_2LANG) {
    if (args?.photoHeader === true) {
      template = TEMPLATE.SHIPMENT_RECEIVED_PHOTO_2LANG;
    } else if (args?.receiptDocument === true) {
      template = TEMPLATE.SHIPMENT_RECEIVED_DOC_2LANG;
    }
  }
  if (template === TEMPLATE.PACKAGE_RECEIPT_DOC_2LANG &&
      args?.receiptFallback === true) {
    template = TEMPLATE.SHIPMENT_RECEIVED_DOC_2LANG;
  }
  if (template === TEMPLATE.SHIPMENT_DELIVERED_2LANG &&
      args?.photoHeader === true) {
    template = TEMPLATE.SHIPMENT_DELIVERED_PHOTO_2LANG;
  }
  const language = isBilingualTemplate(template) ?
    BILINGUAL_TEMPLATE_LANGUAGE : templateLanguage(args.language);
  return {
    messaging_product: "whatsapp",
    to: String(args.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: template,
      language: {code: language},
      components: templateComponents(template, args.values || {}, language),
    },
  };
}

// ---------------------------------------------------------------------------
// Package requests (docs/PACKAGE_REQUESTS.md §7, §8.3). Three bilingual
// templates (language "en", category Utility), each with one dynamic URL
// button https://customer.laawoldigital.com/e/{{1}} whose parameter is the
// request's token (never its code). They are not part of TEMPLATE above:
// that set is the container updates', and its rows are about lines.
// ---------------------------------------------------------------------------

const REQUEST_TEMPLATE = Object.freeze({
  PACKAGE_ESTIMATE_2LANG: "package_estimate_2lang",
  PACKAGE_DROPOFF_REMINDER_2LANG: "package_dropoff_reminder_2lang",
  // "See you tomorrow, 8:00 AM–10:00 AM at ...": the reminder ahead of a
  // drop-off with a time window. The older reminder text was written for
  // someone who had not come yet and read like a chase to a customer who
  // had just confirmed (approved 2026-11-16).
  PACKAGE_DROPOFF_AHEAD_2LANG: "package_dropoff_ahead_2lang",
  // "We got your request": the customer's request is in and the business
  // will send the price / next step soon (a request created without an
  // automatic estimate).
  PACKAGE_REQUEST_RECEIVED_2LANG: "package_request_received_2lang",
  // "<Business> asked for a photo" (docs/PACKAGE_REQUESTS.md, "Ask for a
  // photo"): sent only while appConfig/packagePhotoAsk.templateEnabled is
  // true, i.e. once Meta has approved it. Its URL button is the same /e/{{1}}
  // (the request's token).
  PACKAGE_PHOTO_REQUEST_2LANG: "package_photo_request_2lang",
  // Guinea -> USA (docs/GUINEA_TO_USA.md §7): the receiver in the USA asked
  // for the package, so the sender in Guinea is told where to bring it.
  // NOT submitted to Meta yet: the owner must approve its text and cost
  // first. Sent only while TO_US_DROPOFF_TEMPLATE=on (to_us_route.js).
  PACKAGE_TO_US_DROPOFF_2LANG: "package_to_us_dropoff_2lang",
});

const REQUEST_TEMPLATE_VARIABLES = Object.freeze({
  // 1 name, 2 business, 3 total EN, 4 pieces EN, 5 destination EN,
  // 6 business, 7 total FR, 8 pieces FR, 9 destination FR, 10 request code.
  [REQUEST_TEMPLATE.PACKAGE_ESTIMATE_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.TOTAL_EN, VARIABLE.PIECES_EN,
    VARIABLE.DESTINATION_EN,
    VARIABLE.BUSINESS, VARIABLE.TOTAL_FR, VARIABLE.PIECES_FR,
    VARIABLE.DESTINATION_FR,
    VARIABLE.REQUEST_CODE,
  ]),
  // 1 name, 2 business, 3 pieces EN, 4 hours EN, 5 business, 6 pieces FR,
  // 7 hours FR, 8 request code.
  [REQUEST_TEMPLATE.PACKAGE_DROPOFF_REMINDER_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.PIECES_EN, VARIABLE.HOURS_EN,
    VARIABLE.BUSINESS, VARIABLE.PIECES_FR, VARIABLE.HOURS_FR,
    VARIABLE.REQUEST_CODE,
  ]),
  // The same eight, in the same order, as the drop-off reminder: 4 and 7
  // are when ("tomorrow, 8:00 AM–10:00 AM" / "demain, 8 h 00–10 h 00").
  [REQUEST_TEMPLATE.PACKAGE_DROPOFF_AHEAD_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.PIECES_EN, VARIABLE.HOURS_EN,
    VARIABLE.BUSINESS, VARIABLE.PIECES_FR, VARIABLE.HOURS_FR,
    VARIABLE.REQUEST_CODE,
  ]),
  // 1 name, 2 business, 3 pieces EN, 4 destination EN, 5 business,
  // 6 pieces FR, 7 destination FR, 8 request code.
  [REQUEST_TEMPLATE.PACKAGE_REQUEST_RECEIVED_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.PIECES_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.BUSINESS, VARIABLE.PIECES_FR, VARIABLE.DESTINATION_FR,
    VARIABLE.REQUEST_CODE,
  ]),
  // 1 sender name, 2 who asked (receiver), 3 business, 4 pieces EN,
  // 5 who asked, 6 business, 7 pieces FR, 8 office address, 9 office phone,
  // 10 request code.
  [REQUEST_TEMPLATE.PACKAGE_TO_US_DROPOFF_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.ASKED_BY, VARIABLE.BUSINESS, VARIABLE.PIECES_EN,
    VARIABLE.ASKED_BY, VARIABLE.BUSINESS, VARIABLE.PIECES_FR,
    VARIABLE.DROPOFF_ADDRESS, VARIABLE.DROPOFF_PHONE,
    VARIABLE.REQUEST_CODE,
  ]),
  // 1 customer name, 2 business, 3 what + note (English), 4 business,
  // 5 what + note (French).
  [REQUEST_TEMPLATE.PACKAGE_PHOTO_REQUEST_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.PHOTO_ASK_EN,
    VARIABLE.BUSINESS_FR, VARIABLE.PHOTO_ASK_FR,
  ]),
});

/**
 * @param {string} update A request row's update: `estimate_v{n}`,
 *   `estimate_reminder`, `dropoff_reminder`, `dropoff_today`,
 *   `still_coming`, `request_received`, `photo_ask` or `to_us_dropoff`.
 * @return {string|null} Its template, or null.
 */
function requestTemplateForUpdate(update) {
  const value = String(update ?? "").trim();
  if (/^estimate_v\d+$/.test(value) || value === "estimate_reminder") {
    return REQUEST_TEMPLATE.PACKAGE_ESTIMATE_2LANG;
  }
  if (value === "dropoff_today") {
    return REQUEST_TEMPLATE.PACKAGE_DROPOFF_AHEAD_2LANG;
  }
  if (value === "dropoff_reminder" || value === "still_coming") {
    return REQUEST_TEMPLATE.PACKAGE_DROPOFF_REMINDER_2LANG;
  }
  if (value === "request_received") {
    return REQUEST_TEMPLATE.PACKAGE_REQUEST_RECEIVED_2LANG;
  }
  if (value === "photo_ask") {
    return REQUEST_TEMPLATE.PACKAGE_PHOTO_REQUEST_2LANG;
  }
  if (value === "to_us_dropoff") {
    return REQUEST_TEMPLATE.PACKAGE_TO_US_DROPOFF_2LANG;
  }
  return null;
}

/**
 * A company's name reads the same in both halves of a message; only a
 * hidden one ("A company" / "Une entreprise") has its own French.
 *
 * @param {?object} raw The values of a message.
 * @return {object} A copy with `businessFr` filled.
 */
function withFrenchBusiness(raw) {
  const values = {...(raw || {})};
  if (!String(values[VARIABLE.BUSINESS_FR] ?? "").trim()) {
    values[VARIABLE.BUSINESS_FR] = values[VARIABLE.BUSINESS];
  }
  return values;
}

/**
 * The /messages body for one request message.
 *
 * @param {object} args {phone, update, values} - values by VARIABLE name,
 *   `token` for the button.
 * @return {object|null} The request body, or null for an unknown update.
 */
function requestTemplateMessage(args) {
  const template = requestTemplateForUpdate(args?.update);
  if (!template) return null;
  const values = withFrenchBusiness(args.values);
  const parameter = (value) => ({type: "text", text: value});
  return {
    messaging_product: "whatsapp",
    to: String(args.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: template,
      language: {code: BILINGUAL_TEMPLATE_LANGUAGE},
      components: [
        {
          type: "body",
          parameters: REQUEST_TEMPLATE_VARIABLES[template].map((variable) =>
            parameter(variableText(variable, values, "both"))),
        },
        {
          // https://customer.laawoldigital.com/e/{{1}}
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [parameter(variableText(VARIABLE.TOKEN, values,
              "both"))],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// Asking several businesses (docs/ASK_BUSINESSES.md §7). Four bilingual
// Utility templates (language "en"), each with one dynamic URL button
// https://customer.laawoldigital.com/a/{{1}} whose parameter is the ask's
// token. Like the request templates, they are not part of TEMPLATE.
// ---------------------------------------------------------------------------

const ASK_TEMPLATE = Object.freeze({
  PRICES_2LANG: "package_ask_prices_v2_2lang",
  NO_PRICE_2LANG: "package_ask_no_price_v2_2lang",
  ENDING_2LANG: "package_ask_ending_v2_2lang",
  QUESTION_2LANG: "package_ask_question_2lang",
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.10): queued only
  // while platformConfig/laawolHandles.whatsappOn is true.
  LAAWOL_READY_2LANG: "laawol_price_ready_2lang",
  LAAWOL_LATER_2LANG: "laawol_price_later_2lang",
});

const ASK_TEMPLATE_VARIABLES = Object.freeze({
  // 1 name, 2 prices EN, 3 destination EN, 4 lowest EN, 5 ends EN,
  // 6 prices FR, 7 destination FR, 8 lowest FR, 9 ends FR.
  [ASK_TEMPLATE.PRICES_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.PRICES_EN, VARIABLE.DESTINATION_EN, VARIABLE.LOWEST_EN,
    VARIABLE.ENDS_EN,
    VARIABLE.PRICES_FR, VARIABLE.DESTINATION_FR, VARIABLE.LOWEST_FR,
    VARIABLE.ENDS_FR,
  ]),
  // 1 name, 2 count EN, 3 destination EN, 4 count FR, 5 destination FR.
  [ASK_TEMPLATE.NO_PRICE_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.COUNT_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.COUNT_FR, VARIABLE.DESTINATION_FR,
  ]),
  // 1 name, 2 prices EN, 3 destination EN, 4 ends EN, 5 prices FR,
  // 6 destination FR, 7 ends FR.
  [ASK_TEMPLATE.ENDING_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.PRICES_EN, VARIABLE.DESTINATION_EN, VARIABLE.ENDS_EN,
    VARIABLE.PRICES_FR, VARIABLE.DESTINATION_FR, VARIABLE.ENDS_FR,
  ]),
  // 1 name, 2 business, 3 question, 4 business, 5 question.
  [ASK_TEMPLATE.QUESTION_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.QUESTION,
    VARIABLE.BUSINESS_FR, VARIABLE.QUESTION_FR,
  ]),
  // 1 name, 2 price EN, 3 destination EN, 4 price FR, 5 destination FR.
  [ASK_TEMPLATE.LAAWOL_READY_2LANG]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.PRICE_EN, VARIABLE.DESTINATION_EN,
    VARIABLE.PRICE_FR, VARIABLE.DESTINATION_FR,
  ]),
  // 1 name, 2 time EN, 3 time FR.
  [ASK_TEMPLATE.LAAWOL_LATER_2LANG]: Object.freeze([
    VARIABLE.NAME, VARIABLE.TIME_EN, VARIABLE.TIME_FR,
  ]),
});

/**
 * @param {string} update An ask row's update: `ask_first`, `ask_summary`,
 *   `ask_resend`, `ask_no_prices`, `ask_ending`, `ask_question_<id>`,
 *   `ask_handled_result` or `ask_handled_later`.
 * @return {string|null} Its template, or null.
 */
function askTemplateForUpdate(update) {
  const value = String(update ?? "").trim();
  if (value === "ask_handled_result") return ASK_TEMPLATE.LAAWOL_READY_2LANG;
  if (value === "ask_handled_later") return ASK_TEMPLATE.LAAWOL_LATER_2LANG;
  if (value === "ask_first" || value === "ask_summary" ||
      value === "ask_resend" || /^ask_changed(_|$)/.test(value)) {
    return ASK_TEMPLATE.PRICES_2LANG;
  }
  if (value === "ask_no_prices") return ASK_TEMPLATE.NO_PRICE_2LANG;
  if (value === "ask_ending") return ASK_TEMPLATE.ENDING_2LANG;
  if (/^ask_question_.+/.test(value)) return ASK_TEMPLATE.QUESTION_2LANG;
  return null;
}

/**
 * The /messages body for one ask message.
 *
 * @param {object} args {phone, update, values} - values by VARIABLE name,
 *   `token` (the ask's) for the button.
 * @return {object|null} The request body, or null for an unknown update.
 */
function askTemplateMessage(args) {
  const template = askTemplateForUpdate(args?.update);
  if (!template) return null;
  // A question a business typed itself reads the same in both halves.
  const values = withFrenchBusiness(args.values);
  if (!String(values[VARIABLE.QUESTION_FR] ?? "").trim()) {
    values[VARIABLE.QUESTION_FR] = values[VARIABLE.QUESTION];
  }
  const parameter = (value) => ({type: "text", text: value});
  return {
    messaging_product: "whatsapp",
    to: String(args.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: template,
      language: {code: BILINGUAL_TEMPLATE_LANGUAGE},
      components: [
        {
          type: "body",
          parameters: ASK_TEMPLATE_VARIABLES[template].map((variable) =>
            parameter(variableText(variable, values, "both"))),
        },
        {
          // https://customer.laawoldigital.com/a/{{1}}
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [parameter(variableText(VARIABLE.TOKEN, values,
              "both"))],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// Parked cars (docs/PARKING_WHATSAPP.md §2). Four bilingual Utility
// templates (language "en"), each with the tracking URL button
// https://customer.laawoldigital.com/t/{{1}} (the car's tracking code). Like
// the package requests', they are not part of TEMPLATE: that set is the
// container updates', and its rows are about lines.
//   parking_parked_2lang   - the car was parked.
//   parking_receipt_2lang  - a payment was recorded; the receipt PDF rides
//                            as a DOCUMENT header (link + file name).
//   parking_welcome_2lang  - the one-time welcome to a customer already
//                            parked, one message per phone listing the cars.
//   parking_invoice_2lang  - the month's invoice (docs/PARKING_INVOICES.md):
//                            the invoice PDF rides as a DOCUMENT header.
//   parking_left_2lang     - the car left (docs/PARKING_LEFT_WHATSAPP.md):
//                            the stay statement PDF rides as a DOCUMENT
//                            header; no Track button.
// ---------------------------------------------------------------------------

const PARKING_TEMPLATE = Object.freeze({
  PARKED: "parking_parked_2lang",
  RECEIPT: "parking_receipt_2lang",
  WELCOME: "parking_welcome_2lang",
  INVOICE: "parking_invoice_2lang",
  // The same invoice without the Track button (owner 2026-11-04: old app
  // versions opened the home screen). Used while appConfig/parkingInvoices
  // .withoutButton is true.
  INVOICE_NO_BUTTON: "parking_invoice_nb_2lang",
  // The car left: its invoice (balance owed) or receipt (paid), as a PDF.
  LEFT: "parking_left_2lang",
});

const PARKING_TEMPLATE_VARIABLES = Object.freeze({
  // 1 name, 2 business, 3 car EN, 4 date EN, 5 rate EN, 6 business,
  // 7 car FR, 8 date FR, 9 rate FR, 10 business phone, 11 tracking code.
  [PARKING_TEMPLATE.PARKED]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.CAR_EN, VARIABLE.PARKED_ON_EN,
    VARIABLE.RATE_EN,
    VARIABLE.BUSINESS, VARIABLE.CAR_FR, VARIABLE.PARKED_ON_FR,
    VARIABLE.RATE_FR,
    VARIABLE.BUSINESS_PHONE, VARIABLE.TRACKING_CODE,
  ]),
  // 1 name, 2 business, 3 amount EN, 4 car EN, 5 total paid EN,
  // 6 balance line EN, 7 business, 8 amount FR, 9 car FR, 10 total paid FR,
  // 11 balance line FR, 12 tracking code.
  [PARKING_TEMPLATE.RECEIPT]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.AMOUNT_EN, VARIABLE.CAR_EN,
    VARIABLE.PAID_TOTAL_EN, VARIABLE.BALANCE_EN,
    VARIABLE.BUSINESS, VARIABLE.AMOUNT_FR, VARIABLE.CAR_FR,
    VARIABLE.PAID_TOTAL_FR, VARIABLE.BALANCE_FR,
    VARIABLE.TRACKING_CODE,
  ]),
  // 1 name, 2 business, 3 cars EN, 4 business, 5 cars FR, 6 business phone.
  [PARKING_TEMPLATE.WELCOME]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.CARS_EN,
    VARIABLE.BUSINESS, VARIABLE.CARS_FR,
    VARIABLE.BUSINESS_PHONE,
  ]),
  // 1 name, 2 business, 3 month EN, 4 balance due EN, 5 business,
  // 6 month FR, 7 balance due FR, 8 how to pay, 9 business phone.
  [PARKING_TEMPLATE.INVOICE]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.MONTH_EN, VARIABLE.DUE_EN,
    VARIABLE.BUSINESS, VARIABLE.MONTH_FR, VARIABLE.DUE_FR,
    VARIABLE.PAYMENT_INSTRUCTIONS, VARIABLE.BUSINESS_PHONE,
  ]),
  [PARKING_TEMPLATE.INVOICE_NO_BUTTON]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.MONTH_EN, VARIABLE.DUE_EN,
    VARIABLE.BUSINESS, VARIABLE.MONTH_FR, VARIABLE.DUE_FR,
    VARIABLE.PAYMENT_INSTRUCTIONS, VARIABLE.BUSINESS_PHONE,
  ]),
  // 1 name, 2 business, 3 car EN, 4 left on EN, 5 days EN, 6 total EN,
  // 7 paid EN, 8 closing line EN, 9 business, 10 car FR, 11 left on FR,
  // 12 days FR, 13 total FR, 14 paid FR, 15 closing line FR,
  // 16 business phone.
  [PARKING_TEMPLATE.LEFT]: Object.freeze([
    VARIABLE.NAME,
    VARIABLE.BUSINESS, VARIABLE.CAR_EN, VARIABLE.LEFT_ON_EN,
    VARIABLE.DAYS_EN, VARIABLE.TOTAL_EN, VARIABLE.PAID_TOTAL_EN,
    VARIABLE.CLOSING_EN,
    VARIABLE.BUSINESS, VARIABLE.CAR_FR, VARIABLE.LEFT_ON_FR,
    VARIABLE.DAYS_FR, VARIABLE.TOTAL_FR, VARIABLE.PAID_TOTAL_FR,
    VARIABLE.CLOSING_FR,
    VARIABLE.BUSINESS_PHONE,
  ]),
});

const PARKING_TEMPLATE_SHAPE = Object.freeze({
  [PARKING_TEMPLATE.RECEIPT]: Object.freeze({
    header: "document", buttons: "url",
  }),
  [PARKING_TEMPLATE.INVOICE]: Object.freeze({
    header: "document", buttons: "url", documentName: "Invoice.pdf",
  }),
  [PARKING_TEMPLATE.INVOICE_NO_BUTTON]: Object.freeze({
    header: "document", buttons: "none", documentName: "Invoice.pdf",
  }),
  [PARKING_TEMPLATE.LEFT]: Object.freeze({
    header: "document", buttons: "none", documentName: "Invoice.pdf",
  }),
});

/**
 * The /messages body for one parked-car message.
 *
 * @param {{template: string, phone: string, values: object}} args A
 *   PARKING_TEMPLATE name, the number and the values by VARIABLE name
 *   (`documentLink` / `documentFilename` fill the receipt's and the
 *   invoice's header;
 *   `trackingCode` the button).
 * @return {object|null} The request body, or null for an unknown template.
 */
function parkingTemplateMessage(args) {
  const order = PARKING_TEMPLATE_VARIABLES[args?.template];
  if (!order) return null;
  const shape = PARKING_TEMPLATE_SHAPE[args.template] ||
    {header: "", buttons: "url"};
  return {
    messaging_product: "whatsapp",
    to: String(args.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: args.template,
      language: {code: BILINGUAL_TEMPLATE_LANGUAGE},
      components: componentParts(order, shape, args.values || {}, "both"),
    },
  };
}

/**
 * The sign-in code (docs/PHONE_ACCOUNTS.md §5.1): an AUTHENTICATION
 * template, one per language, whose wording Meta fixes ("{{1}} is your
 * verification code...") with a copy-code button. The code fills both the
 * body variable and the button.
 */
const LOGIN_TEMPLATE = "laawol_login_code";
const LOGIN_TEMPLATE_LANGUAGES = Object.freeze(["en", "fr"]);

/**
 * The /messages body for one sign-in code.
 *
 * @param {{phone: string, code: string, language: string}} args Who, what
 *   and in which language ("fr" or anything else for English).
 * @return {object} The request body.
 */
function loginCodeTemplateMessage(args) {
  const code = String(args?.code ?? "").replace(/\D/g, "").slice(0, 8);
  const parameter = {type: "text", text: code};
  return {
    messaging_product: "whatsapp",
    to: String(args?.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: LOGIN_TEMPLATE,
      language: {code: args?.language === "fr" ? "fr" : "en"},
      components: [
        {type: "body", parameters: [parameter]},
        // The copy-code button carries the code as its one parameter.
        {type: "button", sub_type: "url", index: "0",
          parameters: [parameter]},
      ],
    },
  };
}

/**
 * The staff invitation (docs/STAFF_PHONE_INVITES.md). Meta's own Template
 * Library template `account_creation_confirmation_3`, created as
 * `staff_account_setup` in en_US and fr (pre-approved UTILITY; fixed wording,
 * only the parameters are ours). Our earlier `staff_invite_2lang` was
 * re-categorized MARKETING by Meta, and marketing templates are not delivered
 * to US numbers; a reworded one was rejected. Created by the owner with
 * ~/laawol-deploy-logs/create_staff_setup_template.py.
 *
 *   EN  Hi {{1}}, Your new account has been created successfully. Please
 *       verify {{2}} to complete your profile.   [Verify account]
 *   FR  Bonjour {{1}}, Votre nouveau compte a été créé correctement.
 *       Veuillez confirmer votre {{2}} pour terminer la configuration de
 *       votre profil.   [Confirmer le compte]
 *
 * One URL button, https://customer.laawoldigital.com/j/{{1}}, whose
 * parameter is the invitation's link token.
 */
const STAFF_INVITE_TEMPLATE = "staff_account_setup";
// The library template is registered per language (not one 2-language body).
const STAFF_INVITE_LANGUAGES = Object.freeze({en: "en_US", fr: "fr"});
// {{1}} invited person, {{2}} what to verify ("your staff access at X").
const STAFF_INVITE_VARIABLES = Object.freeze(["name", "access"]);
const STAFF_INVITE_FALLBACK = Object.freeze({
  en: {name: "there", business: "Laawol"},
  fr: {name: "à vous", business: "Laawol"},
});

// Meta's library templates refuse a text value over 30 characters
// ("(#100) Invalid parameter ... exceeds the length limit of 30 characters").
const STAFF_INVITE_MAX_PARAM = 30;

/**
 * {{2}}, what the person verifies: names the business when that fits in
 * Meta's 30-character limit, otherwise the generic wording.
 *
 * @param {"en"|"fr"} language The invitation's language.
 * @param {string} business The business name (already cleaned).
 * @return {string} At most 30 characters.
 */
function staffInviteAccessText(language, business) {
  const named = language === "fr" ?
    `accès chez ${business}` : `your ${business} access`;
  if (named.length <= STAFF_INVITE_MAX_PARAM) return named;
  return language === "fr" ? "accès employé" : "your staff access";
}

/**
 * The invitation's language: French when the invite was made in French,
 * English otherwise.
 *
 * @param {string} locale The invitation's locale ("fr", "fr-FR", "en", ...).
 * @return {"en"|"fr"} The language.
 */
function staffInviteLanguage(locale) {
  return /^fr/i.test(String(locale ?? "").trim()) ? "fr" : "en";
}

/**
 * The /messages body for one staff invitation.
 *
 * @param {{phone: string, name: string, business: string, token: string,
 *   locale: string}} args Who is invited, to which business, the link token
 *   for the button, and the invitation's language.
 * @return {object} The request body.
 */
function staffInviteTemplateMessage(args) {
  const values = args || {};
  const language = staffInviteLanguage(values.locale);
  const fallback = STAFF_INVITE_FALLBACK[language];
  const business = clean(values.business, 60) || fallback.business;
  const access = staffInviteAccessText(language, business);
  const parameter = (text) => ({type: "text", text});
  return {
    messaging_product: "whatsapp",
    to: String(values.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: STAFF_INVITE_TEMPLATE,
      language: {code: STAFF_INVITE_LANGUAGES[language]},
      components: [
        {
          type: "body",
          parameters: [
            parameter(clean(values.name, STAFF_INVITE_MAX_PARAM) ||
                fallback.name),
            parameter(access),
          ],
        },
        {
          // https://customer.laawoldigital.com/j/{{1}}
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [parameter(String(values.token ?? "")
              .replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64))],
        },
      ],
    },
  };
}

/**
 * "A company now ships to your country" (docs/COUNTRY_WAITLIST.md), sent
 * once to each person who left their number for a country nobody served.
 * Created in Meta by the owner (UTILITY), one template per language:
 *
 *   EN  Good news, {{1}}. Shipping companies on Laawol now ship to {{2}}.
 *       Tap below to get prices.   [Get prices]
 *   FR  Bonne nouvelle, {{1}}. Des compagnies d’expédition sur Laawol
 *       envoient maintenant vers {{2}}. Touchez ci-dessous pour voir les
 *       prix.   [Voir les prix]
 *
 * One fixed URL button, https://customer.laawoldigital.com/?service=barrel
 * (no parameter). The send itself stays off until appConfig/countryWaitlist
 * has notifyEnabled: true (country_waitlist.CONFIG_DOC).
 */
const COUNTRY_AVAILABLE_TEMPLATE = "country_available";
const COUNTRY_AVAILABLE_LANGUAGES = Object.freeze({en: "en_US", fr: "fr"});
const COUNTRY_AVAILABLE_VARIABLES = Object.freeze(["name", "country"]);
const COUNTRY_AVAILABLE_BUTTON_URL =
  "https://customer.laawoldigital.com/?service=barrel";
const COUNTRY_AVAILABLE_FALLBACK = Object.freeze({en: "there", fr: "à vous"});

/**
 * The /messages body for one "your country is available" message.
 *
 * @param {{phone: string, name: string, country: string, language: string}}
 *   args Who, what to call them, the country's name in their language, and
 *   their language ("fr" or anything else for English).
 * @return {object} The request body.
 */
function countryAvailableTemplateMessage(args) {
  const values = args || {};
  const language = values.language === "fr" ? "fr" : "en";
  const parameter = (text) => ({type: "text", text});
  return {
    messaging_product: "whatsapp",
    to: String(values.phone ?? "").replace(/\D/g, ""),
    type: "template",
    template: {
      name: COUNTRY_AVAILABLE_TEMPLATE,
      language: {code: COUNTRY_AVAILABLE_LANGUAGES[language]},
      components: [{
        type: "body",
        parameters: [
          parameter(clean(values.name, 60) ||
              COUNTRY_AVAILABLE_FALLBACK[language]),
          parameter(clean(values.country, 60)),
        ],
      }],
    },
  };
}

module.exports = {
  TEMPLATE,
  TEMPLATE_SET,
  BILINGUAL_TEMPLATES,
  LEGACY_TEMPLATES,
  VARIABLE,
  VARIABLE_LANGUAGE,
  TEMPLATE_VARIABLES,
  TEMPLATE_BY_UPDATE,
  LEGACY_TEMPLATE_BY_UPDATE,
  TEMPLATE_SHAPE,
  QUICK_REPLY_PAYLOADS,
  TEMPLATE_LANGUAGES,
  BILINGUAL_TEMPLATE_LANGUAGE,
  FALLBACK,
  whatsappTemplateSet,
  isBilingualTemplate,
  templateForUpdate,
  templateLanguage,
  variableText,
  templateComponents,
  templateMessage,
  PARKING_TEMPLATE,
  PARKING_TEMPLATE_VARIABLES,
  PARKING_TEMPLATE_SHAPE,
  parkingTemplateMessage,
  REQUEST_TEMPLATE,
  REQUEST_TEMPLATE_VARIABLES,
  requestTemplateForUpdate,
  requestTemplateMessage,
  ASK_TEMPLATE,
  ASK_TEMPLATE_VARIABLES,
  askTemplateForUpdate,
  askTemplateMessage,
  LOGIN_TEMPLATE,
  LOGIN_TEMPLATE_LANGUAGES,
  loginCodeTemplateMessage,
  STAFF_INVITE_TEMPLATE,
  STAFF_INVITE_VARIABLES,
  STAFF_INVITE_LANGUAGES,
  STAFF_INVITE_MAX_PARAM,
  staffInviteLanguage,
  staffInviteAccessText,
  staffInviteTemplateMessage,
  COUNTRY_AVAILABLE_TEMPLATE,
  COUNTRY_AVAILABLE_LANGUAGES,
  COUNTRY_AVAILABLE_VARIABLES,
  COUNTRY_AVAILABLE_BUTTON_URL,
  countryAvailableTemplateMessage,
};
