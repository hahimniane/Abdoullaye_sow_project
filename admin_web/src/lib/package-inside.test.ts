import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import { addOtherLine, emptySendDraft, itemsProblems, piecesFor, priceNotes, type BasketLine } from "./package-compare.ts";
import { parseDraft, serializeDraft } from "./package-draft-store.ts";
import {
  emptyInside,
  insideLines,
  modelIsPrice,
  modelGiven,
  insidePayload,
  marketPriceUrl,
  numbersOnly,
  insideProblems,
  paidText,
  readPaidGnf,
  readPaidIn,
  readInside,
  readPaidCents,
  togglePick,
  type InsideDraft,
} from "./package-inside.ts";
import { REQUEST_ERROR_MESSAGES } from "./package-requests.ts";
import { photoLineTitles } from "./package-photo-reminder.ts";

const phoneAndClothes = (): InsideDraft => {
  let d = togglePick(togglePick(emptyInside(), "phone"), "clothes");
  d = { ...d, counts: { phone: 2 }, paid: { phone: "$900" }, condition: { phone: "used" }, model: { phone: "Samsung" }, weight: "40,5" };
  return d;
};

test("prices paid read like a person types them", () => {
  assert.equal(readPaidCents("900"), 90000);
  assert.equal(readPaidCents("$1,200"), 120000);
  assert.equal(readPaidCents("450,50"), 45050);
  assert.equal(readPaidCents("450.5"), 45050);
  for (const bad of ["", "abc", "0", "-5", "1.234", "100001"]) assert.equal(readPaidCents(bad), null, bad);
});

test("an electronic item needs its price; Other needs a word; weight is optional", () => {
  assert.deepEqual(insideProblems(emptyInside()), ["inside_empty"]);
  assert.deepEqual(insideProblems(togglePick(emptyInside(), "laptop")), ["inside_paid_required", "inside_condition_required", "inside_model_required"]);
  assert.deepEqual(insideProblems({ ...togglePick(emptyInside(), "laptop"), paid: { laptop: "lots" } }), ["inside_paid_invalid", "inside_condition_required", "inside_model_required"]);
  assert.deepEqual(insideProblems(togglePick(emptyInside(), "other")), ["inside_other_required"]);
  assert.deepEqual(insideProblems(togglePick(emptyInside(), "food")), []);
  assert.deepEqual(insideProblems({ ...togglePick(emptyInside(), "food"), weight: "5000" }), ["weight_invalid"]);
  assert.deepEqual(insideProblems({ ...togglePick(emptyInside("kg"), "food"), weight: "950" }), ["weight_kg_invalid"]);
  assert.deepEqual(insideProblems(phoneAndClothes()), []);
  // Tapping a picture again takes it off.
  assert.deepEqual(togglePick(togglePick(emptyInside(), "shoes"), "shoes").picks, []);
});

test("the payload is the server's shape, in picture order", () => {
  const d = togglePick(phoneAndClothes(), "other");
  assert.deepEqual(insidePayload({ ...d, otherText: "  rice   cooker " }), {
    electronics: [{ id: "phone", quantity: 2, paidCents: 90000, model: "Samsung", condition: "used" }],
    goods: ["clothes", "other"],
    otherText: "rice cooker",
    weight: { value: 40.5, unit: "lb" },
  });
});

const option = { businessId: "b", routes: { air: null, sea: null } } as unknown as Parameters<typeof piecesFor>[1];

test("air: a package is checked by its pictures and sends them; sea is unchanged", () => {
  const [line] = addOtherLine([], "box") as Extract<BasketLine, { type: "other" }>[];
  assert.deepEqual(itemsProblems([line], "air"), ["inside_empty"]);
  assert.deepEqual(itemsProblems([line], "sea"), ["piece_description_required"]);
  const air = { ...line, description: "old words", inside: phoneAndClothes() };
  assert.deepEqual(itemsProblems([air], "air"), []);
  const [piece] = piecesFor([air], option, "air");
  assert.equal(piece.description, "", "the server writes the words");
  assert.deepEqual(piece.inside?.electronics, [{ id: "phone", quantity: 2, paidCents: 90000, model: "Samsung", condition: "used" }]);
  const named = priceNotes(option, [{ ...air, description: "" }], "air", null, false).waitingItems[0];
  assert.deepEqual([named.en, named.fr], ["Phone, Clothes", "Téléphone, Vêtements"], "the business will price: what is inside, not Other");
  const [seaPiece] = piecesFor([{ ...air, kind: "other" }], option, "sea");
  assert.equal(seaPiece.description, "old words");
  assert.equal(seaPiece.inside, undefined);
});

