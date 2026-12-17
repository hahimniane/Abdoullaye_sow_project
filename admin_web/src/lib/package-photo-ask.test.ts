import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  PHOTO_ASK_COOLDOWN_MS,
  addPhotoPayload,
  askPhotoPayload,
  askResultText,
  askedAtLabel,
  askedAtText,
  askedLine,
  base64Of,
  customerRequestLink,
  photoAskMessageText,
  LAAWOL_WHATSAPP_DIGITS,
  ownPhotoHeading,
  ownPhotoLine,
  photoAskOf,
  photoComing,
  photoWhatsAppLink,
  photoWhatsAppText,
  photoAskWaitMs,
  pieceTitles,
  piecesLackingPhoto,
  publicPhotoAskOf,
  waMeLink,
  waitingForPhoto,
} from "./package-photo-ask.ts";
import { HISTORY_ACTION_LABELS, REQUEST_ERROR_MESSAGES, requestHistory } from "./package-requests.ts";

const NOW = Date.UTC(2026, 11, 15, 20, 5, 0);

test("waiting for photo = asked, not answered, and still new", () => {
  const asked = { status: "new", photoAsk: { askedAtMs: NOW, pieceIds: ["p1"], doneAtMs: null } };
  assert.equal(waitingForPhoto(asked), true);
  assert.equal(waitingForPhoto({ ...asked, status: "estimate_sent" }), false);
  assert.equal(waitingForPhoto({ ...asked, photoAsk: { ...asked.photoAsk, doneAtMs: NOW + 1 } }), false);
  assert.equal(waitingForPhoto({ status: "new" }), false);
  assert.equal(photoAskOf({ status: "new" }), null);
  assert.equal(photoAskOf(asked)?.pieceIds[0], "p1");
});

test("the pieces without a photo, named, numbered when they share a name", () => {
  const pieces = [
    { id: "p1", kind: "barrel" as const, description: "", photoPaths: [] },
    { id: "p2", kind: "barrel" as const, description: "", photoPaths: [] },
    { id: "p3", kind: "box" as const, description: "Clothes", photoPaths: ["a"] },
    { id: "p4", kind: "box" as const, description: "Shoes" },
  ];
  assert.deepEqual(piecesLackingPhoto(pieces, "en").map((p) => p.title), ["Barrel 1", "Barrel 2", "Shoes"]);
  assert.equal(pieceTitles(pieces, "en").get("p3"), "Clothes");
});

test("the ask-again wait is 30 minutes from the last ask", () => {
  const row = { photoAsk: { askedAtMs: NOW, pieceIds: ["p1"] } };
  assert.equal(photoAskWaitMs(row, NOW + 10 * 60 * 1000), PHOTO_ASK_COOLDOWN_MS - 10 * 60 * 1000);
  assert.equal(photoAskWaitMs(row, NOW + PHOTO_ASK_COOLDOWN_MS), 0);
  assert.equal(photoAskWaitMs({}, NOW), 0);
});

test("dates are month first and 12-hour", () => {
  assert.equal(askedAtText(NOW, "America/New_York"), "Dec 15, 2026, 3:05 PM");
  assert.equal(askedAtLabel(NOW, "en", "America/New_York"), "Asked Dec 15, 2026, 3:05 PM");
  // French reads like every other French date in the console (was "Demandée le Dec 15, 2026, 3:05 PM").
  assert.match(askedAtLabel(NOW, "fr", "America/New_York"), /^Demandée le 15 déc\. 2026(,| à) 15:05$/);
});

test("the link, the message and the wa.me button", () => {
  const link = customerRequestLink("TOKEN123");
  assert.equal(link, "https://customer.laawoldigital.com/e/TOKEN123");
  const message = photoAskMessageText({ name: "Fatou", business: "Dala", titles: ["Barrel 1", "Shoes"], note: "Show the label", link, lang: "en" });
  assert.match(message, /Dala needs a photo of Barrel 1, Shoes/);
  assert.match(message, /Show the label/);
  assert.ok(message.endsWith(link));
  assert.match(photoAskMessageText({ name: "Fatou", business: "Dala", titles: [], note: "", link, lang: "fr" }), /photo de votre colis/);
  const wa = waMeLink("+1 (646) 555-0101", message);
  assert.ok(wa.startsWith("https://wa.me/16465550101?text="));
  assert.equal(decodeURIComponent(wa.split("?text=")[1]), message);
  assert.equal(waMeLink("", message), "");
});

