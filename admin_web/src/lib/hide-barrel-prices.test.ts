import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// docs/HIDE_BARREL_PRICES.md on the website: the admin switch, the form with a barrel whose price is hidden, what it
// sends, and the screen after Send.

import { barrelPricesHiddenIn, barrelPriceSwitchWords } from "./barrel-price-switch.ts";
import { translateValue } from "./french-dom.ts";
import { buildCatalog, compareRows, priceBreakdown, sentView, emptySendDraft, submitPayload, totalText, type BasketLine, type SendDraft } from "./package-compare.ts";
import { loadPackageOptions, type PackageOptionsAnswer } from "./package-request-options.ts";
import { barrelPriceHidden, optionTakesBarrels, type RequestOption } from "./package-requests.ts";

const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };
const option = (extra: Partial<RequestOption>): RequestOption => ({
  businessId: "a",
  businessName: "Company A",
  businessPhone: "",
  profileImageUrl: "",
  slug: "a",
  country: { id: "gn", name: "Guinea" },
  barrelPriceCents: 15000,
  takesBarrels: true,
  cardBarrelBooking: true,
  bringIn: { available: true, locations: [{ id: "bronx", label: "Bronx", address: "1 Main St", hours: null }] },
  collect: { available: false, areas: "" },
  timeZone: "America/New_York",
  routes: { sea: null, air: null },
  departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
  shipsByAir: false,
  rating: null,
  reviewCount: 0,
  coversLoss: false,
  pickupPricing: null,
  ...extra,
});
const SHOWN = option({});
const HIDDEN = option({ barrelPriceCents: null });
const BARRELS: BasketLine[] = [{ key: "b", type: "barrel", quantity: 2 }];
const draft = (): SendDraft => ({ ...emptySendDraft(), countryId: "gn", shipMode: "sea", lines: BARRELS, handoff: "bring_in", businessId: "a", locationId: "bronx" });
const rowsOf = (options: RequestOption[]) => compareRows(options, { countryId: "gn", mode: "sea", lines: BARRELS, handoff: "bring_in", quotes: [] });
const send = (chosen: RequestOption) => submitPayload(draft(), chosen, { lang: "en", idempotencyKey: "web-key-123456", viaBusiness: true });

test("the switch is off when missing or anything but true", () => {
  for (const data of [undefined, null, {}, { barrelPricesHidden: "true" }, { barrelPricesHidden: 1 }]) assert.equal(barrelPricesHiddenIn(data), false);
  assert.equal(barrelPricesHiddenIn({ barrelPricesHidden: true }), true);
});

test("the one button always says the other state, in both languages", () => {
  const shown = barrelPriceSwitchWords(false);
  const hidden = barrelPriceSwitchWords(true);
  assert.equal(shown.button, "Hide barrel prices");
  assert.equal(hidden.button, "Show barrel prices");
  for (const words of [shown, hidden]) {
    for (const text of [words.state, words.button, words.done]) assert.notEqual(translateValue(text, "fr"), text, text);
    assert.notEqual(words.confirm, words.confirmFr);
  }
});

test("the Barrel button follows takesBarrels, and the price on an older server", () => {
  assert.equal(optionTakesBarrels(HIDDEN), true);
  assert.equal(optionTakesBarrels({ barrelPriceCents: 15000 }), true);
  assert.equal(optionTakesBarrels({ barrelPriceCents: null }), false);
  assert.equal(optionTakesBarrels({ barrelPriceCents: null, takesBarrels: false }), false);
  assert.equal(barrelPriceHidden(HIDDEN), true);
  assert.equal(barrelPriceHidden(SHOWN), false);
  assert.equal(barrelPriceHidden({ barrelPriceCents: null }), false, "no price is not a hidden price");
  assert.equal(buildCatalog([HIDDEN], "sea").barrel, true);
  assert.equal(buildCatalog([HIDDEN], "air").barrel, false);
});

test("a hidden barrel shows no amount and no total; a shown one is as today", () => {
  const [shown] = rowsOf([SHOWN]);
  assert.equal(shown.totalCents, 30000);
  const [hidden] = rowsOf([HIDDEN]);
  for (const lang of ["en", "fr"] as const) {
    assert.match(totalText(shown, lang), /300/);
    assert.equal(totalText(hidden, lang), "");
    const { priced, waiting } = priceBreakdown(hidden, lang);
    assert.doesNotMatch(`${priced} ${waiting}`, /\$/);
    assert.notEqual(waiting, "");
  }
});

test("every options request says this page can do without the price", async () => {
  const asked: Record<string, unknown>[] = [];
  const fetcher = async (data: Record<string, unknown>) => {
    asked.push(data);
    return { business: null, options: [] } as unknown as PackageOptionsAnswer;
  };
  await loadPackageOptions("", fetcher);
  await loadPackageOptions("company-a", fetcher);
  assert.equal(asked[0].hidesBarrelPrice, true);
  assert.equal(asked[1].hidesBarrelPrice, true);
  assert.equal(asked[1].slug, "company-a");
});

test("a submission says when the price was not shown, and never sends a price", () => {
  assert.equal("barrelPriceUnseen" in send(SHOWN), false);
  const hidden = send(HIDDEN) as Record<string, unknown>;
  assert.equal(hidden.barrelPriceUnseen, true);
  assert.deepEqual(hidden.pieces, [{ kind: "barrel" }, { kind: "barrel" }]);
});

test("the price that comes back with Send is shown, and waits for the customer's yes", () => {
  const base = { handoff: "bring_in" as const, businessName: "Company A", when: "", place: "", weighs: false };
  const en = sentView({ ...base, status: "estimate_sent", totalCents: 15000 }, "en");
  assert.equal(en.totalLine, "Your price: $150.00");
  assert.equal(en.title, "Open your request to accept this price.");
  const fr = sentView({ ...base, status: "estimate_sent", totalCents: 15000 }, "fr");
  assert.match(fr.totalLine, /^Votre prix : 150,00\s\$$/);
  assert.equal(sentView({ ...base, status: "new", totalCents: null }, "en").totalLine, "");
});

test("the form's new words are in French too", () => {
  const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
  for (const text of [
    "You see the price after you send",
    "Add each thing you will hand over. If a price is not shown, you get it after you send.",
    "You accept the price",
    "Open your request and say yes. Nothing is agreed before that.",
    "See your price",
  ]) {
    assert.ok(form.includes(text), text);
    assert.notEqual(translateValue(text, "fr"), text, text);
  }
  // Paying by card goes through the old booking, which prints the price.
  assert.match(form, /cardBarrelBooking && !barrelPriceHidden\(payRow\.option\)/);
});
