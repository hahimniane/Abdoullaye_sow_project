"use strict";

// docs/WAITING_REQUESTS.md (owner 2026-12-06): the business is reminded 1 h
// and 4 h after a request arrives with no price, and 2 h before a price
// comparison ends; never 9 PM-8 AM in its zone.
const test = require("node:test");
const assert = require("node:assert/strict");
const pr = require("../package_requests");

const NY = "America/New_York";
// Monday, December 7, 2026, EST (UTC-5): local = UTC - 5 h.
const local = (day, h, m = 0) => Date.UTC(2026, 11, day, h + 5, m);
const request = (extra = {}) => ({status: "new", timeZone: NY,
  createdAtMs: local(7, 10), ...extra});

test("daytime: 1 h and 4 h after arrival", () => {
  assert.deepEqual(pr.staffReminderPlan(request()), [
    {key: "staff1hAt", atMs: local(7, 11)},
    {key: "staff4hAt", atMs: local(7, 14)}]);
});

test("the night waits for 8 AM, and both go as one push", () => {
  const late = request({createdAtMs: local(7, 20, 30)});
  assert.deepEqual(pr.staffReminderPlan(late).map((r) => r.atMs),
      [local(8, 8), local(8, 8)]);
  assert.equal(pr.dueStaffReminders(late, local(8, 7, 59)), null);
  assert.deepEqual(pr.dueStaffReminders(late, local(8, 8)),
      {keys: ["staff1hAt", "staff4hAt"], event: "waiting_4h"});
});

test("a reminder already sent is not sent again", () => {
  const sent = request({reminders: {staff1hAt: local(7, 11)}});
  assert.deepEqual(pr.staffReminderPlan(sent).map((r) => r.key),
      ["staff4hAt"]);
  assert.deepEqual(pr.dueStaffReminders(sent, local(7, 12)), null);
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
  {keys: ["staffAskEndingAt"], event: "ask_ending"});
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
  // 1 h = 8 PM ok; 4 h = 11 PM -> after the end: dropped.
  assert.deepEqual(pr.staffReminderPlan(ask).map((r) => r.key),
      ["staff1hAt", "staffAskEndingAt"]);
});

test("the next timer of a waiting request is the reminder", () => {
  assert.deepEqual(pr.nextTimer(request()),
      {action: "staff_remind", atMs: local(7, 11)});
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
  assert.deepEqual(pr.dueStaffReminders(afternoon, local(8, 8)),
      {keys: ["staff1hAt", "staff4hAt"], event: "waiting_4h"});
  const timer = pr.nextTimer(afternoon, {nowMs: night});
  assert.deepEqual(timer, {action: "staff_remind", atMs: local(8, 8)});
  // Daytime: due at once, as before.
  assert.deepEqual(pr.dueStaffReminders(afternoon, local(7, 19)),
      {keys: ["staff1hAt", "staff4hAt"], event: "waiting_4h"});
});

test("at night, a comparison that ends before 8 AM gets no reminder", () => {
  const ask = request({createdAtMs: local(7, 14),
    ask: {state: "open", answerByMs: local(8, 7)},
    reminders: {staff1hAt: 1, staff4hAt: 1}});
  // Its 8:45 PM evening reminder was missed (the deploy came later).
  assert.equal(pr.dueStaffReminders(ask, local(7, 23, 45)), null);
  assert.deepEqual(pr.staffReminderPlan(ask, local(7, 23, 45)), []);
});
