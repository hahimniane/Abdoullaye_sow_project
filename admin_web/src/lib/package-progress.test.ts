import assert from "node:assert/strict";
import test from "node:test";

import { progressOf, progressPath, progressText } from "./package-progress.ts";

const GENERAL = { viaBusiness: false };
const OWN_LINK = { viaBusiness: true };

test("the general form has six steps in order", () => {
  assert.deepEqual(progressPath(GENERAL), ["where", "items", "handoff", "compare", "when", "people"]);
  assert.deepEqual(progressOf("where", GENERAL), { index: 1, total: 6, fraction: 1 / 6 });
  assert.equal(progressOf("people", GENERAL)?.index, 6);
});

test("a business's own link has no comparison: five steps", () => {
  assert.deepEqual(progressPath(OWN_LINK), ["where", "items", "handoff", "when", "people"]);
  assert.deepEqual([progressOf("when", OWN_LINK)?.index, progressOf("when", OWN_LINK)?.total], [4, 5]);
  assert.equal(progressOf("compare", OWN_LINK), null);
});

test("the total never changes along a flow, even when the day-and-time screen is skipped", () => {
  // Regression: "Step 1 of 6" on the first screen, then "Step 4 of 5" on the comparison.
  for (const path of [GENERAL, OWN_LINK]) {
    const full = progressPath(path).map((step) => progressOf(step, path)!);
    const skipped = progressPath(path).filter((step) => step !== "when").map((step) => progressOf(step, path)!);
    for (const seen of [full, skipped]) {
      assert.equal(new Set(seen.map((p) => p.total)).size, 1, "one total for the whole flow");
      for (let i = 1; i < seen.length; i += 1) assert.ok(seen[i].index > seen[i - 1].index, "the step number only goes up");
      assert.equal(seen[seen.length - 1].fraction, 1, "the last screen fills the bar");
    }
  }
  // Skipping the day and time jumps from the comparison (4) to the details (6).
  assert.equal(progressOf("compare", GENERAL)?.index, 4);
  assert.equal(progressOf("people", GENERAL)?.index, 6);
});

test("the sent screen has no progress; the text is in both languages", () => {
  assert.equal(progressOf("sent", GENERAL), null);
  const two = progressOf("items", GENERAL)!;
  assert.equal(progressText(two, "en"), "Step 2 of 6");
  assert.equal(progressText(two, "fr"), "Étape 2 sur 6");
});

test("with the Laawol choice, its questions are one step and the totals stay put", () => {
  assert.deepEqual(progressPath({ viaBusiness: false, handled: true }), ["where", "items", "handoff", "how", "compare", "when", "people"]);
  assert.deepEqual(progressPath({ viaBusiness: false, handled: true, namesHidden: true }), ["where", "items", "handoff", "how", "people"]);
  assert.deepEqual(progressPath({ viaBusiness: true, handled: true }), progressPath(OWN_LINK));
});
