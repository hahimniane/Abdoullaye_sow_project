import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { clarityOf, discountIsForAll, normalPriceOfRow, sendLessChanged, sendLessCount, sendLessOf, sendLessTotal } from "./estimate-display.ts";
import { estimateDraftExtras, receivePrefillCents, requestDiscountForAll, requestForAllSavedCents, requestListChange, sendEstimatePayload } from "./package-requests.ts";

// docs/DISCOUNT_FOR_EVERYTHING.md (owner 2026-12-16). The server is the
// authority: its cases run here as they are.
type Row = Record<string, unknown>;
const fixtureUrl = new URL("../../../my_flutter_app/functions/test/fixtures/discount-for-everything-cases.json", import.meta.url);
const cases = JSON.parse(readFileSync(fixtureUrl, "utf8")) as {
  forAll: Array<{ name: string; estimate: Row & { pieces: Row[]; oneTotal?: boolean }; forAll: boolean; normal: number[] }>;
  sendLess: Array<{ name: string; request: Row & { pieces: Row[]; estimate: Row }; options: Row; picks: Array<{ id: string; quantity: number }>; totalCents: number }>;
};

for (const c of cases.forAll) {
  test(`shared case, for everything: ${c.name}`, () => {
    assert.equal(discountIsForAll(c.estimate), c.forAll);
    assert.deepEqual(c.estimate.pieces.map((row) => normalPriceOfRow(row, c.estimate.oneTotal === true)), c.normal);
  });
}

for (const c of cases.sendLess) {
  test(`shared case, send less: ${c.name}`, () => {
    const options = sendLessOf(c.options);
    assert.ok(options);
    const kept = Object.fromEntries(c.picks.map((pick) => [pick.id, pick.quantity]));
    // The price the page shows before the tap is the one the server writes.
    assert.equal(sendLessTotal(options, kept), c.totalCents);
    assert.equal(sendLessChanged(options, kept), true);
  });
}

test("the page offers nothing when the server sends nothing", () => {
  assert.equal(sendLessOf(null), null);
  assert.equal(sendLessOf({ rows: [] }), null);
  assert.equal(clarityOf({ pieces: [], forAll: true })?.forAll, true);
  assert.equal(clarityOf({ pieces: [] })?.forAll, false);
});

test("keeping everything changes nothing; counts follow the buttons", () => {
  const options = sendLessOf(cases.sendLess[1].options);
  assert.ok(options);
  const all = { p1: 1, p2: 2 };
  assert.equal(sendLessChanged(options, all), false);
  assert.equal(sendLessCount(options, all), 3);
  assert.equal(sendLessCount(options, { p1: 0, p2: 1 }), 1);
  // Only the pickup fee is left when everything is taken off.
  assert.equal(sendLessTotal(options, { p1: 0, p2: 0 }), 2000);
  // A number past the row's own is held at the row's own.
  assert.equal(sendLessTotal(options, { p1: 5, p2: 9 }), 28000);
});

const request = cases.sendLess[0].request;

test("Received: with a piece missing the form opens at the normal prices", () => {
  assert.equal(requestDiscountForAll(request), true);
  assert.equal(requestForAllSavedCents(request), 6000);
  assert.equal(receivePrefillCents(request).get("p1"), 8500);
  assert.equal(receivePrefillCents(request, { partial: true }).get("p1"), 10000);
  assert.equal(receivePrefillCents(request, { partial: true }).get("p5"), 16000);
  const plain = { ...request, estimate: { ...request.estimate, forAll: false } };
  assert.equal(receivePrefillCents(plain, { partial: true }).get("p1"), 8500);
  assert.equal(requestForAllSavedCents(plain), 0);
});

test("the tick starts on, and stays off only after a discount sent without it", () => {
  assert.equal(estimateDraftExtras({ ...request, estimate: null }, false, "en").forAll, true);
  assert.equal(estimateDraftExtras(request, false, "en").forAll, true);
  const unticked = { ...request, estimate: { ...request.estimate, forAll: false } };
  assert.equal(estimateDraftExtras(unticked, false, "en").forAll, false);
  // The last price had no discount: a new discount starts ticked.
  const full = { ...request, estimate: { version: 1, pieces: [{ id: "p1", cents: 10000, listCents: 10000 }] } };
  assert.equal(estimateDraftExtras(full, false, "en").forAll, true);
});

test("the payload carries the tick", () => {
  const row = { id: "r1", handoff: "bring", pieces: [{ id: "p1", kind: "barrel", description: "", listCents: 10000, estimateCents: 10000 }], estimate: null };
  const draft = { ...estimateDraftExtras(row, false, "en"), oneTotal: false };
  const sent = sendEstimatePayload("b1", row, { p1: "90" }, { pickupFee: "", note: "", draft });
  assert.equal(sent.payload?.forAll, true);
  const off = sendEstimatePayload("b1", row, { p1: "90" }, { pickupFee: "", note: "", draft: { ...draft, forAll: false } });
  assert.equal(off.payload?.forAll, undefined);
});

test("the console knows the customer changed the list", () => {
  assert.equal(requestListChange(request), null);
  const changed = { ...request, estimate: { totalCents: 36000, pieces: [], listChange: { savedCents: 6000, fromTotalCents: 50000 } } };
  assert.deepEqual(requestListChange(changed), { savedCents: 6000, fromTotalCents: 50000, totalCents: 36000 });
});
