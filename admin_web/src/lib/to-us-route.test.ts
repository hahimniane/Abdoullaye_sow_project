import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ATTRIBUTE_TRANSLATIONS, TEXT_TRANSLATIONS, translateValue } from "./french-dom.ts";
import { addOtherLine, itemsProblems, type BasketLine } from "./package-compare.ts";
import { emptyInside, togglePick } from "./package-inside.ts";
import { REQUEST_ERROR_MESSAGES } from "./package-requests.ts";
import { screenStrings } from "./screen-strings.ts";
import {
  TO_US_ERROR_STEP,
  TO_US_SETTINGS_MESSAGES,
  TO_US_STEPS,
  TO_US_STEP_TOTAL,
  contentsDescription,
  contentsLines,
  contentsProblems,
  emptyContents,
  fromUsStarted,
  linkedToUs,
  mailingPayerText,
  mapsLink,
  pricesProblems,
  receiverAddressLine,
  setContentCount,
  telLink,
  toUsPieces,
  toUsProgress,
  toUsStepNumber,
  toUsTimeline,
  asksWeight,
  contentsInside,
  setContentWeight,
  toggleWeightUnknown,
  weightLine,
  wishCardText,
  wishForState,
  arrivalCities,
  asRequestOption,
  chooseStarter,
  customerPayerText,
  dropOffLine,
  dropoffShareText,
  emptyToUsDraft,
  farNote,
  forgetToUsDraft,
  fromOriginText,
  guineaProblems,
  handoverDraftOf,
  handoverLine,
  handoverPayload,
  handoverSavedText,
  iAmInOriginText,
  keepToUsDraft,
  livesFar,
  payChoiceOf,
  payerFor,
  readToUsAnswer,
  shownCompany,
  routeSettingsPayload,
  routeSettingsProblems,
  routeText,
  stateCode,
  storedToUsRoute,
  takeToUsDraft,
  tellSenderText,
  toUsCacheKey,
  toUsPayload,
  toUsPublicOf,
  toUsRequestOf,
  typeZip,
  usaProblems,
  whatsAppShareLink,
  type ToUsDraft,
  wantsInside,
} from "./to-us-route.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// The server's answer (functions/to_us_route.js publicOption), with only the fields the website reads.
const serverRow = {
  direction: "to_us",
  businessId: "biz-keetah",
  businessName: "Keetah Wayz",
  slug: "keetah-wayz",
  origin: { id: "guinea", name: "Guinea", nameFr: "Guinée", city: "Conakry" },
  country: { id: "united-states", name: "United States" },
  dropoff: { id: "conakry", label: "Kaloum office", address: "Rue KA-020, Kaloum", phoneE164: "+224620000000", hours: null },
  arrival: { city: "New York", state: "NY" },
  routes: { sea: null, air: { items: [{ id: "phone", label: "Phone", categoryId: "electronics", priceCents: 2500 }], perLbCents: { general: 900 }, boxPricesCents: {} } },
  departures: { air: { dateKey: "", source: "none" } },
  rating: 4.8,
  reviewCount: 12,
  coversLoss: false,
  timeZone: "Africa/Conakry",
};
const answer = { direction: "to_us", business: null, origins: [{ id: "guinea", name: "Guinea", nameFr: "Guinée", city: "Conakry" }], options: [serverRow] };

function filledDraft(): ToUsDraft {
  const lines = addOtherLine([], "box").map((line) => (line.type === "other" ? { ...line, inside: togglePick({ ...emptyInsideDraft() }, "clothes") } : line)) as BasketLine[];
  return {
    ...emptyToUsDraft("guinea"),
    startedBy: "receiver",
    payer: "receiver",
    businessId: "biz-keetah",
    lines,
    senderName: "Mamadou Diallo",
    senderPhone: "+224 620 00 00 00",
    receiverName: "Awa Diallo",
    receiverPhone: "+1 917 517 7935",
    receiverState: "AZ",
    receiverCity: "Phoenix",
    receiverStreet: "",
    receiverZip: "85001",
    contents: { ...emptyContents(), counts: { box: 1, clothes: 2 } },
  };
}

const emptyInsideDraft = () => emptyInside("lb");

// ---------------------------------------------------------------------------
// The options
// ---------------------------------------------------------------------------

test("the route's options are read, and an older server's USA -> Africa rows never pass as Guinea -> USA", () => {
  const read = readToUsAnswer(answer);
  assert.equal(read.options.length, 1);
  assert.equal(read.options[0].arrival.city, "New York");
  assert.equal(read.options[0].origin.code, "GN");
  assert.equal(read.origins[0].nameFr, "Guinée");
  // The server before the route ignores `direction` and answers today's rows (no direction on the answer or rows).
  const old = { business: null, options: [{ businessId: "biz-1", businessName: "Old", country: { id: "guinea", name: "Guinea" } }] };
  assert.deepEqual(readToUsAnswer(old).options, []);
  // A to_us answer holding a from-US row drops the row.
  assert.deepEqual(readToUsAnswer({ ...answer, options: [{ ...serverRow, direction: "from_us" }] }).options, []);
  assert.deepEqual(readToUsAnswer(null).options, []);
});

