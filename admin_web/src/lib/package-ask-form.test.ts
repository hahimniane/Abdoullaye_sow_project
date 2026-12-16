import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  allTicked,
  askErrorStep,
  askHeading,
  askModeApplies,
  askPayload,
  askSendLabel,
  askedNames,
  askedPlaces,
  soleBusinessId,
  compareButton,
  effectiveTicks,
  namesText,
  readAskSent,
  selectAllIds,
  selectedCountText,
  sentHeading,
  sentPricesText,
  skippedNames,
  tickedRows,
  toggleAllTicks,
  toggleTick,
} from "./package-ask-form.ts";
import { compareRows, emptySendDraft, visibleRows, type BasketLine, type CompareRow } from "./package-compare.ts";
import { REQUEST_ERROR_MESSAGES, type RequestOption } from "./package-requests.ts";

const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };

function option(id: string, name: string, extra: Partial<RequestOption> = {}): RequestOption {
  return {
    businessId: id,
    businessName: name,
    businessPhone: "+16465550199",
    profileImageUrl: "",
    slug: id,
    country: { id: "guinea", name: "Guinea" },
    barrelPriceCents: 15000,
    cardBarrelBooking: false,
    bringIn: { available: true, locations: [{ id: "bronx", label: "Bronx", address: "410 E 138th St", hours: null }] },
    collect: { available: true, areas: "Bronx" },
    timeZone: "America/New_York",
    routes: { sea: null, air: null },
    departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
    shipsByAir: false,
    rating: null,
    reviewCount: 0,
    coversLoss: false,
    pickupPricing: null,
    ...extra,
  };
}

const OPTIONS = [
  option("a", "Company A"),
  option("b", "Company B", { ask: { answerRate: 0.9, slow: false } }),
  option("c", "Company C", { ask: { answerRate: 0.4, slow: true } }),
  option("d", "Company D"),
];

const LINES: BasketLine[] = [{ type: "barrel", key: "k1", quantity: 1 } as BasketLine];

function rows(handoff: "bring_in" | "collect" = "bring_in", quotes: Parameters<typeof compareRows>[1]["quotes"] = []): CompareRow[] {
  return compareRows(OPTIONS, { countryId: "guinea", mode: "sea", lines: LINES, handoff, quotes });
}

test("the tick boxes show only with the gate on, off a business's own link, with two businesses or more", () => {
  const all = rows();
  assert.equal(askModeApplies({ askEnabled: true, viaBusiness: false, rows: all }), true);
  assert.equal(askModeApplies({ askEnabled: false, viaBusiness: false, rows: all }), false);
  assert.equal(askModeApplies({ askEnabled: true, viaBusiness: true, rows: all }), false);
  assert.equal(askModeApplies({ askEnabled: true, viaBusiness: false, rows: all.slice(0, 1) }), false);
  // A blocked row cannot be ticked: one open row left is today's radio list.
  const blocked = rows("collect", [
    { businessId: "a", available: false, priced: false, feeCents: null, distanceMiles: null, borough: "", reason: "" },
    { businessId: "b", available: false, priced: false, feeCents: null, distanceMiles: null, borough: "", reason: "" },
    { businessId: "c", available: false, priced: false, feeCents: null, distanceMiles: null, borough: "", reason: "" },
  ]);
  assert.equal(askModeApplies({ askEnabled: true, viaBusiness: false, rows: blocked }), false);
});

test("rows carry the slow flag and the answer rate", () => {
  const byId = Object.fromEntries(rows().map((r) => [r.businessId, r]));
  assert.equal(byId.c.slow, true);
  assert.equal(byId.a.slow, false);
  assert.equal(byId.b.answerRate, 0.9);
  assert.equal(byId.a.answerRate, null);
});

test("a slow business sorts after every other one in Best match, and only there", () => {
  const best = visibleRows(rows(), "best", { picksUp: false, coversLoss: false, rated: false }).shown.map((r) => r.businessId);
  assert.equal(best[best.length - 1], "c");
});

test("Select all ticks every open, non-slow business; the default is Select all", () => {
  const all = rows();
  assert.deepEqual(selectAllIds(all).sort(), ["a", "b", "d"]);
  assert.deepEqual(effectiveTicks(all, null).sort(), ["a", "b", "d"]);
  assert.equal(allTicked(all, null), true);
});

