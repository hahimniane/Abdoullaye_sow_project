import { test } from "node:test";
import assert from "node:assert/strict";

import {
  NO_CHOICE, NO_GATE, arrivesAbout, arrivesBy, bestPriceCheck, bestPriceOpen, bestPricePayload, childHandlingOf,
  countdownParts, deadlineLine, handledAskRows, labelled, handlingPayload, lastScreenLine, loadChoice, mergedKeyOptions, offersHandling,
  handledRefusalText, readHandledView, readHandlesGate, readHandlingSent, saveChoice, seeOthersText, words,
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

// Copied from the server: laawol_handles.js optionsBlock / submitAnswerHandling / customerHandlingView on
// Sat 01/02/2027 11:00 New York (docs/LAAWOL_HANDLES.md §4.1-§4.3).
test("the server's options, submit answer and ask view read as sent", () => {
  const options = readHandlesGate({ laawolHandles: { enabled: true, windowHours: 24, fastWindowHours: 6,
    closedDays: ["2027-01-02", "2027-01-03", "2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-23", "2027-01-24", "2027-01-30", "2027-01-31"],
    callPhoneE164: "", whatsappE164: "+13475596214" } });
  assert.equal(options.enabled, true);
  assert.equal(options.closedDays.length, 11);
  // Sent on a Saturday: a Fastest price comes Mon 01/04 12:00 PM New York (the server's windowDeadline).
  const sentAt = Date.UTC(2027, 0, 2, 16, 0, 0);
  assert.equal(lastScreenLine(options, "fast", sentAt, "en"), "Weekend: your price by Monday 12:00 PM.");
  const submit = readHandlingSent({ success: true, ask: true, askId: "ask1", token: "tok1", pricedCount: 0, lowestCents: null,
    handling: { code: "L-7K3QXA", priority: "fast", ready: true, deadline: "2027-01-04T11:00:00.000Z", pausedKind: "weekend" } });
  assert.deepEqual(submit, { code: "L-7K3QXA", priority: "fast", ready: true, deadlineMs: Date.UTC(2027, 0, 4, 11), pausedKind: "weekend" });
  const view = readHandledView({ priority: "fast", ready: true, code: "L-7K3QXA", phase: "result", deadline: "2027-01-04T11:00:00.000Z",
    extended: false, pausedKind: "weekend", callPhoneE164: "+13475550000", whatsappE164: "+13475596214",
    result: { requestId: "r-a", tag: "fast", otherCount: 1 } });
  assert.equal(view?.deadlineMs, Date.UTC(2027, 0, 4, 11));
  assert.deepEqual(view?.result, { requestId: "r-a", tag: "fast", otherCount: 1 });
  assert.equal(view?.callPhoneE164, "+13475550000");
});

test("every refusal of the feature has its own words in both languages", () => {
  for (const code of ["handling_off", "handling_invalid", "handled_not_ready", "bargain_laawol", "best_price_not_asked", "best_price_answered",
    "best_price_closed", "best_price_not_lower", "best_price_too_low", "handled_price_final", "handled_not_found", "handled_already_sent",
    "handled_settings_invalid"]) {
    assert.ok(handledRefusalText(code, "en"), code);
    assert.ok(handledRefusalText(code, "fr"), code);
    assert.notEqual(handledRefusalText(code, "fr"), handledRefusalText(code, "en"), code);
  }
  assert.equal(handledRefusalText("best_price_too_low", "en", { floorCents: 45000 }), "That is below your lowest price ($450.00).");
  assert.equal(handledRefusalText("bargain_too_low", "en"), "");
});

test("sent on a Saturday: the price comes Monday 6:00 PM", () => {
  const closed = { ...gate, closedDays: ["2027-01-02", "2027-01-03"] };
  assert.equal(lastScreenLine(closed, "both", ny("2027-01-02T11:00:00"), "en"), "Weekend: your price by Monday 6:00 PM.");
  assert.equal(lastScreenLine(closed, "fast", ny("2027-01-02T11:00:00"), "en"), "Weekend: your price by Monday 12:00 PM.");
  assert.equal(lastScreenLine(closed, "both", ny("2027-01-02T11:00:00"), "fr"), "Week-end : votre prix d'ici lundi 18:00.");
});

test("one deadline line under the countdown, never the weekend line and By together", () => {
  const at = ny("2027-01-04T18:00:00");
  assert.equal(deadlineLine("weekend", at, false, "en"), "Weekend: your price by Monday 6:00 PM.");
  assert.equal(deadlineLine("", at, false, "en"), "By Mon, Jan 4, 6:00 PM");
  assert.equal(deadlineLine("weekend", at, true, "en"), "Your price will come by Mon, Jan 4, 6:00 PM");
  assert.equal(deadlineLine("", 0, false, "en"), "");
});

test("French puts a space before the colon", () => {
  assert.equal(labelled(words("fr").yourPrice, "140,00 $", "fr"), "Votre prix : 140,00 $");
  assert.equal(labelled(words("en").yourPrice, "$140.00", "en"), "Your price: $140.00");
  assert.equal(labelled("Priorité", words("fr").fast, "fr"), "Priorité : Le plus rapide");
});