test("calls through Laawol: the answer's switch is kept, absent means off (docs/LAAWOL_CALLS.md)", () => {
  assert.equal(readToUsAnswer({ ...answer, callsEnabled: true }).callsEnabled, true);
  assert.equal(readToUsAnswer(answer).callsEnabled, undefined);
  assert.equal(readToUsAnswer({ ...answer, callsEnabled: "yes" }).callsEnabled, undefined);
});

test("the route's answer has its own device cache key", () => {
  assert.equal(toUsCacheKey(""), "to_us.all");
  assert.equal(toUsCacheKey("Keetah-Wayz"), "to_us.keetah-wayz");
});

test("the shared basket reads the route as one air business with one office and no day", () => {
  const option = asRequestOption(readToUsAnswer(answer).options[0]);
  assert.equal(option.shipsByAir, true);
  assert.equal(option.shipsBySea, false);
  assert.equal(option.routes?.sea, null);
  assert.equal(option.handoffToArrange, true);
  assert.equal(option.collect.available, false);
  assert.equal(option.country.id, "united-states");
  assert.equal(option.bringIn.locations[0].label, "Kaloum office");
});

test("arrival cities are listed once each", () => {
  const options = [{ arrival: { city: "New York", state: "NY" } }, { arrival: { city: "new york", state: "NY" } }, { arrival: { city: "Atlanta", state: "GA" } }];
  assert.deepEqual(arrivalCities(options).map((a) => a.city), ["New York", "Atlanta"]);
});

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

test("the path is seven fixed screens", () => {
  assert.deepEqual([...TO_US_STEPS], ["who", "guinea", "usa", "pays", "items", "prices", "business", "review"]);
  // Always "of 7" (owner 2026-12-19), even when Pick a business is skipped; the prices screen shares step 6.
  assert.equal(TO_US_STEP_TOTAL, 7);
  assert.deepEqual(
    (["direction", "who", "guinea", "usa", "pays", "items", "prices", "business", "review"] as const).map((step) => toUsStepNumber(step)),
    [1, 2, 3, 4, 5, 6, 6, 6, 7],
  );
  assert.equal(toUsProgress("review").index, 7);
  assert.equal(toUsProgress("direction").total, 7);
});

test("who starts it: a signed-in person's name and number go on their own side, never over what was typed", () => {
  const me = { name: "Awa", phone: "+19175177935" };
  const asReceiver = chooseStarter(emptyToUsDraft("guinea"), "receiver", me);
  assert.equal(asReceiver.startedBy, "receiver");
  assert.equal(asReceiver.receiverName, "Awa");
  assert.equal(asReceiver.senderName, "");
  const asSender = chooseStarter(emptyToUsDraft("guinea"), "sender", me);
  assert.equal(asSender.senderPhone, "+19175177935");
  const typed = chooseStarter({ ...emptyToUsDraft("guinea"), receiverName: "Someone" }, "receiver", me);
  assert.equal(typed.receiverName, "Someone");
});

test("who pays: I pay is the starter's side, the other person the other side", () => {
  assert.equal(payerFor("receiver", "me"), "receiver");
  assert.equal(payerFor("receiver", "other"), "sender");
  assert.equal(payerFor("sender", "other"), "receiver");
  assert.equal(payerFor("", "me"), "");
  assert.equal(payChoiceOf({ startedBy: "sender", payer: "receiver" }), "other");
  assert.equal(payChoiceOf({ startedBy: "sender", payer: "sender" }), "me");
  assert.equal(payChoiceOf({ startedBy: "sender", payer: "" }), "");
});

test("the person in Guinea needs a name and a number", () => {
  assert.deepEqual(guineaProblems({ senderName: "", senderPhone: "" }), ["sender_name_required", "sender_phone_invalid"]);
  assert.deepEqual(guineaProblems({ senderName: "Mamadou", senderPhone: "+224 620 00 00 00" }), []);
});

test("the person in the USA needs a name, a number, a state and a city; the street and ZIP are optional", () => {
  const draft = filledDraft();
  assert.deepEqual(usaProblems(draft), []);
  assert.deepEqual(usaProblems({ ...draft, receiverZip: "" }), []);
  assert.deepEqual(usaProblems({ ...draft, receiverZip: "8500" }), ["receiver_zip_invalid"]);
  assert.deepEqual(usaProblems({ ...draft, receiverZip: "85001-1234" }), []);
  assert.deepEqual(usaProblems({ ...draft, receiverState: "", receiverCity: "" }), ["receiver_state_invalid", "receiver_city_required"]);
  assert.deepEqual(usaProblems({ ...draft, receiverState: "XX" }), ["receiver_state_invalid"]);
  assert.equal(stateCode("az"), "AZ");
  assert.equal(typeZip("85 001-12345x"), "85001-1234");
});

