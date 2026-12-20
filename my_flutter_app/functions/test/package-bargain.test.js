"use strict";

// The pure rules of "Ask for a better price" (docs/ASK_DISCOUNT.md): the
// setting, the floor, who may ask and when, the business's answers, the
// lowered whole price, the customer's view and the words in both languages.
// The callables run against the emulator in package-ask-callables.test.js.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const bargain = require("../package_bargain");
const asks = require("../package_asks");
const pr = require("../package_requests");
const display = require("../estimate_display");

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);

const estimate = (extra = {}) => ({
  version: 1,
  totalCents: 100000,
  pieces: [{id: "p1", cents: 100000}],
  pickupFeeCents: 0,
  pickupSchedule: null,
  note: "",
  ...extra,
});

const single = (extra = {}) => ({
  status: "estimate_sent",
  businessId: "b1",
  pieces: [{id: "p1", kind: "box", description: "Phones"}],
  estimate: estimate(),
  ...extra,
});

const child = (extra = {}) => single({
  askId: "ask1",
  ask: {state: "open", endsAtMs: NOW + 48 * HOUR, answerByMs: NOW + 24 * HOUR},
  ...extra,
});

describe("the business setting", () => {
  it("defaults to on, 10 percent", () => {
    assert.deepEqual(bargain.bargainSettingsOf(undefined),
        {on: true, maxPercent: 10});
    assert.deepEqual(bargain.bargainSettingsOf({on: false}),
        {on: false, maxPercent: 10});
    assert.deepEqual(bargain.bargainSettingsOf({on: true, maxPercent: 99}),
        {on: true, maxPercent: 10});
    assert.deepEqual(bargain.bargainSettingsOf({on: true, maxPercent: 25}),
        {on: true, maxPercent: 25});
    assert.deepEqual(pr.requestSettingsOf({}).bargain,
        {on: true, maxPercent: 10});
  });

  it("validates on / off and 5 to 50", () => {
    assert.deepEqual(bargain.validateBargainSetting(
        {on: false, maxPercent: 5}), {setting: {on: false, maxPercent: 5},
      error: null});
    for (const bad of [null, "x", [], {on: "yes", maxPercent: 10},
      {on: true}, {on: true, maxPercent: 4}, {on: true, maxPercent: 51},
      {on: true, maxPercent: 10.5}, {on: true, maxPercent: "10"}]) {
      assert.equal(bargain.validateBargainSetting(bad).error,
          "bargain_setting_invalid", JSON.stringify(bad));
    }
  });

  it("is saved with the request settings, kept when not sent, refused " +
      "when invalid", () => {
    const base = {acceptRequests: true};
    const ctx = {locationIds: []};
    assert.deepEqual(pr.validateRequestSettings(
        {...base, bargain: {on: false, maxPercent: 30}}, ctx)
        .settings.bargain, {on: false, maxPercent: 30});
    assert.deepEqual(pr.validateRequestSettings(base,
        {...ctx, bargain: {on: false, maxPercent: 30}}).settings.bargain,
    {on: false, maxPercent: 30});
    assert.equal(pr.validateRequestSettings(base, ctx)
        .settings.bargain, undefined);
    assert.ok(pr.validateRequestSettings(
        {...base, bargain: {on: true, maxPercent: 3}}, ctx)
        .errors.includes("bargain_setting_invalid"));
  });

  it("has an English message for every code", () => {
    for (const code of Object.keys(bargain.BARGAIN_MESSAGES)) {
      assert.ok(pr.REQUEST_MESSAGES[code], code);
    }
    for (const code of ["bargain_used", "bargain_not_lower",
      "bargain_too_low", "bargain_off", "bargain_late", "bargain_no_price",
      "bargain_agreed", "bargain_answered", "bargain_counter_invalid",
      "bargain_setting_invalid", "bargain_no_tries"]) {
      assert.ok(pr.REQUEST_MESSAGES[code], code);
    }
  });
});

