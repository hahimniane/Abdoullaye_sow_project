import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ATTRIBUTE_TRANSLATIONS, TEXT_TRANSLATIONS } from "./french-dom.ts";

// Every fixed string the simple business request screen shows
// (docs/BUSINESS_REQUEST_SIMPLE.md). Built sentences (group titles, sums,
// the closed line, the progress, the result tile) are made in both
// languages in request-groups.ts and tested there.
const TEXT = [
  "What they send",
  "Ask about it",
  "We can't take it",
  "Undo",
  "Price separately",
  "More options",
  "An item is free",
  "Show my normal price",
  "Customer weighed it",
  "Weight not known",
  "Your price per kg",
  "Closed",
  "Your price",
  "Result",
  "Details",
  "Message",
  "Change my price",
  "Back",
  "Not taken",
  "Free",
  "Send your price",
];
const ATTRIBUTES = ["See all photos", "Where this price stands", "Priced by weight"];

test("every new string of the simple request screen has its French", () => {
  for (const key of TEXT) assert.ok(TEXT_TRANSLATIONS[key], `missing French text: ${key}`);
  for (const key of ATTRIBUTES) assert.ok(ATTRIBUTE_TRANSLATIONS[key], `missing French attribute: ${key}`);
});

test("the screen uses the strings this test lists", () => {
  const panel = readFileSync(new URL("../components/business/package-requests-panel.tsx", import.meta.url), "utf8");
  const kg = readFileSync(new URL("../components/business/per-kg-editor.tsx", import.meta.url), "utf8");
  for (const key of ["What they send", "Ask about it", "Price separately", "More options", "An item is free", "Show my normal price", "See all photos", "Where this price stands"]) {
    assert.ok(panel.includes(key), `not on the screen: ${key}`);
  }
  assert.ok(panel.includes("We can&apos;t take it"));
  assert.ok(kg.includes("Customer weighed it"));
  assert.ok(kg.includes('aria-label="Priced by weight"'));
});
