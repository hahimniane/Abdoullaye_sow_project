import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  ANSWER_MAX,
  EMPTY_WHEN,
  OFFER_BADGE_TEXT,
  OFFER_LABEL_TEXT,
  OFFER_SORT_LABELS,
  answerPayload,
  answeredText,
  askAgainPayload,
  askDeadlineText,
  askDayText,
  answerByText,
  askLink,
  askQueryLink,
  askRefusal,
  askScreen,
  cancelPayload,
  chooseButtonText,
  choosePayload,
  chooseWhenPayload,
  chooseWhenProblems,
  chosenPlanText,
  chosenSteps,
  endedText,
  heldUntilText,
  loadPayload,
  questionPhotoPayload,
  currentRaise,
  leavesOutText,
  notTakenText,
  questionText,
  questionWantsPhoto,
  questionWantsWords,
  raiseLineText,
  raiseReasonText,
  takesText,
  mayChoose,
  offerBadges,
  offerIsQuiet,
  offerLabel,
  offerPickupText,
  readAskView,
  serverNowMs,
  shouldPoll,
  sortOffers,
  timeLeftText,
  whenHeadingText,
  youChoseText,
  type AskOffer,
  type AskView,
} from "./package-ask.ts";
import { askTokenFromLocation, requestPathRedirect, REQUEST_ERROR_MESSAGES } from "./package-requests.ts";
import { customerServiceFromLocation } from "./customer-service-intent.ts";
import { serviceEntryApplies } from "./console-routing.ts";

const TOKEN = "a".repeat(43);
const HOURS = {
  mon: { open: true, from: "09:00", to: "18:00" },
  tue: { open: true, from: "09:00", to: "18:00" },
  wed: { open: true, from: "09:00", to: "18:00" },
  thu: { open: true, from: "09:00", to: "18:00" },
  fri: { open: true, from: "09:00", to: "18:00" },
  sat: { open: true, from: "10:00", to: "14:00" },
  sun: { open: false, from: "09:00", to: "18:00" },
};
// Tuesday, Nov 3 2026, 12:00 noon in New York.
const NOW = Date.UTC(2026, 10, 3, 17, 0, 0);

function offer(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    requestId: `r-${id}`, businessId: id, businessName: `Company ${id.toUpperCase()}`, profileImageUrl: "", rating: 4.5, reviewCount: 10,
    coversLoss: false, departureKey: "2026-12-15", slow: false, state: "priced", auto: false, version: 1, totalCents: 18800,
    itemsCents: 18800, pickupFeeCents: 0, pieces: [], note: "", sentAt: "", choosable: true, questions: [],
    when: { timeZone: "America/New_York", locations: [{ id: "bronx", label: "Bronx", address: "410 E 138th St", hours: HOURS }] },
    ...extra,
  };
}

function rawView(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "ask1", token: TOKEN, status: "open", endReason: "", language: "en", shipMode: "sea", handoff: "bring_in",
    destination: { id: "guinea", name: "Guinea" }, sender: { name: "Aminata" }, receiver: { name: "Mamadou" }, pickupAddress: "",
    pieces: [{ id: "p1", kind: "barrel", description: "", photoCount: 0 }], count: 4, answeredCount: 3, pricedCount: 3, lowestCents: 17500,
    createdAt: "2026-12-04T12:00:00.000Z", answerBy: "2026-12-05T12:00:00.000Z", endsAt: "2026-12-06T12:00:00.000Z", now: "2026-12-04T13:00:00.000Z",
    offers: [offer("a", { totalCents: 22000, departureKey: "2026-12-11" }), offer("b"), offer("c", { totalCents: 17500, coversLoss: true }), offer("d", { state: "waiting", totalCents: null, choosable: false })],
    chosen: null, canChoose: true, canSwitch: false, canAskAgain: false, canCancel: true, nextAskToken: "",
    ...extra,
  };
}

const view = (extra: Record<string, unknown> = {}): AskView => readAskView(rawView(extra)) as AskView;