describe("the floor", () => {
  it("is ceil(total * (100 - percent) / 100)", () => {
    assert.equal(bargain.floorCents(100000, 10), 90000);
    assert.equal(bargain.floorCents(10001, 10), 9001);
    assert.equal(bargain.floorCents(333, 5), 317);
    assert.equal(bargain.floorCents(100000, 50), 50000);
  });

  it("never lets the pickup fee be bargained away", () => {
    assert.equal(bargain.floorCents(10000, 50, 6000), 6001);
    assert.equal(bargain.floorCents(100, 50, 100), 100);
  });
});

describe("who may ask, and when", () => {
  const state = (request, setting, now = NOW) =>
    bargain.bargainState(request, setting, now);

  it("opens on a price not agreed yet", () => {
    const s = state(single());
    assert.equal(s.open, true);
    assert.equal(s.floorCents, 90000);
    assert.equal(s.maxPercent, 10);
    assert.equal(state(child()).open, true);
  });

  it("closes with the reason when the setting is off", () => {
    const s = state(single(), {on: false, maxPercent: 10});
    assert.deepEqual([s.open, s.code, s.reason],
        [false, "bargain_off", "off"]);
  });

  it("is once per business per request", () => {
    const s = state(single({bargain: {state: "waiting"}}));
    assert.deepEqual([s.open, s.code, s.reason],
        [false, "bargain_used", "used"]);
  });

  it("is closed once the customer agreed", () => {
    for (const request of [single({status: "confirmed"}),
      child({ask: {state: "chosen", endsAtMs: NOW + HOUR * 48}}),
      child({ask: {state: "lost", endsAtMs: NOW + HOUR * 48}}),
      single({payment: {timing: "card"}})]) {
      const s = state(request);
      assert.deepEqual([s.open, s.code, s.reason],
          [false, "bargain_agreed", "agreed"]);
    }
  });

  it("hides in the last 2 hours of an ask, never on a single request",
      () => {
        const ends = NOW + 2 * HOUR;
        const late = state(child({ask: {state: "open", endsAtMs: ends}}));
        assert.deepEqual([late.open, late.code, late.reason],
            [false, "bargain_late", "late"]);
        const early = state(child({ask: {state: "open",
          endsAtMs: ends + 1}}));
        assert.equal(early.open, true);
        assert.equal(state(single(), undefined, NOW + 400 * HOUR).open,
            true);
      });

  it("is refused with no price, on a closed request or a closed ask",
      () => {
        assert.equal(state(single({estimate: null})).code,
            "bargain_no_price");
        assert.equal(state(single({estimate: estimate({totalCents: 0})}))
            .code, "bargain_no_price");
        assert.equal(state(single({status: "cancelled"})).code,
            "request_closed");
        assert.equal(state(child({ask: {state: "no_answer"}})).code,
            "ask_closed");
        assert.equal(state(child({ask: {state: "open",
          endsAtMs: NOW - 1}})).code, "ask_closed");
      });
});

