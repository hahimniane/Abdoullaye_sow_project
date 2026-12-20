import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// docs/HIDE_BUSINESS_NAMES.md on the website: the admin switch, the form that knows no company, what it sends, the
// screens after Send, and Laawol's list of requests nobody answered.

import { businessNameSwitchWords, businessNamesHiddenIn, barrelPricesHiddenIn } from "./barrel-price-switch.ts";
import { translateValue } from "./french-dom.ts";
import { answeredText, askingText, deadlinesText, leftOutText, offerBadges, offerName, readAskView, sortOffers } from "./package-ask.ts";
import { openToShortText, openToText } from "./package-ask-console.ts";
import { anyCompany, askAllHeading, askAllPayload, askAllText, readAskSent, sentPricesText } from "./package-ask-form.ts";
import { addCar, buildCatalog, compareRows, emptySendDraft, type BasketLine, type SendDraft } from "./package-compare.ts";
import { restoreDraft, type LoadedDraft } from "./package-draft-store.ts";
import { photoReminderFor } from "./package-photo-reminder.ts";
import { progressOf, progressPath } from "./package-progress.ts";
import { loadPackageOptions, type PackageOptionsAnswer } from "./package-request-options.ts";
import { REQUEST_ERROR_MESSAGES, REQUEST_ERROR_STEP, type RequestOption } from "./package-requests.ts";
import { NOBODY_ANSWERED_MS, someoneAnswered, unansweredAsks } from "./waiting-requests.ts";

const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };
/** A row of the server's nameless answer (functions/hidden_businesses.js mergedOptions). */
const row = (extra: Partial<RequestOption> = {}): RequestOption => ({
  businessId: "",
  businessName: "",
  businessPhone: "",
  profileImageUrl: "",
  slug: "",
  country: { id: "gn", name: "Guinea" },
  barrelPriceCents: null,
  takesBarrels: true,
  takesCars: false,
  cardBarrelBooking: false,
  area: { city: "", state: "" },
  bringIn: { available: true, locations: [] },
  collect: { available: false, areas: "" },
  timeZone: "America/New_York",
  routes: {
    sea: {
      items: [{ id: "electronics|tv", categoryId: "electronics", label: "TV", priceCents: null as unknown as number, includedLb: 0 }],
      perLbCents: {},
      boxPricesCents: {},
      weightCategories: ["clothing"],
    },
    air: null,
  },
  departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
  shipsBySea: true,
  shipsByAir: false,
  rating: null,
  reviewCount: 0,
  coversLoss: false,
  pickupPricing: null,
  ...extra,
});
const LINES: BasketLine[] = [
  { key: "tv", type: "item", catalogKey: "electronics|tv", label: "TV", categoryId: "electronics", quantity: 2 },
  { key: "b", type: "barrel", quantity: 1 },
  { key: "o", type: "other", kind: "other", description: "Generator", photos: [{ key: "p", path: "packageRequestPhotos/all/u/1.jpg", previewUrl: "", status: "ready" }] },
];
const draft = (extra: Partial<SendDraft> = {}): SendDraft => ({
  ...emptySendDraft({ name: "Fatou", phone: "+16465550100" }),
  countryId: "gn",
  lines: LINES,
  handoff: "bring_in",
  receiverName: "Mariama",
  receiverPhone: "+224620000000",
  ...extra,
});
const EXTRA = { lang: "fr" as const, idempotencyKey: "web-key-123456" };

test("the switch is its own, off when missing, and speaks both languages", () => {
  for (const data of [undefined, null, {}, { businessNamesHidden: "true" }, { barrelPricesHidden: true }]) assert.equal(businessNamesHiddenIn(data), false);
  assert.equal(businessNamesHiddenIn({ businessNamesHidden: true }), true);
  assert.equal(barrelPricesHiddenIn({ businessNamesHidden: true }), false);
  assert.equal(businessNameSwitchWords(false).button, "Hide company names");
  assert.equal(businessNameSwitchWords(true).button, "Show company names");
  for (const words of [businessNameSwitchWords(false), businessNameSwitchWords(true)]) {
    for (const text of [words.state, words.button, words.done]) assert.notEqual(translateValue(text, "fr"), text, text);
    assert.notEqual(words.confirm, words.confirmFr);
  }
});