test("when every business is slow Select all still ticks them", () => {
  const slow = compareRows(
    [option("x", "X", { ask: { answerRate: null, slow: true } }), option("y", "Y", { ask: { answerRate: null, slow: true } })],
    { countryId: "guinea", mode: "sea", lines: LINES, handoff: "bring_in", quotes: [] },
  );
  assert.deepEqual(selectAllIds(slow).sort(), ["x", "y"]);
});

test("a tick toggles one business; the slow one can still be ticked", () => {
  const all = rows();
  const withC = toggleTick(all, null, "c");
  assert.deepEqual(effectiveTicks(all, withC).sort(), ["a", "b", "c", "d"]);
  const withoutA = toggleTick(all, withC, "a");
  assert.deepEqual(effectiveTicks(all, withoutA).sort(), ["b", "c", "d"]);
  assert.equal(allTicked(all, withoutA), false);
});

test("the Select all box clears every tick when everything it ticks is ticked, and ticks them again", () => {
  const all = rows();
  const cleared = toggleAllTicks(all, null);
  assert.deepEqual(effectiveTicks(all, cleared), []);
  assert.deepEqual(effectiveTicks(all, toggleAllTicks(all, cleared)).sort(), ["a", "b", "d"]);
});

test("the ticks start over when the list of businesses changes", () => {
  const all = rows();
  const mine = toggleTick(all, null, "a");
  assert.deepEqual(effectiveTicks(all, mine).sort(), ["b", "d"]);
  const fewer = all.filter((r) => r.businessId !== "d");
  assert.deepEqual(effectiveTicks(fewer, mine).sort(), ["a", "b"]);
});

test("a blocked row is never ticked", () => {
  const blocked = rows("collect", [{ businessId: "a", available: false, priced: false, feeCents: null, distanceMiles: null, borough: "", reason: "" }]);
  assert.ok(!effectiveTicks(blocked, null).includes("a"));
  assert.ok(!tickedRows(blocked, ["a", "b"]).some((r) => r.businessId === "a"));
});

test("the count text, in both languages", () => {
  assert.equal(selectedCountText(2, "en"), "2 selected");
  assert.equal(selectedCountText(1, "fr"), "1 sélectionnée");
  assert.equal(selectedCountText(3, "fr"), "3 sélectionnées");
  // Never "of N": nobody learns how many businesses there are.
  for (const lang of ["en", "fr"] as const) assert.doesNotMatch(selectedCountText(3, lang), /\b(of|sur)\b/);
});

test("the compare button follows contract 8.1", () => {
  const all = rows();
  const priced = (name: string) => ({ businessName: name, allPriced: true, totalCents: 18800, pricedCents: 18800, piecesToQuote: 0, pickupToQuote: false, weighsAtCounter: false });
  const quote = (name: string) => ({ businessName: name, allPriced: false, totalCents: null, pricedCents: 0, piecesToQuote: 1, pickupToQuote: false, weighsAtCounter: false });
  assert.deepEqual([compareButton([], 4, "en").action, compareButton([], 4, "en").label], ["none", "Select a business first"]);
  const one = compareButton([priced("Company B")], 4, "en");
  assert.deepEqual([one.action, one.label], ["single", "Continue with Company B"]);
  assert.match(one.helper, /already has a price for this: \$188\.00/);
  const quoted = compareButton([quote("Company C")], 4, "en");
  assert.deepEqual([quoted.action, quoted.label], ["single", "Ask Company C for its price"]);
  assert.equal(compareButton(all.slice(0, 4), 4, "en").label, "Ask these businesses for their price");
  assert.equal(compareButton(all.slice(0, 3), 4, "en").label, "Ask the selected businesses for their price");
  assert.equal(compareButton(all.slice(0, 3), 4, "en").action, "ask");
  assert.equal(compareButton(all.slice(0, 4), 4, "fr").label, "Demander leur prix à ces entreprises");
  assert.equal(compareButton(all.slice(0, 2), 4, "fr").label, "Demander leur prix aux entreprises choisies");
  // No number of businesses in any button or helper, in either language.
  for (const lang of ["en", "fr"] as const) {
    for (const n of [0, 2, 3, 4]) {
      const b = compareButton(all.slice(0, n), 4, lang);
      assert.doesNotMatch(`${b.label} ${b.helper}`, /\d/);
    }
  }
  assert.equal(compareButton([quote("Company C")], 4, "fr").label, "Demander son prix à Company C");
  assert.equal(compareButton([], 4, "fr").label, "Choisissez d’abord une entreprise");
});

