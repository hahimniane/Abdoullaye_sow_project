import assert from "node:assert/strict";
import test from "node:test";

import { markerFor, markerOf, moveToStep, popToEntry, startHistory } from "./package-step-history.ts";

const STEPS = ["where", "items", "handoff", "compare", "when", "people", "sent"];

test("a forward step pushes one entry; re-rendering on the same step adds none", () => {
  let h = startHistory("where");
  assert.equal(moveToStep(h, "where").action, "none");
  const a = moveToStep(h, "items");
  assert.equal(a.action, "push");
  h = a.history;
  assert.deepEqual(h, { steps: ["where", "items"], pos: 1 });
  assert.equal(moveToStep(h, "items").action, "none");
});

test("the in-page Back is the browser's Back: one path, answers untouched", () => {
  let h = moveToStep(moveToStep(startHistory("where"), "items").history, "handoff").history;
  const back = moveToStep(h, "items");
  assert.equal(back.action, "back");
  assert.deepEqual(back.history, h, "the trail only moves on the popstate");
  const popped = popToEntry(h, { i: 1, step: "items" });
  assert.equal(popped.step, "items");
  assert.equal(popped.history.pos, 1);
  // The form is now on items: the effect sees no change.
  assert.equal(moveToStep(popped.history, "items").action, "none");
});

test("going forward after Back drops the entries ahead", () => {
  let h = startHistory("where");
  h = moveToStep(h, "items").history;
  h = moveToStep(h, "handoff").history;
  h = popToEntry(h, { i: 0, step: "where" }).history;
  const next = moveToStep(h, "items");
  assert.equal(next.action, "push");
  assert.deepEqual(next.history, { steps: ["where", "items"], pos: 1 });
});

test("at the first step, Back is not ours: the browser leaves", () => {
  const h = startHistory("where");
  assert.deepEqual(popToEntry(h, null), { history: h, step: null });
});

test("a jump (an error sends the customer back several steps) is one new entry", () => {
  let h = startHistory("where");
  for (const step of ["items", "handoff", "compare", "people"]) h = moveToStep(h, step).history;
  const jump = moveToStep(h, "items");
  assert.equal(jump.action, "push");
});

test("sent replaces its entry: Back never reopens a sent form", () => {
  let h = startHistory("where");
  h = moveToStep(h, "items").history;
  const sent = moveToStep(h, "sent");
  assert.equal(sent.action, "replace");
  assert.deepEqual(sent.history, { steps: ["where", "sent"], pos: 1 });
});

test("markers carry only a position and a step, and bad ones are ignored", () => {
  const h = moveToStep(startHistory("where"), "items").history;
  assert.deepEqual(markerFor(h), { i: 1, step: "items" });
  assert.deepEqual(markerOf({ pkr: { i: 1, step: "items" }, other: 1 }, STEPS), { i: 1, step: "items" });
  for (const bad of [null, undefined, {}, { pkr: null }, { pkr: { i: -1, step: "items" } }, { pkr: { i: 1.5, step: "items" } }, { pkr: { i: 1, step: "admin" } }, { pkr: { i: "1", step: "items" } }]) {
    assert.equal(markerOf(bad, STEPS), null);
  }
});

test("an entry from before a reload (unknown trail) still moves to its step without looping", () => {
  const fresh = startHistory("compare");
  const popped = popToEntry(fresh, { i: 3, step: "handoff" });
  assert.equal(popped.step, "handoff");
  assert.equal(moveToStep(popped.history, "handoff").action, "none");
});
