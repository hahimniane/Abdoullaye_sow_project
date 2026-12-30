"use strict";

// docs/WAITING_REQUESTS.md (owner 2026-12-06): the business is reminded
// while a request has no price - every 20 minutes for two hours since
// 12/30/2026 (docs/REQUEST_REMINDERS.md), then 4 h - and 2 h before a price
// comparison ends; never 9 PM-8 AM in its zone.
const test = require("node:test");
const assert = require("node:assert/strict");
const pr = require("../package_requests");

const NY = "America/New_York";
// Monday, December 7, 2026, EST (UTC-5): local = UTC - 5 h.
const local = (day, h, m = 0) => Date.UTC(2026, 11, day, h + 5, m);
const request = (extra = {}) => ({status: "new", timeZone: NY,
  createdAtMs: local(7, 10), ...extra});

const MIN = 60 * 1000;
const STEPS = [20, 40, 60, 80, 100, 120];
// The 20-minute steps from a wait's start, then 4 h (all daytime).
const steps = (since, from = 20) => [
  ...STEPS.filter((m) => m >= from)
      .map((m) => ({key: `staff${m}mAt`, atMs: since + m * MIN})),
  {key: "staff4hAt", atMs: since + 240 * MIN}];

// docs/REQUEST_REMINDERS.md §2 (owner 12/30/2026): every 20 minutes for
// two hours instead of once after 1 h.
test("daytime: every 20 minutes for two hours, then 4 h", () => {
  assert.deepEqual(pr.staffReminderPlan(request()), steps(local(7, 10)));
});

test("each 20-minute step is its own push, with its minutes", () => {
  let row = request();
  for (const minutes of STEPS) {
    const at = local(7, 10) + minutes * MIN;
    assert.equal(pr.dueStaffReminders(row, at - 1), null, `${minutes}`);
    assert.deepEqual(pr.dueStaffReminders(row, at),
        {keys: [`staff${minutes}mAt`], event: `waiting_${minutes}m`,
          minutes}, `${minutes}`);
    row = {...row, reminders: {...row.reminders,
      [`staff${minutes}mAt`]: at}};
  }
  assert.deepEqual(pr.staffReminderPlan(row).map((r) => r.key),
      ["staff4hAt"]);
  assert.deepEqual(pr.dueStaffReminders(row, local(7, 14)),
      {keys: ["staff4hAt"], event: "waiting_4h", minutes: 0});
});

test("the night waits for 8 AM, and all go as one push", () => {
  const late = request({createdAtMs: local(7, 20, 30)});
  // 20 min = 8:50 PM (daytime); the rest fall in the night.
  assert.deepEqual(pr.staffReminderPlan(late).map((r) => r.atMs),
      [local(7, 20, 50), ...Array(6).fill(local(8, 8))]);
  const sent = {...late, reminders: {staff20mAt: local(7, 20, 50)}};
  assert.equal(pr.dueStaffReminders(sent, local(7, 21, 10)), null);
  assert.equal(pr.dueStaffReminders(sent, local(8, 7, 59)), null);
  assert.deepEqual(pr.dueStaffReminders(sent, local(8, 8)),
      {keys: ["staff40mAt", "staff60mAt", "staff80mAt", "staff100mAt",
        "staff120mAt", "staff4hAt"], event: "waiting_4h", minutes: 0});
});

test("a request just before 8 AM: one push at 8 AM, the latest step", () => {
  const early = request({createdAtMs: local(7, 7)});
  assert.deepEqual(pr.dueStaffReminders(early, local(7, 8)),
      {keys: ["staff20mAt", "staff40mAt", "staff60mAt"],
        event: "waiting_60m", minutes: 60});
});

test("a reminder already sent is not sent again", () => {
  const sent = request({reminders: {staff20mAt: local(7, 10, 20)}});
  assert.deepEqual(pr.staffReminderPlan(sent), steps(local(7, 10), 40));
  assert.deepEqual(pr.dueStaffReminders(sent, local(7, 10, 30)), null);
});

