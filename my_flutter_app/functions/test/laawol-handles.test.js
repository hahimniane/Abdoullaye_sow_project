"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const lh = require("../laawol_handles");
const clock = require("../business_clock");

const HOUR = 60 * 60 * 1000;
const ny = (key, hh = 0, mm = 0) => clock.midnightOf(key) +
  (hh * 60 + mm) * 60 * 1000;
// Mon 01/04/2027 10:00 New York.
const T0 = ny("2027-01-04", 10);

const offer = (requestId, totalCents, transit = null, extra = {}) =>
  ({requestId, totalCents, transit, canMeet: null, partial: false, ...extra});
const range = (minDays, maxDays) => ({minDays, maxDays});

describe("settings", () => {
  it("missing = off, defaults", () => {
    const s = lh.settingsOf(undefined);
    assert.equal(s.enabled, false);
    assert.equal(s.autoSend, false);
    assert.equal(s.whatsappOn, false);
    assert.deepEqual([s.bothDays, s.bothPercent, s.windowHours,
      s.fastWindowHours, s.callPhoneE164], [7, 10, 24, 6, ""]);
  });
  it("clamps numbers and keeps the fast window inside the normal one", () => {
    const s = lh.settingsOf({bothDays: 99, bothPercent: -3, windowHours: 4,
      fastWindowHours: 12, enabled: "yes", callPhoneE164: "+1 (347) 555-0100"});
    assert.deepEqual([s.bothDays, s.bothPercent, s.windowHours,
      s.fastWindowHours], [60, 0, 4, 4]);
    assert.equal(s.enabled, false);
    assert.equal(s.callPhoneE164, "+13475550100");
  });
  it("validateSettings merges onto the current ones", () => {
    const {settings, errors} = lh.validateSettings({bothDays: 3},
        {enabled: true, bothPercent: 20});
    assert.deepEqual(errors, []);
    assert.equal(settings.enabled, true);
    assert.equal(settings.bothDays, 3);
    assert.equal(settings.bothPercent, 20);
  });
  it("validateSettings names every bad field", () => {
    const {settings, errors} = lh.validateSettings({bothDays: 0,
      bothPercent: 51, windowHours: 1.5, fastWindowHours: 25,
      enabled: "true", callPhoneE164: "12"});
    assert.equal(settings, null);
    assert.deepEqual(errors.sort(), ["bothDays_invalid",
      "bothPercent_invalid", "callPhoneE164_invalid", "enabled_invalid",
      "fastWindowHours_invalid", "windowHours_invalid"]);
    assert.deepEqual(lh.validateSettings({windowHours: 4,
      fastWindowHours: 6}).errors, ["fastWindowHours_too_long"]);
    assert.deepEqual(lh.validateSettings(null).errors, ["settings_invalid"]);
    assert.equal(lh.validateSettings({callPhoneE164: ""}).settings
        .callPhoneE164, "");
  });
});

describe("the choice and the handling block", () => {
  it("cleanHandling", () => {
    assert.deepEqual(lh.cleanHandling({priority: "fast", ready: true}),
        {priority: "fast", ready: true});
    assert.equal(lh.cleanHandling({priority: "cheap", ready: true}), null);
    assert.equal(lh.cleanHandling({priority: "both"}), null);
    assert.equal(lh.cleanHandling("both"), null);
    assert.equal(lh.cleanHandling(null), null);
  });
  it("handlingCode is L- and 6 characters, the same for the same ask", () => {
    const code = lh.handlingCode("ask-1");
    assert.match(code, /^L-[23456789BCDFGHJKMNPQRSTVWXYZ]{6}$/);
    assert.equal(lh.handlingCode("ask-1"), code);
    assert.notEqual(lh.handlingCode("ask-2"), code);
  });
  it("newHandling: 24 h on the business clock, 6 h for fast", () => {
    const fri = ny("2027-01-08", 18);
    const h = lh.newHandling({priority: "both", ready: true, nowMs: fri,
      settings: {}, askId: "a"});
    assert.equal(h.deadlineMs, ny("2027-01-11", 18));
    assert.equal(h.firstDeadlineMs, h.deadlineMs);
    assert.equal(h.halfwayAtMs, ny("2027-01-09") + 0 * HOUR +
      (ny("2027-01-11", 6) - ny("2027-01-09")));
    assert.equal(h.state, "waiting");
    assert.equal(h.windowHours, 24);
    assert.deepEqual(h.outbox, []);
    const fast = lh.newHandling({priority: "fast", ready: false,
      nowMs: ny("2027-01-08", 21), settings: {}, askId: "a"});
    assert.equal(fast.windowHours, 6);
    assert.equal(fast.deadlineMs, ny("2027-01-11", 3));
  });
  it("newHandling sent on a Saturday: Monday 6:00 PM, Fastest 12:00 PM",
      () => {
        const sat = ny("2027-01-02", 11);
        const h = lh.newHandling({priority: "both", ready: true, nowMs: sat,
          settings: {}, askId: "a"});
        assert.equal(h.deadlineMs, ny("2027-01-04", 18));
        assert.equal(h.halfwayAtMs, ny("2027-01-04", 9));
        const fast = lh.newHandling({priority: "fast", ready: true,
          nowMs: sat, settings: {}, askId: "a"});
        assert.equal(fast.deadlineMs, ny("2027-01-04", 12));
        // MLK Monday: Tuesday.
        assert.equal(lh.newHandling({priority: "price", ready: false,
          nowMs: ny("2027-01-18", 9), settings: {}, askId: "a"}).deadlineMs,
        ny("2027-01-19", 18));
      });
  it("childHandling says ready and fast, never price/both", () => {
    assert.deepEqual(lh.childHandling({ready: true, priority: "fast"}),
        {by: "laawol", ready: true, fast: true, bestPriceAsk: null,
          final: false, finalAtMs: 0});
    assert.equal(lh.childHandling({ready: false, priority: "price"}).fast,
        false);
  });
});

