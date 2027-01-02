import { test } from "node:test";
import assert from "node:assert/strict";

import { NO_CALL_FILTERS, callRange, callsWords, companiesIn, filterCalls, parseCalls, rangeTooLong, resultText, totalsText, whoText } from "./admin-calls.ts";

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

test("a custom range over 31 days is said, not cut silently", () => {
  assert.equal(rangeTooLong("2027-01-01", "2027-01-31"), false, "31 days");
  assert.equal(rangeTooLong("2027-01-01", "2027-02-01"), true, "32 days");
  assert.equal(rangeTooLong("2026-01-01", "2027-01-01"), true);
  assert.equal(rangeTooLong("", "2027-01-01"), false, "incomplete: nothing to say yet");
  assert.equal(callsWords("en").rangeTooLong, "Up to 31 days at a time.");
  assert.equal(callsWords("fr").rangeTooLong, "31 jours au maximum.");
});

// Copied from the server: call_log.js callLogRow / tapLogRow / totalsOf (docs/LAAWOL_HANDLES.md §12).
test("the server's rows and totals read as sent", () => {
  const server = parseCalls({
    rows: [
      { rowId: "c2", kind: "call", atMs: 1798905000000, direction: "to_customer", from: { kind: "business", name: "Keren", businessId: "b1", staffName: "Yao" },
        to: { kind: "customer", name: "Mariama D." }, customer: { uid: "", name: "Mariama Diallo", phoneE164: "" }, businessId: "b1", businessName: "Keren",
        outcome: "missed", tapKind: "", talkSeconds: 0, ringSeconds: 30, requestId: "", requestCode: "", askToken: "", voiceMessage: false,
        requestAfter: false, followUp: null, test: false, needsFollowUp: false },
      { rowId: "tap_t1", kind: "tap", atMs: 1798902000000, direction: "to_business", from: { kind: "customer", name: "Mariama D." },
        to: { kind: "business", name: "Keren", businessId: "b1" }, customer: { uid: "u1", name: "Mariama Diallo", phoneE164: "+19175550100" },
        businessId: "b1", businessName: "Keren", outcome: "", tapKind: "whatsapp", talkSeconds: null, ringSeconds: null, requestId: "", requestCode: "",
        askToken: "", voiceMessage: false, requestAfter: false, followUp: null, test: false, needsFollowUp: true },
      { rowId: "c1", kind: "call", atMs: 1798812000000, direction: "to_business", from: { kind: "customer", name: "Mariama D." },
        to: { kind: "business", name: "Keren", businessId: "b1" }, customer: { uid: "u1", name: "Mariama Diallo", phoneE164: "+19175550100" },
        businessId: "b1", businessName: "Keren", outcome: "answered", tapKind: "", talkSeconds: 125, ringSeconds: 8, requestId: "", requestCode: "R-ABC12",
        askToken: "", voiceMessage: false, requestAfter: false, followUp: { byName: "Hashim", note: "Called back", atMs: 1798905600000 }, test: false,
        needsFollowUp: false },
    ],
    totals: { today: 1, week: 2, answeredPercent: 50, talkMinutes: 2 },
    nextCursor: null,
    nowMs: 1798905600000,
  });
  assert.equal(whoText(server.rows[0]), "Keren (Yao) → Mariama D.");
  assert.equal(resultText(server.rows[0], "en"), "Missed");
  assert.equal(resultText(server.rows[1], "fr"), "A touché WhatsApp");
  assert.equal(server.rows[1].needsFollowUp, true);
  assert.equal(resultText(server.rows[2], "en"), "2:05");
  assert.equal(server.rows[2].followUp?.note, "Called back");
  assert.equal(server.rows[2].requestCode, "R-ABC12");
  assert.deepEqual(totalsText(server.totals, "en"), ["Calls today 1", "This week 2", "Answered 50%", "Talk time 2 min"]);
  assert.equal(server.nextCursor, null);
});