test("a kept draft keeps what is inside", () => {
  const [line] = addOtherLine([], "box") as Extract<BasketLine, { type: "other" }>[];
  const draft = { ...emptySendDraft({ name: "Fatou", phone: "+16465550100" }), countryId: "guinea", shipMode: "air" as const, lines: [{ ...line, inside: phoneAndClothes() }] };
  const text = serializeDraft(draft, "items", "all", 1_000_000);
  assert.ok(text);
  const back = parseDraft(text, "all", 1_000_500);
  const kept = back?.draft.lines[0];
  assert.ok(kept && kept.type === "other");
  assert.deepEqual(kept.inside?.picks, ["phone", "clothes"]);
  assert.equal(kept.inside?.paid.phone, "$900");
  assert.equal(kept.inside?.counts.phone, 2);
  assert.equal(kept.inside?.condition?.phone, "used");
  assert.equal(kept.inside?.weight, "40,5");
});

test("staff read what is inside, in English and French", () => {
  const inside = readInside({ electronics: [{ id: "phone", quantity: 1, paidCents: 90000 }, { id: "gold", quantity: 1, paidCents: 1 }], goods: ["clothes", "shoes"], weight: { value: 40, unit: "lb" } });
  assert.ok(inside);
  assert.deepEqual(insideLines(inside, "en"), { electronics: ["Phone (model not given) · bought for $900"], goods: "Clothes, Shoes", weight: "Customer says about 40 lb" });
  assert.deepEqual(insideLines(inside, "fr"), { electronics: ["Téléphone (modèle non précisé) · acheté $900"], goods: "Vêtements, Chaussures", weight: "Le client dit environ 40 lb" });
  assert.equal(readInside({ electronics: [], goods: [] }), null);
  assert.equal(readInside("phone"), null);
});

test("every new code has words, and every new string has French", () => {
  for (const code of ["inside_invalid", "inside_empty", "inside_quantity_invalid", "inside_paid_required", "inside_paid_invalid", "inside_condition_required", "inside_condition_invalid", "inside_other_required"]) {
    const words = (REQUEST_ERROR_MESSAGES as Record<string, string>)[code];
    assert.ok(words, code);
    assert.notEqual(translateValue(words, "fr"), words, `French for ${code}`);
  }
  const sources = [
    readFileSync(new URL("../components/package-inside-picker.tsx", import.meta.url), "utf8"),
    readFileSync(new URL("../components/business/request-inside-detail.tsx", import.meta.url), "utf8"),
  ].join("\n");
  for (const english of [
    "What is inside?", "Tap every picture that fits.", "Phones and electronics", "Priced on the price you bought it for.",
    "What price did you buy it for?", "What price did you buy one for?", "Everything else", "Weighed when you bring it.",
    "What is the other thing?", "Do you know the weight?", "(optional)", "If you write it, the business can tell you the price before you come.",
    "Tap what is inside.", "Write the price you paid.", "New or second hand?", "Brand new", "Second hand", "Tap new or second hand.", "Inside", "Price it on the value.", "Weigh it at drop-off.",
    "Write the real price you paid. The business can check it.", "If it gets lost, you cannot get back more than this price.", "See today’s price",
  ]) {
    assert.ok(sources.includes(english), `still used: ${english}`);
    assert.notEqual(translateValue(english, "fr"), english, `French for: ${english}`);
  }
});

test("the business looks up today's price by the model, never by anything else", () => {
  const url = (row: Parameters<typeof marketPriceUrl>[0]) => { const link = marketPriceUrl(row); return link && new URL(link).searchParams.get("q"); };
  assert.equal(url({ id: "phone", quantity: 1, paidCents: 20000, condition: "used", model: "Samsung Galaxy S24" }), "Samsung Galaxy S24 used price");
  assert.equal(url({ id: "phone", quantity: 2, paidCents: 20000, condition: "new", model: "iPhone 13 & case" }), "iPhone 13 & case price");
  assert.equal(url({ id: "phone", quantity: 1, paidCents: 20000 }), "");
  assert.equal(url({ id: "phone", quantity: 1, paidCents: 20000, model: "Samsung" }), "", "a brand alone has no price");
});