describe("pickBestPrice", () => {
  it("no offers -> null; one offer -> it, tag by priority", () => {
    assert.equal(lh.pickBestPrice([], {priority: "both"}), null);
    const one = [offer("a", 500)];
    for (const priority of ["price", "fast", "both"]) {
      assert.deepEqual(lh.pickBestPrice(one, {priority}),
          {requestId: "a", tag: priority});
    }
    const result = lh.pickBestPrice(one, {priority: "price"});
    assert.equal(lh.whyOf(result, one, {}).code, "only_price");
  });
  it("price: the cheapest; equal price -> the sooner", () => {
    const list = [offer("a", 50000), offer("b", 45000)];
    const r = lh.pickBestPrice(list, {priority: "price"});
    assert.deepEqual(r, {requestId: "b", tag: "price"});
    assert.deepEqual(lh.whyOf(r, list, {}), {code: "cheapest", of: 2,
      days: 0, percent: 0, date: ""});
    assert.equal(lh.pickBestPrice([offer("a", 500, range(10, 20)),
      offer("b", 500, range(5, 9))], {priority: "price"}).requestId, "b");
    assert.equal(lh.pickBestPrice([offer("b", 500), offer("a", 500)],
        {priority: "price"}).requestId, "a");
  });
  it("fast: the soonest range; same range -> cheaper; no transit last",
      () => {
        assert.equal(lh.pickBestPrice([offer("a", 900, range(3, 5)),
          offer("b", 600, range(5, 7))], {priority: "fast"}).requestId, "a");
        assert.equal(lh.pickBestPrice([offer("a", 900, range(3, 7)),
          offer("b", 900, range(3, 5))], {priority: "fast"}).requestId, "b");
        assert.equal(lh.pickBestPrice([offer("a", 900, range(3, 5)),
          offer("b", 800, range(3, 5))], {priority: "fast"}).requestId, "b");
        const list = [offer("a", 100), offer("b", 900, range(30, 40))];
        const r = lh.pickBestPrice(list, {priority: "fast"});
        assert.equal(r.requestId, "b");
        assert.equal(lh.whyOf(r, list, {}).code, "fastest");
      });
  it("both: faster for a little more wins, with its why", () => {
    const list = [offer("A", 50000, range(28, 42)),
      offer("B", 54000, range(14, 21))];
    const r = lh.pickBestPrice(list, {priority: "both"});
    assert.deepEqual(r, {requestId: "B", tag: "both"});
    assert.deepEqual(lh.whyOf(r, list, {}), {code: "faster_for_more", of: 2,
      days: 17, percent: 8, date: ""});
  });
  it("both: 12 % more -> the cheapest; only 5 days sooner -> the cheapest",
      () => {
        const r = lh.pickBestPrice([offer("A", 50000, range(28, 42)),
          offer("B", 56000, range(14, 21))], {priority: "both"});
        assert.equal(r.requestId, "A");
        assert.equal(lh.whyOf(r, [offer("A", 50000, range(28, 42)),
          offer("B", 56000, range(14, 21))], {}).code, "cheapest");
        assert.equal(lh.pickBestPrice([offer("A", 50000, range(28, 42)),
          offer("B", 51000, range(23, 37))], {priority: "both"}).requestId,
        "A");
      });
  it("both: exactly 10 % and exactly 7 days count (inclusive)", () => {
    assert.equal(lh.pickBestPrice([offer("A", 50000, range(20, 30)),
      offer("B", 55000, range(13, 23))], {priority: "both"}).requestId, "B");
    assert.equal(lh.pickBestPrice([offer("A", 50000, range(20, 30)),
      offer("B", 55001, range(13, 23))], {priority: "both"}).requestId, "A");
  });
  it("both: of two that qualify, the sooner", () => {
    assert.equal(lh.pickBestPrice([offer("A", 50000, range(30, 40)),
      offer("B", 51000, range(20, 24)), offer("C", 53000, range(10, 14))],
    {priority: "both"}).requestId, "C");
  });
  it("both: N and P from the settings change it", () => {
    const list = [offer("A", 50000, range(28, 42)),
      offer("B", 59000, range(30, 32))];
    // 18 % more, 4 days sooner.
    assert.equal(lh.pickBestPrice(list, {priority: "both"}).requestId, "A");
    assert.equal(lh.pickBestPrice(list, {priority: "both", bothDays: 3,
      bothPercent: 20}).requestId, "B");
  });
  it("both: the cheapest without a range stays (no range is never sooner)",
      () => {
        assert.equal(lh.pickBestPrice([offer("A", 50000),
          offer("B", 51000, range(2, 3))], {priority: "both"}).requestId, "A");
        assert.equal(lh.pickBestPrice([offer("A", 50000, range(28, 42)),
          offer("B", 51000)], {priority: "both"}).requestId, "A");
      });
  it("neededBy: a yes beats a cheaper no for every priority", () => {
    const list = [offer("A", 40000, range(5, 7), {canMeet: "no"}),
      offer("B", 60000, range(20, 30), {canMeet: "yes"})];
    for (const priority of ["price", "fast", "both"]) {
      const r = lh.pickBestPrice(list, {priority, neededBy: "2027-02-01"});
      assert.equal(r.requestId, "B", priority);
      assert.deepEqual(lh.whyOf(r, list, {neededBy: {date: "2027-02-01"}}),
          {code: "meets_date", of: 2, days: 0, percent: 0,
            date: "2027-02-01"});
    }
  });
  it("neededBy: no yes -> among the maybes; none -> everyone", () => {
    const list = [offer("A", 40000, null, {canMeet: "no"}),
      offer("B", 60000, null, {canMeet: "maybe"}),
      offer("C", 55000, null, {canMeet: "maybe"})];
    assert.equal(lh.pickBestPrice(list, {priority: "price",
      neededBy: "2027-02-01"}).requestId, "C");
    assert.equal(lh.pickBestPrice([offer("A", 400), offer("B", 300)],
        {priority: "price", neededBy: "2027-02-01"}).requestId, "B");
    // Without a date canMeet means nothing.
    assert.equal(lh.pickBestPrice(list, {priority: "price"}).requestId, "A");
  });
  it("a partial price wins only when no full price exists", () => {
    assert.equal(lh.pickBestPrice([offer("A", 30000, null, {partial: true}),
      offer("B", 50000)], {priority: "price"}).requestId, "B");
    assert.equal(lh.pickBestPrice([offer("A", 30000, null, {partial: true}),
      offer("B", 35000, null, {partial: true})], {priority: "price"})
        .requestId, "A");
  });
  it("offerOf reads the stored estimate", () => {
    const o = lh.offerOf({id: "r1", estimate: {totalCents: 1200,
      transit: {minDays: 3, maxDays: 5}, canMeet: "yes",
      pieces: [{id: "p", cents: 0, declined: true}]}});
    assert.deepEqual(o, {requestId: "r1", totalCents: 1200,
      transit: {minDays: 3, maxDays: 5}, canMeet: "yes", partial: true});
  });
});

