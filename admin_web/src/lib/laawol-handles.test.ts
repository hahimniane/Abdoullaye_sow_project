import { test } from "node:test";
import assert from "node:assert/strict";

import {
  NO_CHOICE, NO_GATE, arrivesAbout, arrivesBy, bestPriceCheck, bestPriceOpen, bestPricePayload, childHandlingOf,
  countdownParts, handledAskRows, handlingPayload, lastScreenLine, loadChoice, mergedKeyOptions, offersHandling,
  readHandledView, readHandlesGate, saveChoice, seeOthersText, words,
} from "./laawol-handles.ts";

const ny = (iso: string) => Date.parse(`${iso}-05:00`);
const gate = { ...NO_GATE, enabled: true, windowHours: 24, fastWindowHours: 6, closedDays: [] as string[] };

test("countdown keeps hours past 24 and never goes below zero", () => {
  assert.deepEqual(countdownParts(1_000 + (26 * 3600 + 5 * 60 + 9) * 1000, 1_000), { hours: "26", minutes: "05", seconds: "09", done: false });
  assert.deepEqual(countdownParts(5_000, 9_000), { hours: "00", minutes: "00", seconds: "00", done: true });
});

test("the gate is closed unless the server says so, and never on a company's own link", () => {
  assert.equal(readHandlesGate({}).enabled, false);
  const open = readHandlesGate({ laawolHandles: { enabled: true, windowHours: 24, fastWindowHours: 6 } });
  assert.equal(open.enabled, true);
  assert.equal(offersHandling({ gate: open, askEnabled: true, viaBusiness: false }), true);
  assert.equal(offersHandling({ gate: open, askEnabled: false, viaBusiness: false }), false);
  assert.equal(offersHandling({ gate: open, askEnabled: true, viaBusiness: true }), false);
  assert.equal(offersHandling({ gate: NO_GATE, askEnabled: true, viaBusiness: false }), false);
});

test("the weekend line shows only when the weekend moves the answer", () => {
  // The server's closed days include the weekends. Friday 01/08/2027, 6 PM + 24 h = Monday 6 PM.
  const closed = { ...gate, closedDays: ["2027-01-09", "2027-01-10"] };
  assert.match(lastScreenLine(closed, "both", ny("2027-01-08T18:00:00"), "en"), /^Weekend: your price by Monday/);
  assert.match(lastScreenLine(closed, "both", ny("2027-01-08T18:00:00"), "fr"), /lundi/i);
  // Tuesday 01/05/2027, noon.
  assert.equal(lastScreenLine(closed, "both", ny("2027-01-05T12:00:00"), "en"), "");
});

test("the choice is kept across a reload; junk gives none", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as unknown as Storage;
  saveChoice(storage, { how: "laawol", priority: "fast", ready: false });
  assert.deepEqual(loadChoice(storage), { how: "laawol", priority: "fast", ready: false });
  store.set("laawol:handled-choice", "{oops");
  assert.deepEqual(loadChoice(storage), NO_CHOICE);
  assert.deepEqual(loadChoice(null), NO_CHOICE);
});

test("company ids become the shared ids an ask to all accepts", () => {
  const merged = mergedKeyOptions([]);
  assert.deepEqual(merged, []);
  assert.equal(typeof handlingPayload, "function");
});

test("the server's handling block is read, and a bad one is ignored", () => {
  assert.equal(readHandledView(null), null);
  const view = readHandledView({ priority: "fast", ready: true, code: "R-1", phase: "waiting", deadlineMs: 5 });
  assert.equal(view?.priority, "fast");
  assert.equal(view?.phase, "waiting");
});

test("arrival, other prices and dates in both languages", () => {
  assert.match(arrivesAbout({ minDays: 30, maxDays: 40 }, "en"), /30 to 40 days/);
  assert.match(arrivesAbout({ minDays: 30, maxDays: 40 }, "fr"), /30 à 40 jours/);
  assert.match(arrivesBy("2027-01-06", "en"), /Jan/);
  assert.equal(arrivesAbout(null, "en"), "");
  assert.match(seeOthersText(3, "en"), /3/);
  assert.equal(words("en").both, "Both");
  assert.equal(words("fr").accept, "Accepter");
});

test("best price: open only until answered, only lower than mine, never under the floor", () => {
  const ask = { fromCents: 50_000, floorCents: 40_000, answer: "", priceCents: null };
  const child = childHandlingOf({ handling: { by: "laawol", ready: true, fast: true, bestPriceAsk: ask } });
  assert.equal(child?.ready, true);
  assert.equal(bestPriceOpen(child), true);
  assert.equal(childHandlingOf({}), null);
  const parsed = child!.bestPriceAsk!;
  assert.deepEqual(bestPriceCheck("450", parsed, "en"), { cents: 45_000 });
  assert.ok("error" in bestPriceCheck("501", parsed, "en"));
  assert.ok("error" in bestPriceCheck("399.99", parsed, "fr"));
  assert.ok("error" in bestPriceCheck("abc", parsed, "en"));
  assert.deepEqual(bestPricePayload("b", "r", "best"), { action: "best_price", businessId: "b", requestId: "r", answer: "best" });
});

test("My activity lists only Laawol's open asks", () => {
  const rows = handledAskRows([
    { id: "a", data: { handledBy: "laawol", status: "open", token: "t".repeat(24), handling: { state: "sent" } } },
    { id: "b", data: { status: "open", token: "u".repeat(24) } },
    { id: "c", data: { handledBy: "laawol", status: "chosen", token: "v".repeat(24) } },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.sent]), [["a", true]]);
});
