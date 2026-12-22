"use strict";

// docs/ARRIVE_BY.md: neededBy, transit, canMeet, the holiday table, the
// arrival range, the default key, and a price WITHOUT transit still works.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const ab = require("../arrive_by");
const pr = require("../package_requests");
const asks = require("../package_asks");

// Tuesday, December 22, 2026, 10:00 AM in New York.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);

describe("neededBy", () => {
  it("keeps a real date from today to a year ahead", () => {
    assert.deepEqual(ab.cleanNeededBy({date: "2026-12-31"}, NOW),
        {date: "2026-12-31", reason: "date"});
    assert.deepEqual(ab.cleanNeededBy({date: "2026-12-22",
      reason: "new_year"}, NOW), {date: "2026-12-22", reason: "new_year"});
    assert.ok(ab.cleanNeededBy({date: "2027-12-22"}, NOW));
  });
  it("drops anything wrong instead of failing", () => {
    for (const bad of [null, undefined, "x", [], {}, {date: "2026-12-21"},
      {date: "2027-12-23"}, {date: "2026-02-30"}, {date: "12/31/2026"},
      {date: "2026-12-31", reason: "party"}]) {
      assert.equal(ab.cleanNeededBy(bad, NOW), null, JSON.stringify(bad));
    }
  });
  it("uses New York's today, not UTC's", () => {
    // 01:00 UTC on 12/23 is still 12/22 evening in New York.
    const late = Date.UTC(2026, 11, 23, 1, 0, 0);
    assert.ok(ab.cleanNeededBy({date: "2026-12-22"}, late));
  });
});

describe("holidays", () => {
  it("offers New Year, then the next Korite and Tabaski", () => {
    assert.deepEqual(ab.holidayChips(NOW), [
      {reason: "new_year", date: "2026-12-31"},
      {reason: "korite", date: "2027-03-09"},
      {reason: "tabaski", date: "2027-05-16"}]);
  });
  it("never offers a past holiday", () => {
    const june = Date.UTC(2027, 5, 1, 15);
    const chips = ab.holidayChips(june);
    assert.deepEqual(chips, [
      {reason: "new_year", date: "2027-12-31"},
      {reason: "korite", date: "2028-02-26"},
      {reason: "tabaski", date: "2028-05-05"}]);
    // Korite 03/09/2027 is passed: only later dates are offered.
    assert.ok(chips.every((c) => c.date > "2027-06-01"));
  });
});

describe("too soon", () => {
  it("warns by sea under 42 days and by air under 5", () => {
    assert.equal(ab.tooSoon({mode: "sea", date: "2027-01-31", nowMs: NOW}),
        "sea_short");
    assert.equal(ab.tooSoon({mode: "sea", date: "2027-02-02", nowMs: NOW}),
        null);
    assert.equal(ab.tooSoon({mode: "air", date: "2026-12-26", nowMs: NOW}),
        "air_short");
    assert.equal(ab.tooSoon({mode: "air", date: "2026-12-27", nowMs: NOW}),
        null);
  });
});

describe("transit and canMeet", () => {
  it("accepts 1 <= min <= max <= 120 whole days, or nothing", () => {
    assert.deepEqual(ab.cleanTransit({minDays: 3, maxDays: 5}),
        {transit: {minDays: 3, maxDays: 5}, ok: true});
    assert.deepEqual(ab.cleanTransit(undefined), {transit: null, ok: true});
    for (const bad of [{minDays: 0, maxDays: 5}, {minDays: 6, maxDays: 5},
      {minDays: 1, maxDays: 121}, {minDays: 1.5, maxDays: 5},
      {minDays: "3", maxDays: 5}, "3-5", []]) {
      assert.equal(ab.cleanTransit(bad).ok, false, JSON.stringify(bad));
    }
    assert.deepEqual(ab.cleanTransit({minDays: 1, maxDays: 120}).transit,
        {minDays: 1, maxDays: 120});
  });
  it("takes yes, maybe, no", () => {
    for (const v of ab.CAN_MEET) assert.equal(ab.cleanCanMeet(v).canMeet, v);
    assert.equal(ab.cleanCanMeet("later").ok, false);
    assert.deepEqual(ab.cleanCanMeet(null), {canMeet: null, ok: true});
  });
  it("suggests the answer from the math", () => {
    const t = {minDays: 5, maxDays: 10};
    const at = (neededKey) => ab.canMeetFor({startKey: "2026-12-22",
      transit: t, neededKey});
    assert.equal(at("2027-01-01"), "yes"); // 10 days left
    assert.equal(at("2026-12-31"), "maybe"); // 9 days left
    assert.equal(at("2026-12-27"), "maybe"); // 5 days left
    assert.equal(at("2026-12-26"), "no"); // 4 days left
    assert.equal(ab.canMeetFor({startKey: "bad", transit: t,
      neededKey: "2027-01-01"}), null);
  });
});

