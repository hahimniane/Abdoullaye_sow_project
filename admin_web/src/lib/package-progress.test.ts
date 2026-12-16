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