test("the page reads the server's view, and refuses what is not one", () => {
  assert.equal(readAskView(null), null);
  assert.equal(readAskView({ token: TOKEN, status: "weird" }), null);
  const v = view();
  assert.deepEqual([v.status, v.count, v.offers.length, v.canChoose, v.destination.name], ["open", 4, 4, true, "Guinea"]);
  assert.equal(v.offers[0].when.locations[0].id, "bronx");
  // A server that leaves fields out never breaks the page.
  const bare = readAskView({ token: TOKEN, status: "ended" }) as AskView;
  assert.deepEqual([bare.offers, bare.chosen, bare.canAskAgain, bare.handoff], [[], null, false, "bring_in"]);
});

test("company phones: on each offer for the signed-in owner, never for a guest (docs/BUSINESS_NUMBERS.md)", () => {
  const owner = view({
    phonesForAccount: true,
    offers: [offer("a", { businessPhone: "(914) 677-4969", businessPhoneE164: "+19146774969" }), offer("b", { businessPhone: "677-4969", businessPhoneE164: "not a number" })],
    chosen: { requestId: "r-a", businessName: "Company A", businessPhone: "914 677 4969", businessPhoneE164: "+19146774969" },
  });
  assert.equal(owner.phonesForAccount, true);
  assert.deepEqual(owner.offers.map((o) => [o.businessPhone, o.businessPhoneE164]), [["(914) 677-4969", "+19146774969"], ["677-4969", ""]]);
  assert.equal(owner.chosen?.businessPhoneE164, "+19146774969");
  // A guest (or an older server): no flag, no phones.
  const guest = view();
  assert.equal(guest.phonesForAccount, false);
  assert.deepEqual(guest.offers.map((o) => o.businessPhone + o.businessPhoneE164), ["", "", "", ""]);
});

test("calls through Laawol: the switch for this viewer, and the switch alone for a guest's line (docs/LAAWOL_CALLS.md)", () => {
  const on = view({ callsEnabled: true });
  assert.deepEqual([on.callsEnabled, on.callsOn], [true, true]);
  const guest = view({ callsOn: true });
  assert.deepEqual([guest.callsEnabled, guest.callsOn], [false, true]);
  const old = view();
  assert.deepEqual([old.callsEnabled, old.callsOn], [false, false]);
});

test("links: /a/<token> and its query form", () => {
  assert.equal(askLink(TOKEN), `/a/${TOKEN}`);
  assert.equal(askQueryLink(TOKEN), `/?service=package-ask&a=${TOKEN}`);
  assert.equal(askTokenFromLocation(`/a/${TOKEN}`, ""), TOKEN);
  assert.equal(askTokenFromLocation("/", `?service=package-ask&a=${TOKEN}`), TOKEN);
  assert.equal(askTokenFromLocation("/a/short", ""), "");
  assert.equal(requestPathRedirect(`/a/${TOKEN}`), `/?service=package-ask&a=${TOKEN}`);
  assert.equal(customerServiceFromLocation(`/a/${TOKEN}`, ""), "package-ask");
  assert.equal(customerServiceFromLocation("/", "?service=package-ask"), "package-ask");
  assert.equal(customerServiceFromLocation("/a/short", ""), null);
  for (const kind of ["customer", "business", "admin", null] as const) assert.equal(serviceEntryApplies("package-ask", kind), true);
  assert.equal(serviceEntryApplies("package-ask", "unsupported"), false);
});

test("the router and the web server know /a/", () => {
  const htaccess = readFileSync("public/.htaccess", "utf8");
  assert.match(htaccess, /RewriteRule \^a\/\(\[A-Za-z0-9_-\]\{43\}\)\/\?\$ \/\?service=package-ask&a=\$1 \[R=302,L\]/);
  // The iOS association file is not touched until every allowed app version can show an ask.
  const aasa = readFileSync("public/.well-known/apple-app-site-association", "utf8");
  assert.equal(aasa.includes("/a/"), false);
});

test("time left comes from the server's clock, not the device's", () => {
  const v = view();
  const fetchedAt = 1_000_000;
  assert.equal(serverNowMs(v, fetchedAt, fetchedAt), Date.parse("2026-12-04T13:00:00.000Z"));
  assert.equal(serverNowMs(v, fetchedAt, fetchedAt + 90_000), Date.parse("2026-12-04T13:01:30.000Z"));
  // A device clock that jumped backwards never moves the server's time back.
  assert.equal(serverNowMs(v, fetchedAt, fetchedAt - 5000), Date.parse("2026-12-04T13:00:00.000Z"));
  assert.equal(serverNowMs({ now: "" }, 1, 777), 777);
});

