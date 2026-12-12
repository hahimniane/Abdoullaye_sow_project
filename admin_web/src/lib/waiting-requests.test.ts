// docs/WAITING_REQUESTS.md (owner 2026-12-06): the pop-up and red bar count
// only requests waiting for the business, oldest first; "Later" hides until a
// new one arrives; Laawol's list holds those waiting over 4 hours.
import assert from "node:assert/strict";
import test from "node:test";
import {
  durationText,
  itemLabel,
  oldestText,
  parseSnooze,
  popupShouldShow,
  SNOOZE_MS,
  timeLeftText,
  waitingForText,
  waitingItems,
  waitingTitle,
  waitingTooLong,
} from "./waiting-requests.ts";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 7, 17);

const rows = [
  { id: "b", status: "new", code: "R-B", createdAtMs: NOW - 1 * HOUR, sender: { name: "Awa" }, pieces: [{ kind: "barrel" }, { kind: "barrel" }] },
  { id: "a", status: "new", code: "R-A", createdAtMs: NOW - 5 * HOUR, sender: { name: "Mamadou" }, pieces: [{ kind: "box" }], ask: { state: "open", answerByMs: NOW + 18 * HOUR } },
  { id: "c", status: "estimate_sent", code: "R-C", createdAtMs: NOW - 9 * HOUR },
  { id: "d", status: "confirmed", createdAtMs: NOW - 9 * HOUR },
];

test("only requests waiting for the business, oldest first", () => {
  const items = waitingItems(rows, "en");
  assert.deepEqual(items.map((i) => i.id), ["a", "b"]);
  assert.equal(items[0].isAsk, true);
  assert.equal(items[1].isAsk, false);
});

test("a customer still deciding (estimate sent) never counts", () => {
  assert.deepEqual(waitingItems([rows[2], rows[3]], "en"), []);
});

test("words in both languages", () => {
  const items = waitingItems(rows, "en");
  assert.equal(waitingTitle(2, "en"), "2 customers are waiting for your price");
  assert.equal(waitingTitle(1, "fr"), "1 client attend votre prix");
  assert.equal(waitingTitle(3, "fr"), "3 clients attendent votre prix");
  assert.equal(oldestText(items, NOW, "en"), "Oldest: 5 h ago");
  assert.equal(oldestText(items, NOW, "fr"), "Le plus ancien : il y a 5 h");
  assert.equal(timeLeftText(items[0], NOW, "en"), "18 h left");
  assert.equal(timeLeftText(items[0], NOW, "fr"), "Plus que 18 h");
  assert.equal(timeLeftText(items[1], NOW, "en"), "", "an ordinary request has no deadline");
  assert.equal(waitingForText(items[1], NOW, "en"), "Waiting 1 h");
  assert.equal(waitingForText(items[1], NOW, "fr"), "En attente depuis 1 h");
  assert.equal(itemLabel(items[1], "en"), "Awa · 2 barrels · R-B");
});

test("durations", () => {
  assert.equal(durationText(30 * 1000, "en"), "1 min");
  assert.equal(durationText(59 * 60 * 1000, "en"), "59 min");
  assert.equal(durationText(47 * HOUR, "en"), "47 h");
  assert.equal(durationText(72 * HOUR, "en"), "3 days");
  assert.equal(durationText(72 * HOUR, "fr"), "3 jours");
});

test("Remind me hides the pop-up 10 minutes, or until a new request arrives", () => {
  assert.equal(popupShouldShow([], null, NOW), false);
  assert.equal(popupShouldShow(["a"], null, NOW), true);
  const snooze = { ids: ["a", "b"], untilMs: NOW + SNOOZE_MS };
  assert.equal(popupShouldShow(["a", "b"], snooze, NOW), false);
  assert.equal(popupShouldShow(["a"], snooze, NOW), false, "one answered: still hidden");
  assert.equal(popupShouldShow(["a", "e"], snooze, NOW), true, "a new one brings it back");
  assert.equal(popupShouldShow(["a"], snooze, NOW + SNOOZE_MS - 1), false);
  assert.equal(popupShouldShow(["a"], snooze, NOW + SNOOZE_MS), true, "back after 10 minutes");
});

test("a stored snooze reads back, and junk reads as none", () => {
  assert.deepEqual(parseSnooze(JSON.stringify({ ids: ["a"], untilMs: 5 })), { ids: ["a"], untilMs: 5 });
  assert.equal(parseSnooze(null), null);
  assert.equal(parseSnooze("{oops"), null);
  assert.equal(parseSnooze(JSON.stringify({ ids: "a", untilMs: 5 })), null);
});

test("Laawol's list: waiting more than 4 hours", () => {
  assert.deepEqual(waitingTooLong(rows, NOW, "en").map((i) => i.id), ["a"]);
});