test("the photo reminder names an air package by its pictures, not 'Box'", () => {
  const [line] = addOtherLine([], "box") as Extract<BasketLine, { type: "other" }>[];
  const air = { ...line, inside: phoneAndClothes() };
  assert.deepEqual(photoLineTitles([air], "fr").map((t) => t.title), ["Téléphone (Samsung), Vêtements"]);
  assert.deepEqual(photoLineTitles([air], "en").map((t) => t.title), ["Phone (Samsung), Clothes"]);
});

test("Which one? goes in the payload only when typed, trimmed, and a draft keeps it", () => {
  let d = togglePick(togglePick(emptyInside(), "phone"), "laptop");
  d = { ...d, paid: { phone: "600", laptop: "400" }, model: { phone: "  iPhone   13 ", laptop: "   " }, condition: { phone: "new", laptop: "used" } };
  const payload = insidePayload(d);
  assert.deepEqual(payload.electronics, [
    { id: "phone", quantity: 1, paidCents: 60000, model: "iPhone 13", condition: "new" },
    { id: "laptop", quantity: 1, paidCents: 40000, condition: "used" },
  ]);
  assert.deepEqual(insideProblems(d), ["inside_model_required"], "a laptop needs its brand or model (R-XNVZF)");
  assert.deepEqual(insideProblems({ ...d, model: { phone: "x".repeat(41), laptop: "HP 15" } }), ["text_too_long"]);
  const [line] = addOtherLine([], "box") as Extract<BasketLine, { type: "other" }>[];
  const draft = { ...emptySendDraft({ name: "Fatou", phone: "+16465550100" }), countryId: "guinea", shipMode: "air" as const, lines: [{ ...line, inside: d }] };
  const text = serializeDraft(draft, "items", "all", 1_000_000);
  assert.ok(text);
  const kept = parseDraft(text, "all", 1_000_500)?.draft.lines[0];
  assert.ok(kept && kept.type === "other");
  assert.equal(kept.inside?.model?.phone, "  iPhone   13 ");
});

test("staff read the model in English and French", () => {
  const inside = readInside({ electronics: [{ id: "phone", quantity: 1, paidCents: 60000, model: "iPhone 13" }, { id: "tablet", quantity: 2, paidCents: 20000 }], goods: [] });
  assert.ok(inside);
  assert.deepEqual(insideLines(inside, "en").electronics, ["Phone (iPhone 13) · bought for $600", "2 × Tablet (model not given) · bought for $200 each"]);
  assert.deepEqual(insideLines(inside, "fr").electronics, ["Téléphone (iPhone 13) · acheté $600", "2 × Tablette (modèle non précisé) · achetés $200 chacun"]);
  const src = readFileSync(new URL("../components/package-inside-picker.tsx", import.meta.url), "utf8");
  for (const english of ["Which one?", "e.g. HP 15", "e.g. iPad 9", "e.g. PlayStation 5"]) {
    assert.ok(src.includes(english), english);
    assert.equal(translateValue(english, "fr"), { "Which one?": "Lequel ?", "e.g. iPhone 13": "ex. iPhone 13", "e.g. HP 15": "ex. HP 15", "e.g. iPad 9": "ex. iPad 9", "e.g. PlayStation 5": "ex. PlayStation 5" }[english]);
  }
});

test("a price paid in Guinean francs: whole francs, any separators, its own text", () => {
  assert.equal(readPaidGnf("8000000"), 800000000);
  assert.equal(readPaidGnf("8 000 000"), 800000000);
  assert.equal(readPaidGnf("8.000.000 GNF"), 800000000);
  assert.equal(readPaidGnf("8,000,000"), 800000000);
  assert.equal(readPaidGnf("abc"), null);
  assert.equal(readPaidGnf("0"), null);
  assert.equal(readPaidIn("450", "USD"), 45000);
  assert.equal(readPaidIn("450", undefined), 45000);
  assert.equal(paidText({ paidCents: 800000000, currency: "GNF" }, "en"), "8,000,000 GNF");
  assert.equal(paidText({ paidCents: 800000000, currency: "GNF" }, "fr"), "8 000 000 GNF");
  assert.equal(paidText({ paidCents: 45000 }, "en"), "$450");
});