test("every options request says this page can do without names", async () => {
  const asked: Record<string, unknown>[] = [];
  await loadPackageOptions("names-test", async (data) => {
    asked.push(data);
    return { business: null, options: [] } as unknown as PackageOptionsAnswer;
  });
  assert.equal(asked[0].hidesBusinessNames, true);
});

test("the nameless rows still say what can be sent, with no price", () => {
  const catalog = buildCatalog([row()], "sea");
  assert.deepEqual(catalog.items.map((item) => item.key), ["electronics|tv"]);
  assert.deepEqual(catalog.categories, ["clothing"]);
  assert.equal(catalog.barrel, true);
});

test("one basket and no company is sent", () => {
  const payload = askAllPayload(draft(), [row()], EXTRA) as unknown as Record<string, unknown>;
  assert.equal(payload.ask, true);
  assert.equal(payload.askAll, true);
  for (const key of ["businessIds", "piecesByBusiness", "pickup", "photoLater"]) assert.equal(key in payload, false, key);
  assert.equal(payload.photoBusinessId, "all");
  assert.deepEqual(payload.pieces, [
    { priceItemId: "electronics|tv", quantity: 2, label: "TV" },
    { kind: "barrel" },
    { kind: "other", description: "Generator", photoPaths: ["packageRequestPhotos/all/u/1.jpg"] },
  ]);
  const collect = askAllPayload(draft({ handoff: "collect", pickupAddress: " 1 Main St " }), [row()], { ...EXTRA, photoLater: true });
  assert.deepEqual(collect.pickup, { address: "1 Main St" });
  assert.equal(collect.photoLater, true);
});

test("several rows read as one: an item of one hand-off and a car of another are both kept", () => {
  const collectRow = row({ bringIn: { available: false, locations: [] }, collect: { available: true, areas: "" }, routes: { sea: null, air: null } });
  const cars = row({ carsOnly: true, takesCars: true, takesBarrels: false, routes: { sea: null, air: null } });
  const lines = addCar(LINES);
  const pieces = askAllPayload(draft({ lines }), [collectRow, cars, row()], EXTRA).pieces;
  assert.equal(pieces[0].priceItemId, "electronics|tv");
  assert.equal(pieces.filter((piece) => piece.kind === "car").length, 1);
  assert.equal(anyCompany([], "sea"), null);
  // Never a car by air, whatever a row says.
  assert.equal(anyCompany([row({ takesCars: true })], "air")?.takesCars, false);
});

test("a box or other thing with no photo is still reminded once", () => {
  const bare: BasketLine[] = [{ key: "o", type: "other", kind: "other", description: "Generator", photos: [] }, ...LINES.slice(0, 2)];
  const any = anyCompany([row()], "sea") as RequestOption;
  assert.deepEqual(photoReminderFor(bare, [any], "sea", false).map((line) => line.key), ["o"]);
  assert.equal(photoReminderFor(bare, [any], "sea", true).length, 0);
});

test("the form has four steps, the same total on each", () => {
  assert.deepEqual(progressPath({ viaBusiness: false, namesHidden: true }), ["where", "items", "handoff", "people"]);
  assert.deepEqual(progressOf("people", { viaBusiness: false, namesHidden: true }), { index: 4, total: 4, fraction: 1 });
  // A company's own link, and the switch off, are as today.
  assert.equal(progressPath({ viaBusiness: true, namesHidden: true }).length, 5);
  assert.equal(progressPath({ viaBusiness: false }).length, 6);
});

test("a hand-off nobody offers is caught before the last step", () => {
  const want = { countryId: "gn", mode: "sea" as const, lines: LINES, quotes: [] };
  assert.equal(compareRows([row()], { ...want, handoff: "bring_in" }).length, 1);
  assert.equal(compareRows([row()], { ...want, handoff: "collect" }).length, 0);
});

