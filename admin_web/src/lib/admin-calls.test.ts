import { test } from "node:test";
import assert from "node:assert/strict";

import { NO_CALL_FILTERS, callRange, companiesIn, filterCalls, parseCalls, resultText, totalsText, whoText } from "./admin-calls.ts";

const page = parseCalls({
  rows: [
    { rowId: "1", kind: "call", direction: "to_business", from: { name: "Mariama D." }, to: { name: "Keren" }, businessId: "k", businessName: "Keren", outcome: "answered", talkSeconds: 125 },
    { rowId: "2", kind: "call", direction: "to_customer", from: { name: "Keren", staffName: "Yao" }, to: { name: "Mariama D." }, businessId: "k", outcome: "missed" },
    { rowId: "3", kind: "tap", tapKind: "whatsapp", businessId: "n", businessName: "Nensona" },
    { kind: "call" },
  ],
  totals: { today: 2, week: 5, answeredPercent: 50, talkMinutes: 12 },
  nextCursor: null,
});

test("who called whom and the result", () => {
  assert.equal(page.rows.length, 3);
  assert.equal(whoText(page.rows[0]), "Mariama D. → Keren");
  assert.equal(whoText(page.rows[1]), "Keren (Yao) → Mariama D.");
  assert.equal(resultText(page.rows[0], "en"), "2:05");
  assert.equal(resultText(page.rows[1], "fr"), "Manqué");
  assert.equal(resultText(page.rows[2], "en"), "Tapped WhatsApp");
  assert.deepEqual(totalsText(page.totals, "en"), ["Calls today 2", "This week 5", "Answered 50%", "Talk time 12 min"]);
});

test("filters and companies", () => {
  assert.deepEqual(filterCalls(page.rows, { ...NO_CALL_FILTERS, outcome: "missed" }).map((r) => r.rowId), ["2"]);
  assert.deepEqual(filterCalls(page.rows, { ...NO_CALL_FILTERS, direction: "to_business", businessId: "k" }).map((r) => r.rowId), ["1"]);
  // A row without a company name does not replace a known one.
  assert.deepEqual(companiesIn(page.rows).map((c) => c.name), ["Keren", "Nensona"]);
});

test("date ranges are New York days, at most 31", () => {
  const now = Date.parse("2027-01-02T03:00:00Z"); // still 01/01 in New York
  assert.equal(callRange("today", now)?.fromMs, Date.parse("2027-01-01T00:00:00-05:00"));
  assert.equal(callRange("7", now)?.fromMs, Date.parse("2026-12-26T00:00:00-05:00"));
  assert.equal(callRange("custom", now, "2027-01-05", "2027-01-01"), null);
  assert.equal(callRange("custom", now, "", ""), null);
  const long = callRange("custom", now, "2026-01-01", "2027-01-01")!;
  assert.ok(long.toMs - long.fromMs < 31 * 86_400_000);
});
