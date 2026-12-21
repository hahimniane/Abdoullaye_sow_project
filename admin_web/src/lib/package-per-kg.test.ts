import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { offerBadges, offerPriceText, raiseLineText, type AskOffer } from "./package-ask.ts";
import {
  costOf,
  deviceBoxLabel,
  deviceLines,
  kgText,
  lowerUsedText,
  neverHigher,
  openPerKgDraft,
  perKgPayload,
  perKgScope,
  perKgText,
  perKgUnknownText,
  readPerKgDraft,
  readPerKgView,
  readTenths,
  readWeighed,
  roundMoney,
  sharesOf,
  totalAt,
  weightAtText,
  type PerKg,
  type PerKgDraft,
} from "./package-per-kg.ts";
import { isPriceRaise, sendEstimatePayload } from "./package-requests.ts";

const cases = JSON.parse(readFileSync(new URL("../../../my_flutter_app/functions/test/fixtures/per-kg-cases.json", import.meta.url), "utf8"));
const TIERED = { cents: 1200, lower: { fromTenths: 200, cents: 1000 } };
const bag = (id: string, weight?: { value: number; unit: string }, phone = false) => ({
  id, kind: "box", description: "Bag",
  inside: { electronics: phone ? [{ id: "phone", quantity: 1, paidCents: 40000 }] : [], goods: [{ id: "clothes" }], ...(weight ? { weight } : {}) },
});
const request = (pieces: unknown[], extra = {}) => ({ id: "r1", shipMode: "air", handoff: "bring_in", pieces, ...extra });
const draft = (change: Partial<PerKgDraft> = {}): PerKgDraft => ({ on: true, price: "12", lowerOn: true, from: "20", lowerPrice: "10", devices: {}, normals: {}, remember: true, ...change });

for (const c of cases.cost) {
  test(`cost, as on the server: ${c.name}`, () => {
    assert.deepEqual(costOf(c.perKg, c.tenths), { cents: c.cents, rateCents: c.rateCents, lowerUsed: c.lowerUsed });
  });
}

test("the words the customer reads", () => {
  assert.equal(perKgText(TIERED, "en"), "$12 per kg. From 20 kg: $10 per kg.");
  assert.equal(perKgText(TIERED, "fr"), "12 $ par kg. À partir de 20 kg : 10 $ par kg.");
  assert.equal(weightAtText(TIERED, 235, "en"), "23.5 kg at $10");
  assert.equal(weightAtText(TIERED, 235, "fr"), "23,5 kg à 10 $");
  assert.equal(weightAtText(TIERED, 190, "en"), "19 kg");
  assert.equal(lowerUsedText(TIERED, 235, "en"), "Lower price used, because it is 20 kg or more.");
  assert.equal(lowerUsedText(TIERED, 190, "en"), "Never more than the price of 20 kg.");
  assert.equal(lowerUsedText(TIERED, 100, "en"), "");
  assert.equal(roundMoney(120000, "en"), "$1,200");
  assert.equal(roundMoney(3482, "fr"), "34,82 $");
  assert.equal(kgText(235, "fr"), "23,5 kg");
});

test("the weight: kilos, pounds, or not known", () => {
  assert.equal(perKgScope(request([bag("p1", { value: 25, unit: "kg" })])).tenths, 250);
  assert.equal(perKgScope(request([bag("p1", { value: 50, unit: "lb" })])).tenths, 227);
  assert.equal(perKgScope(request([bag("p1")])).tenths, null);
  assert.deepEqual(perKgScope(request([bag("p1")], { shipMode: "sea" })).weighedIds, []);
  assert.deepEqual(perKgScope(request([bag("p1"), bag("p2")]), { p2: true }).weighedIds, ["p1"]);
});