test("a kept form comes back without a company or a day, on a step that exists", () => {
  const loaded = (step: LoadedDraft["step"], extra: Partial<SendDraft> = {}): LoadedDraft =>
    ({ draft: draft({ businessId: "a", locationId: "l1", plannedDate: "2026-12-30", plannedWindow: "10:00-12:00", ...extra }), step, hadPhotos: false }) as LoadedDraft;
  const ctx = { options: [row()], onlyBusinessId: "", sender: {}, nowMs: Date.UTC(2026, 11, 20), namesHidden: true };
  for (const step of ["compare", "when", "people"] as const) {
    const back = restoreDraft(loaded(step), ctx);
    assert.equal(back.step, "people", step);
    assert.deepEqual([back.draft.businessId, back.draft.locationId, back.draft.plannedDate], ["", "", ""]);
    assert.deepEqual(restoreDraft({ ...loaded(back.step), draft: back.draft }, ctx), back, "idempotent");
  }
  assert.equal(restoreDraft(loaded("items"), ctx).step, "items");
  assert.equal(restoreDraft(loaded("people", { handoff: "" }), ctx).step, "handoff");
  assert.equal(restoreDraft(loaded("people", { lines: [] }), ctx).step, "items");
  // Collect comes straight back: there is no fee to fetch again.
  assert.equal(restoreDraft(loaded("people", { handoff: "collect", pickupAddress: "1 Main St, Bronx, NY 10451" }), ctx).step, "people");
});

const TOKEN = "t".repeat(43);

test("after Send: no count, no names, no promise of a time", () => {
  const sent = readAskSent({ ask: true, askId: "a1", token: TOKEN, namesHidden: true, pricedCount: 2, lowestCents: 17500, skipped: [] });
  assert.ok(sent);
  assert.equal(sent.namesHidden, true);
  for (const lang of ["en", "fr"] as const) {
    assert.doesNotMatch(sentPricesText(sent, lang).replace(/175/, "").replace(/[.,]00/, ""), /\d/);
    assert.match(sentPricesText(sent, lang), /175/);
    for (const text of [askAllText(lang), askAllHeading(lang), askingText(lang), sentPricesText({ ...sent, pricedCount: 0, lowestCents: null }, lang)]) assert.doesNotMatch(text, /\d/);
  }
  assert.equal(askAllText("en"), "Laawol sends your request to approved shipping companies. They answer with a price. You see their name with their price.");
  assert.equal(sentPricesText({ pricedCount: 2, lowestCents: 17500 }, "en"), "2 have a price · lowest $175.00", "as today");
});

const offer = (id: string, extra: Record<string, unknown> = {}) => ({ requestId: id, businessId: id, businessName: `Company ${id}`, state: "priced", totalCents: 5000, version: 1, choosable: true, ...extra });
const view = (offers: unknown[], extra: Record<string, unknown> = {}) =>
  readAskView({ token: TOKEN, status: "open", namesHidden: true, pricedCount: offers.length, offers, ...extra });

test("the price page: asking, then who answered, never how many", () => {
  const none = view([], { pricedCount: 0 });
  assert.ok(none);
  assert.equal(none.count, 0);
  assert.equal(answeredText(none, "en"), "We are asking for your prices. You will get a WhatsApp message as soon as one arrives.");
  assert.match(answeredText(none, "fr"), /^Nous demandons vos prix\./);
  const some = view([offer("a"), offer("b")]);
  assert.ok(some);
  for (const lang of ["en", "fr"] as const) assert.doesNotMatch(answeredText(some, lang), /\d/);
  assert.equal(answeredText({ answeredCount: 2 }, "en"), "2 businesses have answered", "as today");
});

test("a company that only asked has no name", () => {
  const asked = view([offer("x", { anonymous: true, businessId: "", businessName: "", state: "waiting", totalCents: null, choosable: false, questions: [{ id: "q1", text: "What is it?" }] })], { pricedCount: 0 });
  assert.ok(asked);
  assert.equal(offerName(asked.offers[0], "en"), "A company");
  assert.equal(offerName(asked.offers[0], "fr"), "Une entreprise");
  assert.equal(asked.offers[0].questions.length, 1);
  assert.equal(offerName({ businessName: "Company A" }, "fr"), "Company A");
});

test("a price for part of it says so, and never counts as the lowest", () => {
  const read = view([offer("a", { totalCents: 1000, leftOut: "cars" }), offer("b", { totalCents: 9000 })]);
  assert.ok(read);
  assert.deepEqual(sortOffers(read.offers, "price").map((o) => o.requestId), ["b", "a"]);
  assert.equal(offerBadges(read.offers).b, "lowest");
  assert.notEqual(offerBadges(read.offers).a, "lowest");
  assert.equal(leftOutText(read.offers[0], "en"), "This price is for the packages only, not the car.");
  assert.notEqual(leftOutText({ leftOut: "packages" }, "fr"), leftOutText({ leftOut: "packages" }, "en"));
  assert.equal(leftOutText(read.offers[1], "en"), "");
});

