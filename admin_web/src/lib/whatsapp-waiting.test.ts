import assert from "node:assert/strict";
import { test } from "node:test";

import { TEXT_TRANSLATIONS } from "./french-dom.ts";
import {
  formatWait,
  laawolWaitingRows,
  readBusinessWaiting,
  readLaawolWaiting,
  waitingBadge,
  waitingCardLabel,
} from "./whatsapp-waiting.ts";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 19, 15, 0, 0);

test("the red badge is hidden at 0 and reads 9+ above 9", () => {
  assert.equal(waitingBadge(0), "");
  assert.equal(waitingBadge(-3), "");
  assert.equal(waitingBadge(1), "1");
  assert.equal(waitingBadge(9), "9");
  assert.equal(waitingBadge(10), "9+");
  assert.equal(waitingBadge(250), "9+");
  assert.equal(waitingBadge(Number.NaN), "");
});

test("counter documents are read safely", () => {
  assert.deepEqual(readBusinessWaiting({ waiting: 3, oldestWaitingAtMs: NOW }), { waiting: 3, oldestWaitingAtMs: NOW });
  assert.deepEqual(readBusinessWaiting(undefined), { waiting: 0, oldestWaitingAtMs: 0 });
  assert.deepEqual(readBusinessWaiting({ waiting: "x" }), { waiting: 0, oldestWaitingAtMs: 0 });
  assert.deepEqual(
    readLaawolWaiting({
      laawolWaiting: 2,
      oldestLaawolWaitingAtMs: NOW,
      byBusiness: { a: 2, b: 0, c: "x" },
      belongingWaiting: 2,
      names: { a: "Nensona", b: 5 },
    }),
    { laawolWaiting: 2, oldestLaawolWaitingAtMs: NOW, byBusiness: { a: 2 }, belongingWaiting: 2, names: { a: "Nensona" } },
  );
  assert.deepEqual(readLaawolWaiting(null), {
    laawolWaiting: 0,
    oldestLaawolWaitingAtMs: 0,
    byBusiness: {},
    belongingWaiting: 0,
    names: {},
  });
});

test("the card says customer or customers", () => {
  assert.equal(waitingCardLabel(1), "customer waiting for your reply");
  assert.equal(waitingCardLabel(4), "customers waiting for your reply");
});

test("a wait reads in minutes, hours, then days", () => {
  assert.equal(formatWait(NOW - 5 * 60 * 1000, NOW), "5 min");
  assert.equal(formatWait(NOW - 10 * 1000, NOW), "1 min");
  assert.equal(formatWait(NOW - 3 * HOUR - 1000, NOW), "3 h");
  assert.equal(formatWait(NOW - 47 * HOUR, NOW), "47 h");
  assert.equal(formatWait(NOW - 72 * HOUR, NOW), "3 days");
  assert.equal(formatWait(NOW - 72 * HOUR, NOW, "fr"), "3 jours");
  assert.equal(formatWait(0, NOW), "");
});

test("Laawol's list: biggest first, names with a fallback", () => {
  assert.deepEqual(laawolWaitingRows({ a: 1, b: 3, unassigned: 2, gone: 1 }, { a: "Keren", b: "Nensona" }), [
    { id: "b", name: "Nensona", count: 3 },
    { id: "unassigned", name: "Unassigned", count: 2 },
    { id: "gone", name: "gone", count: 1 },
    { id: "a", name: "Keren", count: 1 },
  ]);
});

test("every sentence this feature shows has its French", () => {
  const labels = [
    waitingCardLabel(1),
    waitingCardLabel(2),
    "No one is waiting for your reply",
    "Customers waiting for your reply",
    "WhatsApp waiting for Laawol",
    "Nobody is waiting for Laawol",
    "Oldest wait",
    "Unassigned",
    "Open Needs reply",
    "Open Support",
  ];
  assert.deepEqual(labels.filter((label) => !TEXT_TRANSLATIONS[label]), []);
});