test("the form: what is missing is said, commas work", () => {
  const scope = perKgScope(request([bag("p1", undefined, true)]));
  assert.equal(readPerKgDraft(draft({ price: "" }), scope).error, "per_kg_invalid");
  assert.equal(readPerKgDraft(draft({ from: "" }), scope).error, "per_kg_lower_invalid");
  assert.equal(readPerKgDraft(draft({ lowerPrice: "12" }), scope).error, "per_kg_lower_not_lower");
  assert.equal(readPerKgDraft(draft(), scope).error, "per_kg_devices_required");
  const { perKg } = readPerKgDraft(draft({ price: "12,50", devices: { "p1|phone": "40" } }), scope);
  assert.deepEqual(perKgPayload(perKg as PerKg, true), { cents: 1250, lower: { fromTenths: 200, cents: 1000 }, devices: [{ pieceId: "p1", id: "phone", cents: 4000 }], remember: true });
  assert.equal(readTenths("23,5"), 235);
  assert.equal(readTenths("0"), null);
});

test("the payload prices only the pieces that are not weighed", () => {
  const { perKg } = readPerKgDraft(draft(), perKgScope(request([bag("p1")])));
  const { payload } = sendEstimatePayload("b", request([]), {}, { pickupFee: "", note: "", perKg: perKgPayload(perKg as PerKg, false) });
  assert.deepEqual(payload?.pieces, []);
  assert.deepEqual(payload?.perKg, { cents: 1200, lower: TIERED.lower, remember: false });
});

test("the form opens per kg for a new request, and on what was sent before", () => {
  assert.equal(openPerKgDraft(request([bag("p1")]), "en").on, true);
  assert.equal(openPerKgDraft(request([bag("p1")], { estimate: { version: 1, totalCents: 9000 } }), "en").on, false);
  const again = openPerKgDraft(request([bag("p1")], { estimate: { version: 1, totalCents: 12000, perKg: { ...TIERED, tenths: null, weighedIds: ["p1"], deviceIds: [], devicesCents: 0 } } }), "fr");
  assert.deepEqual([again.on, again.price, again.from, again.lowerPrice], [true, "12", "20", "10"]);
});

test("a raise: dearer at any weight; another kind of price is not one", () => {
  const e = (price: typeof TIERED | { cents: number; lower: null }) => ({ perKg: { ...price, tenths: null, weighedIds: ["p1"], deviceIds: [], devicesCents: 0, devices: [] }, totalCents: price.cents * 10 });
  assert.equal(neverHigher(e(TIERED), e({ cents: 1200, lower: null })), false);
  assert.equal(neverHigher(e({ cents: 1200, lower: null }), e(TIERED)), true);
  assert.equal(isPriceRaise(request([bag("p1")], { estimate: { version: 1, totalCents: 12000, perKg: TIERED } }), 50000, {}), false);
  assert.equal(raiseLineText(12000, 15000, "en", "10 kg"), "Price corrected: was $120.00, now $150.00 for 10 kg.");
});

test("the scale's price is shared between the bags to the cent", () => {
  const perKg = { ...TIERED, tenths: null, weighedIds: ["p1", "p2", "p3"], deviceIds: ["p3"], devicesCents: 4000, devices: [] };
  const shares = sharesOf(perKg, 33);
  assert.equal([...shares.values()].reduce((a, b) => a + b, 0), 3960 + 4000);
});

test("the customer's cards: words without a weight, and an honest lowest price", () => {
  const view = (cents: number, lower: unknown) => readPerKgView({ cents, lower, tenths: null, devicesCents: 0, fixedCents: 0, weighedIds: ["p1"] });
  const a = view(1200, TIERED.lower);
  const b = view(1100, null);
  assert.equal(perKgUnknownText(a, "en"), "$12 per kg. From 20 kg: $10 per kg");
  assert.equal(offerPriceText({ totalCents: 12000, perKg: a }, "en"), "$12 per kg. From 20 kg: $10 per kg");
  assert.equal(totalAt(a!, 250), 25000);
  const offer = (requestId: string, totalCents: number, perKg: unknown) => ({ requestId, totalCents, perKg, state: "priced", declined: [], leftOut: "", departureKey: "", coversLoss: false }) as unknown as AskOffer;
  // $11 is lower at 10 kg, $12 then $10 at 25 kg: nobody is "the lowest".
  assert.deepEqual(offerBadges([offer("a", 12000, a), offer("b", 11000, b)]), { a: "", b: "" });
  const c = view(900, null);
  assert.equal(offerBadges([offer("a", 12000, a), offer("c", 9000, c)]).c, "lowest");
  // One total against a price per kg cannot be compared without a weight.
  assert.equal(offerBadges([offer("a", 12000, a), offer("d", 9000, null)]).d, "");
});