// ---------------------------------------------------------------------------

const handling = (extra = {}) => ({
  ...lh.newHandling({priority: "both", ready: true, nowMs: T0, settings: {},
    askId: "ask1"}), ...extra});
const askOf = (extra = {}, h = {}) => {
  const hh = handling(h);
  return {id: "ask1", status: "open", handledBy: "laawol", createdAtMs: T0,
    answerByMs: hh.deadlineMs, endsAtMs: hh.deadlineMs + 48 * HOUR,
    destinationCountryName: "Guinea", shipMode: "sea", token: "tok",
    sender: {name: "Awa"}, handling: hh, ...extra};
};
const child = (id, extra = {}) => ({id, status: "new", businessId: `b-${id}`,
  handledBy: "laawol", ask: {state: "open", count: 2, answerByMs: 0},
  handling: lh.childHandling({ready: true, priority: "both"}), ...extra});
const priced = (id, cents, extra = {}) => child(id, {status: "estimate_sent",
  estimate: {totalCents: cents, transit: {minDays: 20, maxDays: 30}},
  ...extra});
const answered = (c, answer = "best") => ({...c, handling: {...c.handling,
  bestPriceAsk: {askedAtMs: T0, fromCents: c.estimate.totalCents,
    floorCents: 1, answer, priceCents: c.estimate.totalCents,
    answeredAtMs: T0 + HOUR}}});
const opened = (c) => ({...c, handling: {...c.handling,
  bestPriceAsk: {askedAtMs: T0, fromCents: c.estimate.totalCents,
    floorCents: 1, answer: "", priceCents: 0, answeredAtMs: 0}}});