describe("the customer asks", () => {
  const decide = (request, cents, setting) =>
    bargain.askDecision(request, setting, cents, NOW);

  it("stores what was asked, the price then and the floor", () => {
    const {code, bargain: stored} = decide(single(), 95000);
    assert.equal(code, null);
    assert.deepEqual(stored, {askedCents: 95000, fromCents: 100000,
      floorCents: 90000, askedAtMs: NOW, state: "waiting"});
  });

  it("must be a whole amount above $0", () => {
    for (const bad of [0, -5, 1.5, "900", null, undefined]) {
      assert.equal(decide(single(), bad).code, "bargain_too_low",
          String(bad));
    }
  });

  it("must be lower than the total and at least the floor", () => {
    assert.equal(decide(single(), 100000).code, "bargain_not_lower");
    assert.equal(decide(single(), 120000).code, "bargain_not_lower");
    assert.equal(decide(single(), 89999).code, "bargain_too_low");
    assert.equal(decide(single(), 90000).code, null);
    assert.equal(decide(single(), 79999, {on: true, maxPercent: 20}).code,
        "bargain_too_low");
    assert.equal(decide(single(), 80000, {on: true, maxPercent: 20}).code,
        null);
  });

  it("a too-low price shows tries left, never the floor, and counts",
      () => {
        const first = decide(single(), 89999);
        assert.equal(first.code, "bargain_too_low");
        assert.deepEqual(first.details, {triesLeft: 2});
        assert.equal(first.countTooLow, true);
        assert.equal(first.tooLowCount, 1);
        assert.equal(first.bargain, null);
        const second = decide(single({bargainTooLowCount: 1}), 100);
        assert.deepEqual(second.details, {triesLeft: 1});
        const third = decide(single({bargainTooLowCount: 2}), 100);
        assert.deepEqual(third.details, {triesLeft: 0});
        assert.equal(third.tooLowCount, 3);
        // The ask itself is not used up.
        assert.equal(decide(single({bargainTooLowCount: 2}), 90000).code,
            null);
      });

  it("the 4th try is closed: bargain_no_tries", () => {
    const s = bargain.bargainState(single({bargainTooLowCount: 3}), undefined,
        NOW);
    assert.equal(s.open, false);
    assert.equal(s.code, "bargain_no_tries");
    assert.equal(s.reason, "tries");
    const d = decide(single({bargainTooLowCount: 3}), 89999);
    assert.equal(d.code, "bargain_no_tries");
    assert.equal(d.bargain, null);
    assert.equal(bargain.bargainState(single({bargainTooLowCount: 2}),
        undefined, NOW).open, true);
  });

  it("is refused by the gate before the amount is judged", () => {
    assert.equal(decide(single({bargain: {state: "best"}}), 1).code,
        "bargain_used");
    assert.equal(decide(single(), 95000, {on: false}).code, "bargain_off");
  });
});

describe("the business answers", () => {
  const waiting = (extra = {}) => single({bargain: {askedCents: 90000,
    fromCents: 100000, floorCents: 90000, askedAtMs: NOW - HOUR,
    state: "waiting"}, ...extra});
  const answer = (request, input) => bargain.answerDecision(request, input,
      {uid: "staff1", nowMs: NOW});

  it("yes: the new total is what the customer asked", () => {
    const out = answer(waiting(), {answer: "yes"});
    assert.equal(out.code, null);
    assert.equal(out.totalCents, 90000);
    assert.deepEqual(out.bargain, {askedCents: 90000, fromCents: 100000,
      floorCents: 90000, askedAtMs: NOW - HOUR, state: "yes",
      answeredCents: 90000, answeredAtMs: NOW, answeredByUid: "staff1"});
  });

  it("counter: strictly between the asked price and the total", () => {
    const out = answer(waiting(), {answer: "counter", cents: 95000});
    assert.equal(out.totalCents, 95000);
    assert.equal(out.bargain.state, "counter");
    assert.equal(out.bargain.answeredCents, 95000);
    for (const bad of [90000, 100000, 89000, 120000, 95000.5, "95000",
      undefined]) {
      assert.equal(answer(waiting(), {answer: "counter", cents: bad}).code,
          "bargain_counter_invalid", String(bad));
    }
  });

  it("best: the total does not change", () => {
    const out = answer(waiting(), {answer: "best"});
    assert.equal(out.code, null);
    assert.equal(out.totalCents, null);
    assert.equal(out.bargain.state, "best");
    assert.equal(out.bargain.answeredCents, undefined);
  });

  it("accepts one answer only, and only a known one", () => {
    const done = waiting({bargain: {...waiting().bargain, state: "yes"}});
    assert.equal(answer(done, {answer: "best"}).code, "bargain_answered");
    assert.equal(answer(waiting(), {answer: "maybe"}).code,
        "bargain_counter_invalid");
    assert.equal(answer(single(), {answer: "yes"}).code, "bargain_none");
  });

  it("must come while the customer can still choose", () => {
    assert.equal(answer(waiting({status: "confirmed"}),
        {answer: "yes"}).code, "bargain_agreed");
    assert.equal(answer(waiting({status: "cancelled"}),
        {answer: "yes"}).code, "request_closed");
    assert.equal(answer({...waiting(), askId: "a", ask: {state: "lost"}},
        {answer: "yes"}).code, "bargain_agreed");
    assert.equal(answer({...waiting(), askId: "a",
      ask: {state: "open", endsAtMs: NOW - 1}}, {answer: "yes"}).code,
    "ask_closed");
  });

  it("a new price while waiting is the answer", () => {
    const b = waiting().bargain;
    const at = (total) => bargain.implicitAnswer(b, total,
        {uid: "u", nowMs: NOW});
    assert.equal(at(89000).state, "yes");
    assert.equal(at(90000).state, "yes");
    assert.equal(at(95000).state, "counter");
    assert.equal(at(95000).answeredCents, 95000);
    assert.equal(at(100000).state, "best");
    assert.equal(at(105000).state, "best");
    assert.equal(at(105000).answeredCents, undefined);
    assert.equal(bargain.implicitAnswer({...b, state: "yes"}, 1,
        {uid: "u", nowMs: NOW}), null);
    assert.equal(bargain.implicitAnswer(undefined, 1,
        {uid: "u", nowMs: NOW}), null);
  });
});

