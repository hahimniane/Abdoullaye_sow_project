import assert from "node:assert/strict";
import test from "node:test";

import { COUNTRY_CATALOG } from "./country-catalog.ts";
import type { RequestOption } from "./package-requests.ts";
import {
  NEARBY_COUNTRIES,
  NEARBY_LIMIT,
  gapTitle,
  modeAfterCountry,
  modeGap,
  modeIsAsked,
  modeTap,
  nearbyLabel,
  nearbyNote,
  otherModeLabel,
  travelWord,
} from "./ship-mode-choice.ts";

function option(businessId: string, country: { id: string; name: string }, extra: Partial<RequestOption> = {}): RequestOption {
  return {
    businessId,
    businessName: businessId,
    businessPhone: "+16465550199",
    profileImageUrl: "",
    slug: businessId,
    country,
    barrelPriceCents: null,
    cardBarrelBooking: false,
    bringIn: { available: true, locations: [] },
    collect: { available: false, areas: "" },
    timeZone: "America/New_York",
    routes: { sea: null, air: null },
    departures: { sea: { kind: "none" }, air: { kind: "none" } },
    shipsByAir: false,
    rating: null,
    reviewCount: 0,
    coversLoss: false,
    pickupPricing: null,
    ...extra,
  } as RequestOption;
}

const GUINEA = { id: "guinea", name: "Guinea" };
const SIERRA = { id: "sierra-leone", name: "Sierra Leone" };
const LIBERIA = { id: "liberia", name: "Liberia" };

// The live picture on 2026-12-16: sea businesses to both, one air business to Guinea only.
const LIVE = [
  option("company-a", GUINEA),
  option("company-b", SIERRA),
  option("company-c", GUINEA, { shipsByAir: true, shipsBySea: false }),
];

test("a mode that is offered there has no gap", () => {
  assert.equal(modeGap(LIVE, "guinea", "air", "en"), null);
  assert.equal(modeGap(LIVE, "guinea", "sea", "en"), null);
  assert.equal(modeGap(LIVE, "sierra-leone", "sea", "en"), null);
  assert.equal(modeGap(LIVE, "sierra-leone", "", "en"), null);
  assert.equal(modeGap(LIVE, "", "air", "en"), null);
});

test("air to a country nobody flies to: says so, offers the neighbour that has air and sea there", () => {
  assert.deepEqual(modeGap(LIVE, "sierra-leone", "air", "en"), {
    mode: "air",
    otherMode: "sea",
    nearby: [{ id: "guinea", name: "Guinea" }],
  });
  assert.equal(modeGap(LIVE, "sierra-leone", "air", "fr")?.nearby[0].name, "Guinée");
});

test("a neighbour is suggested only when a business really ships there by that mode", () => {
  // Liberia has sea only: asking Air for Sierra Leone must not suggest it.
  const options = [option("company-b", SIERRA), option("company-d", LIBERIA)];
  assert.deepEqual(modeGap(options, "sierra-leone", "air", "en"), { mode: "air", otherMode: "sea", nearby: [] });
});

test("sea to an air-only country: the other mode and a sea neighbour", () => {
  const options = [option("company-c", GUINEA, { shipsByAir: true, shipsBySea: false }), option("company-b", SIERRA)];
  assert.deepEqual(modeGap(options, "guinea", "sea", "en"), {
    mode: "sea",
    otherMode: "air",
    nearby: [{ id: "sierra-leone", name: "Sierra Leone" }],
  });
});

test("at most two neighbours, nearest in the list first, each once", () => {
  const air = { shipsByAir: true };
  const options = [
    option("s", { id: "senegal", name: "Senegal" }),
    option("m", { id: "mali", name: "Mali" }, air),
    option("g1", GUINEA, air),
    option("g2", GUINEA, air),
    option("gm", { id: "gambia", name: "Gambia" }, air),
  ];
  const gap = modeGap(options, "senegal", "air", "en");
  assert.equal(gap?.nearby.length, NEARBY_LIMIT);
  assert.deepEqual(gap?.nearby.map((c) => c.id), ["gambia", "guinea"]);
});

