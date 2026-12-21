"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const perKg = require("../package_per_kg");
const requests = require("../package_requests");
const asks = require("../package_asks");
const bargain = require("../package_bargain");
const payNow = require("../package_pay_now");
const receive = require("../request_receive");
const cases = require("./fixtures/per-kg-cases.json");

const NOW = Date.parse("2026-12-21T15:00:00Z");
const TIERED = {cents: 1200, lower: {fromTenths: 200, cents: 1000}};

function request(pieces, extra = {}) {
  return {status: "new", shipMode: "air", handoff: "bring_in",
    timeZone: "America/New_York", language: "en", pieces, ...extra};
}
const bag = (id, weight, extra = {}) => ({id, kind: "other",
  description: "Clothes", inside: {electronics: [], goods: ["clothes"],
    ...(weight ? {weight} : {})}, ...extra});
const phoneBag = (id, weight) => ({id, kind: "box", description: "Mixed",
  inside: {electronics: [{id: "phone", quantity: 1, paidCents: 40000}],
    goods: ["clothes", "food"], ...(weight ? {weight} : {})}});
const phoneOnly = (id) => ({id, kind: "box", description: "Phone",
  inside: {electronics: [{id: "phone", quantity: 1, paidCents: 40000}],
    goods: []}});

const clean = (data, row) => requests.cleanEstimateInput(data, row, NOW);
const sent = (row, body, version = 1) => ({...row, status: "estimate_sent",
  estimate: {...body, version, sentAtMs: NOW, auto: false},
  estimateHistory: [{...body, version, sentAtMs: NOW, auto: false}]});

for (const c of cases.cost) {
  test(`cost: ${c.name}`, () => {
    assert.deepEqual(perKg.costOf(c.perKg, c.tenths),
        {cents: c.cents, rateCents: c.rateCents, lowerUsed: c.lowerUsed});
  });
}

test("a heavier bag never costs less than a lighter one", () => {
  let last = 0;
  for (let tenths = 1; tenths <= 400; tenths++) {
    const {cents} = perKg.costOf(TIERED, tenths);
    assert.ok(cents >= last, `${tenths}`);
    last = cents;
  }
});

test("weight not known: no amount on the line, the total is for 10 kg", () => {
  const {estimate, errors} = clean({pieces: [], perKg: TIERED},
      request([bag("p1")]));
  assert.deepEqual(errors, []);
  assert.deepEqual(estimate.pieces, [{id: "p1", cents: null, byWeight: true}]);
  assert.equal(estimate.totalCents, 12000);
  assert.equal(estimate.perKg.tenths, null);
  assert.ok(perKg.weightUnknown(estimate));
});

test("weight known: the drawing's 25 kg and a phone make $290", () => {
  const row = request([phoneBag("p1", {value: 25, unit: "kg"})]);
  const {estimate, errors} = clean({pieces: [],
    perKg: {...TIERED, devicesCents: 4000}}, row);
  assert.deepEqual(errors, []);
  assert.equal(estimate.totalCents, 29000);
  assert.deepEqual(estimate.pieces,
      [{id: "p1", cents: 29000, byWeight: true}]);
});

test("pounds become kilos, and one missing weight means not known", () => {
  assert.equal(perKg.perKgScope(request([bag("p1",
      {value: 50, unit: "lb"})])).tenths, 227);
  assert.equal(perKg.perKgScope(request([bag("p1", {value: 5, unit: "kg"}),
    bag("p2")])).tenths, null);
});

test("what cannot be weighed: by sea, cars, price list, only phones", () => {
  const none = (row) => assert.deepEqual(
      clean({pieces: [], perKg: TIERED}, row).errors[0],
      "per_kg_unavailable");
  none(request([bag("p1")], {shipMode: "sea"}));
  none(request([phoneOnly("p1")]));
  none(request([{id: "p1", kind: "car", car: {}}]));
  none(request([bag("p1", null, {listCents: 5000})]));
});

test("listed pieces keep their own price beside the kilos", () => {
  const row = request([bag("p1", {value: 10, unit: "kg"}),
    bag("p2", null, {listCents: 5000}), phoneOnly("p3")]);
  const {estimate, errors} = clean({pieces: [{id: "p2", cents: 5000}],
    perKg: {cents: 1200, devicesCents: 4000}}, row);
  assert.deepEqual(errors, []);
  assert.equal(estimate.totalCents, 12000 + 5000 + 4000);
  assert.deepEqual(clean({pieces: [], perKg: {cents: 1200,
    devicesCents: 4000}}, row).errors, ["estimate_piece_missing"]);
});

test("a wrong price per kg says which box is wrong", () => {
  const row = request([phoneBag("p1")]);
  const errorsOf = (value) => clean({pieces: [], perKg: value}, row).errors;
  assert.deepEqual(errorsOf({cents: 0, devicesCents: 1}), ["per_kg_invalid"]);
  assert.deepEqual(errorsOf({cents: 1200}), ["per_kg_devices_required"]);
  assert.deepEqual(errorsOf({cents: 1200, devicesCents: 1,
    lower: {fromTenths: 200, cents: 1200}}), ["per_kg_lower_not_lower"]);
  assert.deepEqual(errorsOf({cents: 1200, devicesCents: 1,
    lower: {fromTenths: 0, cents: 1000}}), ["per_kg_lower_invalid"]);
});

