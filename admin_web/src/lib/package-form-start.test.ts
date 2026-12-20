import assert from "node:assert/strict";
import test from "node:test";

import { countryChoices } from "./country-waitlist.ts";
import { addCar, setBarrelQuantity, type BasketLine } from "./package-compare.ts";
import { QUICK_COUNTRY_MAX, cameFromBarrelLink, chosenCountry, handoffTap, linkedStartCountry, quickCountries, startingBarrel } from "./package-form-start.ts";
import { requestCountries, type RequestOption } from "./package-requests.ts";

const option = (id: string, name: string) => ({ country: { id, name } }) as unknown as RequestOption;
const OPTIONS = [option("sierra_leone", "Sierra Leone"), option("guinea", "Guinea"), option("guinea", "Guinea")];

test("the big country buttons are the served countries of the country list, in its order, with flags", () => {
  const served = requestCountries(OPTIONS, "en");
  const choices = countryChoices(OPTIONS, "en", served);
  const quick = quickCountries(choices.served);
  assert.deepEqual(quick.map((c) => c.id), choices.served.map((c) => c.id));
  assert.deepEqual(quick.map((c) => c.name), ["Guinea", "Sierra Leone"]);
  assert.equal(quick[0].flag, "\u{1F1EC}\u{1F1F3}", "Guinea's flag from its ISO code");
  assert.equal(quick[1].flag, "\u{1F1F8}\u{1F1F1}", "an old id (sierra_leone) still finds its code");
  // French names come from the same list.
  assert.deepEqual(quickCountries(requestCountries(OPTIONS, "fr")).map((c) => c.name), ["Guinée", "Sierra Leone"]);
});

test("the country list below the buttons stays complete: every catalog country is in it", () => {
  const served = requestCountries(OPTIONS, "en");
  const choices = countryChoices(OPTIONS, "en", served);
  const ids = new Set([...choices.served, ...choices.others].map((c) => c.id));
  assert.ok(ids.has("guinea") && ids.has("sierra_leone") && ids.has("mali") && ids.has("france"));
  assert.ok(choices.others.length > 200);
});

test("there are never more than a few big buttons, and none without a served country", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `Country ${i}` }));
  assert.equal(quickCountries(many).length, QUICK_COUNTRY_MAX);
  assert.deepEqual(quickCountries([]), []);
  assert.equal(quickCountries([{ id: "nowhere", name: "Nowhere" }])[0].flag, "", "no code, no flag");
});

test("a link that names a country preselects it", () => {
  assert.equal(linkedStartCountry("?service=barrel&to=GN", OPTIONS, false), "guinea");
  assert.equal(linkedStartCountry("?service=barrel&to=sl", OPTIONS, false), "sierra_leone");
  // A country nobody ships to yet opens its waiting list on the general form, never on a business's own link.
  assert.equal(linkedStartCountry("?service=barrel&to=ML", OPTIONS, false), "mali");
  assert.equal(linkedStartCountry("?country=ML", OPTIONS, false), "mali");
  // `country=` finds a served country as `to=` does, whatever spelling its id has.
  assert.equal(linkedStartCountry("?country=SL", OPTIONS, false), "sierra_leone");
  assert.equal(linkedStartCountry("?country=GN", [option("gn", "Guinea")], false), "gn");
  assert.equal(linkedStartCountry("?to=ML", OPTIONS, true), "");
  assert.equal(linkedStartCountry("?service=barrel", OPTIONS, false), "");
  assert.equal(linkedStartCountry("?to=guinea", OPTIONS, false), "", "ISO codes only");
});

test("only the barrel link starts the basket with a barrel", () => {
  assert.equal(cameFromBarrelLink("?service=barrel&lang=fr"), true);
  assert.equal(cameFromBarrelLink("?service=barrel&to=GN"), true);
  assert.equal(cameFromBarrelLink("?service=package-request"), false);
  assert.equal(cameFromBarrelLink("?service=freight"), false);
  assert.equal(cameFromBarrelLink(""), false);
});

test("the starting barrel: added to an empty basket where barrels are offered, once", () => {
  const empty: BasketLine[] = [];
  assert.equal(startingBarrel({ fromBarrelLink: true, barrelOffered: true, lines: empty }), "add");
  const one = setBarrelQuantity(empty, 1);
  assert.equal(one.length, 1);
  assert.equal(one[0].type === "barrel" && one[0].quantity, 1);
  // Something already in the basket (a restored form, a car link): nothing is added.
  assert.equal(startingBarrel({ fromBarrelLink: true, barrelOffered: true, lines: addCar(empty) }), "skip");
  // By air there are no barrels: wait, a later Sea basket may still start with one.
  assert.equal(startingBarrel({ fromBarrelLink: true, barrelOffered: false, lines: empty }), "wait");
  // Any other link: never.
  assert.equal(startingBarrel({ fromBarrelLink: false, barrelOffered: true, lines: empty }), "skip");
});

test("a tap on Bring it in moves on; Collect moves on only once the pickup address is there", () => {
  assert.equal(handoffTap("bring_in", ""), "go");
  assert.equal(handoffTap("collect", ""), "stay");
  assert.equal(handoffTap("collect", "   "), "stay");
  assert.equal(handoffTap("collect", "12 Main St, Bronx, NY 10451"), "go");
});

test("chosenCountry: the picked country alone, from the served buttons or the full list", () => {
  const served = [{ id: "guinea", name: "Guinea" }, { id: "sierra-leone", name: "Sierra Leone" }];
  const others = [{ id: "aruba", name: "Aruba" }];
  assert.equal(chosenCountry("", served, others), null);
  assert.equal(chosenCountry("nowhere", served, others), null);
  const gn = chosenCountry("guinea", served, others);
  assert.equal(gn?.name, "Guinea");
  assert.ok(gn && gn.flag.length > 0);
  assert.equal(chosenCountry("aruba", served, others)?.name, "Aruba");
});