describe("the best-price ask", () => {
  it("opens for a ready customer with 2+ companies", () => {
    const c = priced("r1", 50000);
    const ask = lh.openBestPriceAsk(c, {count: 2, maxPercent: 10,
      nowMs: T0});
    assert.equal(ask.fromCents, 50000);
    assert.equal(ask.floorCents, 45000);
    assert.equal(ask.answer, "");
    assert.equal(lh.openBestPriceAsk(c, {count: 1, maxPercent: 10,
      nowMs: T0}), null);
    const notReady = {...c, handling: lh.childHandling({ready: false,
      priority: "both"})};
    assert.equal(lh.openBestPriceAsk(notReady, {count: 3, maxPercent: 10,
      nowMs: T0}), null);
    assert.equal(lh.openBestPriceAsk(opened(c), {count: 3, maxPercent: 10,
      nowMs: T0}), null);
  });
  it("moves with a price change while open, not after the answer", () => {
    const open = opened(priced("r1", 50000)).handling.bestPriceAsk;
    assert.equal(lh.movedBestPriceAsk(open, 40000, 10, 0).floorCents, 36000);
    assert.equal(lh.movedBestPriceAsk(open, 50000, 10, 0), null);
    assert.equal(lh.movedBestPriceAsk({...open, answer: "best"}, 40000, 10,
        0), null);
  });
  it("bestPriceDecision: every refusal of §4.7, equal = best", () => {
    const base = {...opened(priced("r1", 50000)),
      ask: {state: "open", count: 2, answerByMs: T0 + 24 * HOUR}};
    base.handling.bestPriceAsk.floorCents = 45000;
    const now = T0 + HOUR;
    const code = (c, input) => lh.bestPriceDecision(c, input, now).code;
    assert.equal(code(priced("r1", 50000), {answer: "best"}),
        "best_price_not_asked");
    assert.equal(code({...base, handledBy: "", handling: null},
        {answer: "best"}), "best_price_not_asked");
    const done = {...base, handling: {...base.handling,
      bestPriceAsk: {...base.handling.bestPriceAsk, answer: "best"}}};
    assert.equal(code(done, {answer: "best"}), "best_price_answered");
    assert.equal(code({...base, status: "declined"}, {answer: "best"}),
        "best_price_closed");
    assert.equal(code({...base, ask: {...base.ask, state: "no_answer"}},
        {answer: "best"}), "best_price_closed");
    assert.equal(lh.bestPriceDecision(base, {answer: "best"},
        T0 + 25 * HOUR).code, "best_price_closed");
    assert.equal(code(base, {answer: "lower", cents: 50001}),
        "best_price_not_lower");
    assert.equal(code(base, {answer: "lower"}), "best_price_not_lower");
    assert.equal(code(base, {answer: "maybe"}), "best_price_not_lower");
    const low = lh.bestPriceDecision(base, {answer: "lower", cents: 44999},
        now);
    assert.equal(low.code, "best_price_too_low");
    assert.deepEqual(low.details, {floorCents: 45000});
    assert.deepEqual(lh.bestPriceDecision(base, {answer: "lower",
      cents: 50000}, now), {code: null, answer: "best", cents: 50000});
    assert.deepEqual(lh.bestPriceDecision(base, {answer: "lower",
      cents: 46000}, now), {code: null, answer: "lowered", cents: 46000});
    assert.deepEqual(lh.bestPriceDecision(base, {answer: "best"}, now),
        {code: null, answer: "best", cents: 50000});
  });
});

describe("finalState", () => {
  const ask = askOf();
  it("declined and no answer are final; no price is waiting", () => {
    assert.deepEqual(lh.finalState(child("a", {ask: {state: "declined"}}),
        ask, T0), {final: true, kind: "declined"});
    assert.deepEqual(lh.finalState(child("a", {ask: {state: "no_answer"}}),
        ask, T0), {final: true, kind: "no_answer"});
    assert.deepEqual(lh.finalState(child("a"), ask, T0),
        {final: false, kind: "waiting"});
  });
  it("a not-ready customer's price is final at once", () => {
    const c = priced("a", 500, {handling: lh.childHandling({ready: false,
      priority: "both"})});
    assert.deepEqual(lh.finalState(c, ask, T0), {final: true, kind: "priced"});
  });
  it("ready with an open ask is not final until answered or the deadline",
      () => {
        const c = opened(priced("a", 500));
        assert.deepEqual(lh.finalState(c, ask, T0 + HOUR),
            {final: false, kind: "best_price_open"});
        assert.equal(lh.finalState(answered(priced("a", 500)), ask,
            T0 + HOUR).final, true);
        assert.equal(lh.finalState(c, ask, ask.handling.deadlineMs).final,
            true);
      });
  it("one company asked = final", () => {
    const c = priced("a", 500, {ask: {state: "open", count: 1}});
    assert.equal(lh.finalState(c, ask, T0 + HOUR).final, true);
  });
  it("a price that arrives in needs_call is final", () => {
    const c = opened(priced("a", 500));
    assert.equal(lh.finalState(c, askOf({}, {state: "needs_call"}),
        T0 + HOUR).final, true);
  });
});

