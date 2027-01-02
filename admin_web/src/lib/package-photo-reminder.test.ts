import assert from "node:assert/strict";
import test from "node:test";

import type { BasketLine } from "./package-compare.ts";
import {
  isPhotoLine,
  linesNeedingPhoto,
  photoLaterCopy,
  photoLaterLines,
  photoLineTitles,
  photoReminderCopy,
  photoReminderFor,
  titlesList,
} from "./package-photo-reminder.ts";
import type { RequestOption } from "./package-requests.ts";

const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };

function option(businessId: string, boxPrices: Partial<Record<"small" | "medium" | "large" | "xl", number>> | null): RequestOption {
  return {
    businessId,
    businessName: businessId,
    businessPhone: "",
    profileImageUrl: "",
    slug: businessId,
    country: { id: "guinea", name: "Guinea" },
    barrelPriceCents: 15000,
    cardBarrelBooking: false,
    bringIn: { available: true, locations: [] },
    collect: { available: false, areas: "" },
    timeZone: "America/New_York",
    routes: { sea: { items: [], perLbCents: {}, ...(boxPrices ? { boxPricesCents: boxPrices } : {}) }, air: null },
    departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
  };
}

const photo = { key: "p1", path: "x", previewUrl: "", status: "ready" as const };
const box = (key: string, boxSize: "small" | "large", photos = false): BasketLine => ({ key, type: "box", boxSize, dims: null, quantity: 1, photos: photos ? [photo] : [] });
const other = (key: string, description: string, photos = false): BasketLine => ({ key, type: "other", kind: "other", description, photos: photos ? [photo] : [] });
const barrel: BasketLine = { key: "b", type: "barrel", quantity: 2 };
const weight: BasketLine = { key: "w", type: "weight", categoryId: "clothing", weightLb: "20", weightUnit: "lb", sizePreset: "" };
const car: BasketLine = { key: "c", type: "car", make: "Toyota", model: "Camry", year: "2015", runs: true, vin: "", transport: "", photos: [] };

const PRICES_SMALL = option("a", { small: 3000 });

test("only a box or something else with no photo can need one", () => {
  assert.equal(isPhotoLine(barrel), false);
  assert.equal(isPhotoLine(weight), false);
  assert.equal(isPhotoLine(car), false);
  const lines = [barrel, weight, car, box("k1", "large"), other("k2", "TV")];
  assert.deepEqual(linesNeedingPhoto(lines, [PRICES_SMALL], "sea").map((l) => l.key), ["k1", "k2"]);
  // Barrels, weighed lines and cars alone never trigger it.
  assert.deepEqual(linesNeedingPhoto([barrel, weight, car], [PRICES_SMALL], "sea"), []);
});

test("a piece the business already prices does not need a photo for its price", () => {
  const lines = [box("small", "small"), box("large", "large")];
  assert.deepEqual(linesNeedingPhoto(lines, [PRICES_SMALL], "sea").map((l) => l.key), ["large"]);
});

test("a piece with a photo never triggers it", () => {
  assert.deepEqual(linesNeedingPhoto([box("k1", "large", true), other("k2", "TV", true)], [PRICES_SMALL], "sea"), []);
});

test("in an ask, one ticked business with no price for it is enough", () => {
  const prices = option("b", { small: 3000, large: 6000 });
  const lines = [box("large", "large")];
  assert.deepEqual(linesNeedingPhoto(lines, [prices], "sea"), []);
  assert.deepEqual(linesNeedingPhoto(lines, [prices, PRICES_SMALL], "sea").map((l) => l.key), ["large"]);
});

test("with no business known yet, any box or other line without a photo counts", () => {
  const lines = [box("small", "small"), other("k2", "TV"), barrel];
  assert.deepEqual(linesNeedingPhoto(lines, [], "sea").map((l) => l.key), ["small", "k2"]);
});

test("Send without a photo is final: the gate never blocks that request again", () => {
  const lines = [box("large", "large")];
  assert.equal(photoReminderFor(lines, [PRICES_SMALL], "sea", false).length, 1);
  assert.deepEqual(photoReminderFor(lines, [PRICES_SMALL], "sea", true), []);
});

test("titles are in the reader's language and numbered when two share a name", () => {
  const lines = [box("k1", "large"), other("k2", ""), other("k3", "")] as Extract<BasketLine, { type: "box" | "other" }>[];
  assert.deepEqual(photoLineTitles(lines, "en").map((t) => t.title), ["Large box", "Other 1", "Other 2"]);
  assert.deepEqual(photoLineTitles(lines, "fr").map((t) => t.title)[0], "Grande boîte");
  assert.equal(titlesList(["Large box", "Other"], "en"), "Large box and Other");
  assert.equal(titlesList(["Grande boîte", "Autre"], "fr"), "Grande boîte et Autre");
});

test("the dialog says what the owner wrote, in both languages", () => {
  const en = photoReminderCopy(["Large box"], "en");
  assert.equal(en.title, "Add a photo first?");
  assert.equal(en.body, "No photo of: Large box. With a photo, the business can send your price right away. Without one, it may have to ask you for it first.");
  assert.equal(en.addPhoto, "Add a photo");
  assert.equal(en.sendWithout, "Send without a photo");
  const fr = photoReminderCopy(["Grande boîte"], "fr");
  assert.equal(fr.title, "Ajouter une photo d’abord ?");
  assert.equal(fr.addPhoto, "Ajouter une photo");
  assert.equal(fr.sendWithout, "Envoyer sans photo");
  assert.match(fr.body, /^Pas de photo de : Grande boîte\./);
});

test("on the Laawol path the dialog says nothing about how the companies work", () => {
  assert.equal(photoReminderCopy(["Large box"], "en", true).body, "No photo of: Large box. A photo helps get your price.");
  assert.equal(photoReminderCopy(["Grande boîte"], "fr", true).body, "Pas de photo de : Grande boîte. Une photo aide à obtenir votre prix.");
  assert.equal(photoReminderCopy(["Large box"], "en", true).title, "Add a photo first?");
});

test("send now, add the photo later: the words, in both languages, with no numbers", () => {
  const en = photoLaterCopy("en");
  assert.equal(en.sendLater, "Send now, add the photo later");
  assert.equal(en.heading, "Add the photo when you have it");
  assert.equal(en.whatsapp, "Send the photo on WhatsApp");
  assert.equal(en.requestPage, "Add it from your request page");
  const fr = photoLaterCopy("fr");
  assert.equal(fr.sendLater, "Envoyer maintenant, ajouter la photo plus tard");
  assert.equal(fr.heading, "Ajoutez la photo quand vous l’avez");
  assert.equal(fr.whatsapp, "Envoyer la photo sur WhatsApp");
  for (const copy of [en, fr]) for (const text of Object.values(copy)) assert.doesNotMatch(text, /\d/);
});

test("the photo-later flag only counts while a piece still needs a photo", () => {
  const lines = [box("large", "large"), other("k2", "TV", true)];
  assert.deepEqual(photoLaterLines(lines, [PRICES_SMALL], "sea", true).map((l) => l.key), ["large"]);
  assert.deepEqual(photoLaterLines(lines, [PRICES_SMALL], "sea", false), []);
  assert.deepEqual(photoLaterLines([barrel, other("k3", "TV", true)], [PRICES_SMALL], "sea", true), []);
});
