import { test } from "node:test";
import assert from "node:assert/strict";

import { groupByTab, parseHandledDetail, parseHandledList, reachedText, settingsDraft, validateSettings, whyText } from "./laawol-handles-admin.ts";

const ask = { askId: "a1", tab: "needs_call", createdAtMs: 2, companyCalls: [{ requestId: "r", businessName: "Keren", businessPhoneE164: "+12125550100", reason: "best_price" }] };

test("the list is parsed and grouped by tab, newest first, bad rows dropped", () => {
  const list = parseHandledList({ asks: [ask, { askId: "a2", tab: "needs_call", createdAtMs: 9 }, { tab: "ready" }, { askId: "a3", tab: "nope" }] });
  assert.deepEqual(groupByTab(list).needs_call.map((r) => r.askId), ["a2", "a1"]);
  assert.equal(groupByTab(list).ready.length, 0);
  assert.equal(list[0].companyCalls[0].reason, "best_price");
});

test("detail keeps the winner and its reason", () => {
  const detail = parseHandledDetail({ ask, companies: [{ requestId: "r", state: "priced", totalCents: 100 }], result: { requestId: "r", tag: "price", why: { code: "cheapest", of: 3 } } });
  assert.equal(detail?.companies[0].totalCents, 100);
  assert.equal(whyText(detail!.result!.why, "price", "en"), "Cheapest of 3");
  assert.equal(whyText({ code: "faster_for_more", of: 2, days: 17, percent: 8, date: "" }, "both", "fr"), "17 jours plus tôt pour 8 % de plus");
  assert.equal(parseHandledDetail({}), null);
});

test("nobody reached says to call", () => {
  assert.equal(reachedText({ push: false, sms: false, whatsapp: false }, "en"), "Not reached. Call them.");
  assert.equal(reachedText({ push: true, sms: true, whatsapp: false }, "en"), "Reached by: app, text");
});

test("settings start off with the defaults and refuse out-of-range values", () => {
  const draft = settingsDraft(undefined);
  assert.equal(draft.enabled, false);
  assert.equal(draft.autoSend, false);
  assert.deepEqual(validateSettings(draft).errors, []);
  assert.equal(validateSettings(draft).settings?.bothDays, 7);
  assert.deepEqual(validateSettings({ ...draft, bothDays: "0", bothPercent: "51" }).errors, ["bothDays", "bothPercent"]);
  assert.deepEqual(validateSettings({ ...draft, windowHours: "4", fastWindowHours: "6" }).errors, ["fastWindowHours"]);
  assert.deepEqual(validateSettings({ ...draft, callPhoneE164: "12345" }).errors, ["callPhoneE164"]);
  assert.equal(validateSettings({ ...draft, callPhoneE164: "+1 (212) 555-0100" }).settings?.callPhoneE164, "+12125550100");
});