test("a phone and a tablet each have their price (R-3DXQF)", () => {
  const row = request([bag("p1", {value: 2.2, unit: "kg"},
      {inside: {electronics: [{id: "phone", quantity: 1, paidCents: 130000},
        {id: "tablet", quantity: 2, paidCents: 30000}], goods: ["clothes"],
      weight: {value: 2.2, unit: "kg"}}})]);
  const devices = [{pieceId: "p1", id: "tablet", cents: 3000},
    {pieceId: "p1", id: "phone", cents: 6000}];
  const {estimate, errors} = clean({pieces: [],
    perKg: {cents: 1000, devices}}, row);
  assert.deepEqual(errors, []);
  assert.equal(estimate.totalCents, 2200 + 9000);
  assert.equal(estimate.perKg.devicesCents, 9000);
  assert.deepEqual(perKg.perKgView(estimate).devices,
      [{id: "phone", quantity: 1, cents: 6000},
        {id: "tablet", quantity: 2, cents: 3000}]);
  const {weighed} = perKg.weighedRecord({...row, estimate}, 30,
      {totalCents: 12000, weighedCents: 12000, nowMs: 1});
  assert.equal(weighed.devices.length, 2);
  for (const wrong of [[], [devices[0]], [devices[0], devices[0]],
    [{...devices[0], cents: undefined}, devices[1]], "x"]) {
    assert.deepEqual(clean({pieces: [], perKg: {cents: 1000,
      devices: wrong}}, row).errors, ["per_kg_devices_required"]);
  }
});

test("a device's normal price is kept and shown, never below the price", () => {
  const row = request([bag("p1", {value: 2.2, unit: "kg"},
      {inside: {electronics: [{id: "phone", quantity: 1, paidCents: 130000},
        {id: "tablet", quantity: 1, paidCents: 30000}], goods: ["clothes"],
      weight: {value: 2.2, unit: "kg"}}})]);
  const devices = [{pieceId: "p1", id: "phone", cents: 6000,
    normalCents: 9000}, {pieceId: "p1", id: "tablet", cents: 3000}];
  const {estimate, errors} = clean({pieces: [],
    perKg: {cents: 1000, devices}}, row);
  assert.deepEqual(errors, []);
  assert.equal(estimate.totalCents, 2200 + 9000);
  assert.deepEqual(perKg.perKgView(estimate).devices,
      [{id: "phone", quantity: 1, cents: 6000, normalCents: 9000},
        {id: "tablet", quantity: 1, cents: 3000}]);
  assert.deepEqual(clean({pieces: [], perKg: {cents: 1000, devices: [
    {...devices[0], normalCents: 5000}, devices[1]]}}, row).errors,
  ["normal_price_below"]);
});

test("a refused piece is out of the weighing", () => {
  const row = request([bag("p1", {value: 10, unit: "kg"}), bag("p2")]);
  const {estimate} = clean({pieces: [{id: "p2", declined: true}],
    perKg: TIERED}, row);
  assert.deepEqual(estimate.perKg.weighedIds, ["p1"]);
  assert.equal(estimate.totalCents, 12000);
});

test("one price without perKg is stored exactly as before", () => {
  const {estimate} = clean({pieces: [{id: "p1", cents: 9000}]},
      request([bag("p1")]));
  assert.deepEqual(estimate, {totalCents: 9000,
    pieces: [{id: "p1", cents: 9000}], pickupFeeCents: 0,
    pickupSchedule: null, note: ""});
});

test("after the customer agreed, only a price never higher keeps it", () => {
  const row = request([bag("p1")]);
  const agreed = {...sent(row, clean({pieces: [], perKg: TIERED}, row)
      .estimate), status: "confirmed", confirmedVersion: 1,
  confirmedTotalCents: 12000};
  const after = (value) => {
    const body = clean(value, row).estimate;
    return requests.statusAfterEstimate(agreed, body.totalCents, body);
  };
  assert.equal(after({pieces: [], perKg: {cents: 1100,
    lower: {fromTenths: 200, cents: 1000}}}).status, "confirmed");
  // Same at 10 kg, dearer at 25 kg.
  assert.equal(after({pieces: [], perKg: {cents: 1200}}).reconfirmRequired,
      true);
  assert.equal(after({pieces: [{id: "p1", cents: 5000}]}).reconfirmRequired,
      true);
});

test("a dearer price per kg needs a reason; another kind of price not", () => {
  const row = request([bag("p1")]);
  const first = sent(row, clean({pieces: [], perKg: TIERED}, row).estimate);
  const code = (value) => requests.raiseDecision(first,
      clean(value, row).estimate, {}, {required: true}).code;
  assert.equal(code({pieces: [], perKg: {cents: 1200}}),
      "raise_reason_required");
  assert.equal(code({pieces: [], perKg: {cents: 1000}}), null);
  assert.equal(code({pieces: [{id: "p1", cents: 50000}]}), null);
});