test("a request reminded at 1 h before 12/30/2026 skips 20-60 min", () => {
  const old = request({reminders: {staff1hAt: local(7, 11)}});
  assert.deepEqual(pr.staffReminderPlan(old), steps(local(7, 10), 80));
  // Found by the sweep at 11:25: one push for 80 min.
  assert.deepEqual(pr.dueStaffReminders(old, local(7, 11, 25)),
      {keys: ["staff80mAt"], event: "waiting_80m", minutes: 80});
  // One already reminded at 4 h gets no 20-minute step at all.
  const done = request({reminders: {staff1hAt: local(7, 11),
    staff4hAt: local(7, 14)}});
  assert.deepEqual(pr.staffReminderPlan(done, local(7, 15)), []);
  assert.equal(pr.dueStaffReminders(done, local(7, 15)), null);
});

test("a price sent stops the reminders", () => {
  const priced = request({status: "estimate_sent",
    reminders: {staff20mAt: local(7, 10, 20)}});
  assert.deepEqual(pr.staffReminderPlan(priced), []);
  assert.equal(pr.dueStaffReminders(priced, local(7, 11)), null);
});

test("only a request still waiting for a price", () => {
  for (const status of ["estimate_sent", "confirmed", "expired"]) {
    assert.deepEqual(pr.staffReminderPlan(request({status})), []);
  }
});

test("a price comparison: 2 hours before it ends", () => {
  const ask = request({ask: {state: "open", answerByMs: local(8, 10)}});
  const plan = pr.staffReminderPlan(ask);
  assert.deepEqual(plan.at(-1), {key: "staffAskEndingAt",
    atMs: local(8, 8)});
  assert.deepEqual(pr.dueStaffReminders({...ask, reminders: {
    staff1hAt: 1, staff4hAt: 1}}, local(8, 8)),
  {keys: ["staffAskEndingAt"], event: "ask_ending", minutes: 0});
});

test("a comparison ending at night is reminded the evening before", () => {
  // Ends 1 AM: 2 h before is 11 PM (quiet); 8 AM is too late -> 8:45 PM.
  const ask = request({createdAtMs: local(7, 12),
    ask: {state: "open", answerByMs: local(8, 1)}});
  const ending = pr.staffReminderPlan(ask)
      .find((r) => r.key === "staffAskEndingAt");
  assert.equal(ending.atMs, local(7, 20, 45));
});

test("no reminder after the comparison ended", () => {
  const ask = request({createdAtMs: local(7, 19),
    ask: {state: "open", answerByMs: local(7, 22)}});
  // 20-100 min = 7:20-8:40 PM ok; 120 min = 9 PM (night, 8 AM is after
  // the end) and 4 h = 11 PM: dropped.
  assert.deepEqual(pr.staffReminderPlan(ask).map((r) => r.key),
      ["staff20mAt", "staff40mAt", "staff60mAt", "staffAskEndingAt",
        "staff80mAt", "staff100mAt"]);
});

test("the next timer of a waiting request is the reminder", () => {
  assert.deepEqual(pr.nextTimer(request()),
      {action: "staff_remind", atMs: local(7, 10, 20)});
});

test("push words in both languages", () => {
  const row = request({sender: {name: "Awa"}, code: "R-1",
    pieces: [{kind: "barrel"}]});
  assert.match(pr.requestNotificationText("waiting_1h", row, "en").title,
      /waiting for your price/);
  assert.match(pr.requestNotificationText("waiting_4h", row, "fr").title,
      /4 heures/);
  assert.match(pr.requestNotificationText("ask_ending", row, "fr").title,
      /2 heures/);
  assert.match(pr.requestNotificationText("ask_ending", row, "en").body,
      /^Awa is comparing prices/);
});

