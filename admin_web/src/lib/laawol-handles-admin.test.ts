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

// Copied from the server: laawol_handles.js adminRow / adminDetail (docs/LAAWOL_HANDLES.md §4.8). The list sends
// `held` / `agreed` as booleans; the detail replaces them with who did it ({byName, atMs}) or null.
const SERVER_ROW = {
  askId: "ask1", code: "L-7K3QXA", createdAtMs: 1799244000000, tab: "ready", state: "ready", priority: "both", ready: true,
  shipMode: "sea", destination: { id: "gn", name: "Guinea" }, handoff: "bring_in", customerName: "Mariama Diallo",
  customerPhoneE164: "+19175550100", deadlineMs: 1799319600000, extended: false, held: true,
  result: { businessName: "Keren", totalCents: 50000, tag: "both" }, sentAtMs: 0, sentAuto: false, chosen: false, agreed: false,
  reached: null, companyCalls: [], counts: { asked: 2, priced: 2, final: 2 },
};
const SERVER_DETAIL = {
  ask: {
    ...SERVER_ROW, held: { byUid: "u9", byName: "Hashim", atMs: 1799247540000 }, agreed: null,
    receiver: { name: "Alpha Bah", phoneE164: "+224620000000" }, pieces: [{ kind: "barrel" }], neededBy: null, pickupAddress: "",
    token: "tok1", sentBy: null,
  },
  companies: [
    { requestId: "r-a", code: "R-r-a", businessId: "b-r-a", businessName: "Keren", businessPhoneE164: "+19145989154", status: "estimate_sent",
      state: "priced", firstCents: 50000, totalCents: 50000, bestPrice: { answer: "best", priceCents: 50000, answeredAtMs: 1799244000000 },
      final: true, transit: { minDays: 28, maxDays: 42 }, canMeet: null, arrival: null, partial: false, isResult: true },
    { requestId: "r-b", code: "R-r-b", businessId: "b-r-b", businessName: "Nensona", businessPhoneE164: "", status: "estimate_sent",
      state: "priced", firstCents: 54000, totalCents: 54000, bestPrice: { answer: "", priceCents: 0, answeredAtMs: 0 },
      final: false, transit: null, canMeet: null, arrival: null, partial: false, isResult: false },
  ],
  result: { requestId: "r-a", tag: "both", why: { code: "cheapest", of: 2, days: 0, percent: 0, date: "" } },
};

test("the server's list row and detail read the same way (held / agreed as booleans or as who did it)", () => {
  const [row] = parseHandledList({ asks: [SERVER_ROW], nowMs: 1799247600000 });
  assert.equal(row.held, true);
  assert.equal(row.destination, "Guinea");
  assert.equal(row.result?.totalCents, 50000);
  const detail = parseHandledDetail(SERVER_DETAIL)!;
  assert.equal(detail.ask.held, true);
  assert.equal(detail.ask.heldByName, "Hashim");
  assert.equal(detail.ask.agreed, false);
  assert.equal(detail.ask.receiverPhone, "+224620000000");
  assert.equal(detail.ask.neededBy, "");
  assert.equal(detail.companies[0].bestPrice?.answer, "best");
  assert.equal(detail.companies[0].transit?.maxDays, 42);
  assert.equal(detail.companies[1].bestPrice, null);
  assert.equal(whyText(detail.result!.why, detail.result!.tag, "en"), "Cheapest of 2");
  const agreed = parseHandledDetail({ ...SERVER_DETAIL, ask: { ...SERVER_DETAIL.ask, held: null, chosen: true, agreed: { byUid: "u9", byName: "Hashim", atMs: 1, requestId: "r-b" } } })!;
  assert.equal(agreed.ask.held, false);
  assert.equal(agreed.ask.agreed, true);
  assert.equal(agreed.ask.agreedByName, "Hashim");
});

// E2E 01/02/2027: the page is data-no-translate, so french-dom.ts never
// reached the country name or the held badge; the badge showed the action
// word "Retenir" / "Hold" instead of a state.
test("the destination reads in the page's language and a held ask says Held", async () => {
  const { adminWords, destinationText } = await import("./laawol-handles-admin.ts");
  const [row] = parseHandledList({ asks: [{ askId: "g1", tab: "ready", createdAtMs: 1, destination: { id: "guinea", name: "Guinea" }, held: true }] });
  assert.equal(row.destinationId, "guinea");
  assert.equal(destinationText(row, "en"), "Guinea");
  assert.equal(destinationText(row, "fr"), "Guinée");
  assert.equal(destinationText({ destination: "", destinationId: "" }, "fr"), "");
  assert.equal(adminWords("en").held, "Held");
  assert.equal(adminWords("fr").held, "Retenu");
  assert.notEqual(adminWords("fr").held, adminWords("fr").hold);
});
