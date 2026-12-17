"use strict";

// docs/DISCOUNT_FOR_EVERYTHING.md (owner 2026-12-16): a discount given
// because the customer sends a lot holds only while everything comes.
const test = require("node:test");
const assert = require("node:assert/strict");

const display = require("../estimate_display");
const requests = require("../package_requests");
const receive = require("../request_receive");
const cases = require("./fixtures/discount-for-everything-cases.json");

for (const c of cases.forAll) {
  test(`for everything: ${c.name}`, () => {
    assert.equal(display.discountIsForAll(c.estimate), c.forAll);
    assert.equal(display.estimateClarityView(c.estimate).forAll, c.forAll);
    assert.deepEqual(c.estimate.pieces.map((row) =>
      display.normalPriceOfRow(row, c.estimate.oneTotal === true)), c.normal);
  });
}

for (const c of cases.sendLess) {
  test(`send less: ${c.name}`, () => {
    assert.deepEqual(requests.sendLessOptions(c.request), c.options);
    const plan = requests.sendLessPlan(c.request, c.picks);
    assert.deepEqual(plan.errors, []);
    assert.equal(plan.totalCents, c.totalCents);
    assert.equal(plan.estimate.totalCents, c.totalCents);
    assert.deepEqual(plan.pieces.map((p) => p.id), c.keptIds);
    assert.deepEqual(plan.removed.map((p) => p.id), c.removedIds);
    assert.equal(plan.reduced, c.reduced);
    // The new estimate carries no discount and no "for everything".
    assert.equal(display.estimateSavings(plan.estimate).savedCents, 0);
    assert.equal(display.discountIsForAll(plan.estimate), false);
    assert.equal(plan.estimate.listChange.savedCents, c.options.savedCents);
    // The public view of the result no longer offers "send less".
    assert.equal(requests.sendLessOptions({...c.request,
      pieces: plan.pieces, estimate: plan.estimate}), null);
  });
}

const base = () => JSON.parse(JSON.stringify(cases.sendLess[1].request));

test("send less: a smaller row keeps its words and its unit price", () => {
  const plan = requests.sendLessPlan(base(),
      [{id: "p1", quantity: 1}, {id: "p2", quantity: 1}]);
  const box = plan.pieces.find((p) => p.id === "p2");
  assert.equal(box.description, "Large box");
  assert.equal(box.price.quantity, 1);
  assert.equal(box.listCents, 8000);
  assert.equal(box.estimateCents, 8000);
  assert.deepEqual(plan.estimate.pieces, [
    {id: "p1", cents: 10000, listCents: 10000},
    {id: "p2", cents: 8000, listCents: 8000}]);
  assert.equal(plan.estimate.pickupFeeCents, 2000);
});

test("send less: refused when nothing is left, nothing changes, or the " +
    "numbers are wrong", () => {
  assert.deepEqual(requests.sendLessPlan(base(), []).errors,
      ["pieces_required"]);
  assert.deepEqual(requests.sendLessPlan(base(),
      [{id: "p1", quantity: 1}, {id: "p2", quantity: 2}]).errors,
  ["nothing_changed"]);
  assert.deepEqual(requests.sendLessPlan(base(),
      [{id: "p1", quantity: 2}]).errors, ["quantity_invalid"]);
  assert.deepEqual(requests.sendLessPlan(base(),
      [{id: "p9", quantity: 1}]).errors, ["estimate_piece_unknown"]);
  assert.deepEqual(requests.sendLessPlan(base(),
      [{id: "p1", quantity: 1}, {id: "p1", quantity: 1}]).errors,
  ["estimate_piece_unknown"]);
});

test("send less: only offered while a for-everything discount is in force " +
    "on a request the customer handles alone", () => {
  const off = (change) => requests.sendLessOptions({...base(), ...change});
  assert.notEqual(off({}), null);
  assert.equal(off({status: "new"}), null);
  assert.equal(off({status: "received"}), null);
  assert.equal(off({payment: {timing: "card"}}), null);
  assert.equal(off({ask: {state: "open"}}), null);
  assert.notEqual(off({ask: {state: "chosen"}}), null);
  const plain = base();
  delete plain.estimate.forAll;
  assert.equal(requests.sendLessOptions(plain), null);
  assert.deepEqual(requests.sendLessPlan(plain,
      [{id: "p1", quantity: 1}]).errors, ["send_less_unavailable"]);
});

test("the estimate keeps the tick only with a real saving", () => {
  const request = {handoff: "bring", pieces: [
    {id: "p1", kind: "barrel", listCents: 10000, estimateCents: 10000}]};
  const cut = requests.cleanEstimateInput({forAll: true,
    pieces: [{id: "p1", cents: 9000}]}, request, 0);
  assert.deepEqual(cut.errors, []);
  assert.equal(cut.estimate.forAll, true);
  const full = requests.cleanEstimateInput({forAll: true,
    pieces: [{id: "p1", cents: 10000}]}, request, 0);
  assert.equal(full.estimate.forAll, undefined);
  const unticked = requests.cleanEstimateInput({
    pieces: [{id: "p1", cents: 9000}]}, request, 0);
  assert.equal(unticked.estimate.forAll, undefined);
});

test("Received: with a piece missing, what came opens at the normal price; " +
    "everything there keeps the discount", () => {
  const request = cases.sendLess[0].request;
  const all = receive.receivePrefillCents(request);
  assert.equal(all.get("p1"), 8500);
  const partial = receive.receivePrefillCents(request, {partial: true});
  assert.equal(partial.get("p1"), 10000);
  assert.equal(partial.get("p5"), 16000);
  // The callable's list: p3 and p4 did not come, no price typed.
  const cleaned = receive.cleanReceivePieces(
      [{id: "p1"}, {id: "p2"}, {id: "p5"}], request);
  assert.deepEqual(cleaned.errors, []);
  assert.deepEqual(cleaned.pieces.map((p) => p.priceCents),
      [10000, 10000, 16000]);
  // A typed price always wins: staff kept the discount.
  const kept = receive.cleanReceivePieces(
      [{id: "p1", priceCents: 8500}, {id: "p2"}, {id: "p5"}], request);
  assert.equal(kept.pieces[0].priceCents, 8500);
  // Everything came: the estimate's prices.
  const whole = receive.cleanReceivePieces([{id: "p1"}, {id: "p2"},
    {id: "p3"}, {id: "p4"}, {id: "p5"}], request);
  assert.deepEqual(whole.pieces.map((p) => p.priceCents),
      [8500, 8500, 8500, 8500, 16000]);
  // No tick: a missing piece changes nothing.
  const plain = JSON.parse(JSON.stringify(request));
  delete plain.estimate.forAll;
  const loose = receive.cleanReceivePieces([{id: "p1"}, {id: "p5"}], plain);
  assert.equal(loose.pieces[0].priceCents, 8500);
});

test("the alert tells the business the normal price", () => {
  const words = requests.requestNotificationText("sent_less", {
    sender: {name: "Awa"}, code: "R-TEST1", pieces: [],
    estimate: {totalCents: 36000}}, "en");
  assert.equal(words.title, "The customer is sending less");
  assert.match(words.body, /Awa · normal price \$360\.00 · R-TEST1/);
  const fr = requests.requestNotificationText("sent_less", {
    sender: {name: "Awa"}, code: "R-TEST1", pieces: [],
    estimate: {totalCents: 36000}}, "fr");
  assert.equal(fr.title, "Le client envoie moins");
});