test("each refusal sends the customer back to its own screen", () => {
  for (const [code, step] of Object.entries(TO_US_ERROR_STEP)) assert.ok(TO_US_STEPS.includes(step), code);
  assert.equal(TO_US_ERROR_STEP.receiver_zip_invalid, "usa");
  assert.equal(TO_US_ERROR_STEP.payer_invalid, "pays");
  assert.equal(TO_US_ERROR_STEP.started_by_invalid, "who");
});

test("the payload is the contract's: to_us, the start country, both people, the US address, air pieces, no day or place", () => {
  const option = readToUsAnswer(answer).options[0];
  const draft = filledDraft();
  assert.deepEqual(itemsProblems(draft.lines, "air"), []);
  const payload = toUsPayload(draft, option, { lang: "fr", idempotencyKey: "key-1234567890", viaBusiness: false });
  assert.equal(payload.direction, "to_us");
  assert.equal(payload.originCountryId, "guinea");
  assert.equal(payload.startedBy, "receiver");
  assert.equal(payload.payer, "receiver");
  assert.deepEqual(payload.sender, { name: "Mamadou Diallo", phoneE164: "+224620000000" });
  assert.deepEqual(payload.receiver, { name: "Awa Diallo", phoneE164: "+19175177935", address: { city: "Phoenix", state: "AZ", zip: "85001" } });
  assert.ok(!("handoverWish" in payload), "no wish asked: none sent");
  // The apartment goes right after the street; the receiver's pickup/mail wish travels when asked.
  const withApt = toUsPayload({ ...draft, receiverStreet: "12 Main St", receiverApartment: "  Apt  4B ", handoverWish: "mail" }, option, { lang: "en", idempotencyKey: "key-1234567890", viaBusiness: false });
  assert.deepEqual(withApt.receiver.address, { street: "12 Main St", apartment: "Apt 4B", city: "Phoenix", state: "AZ", zip: "85001" });
  assert.equal(withApt.handoverWish, "mail");
  assert.equal(payload.pieces.length, 1);
  assert.ok("inside" in payload.pieces[0], "air: what is inside travels");
  assert.equal(payload.foundVia, "laawol");
  assert.equal(payload.language, "fr");
  for (const absent of ["handoff", "locationId", "shipMode", "dropoffDate", "countryId"]) assert.ok(!(absent in payload), absent);
});

test("When do you need it? survives the language switch", () => {
  // 12/22/2026: "Before New Year" fell back to "No rush" after FR/EN.
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const draft = { ...filledDraft(), neededBy: { date: "2026-12-31", reason: "new_year" as const } };
  keepToUsDraft(storage, draft, "review", 1_000);
  assert.deepEqual(takeToUsDraft(storage, 2_000)?.draft.neededBy, { date: "2026-12-31", reason: "new_year" });
  keepToUsDraft(storage, { ...draft, neededBy: null }, "review", 1_000);
  assert.equal(takeToUsDraft(storage, 2_000)?.draft.neededBy, null);
});

test("the form survives a language switch, once, without its photos", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const draft = filledDraft();
  const withPhoto = { ...draft, lines: draft.lines.map((line) => (line.type === "other" ? { ...line, photos: [{ key: "p", path: "", previewUrl: "blob:x", status: "ready" as const }] } : line)) };
  assert.equal(keepToUsDraft(storage, withPhoto, "usa", 1_000), true);
  const kept = takeToUsDraft(storage, 2_000);
  assert.equal(kept?.step, "usa");
  assert.equal(kept?.draft.receiverCity, "Phoenix");
  assert.equal(kept?.draft.lines[0].type === "other" && kept.draft.lines[0].photos.length, 0);
  assert.equal(takeToUsDraft(storage, 2_000), null, "read once");
  keepToUsDraft(storage, draft, "items", 0);
  assert.equal(takeToUsDraft(storage, 31 * 60 * 1000), null, "too old");
  keepToUsDraft(storage, draft, "items", 0);
  forgetToUsDraft(storage);
  assert.equal(takeToUsDraft(storage, 10), null);
  assert.equal(takeToUsDraft(null, 10), null);
});

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

