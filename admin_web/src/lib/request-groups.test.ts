import assert from "node:assert/strict";
import test from "node:test";

import {
  closedLineOf,
  closedLineText,
  closedResultTile,
  groupKeyOf,
  groupPieces,
  groupPriceToPieces,
  groupSumText,
  groupTitle,
  groupTypedFromPieces,
  initialSplit,
  moreOptionsOpen,
  OPTION_ERROR_CODES,
  progressOf,
  progressStep,
  progressWords,
  type GroupInput,
  type MoreOptionsState,
} from "./request-groups.ts";
import { sendEstimatePayload } from "./package-requests.ts";

const base = { listCents: null, quantity: 1, declined: false, free: false, normal: false, byKg: false };
const input = (id: string, raw: Record<string, unknown>, extra: Partial<GroupInput> = {}): GroupInput => ({ id, raw: { id, ...raw }, ...base, ...extra });
const suitcase = (id: string, extra: Partial<GroupInput> = {}) => input(id, { kind: "suitcase", description: "Clothes" }, extra);

test("identical items share one row, in the customer's order", () => {
  const groups = groupPieces([suitcase("a"), input("b", { kind: "barrel", description: "" }), suitcase("c"), suitcase("d")]);
  assert.deepEqual(groups, [
    { id: "a", pieceIds: ["a", "c", "d"], grouped: true },
    { id: "b", pieceIds: ["b"], grouped: false },
  ]);
});

test("a different description, box size, inches, car or customer's words is another group", () => {
  assert.notEqual(groupKeyOf(suitcase("a")), groupKeyOf(input("b", { kind: "suitcase", description: "Shoes" })));
  assert.equal(groupKeyOf(suitcase("a")), groupKeyOf(input("b", { kind: "suitcase", description: "  clothes " })));
  const box = (id: string, size: string, dims: unknown = null) => input(id, { kind: "box", boxSize: size, dimsIn: dims });
  assert.notEqual(groupKeyOf(box("a", "large")), groupKeyOf(box("b", "medium")));
  assert.notEqual(groupKeyOf(box("a", "large", { l: 20, w: 16, h: 14 })), groupKeyOf(box("b", "large")));
  assert.equal(groupKeyOf(box("a", "large")), groupKeyOf(input("b", { kind: "box", price: { boxSize: "large" } })));
  const car = (id: string, vin: string) => input(id, { kind: "car", year: 2020, make: "Toyota", model: "Corolla", vin, runs: true });
  assert.notEqual(groupKeyOf(car("a", "VIN1")), groupKeyOf(car("b", "VIN2")));
  assert.equal(groupKeyOf(car("a", "vin1")), groupKeyOf(car("b", "VIN1")));
  assert.notEqual(groupKeyOf(suitcase("a")), groupKeyOf(input("b", { kind: "suitcase", description: "Clothes", said: "It is heavy" })));
  assert.notEqual(groupKeyOf(suitcase("a")), groupKeyOf(suitcase("b", { listCents: 6000 })));
});

test("free items, items with a normal price and lines of several never group", () => {
  assert.equal(groupKeyOf(suitcase("a", { free: true })), null);
  assert.equal(groupKeyOf(suitcase("a", { normal: true })), null);
  assert.equal(groupKeyOf(suitcase("a", { quantity: 3 })), null);
  const groups = groupPieces([suitcase("a"), suitcase("b", { free: true }), suitcase("c")]);
  assert.deepEqual(groups.map((g) => g.pieceIds), [["a", "c"], ["b"]]);
});

test("refused items group with refused items only, so 'We can't take it' keeps the group whole", () => {
  const all = groupPieces([suitcase("a", { declined: true }), suitcase("b", { declined: true })]);
  assert.deepEqual(all.map((g) => g.pieceIds), [["a", "b"]]);
  const some = groupPieces([suitcase("a", { declined: true }), suitcase("b")]);
  assert.deepEqual(some.map((g) => g.pieceIds), [["a"], ["b"]]);
});

