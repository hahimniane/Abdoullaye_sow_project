import assert from "node:assert/strict";
import test from "node:test";

import { TEXT_TRANSLATIONS } from "./french-dom.ts";
import { readAskView } from "./package-ask.ts";
import {
  BARGAIN_NOTICE_KEY,
  BARGAIN_PERCENTS,
  BARGAIN_STRINGS,
  DEFAULT_BARGAIN,
  answerPayload,
  answerText,
  askPayload,
  askReading,
  bargainCardTitle,
  bargainNoticeText,
  bargainSettingProblems,
  bargainSettingsOf,
  bargainSettingsPayload,
  counterReading,
  customerBargainView,
  dismissNotice,
  floorCentsOf,
  lowestText,
  noticeDismissed,
  readBargain,
  readBargainInfo,
  waitingBargainOf,
  yesButtonText,
  youAskedText,
} from "./package-bargain.ts";
import { REQUEST_ERROR_MESSAGES, requestSettingsDraft, requestSettingsPayload, requestSettingsProblems } from "./package-requests.ts";

const WAITING = { askedCents: 90000, fromCents: 100000, floorCents: 90000, askedAtMs: 5, state: "waiting" };

test("floor: ceil(total * (100 - percent) / 100)", () => {
  assert.equal(floorCentsOf(100000, 10), 90000);
  assert.equal(floorCentsOf(10001, 10), 9001, "rounds up to a whole cent");
  assert.equal(floorCentsOf(999, 50), 500);
  assert.equal(floorCentsOf(0, 10), 0);
});

test("customer's typed price: money, above $0, lower than now, at least the floor", () => {
  assert.deepEqual(askReading("900", 100000, 90000), { cents: 90000, problem: "" });
  assert.deepEqual(askReading("$950.50", 100000, 90000), { cents: 95050, problem: "" });
  assert.equal(askReading("", 100000, 90000).problem, "bargain_price_required");
  assert.equal(askReading("abc", 100000, 90000).problem, "bargain_price_required");
  assert.equal(askReading("0", 100000, 90000).problem, "bargain_price_required");
  assert.equal(askReading("1000", 100000, 90000).problem, "bargain_not_lower");
  assert.equal(askReading("1200", 100000, 90000).problem, "bargain_not_lower");
  assert.equal(askReading("899.99", 100000, 90000).problem, "bargain_too_low");
});

test("business counter: strictly between the ask and the price", () => {
  assert.deepEqual(counterReading("950", 90000, 100000), { cents: 95000, problem: "" });
  assert.equal(counterReading("900", 90000, 100000).problem, "bargain_counter_invalid");
  assert.equal(counterReading("1000", 90000, 100000).problem, "bargain_counter_invalid");
  assert.equal(counterReading("x", 90000, 100000).problem, "bargain_price_required");
});

test("views are read safely; an older server means no bargaining", () => {
  assert.deepEqual(readBargainInfo({}), { bargain: null, open: false, floorCents: null, closedReason: "", maxPercent: null });
  assert.equal(readBargain({ ...WAITING, state: "nope" }), null);
  const info = readBargainInfo({ bargainOpen: true, bargainFloorCents: 90000, bargainMaxPercent: 10, bargainClosedReason: "" });
  assert.equal(info.open, true);
  assert.equal(info.floorCents, 90000);
  assert.equal(readBargainInfo({ bargainOpen: false, bargainFloorCents: 90000 }).floorCents, null, "floor only when open");
  assert.equal(readBargainInfo({ bargainClosedReason: "late" }).closedReason, "late");
  assert.equal(readBargainInfo({ bargainClosedReason: "weird" }).closedReason, "");
  assert.equal(readBargainInfo({ bargainMaxPercent: 99 }).maxPercent, null);
  assert.equal(readBargain(WAITING)?.state, "waiting");
});

test("an ask offer carries its bargain fields", () => {
  const view = readAskView({
    token: "t", status: "open", id: "a1",
    offers: [{ requestId: "r1", state: "sent", totalCents: 100000, bargainOpen: true, bargainFloorCents: 90000, bargainMaxPercent: 10, bargain: WAITING }],
  });
  const offer = view?.offers[0];
  assert.equal(offer?.bargain?.open, true);
  assert.equal(offer?.bargain?.bargain?.askedCents, 90000);
});

test("what the customer sees, in both languages", () => {
  assert.equal(customerBargainView(readBargainInfo({ bargainOpen: true })), "ask");
  assert.equal(customerBargainView(readBargainInfo({ bargain: WAITING, bargainOpen: false })), "waiting");
  assert.equal(customerBargainView(readBargainInfo({ bargain: { ...WAITING, state: "yes", answeredCents: 90000 } })), "answered");
  assert.equal(customerBargainView(readBargainInfo({ bargainClosedReason: "late" })), "late");
  assert.equal(customerBargainView(readBargainInfo({ bargainClosedReason: "used" })), "none");
  assert.equal(lowestText(90000, "en"), "Lowest you can ask: $900.00");
  assert.equal(youAskedText(90000, "en"), "You asked for $900.00. Waiting for the business.");
  const yes = readBargain({ ...WAITING, state: "yes", answeredCents: 90000 })!;
  assert.equal(answerText(yes, "en"), "Was $1,000.00, now $900.00");
  assert.equal(answerText({ ...yes, state: "best" }, "en"), "This is their best price.");
  assert.match(answerText(yes, "fr"), /Était 1\s000,00\s\$, maintenant 900,00\s\$/);
  assert.match(youAskedText(90000, "fr"), /^Vous avez demandé /);
});