test("the route's words in both languages", () => {
  assert.equal(routeText("guinea", "en"), "Guinea → USA");
  assert.equal(routeText("guinea", "fr"), "Guinée → USA");
  assert.equal(fromOriginText({ id: "guinea", name: "Guinea", nameFr: "Guinée" }, "en"), "From Guinea to the USA");
  assert.equal(fromOriginText({ id: "guinea", name: "Guinea", nameFr: "Guinée" }, "fr"), "De la Guinée vers les USA");
  assert.equal(iAmInOriginText("guinea", "en"), "I am in Guinea. I send.");
  assert.equal(iAmInOriginText("guinea", "fr"), "Je suis en Guinée. J’envoie.");
  assert.equal(dropOffLine("Kaloum office", "Conakry", "en"), "Drop off: Kaloum office, Conakry");
  assert.equal(dropOffLine("Conakry", "Conakry", "fr"), "Dépôt : Conakry");
  assert.equal(tellSenderText("Mamadou", "Kaloum office", "Conakry", "en"), "Tell Mamadou to bring the package to Kaloum office, Conakry.");
  assert.equal(customerPayerText("receiver", "guinea", "fr"), "Paie : la personne aux USA");
  assert.equal(customerPayerText("sender", "guinea", "en"), "Pays: the person in Guinea");
  assert.match(farNote("New York", "en"), /^If you live far from New York, the business can mail it to you\. You pay the mailing\.$/);
  assert.equal(farNote("New York", "en", "sender"), "Far from New York? The business can mail it. The receiver pays the mailing.");
  assert.equal(farNote("New York", "fr", "sender"), "Loin de New York ? L’entreprise peut l’envoyer par la poste. Le destinataire paie l’envoi.");
});

test("far means another state than the arrival city's", () => {
  assert.equal(livesFar("AZ", { state: "NY" }), true);
  assert.equal(livesFar("NY", { state: "NY" }), false);
  assert.equal(livesFar("", { state: "NY" }), false);
  assert.equal(livesFar("AZ", null), false);
});

test("the WhatsApp share is a free wa.me link: to the sender's number when known, both languages, the page's first", () => {
  const message = dropoffShareText({ office: "Kaloum office", address: "Rue KA-020, Kaloum", originCity: "Conakry", code: "R-K7M4P" }, "fr");
  assert.equal(message, "Apportez le colis à Kaloum office, Rue KA-020, Kaloum, Conakry. Demande R-K7M4P.\nBring the package to Kaloum office, Rue KA-020, Kaloum, Conakry. Request R-K7M4P.");
  assert.equal(whatsAppShareLink("+224 620 00 00 00", "Hi & bye"), "https://wa.me/224620000000?text=Hi%20%26%20bye");
  assert.equal(whatsAppShareLink("", "Hi"), "https://wa.me/?text=Hi");
});

// ---------------------------------------------------------------------------
// The stored request (console) and the customer's page
// ---------------------------------------------------------------------------

const stored = {
  direction: "to_us",
  originCountryId: "guinea",
  originCountryName: "Guinea",
  startedBy: "receiver",
  payer: "sender",
  receiver: { name: "Awa", address: { city: "Phoenix", state: "az" } },
  toUs: {
    arrival: { city: "New York", state: "NY" },
    dropoff: { label: "Kaloum office", address: "Rue KA-020", phoneE164: "+224620000000" },
    receiverOutsideArrivalState: true,
    handover: { mode: "mail", mailCents: 2500, byName: "Staff" },
    dropoffMessage: { status: "switched_off" },
  },
};

test("the console reads a to_us request, and nothing from any other", () => {
  const view = toUsRequestOf(stored);
  assert.ok(view);
  assert.equal(view.startedBy, "receiver");
  assert.equal(view.payer, "sender");
  assert.equal(view.receiverState, "AZ");
  assert.equal(view.outsideArrivalState, true);
  assert.equal(view.handover.mode, "mail");
  assert.equal(view.handover.mailCents, 2500);
  assert.equal(view.dropoffStatus, "switched_off");
  assert.equal(toUsRequestOf({ status: "new" }), null);
  assert.equal(handoverSavedText(view.handover, "New York", "en"), "Mail it on · $25.00");
  assert.equal(handoverSavedText({ mode: "pickup", mailCents: null }, "New York", "fr"), "Retrait à New York");
  assert.equal(handoverSavedText({ mode: "undecided", mailCents: null }, "New York", "en"), "");
});

test("the customer's page reads the public to_us fields and says the hand-over once decided", () => {
  const view = toUsPublicOf({
    direction: "to_us",
    origin: { id: "guinea", name: "Guinea" },
    startedBy: "receiver",
    payer: "receiver",
    receiverCity: "Phoenix",
    receiverState: "AZ",
    toUs: { dropoff: { label: "Kaloum office", address: "Rue", phoneE164: "+224620000000" }, arrival: { city: "New York", state: "NY" }, handover: { mode: "mail", mailCents: null }, dropoffMessageSent: false },
  });
  assert.ok(view);
  assert.equal(handoverLine(view, "en"), "Mailed to Phoenix, AZ");
  assert.equal(handoverLine(view, "fr"), "Envoyé à Phoenix, AZ");
  assert.equal(handoverLine({ ...view, handover: { mode: "pickup", mailCents: null } }, "en"), "Pick up in New York");
  assert.equal(handoverLine({ ...view, handover: { mode: "undecided", mailCents: null } }, "en"), "");
  assert.equal(toUsPublicOf({ status: "new" }), null);
});

