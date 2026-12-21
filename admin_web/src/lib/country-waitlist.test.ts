import assert from "node:assert/strict";
import { test } from "node:test";
import {
  catalogCountryForLink,
  countryChoices,
  emptyWaitlistForm,
  needsWaitlist,
  servedCountryIds,
  waitlistFailure,
  waitlistPayload,
  waitlistProblems,
  fromCountryChoices,
  waitlistDoneText,
  WAITLIST_DEFAULT_FROM,
} from "./country-waitlist.ts";
import { COUNTRY_CATALOG } from "./country-catalog.ts";
import type { RequestOption } from "./package-requests.ts";

const served = (id: string, name: string) => ({ country: { id, name }, businessName: "Company A" }) as unknown as RequestOption;
const OPTIONS = [served("guinea", "Guinea"), served("senegal", "Senegal")];

test("the picker offers every country: served first, the rest alphabetical", () => {
  const first = [{ id: "guinea", name: "Guinea" }, { id: "senegal", name: "Senegal" }];
  const choices = countryChoices(OPTIONS, "en", first);
  assert.deepEqual(choices.served, first);
  assert.equal(choices.served.length + choices.others.length, COUNTRY_CATALOG.length);
  assert.ok(!choices.others.some((c) => c.id === "guinea"));
  const names = choices.others.map((c) => c.name);
  assert.deepEqual([...names].sort((a, b) => a.localeCompare(b, "en")), names);
  assert.ok(choices.others.some((c) => c.id === "mali"));
});

test("other countries are named in French on a French page", () => {
  const mali = countryChoices(OPTIONS, "fr", []).others.find((c) => c.id === "mali");
  assert.equal(mali?.name, "Mali");
  const germany = countryChoices(OPTIONS, "fr", []).others.find((c) => c.id === "germany");
  assert.equal(germany?.name, "Allemagne");
});

test("a country needs the waitlist only when nobody ships there", () => {
  assert.equal(needsWaitlist(OPTIONS, "mali"), true);
  assert.equal(needsWaitlist(OPTIONS, "guinea"), false);
  assert.equal(needsWaitlist(OPTIONS, ""), false);
  // An old spelling of a served country counts as served.
  const old = [served("sierra_leone", "Sierra Leone")];
  assert.ok(servedCountryIds(old).has("sierra-leone") || servedCountryIds(old).has("sierra_leone"));
});

test("a link names a country from the full catalog", () => {
  assert.equal(catalogCountryForLink("?country=ml"), "mali");
  assert.equal(catalogCountryForLink("?to=GH"), "ghana");
  assert.equal(catalogCountryForLink("?country=ZZZ"), "");
  assert.equal(catalogCountryForLink(""), "");
});

test("the form needs a name, a number, what is sent and the tick", () => {
  const form = emptyWaitlistForm();
  assert.deepEqual(waitlistProblems(form), ["phone_invalid", "consent_required"]);
  const good = { ...form, name: "Awa", phone: "+223 70 12 34 56", itemKind: "barrel" as const, consent: true };
  assert.deepEqual(waitlistProblems(good), []);
  assert.equal(form.fromText, "United States");
  assert.deepEqual(waitlistPayload("mali", good, "fr"), {
    countryId: "mali",
    name: "Awa",
    phone: "+22370123456",
    fromText: "United States",
    itemKind: "barrel",
    consent: true,
    lang: "fr",
    source: "web",
  });
});

test("a refusal says served, or what to fix", () => {
  assert.deepEqual(waitlistFailure({ code: "functions/failed-precondition", details: { reason: "country_served" } }), { kind: "served" });
  assert.equal((waitlistFailure({ details: { reason: "phone_invalid" } }) as { message: string }).message, "Enter your WhatsApp number with its country code.");
  assert.equal(waitlistFailure({ code: "functions/resource-exhausted" }).kind, "error");
  assert.equal(waitlistFailure(null).kind, "error");
});

test("shipping from is a full country list, United States among it", () => {
  const en = fromCountryChoices("en");
  assert.equal(en.length, COUNTRY_CATALOG.length);
  assert.ok(en.some((c) => c.value === WAITLIST_DEFAULT_FROM));
  const fr = fromCountryChoices("fr");
  assert.equal(fr.find((c) => c.value === "United States")?.label, "États-Unis");
});

test("a served country with another spelling of its id never opens the waiting list", () => {
  const odd = [{ country: { id: "sierra_leone", name: "Sierra Leone" } }, { country: { id: "gn", name: "Guinea" } }] as unknown as Parameters<typeof needsWaitlist>[0];
  for (const id of ["sierra_leone", "sierra-leone", "gn", "guinea"]) assert.equal(needsWaitlist(odd, id), false, id);
  assert.equal(needsWaitlist(odd, "mali"), true);
});

test("one missing way goes along with the number, and nothing is added for a whole country", () => {
  const form = { ...emptyWaitlistForm({ phone: "+16465550100" }), consent: true };
  assert.equal(waitlistPayload("c-te-d-ivoire", form, "en", "air").shipMode, "air");
  assert.equal("shipMode" in waitlistPayload("mali", form, "en"), false);
});

test("what comes next names the way that was missing, in both languages", () => {
  assert.equal(waitlistDoneText("Mali", "", "en"), "We’ll message you on WhatsApp as soon as shipping to Mali opens.");
  assert.equal(waitlistDoneText("Côte d'Ivoire", "air", "en"), "We’ll message you on WhatsApp as soon as sending by plane to Côte d'Ivoire opens.");
  assert.equal(waitlistDoneText("Côte d'Ivoire", "air", "fr"), "Nous vous écrirons sur WhatsApp dès que l’envoi par avion vers ce pays ouvre.");
  assert.equal(waitlistDoneText("Guinée", "sea", "fr"), "Nous vous écrirons sur WhatsApp dès que l’envoi par bateau vers ce pays ouvre.");
});
