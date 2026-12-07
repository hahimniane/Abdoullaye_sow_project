"use strict";

// docs/PRICE_CLARITY.md: Free, quoted and list lines, the normal price, the
// saving, one total for everything (owner 2026-12-06).
const test = require("node:test");
const assert = require("node:assert/strict");

const display = require("../estimate_display");
const requests = require("../package_requests");
const cases = require("./fixtures/estimate-display-cases.json");

for (const c of cases.savings) {
  test(`savings: ${c.name}`, () => {
    assert.deepEqual(display.estimateSavings(c.estimate), c.expect);
  });
}

test("listCentsOf: stored list price wins", () => {
  assert.equal(display.listCentsOf({}, {id: "p1", listCents: 9000,
    estimateCents: 5000}), 9000);
});

test("listCentsOf: an old request reads its automatic estimate", () => {
  const request = {estimateHistory: [{auto: true, pieces: [{id: "p1",
    cents: 10000}]}, {auto: false, pieces: [{id: "p1", cents: 8000}]}]};
  assert.equal(display.listCentsOf(request, {id: "p1", estimateCents: 8000}),
      10000);
});

test("listCentsOf: never priced by a person -> the piece's own price", () => {
  assert.equal(display.listCentsOf({}, {id: "p1", estimateCents: 10000}),
      10000);
});

test("listCentsOf: a person already priced it and no list record -> null",
    () => {
      const request = {estimate: {auto: false, pieces: [{id: "p1",
        cents: 8000}]}};
      assert.equal(display.listCentsOf(request,
          {id: "p1", estimateCents: 8000}), null);
    });

// ---------------------------------------------------------------------------
// cleanEstimateInput: the server's rules for a sent price.
// ---------------------------------------------------------------------------

const NOW = Date.UTC(2026, 11, 7, 15);
const request = (extra = {}) => ({
  handoff: "bring_in", timeZone: "America/New_York",
  pieces: [
    {id: "p1", kind: "barrel", estimateCents: 10000, listCents: 10000},
    {id: "p2", kind: "box", estimateCents: null},
  ],
  ...extra,
});

test("a line at $0 is refused unless marked Free", () => {
  const bad = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 10000}, {id: "p2", cents: 0}]}, request(), NOW);
  assert.equal(bad.errors[0], "piece_price_required");
  const ok = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 10000}, {id: "p2", cents: 0, free: true}]},
  request(), NOW);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.estimate.pieces, [
    {id: "p1", cents: 10000, listCents: 10000},
    {id: "p2", cents: 0, free: true}]);
});

test("Free forces the line to $0", () => {
  const out = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 10000}, {id: "p2", cents: 500, free: true}]},
  request(), NOW);
  assert.equal(out.estimate.pieces[1].cents, 0);
  assert.equal(out.estimate.totalCents, 10000);
});

test("a quoted line keeps its normal price; a list line keeps its list price",
    () => {
      const out = requests.cleanEstimateInput({pieces: [
        {id: "p1", cents: 9000, normalCents: 99999},
        {id: "p2", cents: 4000, normalCents: 6000}]}, request(), NOW);
      assert.deepEqual(out.estimate.pieces, [
        {id: "p1", cents: 9000, listCents: 10000},
        {id: "p2", cents: 4000, normalCents: 6000}]);
    });

test("a normal price below the price is refused", () => {
  const out = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 9000}, {id: "p2", cents: 4000, normalCents: 3000}]},
  request(), NOW);
  assert.deepEqual(out.errors, ["normal_price_below"]);
});

test("one total is shared equally and marked oneTotal", () => {
  const out = requests.cleanEstimateInput({oneTotal: true, itemsCents: 25001,
    pieces: [{id: "p1"}, {id: "p2", normalCents: 20000}]}, request(), NOW);
  assert.deepEqual(out.errors, []);
  assert.equal(out.estimate.oneTotal, true);
  assert.equal(out.estimate.totalCents, 25001);
  assert.deepEqual(out.estimate.pieces.map((p) => p.cents), [12501, 12500]);
  assert.equal(out.estimate.pieces[1].normalCents, 20000);
});

test("one total needs a total above $0", () => {
  const out = requests.cleanEstimateInput({oneTotal: true, itemsCents: 0,
    pieces: [{id: "p1"}, {id: "p2"}]}, request(), NOW);
  assert.deepEqual(out.errors, ["total_required"]);
});

test("one total with the same total as before keeps the earlier shares",
    () => {
      const row = request({estimate: {version: 1, oneTotal: true,
        pieces: [{id: "p1", cents: 20000}, {id: "p2", cents: 5001}]}});
      const out = requests.cleanEstimateInput({oneTotal: true,
        itemsCents: 25001, pieces: [{id: "p1"}, {id: "p2"}]}, row, NOW);
      assert.deepEqual(out.estimate.pieces.map((p) => p.cents),
          [20000, 5001]);
    });

test("the customer's view carries the saving", () => {
  const out = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 9000}, {id: "p2", cents: 4000}]}, request(), NOW);
  const view = requests.publicRequestView("r1", request({
    estimate: {...out.estimate, version: 1}}));
  assert.equal(view.estimate.clarity.savedCents, 1000);
  assert.equal(view.estimate.clarity.normalItemsCents, 14000);
});

test("the WhatsApp total names the saving", () => {
  const out = requests.cleanEstimateInput({pieces: [
    {id: "p1", cents: 9000}, {id: "p2", cents: 4000}]}, request(), NOW);
  const values = requests.requestMessageValues(request({
    estimate: {...out.estimate, version: 1}}));
  assert.equal(values.totalEn, "$130.00 (you save $10.00)");
  assert.equal(values.totalFr, "130,00 $ (économie 10,00 $)");
  assert.ok(values.totalEn.length <= 40);
});
