"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const fix = require("../admin_fix_ask");
const packageRequests = require("../package_requests");

const NOW = 1800000000000;
const HOUR = 60 * 60 * 1000;
const ask = (extra = {}) => ({status: "open", endsAtMs: NOW + 40 * HOUR,
  answerByMs: NOW + 10 * HOUR, input: {askAll: true, pieces: []}, ...extra});
const copy = (id, businessId, status, extra = {}) => ({id, businessId,
  status, code: `R-${id}`, ask: {state: "open", count: 3}, pieces: [],
  history: [], ...extra});

test("an open ask with unpaid, unreceived copies can be fixed", () => {
  assert.equal(fix.refusal(ask(), [copy("1", "a", "new"),
    copy("2", "b", "estimate_sent")], NOW), "");
});

test("regression: a chosen copy that was received is refused", () => {
  const chosen = copy("1", "a", "received", {ask: {state: "chosen"}});
  assert.equal(fix.refusal(ask({status: "chosen", chosenRequestId: "1"}),
      [chosen, copy("2", "b", "new")], NOW), fix.REFUSAL.RECEIVED_OR_PAID);
});

test("regression: a chosen copy that was paid is refused", () => {
  const card = copy("1", "a", "confirmed", {ask: {state: "chosen"},
    payment: {timing: "card", paidCents: 5000}});
  assert.equal(fix.refusal(ask({status: "chosen", chosenRequestId: "1"}),
      [card], NOW), fix.REFUSAL.RECEIVED_OR_PAID);
  const link = copy("1", "a", "confirmed", {ask: {state: "chosen"},
    payNow: {status: "paid", paidCents: 4000, refundedCents: 0}});
  assert.equal(fix.refusal(ask({status: "chosen", chosenRequestId: "1"}),
      [link], NOW), fix.REFUSAL.RECEIVED_OR_PAID);
});

test("a chosen ask that was not received or paid can be fixed", () => {
  const chosen = copy("1", "a", "confirmed", {ask: {state: "chosen"}});
  assert.equal(fix.refusal(ask({status: "chosen", chosenRequestId: "1"}),
      [chosen, copy("2", "b", "new")], NOW), "");
});

test("an ended ask is refused", () => {
  assert.equal(fix.refusal(ask({status: "ended"}), [copy("1", "a", "new")],
      NOW), fix.REFUSAL.ENDED);
  assert.equal(fix.refusal(ask({status: "cancelled"}), [], NOW),
      fix.REFUSAL.ENDED);
  assert.equal(fix.refusal(ask({endsAtMs: NOW - 1}), [copy("1", "a", "new")],
      NOW), fix.REFUSAL.ENDED);
  const chosen = copy("1", "a", "confirmed", {ask: {state: "chosen"}});
  assert.equal(fix.refusal(ask({status: "chosen", endsAtMs: NOW - 1}),
      [chosen], NOW), fix.REFUSAL.ENDED);
});

test("the chosen copy keeps its choice and confirms its price again", () => {
  const chosen = copy("1", "a", "confirmed", {ask: {state: "chosen"},
    estimate: {totalCents: 9000}});
  const plan = fix.planCopies({children: [chosen, copy("2", "b", "new")],
    eligibleIds: ["b"], sendTo: []});
  // Never closed, even when its company no longer takes the request.
  assert.equal(plan.copies[0].action, "chosen");
  const patch = fix.chosenPatch(chosen, {pieces: null, route: {},
    note: "Phone", nowMs: NOW});
  assert.equal(patch.status, undefined);
  assert.equal(patch.estimate, undefined);
  assert.equal(patch.fixedAfterPrice, true);
  assert.equal(patch.priceAgain, true);
  assert.equal(patch.pieces, undefined);
  assert.equal(patch.history.at(-1).action, "fixed");
});

test("a fix gives companies a fresh answer window, never a shorter one", () => {
  const late = fix.extendedDeadlines({answerByMs: NOW - HOUR,
    endsAtMs: NOW + HOUR}, NOW);
  assert.equal(late.answerByMs, NOW + 24 * HOUR);
  assert.equal(late.endsAtMs, NOW + 48 * HOUR);
  const long = fix.extendedDeadlines({answerByMs: NOW + 30 * HOUR,
    endsAtMs: NOW + 60 * HOUR}, NOW);
  assert.equal(long.answerByMs, NOW + 30 * HOUR);
  assert.equal(long.endsAtMs, NOW + 60 * HOUR);
});

test("each copy is updated, re-priced, closed, kept or left alone", () => {
  const children = [
    copy("1", "a", "new"),
    copy("2", "b", "estimate_sent"),
    copy("3", "c", "new"),
    copy("4", "d", "declined", {ask: {state: "declined"}}),
    copy("5", "e", "new", {ask: {state: "no_answer"}}),
  ];
  const plan = fix.planCopies({children, eligibleIds: ["a", "b", "d", "f"],
    sendTo: ["f", "g", "a"]});
  assert.deepEqual(plan.copies.map((row) => row.action), ["update",
    "reprice", "close", "skip", "skip"]);
  // Only a ticked, eligible company without a copy is added.
  assert.deepEqual(plan.add, ["f"]);
});

test("a company that is not eligible is never added, even when ticked", () => {
  const plan = fix.planCopies({children: [], eligibleIds: ["a"],
    sendTo: ["b"]});
  assert.deepEqual(plan.add, []);
});