describe("handledStep (§4.9)", () => {
  const run = (ask, kids, now, settings = {}) =>
    lh.handledStep(ask, kids, settings, now);

  it("nothing due while companies are still pricing", () => {
    const ask = askOf();
    const s = run(ask, [child("a"), opened(priced("b", 500))], T0 + HOUR);
    assert.deepEqual(s.handlingPatch, {});
    assert.deepEqual(s.outbox, []);
    assert.equal(s.end, null);
    // Next look: halfway (not yet told).
    assert.equal(s.dueAtMs, ask.handling.halfwayAtMs);
  });
  it("every child final, 1+ price -> ready with a result and admin_ready",
      () => {
        const ask = askOf();
        const now = T0 + 2 * HOUR;
        const s = run(ask, [answered(priced("a", 50000)),
          child("b", {ask: {state: "declined", count: 2}})], now);
        assert.equal(s.handlingPatch.state, "ready");
        assert.deepEqual(s.handlingPatch.result, {requestId: "a", tag: "both",
          computedAtMs: now});
        assert.deepEqual(s.outbox, ["admin_ready"]);
        assert.equal(s.dueAtMs, now);
        assert.deepEqual(s.childPatches, [{id: "a", fields: {
          "handling.final": true, "handling.finalAtMs": now}}]);
      });
  it("autoSend sends at once; a hold blocks it but not the ready state",
      () => {
        const kids = [answered(priced("a", 50000)), answered(priced("b",
            60000))];
        const now = T0 + 2 * HOUR;
        const auto = run(askOf(), kids, now, {autoSend: true});
        assert.equal(auto.handlingPatch.state, "sent");
        assert.deepEqual(auto.handlingPatch.sentBy, {auto: true});
        assert.deepEqual(auto.outbox, ["admin_ready", "result"]);
        assert.equal(auto.askPatch.endsAtMs, now + 48 * HOUR);
        assert.ok(auto.childPatches.some((p) =>
          p.fields["ask.endsAtMs"] === now + 48 * HOUR));
        const held = run(askOf({}, {held: {byUid: "x", atMs: now}}), kids,
            now, {autoSend: true});
        assert.equal(held.handlingPatch.state, "ready");
        assert.deepEqual(held.outbox, ["admin_ready"]);
      });
  it("every child final, 0 prices (all declined) -> needs_call, no extension",
      () => {
        const s = run(askOf(), [child("a", {ask: {state: "declined"}}),
          child("b", {ask: {state: "declined"}})], T0 + HOUR);
        assert.equal(s.handlingPatch.state, "needs_call");
        assert.equal(s.handlingPatch.extendedAtMs, undefined);
        assert.deepEqual(s.outbox, ["admin_needs_call"]);
      });
  it("halfway: ready, waiting, a company without a price -> admin_halfway",
      () => {
        const ask = askOf();
        const at = ask.handling.halfwayAtMs;
        const kids = [child("a"), answered(priced("b", 500))];
        assert.deepEqual(run(ask, kids, at - 1).outbox, []);
        const s = run(ask, kids, at);
        assert.deepEqual(s.outbox, ["admin_halfway"]);
        assert.deepEqual(lh.companyCallsDue(ask, kids, at),
            [{requestId: "a", reason: "no_price"}]);
        assert.deepEqual(lh.companyCallsDue(ask, [opened(priced("c", 5))],
            at), [{requestId: "c", reason: "best_price"}]);
        // Once told, never again; a not-ready customer never.
        const told = askOf({}, {told: {...ask.handling.told,
          adminHalfwayAtMs: at}});
        assert.deepEqual(run(told, kids, at + HOUR).outbox, []);
        const notReady = askOf({}, {ready: false});
        assert.deepEqual(run(notReady, kids, at).outbox, []);
        assert.deepEqual(lh.companyCallsDue(notReady, kids, at), []);
      });
  it("deadline, 1+ price: the silent close no_answer, the priced go final",
      () => {
        const ask = askOf();
        const at = ask.handling.deadlineMs;
        const s = run(ask, [child("a"), opened(priced("b", 500))], at);
        assert.deepEqual(s.expireChildren, [{id: "a", state: "no_answer"}]);
        assert.equal(s.handlingPatch.state, "ready");
        assert.equal(s.handlingPatch.result.requestId, "b");
        assert.deepEqual(s.childPatches, [{id: "b", fields: {
          "handling.final": true, "handling.finalAtMs": at}}]);
      });
  it("deadline, 0 prices, not extended -> one more window and 'later'",
      () => {
        const ask = askOf();
        const at = ask.handling.deadlineMs;
        const s = run(ask, [child("a"), child("b")], at + 60 * 1000);
        const next = clock.addBusinessHours(at, 24);
        assert.equal(s.handlingPatch.deadlineMs, next);
        assert.equal(s.handlingPatch.extendedAtMs, at + 60 * 1000);
        assert.equal(s.askPatch.answerByMs, next);
        assert.equal(s.askPatch.endsAtMs, next + 48 * HOUR);
        assert.deepEqual(s.outbox, ["later"]);
        assert.deepEqual(s.expireChildren, []);
        assert.deepEqual(s.childPatches.map((p) => p.fields), [
          {"ask.answerByMs": next, "ask.endsAtMs": next + 48 * HOUR},
          {"ask.answerByMs": next, "ask.endsAtMs": next + 48 * HOUR}]);
      });
  it("deadline, 0 prices, extended -> needs_call; children stay open", () => {
    const ask = askOf({}, {extendedAtMs: T0 + 30 * HOUR});
    const s = run(ask, [child("a"), child("b")], ask.handling.deadlineMs);
    assert.equal(s.handlingPatch.state, "needs_call");
    assert.deepEqual(s.outbox, ["admin_needs_call"]);
    assert.deepEqual(s.expireChildren, []);
    // Nothing more once in needs_call.
    const again = run(askOf({}, {extendedAtMs: 1, state: "needs_call",
      told: {adminNeedsCallAtMs: 5}}), [child("a")], ask.handling.deadlineMs);
    assert.deepEqual(again.handlingPatch, {});
    assert.deepEqual(again.outbox, []);
  });
  it("a price arriving in needs_call -> ready at once", () => {
    const ask = askOf({}, {state: "needs_call", extendedAtMs: 1});
    const now = ask.handling.deadlineMs - HOUR;
    const s = run(ask, [child("a"), opened(priced("b", 700))], now);
    assert.equal(s.handlingPatch.state, "ready");
    assert.equal(s.handlingPatch.result.requestId, "b");
  });
  it("endsAtMs ends the ask, closed, no customer message", () => {
    const ask = askOf({}, {state: "ready", outbox: ["later", "admin_ready"]});
    const s = run(ask, [priced("a", 500), child("b")], ask.endsAtMs);
    assert.equal(s.end, "no_choice");
    assert.equal(s.handlingPatch.state, "closed");
    assert.deepEqual(s.outbox, ["admin_ready"]);
    assert.deepEqual(s.expireChildren, [{id: "a", state: "no_choice"},
      {id: "b", state: "no_answer"}]);
    assert.equal(run(askOf(), [child("a")], askOf().endsAtMs).end,
        "no_prices");
  });
  it("a sent ask only ends at endsAtMs", () => {
    const sentAt = T0 + 3 * HOUR;
    const ask = askOf({endsAtMs: sentAt + 48 * HOUR}, {state: "sent",
      sentAtMs: sentAt, result: {requestId: "a", tag: "both"},
      told: {resultAtMs: sentAt}});
    const kids = [priced("a", 500), child("b")];
    const before = run(ask, kids, ask.handling.deadlineMs + HOUR);
    assert.deepEqual(before.handlingPatch, {});
    assert.deepEqual(before.expireChildren, []);
    assert.equal(before.dueAtMs, sentAt + 48 * HOUR);
    assert.equal(run(ask, kids, sentAt + 48 * HOUR).end, "no_choice");
  });
  it("chosen / cancelled asks only record their state", () => {
    assert.deepEqual(run(askOf({status: "chosen"}), [], T0).handlingPatch,
        {state: "chosen"});
    const c = run(askOf({status: "cancelled"}, {outbox: ["result"]}), [], T0);
    assert.deepEqual(c.handlingPatch, {state: "closed"});
    assert.deepEqual(c.outbox, []);
    assert.equal(c.dueAtMs, 0);
  });
  it("idempotent: a second run adds nothing to the outbox", () => {
    const ask = askOf();
    const kids = [answered(priced("a", 50000))];
    const now = T0 + 2 * HOUR;
    const first = run(ask, kids, now);
    const after = {...ask, handling: {...ask.handling, ...first.handlingPatch,
      outbox: first.outbox}};
    const kidsAfter = kids.map((k) => ({...k, handling: {...k.handling,
      final: true}}));
    const second = run(after, kidsAfter, now + 1);
    assert.deepEqual(second.outbox, ["admin_ready"]);
    assert.deepEqual(second.handlingPatch, {});
    // Told -> not again even when the outbox was emptied.
    const told = {...after, handling: {...after.handling, outbox: [],
      told: {...after.handling.told, adminReadyAtMs: now}}};
    assert.deepEqual(run(told, kidsAfter, now + 2).outbox, []);
  });
  it("an ask Laawol does not handle gives nothing", () => {
    const s = lh.handledStep({id: "x", status: "open"}, [], {}, T0);
    assert.deepEqual(s.outbox, []);
    assert.equal(s.dueAtMs, 0);
  });
});