test("Price separately splits a group back into one row per item", () => {
  const groups = groupPieces([suitcase("a"), suitcase("b"), suitcase("c")], new Set(["a"]));
  assert.deepEqual(groups, [
    { id: "a", pieceIds: ["a"], grouped: false },
    { id: "b", pieceIds: ["b"], grouped: false },
    { id: "c", pieceIds: ["c"], grouped: false },
  ]);
});

test("a group whose items already hold different prices opens split", () => {
  const groups = groupPieces([suitcase("a"), suitcase("b"), input("x", { kind: "barrel" }), input("y", { kind: "barrel" })]);
  assert.deepEqual([...initialSplit(groups, { a: "60", b: "70", x: "90", y: "90.00" })], ["a"]);
  assert.deepEqual([...initialSplit(groups, { a: "", b: "" })], []);
});

test("Each writes the very same text into every item", () => {
  assert.deepEqual(groupPriceToPieces("60", "each", 3, "en"), ["60", "60", "60"]);
  assert.deepEqual(groupPriceToPieces("", "each", 2, "en"), ["", ""]);
  assert.deepEqual(groupPriceToPieces("abc", "all", 2, "en"), ["abc", "abc"]);
});

test("All N together shares the total to the cent and adds up to what was typed", () => {
  assert.deepEqual(groupPriceToPieces("300", "all", 5, "en"), ["60.00", "60.00", "60.00", "60.00", "60.00"]);
  assert.deepEqual(groupPriceToPieces("100", "all", 3, "en"), ["33.34", "33.33", "33.33"]);
  assert.deepEqual(groupPriceToPieces("100", "all", 3, "fr"), ["33,34", "33,33", "33,33"]);
  assert.deepEqual(groupPriceToPieces("45", "all", 1, "en"), ["45"]);
});

test("a group price makes the same payload as typing each item", () => {
  const row = { id: "r1", pieces: [{ id: "a", kind: "suitcase", description: "Clothes" }, { id: "b", kind: "suitcase", description: "Clothes" }, { id: "c", kind: "suitcase", description: "Clothes" }] };
  const draft = { oneTotal: false, totalText: "", free: {}, normals: {}, forAll: true, declined: {} };
  const extra = { pickupFee: "", note: "", draft };
  const typedEach = sendEstimatePayload("biz", row, { a: "60", b: "60", c: "60" }, extra);
  const fromGroup = groupPriceToPieces("60", "each", 3, "en");
  const grouped = sendEstimatePayload("biz", row, { a: fromGroup[0], b: fromGroup[1], c: fromGroup[2] }, extra);
  assert.equal(JSON.stringify(grouped), JSON.stringify(typedEach));
  const all = groupPriceToPieces("100", "all", 3, "en");
  const byHand = sendEstimatePayload("biz", row, { a: "33.34", b: "33.33", c: "33.33" }, extra);
  assert.equal(JSON.stringify(sendEstimatePayload("biz", row, { a: all[0], b: all[1], c: all[2] }, extra)), JSON.stringify(byHand));
});

test("the group box opens with the items' price, or their sum for All", () => {
  assert.equal(groupTypedFromPieces(["60", "60"], "each", "en"), "60");
  assert.equal(groupTypedFromPieces(["60", "60.5"], "all", "en"), "120.50");
  assert.equal(groupTypedFromPieces(["", ""], "all", "en"), "");
  assert.equal(groupTypedFromPieces(["60", "x"], "all", "en"), "");
});

test("the sum line", () => {
  assert.equal(groupSumText("60", "each", 5, "en"), "5 × $60.00 = $300.00");
  assert.equal(groupSumText("300", "all", 5, "en"), "All 5 = $300.00");
  assert.equal(groupSumText("300", "all", 5, "fr"), "Les 5 = 300,00 $");
  assert.equal(groupSumText("", "each", 5, "en"), null);
  assert.equal(groupSumText("60", "each", 1, "en"), null);
  assert.equal(groupTitle("Suitcase", 5), "Suitcase × 5");
  assert.equal(groupTitle("Suitcase", 1), "Suitcase");
});