describe("arrival range", () => {
  it("counts from the planned drop-off day, else today", () => {
    assert.equal(ab.startKeyOf({plannedDate: "2026-12-28"}, NOW),
        "2026-12-28");
    assert.equal(ab.startKeyOf({plannedDate: "2026-12-01"}, NOW),
        "2026-12-22");
    assert.equal(ab.startKeyOf({}, NOW), "2026-12-22");
  });
  it("writes US dates, the year only when it differs", () => {
    const range = ab.arrivalRange("2026-12-22", {minDays: 6, maxDays: 11});
    assert.deepEqual(range, {from: "2026-12-28", to: "2027-01-02"});
    assert.equal(ab.arrivalText(range, NOW), "12/28 - 01/02/2027");
    assert.equal(ab.arrivalText(ab.arrivalRange("2026-12-22",
        {minDays: 1, maxDays: 3}), NOW), "12/23 - 12/25");
    assert.equal(ab.arrivalText(null, NOW), "");
  });
  it("counts the days left for the company's line", () => {
    const s = (date) => ab.neededState({date, reason: "date"}, NOW);
    assert.deepEqual(s("2026-12-31"), {days: 9, state: "days"});
    assert.equal(s("2026-12-23").state, "day");
    assert.equal(s("2026-12-22").state, "today");
    assert.equal(s("2026-12-20").state, "late");
    assert.equal(ab.neededState(null, NOW), null);
  });
});

describe("push text", () => {
  it("adds the date to a new request, in both languages", () => {
    assert.equal(ab.pushSuffix({date: "2026-12-31"}, "en"),
        " · needs it by 12/31");
    assert.equal(ab.pushSuffix({date: "2026-12-31"}, "fr"),
        " · en besoin avant le 12/31");
    assert.equal(ab.pushSuffix(null, "en"), "");
  });
});

describe("saved default", () => {
  it("keys by destination country and mode", () => {
    assert.equal(ab.defaultKey("gn", "air"), "GN_air");
    assert.equal(ab.defaultKey("GN", "sea"), "GN_sea");
    assert.deepEqual(ab.defaultPatch("GN", "air", {minDays: 3, maxDays: 5}),
        {"transitDefaults.GN_air": {minDays: 3, maxDays: 5}});
    const business = {transitDefaults: {GN_air: {minDays: 3, maxDays: 5}}};
    assert.deepEqual(ab.defaultOf(business, "GN", "air"),
        {minDays: 3, maxDays: 5});
    assert.equal(ab.defaultOf(business, "GN", "sea"), null);
    assert.equal(ab.defaultOf({}, "GN", "air"), null);
    assert.equal(ab.defaultPatch("", "air", {minDays: 3, maxDays: 5}), null);
  });
});

