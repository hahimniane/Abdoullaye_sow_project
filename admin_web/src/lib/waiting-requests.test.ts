// docs/WAITING_REQUESTS.md (owner 2026-12-06): the pop-up and red bar count
// only requests waiting for the business, oldest first; "Later" hides until a
// new one arrives; Laawol's list holds those waiting over 4 hours.
import assert from "node:assert/strict";
import test from "node:test";
import {
  durationText,
  isWaitingForBusiness,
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

// Owner, 12/16/2026: Nensona asked a customer for a photo at 1:45 PM and was still told
// "1 customer is waiting for your price" at 2:57 PM.
test("waiting for a photo the business asked for is not waiting for its price", () => {
  const asked = { id: "p", status: "new", code: "R-P", createdAtMs: NOW - 18 * HOUR, photoAsk: { askedAtMs: NOW - HOUR, source: "business", pieceIds: ["p1"], doneAtMs: null } };
  assert.equal(isWaitingForBusiness(asked), false);
  assert.deepEqual(waitingItems([asked], "en"), []);
  assert.deepEqual(waitingTooLong([asked], NOW, "en"), []);
  assert.equal(waitingTitle(waitingItems([asked, rows[0]], "en").length, "en"), "1 customer is waiting for your price");
  // An ask stored before `source` existed is the business's.
  assert.equal(isWaitingForBusiness({ ...asked, photoAsk: { askedAtMs: NOW - HOUR, pieceIds: ["p1"] } }), false);
});

test("the customer's own \"photo later\" still waits for the business", () => {
  const later = { id: "l", status: "new", createdAtMs: NOW - 2 * HOUR, photoAsk: { askedAtMs: NOW - 2 * HOUR, source: "customer", pieceIds: ["p1"], doneAtMs: null } };
  assert.equal(isWaitingForBusiness(later), true);
  assert.equal(waitingItems([later], "en")[0].sinceMs, NOW - 2 * HOUR);
});

test("once the photo comes, the wait counts from its arrival", () => {
  const came = { id: "p", status: "new", createdAtMs: NOW - 18 * HOUR, photoAsk: { askedAtMs: NOW - 3 * HOUR, source: "business", pieceIds: ["p1"], doneAtMs: NOW - 2 * HOUR } };
  const [item] = waitingItems([came], "en");
  assert.equal(item.sinceMs, NOW - 2 * HOUR);
  assert.equal(waitingForText(item, NOW, "en"), "Waiting 2 h");
  assert.equal(waitingForText(item, NOW, "fr"), "En attente depuis 2 h");
  // Not yet 4 hours since the photo: not on Laawol's "Waiting too long".
  assert.deepEqual(waitingTooLong([came], NOW, "en"), []);
  // It sorts by that wait: a request that arrived 3 h ago is older.
  assert.deepEqual(waitingItems([came, { id: "n", status: "new", createdAtMs: NOW - 3 * HOUR }], "en").map((i) => i.id), ["n", "p"]);
});

test("an unread customer message makes a request waiting, whatever its status", () => {
  const unread = { id: "m", status: "estimate_sent", code: "R-M", createdAtMs: NOW - 9 * HOUR, messages: { count: 1, lastAtMs: NOW - 2 * HOUR, lastFrom: "customer", unreadForBusiness: 1, unreadForCustomer: 0 } };
  assert.equal(isWaitingForBusiness(unread), true);
  const [item] = waitingItems([unread], "en");
  assert.equal(item.hasMessage, true);
  assert.equal(item.sinceMs, NOW - 2 * HOUR);
  assert.equal(isWaitingForBusiness({ ...unread, messages: { ...unread.messages, unreadForBusiness: 0 } }), false);
  assert.equal(isWaitingForBusiness({ ...unread, status: "cancelled" }), false);
  assert.equal(waitingItems(rows, "en")[0].hasMessage, false);
});