test("time left text, in both languages", () => {
  const end = Date.parse("2026-12-06T12:00:00.000Z");
  const at = (ms: number) => end - ms;
  assert.equal(timeLeftText(end, at(29 * 3_600_000 + 5 * 60_000), "en"), "1 day 5 h left");
  assert.equal(timeLeftText(end, at(5 * 3_600_000 + 12 * 60_000), "en"), "5 h 12 min left");
  assert.equal(timeLeftText(end, at(42 * 60_000), "en"), "42 min left");
  assert.equal(timeLeftText(end, at(20_000), "en"), "Less than a minute left");
  assert.equal(timeLeftText(end, end, "en"), "");
  assert.equal(timeLeftText(end, at(5 * 3_600_000 + 12 * 60_000), "fr"), "Il reste 5 h 12 min");
  assert.equal(timeLeftText(0, 5, "en"), "");
});

test("dates are US month-first and 12-hour in English", () => {
  const ms = Date.parse("2026-12-04T23:00:00.000Z");
  assert.equal(askDeadlineText(ms, "America/New_York", "en"), "Fri, Dec 4, 6:00 PM");
  assert.match(askDeadlineText(ms, "America/New_York", "fr"), /18:00/);
  // A French time before 10 keeps its zero: "2:08" alone could be day or night.
  assert.match(askDeadlineText(Date.parse("2026-12-04T07:08:00Z"), "America/New_York", "fr"), /, 02:08$/);
  assert.equal(askDeadlineText(0, "", "en"), "");
  // French says the whole weekday: "avant le jeudi 31 déc.", never "avant le jeu." (12/30).
  const thu = Date.parse("2026-12-31T17:00:00Z");
  assert.match(askDeadlineText(thu, "America/New_York", "fr"), /^jeudi 31 déc\./);
  assert.match(answerByText(thu, "fr"), /avant le jeudi 31 déc\./);
  assert.doesNotMatch(answerByText(thu, "fr"), /\bjeu\./);
  assert.match(askDayText(thu, "America/New_York", "fr"), /^jeudi 31 déc\.$/);
  assert.equal(askDeadlineText(thu, "America/New_York", "en"), "Thu, Dec 31, 12:00 PM", "English keeps the short day");
  assert.equal(heldUntilText(Date.parse("2026-12-06T00:00:00.000Z") + 12 * 3_600_000, "en").startsWith("held until "), true);
  assert.match(endedText(ms, "en"), /^Ended /);
});

test("answered, pickup, and name sentences", () => {
  assert.equal(answeredText({ answeredCount: 3 }, "en"), "3 businesses have answered");
  assert.equal(answeredText({ answeredCount: 1 }, "fr"), "1 entreprise a répondu");
  assert.equal(answeredText({ answeredCount: 0 }, "en"), "No answer yet");
  // Never "of N".
  for (const lang of ["en", "fr"] as const) assert.doesNotMatch(answeredText({ answeredCount: 3 }, lang), /\b(of|sur)\b/);
  assert.equal(offerPickupText({ pickupFeeCents: 2000 }, "collect", "en"), "With $20.00 pickup");
  assert.equal(offerPickupText({ pickupFeeCents: 0 }, "collect", "en"), "Pickup included");
  assert.equal(offerPickupText({ pickupFeeCents: 2000 }, "bring_in", "en"), "");
  assert.equal(youChoseText("Company C", "en"), "You chose Company C");
  assert.equal(chooseButtonText("Company C", false, "en"), "Choose Company C");
  assert.equal(chooseButtonText("Company C", true, "fr"), "Passer à Company C");
  assert.equal(whenHeadingText("collect", "Company C", "en"), "When should Company C come?");
  assert.equal(whenHeadingText("bring_in", "Company C", "en"), "When will you bring it to Company C?");
  assert.equal(chosenSteps("Company C", "en")[1].title, "The other businesses are told for you");
});