test("what the scale said is read safely", () => {
  assert.equal(readWeighed(null), null);
  assert.equal(readWeighed({ tenths: 235, kgCents: null, totalCents: 20000 })?.kgCents, null);
});

test("a phone and a tablet: a box each, a line each (R-3DXQF)", () => {
  const two = request([{ ...bag("p1", { value: 2.2, unit: "kg" }), inside: { electronics: [{ id: "phone", quantity: 1, model: "iPhone 13" }, { id: "tablet", quantity: 2 }], goods: ["clothes"], weight: { value: 2.2, unit: "kg" } } }]);
  const scope = perKgScope(two);
  assert.deepEqual(scope.deviceRows.map((row) => deviceBoxLabel(row, "en")), ["Price for: Phone (iPhone 13)", "Price for: 2 × Tablet"]);
  assert.equal(deviceBoxLabel(scope.deviceRows[1], "fr"), "Prix pour : 2 × Tablette");
  const typed = { "p1|phone": "60" };
  assert.equal(readPerKgDraft(draft({ devices: typed }), scope).error, "per_kg_devices_required");
  const { perKg } = readPerKgDraft(draft({ devices: { ...typed, "p1|tablet": "30" } }), scope);
  assert.equal(perKg?.devicesCents, 9000);
  assert.equal(sharesOf(perKg as PerKg, 22).get("p1"), costOf(TIERED, 22).cents + 9000);
  assert.deepEqual(deviceLines(perKg as PerKg, "fr"), [{ label: "Téléphone", cents: 6000, normalCents: null }, { label: "2 × Tablette", cents: 3000, normalCents: null }]);
  // A price sent before: each box again, or empty when one price was for both.
  const sent = (devices?: unknown) => ({ ...two, estimate: { version: 1, totalCents: 1, perKg: { ...perKg, devices } } });
  assert.deepEqual(openPerKgDraft(sent(perKg?.devices), "en").devices, { "p1|phone": "60", "p1|tablet": "30" });
  assert.deepEqual(openPerKgDraft(sent(undefined), "en").devices, {});
  assert.deepEqual(deviceLines({ devices: [], devicesCents: 9000 }, "en"), [{ label: "Phone or device", cents: 9000, normalCents: null }]);
  // "Normal price" per device (owner 2026-12-21): sent, kept, shown crossed out; never below the price.
  assert.equal(readPerKgDraft(draft({ devices: { ...typed, "p1|tablet": "30" }, normals: { "p1|phone": "50" } }), scope).error, "normal_price_below");
  const withNormal = readPerKgDraft(draft({ devices: { ...typed, "p1|tablet": "30" }, normals: { "p1|phone": "90" } }), scope).perKg as PerKg;
  assert.deepEqual(perKgPayload(withNormal, true).devices, [{ pieceId: "p1", id: "phone", cents: 6000, normalCents: 9000 }, { pieceId: "p1", id: "tablet", cents: 3000 }]);
  assert.deepEqual(openPerKgDraft(sent(withNormal.devices), "en").normals, { "p1|phone": "90" });
  assert.deepEqual(deviceLines({ devices: withNormal.devices, devicesCents: 9000 }, "en").map((l) => l.normalCents), [9000, null]);
});
