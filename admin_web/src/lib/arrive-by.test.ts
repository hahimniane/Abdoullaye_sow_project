import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  canMeetFor,
  canMeetWords,
  daysBetween,
  holidayChips,
  neededByPayload,
  neededLine,
  offerWords,
  readTransitValue,
  tooSoon,
  transitDefaultOf,
  transitLabel,
  transitValid,
  usDate,
  words,
} from "./arrive-by.ts";

// Tuesday, December 22, 2026, 10:00 AM in New York.
const NOW = Date.UTC(2026, 11, 22, 15, 0, 0);

test("neededBy: a real day from today to a year ahead, else none", () => {
  assert.deepEqual(neededByPayload({ date: "2026-12-31", reason: "new_year" }, NOW), { date: "2026-12-31", reason: "new_year" });
  assert.equal(neededByPayload({ date: "2026-12-21", reason: "date" }, NOW), null);
  assert.equal(neededByPayload({ date: "2027-12-23", reason: "date" }, NOW), null);
  assert.equal(neededByPayload({ date: "2026-02-30", reason: "date" }, NOW), null);
  assert.equal(neededByPayload(null, NOW), null);
});

test("holiday chips: New Year, Korité 03/09/2027, Tabaski 05/16/2027; none in the past", () => {
  assert.deepEqual(holidayChips(NOW), [
    { reason: "new_year", date: "2026-12-31" },
    { reason: "korite", date: "2027-03-09" },
    { reason: "tabaski", date: "2027-05-16" },
  ]);
  const june = holidayChips(Date.UTC(2027, 5, 1, 15));
  assert.ok(june.every((chip) => chip.date > "2027-06-01"));
});

test("too soon: sea under 42 days, air under 5", () => {
  assert.equal(tooSoon("sea", "2027-01-31", NOW), "sea_short");
  assert.equal(tooSoon("sea", "2027-02-02", NOW), null);
  assert.equal(tooSoon("air", "2026-12-26", NOW), "air_short");
  assert.equal(tooSoon("air", "2026-12-27", NOW), null);
});

test("canMeet math matches the server", () => {
  const t = { minDays: 5, maxDays: 10 };
  assert.equal(canMeetFor("2026-12-22", t, "2027-01-01"), "yes");
  assert.equal(canMeetFor("2026-12-22", t, "2026-12-31"), "maybe");
  assert.equal(canMeetFor("2026-12-22", t, "2026-12-26"), "no");
  assert.equal(canMeetFor("2026-12-22", null, "2026-12-26"), null);
});

test("transit values and the saved default", () => {
  assert.deepEqual(readTransitValue("3-5"), { minDays: 3, maxDays: 5 });
  assert.equal(readTransitValue("x"), null);
  assert.equal(transitValid({ minDays: 6, maxDays: 5 }), false);
  assert.equal(transitLabel({ minDays: 3, maxDays: 5 }, "en"), "3 to 5 days");
  assert.equal(transitLabel({ minDays: 28, maxDays: 42 }, "en"), "4 to 6 weeks");
  assert.equal(transitLabel({ minDays: 28, maxDays: 42 }, "fr"), "4 à 6 semaines");
  assert.deepEqual(transitDefaultOf({ transitDefaults: { GN_air: { minDays: 5, maxDays: 7 } } }, "gn", "air"), { minDays: 5, maxDays: 7 });
  assert.equal(transitDefaultOf({}, "GN", "air"), null);
});

test("the company's line counts days from today", () => {
  const nb = (date: string) => ({ date, reason: "date" as const });
  assert.equal(neededLine(nb("2026-12-31"), NOW, "en"), "Needs it by 12/31 (9 days)");
  assert.equal(neededLine(nb("2026-12-23"), NOW, "en"), "Needs it by 12/23 (1 day)");
  assert.equal(neededLine(nb("2026-12-22"), NOW, "en"), "Needs it by 12/22 (Today)");
  assert.equal(neededLine(nb("2026-12-20"), NOW, "en"), "Needs it by 12/20 (Late)");
  assert.equal(neededLine(nb("2026-12-31"), NOW, "fr"), "À livrer avant le 12/31 (9 jours)");
  assert.equal(neededLine(null, NOW, "en"), "");
});

test("customer words: arrival, the grey line, and the date answer in both languages", () => {
  const arrival = { from: "2026-12-28", to: "2027-01-02", text: "12/28 - 01/02/2027" };
  const en = offerWords("en", arrival, "maybe", "2026-12-31");
  assert.equal(en.arrives, "Arrives about 12/28 - 01/02/2027");
  assert.equal(en.estimate, "Estimate, not a promise");
  assert.equal(en.meet?.text, "Maybe by 12/31");
  assert.equal(offerWords("fr", arrival, "no", "2026-12-31").meet?.text, "Trop tard pour le 12/31");
  // An offer without transit shows nothing new.
  assert.deepEqual(offerWords("en", null, null, "2026-12-31"), { arrives: "", estimate: "", meet: null });
  assert.equal(canMeetWords("2026-12-31", "en").question, "Can it arrive by 12/31?");
  assert.equal(usDate("2026-12-31"), "12/31/2026");
  assert.equal(daysBetween("2026-12-22", "2026-12-31"), 9);
});

test("every English word has a French one", () => {
  const en = words("en");
  const fr = words("fr");
  assert.notEqual(en.title, fr.title);
  assert.notEqual(en.seaShort, fr.seaShort);
  assert.notEqual(en.chip.korite, fr.chip.korite);
  assert.equal(translateValue("When do you need it?", "fr"), "Pour quand en avez-vous besoin ?");
  assert.equal(translateValue("Arrives in about", "fr"), "Arrive en environ");
});

test("payloads: neededBy only when real, and a price without transit still builds", async () => {
  const { neededByField } = await import("./package-compare.ts");
  const { sendEstimatePayload } = await import("./package-requests.ts");
  assert.deepEqual(neededByField(null), {});
  assert.deepEqual(neededByField({ date: "2020-01-01", reason: "date" }), {});
  const future = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  assert.equal(neededByField({ date: future, reason: "date" }).neededBy?.date, future);
  const row = { id: "r1", handoff: "bring_in", pieces: [{ id: "p1", kind: "barrel", estimateCents: null }] };
  const plain = sendEstimatePayload("b1", row, { p1: "100" }, { pickupFee: "", note: "" });
  assert.equal(plain.error, "");
  assert.equal("transit" in (plain.payload ?? {}), false);
  const timed = sendEstimatePayload("b1", row, { p1: "100" }, { pickupFee: "", note: "", transit: { minDays: 3, maxDays: 5 }, canMeet: "yes" });
  assert.deepEqual(timed.payload?.transit, { minDays: 3, maxDays: 5 });
  assert.equal(timed.payload?.canMeet, "yes");
});