describe("the whole price is lowered", () => {
  it("shares the new total over the lines and keeps the old prices as the " +
      "normal prices", () => {
    const body = bargain.loweredEstimate(estimate({totalCents: 100000,
      pieces: [{id: "p1", cents: 60000}, {id: "p2", cents: 40000}]}),
    90000);
    assert.equal(body.totalCents, 90000);
    assert.equal(body.oneTotal, true);
    assert.deepEqual(body.pieces, [
      {id: "p1", cents: 45000, normalCents: 60000},
      {id: "p2", cents: 45000, normalCents: 40000}]);
    const saved = display.estimateSavings(body);
    assert.equal(saved.itemsCents, 90000);
    assert.equal(saved.savedCents, 10000);
    assert.equal(saved.normalItemsCents, 100000);
  });

  it("keeps a list price as the normal price", () => {
    const body = bargain.loweredEstimate(estimate({totalCents: 80000,
      pieces: [{id: "p1", cents: 80000, listCents: 90000}]}), 70000);
    assert.deepEqual(body.pieces, [{id: "p1", cents: 70000,
      listCents: 90000}]);
    assert.equal(display.estimateSavings(body).savedCents, 20000);
  });

  it("keeps the pickup fee, refused lines and free lines", () => {
    const body = bargain.loweredEstimate(estimate({totalCents: 105000,
      pickupFeeCents: 5000, pickupSchedule: {date: "2026-12-20",
        window: "morning"},
      pieces: [{id: "p1", cents: 100000}, {id: "p2", cents: 0,
        declined: true}, {id: "p3", cents: 0, free: true}]}), 95000);
    assert.equal(body.totalCents, 95000);
    assert.equal(body.pickupFeeCents, 5000);
    assert.deepEqual(body.pickupSchedule, {date: "2026-12-20",
      window: "morning"});
    assert.deepEqual(body.pieces, [
      {id: "p1", cents: 90000, normalCents: 100000},
      {id: "p2", cents: 0, declined: true},
      {id: "p3", cents: 0, free: true}]);
  });

  it("keeps the discount for everything while there is a saving", () => {
    const body = bargain.loweredEstimate(estimate({totalCents: 100000,
      forAll: true, pieces: [{id: "p1", cents: 100000, listCents: 120000}]}),
    90000);
    assert.equal(body.forAll, true);
    const flat = bargain.loweredEstimate(estimate({totalCents: 100000,
      forAll: true, pieces: [{id: "p1", cents: 100000}]}), 90000);
    assert.equal(flat.forAll, true);
    const none = bargain.loweredEstimate(estimate({totalCents: 100000,
      pieces: [{id: "p1", cents: 100000}]}), 90000);
    assert.equal(none.forAll, undefined);
  });

  it("is null when nothing is left for the items", () => {
    assert.equal(bargain.loweredEstimate(estimate({pickupFeeCents: 500}),
        500), null);
    assert.equal(bargain.loweredEstimate(estimate({totalCents: 5,
      pieces: [{id: "p1", cents: 0, declined: true}]}), 3), null);
  });
});