describe("what each side sees", () => {
  it("customerHandlingView: waiting, then the result once sent", () => {
    const ask = askOf();
    const kids = [priced("a", 500), priced("b", 600), child("c")];
    const waiting = lh.customerHandlingView(ask, kids, {callPhoneE164:
      "+13475550100"}, T0);
    assert.equal(waiting.phase, "waiting");
    assert.equal(waiting.result, null);
    assert.equal(waiting.deadline, new Date(ask.handling.deadlineMs)
        .toISOString());
    assert.equal(waiting.callPhoneE164, "+13475550100");
    assert.equal(waiting.whatsappE164, "+13475596214");
    assert.equal(waiting.pausedKind, "");
    assert.equal(lh.customerHandlingView(ask, kids, {}, ny("2027-01-09", 9))
        .pausedKind, "weekend");
    const sent = askOf({}, {state: "sent", result: {requestId: "a",
      tag: "price"}});
    assert.deepEqual(lh.customerHandlingView(sent, kids, {}, T0).result,
        {requestId: "a", tag: "price", otherCount: 1});
    assert.equal(lh.customerHandlingView(askOf({status: "chosen"},
        {state: "chosen", result: {requestId: "a", tag: "both"}}), kids, {},
    T0).phase, "result");
    assert.equal(lh.customerHandlingView(askOf({status: "ended"}), kids, {},
        T0).phase, "closed");
    assert.equal(lh.customerHandlingView({status: "open"}, kids, {}, T0),
        null);
  });
  it("handledTab", () => {
    assert.equal(lh.handledTab(askOf(), [], T0), "waiting");
    assert.equal(lh.handledTab(askOf({}, {state: "ready"}), [], T0), "ready");
    assert.equal(lh.handledTab(askOf({}, {state: "needs_call"}), [], T0),
        "needs_call");
    assert.equal(lh.handledTab(askOf({}, {state: "sent"}), [], T0), "sent");
    assert.equal(lh.handledTab(askOf({status: "ended"}), [], T0), "sent");
  });
  it("dueAtOf: now with an outbox, else the next timer, 0 when closed",
      () => {
        const ask = askOf();
        assert.equal(lh.dueAtOf({...ask, handling: {...ask.handling,
          outbox: ["later"]}}, T0), T0);
        assert.equal(lh.dueAtOf(ask, T0), ask.handling.halfwayAtMs);
        assert.equal(lh.dueAtOf(ask, ask.handling.halfwayAtMs + 1),
            ask.handling.deadlineMs);
        assert.equal(lh.dueAtOf({...ask, handling: {...ask.handling,
          state: "closed"}}, T0), 0);
      });
});