test("ask labels and names, in both languages", () => {
  assert.equal(askSendLabel("en"), "Send my request");
  assert.equal(askSendLabel("fr"), "Envoyer ma demande");
  assert.equal(askHeading("en"), "Ask these businesses");
  assert.equal(askHeading("fr"), "Demander à ces entreprises");
  assert.equal(sentHeading("en"), "Request sent");
  assert.equal(sentHeading("fr"), "Demande envoyée");
  assert.equal(namesText(["Company A", "Company B", "Company C"], "en"), "Company A, Company B and Company C");
  assert.equal(namesText(["A", "B"], "fr"), "A et B");
  assert.equal(namesText(["A"], "en"), "A");
});

test("the ask payload: a basket per business, no day or time, the address only for a pickup", () => {
  const draft = { ...emptySendDraft({ name: " Aminata ", phone: "+1 718 555 0199" }), countryId: "guinea", lines: LINES, handoff: "bring_in" as const, receiverName: "Mamadou", receiverPhone: "+224 620 00 00 01" };
  const ticked = rows().filter((r) => ["b", "a"].includes(r.businessId));
  const payload = askPayload(draft, ticked, { lang: "en", idempotencyKey: "web-key", photoBusinessId: "b" });
  assert.equal(payload.ask, true);
  assert.deepEqual(payload.businessIds, ticked.map((r) => r.businessId));
  assert.deepEqual(Object.keys(payload.piecesByBusiness).sort(), ["a", "b"]);
  assert.deepEqual(payload.piecesByBusiness.a, [{ kind: "barrel" }]);
  assert.equal(payload.photoBusinessId, "b");
  assert.equal("photoLater" in payload, false, "only when the customer chose it");
  const later = askPayload(draft, ticked, { lang: "en", idempotencyKey: "web-key", photoLater: true });
  assert.equal(later.photoLater, true);
  assert.equal(payload.channel, "web");
  assert.equal(payload.idempotencyKey, "web-key");
  assert.deepEqual(payload.sender, { name: "Aminata", phoneE164: "+17185550199" });
  for (const key of ["pickup", "plannedDate", "plannedWindow", "locationId", "businessId", "foundVia"]) {
    assert.equal(key in payload, false, key);
  }
  const collect = askPayload({ ...draft, handoff: "collect", pickupAddress: " 1500 Grand Concourse, Bronx " }, ticked, { lang: "fr", idempotencyKey: "k" });
  assert.deepEqual(collect.pickup, { address: "1500 Grand Concourse, Bronx" });
  assert.equal(collect.language, "fr");
  // Without a named photo folder the first ticked business's is used.
  assert.equal(collect.photoBusinessId, ticked[0].businessId);
});

test("an ask answer is read defensively", () => {
  const token = "t".repeat(43);
  assert.equal(readAskSent({ success: true, token }), null, "a single request's answer is not an ask");
  assert.equal(readAskSent({ ask: true, token: "short" }), null);
  const sent = readAskSent({ ask: true, askId: "x", token, count: 4, pricedCount: 2, lowestCents: 18800, answerByMs: 5, endsAtMs: 9, skipped: [{ businessId: "c", reason: "x" }, {}], replayed: true });
  assert.deepEqual([sent?.count, sent?.pricedCount, sent?.lowestCents, sent?.skipped.length, sent?.replayed], [4, 2, 18800, 1, true]);
  const bare = readAskSent({ ask: true, token });
  assert.deepEqual([bare?.count, bare?.lowestCents, bare?.skipped], [0, null, []]);
});

test("who was asked and who was skipped", () => {
  const ticked = rows().slice(0, 3);
  const sent = { skipped: [{ businessId: ticked[1].businessId, reason: "x" }] };
  assert.deepEqual(askedNames(ticked, sent), [ticked[0].businessName, ticked[2].businessName]);
  assert.deepEqual(skippedNames(ticked, sent), [ticked[1].businessName]);
});