test("the price box keeps figures, never letters", () => {
  assert.equal(numbersOnly("nine900abc"), "900");
  assert.equal(numbersOnly("$1,200.50"), "1,200.50");
  assert.equal(numbersOnly("12.3.4"), "12.34");
  assert.equal(numbersOnly("450,50"), "450,50");
  assert.equal(numbersOnly("abc"), "");
  const src = readFileSync(new URL("../components/package-inside-picker.tsx", import.meta.url), "utf8");
  assert.match(src, /\[id\]: numbersOnly\(event\.target\.value\)/);
});

test("staff read new or second hand in English and French", () => {
  const inside = readInside({ electronics: [{ id: "phone", quantity: 1, paidCents: 60000, model: "iPhone 13", condition: "used" }, { id: "tablet", quantity: 2, paidCents: 20000, condition: "new" }, { id: "laptop", quantity: 1, paidCents: 100, condition: "broken" }], goods: [] });
  assert.ok(inside);
  assert.deepEqual(insideLines(inside, "en").electronics, ["Phone (iPhone 13) · second hand · bought for $600", "2 × Tablet (model not given) · new · bought for $200 each", "Laptop (model not given) · bought for $1"]);
  assert.deepEqual(insideLines(inside, "fr").electronics, ["Téléphone (iPhone 13) · d’occasion · acheté $600", "2 × Tablette (modèle non précisé) · état neuf · achetés $200 chacun", "Ordinateur portable (modèle non précisé) · acheté $1"]);
});

test("a price typed as the model is not shown as the model, also on requests already stored (R-7GHKT)", () => {
  const inside = readInside({ electronics: [{ id: "phone", quantity: 1, paidCents: 130000, model: "1300" }, { id: "tablet", quantity: 1, paidCents: 30000, model: "$300" }, { id: "electronics", quantity: 1, paidCents: 5000 }], goods: ["clothes"], weight: { value: 2.2, unit: "kg" } });
  assert.ok(inside);
  assert.deepEqual(insideLines(inside, "en").electronics, ["Phone (model not given) · bought for $1,300", "Tablet (model not given) · bought for $300", "Other electronics · bought for $50"]);
  assert.equal(insideLines(inside, "fr").electronics[0], "Téléphone (modèle non précisé) · acheté $1,300");
  assert.equal(insideLines(inside, "fr").weight, "Le client dit environ 2,2 kg");
  assert.equal(marketPriceUrl(inside.electronics[0]), "");
  assert.equal(modelIsPrice("13", 130000), false);
  assert.equal(modelIsPrice("1,300", 130000), true);
});

test("a phone, tablet or laptop needs its brand or model (R-XNVZF)", () => {
  assert.equal(modelGiven("phone", "", 20000), false);
  assert.equal(modelGiven("phone", "   ", 20000), false);
  assert.equal(modelGiven("tablet", "300", 30000), false);
  assert.equal(modelGiven("laptop", "$1,300", 130000), false);
  assert.equal(modelGiven("phone", "Samsung", 20000), true);
  assert.equal(modelGiven("phone", "iPhone 13", 20000), true);
  assert.equal(modelGiven("electronics", "", 20000), true);
  const draft: InsideDraft = { ...emptyInside(), picks: ["phone"], paid: { phone: "200" }, condition: { phone: "used" } };
  assert.ok(insideProblems(draft).includes("inside_model_required"));
  assert.ok(!insideProblems({ ...draft, model: { phone: "Tecno Spark 20" } }).includes("inside_model_required"));
  assert.equal(translateValue("Write the brand and model of each phone, tablet or laptop.", "fr"), "Écrivez la marque et le modèle de chaque téléphone, tablette ou ordinateur.");
  assert.equal(REQUEST_ERROR_MESSAGES.inside_model_required, "Write the brand and model of each phone, tablet or laptop.");
});