test("offers sort: prices first, then waiting, then the rest", () => {
  const v = view({
    offers: [
      offer("d", { state: "waiting", totalCents: null, choosable: false }),
      offer("x", { state: "declined", totalCents: null, choosable: false }),
      offer("a", { totalCents: 22000, departureKey: "2026-12-11", rating: 4.6 }),
      offer("b", { totalCents: 18800, departureKey: "2026-12-18", rating: 4.8 }),
      offer("c", { totalCents: 17500, departureKey: "2026-12-15", rating: 4.9 }),
    ],
  });
  const ids = (sort: "price" | "soonest" | "rating") => sortOffers(v.offers, sort).map((o) => o.businessId);
  assert.deepEqual(ids("price"), ["c", "b", "a", "d", "x"]);
  assert.deepEqual(ids("soonest"), ["a", "c", "b", "d", "x"]);
  assert.deepEqual(ids("rating"), ["c", "b", "a", "d", "x"]);
});

test("each card's note: the lowest price, the earliest departure, or the refund promise", () => {
  const v = view();
  const badges = offerBadges(v.offers);
  assert.equal(badges["r-c"], "lowest");
  assert.equal(badges["r-a"], "leaves_first");
  assert.equal(badges["r-b"], "");
  assert.deepEqual(offerBadges([]), {});
  // One price alone is not "the lowest".
  assert.equal(offerBadges([view().offers[0]])["r-a"], "");
});

test("an offer without a price says why", () => {
  const states = ["waiting", "declined", "no_answer"] as const;
  for (const state of states) assert.equal(offerLabel({ state, totalCents: null }), state);
  assert.equal(offerLabel({ state: "priced", totalCents: 100 }), "");
  // Closed before it sent anything (the customer chose, cancelled, or time ran out).
  assert.equal(offerLabel({ state: "closed", totalCents: null }), "no_price");
  assert.equal(offerLabel({ state: "not_chosen", totalCents: null }), "no_price");
  // A price the customer may still switch to keeps its price, not a label.
  assert.equal(offerLabel({ state: "not_chosen", totalCents: 17500 }), "");
});

test("only cards the customer cannot act on are drawn quiet", () => {
  assert.equal(offerIsQuiet({ state: "not_chosen" }, true), false);
  assert.equal(offerIsQuiet({ state: "not_chosen" }, false), true);
  assert.equal(offerIsQuiet({ state: "chosen" }, false), false);
  assert.equal(offerIsQuiet({ state: "priced" }, false), false);
  assert.equal(offerIsQuiet({ state: "waiting" }, false), true);
});

test("which screen: prices, chosen, ended or cancelled", () => {
  assert.equal(askScreen(view()), "prices");
  const chosen = { requestId: "r-c", businessId: "c", businessName: "Company C", businessPhone: "", token: "t".repeat(43), code: "R-YS86B", status: "confirmed", totalCents: 17500, plannedDate: "2026-12-05", plannedWindow: { from: "10:00", to: "12:00" }, pickup: null, location: { label: "Bronx", address: "410 E 138th St" } };
  assert.equal(askScreen(view({ status: "chosen", chosen })), "chosen");
  assert.equal(askScreen(view({ status: "chosen" })), "prices", "a chosen ask without its business falls back to the prices");
  assert.equal(askScreen(view({ status: "ended" })), "ended");
  assert.equal(askScreen(view({ status: "cancelled" })), "cancelled");
});

test("Choose is offered by the server's own flags", () => {
  const v = view();
  assert.equal(mayChoose(v, v.offers[0]), true);
  assert.equal(mayChoose(v, v.offers[3]), false, "waiting: nothing to choose");
  assert.equal(mayChoose({ ...v, canChoose: false }, v.offers[0]), false);
  const chosen = view({ status: "chosen", canChoose: false, canSwitch: true, chosen: { requestId: "r-a", businessId: "a", businessName: "Company A" } });
  assert.equal(mayChoose(chosen, chosen.offers[0]), false, "the chosen one is not offered again");
  assert.equal(mayChoose(chosen, chosen.offers[1]), true);
  assert.equal(mayChoose({ ...chosen, canSwitch: false }, chosen.offers[1]), false);
});

test("polling: only an open ask, never a hidden tab", () => {
  assert.equal(shouldPoll(view(), false), true);
  assert.equal(shouldPoll(view(), true), false);
  assert.equal(shouldPoll(view({ status: "ended" }), false), false);
  assert.equal(shouldPoll(null, false), false);
});