test("the hand-over payload: pick up or mail it on, the mailing price optional and in cents", () => {
  assert.deepEqual(handoverPayload("b", "r", { mode: "pickup", mailPrice: "12" }).payload, { action: "to_us_handover", businessId: "b", requestId: "r", mode: "pickup" });
  assert.deepEqual(handoverPayload("b", "r", { mode: "mail", mailPrice: "" }).payload, { action: "to_us_handover", businessId: "b", requestId: "r", mode: "mail" });
  assert.equal(handoverPayload("b", "r", { mode: "mail", mailPrice: "25" }).payload?.mailCents, 2500);
  assert.equal(handoverPayload("b", "r", { mode: "mail", mailPrice: "abc" }).error, "mail_price_invalid");
  assert.equal(handoverPayload("b", "r", { mode: "mail", mailPrice: "20000" }).error, "mail_price_invalid");
  assert.deepEqual(handoverDraftOf({ mode: "mail", mailCents: 2500 }, "en"), { mode: "mail", mailPrice: "25.00" });
  assert.deepEqual(handoverDraftOf({ mode: "pickup", mailCents: null }, "en"), { mode: "pickup", mailPrice: "" });
});

// ---------------------------------------------------------------------------
// The business's route settings
// ---------------------------------------------------------------------------

test("the route settings read the stored route and say what is missing before it can be on", () => {
  const route = storedToUsRoute({ toUsRoutes: { guinea: { on: true, dropoff: { label: "Kaloum", address: "Rue", phoneE164: "+224620000000" }, arrival: { city: "New York", state: "ny" }, updatedByLaawol: true } } });
  assert.equal(route.on, true);
  assert.equal(route.arrivalState, "NY");
  assert.equal(route.updatedByLaawol, true);
  assert.equal(storedToUsRoute({}).on, false);
  const off = { on: false, label: "", address: "", phone: "", arrivalCity: "", arrivalState: "" };
  assert.deepEqual(routeSettingsProblems(off), []);
  assert.deepEqual(routeSettingsProblems({ ...off, on: true }), ["dropoff_address_required", "arrival_city_required", "arrival_state_invalid"]);
  assert.deepEqual(routeSettingsProblems({ ...off, phone: "123" }), ["dropoff_phone_invalid"]);
  assert.deepEqual(routeSettingsProblems({ on: true, label: "Kaloum", address: "Rue", phone: "+224620000000", arrivalCity: "New York", arrivalState: "NY" }), [], "no price list is fine: the business prices each request");
  for (const code of ["dropoff_address_required", "arrival_city_required", "arrival_state_invalid", "dropoff_phone_invalid"]) assert.ok(TO_US_SETTINGS_MESSAGES[code], code);
});

test("the route settings payload is the contract's to_us_route", () => {
  const payload = routeSettingsPayload("b", "guinea", { on: true, label: " Kaloum ", address: "Rue", phone: "+224 620 00 00 00", arrivalCity: "New York", arrivalState: "ny" }, { items: [], perLbCents: { general: 900 } }, "lb", null);
  assert.deepEqual(payload, {
    action: "to_us_route",
    businessId: "b",
    originCountryId: "guinea",
    on: true,
    dropoff: { label: "Kaloum", address: "Rue", phoneE164: "+224620000000" },
    arrival: { city: "New York", state: "NY" },
    weightUnit: "lb",
    air: { items: [], perLbCents: { general: 900 } },
  });
});

// ---------------------------------------------------------------------------
// French (guardrails §5)
// ---------------------------------------------------------------------------

function missingFrench(strings: readonly string[]): string[] {
  return strings.filter((english) => !(english in TEXT_TRANSLATIONS) && !(english in ATTRIBUTE_TRANSLATIONS));
}

test("the route's messages have their French, and it converges", () => {
  const codes = ["started_by_invalid", "payer_invalid", "receiver_city_required", "receiver_state_invalid", "receiver_zip_invalid", "to_us_route_unavailable", "to_us_ask_unavailable", "update_required"];
  const strings = [...codes.map((code) => REQUEST_ERROR_MESSAGES[code]), ...Object.values(TO_US_SETTINGS_MESSAGES)];
  for (const s of strings) assert.ok(s, "every code has its English");
  assert.deepEqual(missingFrench(strings), []);
  for (const english of strings) {
    const french = translateValue(english, "fr");
    assert.notEqual(french, english, english);
    assert.equal(translateValue(french, "fr"), french, `${english} converges`);
  }
});

for (const [name, path] of [
  ["the Guinea -> USA form", "../components/to-us-request-form.tsx"],
  ["the shared item cards", "../components/package-items.tsx"],
  ["the customer page's route block", "../components/to-us-estimate-block.tsx"],
  ["the console's request lines and hand-over", "../components/business/to-us-request.tsx"],
  ["the route settings card", "../components/business/to-us-route-panel.tsx"],
] as const) {
  test(`every sentence on ${name} has its French`, () => {
    const same = new Set(["Kilos (kg)"]);
    const strings = screenStrings(read(path), path).filter((s) => !same.has(s));
    assert.ok(strings.length >= 1, "the scan found nothing to check");
    assert.deepEqual(missingFrench(strings), []);
  });
}