describe("the customer's view", () => {
  it("adds the fields to a request view", () => {
    const view = pr.publicRequestView("r1", single(), {name: "Dala"},
        {nowMs: NOW});
    assert.equal(view.bargain, null);
    assert.equal(view.bargainOpen, true);
    assert.equal(view.bargainClosedReason, "");
    assert.equal("bargainFloorCents" in view, false);
    assert.equal("bargainMaxPercent" in view, false);
    const off = pr.publicRequestView("r1", single(), {name: "Dala"},
        {nowMs: NOW, bargain: {on: false, maxPercent: 20}});
    assert.equal(off.bargainOpen, false);
    assert.equal("bargainFloorCents" in off, false);
    assert.equal(off.bargainClosedReason, "off");
    assert.equal("bargainMaxPercent" in off, false);
    const closed = pr.publicRequestView("r1", single({bargainTooLowCount: 3}),
        {name: "Dala"}, {nowMs: NOW});
    assert.equal(closed.bargainOpen, false);
    assert.equal(closed.bargainClosedReason, "tries");
    assert.equal(JSON.stringify(closed).includes("floor"), false);
  });

  it("shows the bargain without who answered", () => {
    const view = pr.publicRequestView("r1", single({bargain: {
      askedCents: 90000, fromCents: 100000, floorCents: 90000,
      askedAtMs: NOW, state: "yes", answeredCents: 90000,
      answeredAtMs: NOW + 1, answeredByUid: "staff1"}}), {}, {nowMs: NOW});
    assert.deepEqual(view.bargain, {askedCents: 90000, fromCents: 100000,
      askedAtMs: NOW, state: "yes",
      answeredCents: 90000, answeredAtMs: NOW + 1});
    assert.equal(view.bargainOpen, false);
    assert.equal(view.bargainClosedReason, "used");
  });

  it("adds the fields to each offer of an ask", () => {
    const ask = {id: "ask1", token: "T".repeat(43), status: "open",
      count: 2, businessIds: ["a", "b"], language: "en", endsAtMs: NOW +
        HOUR * 48, answerByMs: NOW + HOUR * 24, createdAtMs: NOW,
      messages: {}, children: {}};
    const mk = (id, extra = {}) => child({id, businessId: id,
      businessName: id, code: id, token: id, ...extra});
    const view = asks.askView(ask, [mk("a"), mk("b", {bargain: {
      askedCents: 95000, fromCents: 100000, floorCents: 90000,
      askedAtMs: NOW, state: "waiting"}})], {options: {
      a: {bargain: {on: true, maxPercent: 20}},
      b: {}}}, NOW);
    const a = view.offers.find((o) => o.requestId === "a");
    const b = view.offers.find((o) => o.requestId === "b");
    assert.equal(a.bargainOpen, true);
    assert.equal("bargainFloorCents" in a, false);
    assert.equal("bargainMaxPercent" in a, false);
    assert.equal(b.bargainOpen, false);
    assert.equal(b.bargainClosedReason, "used");
    assert.equal(b.bargain.state, "waiting");
    assert.equal("bargainMaxPercent" in b, false);
  });
});

describe("the words", () => {
  it("tells the business in English and French", () => {
    const b = {askedCents: 90000, fromCents: 100000};
    assert.equal(bargain.businessPushText(b, "en").body,
        "A customer asks for a better price: $900 instead of $1,000.");
    assert.equal(bargain.businessPushText(b, "fr").body,
        "Un client demande un meilleur prix : 900 $ au lieu de 1 000 $.");
    assert.equal(bargain.businessPushText({askedCents: 90050,
      fromCents: 100000}, "en").body,
    "A customer asks for a better price: $900.50 instead of $1,000.");
  });

  it("tells the customer the best price in English and French", () => {
    assert.equal(bargain.bestPriceText("Dala Shipping", 100000, "en").body,
        "Dala Shipping says $1,000 is its best price. " +
        "You can still choose it.");
    assert.equal(bargain.bestPriceText("Dala Shipping", 100000, "fr").body,
        "Dala Shipping dit que 1 000 $ est son meilleur prix. " +
        "Vous pouvez toujours le choisir.");
    assert.match(bargain.bestPriceText("", 100000, "en").body,
        /^The business says/);
  });
});