test("a country with no neighbour list still gets an honest answer", () => {
  const options = [option("x", { id: "france", name: "France" })];
  assert.deepEqual(modeGap(options, "france", "air", "en"), { mode: "air", otherMode: "sea", nearby: [] });
});

test("every neighbour id is a real country, and neighbours are mutual", () => {
  const ids = new Set(COUNTRY_CATALOG.map((entry) => entry.id));
  for (const [id, list] of Object.entries(NEARBY_COUNTRIES)) {
    assert.ok(ids.has(id), id);
    for (const other of list) {
      assert.ok(ids.has(other), `${id} -> ${other}`);
      assert.ok(NEARBY_COUNTRIES[other]?.includes(id), `${other} should list ${id}`);
    }
  }
});

test("the question is always asked, except on a business link with one mode", () => {
  const base = { countryId: "guinea", waiting: false, viaBusiness: false, airOffered: false, seaOffered: true };
  assert.equal(modeIsAsked(base), true);
  assert.equal(modeIsAsked({ ...base, countryId: "" }), false);
  assert.equal(modeIsAsked({ ...base, waiting: true }), false);
  assert.equal(modeIsAsked({ ...base, viaBusiness: true }), false);
  assert.equal(modeIsAsked({ ...base, viaBusiness: true, airOffered: true }), true);
  assert.equal(modeIsAsked({ ...base, seaOffered: false }), false);
});

test("changing country keeps the customer's own mode when it is offered there", () => {
  assert.equal(modeAfterCountry(LIVE, "guinea", "air", "sea"), "air");
  assert.equal(modeAfterCountry(LIVE, "sierra-leone", "air", "sea"), "sea");
  assert.equal(modeAfterCountry(LIVE, "guinea", "", "sea"), "sea");
});

// The Sea and Air photo buttons answer AND move on in one tap (owner, 2026-12-16:
// most customers do not read well, so there is no second "Continue" to find).
test("a tap on a mode a business offers there moves on; one nobody offers stays and shows the way out", () => {
  const options = [option("a", GUINEA, { shipsByAir: true }), option("b", SIERRA)];
  assert.equal(modeTap(options, "guinea", "air"), "go");
  assert.equal(modeTap(options, "guinea", "sea"), "go");
  assert.equal(modeTap(options, "sierra-leone", "sea"), "go");
  assert.equal(modeTap(options, "sierra-leone", "air"), "gap");
  // The way out "fly it to Guinea instead" must itself move on: the neighbour has that mode.
  const gap = modeGap(options, "sierra-leone", "air", "en");
  assert.deepEqual(gap?.nearby.map((n) => modeTap(options, n.id, "air")), ["go"]);
});

test("a tap with no country chosen never moves on", () => {
  assert.equal(modeTap([option("a", GUINEA, { shipsByAir: true })], "", "air"), "gap");
});

test("the word on each photo button names the thing in the picture, in both languages", () => {
  assert.deepEqual([travelWord("sea", "en"), travelWord("air", "en")], ["Sea", "Air"]);
  assert.deepEqual([travelWord("sea", "fr"), travelWord("air", "fr")], ["Bateau", "Avion"]);
});

test("the words, in both languages", () => {
  assert.equal(gapTitle("air", "Sierra Leone", "en"), "We are still vetting businesses that fly to Sierra Leone.");
  assert.equal(gapTitle("sea", "Guinea", "en"), "We are still vetting businesses that ship by sea to Guinea.");
  assert.equal(gapTitle("air", "Sierra Leone", "fr"), "Sierra Leone : nous vérifions encore les entreprises qui y envoient par avion.");
  assert.equal(nearbyLabel("air", "Guinea", "en"), "Fly it to Guinea instead");
  assert.equal(nearbyLabel("air", "Guinée", "fr"), "Envoyer par avion vers un pays voisin : Guinée");
  assert.equal(nearbyNote("Guinea", "en"), "It arrives in Guinea. Your receiver collects it there.");
  assert.match(nearbyNote("Guinée", "fr"), /Votre destinataire le récupère là-bas/);
  assert.equal(otherModeLabel("sea", "Sierra Leone", "en"), "Send it by sea to Sierra Leone");
  assert.equal(otherModeLabel("sea", "Sierra Leone", "fr"), "Envoyer par mer : Sierra Leone");
});
