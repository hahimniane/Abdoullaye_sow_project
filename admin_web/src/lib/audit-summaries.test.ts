import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { translateAuditSummary } from "./audit-summaries.ts";

// The shared cases: the app's lib/services/audit_summaries.dart runs the same
// file, so the console and the app read every History sentence alike.
const cases = JSON.parse(
  readFileSync(
    new URL("../../../my_flutter_app/functions/test/fixtures/audit-summary-cases.json", import.meta.url),
    "utf8",
  ),
) as { lookup: Record<string, string>; translate: Array<[string, string]>; untouched: string[] };

const lookup = (value: string) => cases.lookup[value];

test("every shared History sentence reads in French around the typed values", () => {
  for (const [english, french] of cases.translate) {
    assert.equal(translateAuditSummary(english, lookup), french, english);
  }
});

test("a sentence the table does not fully know is left as written", () => {
  for (const english of cases.untouched) {
    assert.equal(translateAuditSummary(english, lookup), null, english);
  }
});

test("the server writes the shapes the shared cases name", () => {
  const server = readFileSync(new URL("../../../my_flutter_app/functions/index.js", import.meta.url), "utf8");
  for (const fragment of [
    "`Shipped with ${lineCount} line${lineCount === 1 ? \"\" : \"s\"}`",
    "parts.push(`sailed ${parkingReceiptPdf.usDayKey(ship.dayKey)}`);",
    "parts.push(`mattresses ${ship.mattresses.king} king ` +",
    "out.touched.push(\"shipped date\");",
    "out.touched.push(\"mattresses\");",
    "`Put back to loading (was ${was === CONTAINER_STATUS.ARRIVED ?",
    "`Sent the current status (${update}) to ${tally.queued} ` +",
    "`Removed waiting ${containerLineTitle(line)}`",
    "`Sent ${containerLineTitle(placed.row)} back to waiting`",
    "`Added ${placed.entries.length} waiting package` +",
    "\", waiting for a container\"",
    "(recorderName ? ` (entered by ${recorderName})` : \"\") +",
    "`(${done.payment.method}) payment for ` +",
    "parts.push(next.payOnArrival ? \"pay on arrival on\" :",
  ]) {
    assert.ok(server.includes(fragment), fragment);
  }
});

// docs/PARKING_RATE_CHANGE.md: the same cases are in the shared fixture on the server branch.
test("parking rate-change sentences read in French", () => {
  const rows: Array<[string, string]> = [
    ["Daily rate $12.00 → $10.00 from 11/01/2026", "Tarif journalier 12,00 $ → 10,00 $ à partir du 01/11/2026"],
    ["Daily rate $12.00 → $10.00 for the whole stay", "Tarif journalier 12,00 $ → 10,00 $ pour tout le séjour"],
    ["Daily rate $12.00 → $10.00 from 11/01/2026 — total $588.00 → $570.00", "Tarif journalier 12,00 $ → 10,00 $ à partir du 01/11/2026 — total 588,00 $ → 570,00 $"],
    ["Daily rate $12.00 → $10.00 for the whole stay — total $588.00 → $490.00", "Tarif journalier 12,00 $ → 10,00 $ pour tout le séjour — total 588,00 $ → 490,00 $"],
    ["Rate change undone ($10.00 from 11/01/2026)", "Changement de tarif annulé (10,00 $ à partir du 01/11/2026)"],
  ];
  for (const [english, french] of rows) assert.equal(translateAuditSummary(english, lookup), french, english);
});
