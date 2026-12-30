import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Regressions found by the local test of the simple request screen (12/30/2026).
const panel = readFileSync(new URL("../components/business/package-requests-panel.tsx", import.meta.url), "utf8");

test("'Needs your price' shows only while the row has no price", () => {
  const at = panel.indexOf("Needs your price</small>");
  assert.ok(at > 0);
  const before = panel.slice(Math.max(0, at - 160), at);
  assert.match(before, /\) : needs \? \(/, "the label must sit behind the needs check");
});

test("the required arrival question is not hidden under More options", () => {
  const moreStart = panel.indexOf('<section className="pkq-more">');
  const moreEnd = panel.indexOf("</section>", moreStart);
  const transit = panel.indexOf("pkr-transit-form");
  assert.ok(moreStart > 0 && moreEnd > moreStart && transit > 0);
  assert.ok(transit > moreEnd, "Arrives in about must come after More options closes");
});

test("More options does not open by itself for the required arrival question, and stays open once opened", () => {
  assert.match(panel, /transitMissing: false,/);
  assert.match(panel, /canMeetMissing: false,/);
  assert.match(panel, /if \(moreAuto && moreChoice === null\) setMoreChoice\(true\)/);
});
