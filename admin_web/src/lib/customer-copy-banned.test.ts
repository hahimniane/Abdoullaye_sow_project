import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The customer form, its sent screens and the estimate / ask pages say ONE thing about payment (paymentNote).
const FILES = [
  "src/components/package-request-form.tsx",
  "src/components/package-estimate-page.tsx",
  "src/components/package-ask-page.tsx",
  "src/components/country-waitlist-form.tsx",
  "src/lib/package-compare.ts",
  "src/lib/package-form-copy.ts",
];
const BANNED = [/Pay when you drop it off/i, /Pay when it is picked up/i, /You pay at drop-off/i, /pay at drop-off/i, /Vous payez au dépôt/i, /Vous payez à la collecte/i, /You pay when the business/i, /takes your goods/i, /Pay when you hand it over/i];

test("no old payment sentence is left in the customer copy", () => {
  for (const file of FILES) {
    const source = readFileSync(file, "utf8");
    for (const banned of BANNED) assert.equal(banned.test(source), false, `${file} still says ${banned}`);
  }
});