test("the console mounts the route card for the business and for Laawol, and the request cards show the route", () => {
  const business = read("../components/business-console.tsx");
  assert.match(business, /<ToUsRoutePanel\s+businessId=\{businessId\}/);
  const admin = read("../components/admin-console.tsx");
  assert.match(admin, /<ToUsRoutePanel businessId=\{business\.id\} canEdit byLaawol \/>/);
  const requests = read("../components/business/package-requests-panel.tsx");
  assert.ok((requests.match(/<ToUsCardLines row=\{row\} \/>/g) ?? []).length >= 4, "list, estimate, expected and detail cards");
  assert.ok((requests.match(/<ToUsHandoverBlock /g) ?? []).length >= 2, "estimate and detail dialogs");
});

test("every read of a request by its link says the website can show Guinea -> USA", () => {
  for (const path of ["../components/package-estimate-page.tsx", "../components/photo-later-block.tsx"]) {
    assert.match(read(path), /"getPackageRequestByToken"[^\n]*directions: \[\.\.\.TO_US_DIRECTIONS\]/, path);
  }
});

test("the drop-off share names the city once when the address already says it", () => {
  const message = dropoffShareText({ office: "Kaloum office", address: "Avenue de la République, Kaloum, Conakry", originCity: "Conakry", code: "R-RNN68" }, "en");
  assert.equal(message.split("\n")[0], "Bring the package to Kaloum office, Avenue de la République, Kaloum, Conakry. Request R-RNN68.");
  const bare = dropoffShareText({ office: "Kaloum office", address: "Avenue de la République", originCity: "Conakry", code: "" }, "fr");
  assert.equal(bare.split("\n")[0], "Apportez le colis à Kaloum office, Avenue de la République, Conakry.");
});

// ---------------------------------------------------------------------------
// The redesign of 2026-12-19 (owner's ChatGPT design + his changes)
// ---------------------------------------------------------------------------

test("what is inside: boxes and bags are the pieces, the rest says what is in them", () => {
  let contents = emptyContents();
  assert.deepEqual(contentsProblems(contents), ["pieces_required"]);
  contents = setContentCount(contents, "box", 2);
  assert.deepEqual(contentsProblems(contents), ["inside_empty", "weight_required"], "a box needs to say what is in it");
  assert.equal(wantsInside(contents), true, "the line under the box says so before Continue");
  contents = setContentCount(contents, "other", 1);
  assert.equal(wantsInside(contents), false);
  assert.deepEqual(contentsProblems(contents), ["inside_other_required", "weight_required"]);
  contents = { ...contents, otherText: "Shea butter", weightKg: "abc" };
  assert.deepEqual(contentsProblems(contents), ["weight_kg_invalid"]);
  contents = { ...contents, weightKg: "12.5" };
  assert.deepEqual(contentsProblems(contents), []);
  assert.equal(setContentCount(contents, "box", 99).counts.box, 20, "within the request's 20 pieces");
  assert.equal(setContentCount(contents, "box", -3).counts.box, 0);
});

test("the weight is asked for all that is weighed, never for electronics alone; I don't know is an answer", () => {
  const phone = setContentCount(emptyContents(), "phone", 1);
  assert.equal(asksWeight(phone), false);
  assert.deepEqual(contentsProblems(phone), []);
  assert.equal(contentsInside({ ...phone, weightKg: "9" }, "en").weight, undefined, "a weight typed before the clothes were taken off is not sent");
  const boxed = setContentCount(phone, "box", 1);
  assert.equal(asksWeight(boxed), true);
  assert.deepEqual(contentsProblems(boxed), ["weight_required"]);
  const suitcase = setContentWeight(boxed, "23");
  assert.deepEqual(contentsProblems(suitcase), []);
  assert.deepEqual(contentsInside(suitcase, "en").weight, { value: 23, unit: "kg" });
  const unknown = toggleWeightUnknown(suitcase);
  assert.equal(unknown.weightKg, "");
  assert.deepEqual(contentsProblems(unknown), []);
  assert.equal(contentsInside(unknown, "en").weight, undefined);
  assert.equal(weightLine(unknown, "en"), "Weight not known");
  assert.equal(weightLine(unknown, "fr"), "Poids inconnu");
  assert.match(contentsDescription(unknown, "en"), /^Weight not known · /);
  assert.deepEqual(contentsProblems(toggleWeightUnknown(unknown)), ["weight_required"], "a second tap asks again");
  assert.equal(setContentWeight(unknown, "5").weightUnknown, false, "typing takes I don't know back");
});

