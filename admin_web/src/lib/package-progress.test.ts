import assert from "node:assert/strict";
import test from "node:test";

import { progressOf, progressPath, progressText } from "./package-progress.ts";

const FULL = { viaBusiness: false, skipsWhen: false };

test("the full path has six steps in order", () => {
  assert.deepEqual(progressPath(FULL), ["where", "items", "handoff", "compare", "when", "people"]);
  assert.deepEqual(progressOf("where", FULL), { index: 1, total: 6, fraction: 1 / 6 });
  assert.equal(progressOf("people", FULL)?.index, 6);
});

test("skipped steps are not counted", () => {
  assert.equal(progressOf("people", { viaBusiness: true, skipsWhen: false })?.total, 5);
  assert.equal(progressOf("people", { viaBusiness: false, skipsWhen: true })?.total, 5);
  const short = { viaBusiness: true, skipsWhen: true };
  assert.equal(progressOf("people", short)?.index, 4);
  assert.equal(progressOf("people", short)?.fraction, 1);
  assert.equal(progressOf("when", short), null);
});

test("the sent screen has no progress; the text is in both languages", () => {
  assert.equal(progressOf("sent", FULL), null);
  const two = progressOf("items", FULL)!;
  assert.equal(progressText(two, "en"), "Step 2 of 6");
  assert.equal(progressText(two, "fr"), "Étape 2 sur 6");
});

import { stableProgress } from "./package-progress.ts";

test("the day-and-time screen always shows its step line, even on a path that skips it", () => {
  const { progress } = stableProgress("when", { viaBusiness: false, skipsWhen: true }, null);
  assert.deepEqual([progress?.index, progress?.total], [5, 6]);
});

test("the total stays the same while the customer stays on a screen, and changes only on the next one", () => {
  let memo = null as ReturnType<typeof stableProgress>["memo"];
  const a = stableProgress("compare", { viaBusiness: false, skipsWhen: false }, memo);
  memo = a.memo;
  const b = stableProgress("compare", { viaBusiness: false, skipsWhen: true }, memo);
  assert.equal(b.progress?.total, a.progress?.total);
  assert.equal(b.progress?.index, a.progress?.index);
  const c = stableProgress("people", { viaBusiness: false, skipsWhen: true }, b.memo);
  assert.deepEqual([c.progress?.index, c.progress?.total], [5, 5]);
});

test("the pickup path counts country, items, how, compare, day and time, details", () => {
  const steps = ["where", "items", "handoff", "compare", "when", "people"] as const;
  let memo = null as ReturnType<typeof stableProgress>["memo"];
  const seen = steps.map((step) => {
    const r = stableProgress(step, { viaBusiness: false, skipsWhen: false }, memo);
    memo = r.memo;
    return `${r.progress?.index}/${r.progress?.total}`;
  });
  assert.deepEqual(seen, ["1/6", "2/6", "3/6", "4/6", "5/6", "6/6"]);
});