test("an update keeps the customer's words and photos by position", () => {
  const before = [{kind: "box", said: "ça pèse 40 kg", photoPaths: ["p/1.jpg"]},
    {kind: "barrel", said: "bleu"}];
  const after = fix.carryOver(before, [
    {kind: "box", description: "Big box", photoPaths: []},
    {kind: "car", description: "2027 Toyota Corolla"}]);
  assert.equal(after[0].said, "ça pèse 40 kg · bleu");
  assert.deepEqual(after[0].photoPaths, ["p/1.jpg"]);
  assert.equal(after[1].said, undefined);
});

test("a fixed copy waits again, keeps the old price in history", () => {
  const child = copy("2", "b", "estimate_sent", {
    estimate: {totalCents: 9000, version: 1}, estimateHistory:
      [{totalCents: 9000, version: 1}], reminders: {staff1hAt: 1}});
  const patch = fix.updatePatch(child, {pieces: [{kind: "car"}],
    route: {shipMode: "sea", destinationCountryId: "gn",
      destinationCountryName: "Guinea"},
    estimate: null, note: "  It is a car  ", nowMs: NOW});
  assert.equal(patch.status, "new");
  assert.equal(patch.estimate, null);
  assert.equal(patch.fixedAfterPrice, true);
  assert.equal(patch.fixedAtMs, NOW);
  assert.deepEqual(patch.reminders, {});
  assert.deepEqual(patch.estimateHistory, [{totalCents: 9000, version: 1}]);
  assert.equal(patch.history.at(-1).action, "fixed");
  assert.equal(patch.history.at(-1).reason, "It is a car");
  // The wait restarts from the fix.
  assert.equal(packageRequests.waitingSinceMs({createdAtMs: 1,
    createdAt: NOW - 5 * HOUR, fixedAtMs: NOW}), NOW);
});

test("a list price from the corrected pieces re-prices at once", () => {
  const child = copy("1", "a", "new");
  const estimate = {totalCents: 5000, version: 1, pieces: []};
  const patch = fix.updatePatch(child, {pieces: [], route: {}, estimate,
    note: "", nowMs: NOW});
  assert.equal(patch.status, "estimate_sent");
  assert.equal(patch.fixedAfterPrice, false);
  assert.equal(patch.estimateHistory.length, 1);
});

test("a closed copy is cancelled, never deleted", () => {
  const block = fix.closedAskBlock(copy("3", "c", "new"), NOW);
  assert.equal(block.state, "cancelled");
  assert.equal(block.closedAtMs, NOW);
  assert.equal(block.count, 3);
  assert.equal(fix.REASON, "fixed_by_laawol");
});

test("the ask keeps the corrected basket, or one list per company", () => {
  const basket = [{kind: "car"}];
  assert.deepEqual(fix.fixedInput({input: {askAll: true, pieces: [{kind:
    "box"}], photoBusinessId: "all"}}, basket, {}).pieces, basket);
  const chosen = fix.fixedInput({input: {piecesByBusiness: {old: [{kind:
    "box"}]}, businessIds: ["old"]}}, basket, {a: basket});
  assert.deepEqual(Object.keys(chosen.piecesByBusiness), ["a"]);
  assert.deepEqual(chosen.businessIds, ["old"]);
});

test("the pushes speak the reader's language", () => {
  const sent = {pieces: [{kind: "car"}]};
  assert.match(fix.customerPushText(sent, "en").title, /corrected/);
  assert.match(fix.customerPushText(sent, "fr").title, /corrigé/);
  assert.match(fix.companyPushText({code: "R-1", pieces: [{kind: "car"}]},
      "fr").title, /corrigée/);
});

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §8).
test("a fix on a handled ask clears a result not sent; a sent one stays",
    () => {
      const handled = (state, extra = {}) => ask({handledBy: "laawol",
        handling: {by: "laawol", state, sentAtMs: 0,
          result: {requestId: "2", tag: "price"}, ...extra}});
      const deadlines = fix.extendedDeadlines(handled("ready"), NOW);
      assert.deepEqual(fix.handledAskFix(handled("ready"), deadlines), {
        "handling.state": "waiting", "handling.result": null,
        "handling.deadlineMs": deadlines.answerByMs,
        "handlingDueAtMs": deadlines.answerByMs});
      assert.equal(fix.handledAskFix(handled("sent", {sentAtMs: NOW}),
          deadlines), null);
      assert.equal(fix.handledAskFix(ask(), deadlines), null);
    });

test("a repriced handled company: not final, its best-price ask again",
    () => {
      const open = ask({handledBy: "laawol", handling: {by: "laawol",
        state: "waiting"}});
      const child = copy("1", "a", "estimate_sent", {handledBy: "laawol",
        handling: {by: "laawol", ready: true, final: true, finalAtMs: NOW,
          bestPriceAsk: {answer: "best", priceCents: 9000}},
        estimate: {totalCents: 8000, pickupFeeCents: 0}});
      const next = fix.handledChildFix(child, open, {maxPercent: 10,
        nowMs: NOW});
      assert.equal(next.final, false);
      assert.equal(next.bestPriceAsk.fromCents, 8000);
      assert.equal(next.bestPriceAsk.answer, "");
      // No price after the fix: no best-price ask yet.
      assert.equal(fix.handledChildFix({...child, estimate: null}, open,
          {maxPercent: 10, nowMs: NOW}).bestPriceAsk, null);
      // Sent already: left as it is.
      assert.equal(fix.handledChildFix(child, {...open, handling:
        {by: "laawol", state: "sent", sentAtMs: NOW}}, {maxPercent: 10,
        nowMs: NOW}), null);
    });