test("the day and time of the chosen business are checked like the server", () => {
  const when = view().offers[0].when;
  const ok = { ...EMPTY_WHEN, locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" };
  assert.deepEqual(chooseWhenProblems("bring_in", when, ok, NOW), []);
  assert.deepEqual(chooseWhenProblems("bring_in", when, { ...ok, plannedDate: "" }, NOW), ["planned_date_invalid"]);
  assert.deepEqual(chooseWhenProblems("bring_in", when, { ...ok, plannedDate: "2026-11-08" }, NOW), ["planned_day_closed"]);
  assert.deepEqual(chooseWhenProblems("bring_in", when, { ...ok, plannedWindow: "08:00-09:00" }, NOW), ["window_invalid"]);
  // A location the business does not have: its only location is used.
  assert.deepEqual(chooseWhenProblems("bring_in", when, { ...ok, locationId: "nope" }, NOW), []);
  const pickup = { ...EMPTY_WHEN, pickupDate: "2026-11-05", pickupWindow: "10:00-12:00", pickupNote: "Ring twice" };
  assert.deepEqual(chooseWhenProblems("collect", when, pickup, NOW), []);
  assert.deepEqual(chooseWhenProblems("collect", when, { ...pickup, pickupWindow: "" }, NOW), ["pickup_window_invalid"]);
  assert.deepEqual(chooseWhenProblems("collect", when, { ...pickup, pickupDate: "2025-01-01" }, NOW), ["pickup_date_invalid"]);
  assert.deepEqual(chooseWhenProblems("collect", when, { ...pickup, pickupNote: "x".repeat(301) }, NOW), ["text_too_long"]);
});

test("the choose payload is exactly the contract's", () => {
  const v = view();
  const when = v.offers[0].when;
  const bring = chooseWhenPayload("bring_in", when, { ...EMPTY_WHEN, plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" });
  assert.deepEqual(bring, { locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: { from: "10:00", to: "12:00" } });
  assert.deepEqual(choosePayload(TOKEN, v.offers[0], bring), {
    askToken: TOKEN, action: "choose", requestId: "r-a", version: 1,
    when: { locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: { from: "10:00", to: "12:00" } },
  });
  const collect = chooseWhenPayload("collect", when, { ...EMPTY_WHEN, pickupDate: "2026-11-05", pickupWindow: "10:00-12:00", pickupNote: " ring " });
  assert.deepEqual(collect, { pickup: { date: "2026-11-05", window: "10:00-12:00", note: "ring" } });
});

test("the other actions' payloads", () => {
  // The page shows refused items itself, so it asks the server to keep them out of the note.
  assert.deepEqual(loadPayload(TOKEN), { askToken: TOKEN, partialAware: true, perKgAware: true });
  assert.deepEqual(questionPhotoPayload(TOKEN, "r-a", "p2", "AAAA"), { askToken: TOKEN, requestId: "r-a", pieceId: "p2", imageBase64: "AAAA" });
  assert.deepEqual(askAgainPayload(TOKEN), { askToken: TOKEN, action: "ask_again" });
  assert.deepEqual(cancelPayload(TOKEN), { askToken: TOKEN, action: "cancel" });
  assert.deepEqual(answerPayload(TOKEN, "r-a", "q1", "  Yes, 2 boxes "), { askToken: TOKEN, action: "answer", requestId: "r-a", questionId: "q1", text: "Yes, 2 boxes" });
  assert.equal(answerPayload(TOKEN, "r", "q", "x".repeat(900)).text.length, ANSWER_MAX);
});

test("refusals: the price changed reloads and says so", () => {
  assert.deepEqual(askRefusal("estimate_changed"), { message: REQUEST_ERROR_MESSAGES.estimate_changed, reload: true, changed: true });
  assert.equal(askRefusal("ask_closed").reload, true);
  assert.equal(askRefusal("ask_offer_unavailable").reload, true);
  assert.equal(askRefusal("planned_day_closed").reload, false);
  assert.equal(askRefusal("planned_day_closed").message, REQUEST_ERROR_MESSAGES.planned_day_closed);
  assert.equal(askRefusal("who_knows").message, "");
});

test("the chosen screen's plan sentence", () => {
  const chosen = { requestId: "r-c", businessId: "c", businessName: "Company C", businessPhone: "", businessPhoneE164: "", token: "", code: "R-YS86B", status: "confirmed", totalCents: 17500, plannedDate: "2026-12-05", plannedWindow: { from: "10:00", to: "12:00" }, pickup: { date: "2026-12-05", window: "10:00-12:00" }, location: { label: "Bronx", address: "410 E 138th St" } };
  const bring = chosenPlanText(chosen, { handoff: "bring_in", pickupAddress: "" }, "en");
  assert.equal(bring, "You bring it Sat, Dec 5, 10 AM–12 PM to Bronx, 410 E 138th St");
  const collect = chosenPlanText(chosen, { handoff: "collect", pickupAddress: "1500 Grand Concourse, Bronx" }, "en");
  assert.equal(collect, "Company C picks it up Sat, Dec 5, 10 AM–12 PM at 1500 Grand Concourse, Bronx");
  assert.match(chosenPlanText(chosen, { handoff: "collect", pickupAddress: "x" }, "fr"), /^Company C vient le chercher/);
  assert.equal(chosenPlanText({ ...chosen, plannedDate: "" }, { handoff: "bring_in", pickupAddress: "" }, "en"), "");
});

test("every fixed word of the ask page has a French entry", () => {
  const fixed = [
    ...Object.values(OFFER_SORT_LABELS), ...Object.values(OFFER_BADGE_TEXT), ...Object.values(OFFER_LABEL_TEXT),
  ];
  for (const text of fixed) assert.notEqual(translateValue(text, "fr"), text, text);
});

// ---------------------------------------------------------------------------
// docs/REQUEST_FIXES.md (owner, 2026-12-18): a business can refuse one item,
// correct its price with a reason, and ask about one item.
// ---------------------------------------------------------------------------

test("a business that takes some of the items: said plainly, and ranked after a price for everything", () => {
  const glove = { id: "p2", kind: "other", description: "Glove" };
  const v = readAskView(rawView({ offers: [
    offer("a", { totalCents: 5000, declined: [glove], takes: { count: 1, of: 2 } }),
    offer("b", { totalCents: 9000, takes: { count: 2, of: 2 } }),
  ] })) as AskView;
  const [part, whole] = v.offers;
  assert.equal(takesText(part, "en"), "Takes 1 of 2 items. Not: Glove.");
  assert.equal(takesText(part, "fr"), "Prend 1 article sur 2. Ne prend pas : Glove.");
  assert.equal(takesText(whole, "en"), "", "nothing to say when it takes everything");
  assert.equal(leavesOutText(part, "en"), "Company A does not take: Glove. This price is for the rest only.");
  assert.equal(leavesOutText(part, "fr"), "Company A ne prend pas : Glove. Ce prix est pour le reste seulement.");
  assert.equal(leavesOutText(whole, "en"), "");
  // $50 for one item is not a lower price than $90 for both.
  assert.deepEqual(sortOffers(v.offers, "price").map((o) => o.businessId), ["b", "a"]);
  const badges = offerBadges(v.offers);
  assert.equal(badges["r-b"], "lowest");
  assert.notEqual(badges["r-a"], "lowest");
  // An item with no words is named by its kind, in the reader's language.
  assert.equal(notTakenText([{ id: "p1", kind: "barrel", description: "" }], "fr"), "L’entreprise ne peut pas prendre : Baril. Ce prix est pour le reste seulement.");
  assert.equal(notTakenText([], "en"), "");
  // An older server sends none of this: the page still reads.
  const old = readAskView(rawView({ offers: [offer("a")] })) as AskView;
  assert.deepEqual([old.offers[0].declined, old.offers[0].takes, old.offers[0].raises], [[], null, []]);
});

test("a price that went up shows the old price, the new one and why", () => {
  const raises = [
    { fromCents: 7500, toCents: 9000, reason: "typo", text: "", at: "" },
    { fromCents: 8000, toCents: 101500, reason: "more_items", text: "50 boxes, not 1", at: "" },
  ];
  const v = readAskView(rawView({ offers: [offer("a", { totalCents: 101500, raises: [...raises, { fromCents: 0, toCents: 5 }, { fromCents: 9, toCents: 9 }] })] })) as AskView;
  assert.equal(v.offers[0].raises.length, 2, "a row that is no raise is dropped");
  const now = currentRaise(v.offers[0].raises, 101500);
  assert.equal(now?.fromCents, 8000);
  assert.equal(raiseLineText(8000, 101500, "en"), "Price corrected: was $80.00, now $1,015.00.");
  assert.match(raiseLineText(8000, 101500, "fr"), /^Prix corrigé : c’était 80,00\s\$, maintenant 1\s015,00\s\$\.$/u);
  assert.equal(raiseReasonText(now!, "en"), "More items than first counted. 50 boxes, not 1");
  assert.equal(raiseReasonText(now!, "fr"), "Plus d’articles que compté au départ. 50 boxes, not 1");
  assert.equal(raiseReasonText({ reason: "other", text: "Customs fee" }, "en"), "Customs fee");
  assert.equal(raiseReasonText({ reason: "", text: "" }, "en"), "", "an older app sent no reason");
  // Lowered back under the old price: no longer a corrected price.
  assert.equal(currentRaise(v.offers[0].raises, 7500), null);
  assert.equal(currentRaise(v.offers[0].raises, 7800)?.fromCents, 7500);
  assert.equal(currentRaise([], 5000), null);
  assert.equal(currentRaise(v.offers[0].raises, null), null);
});

test("a question about one item is read in the customer's language and knows what it waits for", () => {
  const v = readAskView(rawView({
    pieces: [{ id: "p2", kind: "other", description: "Glove", photoCount: 0, said: "Work gloves" }],
    offers: [offer("a", { questions: [
      { id: "q1", text: "\"Glove\": What is it? Please send a photo.", textFr: "« Glove » : C'est quoi ? Merci d'envoyer une photo.", pieceId: "p2", asks: ["what", "photo", "x"], answer: "", photo: false, answered: false },
      { id: "q2", text: "\"Glove\": Please send a photo.", pieceId: "p2", asks: ["photo"], answer: "", photo: false },
      { id: "q3", text: "How heavy?", answer: "20 kg" },
    ] })],
  })) as AskView;
  const [both, photoOnly, old] = v.offers[0].questions;
  assert.equal(v.pieces[0].said, "Work gloves");
  assert.equal(questionText(both, "fr"), "« Glove » : C'est quoi ? Merci d'envoyer une photo.");
  assert.equal(questionText(both, "en"), "\"Glove\": What is it? Please send a photo.");
  assert.deepEqual(both.asks, ["what", "photo"]);
  assert.equal(questionWantsPhoto(both), true);
  assert.equal(questionWantsWords(both), true);
  // Only a photo was asked: no box to type in.
  assert.equal(questionWantsWords(photoOnly), false);
  assert.equal(questionText(photoOnly, "fr"), "\"Glove\": Please send a photo.", "no French written: the text as it is");
  assert.equal(questionWantsPhoto({ ...both, photo: true }), false);
  // A question from before item questions: words only, answered.
  assert.deepEqual([old.pieceId, old.asks, old.answered, questionWantsWords(old), questionWantsPhoto(old)], ["", [], true, false, false]);
});

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md, e2e fixes 2027-01-02): final prices only, the Laawol code.
test("a handled ask shows each company's final price with no normal price or saving, and the L- code", () => {
  const clarity = { oneTotal: true, normalItemsCents: 14000, savedCents: 1200, forAll: true,
    pieces: [{ id: "p1", cents: 12800, free: false, quoted: true, normalCents: 14000, savedCents: 1200 }] };
  const handling = { priority: "both", ready: true, code: "L-7K3QXA", phase: "result", deadline: "2027-01-04T23:00:00.000Z",
    result: { requestId: "r-a", tag: "both", otherCount: 1 } };
  const handled = view({ handling, offers: [offer("a", { totalCents: 12800, clarity }), offer("b", { totalCents: 14000, clarity })] });
  for (const o of handled.offers) {
    assert.equal(o.clarity?.savedCents, 0);
    assert.equal(o.clarity?.normalItemsCents, null);
    assert.equal(o.clarity?.forAll, false);
    assert.deepEqual(o.clarity?.lines.map((l) => [l.normalCents, l.savedCents]), [[null, 0]]);
  }
  // An ordinary ask keeps its saving.
  assert.equal(view({ offers: [offer("a", { clarity })] }).offers[0].clarity?.savedCents, 1200);
  const chosen = view({ handling: { ...handling, phase: "closed" }, status: "chosen", chosen: { requestId: "r-a", businessName: "Company A", code: "R-ABC12" } });
  assert.equal(chosen.chosen?.code, "L-7K3QXA");
  assert.equal(view({ status: "chosen", chosen: { requestId: "r-a", businessName: "Company A", code: "R-ABC12" } }).chosen?.code, "R-ABC12");
});