// Regression (2026-12-06 11:45 PM): a request waiting since the afternoon was
// overdue at deploy time and its reminder went out at night.
test("an overdue reminder found at night waits for 8 AM", () => {
  const afternoon = request({createdAtMs: local(7, 14)});
  const night = local(7, 23, 45);
  assert.equal(pr.dueStaffReminders(afternoon, night), null);
  assert.equal(pr.dueStaffReminders(afternoon, local(8, 3)), null);
  const all = [...STEPS.map((m) => `staff${m}mAt`), "staff4hAt"];
  assert.deepEqual(pr.dueStaffReminders(afternoon, local(8, 8)),
      {keys: all, event: "waiting_4h", minutes: 0});
  const timer = pr.nextTimer(afternoon, {nowMs: night});
  assert.deepEqual(timer, {action: "staff_remind", atMs: local(8, 8)});
  // Daytime: due at once, as before.
  assert.deepEqual(pr.dueStaffReminders(afternoon, local(7, 19)),
      {keys: all, event: "waiting_4h", minutes: 0});
});

test("at night, a comparison that ends before 8 AM gets no reminder", () => {
  const ask = request({createdAtMs: local(7, 14),
    ask: {state: "open", answerByMs: local(8, 7)},
    reminders: {staff1hAt: 1, staff4hAt: 1}});
  // Its 8:45 PM evening reminder was missed (the deploy came later).
  assert.equal(pr.dueStaffReminders(ask, local(7, 23, 45)), null);
  assert.deepEqual(pr.staffReminderPlan(ask, local(7, 23, 45)), []);
});

// Owner, 2026-12-16: Nensona asked a customer for a photo at 1:45 PM and was
// still told "1 customer is waiting for your price" at 2:57 PM.
test("waiting for a photo the business asked for: no reminder", () => {
  const asked = request({photoAsk: {askedAtMs: local(7, 10, 20),
    source: "business", pieceIds: ["p1"], doneAtMs: null}});
  assert.equal(pr.businessWaitsForPhoto(asked), true);
  assert.deepEqual(pr.staffReminderPlan(asked), []);
  assert.equal(pr.dueStaffReminders(asked, local(7, 15)), null);
  // An ask stored before `source` existed is the business's.
  const old = request({photoAsk: {askedAtMs: local(7, 10, 20),
    pieceIds: ["p1"], doneAtMs: null}});
  assert.deepEqual(pr.staffReminderPlan(old), []);
});

test("the customer's own \"photo later\" holds nothing back", () => {
  const later = request({photoAsk: {askedAtMs: local(7, 10),
    source: "customer", pieceIds: ["p1"], doneAtMs: null}});
  assert.equal(pr.businessWaitsForPhoto(later), false);
  assert.deepEqual(pr.staffReminderPlan(later), steps(local(7, 10)));
  // Its photo arriving does not restart the clock either.
  const came = request({photoAsk: {askedAtMs: local(7, 10),
    source: "customer", pieceIds: ["p1"], doneAtMs: local(7, 12)}});
  assert.equal(pr.waitingSinceMs(came), local(7, 10));
});

test("the photo came: the wait starts again from its arrival", () => {
  const came = request({
    // 20 and 40 min went before the business asked at 10:50.
    reminders: {staff20mAt: local(7, 10, 20), staff40mAt: local(7, 10, 40)},
    photoAsk: {askedAtMs: local(7, 10, 50), source: "business",
      pieceIds: ["p1"], doneAtMs: local(7, 13)}});
  assert.equal(pr.businessWaitsForPhoto(came), false);
  assert.equal(pr.waitingSinceMs(came), local(7, 13));
  assert.deepEqual(pr.staffReminderPlan(came), steps(local(7, 13)));
  assert.equal(pr.dueStaffReminders(came, local(7, 13, 19)), null);
  assert.deepEqual(pr.dueStaffReminders(came, local(7, 13, 20)),
      {keys: ["staff20mAt"], event: "waiting_20m", minutes: 20});
  // Sent after the photo: once only.
  const again = {...came, reminders: {...came.reminders,
    staff20mAt: local(7, 13, 20)}};
  assert.deepEqual(pr.staffReminderPlan(again), steps(local(7, 13), 40));
  // An old 1 h stamp from before the ask does not skip the new wait's
  // steps either.
  const old = {...came, reminders: {staff1hAt: local(7, 11)}};
  assert.deepEqual(pr.staffReminderPlan(old), steps(local(7, 13)));
});