test("a company asked alone does not read \"1 businesses\"", () => {
  const one = { ask: { count: 1 } };
  assert.equal(openToText(one, "en"), "Price request");
  assert.equal(openToShortText(one, "fr"), "Demande de prix");
  assert.equal(openToText({ ask: { count: 4 } }, "en"), "Open to 4 businesses");
});

test("Laawol's list: one line per request nobody answered in an hour", () => {
  const now = Date.UTC(2026, 11, 20, 15);
  const child = (id: string, extra: Record<string, unknown> = {}, ask: Record<string, unknown> = {}) => ({
    id, code: `R-${id}`, askId: "ask1", status: "new", businessName: `Company ${id}`, businessId: id, shipMode: "air",
    destinationCountryId: "gn", destinationCountryName: "Guinea", pieces: [], createdAtMs: now - NOBODY_ANSWERED_MS,
    ask: { namesHidden: true, state: "open", ...ask }, ...extra,
  });
  const [line, ...rest] = unansweredAsks([child("B"), child("A")], now, "en");
  assert.equal(rest.length, 0);
  assert.deepEqual([line.code, line.country.id, line.air, line.businesses.map((b) => b.name)], ["R-A", "gn", true, ["Company A", "Company B"]]);
  assert.deepEqual(unansweredAsks([child("A", { createdAtMs: now - NOBODY_ANSWERED_MS + 1 })], now, "en"), []);
  assert.deepEqual(unansweredAsks([child("A", {}, { namesHidden: false })], now, "en"), [], "an ask that names companies is as today");
  assert.deepEqual(unansweredAsks([child("A", {}, { state: "declined" })], now, "en"), []);
  assert.equal(someoneAnswered([child("A"), child("B", { estimate: { totalCents: 5000 } })]), true);
  assert.equal(someoneAnswered([child("A")]), false);
});

test("nobody can take it goes back to the first screen, with words in both languages", () => {
  assert.equal(REQUEST_ERROR_STEP.ask_nobody, "where");
  const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../components/package-ask-page.tsx", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../components/admin-console.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");
  const waiting = readFileSync(new URL("../components/business/waiting-requests.tsx", import.meta.url), "utf8");
  assert.notEqual(translateValue(REQUEST_ERROR_MESSAGES.ask_nobody, "fr"), REQUEST_ERROR_MESSAGES.ask_nobody);
  for (const [source, texts] of [
    [form, [
      "The pickup fee depends on the address. You see it with your price.",
      "Add each thing you will hand over. You see the prices after you send.",
      "No company takes it that way. Choose the other way, or go back and change the items.",
      "No company picks up at that address. Try another address, or bring it in.",
    ]],
    [form, ["Choose the companies", "Have an account? Sign in to choose the companies."]],
    [page, ["Sends the same request again. Nothing to retype."]],
    [admin, [
      "What customers see before they send",
      "When hidden, guests do not choose a company. Their request goes to every company that can take it, and they see the ones that send a price. Customers signed in to an account still see the companies and choose.",
      "Company names",
    ]],
    [waiting, ["Nobody answered", "No company sent a price after 1 hour. Call them."]],
  ] as const) {
    for (const text of texts) {
      assert.ok(source.includes(text), text);
      assert.notEqual(translateValue(text, "fr"), text, text);
    }
  }
});

test("with the names hidden nothing promises when an answer comes", () => {
  const at = Date.UTC(2026, 11, 21, 15);
  assert.equal(deadlinesText({ namesHidden: true, pricedCount: 0 }, at, at + 864e5, "en"), "");
  const priced = deadlinesText({ namesHidden: true, pricedCount: 1 }, at, at + 864e5, "en");
  assert.match(priced, /^You can choose until /);
  assert.doesNotMatch(deadlinesText({ namesHidden: true, pricedCount: 1 }, at, at + 864e5, "fr"), /\.\./);
  assert.doesNotMatch(priced, /answer by/);
  assert.match(deadlinesText({ pricedCount: 0 }, at, at + 864e5, "en"), /^Businesses answer by .* You can choose until /);
});