test("each electronic asks the price paid, in Guinean francs or dollars, and the brand or model", () => {
  let contents = setContentCount(setContentCount(emptyContents(), "box", 1), "phone", 1);
  assert.deepEqual(pricesProblems(contents), ["inside_paid_required", "inside_condition_required", "inside_model_required"]);
  contents = { ...contents, paid: { phone: "8 000 000" }, currency: { phone: "GNF" }, model: { phone: "iPhone 13" } };
  assert.deepEqual(pricesProblems(contents), ["inside_condition_required"]);
  contents = { ...contents, condition: { phone: "used" } };
  assert.deepEqual(pricesProblems(contents), []);
  assert.deepEqual(contentsLines(contents, "en"), ["1 × Box", "1 × Phone (iPhone 13) · second hand · 8,000,000 GNF"]);
  assert.match(contentsLines(contents, "fr")[1], /iPhone 13\) · d’occasion · 8\s000\s000 GNF$/);
  assert.deepEqual(pricesProblems({ ...contents, paid: { phone: "lots" } }), ["inside_paid_invalid"]);
});

test("the pieces sent: the first box carries what is inside and the photos, the others only their name", () => {
  const option = readToUsAnswer(answer).options[0];
  let contents = setContentCount(setContentCount(setContentCount(emptyContents(), "box", 2), "bag", 1), "laptop", 1);
  contents = { ...setContentCount(contents, "clothes", 3), paid: { laptop: "450" }, currency: { laptop: "USD" }, weightKg: "20" };
  const photos = [{ key: "a", path: "requests/biz/a.jpg", previewUrl: "", status: "ready" as const }];
  const pieces = toUsPieces({ lines: [], contents, photos }, option, "en");
  assert.equal(pieces.length, 3);
  assert.deepEqual(pieces.map((piece) => piece.kind), ["box", "box", "other"]);
  const first = pieces[0] as { inside: { electronics: { id: string; paidCents: number; currency?: string }[]; goods: string[]; weight?: { value: number; unit: string } }; photoPaths: string[]; description: string };
  assert.deepEqual(first.photoPaths, ["requests/biz/a.jpg"]);
  assert.deepEqual(first.inside.electronics.map((e) => [e.id, e.paidCents, e.currency]), [["laptop", 45000, undefined]], "USD is never sent as a currency");
  assert.deepEqual(first.inside.goods, ["clothes"]);
  assert.deepEqual(first.inside.weight, { value: 20, unit: "kg" });
  assert.equal(first.description, "3 × Clothes · 1 × Laptop · $450 · about 20 kg");
  assert.equal((pieces[2] as { description: string }).description, "Bag");
  assert.equal(weightLine(contents, "en"), "About 20 kg");
  assert.equal(weightLine({ ...contents, weightKg: "2,5" }, "fr"), "Environ 2,5 kg");
  assert.equal(weightLine({ ...contents, weightKg: "" }, "en"), "");
  assert.ok(contentsDescription(setContentCount({ ...contents, otherText: "x".repeat(60) }, "other", 1), "en").length <= 120);
});

test("far from New York the receiver answers pick up or mail; near, pickup is already chosen", () => {
  const arrival = { state: "NY" };
  const far = { ...filledDraft(), receiverState: "AZ" };
  assert.deepEqual(usaProblems(far, arrival), ["handover_wish_invalid"]);
  assert.deepEqual(usaProblems({ ...far, handoverWish: "mail" }, arrival), []);
  assert.deepEqual(usaProblems({ ...far, receiverState: "NY", receiverCity: "Bronx" }, arrival), [], "near: nothing to ask");
  assert.equal(wishForState("", "NY", arrival), "pickup");
  assert.equal(wishForState("mail", "ny", arrival), "pickup", "the arrival's own state is near (the server's rule)");
  assert.equal(wishForState("mail", "AZ", arrival), "mail");
  assert.equal(wishForState("", "AZ", arrival), "");
  assert.equal(wishCardText("mail", "New York", "receiver", "en").line, "You pay the mailing");
  assert.equal(wishCardText("mail", "New York", "sender", "en").line, "The receiver pays the mailing");
  assert.equal(mailingPayerText("fr"), "Le destinataire paie l’envoi.");
  assert.deepEqual(usaProblems({ ...far, handoverWish: "mail", receiverApartment: "x".repeat(61) }, arrival), ["text_too_long"]);
});

test("the apartment goes right after the street", () => {
  assert.equal(
    receiverAddressLine({ receiverStreet: "12 Main St", receiverApartment: "Apt 4B", receiverCity: "Phoenix", receiverState: "AZ", receiverZip: "85001" }),
    "12 Main St, Apt 4B, Phoenix, AZ 85001",
  );
});

test("the sent screen opens the office in Maps and calls it", () => {
  assert.equal(mapsLink("Rue KA-020, Kaloum", "Conakry"), "https://www.google.com/maps/search/?api=1&query=Rue%20KA-020%2C%20Kaloum%2C%20Conakry");
  assert.equal(mapsLink("Rue KA-020, Conakry", "Conakry"), "https://www.google.com/maps/search/?api=1&query=Rue%20KA-020%2C%20Conakry");
  assert.equal(mapsLink("", ""), "");
  assert.equal(telLink("+224 620 00 00 00"), "tel:+224620000000");
  assert.equal(telLink(""), "");
});

