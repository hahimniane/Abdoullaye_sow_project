import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultSendTo,
  fixErrorText,
  insideToDraft,
  parseFixPreview,
  parseFixResult,
  problemText,
  piecesFromRows,
  rowProblems,
  rowsFromPieces,
  newRow,
} from "./admin-fix-request.ts";

test("two identical barrels are one row with a count, and go back as two pieces", () => {
  const rows = rowsFromPieces([{ kind: "barrel" }, { kind: "barrel" }, { kind: "box", description: "Shoes" }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].count, 2);
  assert.deepEqual(piecesFromRows(rows, "sea"), [{ kind: "barrel" }, { kind: "barrel" }, { kind: "box", description: "Shoes" }]);
});

test("a box that is really a car becomes a car piece", () => {
  const rows = rowsFromPieces([{ kind: "box", description: "1 box" }]);
  rows[0].kind = "car";
  rows[0].make = "Toyota";
  rows[0].model = "Corolla";
  rows[0].year = "2027";
  assert.deepEqual(rowProblems(rows, "sea", 2026), []);
  assert.deepEqual(piecesFromRows(rows, "sea"), [{ kind: "car", car: { year: 2027, make: "Toyota", model: "Corolla", runs: true } }]);
});

test("a car needs make, model and a year; no more than three cars", () => {
  const row = { ...newRow("car"), make: "Toyota" };
  assert.deepEqual(rowProblems([row], "sea", 2026), ["car_invalid"]);
  const many = { ...newRow("car"), make: "A", model: "B", year: "2020", count: 4 };
  assert.deepEqual(rowProblems([many], "sea", 2026), ["too_many_cars"]);
  assert.deepEqual(rowProblems([], "sea"), ["pieces_required"]);
});

test("air: what is inside needs a model, the price paid and new or used", () => {
  const phone = { ...newRow("other"), description: "" };
  phone.inside = { ...phone.inside, picks: ["phone"], counts: { phone: 1 }, paid: { phone: "900" } };
  const problems = rowProblems([phone], "air");
  assert.ok(problems.includes("inside_condition_required"));
  assert.ok(problems.includes("inside_model_required"));
  phone.inside = { ...phone.inside, model: { phone: "iPhone 17 Pro Max" }, condition: { phone: "new" } };
  assert.deepEqual(rowProblems([phone], "air"), []);
  const [piece] = piecesFromRows([phone], "air");
  assert.deepEqual((piece.inside as { electronics: unknown[] }).electronics, [{ id: "phone", quantity: 1, paidCents: 90000, model: "iPhone 17 Pro Max", condition: "new" }]);
  // By sea nothing is asked about the inside: a description is needed instead.
  assert.deepEqual(rowProblems([phone], "sea"), ["piece_description_required"]);
});

test("stored inside facts come back as the picker's draft", () => {
  const draft = insideToDraft({ electronics: [{ id: "phone", quantity: 2, paidCents: 45050, model: "iPhone 13", condition: "used" }], goods: ["clothes"], weight: { value: 12.5, unit: "kg" } });
  assert.deepEqual(draft.picks, ["phone", "clothes"]);
  assert.equal(draft.paid.phone, "450.5");
  assert.equal(draft.counts.phone, 2);
  assert.equal(draft.weight, "12.5");
  assert.equal(draft.weightUnit, "kg");
});

test("a price-list item is kept exactly as it was", () => {
  const item = { kind: "other", priceItemId: "abc", label: "TV", quantity: 1 };
  const rows = rowsFromPieces([item]);
  assert.deepEqual(rowProblems(rows, "sea"), []);
  assert.deepEqual(piecesFromRows(rows, "sea"), [item]);
});

test("the panel ticks every company that has no copy yet", () => {
  const preview = parseFixPreview({
    companies: [
      { businessId: "a", businessName: "Keren", hasIt: true },
      { businessId: "b", businessName: "Nensona", hasIt: false, willAdd: true },
      { hasIt: false },
    ],
    closes: [{ businessId: "c", businessName: "Old" }],
  });
  assert.deepEqual(defaultSendTo(preview), ["b"]);
  assert.equal(preview.closes.length, 1);
  assert.deepEqual(parseFixPreview("junk"), { companies: [], closes: [] });
});

test("the result lists the numbers of the copies touched; junk is empty", () => {
  assert.deepEqual(parseFixResult({ updated: ["R-1"], added: ["R-2"], closed: [], failed: [{ businessId: "z" }] }), { updated: ["R-1"], added: ["R-2"], closed: [], failed: ["z"] });
  assert.deepEqual(parseFixResult(null), { updated: [], added: [], closed: [], failed: [] });
});

test("a refused fix says why", () => {
  assert.match(fixErrorText({ details: { reason: "chosen_received_or_paid" } }), /received or paid/);
  assert.match(fixErrorText({}), /not fixed/);
});

test("a too-long 'Which one?' says so, in words (2026-12-27)", () => {
  const box = { ...newRow("box"), description: "" };
  box.inside = { ...box.inside, picks: ["electronics"], counts: { electronics: 1 }, paid: { electronics: "105" }, condition: { electronics: "new" }, model: { electronics: "Andonstar 7-inch digital microscope (AD206), about 1.4 kg in its box" } };
  const problems = rowProblems([box], "air");
  assert.deepEqual(problems, ["text_too_long"]);
  assert.match(problemText(problems[0]), /too long/);
  assert.notEqual(problemText(problems[0]), "Check the items.");
});