describe("in a request", () => {
  const req = (extra = {}) => ({
    handoff: "bring_in", timeZone: "America/New_York", shipMode: "air",
    destinationCountryId: "GN",
    pieces: [{id: "p1", kind: "barrel", estimateCents: 10000,
      listCents: 10000}],
    ...extra,
  });
  const price = {pieces: [{id: "p1", cents: 10000}]};

  it("REGRESSION: a price without transit still works", () => {
    const out = pr.cleanEstimateInput(price, req(), NOW);
    assert.deepEqual(out.errors, []);
    assert.equal(out.estimate.totalCents, 10000);
    assert.equal("transit" in out.estimate, false);
    assert.equal("canMeet" in out.estimate, false);
  });
  it("keeps transit, and canMeet only when the customer gave a date", () => {
    const given = {...price, transit: {minDays: 3, maxDays: 5},
      canMeet: "yes"};
    const none = pr.cleanEstimateInput(given, req(), NOW).estimate;
    assert.deepEqual(none.transit, {minDays: 3, maxDays: 5});
    assert.equal("canMeet" in none, false);
    const withDate = pr.cleanEstimateInput(given,
        req({neededBy: {date: "2026-12-31", reason: "new_year"}}),
        NOW).estimate;
    assert.equal(withDate.canMeet, "yes");
  });
  it("refuses a bad transit or canMeet with a clear message", () => {
    const bad = pr.cleanEstimateInput({...price,
      transit: {minDays: 9, maxDays: 3}}, req(), NOW);
    assert.deepEqual(bad.errors, ["transit_invalid"]);
    assert.ok(pr.REQUEST_MESSAGES.transit_invalid.length > 10);
    const meet = pr.cleanEstimateInput({...price,
      transit: {minDays: 3, maxDays: 5}, canMeet: "perhaps"}, req(), NOW);
    assert.deepEqual(meet.errors, ["can_meet_invalid"]);
    assert.ok(pr.REQUEST_MESSAGES.can_meet_invalid.length > 10);
  });
  it("shows the customer an arrival, never a departure", () => {
    const request = req({neededBy: {date: "2026-12-31", reason: "new_year"},
      estimate: null});
    const estimate = {totalCents: 10000, pieces: [], version: 1,
      transit: {minDays: 3, maxDays: 5}, canMeet: "maybe"};
    const view = ab.offerFields(request, estimate, NOW);
    assert.deepEqual(view, {transit: {minDays: 3, maxDays: 5},
      canMeet: "maybe",
      arrival: {from: "2026-12-25", to: "2026-12-27", text: "12/25 - 12/27"}});
    // An offer from an old app shows nothing new.
    assert.deepEqual(ab.offerFields(request, {totalCents: 1}, NOW),
        {transit: null, canMeet: null, arrival: null});
    // No customer date: no canMeet shown.
    assert.equal(ab.offerFields(req(), estimate, NOW).canMeet, null);
  });
  it("carries neededBy and the offer fields in the ask view", () => {
    const base = {id: "ask1", token: "T".repeat(43), status: "open",
      count: 1, businessIds: ["a"], language: "en", shipMode: "air",
      handoff: "bring_in", destinationCountryId: "GN", timeZone:
      "America/New_York", createdAtMs: NOW, answerByMs: NOW + 1e7,
      endsAtMs: NOW + 2e7, remindAtMs: NOW + 1e7, messages: {},
      chosenRequestId: "", sender: {name: "A"}, receiver: {name: "B"},
      neededBy: {date: "2026-12-31", reason: "new_year"}};
    const kid = (estimate) => ({id: "a", businessId: "a",
      businessName: "Co", status: estimate ? "estimate_sent" : "new",
      handoff: "bring_in", timeZone: "America/New_York", shipMode: "air",
      pieces: [{id: "p1", kind: "barrel"}], estimate,
      ask: {count: 1, answerByMs: NOW + 1e7, endsAtMs: NOW + 2e7,
        state: "open", listPriceAuto: false, questions: []}});
    const ex = {options: {}};
    const withT = asks.askView(base, [kid({version: 1, totalCents: 5000,
      sentAtMs: NOW, pieces: [{id: "p1", cents: 5000}], pickupFeeCents: 0,
      note: "", transit: {minDays: 3, maxDays: 5}, canMeet: "yes"})],
    ex, NOW + 1000);
    assert.deepEqual(withT.neededBy,
        {date: "2026-12-31", reason: "new_year"});
    assert.equal(withT.offers[0].canMeet, "yes");
    assert.equal(withT.offers[0].arrival.text, "12/25 - 12/27");
    const old = asks.askView({...base, neededBy: undefined}, [kid({version: 1,
      totalCents: 5000, sentAtMs: NOW, pieces: [{id: "p1", cents: 5000}],
      pickupFeeCents: 0, note: ""})], ex, NOW + 1000);
    assert.equal(old.neededBy, null);
    assert.equal(old.offers[0].transit, null);
    assert.equal(old.offers[0].arrival, null);
  });
});