test("the /e/ timeline: office, plane, New York, then picked up or mailed to the receiver's city", () => {
  const view = { arrival: { city: "New York", state: "NY" }, handover: { mode: "undecided" as const, mailCents: null }, handoverWish: "" as const, receiverCity: "Phoenix", receiverState: "AZ", startedBy: "receiver" as const };
  const before = toUsTimeline(view as never, { received: false, stage: "", originCity: "Conakry" }, "en");
  assert.deepEqual(before.map((s) => s.label), ["Request sent", "Brought to the office in Conakry", "On the plane", "Arrived in New York", "Picked up in New York"]);
  assert.deepEqual(before.map((s) => s.current), [true, false, false, false, false]);
  const flying = toUsTimeline({ ...view, handoverWish: "mail" } as never, { received: true, stage: "in_transit", originCity: "Conakry" }, "en");
  assert.deepEqual(flying.map((s) => s.done), [true, true, true, false, false]);
  assert.equal(flying[4].label, "Mailed to you");
  assert.equal(flying[4].sub, "Phoenix, AZ");
  const fr = toUsTimeline({ ...view, handover: { mode: "pickup", mailCents: null }, handoverWish: "mail" } as never, { received: true, stage: "delivered", originCity: "Conakry" }, "fr");
  assert.equal(fr[4].label, "Retiré à New York", "the business's decision wins over the wish");
  assert.ok(fr.every((s) => s.done));
});

test("staff start from what the receiver asked for while undecided", () => {
  assert.equal(handoverDraftOf({ mode: "undecided", mailCents: null }, "en", "mail").mode, "mail");
  assert.equal(handoverDraftOf({ mode: "pickup", mailCents: null }, "en", "mail").mode, "pickup");
});

test("a guest does not learn which company it is before it answers", () => {
  const raw = JSON.parse(JSON.stringify(answer)) as { options: Record<string, unknown>[] };
  raw.options = [{ ...raw.options[0], companyHidden: true, businessName: "", businessPhone: "", dropoff: { id: "to_us_guinea", label: "", address: "", phoneE164: "", hours: null } }];
  const option = readToUsAnswer(raw).options[0];
  assert.equal(option.companyHidden, true);
  assert.equal(option.businessName, "", "never the id in its place");
  assert.equal(option.dropoff.address, "");
  assert.equal(shownCompany(option, "en"), "A company");
  assert.equal(shownCompany(option, "fr"), "Une entreprise");
  const open = readToUsAnswer(answer).options[0];
  assert.equal(shownCompany(open, "en"), open.businessName);
});

test("the request page shows the Guinea office once, not again in the US drop-off block", () => {
  const page = readFileSync(new URL("../components/package-estimate-page.tsx", import.meta.url), "utf8");
  assert.match(page, /open && !toUs && request\.handoff === "bring_in" && location/);
});

test("which way is still asked when a business's own link filled in its only country", () => {
  const form = { countryId: "", filledCountry: "", step: "where", resuming: false };
  assert.equal(fromUsStarted(form), false);
  assert.equal(fromUsStarted({ ...form, countryId: "guinea", filledCountry: "guinea" }), false);
  assert.equal(fromUsStarted({ ...form, countryId: "guinea" }), true, "a country the customer tapped");
  assert.equal(fromUsStarted({ ...form, countryId: "sierra-leone", filledCountry: "guinea" }), true);
  assert.equal(fromUsStarted({ ...form, countryId: "guinea", filledCountry: "guinea", step: "items" }), true);
  assert.equal(fromUsStarted({ ...form, resuming: true }), true, "a kept form is offered first");
});

test("the request form marks the country it fills in by itself", () => {
  const source = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
  assert.match(source, /setFilledCountry\(only\)/);
  assert.match(source, /fromUsStarted\(\{ countryId: draft\.countryId, filledCountry, step, resuming: resume !== null \}\)/);
});

test("the homepage's From box: Guinea opens this route, in both languages", () => {
  assert.equal(linkedToUs("?lang=en&service=barrel&from=GN&to=US"), true);
  assert.equal(linkedToUs("?from=gn"), true);
  assert.equal(linkedToUs("?lang=en&service=barrel&from=US&to=GN"), false);
  assert.equal(linkedToUs("?service=barrel&to=GN"), false);
  for (const file of ["index.html", "index-en.html"]) {
    const page = readFileSync(new URL(`../../../public_site/${file}`, import.meta.url), "utf8");
    assert.match(page, /<select id="homeOrigin" name="from">\s*<option value="US">[^<]+<\/option>\s*<option value="GN">/, file);
    assert.ok(page.includes(file === "index.html" ? ">En avion seulement. Rien à payer maintenant.<" : ">By plane only. Nothing to pay now.<"), file);
  }
});