test("the payloads", () => {
  assert.deepEqual(askPhotoPayload("b", "r", ["p1"], `  ${"x".repeat(250)} `), { businessId: "b", requestId: "r", pieceIds: ["p1"], note: "x".repeat(200) });
  assert.equal(base64Of("data:image/jpeg;base64,QUJD"), "QUJD");
  assert.deepEqual(addPhotoPayload("t", "p1", "data:image/jpeg;base64,QUJD"), { token: "t", pieceId: "p1", imageBase64: "QUJD" });
});

test("the customer page block lists only the asked pieces", () => {
  const request = {
    pieces: [
      { id: "p1", kind: "barrel" as const, description: "", photoCount: 0 },
      { id: "p2", kind: "box" as const, description: "Clothes", photoCount: 1 },
    ],
    photoAsk: { note: "Label please", pieceIds: ["p1"], done: false, askedAt: "" },
  };
  const view = publicPhotoAskOf(request);
  assert.deepEqual(view?.pieces.map((p) => p.id), ["p1"]);
  assert.equal(view?.ask.note, "Label please");
  assert.equal(publicPhotoAskOf({ pieces: request.pieces }), null);
  assert.equal(publicPhotoAskOf({ pieces: request.pieces, photoAsk: { pieceIds: ["p9"] } }), null);
  assert.equal(askedLine("Dala", ["Barrel"], "en"), "Dala asked for a photo of: Barrel");
  assert.equal(askedLine("Dala", ["Baril"], "fr"), "Dala vous demande une photo de : Baril");
});

test("the history reads in words", () => {
  assert.ok(HISTORY_ACTION_LABELS.photo_asked);
  const rows = requestHistory({ history: [
    { atMs: 1, action: "photo_asked", byName: "Mariama", reason: "p1, p2" },
    { atMs: 2, action: "photo_added_by_customer", byName: "Fatou", reason: "p1" },
  ] });
  assert.equal(rows[0].label, "Customer added a photo");
  assert.equal(rows[1].label, "Asked the customer for a photo");
  assert.equal(rows[1].reason, "");
});

test("every new string has a French translation", () => {
  const strings = [
    "Photo asked for", "Sent. The business will send your price.", "Add a photo", "Add another photo",
    "Choose a photo (an image file).", "That photo could not be read. Try another one.", "That photo is too large. Try another one.",
    "No photo yet", "Still without a photo:", "These pieces have no photo:", "Waiting for photo", "The customer sent the photo.",
    "Note for the customer (optional)", "Example: show the label", "Ask again", "Ask for a photo", "You can ask again in",
    "Or send the customer this link yourself:", "Copy link", "Open WhatsApp", "You can still send the estimate without the photo.",
    "Link copied", "Could not copy. Select the link and copy it.", "Your photo",
    "Photo coming", "The customer said they will add a photo.",
    HISTORY_ACTION_LABELS.photo_later, HISTORY_ACTION_LABELS.photo_reminder,
    askResultText({ whatsapp: "sent", reason: "" }), askResultText({ whatsapp: "not_sent", reason: "" }),
    HISTORY_ACTION_LABELS.photo_asked, HISTORY_ACTION_LABELS.photo_added_by_customer,
    REQUEST_ERROR_MESSAGES.photo_ask_not_new, REQUEST_ERROR_MESSAGES.photo_ask_too_soon, REQUEST_ERROR_MESSAGES.photo_ask_nothing_missing,
    REQUEST_ERROR_MESSAGES.photo_ask_note_too_long, REQUEST_ERROR_MESSAGES.photo_not_asked, REQUEST_ERROR_MESSAGES.photo_bytes_invalid,
  ];
  for (const text of strings) {
    const french = translateValue(text, "fr");
    assert.notEqual(french, text, `no French for: ${text}`);
  }
});