describe("words", () => {
  it("pushText EN + FR", () => {
    const ask = askOf({}, {code: "L-7K3QXA",
      deadlineMs: ny("2027-01-11", 18)});
    assert.deepEqual(lh.pushText("handled_result", ask, "en",
        {totalCents: 45000}), {title: "Your price is ready",
      body: "$450.00 to Guinea. Tap to accept."});
    assert.deepEqual(lh.pushText("handled_result", ask, "fr",
        {totalCents: 45000, destinationFr: "Guinée"}),
    {title: "Votre prix est prêt",
      body: "450,00 $ pour Guinée. Touchez pour accepter."});
    assert.equal(lh.pushText("handled_later", ask, "en").title,
        "Your price will come by Mon, Jan 11, 6:00 PM");
    assert.equal(lh.pushText("handled_later", ask, "fr").title,
        "Votre prix arrivera d'ici lun. 11 janv., 18:00");
    assert.deepEqual(lh.pushText("admin_ready", ask, "en"),
        {title: "Ready to check · L-7K3QXA", body: "Guinea · Sea"});
    assert.deepEqual(lh.pushText("admin_needs_call", ask, "en"),
        {title: "Call the customer · L-7K3QXA", body: "No price yet."});
    assert.deepEqual(lh.pushText("admin_halfway", ask, "en", {count: 2}),
        {title: "Call companies · L-7K3QXA", body: "2 have not answered."});
    assert.equal(lh.pushText("admin_halfway", ask, "fr", {count: 2}).title,
        "Appeler les entreprises · L-7K3QXA");
  });
  it("shortTimeText: Mon 6:00 PM / lun. 18:00", () => {
    assert.equal(lh.shortTimeText(ny("2027-01-11", 18), "en"), "Mon 6:00 PM");
    assert.equal(lh.shortTimeText(ny("2027-01-11", 18), "fr"), "lun. 18:00");
    assert.equal(lh.shortTimeText(ny("2027-01-11", 0, 5), "en"),
        "Mon 12:05 AM");
  });
  it("templateValues", () => {
    const ask = askOf({}, {deadlineMs: ny("2027-01-11", 18)});
    const v = lh.templateValues(ask, {estimate: {totalCents: 45000}},
        {destinationFr: "Guinée"});
    assert.deepEqual(v, {name: "Awa", priceEn: "$450.00",
      priceFr: "450,00 $", destinationEn: "Guinea", destinationFr: "Guinée",
      timeEn: "Mon, Jan 11, 6:00 PM", timeFr: "lun. 11 janv., 18:00",
      token: "tok"});
  });
  it("optionsBlock: off unless both gates; the closed days", () => {
    const on = lh.optionsBlock({enabled: true}, true, ny("2027-01-02", 11));
    assert.equal(on.enabled, true);
    assert.equal(on.closedDays[0], "2027-01-02");
    assert.equal(on.closedDays.length, 11);
    assert.equal(lh.optionsBlock({enabled: true}, false, T0).enabled, false);
    assert.equal(lh.optionsBlock({}, true, T0).enabled, false);
  });
  it("submitAnswerHandling: the weekend line", () => {
    const fri = ny("2027-01-08", 18);
    const h = lh.newHandling({priority: "price", ready: false, nowMs: fri,
      settings: {}, askId: "z"});
    const out = lh.submitAnswerHandling({createdAtMs: fri, handling: h}, fri);
    assert.equal(out.pausedKind, "weekend");
    assert.equal(out.priority, "price");
    assert.equal(out.ready, false);
    assert.equal(out.deadline, new Date(ny("2027-01-11", 18)).toISOString());
  });
  it("every refusal has an English sentence", () => {
    for (const code of ["handling_off", "handling_invalid",
      "handled_not_ready", "bargain_laawol", "best_price_not_asked",
      "best_price_answered", "best_price_closed", "best_price_not_lower",
      "best_price_too_low", "handled_price_final", "handled_not_found",
      "handled_already_sent", "handled_settings_invalid"]) {
      assert.ok(lh.HANDLES_MESSAGES[code], code);
    }
  });
});