test("what the business sees", () => {
  assert.equal(waitingBargainOf({ bargain: WAITING })?.askedCents, 90000);
  assert.equal(waitingBargainOf({ bargain: { ...WAITING, state: "best" } }), null);
  assert.equal(waitingBargainOf({}), null);
  assert.equal(bargainCardTitle(readBargain(WAITING)!, "en"), "The customer asks for $900.00 (your price $1,000.00)");
  assert.equal(yesButtonText(90000, "en"), "Yes, $900.00");
  assert.match(bargainCardTitle(readBargain(WAITING)!, "fr"), /^Le client demande /);
});

test("payloads follow the contract", () => {
  assert.deepEqual(askPayload({ requestId: "r1", cents: 90000, token: "t" }), { requestId: "r1", cents: 90000, token: "t" });
  assert.deepEqual(askPayload({ requestId: "r1", cents: 90000, token: "t", askId: "a1" }), { requestId: "r1", cents: 90000, token: "t", askId: "a1" });
  assert.deepEqual(answerPayload("b", "r1", "yes"), { businessId: "b", requestId: "r1", answer: "yes" });
  assert.deepEqual(answerPayload("b", "r1", "counter", 95000), { businessId: "b", requestId: "r1", answer: "counter", cents: 95000 });
  assert.deepEqual(answerPayload("b", "r1", "best", 95000), { businessId: "b", requestId: "r1", answer: "best" }, "cents only goes with counter");
});

test("setting: default on / 10, saved with the request settings", () => {
  assert.deepEqual(bargainSettingsOf(undefined), DEFAULT_BARGAIN);
  assert.deepEqual(bargainSettingsOf({ bargain: { on: false, maxPercent: 25 } }), { on: false, maxPercent: 25 });
  assert.deepEqual(bargainSettingsOf({ bargain: { on: true, maxPercent: 7 } }), { on: true, maxPercent: 10 });
  assert.deepEqual([...BARGAIN_PERCENTS], [5, 10, 15, 20, 25, 30, 40, 50]);
  assert.deepEqual(bargainSettingProblems({ on: true, maxPercent: 60 }), ["bargain_setting_invalid"]);
  assert.deepEqual(bargainSettingProblems({ on: true, maxPercent: 50 }), []);
  assert.deepEqual(bargainSettingsPayload({ on: false, maxPercent: 30 }), { on: false, maxPercent: 30 });
  const draft = requestSettingsDraft({ packageRequestSettings: {} }, []);
  assert.deepEqual(draft.bargain, DEFAULT_BARGAIN);
  assert.deepEqual(requestSettingsPayload("b", { ...draft, bargain: { on: false, maxPercent: 20 } }, "").bargain, { on: false, maxPercent: 20 });
  assert.deepEqual(requestSettingsProblems({ ...draft, bargain: { on: true, maxPercent: 3 } }), ["bargain_setting_invalid"]);
});

test("launch notice: words in both languages, remembered on the device", () => {
  assert.equal(bargainNoticeText(10, "en"), "Customers can now ask you for up to 10% off. Change it or switch it off here.");
  assert.match(bargainNoticeText(10, "fr"), /10 %/);
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(noticeDismissed(storage), false);
  dismissNotice(storage);
  assert.equal(store.get(BARGAIN_NOTICE_KEY), "1");
  assert.equal(noticeDismissed(storage), true);
  assert.equal(noticeDismissed(null), false);
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(noticeDismissed(blocked), false);
  assert.doesNotThrow(() => dismissNotice(blocked));
});

test("every error code of the contract has words, and every new string has French", () => {
  for (const code of ["bargain_used", "bargain_not_lower", "bargain_too_low", "bargain_off", "bargain_late", "bargain_no_price", "bargain_agreed", "bargain_answered", "bargain_none", "bargain_counter_invalid", "bargain_setting_invalid", "bargain_price_required"]) {
    assert.ok(REQUEST_ERROR_MESSAGES[code], code);
    assert.ok(BARGAIN_STRINGS.includes(REQUEST_ERROR_MESSAGES[code]), `${code} is in BARGAIN_STRINGS`);
  }
  for (const text of BARGAIN_STRINGS) {
    assert.ok(TEXT_TRANSLATIONS[text], `no French for: ${text}`);
  }
});

test("a waiting bargain needs an answer: red bar, waiting count and list", async () => {
  const { isWaitingForBusiness, waitingItems } = await import("./waiting-requests.ts");
  const { filterRequests, requestFilterCounts } = await import("./package-requests.ts");
  const asked = { id: "r1", status: "estimate_sent", bargain: WAITING, pieces: [] };
  const plain = { id: "r2", status: "estimate_sent", pieces: [] };
  const answered = { id: "r3", status: "estimate_sent", bargain: { ...WAITING, state: "best" }, pieces: [] };
  assert.equal(isWaitingForBusiness(asked), true);
  assert.equal(isWaitingForBusiness(plain), false);
  assert.equal(isWaitingForBusiness(answered), false);
  assert.equal(waitingItems([asked, plain], "en")[0].sinceMs, 5, "the wait began when they asked");
  const rows = [asked, plain, answered];
  assert.deepEqual(requestFilterCounts(rows), { needs_estimate: 1, waiting_customer: 2 });
  assert.deepEqual(filterRequests(rows, "needs_estimate").map((r) => r.id), ["r1"]);
  assert.deepEqual(filterRequests(rows, "waiting_customer").map((r) => r.id), ["r2", "r3"]);
});