const closedOptions: MoreOptionsState = { oneTotal: false, free: {}, normals: {}, pickupFee: "", note: "", transitMissing: false, canMeetMissing: false, optionError: false };

test("More options stays closed until one of its fields has a value, needs an answer or has an error", () => {
  assert.equal(moreOptionsOpen(closedOptions), false);
  assert.equal(moreOptionsOpen({ ...closedOptions, free: { a: false }, normals: { a: "  " } }), false);
  assert.equal(moreOptionsOpen({ ...closedOptions, oneTotal: true }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, free: { a: true } }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, normals: { a: "80" } }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, pickupFee: "20" }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, note: "Thanks" }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, transitMissing: true }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, canMeetMissing: true }), true);
  assert.equal(moreOptionsOpen({ ...closedOptions, optionError: true }), true);
  assert.ok(OPTION_ERROR_CODES.has("normal_price_below"));
  assert.ok(!OPTION_ERROR_CODES.has("piece_price_required"));
});

test("a closed request reads one line", () => {
  assert.equal(closedLineOf({ ask: { state: "no_choice" } }), "no_choice");
  assert.equal(closedLineOf({ ask: { state: "lost" } }), "lost");
  assert.equal(closedLineOf({ ask: { state: "no_answer" } }), "no_answer");
  assert.equal(closedLineOf({ status: "declined" }), "declined");
  assert.equal(closedLineOf({ status: "expired" }), "closed");
  assert.equal(closedLineText("no_choice", "en"), "The customer did not choose anyone");
  assert.equal(closedLineText("lost", "en"), "The customer chose another company");
  assert.equal(closedLineText("declined", "en"), "You said not for us");
  for (const line of ["no_choice", "lost", "no_answer", "declined", "closed"] as const) {
    assert.notEqual(closedLineText(line, "fr"), closedLineText(line, "en"));
  }
});

test("the result tile is green only for the lowest price", () => {
  assert.deepEqual(closedResultTile({ ask: { rank: { position: 1, of: 2 } } }, "en"), { text: "Lowest of 2", good: true });
  assert.deepEqual(closedResultTile({ ask: { rank: { position: 2, of: 3 } } }, "en"), { text: "2nd lowest of 3", good: false });
  assert.deepEqual(closedResultTile({ ask: { rank: { position: 1, of: 2 } } }, "fr"), { text: "Le plus bas sur 2", good: true });
  assert.equal(closedResultTile({ ask: { rank: { position: 1, of: 1 } } }, "en"), null);
  assert.equal(closedResultTile({ ask: {} }, "en"), null);
  // Laawol collected the prices: no rank for the company (docs/LAAWOL_HANDLES.md).
  assert.equal(closedResultTile({ handledBy: "laawol", ask: { rank: { position: 1, of: 3 } } }, "en"), null);
  assert.equal(closedResultTile({ handling: { by: "laawol" }, ask: { rank: { position: 2, of: 3 } } }, "en"), null);
});

test("the 3-step progress", () => {
  assert.equal(progressStep({ priceSent: false, chosen: false, paid: false }), 0);
  assert.equal(progressStep({ priceSent: true, chosen: false, paid: false }), 1);
  assert.equal(progressStep({ priceSent: true, chosen: true, paid: false }), 2);
  assert.equal(progressStep({ priceSent: true, chosen: true, paid: true }), 3);
  assert.equal(progressOf({ status: "estimate_sent", estimate: { version: 1 } }), 1);
  assert.equal(progressOf({ status: "confirmed", estimate: { version: 2 } }), 2);
  assert.equal(progressOf({ status: "estimate_sent", estimate: { version: 1 }, ask: { state: "chosen" } }), 2);
  assert.equal(progressOf({ status: "confirmed", estimate: { version: 2 }, payNow: { status: "paid" } }), 3);
  assert.equal(progressOf({ status: "new" }), 0);
  assert.deepEqual(progressWords("en"), ["Price sent", "They choose", "They pay"]);
  assert.equal(progressWords("fr").length, 3);
});
