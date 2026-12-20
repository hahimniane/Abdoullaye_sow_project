import assert from "node:assert/strict";
import test from "node:test";

import { lineTotalTexts, openRowDrafts, quotedRowQuantity, rowDraftFromTotals, rowModeWords, rowSumText, rowTotalCents, rowTotalText } from "./estimate-row-price.ts";
import { draftTotalCents, sendEstimatePayload } from "./package-requests.ts";

const threeLarge = { id: "p1", kind: "box", boxSize: "large", description: "3 × Large box" };

test("a line counts as several only when the business types its price", () => {
  assert.equal(quotedRowQuantity(threeLarge, null, "en"), 3);
  // Priced from the price list: the system already multiplies, nothing is typed.
  assert.equal(quotedRowQuantity(threeLarge, 12000, "en"), 1);
  assert.equal(quotedRowQuantity({ id: "p2", kind: "box", boxSize: "large", description: "Large box" }, null, "en"), 1);
  assert.equal(quotedRowQuantity({ id: "p3", kind: "other", description: "3 × chairs" }, null, "en"), 1);
  assert.equal(quotedRowQuantity({ id: "p4", kind: "box", boxSize: "medium", price: { quantity: 4 } }, null, "en"), 4);
});

test("the price of one is multiplied; the price of all is taken as it is", () => {
  assert.equal(rowTotalCents("40", "each", 3), 12000);
  assert.equal(rowTotalCents("40", "all", 3), 4000);
  assert.equal(rowTotalCents("33,50", "each", 2), 6700);
  assert.equal(rowTotalCents("abc", "each", 3), null);
  assert.equal(rowTotalText("40", "each", 3, "en"), "120.00");
  assert.equal(rowTotalText("40", "each", 3, "fr"), "120,00");
  assert.equal(rowTotalText("40", "all", 3, "en"), "40");
  // Blank stays blank and nonsense is passed on, so the usual check still speaks.
  assert.equal(rowTotalText("", "each", 3, "en"), "");
  assert.equal(rowTotalText("abc", "each", 3, "en"), "abc");
  assert.equal(rowTotalText("40", "each", 1, "en"), "40");
});

test("the line says what it comes to", () => {
  assert.equal(rowSumText("40", "each", 3, "en"), "3 × $40.00 = $120.00");
  assert.equal(rowSumText("40", "each", 3, "fr"), "3 × 40,00 $ = 120,00 $");
  assert.equal(rowSumText("40", "all", 3, "en"), null);
  assert.equal(rowSumText("", "each", 3, "en"), null);
  assert.equal(rowSumText("0", "each", 3, "en"), null);
});

test("a saved total opens as Each when it divides evenly, else as All together", () => {
  assert.deepEqual(rowDraftFromTotals(["120.00", ""], 3, "en"), { mode: "each", typed: ["40.00", ""] });
  assert.deepEqual(rowDraftFromTotals(["100.00", ""], 3, "en"), { mode: "all", typed: ["100.00", ""] });
  // The price divides but the normal price does not: the line stays whole.
  assert.deepEqual(rowDraftFromTotals(["120.00", "200.00"], 3, "en"), { mode: "all", typed: ["120.00", "200.00"] });
  assert.deepEqual(rowDraftFromTotals(["120,00", "150,00"], 3, "fr"), { mode: "each", typed: ["40,00", "50,00"] });
  // Nothing saved yet: a business thinks per box.
  assert.deepEqual(rowDraftFromTotals(["", ""], 3, "en"), { mode: "each", typed: ["", ""] });
  assert.deepEqual(rowDraftFromTotals(["45.00"], 1, "en"), { mode: "all", typed: ["45.00"] });
});

test("the words name the count, in both languages", () => {
  assert.equal(rowModeWords(3, "en").all, "All 3 together");
  assert.equal(rowModeWords(3, "en").priceEach, "Price for 1 ($)");
  assert.equal(rowModeWords(3, "fr").all, "Les 3 ensemble");
  assert.equal(rowModeWords(3, "fr").priceAll, "Prix pour les 3 ($)");
});

test("three boxes at $40 each reach the customer as $120", () => {
  const row = { id: "r1", status: "requested", handoff: "bring_in", pieces: [threeLarge] };
  const prices = { p1: rowTotalText("40", "each", 3, "en") };
  assert.equal(draftTotalCents(row, prices, ""), 12000);
  const { payload, error } = sendEstimatePayload("b1", row, prices, { pickupFee: "", note: "" });
  assert.equal(error, "");
  assert.deepEqual((payload as { pieces: unknown[] }).pieces, [{ id: "p1", cents: 12000 }]);
});

test("the editor opens each line of several its own way and sends whole-line totals", () => {
  const barrel = { id: "p0", kind: "barrel" };
  const twoMedium = { id: "p2", kind: "box", boxSize: "medium", description: "2 × Medium box" };
  const raw = [barrel, threeLarge, twoMedium];
  const lists = new Map<string, number | null>([["p0", 10000], ["p1", null], ["p2", null]]);
  const opened = openRowDrafts(raw, lists, { p0: "100.00", p1: "120.00", p2: "75.01" }, { p1: "150.00" }, "en");
  assert.deepEqual(opened.modes, { p1: "each", p2: "all" });
  assert.deepEqual(opened.prices, { p0: "100.00", p1: "40.00", p2: "75.01" });
  assert.deepEqual(opened.normals, { p1: "50.00" });
  // Back to totals: exactly what was saved.
  assert.deepEqual(lineTotalTexts(raw, lists, opened.prices, opened.modes, "en"), { p0: "100.00", p1: "120.00", p2: "75.01" });
  assert.deepEqual(lineTotalTexts(raw, lists, opened.normals, opened.modes, "en"), { p1: "150.00" });
  // Flipping the choice keeps the typed number: $40 for all three.
  const flipped: Record<string, "each" | "all"> = { p1: "all", p2: "all" };
  assert.deepEqual(lineTotalTexts(raw, lists, opened.prices, flipped, "en").p1, "40.00");
});