test("a comparison's end is still told while a photo is awaited", () => {
  const ask = request({
    ask: {state: "open", answerByMs: local(8, 10)},
    photoAsk: {askedAtMs: local(7, 10, 20), source: "business",
      pieceIds: ["p1"], doneAtMs: null}});
  assert.deepEqual(pr.staffReminderPlan(ask).map((r) => r.key),
      ["staffAskEndingAt"]);
});

test("no arrival time: nothing waits", () => {
  assert.equal(pr.waitingSinceMs({status: "new"}), 0);
  assert.deepEqual(pr.staffReminderPlan({status: "new",
    photoAsk: {askedAtMs: 1, doneAtMs: 2}}), []);
});

test("20-minute reminder titles in both languages", () => {
  const row = request({sender: {name: "Awa"}, code: "R-1",
    pieces: [{kind: "barrel"}]});
  const title = (event, language) =>
    pr.requestNotificationText(event, row, language).title;
  for (const m of [20, 40, 60, 80, 100]) {
    assert.equal(title(`waiting_${m}m`, "en"),
        `Waiting ${m} min for your price`);
    assert.equal(title(`waiting_${m}m`, "fr"),
        `En attente de votre prix depuis ${m} min`);
  }
  assert.equal(title("waiting_120m", "en"), "Waiting 2 hours for your price");
  assert.equal(title("waiting_120m", "fr"),
      "En attente de votre prix depuis 2 heures");
  assert.match(pr.requestNotificationText("waiting_20m", row, "en").body,
      /^Awa · .*R-1$/);
  // The super admin's "Remind the companies" keeps its words.
  assert.equal(title("waiting_1h", "en"),
      "A customer is waiting for your price");
  assert.equal(pr.waitingStepMinutes("waiting_100m"), 100);
  assert.equal(pr.waitingStepMinutes("waiting_4h"), 0);
  assert.equal(pr.waitingStepEvent(40), "waiting_40m");
  assert.equal(pr.staffStepKey(40), "staff40mAt");
});

// docs/REQUEST_REMINDERS.md §3: a business that ships both ways sees at
// once how a request travels.
test("business titles start with the mode, EN + FR", () => {
  const words = {title: "New package request", body: "Awa · 1 barrel"};
  const sea = request({shipMode: "sea"});
  const air = request({shipMode: "air"});
  const none = request();
  assert.equal(pr.withShipModeTitle(words, sea, "en").title,
      "🚢 SEA · New package request");
  assert.equal(pr.withShipModeTitle(words, none, "fr").title,
      "🚢 MER · New package request");
  assert.equal(pr.withShipModeTitle(words, air, "en").title,
      "✈️ AIR · New package request");
  assert.equal(pr.withShipModeTitle(
      pr.requestNotificationText("waiting_20m", air, "fr"), air, "fr").title,
  "✈️ AVION · En attente de votre prix depuis 20 min");
  assert.equal(pr.withShipModeTitle(
      pr.requestNotificationText("waiting_20m", sea, "en"), sea, "en").title,
  "🚢 SEA · Waiting 20 min for your price");
  // The body is never touched, and a second pass adds nothing.
  const once = pr.withShipModeTitle(words, air, "en");
  assert.equal(once.body, words.body);
  assert.deepEqual(pr.withShipModeTitle(once, air, "en"), once);
});

test("a Guinea -> USA request is always air and keeps its route", () => {
  const toUs = request({direction: "to_us", shipMode: "sea",
    destinationCountryName: "United States", originCountryId: "guinea",
    pieces: []});
  assert.equal(pr.requestShipMode(toUs), "air");
  const en = pr.withShipModeTitle(
      pr.requestNotificationText("new", toUs, "en"), toUs, "en").title;
  const fr = pr.withShipModeTitle(
      pr.requestNotificationText("new", toUs, "fr"), toUs, "fr").title;
  assert.match(en, /^✈️ AIR · New request .*USA$/);
  assert.match(fr, /^✈️ AVION · Nouvelle demande .*USA$/);
});