describe("the time line before Send (WhatsApp form)", () => {
  it("no closed day: 'Your price will come by'; both languages", () => {
    const en = lh.priceByLine({priority: "both", settings: {}, nowMs: T0,
      lang: "en"});
    assert.equal(en.deadlineMs, ny("2027-01-05", 10));
    assert.equal(en.kind, "");
    assert.match(en.text, /^Your price will come by /);
    assert.match(lh.priceByLine({priority: "fast", settings: {}, nowMs: T0,
      lang: "fr"}).text, /^Votre prix arrivera d'ici /);
  });
  it("a weekend or a holiday on the way says so", () => {
    const fri = ny("2027-01-08", 18);
    const weekend = lh.priceByLine({priority: "both", settings: {},
      nowMs: fri, lang: "en"});
    assert.equal(weekend.kind, "weekend");
    assert.match(weekend.text, /^Weekend: your price by Mon/);
    assert.match(lh.priceByLine({priority: "both", settings: {},
      nowMs: fri, lang: "fr"}).text, /^Week-end : votre prix d'ici lun/);
    // Wednesday 10 PM before Thanksgiving (11/25/2027): 6 h end Friday.
    const holiday = lh.priceByLine({priority: "fast", settings: {},
      nowMs: ny("2027-11-24", 22), lang: "en"});
    assert.equal(holiday.kind, "holiday");
    assert.equal(holiday.deadlineMs, ny("2027-11-26", 4));
    assert.match(holiday.text, /^Holiday: your price by Fri/);
    // Sent on a Saturday: the owner's line.
    const sat = lh.priceByLine({priority: "both", settings: {},
      nowMs: ny("2027-01-02", 11), lang: "en"});
    assert.equal(sat.text, "Weekend: your price by Mon, Jan 4, 6:00 PM.");
    assert.equal(sat.deadlineMs, ny("2027-01-04", 18));
    assert.equal(lh.priceByLine({priority: "fast", settings: {},
      nowMs: ny("2027-01-02", 11), lang: "en"}).deadlineMs,
    ny("2027-01-04", 12));
    // A known deadline is kept.
    assert.equal(lh.priceByLine({lang: "en", nowMs: T0,
      deadlineMs: T0 + HOUR}).deadlineMs, T0 + HOUR);
  });
});

describe("Laawol's list and detail", () => {
  const priced = (id, businessId, cents, extra = {}) => ({id, businessId,
    businessName: businessId.toUpperCase(), status: "estimate_sent",
    estimate: {totalCents: cents, version: 1}, ask: {state: "open"},
    handling: {by: "laawol", final: true}, pieces: [{id: "p1"}],
    ...extra});
  const askOf = (extra = {}) => ({id: "ask1", createdAtMs: T0,
    status: "open", shipMode: "sea", destinationCountryId: "gn",
    destinationCountryName: "Guinea", handoff: "bring_in",
    sender: {name: "Fatou Diallo", phoneE164: "+16465550100"},
    receiver: {name: "Mariama", phoneE164: "+224620000000"},
    handledBy: "laawol", handling: {by: "laawol", priority: "price",
      ready: true, code: "L-ABC234", state: "ready",
      deadlineMs: T0 + 24 * HOUR, extendedAtMs: 0, held: null,
      result: {requestId: "r2", tag: "price"}, told: {}}, ...extra});

  it("a row: tab, counts, result, no calls once sent", () => {
    const kids = [priced("r1", "a", 9000), priced("r2", "b", 8000),
      {id: "r3", businessId: "c", status: "new", estimate: null,
        ask: {state: "open"}, handling: {by: "laawol"}}];
    const row = lh.adminRow(askOf(), {children: kids, nowMs: T0 + HOUR,
      businessPhones: {a: "+16465550199"}});
    assert.equal(row.tab, "ready");
    assert.equal(row.code, "L-ABC234");
    assert.equal(row.customerName, "Fatou Diallo");
    assert.deepEqual(row.result, {businessName: "B", totalCents: 8000,
      tag: "price"});
    assert.deepEqual(row.counts, {asked: 3, priced: 2, final: 2});
    assert.equal(row.reached, null);
    const sent = lh.adminRow(askOf({handling: {...askOf().handling,
      state: "sent", sentAtMs: T0, told: {result: {push: true, sms: false,
        whatsapp: false}}}}), {resultChild: kids[1], nowMs: T0});
    assert.equal(sent.tab, "sent");
    assert.deepEqual(sent.companyCalls, []);
    assert.deepEqual(sent.reached, {push: true, sms: false,
      whatsapp: false});
  });

  it("the detail: every company, first and final price, the why", () => {
    const kids = [priced("r1", "a", 8500, {estimateHistory: [
      {totalCents: 9000}, {totalCents: 8500}], handling: {by: "laawol",
      final: true, bestPriceAsk: {answer: "lowered", priceCents: 8500,
        answeredAtMs: T0}}}), priced("r2", "b", 8000)];
    const d = lh.adminDetail(askOf(), kids, {nowMs: T0 + HOUR,
      businessPhones: {b: "+16465550188"}});
    const a = d.companies.find((c) => c.requestId === "r1");
    assert.equal(a.firstCents, 9000);
    assert.equal(a.totalCents, 8500);
    assert.equal(a.bestPrice.answer, "lowered");
    assert.equal(a.state, "priced");
    const b = d.companies.find((c) => c.requestId === "r2");
    assert.equal(b.isResult, true);
    assert.equal(b.businessPhoneE164, "+16465550188");
    assert.equal(d.result.requestId, "r2");
    assert.ok(d.result.why);
    assert.equal(d.ask.receiver.name, "Mariama");
  });
});