test("the prices so far line", () => {
  assert.equal(sentPricesText({ pricedCount: 0, lowestCents: null }, "en"), "No price yet");
  assert.equal(sentPricesText({ pricedCount: 2, lowestCents: 18800 }, "en"), "2 have a price · lowest $188.00");
  assert.equal(sentPricesText({ pricedCount: 1, lowestCents: null }, "en"), "1 has a price");
  assert.match(sentPricesText({ pricedCount: 2, lowestCents: 18800 }, "fr"), /^2 ont un prix · le plus bas /);
  assert.doesNotMatch(sentPricesText({ pricedCount: 2, lowestCents: 18800 }, "en"), /\bof\b/);
});

test("a refusal sends the customer back to its step; a day or time field has no step in an ask", () => {
  const field = (reason: string) => ({ window_invalid: "when", sender_phone_invalid: "people", pieces_required: "items" } as Record<string, string>)[reason];
  assert.equal(askErrorStep(["ask_too_few"], field), "compare");
  assert.equal(askErrorStep(["ask_open"], field), "people");
  assert.equal(askErrorStep(["window_invalid"], field), "people");
  assert.equal(askErrorStep(["pieces_required"], field), "items");
  assert.equal(askErrorStep(["rate_limited"], field), undefined);
});

test("every new refusal code has an English sentence and a French one", () => {
  const codes = ["ask_unavailable", "ask_too_few", "ask_too_many", "ask_open", "ask_not_found", "ask_closed", "ask_offer_unavailable", "ask_switch_closed", "ask_paid", "ask_answer_late", "ask_price_higher", "ask_no_contact", "ask_question_limit", "question_required", "ask_not_chosen"];
  for (const code of codes) {
    const message = REQUEST_ERROR_MESSAGES[code];
    assert.ok(message, code);
    assert.notEqual(translateValue(message, "fr"), message, `${code} needs a French entry`);
  }
});

test("Select all ticks only what is on screen until the list is expanded", () => {
  const all = rows();
  const visible = all.slice(0, 2).map((r) => r.businessId);
  const open = selectAllIds(all.filter((r) => !r.blocked));
  assert.ok(open.length > visible.length);
  assert.deepEqual(selectAllIds(all, visible).sort(), visible.filter((id) => open.includes(id)).sort());
  assert.deepEqual(effectiveTicks(all, null, visible).sort(), selectAllIds(all, visible).sort());
  // Clearing and re-selecting stays inside the scope.
  const cleared = toggleAllTicks(all, null, visible);
  assert.deepEqual(effectiveTicks(all, cleared, visible), []);
  assert.deepEqual(effectiveTicks(all, toggleAllTicks(all, cleared, visible), visible).sort(), selectAllIds(all, visible).sort());
  assert.equal(allTicked(all, null, visible), true);
  // Expanded (no scope): everything again.
  assert.deepEqual(selectAllIds(all, null).sort(), open.sort());
});

test("the businesses asked come with where they are, never a count", () => {
  const ticked = [
    { businessId: "a", businessName: "Atlantic", option: { area: { city: "Bronx", state: "NY" } } },
    { businessId: "b", businessName: "Cedar", option: { area: { city: "Dallas", state: "TX" } } },
    { businessId: "c", businessName: "Delta", option: { area: null } },
  ];
  const places = askedPlaces(ticked, { skipped: [{ businessId: "b", reason: "x" }] } as never);
  assert.deepEqual(places, [{ name: "Atlantic", area: "Bronx, NY" }, { name: "Delta", area: "" }]);
});

test("the only business that can take it is chosen already, blocked rows aside", () => {
  assert.equal(soleBusinessId([{ businessId: "a", blocked: false }]), "a");
  assert.equal(soleBusinessId([{ businessId: "a", blocked: true }, { businessId: "b", blocked: false }]), "b");
  assert.equal(soleBusinessId([{ businessId: "a", blocked: false }, { businessId: "b", blocked: false }]), "");
  assert.equal(soleBusinessId([{ businessId: "a", blocked: true }]), "");
  assert.equal(soleBusinessId([]), "");
});