test("the customer's page: perKg, and plain words for an older app", () => {
  const row = request([bag("p1")]);
  const stored = sent(row, clean({pieces: [], perKg: TIERED}, row).estimate);
  const old = requests.publicRequestView("r", stored, {}, {nowMs: NOW});
  assert.equal(old.estimate.note, "$12 per kg. From 20 kg: $10 per kg. " +
    "The total shown is for 10 kg. The real total comes after weighing.");
  assert.equal(old.estimate.clarity.oneTotal, true);
  const now = requests.publicRequestView("r", stored, {},
      {nowMs: NOW, perKgAware: true});
  assert.equal(now.estimate.note, "");
  assert.deepEqual(now.estimate.perKg, {...TIERED, tenths: null,
    devicesCents: 0, fixedCents: 0, weighedIds: ["p1"]});
});

test("messages give the price of a kilo, within 40 characters", () => {
  const row = request([bag("p1")]);
  const values = requests.requestMessageValues(sent(row,
      clean({pieces: [], perKg: TIERED}, row).estimate));
  assert.equal(values.totalEn, "$12/kg, $10/kg from 20 kg");
  assert.equal(values.totalFr, "12 $/kg, 10 $/kg dès 20 kg");
  const known = request([bag("p1", {value: 25, unit: "kg"})]);
  const knownValues = requests.requestMessageValues(sent(known,
      clean({pieces: [], perKg: TIERED}, known).estimate));
  assert.equal(knownValues.totalEn, "$250.00 (final after weighing)");
  for (const text of [...Object.values(values),
    knownValues.totalFr, perKg.perKgShort({cents: 99999,
      lower: {fromTenths: 8995, cents: 99998}}, "fr")]) {
    if (/kg|pes/.test(String(text))) assert.ok(text.length <= 40, text);
  }
});

test("several companies: the lowest is said per kg, and cards carry it", () => {
  const row = request([bag("p1")], {askId: "a", ask: {state: "open"},
    businessId: "b"});
  const child = {id: "c1", ...sent(row,
      clean({pieces: [], perKg: TIERED}, row).estimate)};
  const ask = {id: "a", status: "open", language: "en", businessIds: ["b"],
    endsAtMs: NOW + 1e8, sender: {}};
  assert.equal(asks.askMessageValues(ask, [child], "ask_first", NOW)
      .lowestEn, "$12/kg, $10/kg from 20 kg");
  const [offer] = asks.askView(ask, [child], {perKgAware: true}, NOW).offers;
  assert.equal(offer.state, "priced");
  assert.equal(offer.perKg.cents, 1200);
  assert.equal(offer.note, "");
  assert.match(asks.askView(ask, [child], {}, NOW).offers[0].note,
      /^\$12 per kg/);
});

test("before the scale: no card payment and no bargaining on a total", () => {
  const known = request([bag("p1", {value: 25, unit: "kg"})]);
  const stored = {...sent(known, clean({pieces: [], perKg: TIERED}, known)
      .estimate), status: "confirmed"};
  assert.equal(payNow.payNowState(stored, {payNow: true}).reason,
      "weighed_at_counter");
  assert.equal(bargain.bargainState({...stored, status: "estimate_sent"},
      {on: true, maxPercent: 20}, NOW).open, false);
});

test("an older staff app finds no price ready: it must be typed", () => {
  const row = request([bag("p1")]);
  const stored = sent(row, clean({pieces: [], perKg: TIERED}, row).estimate);
  assert.equal(receive.receivePrefillCents(stored).get("p1"), null);
  assert.deepEqual(receive.cleanReceivePieces([], stored).errors,
      ["price_required"]);
});

test("the scale: 23.5 kg is $235, at the lower price", () => {
  const row = request([bag("p1")]);
  const stored = sent(row, clean({pieces: [], perKg: TIERED}, row).estimate);
  const of = (tenths, weighedCents) => perKg.weighedRecord(stored, tenths,
      {totalCents: weighedCents, weighedCents, photoPath: "x", nowMs: NOW});
  assert.deepEqual(of(235, 23500).weighed, {tenths: 235, kgCents: 23500,
    rateCents: 1000, lowerUsed: true, devicesCents: 0, totalCents: 23500,
    photoPath: "x", atMs: NOW});
  // Staff typed another price: the sum is not shown as if it explained it.
  assert.equal(of(235, 20000).weighed.kgCents, null);
  assert.equal(of(235, 20000).weighed.totalCents, 20000);
  assert.equal(of(0, 1).error, "weight_kg_invalid");
  assert.equal(perKg.weighedRecord(request([bag("p1")]), 235, {}).weighed,
      null);
});

test("the remembered price is per direction and country", () => {
  assert.equal(perKg.rememberKey({destinationCountryId: "guinea"}),
      "from_us_guinea");
  assert.equal(perKg.rememberKey({direction: "to_us",
    destinationCountryId: "usa"}), "to_us_usa");
});