test("a stored box-size name is shown in the reader's language", () => {
  const pieces = [
    { id: "p1", kind: "box" as const, description: "Large box" },
    { id: "p2", kind: "box" as const, description: "Petite boîte" },
    { id: "p3", kind: "other" as const, description: "Clothes" },
  ];
  assert.equal(pieceTitles(pieces, "fr").get("p1"), "Grande boîte");
  assert.equal(pieceTitles(pieces, "en").get("p2"), "Small box");
  assert.equal(pieceTitles(pieces, "fr").get("p3"), "Clothes");
});

test("a note without a final period never runs into the link", () => {
  const link = "https://customer.laawoldigital.com/e/abc";
  const en = photoAskMessageText({ name: "Fatou", business: "Dala", titles: ["Box"], note: "Show the label", link, lang: "en" });
  assert.match(en, /estimate\. Show the label\. Add it here: /);
  const done = photoAskMessageText({ name: "Fatou", business: "Dala", titles: ["Box"], note: "Show the label!", link, lang: "fr" });
  assert.match(done, /devis\. Show the label! Ajoutez-la ici : /);
});

const LATER = { status: "new", photoAsk: { askedAtMs: NOW, pieceIds: ["p1"], doneAtMs: null, source: "customer" } };

test("a photo the customer will add is marked, and never holds the business back", () => {
  assert.equal(photoAskOf(LATER)?.source, "customer");
  assert.equal(photoComing(LATER), true);
  // The business's own ask (or an older one with no source) is not "coming".
  assert.equal(photoComing({ ...LATER, photoAsk: { ...LATER.photoAsk, source: "business" } }), false);
  assert.equal(photoComing({ status: "new", photoAsk: { askedAtMs: NOW, pieceIds: ["p1"], doneAtMs: null } }), false);
  // Answered, or no longer waiting for a price: nothing is coming.
  assert.equal(photoComing({ ...LATER, photoAsk: { ...LATER.photoAsk, doneAtMs: NOW } }), false);
  assert.equal(photoComing({ ...LATER, status: "estimate_sent" }), false);
  // The 30 minutes apply to the business's ask only.
  assert.equal(photoAskWaitMs(LATER, NOW + 60_000), 0);
  assert.ok(photoAskWaitMs({ status: "new", photoAsk: { ...LATER.photoAsk, source: "business" } }, NOW + 60_000) > 0);
});

test("the /e/ page asks for the customer's own photo in their words", () => {
  assert.equal(ownPhotoHeading("en"), "Add your photo");
  assert.equal(ownPhotoHeading("fr"), "Ajoutez votre photo");
  assert.equal(ownPhotoLine("Dala", "en"), "Dala can send your price as soon as it sees it.");
  assert.match(ownPhotoLine("Dala", "fr"), /^Dala peut vous envoyer votre prix/);
  const view = publicPhotoAskOf({ pieces: [{ id: "p1", kind: "box", description: "", photoCount: 0 }], photoAsk: { pieceIds: ["p1"], source: "customer" } });
  assert.equal(view?.ask.source, "customer");
  assert.equal(publicPhotoAskOf({ pieces: [{ id: "p1", kind: "box", description: "", photoCount: 0 }], photoAsk: { pieceIds: ["p1"] } })?.ask.source, "business");
});

test("the WhatsApp button opens Laawol's number with the request's code", () => {
  assert.equal(photoWhatsAppText("R-48KQ2", "en"), "Photo for my request R-48KQ2");
  assert.equal(photoWhatsAppText("R-48KQ2", "fr"), "Photo pour ma demande R-48KQ2");
  assert.equal(photoWhatsAppText("", "en"), "Photo for my request");
  assert.equal(photoWhatsAppLink("R-48KQ2", "en"), `https://wa.me/${LAAWOL_WHATSAPP_DIGITS}?text=Photo%20for%20my%20request%20R-48KQ2`);
  assert.match(LAAWOL_WHATSAPP_DIGITS, /^\d{10,15}$/);
});
