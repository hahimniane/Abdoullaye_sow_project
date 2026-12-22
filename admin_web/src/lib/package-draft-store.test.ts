import assert from "node:assert/strict";
import test from "node:test";

import {
  DRAFT_KEY,
  DRAFT_MAX_AGE_MS,
  clearDraft,
  draftConflictsWithUrl,
  draftIsEmpty,
  draftIsOnlyFirstStep,
  draftKey,
  loadDraft,
  parseDraft,
  restoreDraft,
  saveDraft,
  serializeDraft,
  type DraftStorage,
} from "./package-draft-store.ts";
import { emptySendDraft, type BasketLine, type SendDraft } from "./package-compare.ts";
import type { RequestOption, WeekHours } from "./package-requests.ts";

const WEEK: WeekHours = {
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
const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };

function option(businessId: string, countryId = "guinea", extra: Partial<RequestOption> = {}): RequestOption {
  return {
    businessId,
    businessName: businessId,
    businessPhone: "",
    profileImageUrl: "",
    slug: businessId,
    country: { id: countryId, name: countryId },
    barrelPriceCents: 15000,
    cardBarrelBooking: false,
    bringIn: { available: true, locations: [{ id: "bronx", label: "Bronx", address: "1 Main St", hours: WEEK }] },
    collect: { available: false, areas: "" },
    timeZone: "America/New_York",
    routes: { sea: null, air: null },
    departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
    ...extra,
  };
}

const photo = { key: "ph", path: "p", previewUrl: "blob:x", status: "ready" as const };
const LINES: BasketLine[] = [
  { key: "l1", type: "barrel", quantity: 2 },
  { key: "l2", type: "box", boxSize: "medium", dims: null, quantity: 1, photos: [photo] },
  { key: "l3", type: "other", kind: "other", description: "A TV", photos: [] },
];

function draftWith(extra: Partial<SendDraft> = {}): SendDraft {
  return { ...emptySendDraft({ name: "Fatou", phone: "+16465550100" }), countryId: "guinea", lines: LINES, ...extra };
}

class MemoryStorage implements DraftStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}

test("a draft is kept without its photos, and says whether it had some", () => {
  const text = serializeDraft(draftWith(), "items", "all", NOW) as string;
  assert.ok(text);
  assert.ok(!text.includes("blob:x"));
  const loaded = parseDraft(text, "all", NOW + 1000);
  assert.ok(loaded);
  assert.equal(loaded.hadPhotos, true);
  assert.equal(loaded.step, "items");
  assert.deepEqual(loaded.draft.lines.map((l) => l.type), ["barrel", "box", "other"]);
  assert.deepEqual((loaded.draft.lines[1] as { photos: unknown[] }).photos, []);
  assert.equal(loaded.draft.senderName, "Fatou");
  // No photos in the draft: nothing to tell the customer.
  const none = parseDraft(serializeDraft(draftWith({ lines: [LINES[0]] }), "items", "all", NOW), "all", NOW);
  assert.equal(none?.hadPhotos, false);
});

test("When do you need it? is kept with the draft", () => {
  // 12/22/2026: "Before New Year" fell back to "No rush" after FR/EN.
  const needed = { date: "2026-12-31", reason: "new_year" as const };
  const loaded = parseDraft(serializeDraft(draftWith({ neededBy: needed }), "review", "all", NOW), "all", NOW);
  assert.deepEqual(loaded?.draft.neededBy, needed);
  const plain = parseDraft(serializeDraft(draftWith(), "review", "all", NOW), "all", NOW);
  assert.equal(plain?.draft.neededBy, null);
});

test("an empty form is never kept", () => {
  assert.equal(draftIsEmpty(emptySendDraft()), true);
  assert.equal(serializeDraft(emptySendDraft({ name: "Fatou" }), "where", "all", NOW), null);
  const storage = new MemoryStorage();
  assert.equal(saveDraft(storage, emptySendDraft(), "where", "all", NOW), false);
  assert.equal(storage.data.size, 0);
});

test("a draft that is only a country on the first screen comes back without a banner", () => {
  const onlyCountry = parseDraft(serializeDraft(draftWith({ lines: [] }), "where", "all", NOW), "all", NOW);
  assert.ok(onlyCountry);
  assert.equal(draftIsOnlyFirstStep(onlyCountry), true);
  // Anything in the basket, or a later step, is real work: the banner asks.
  const withItems = parseDraft(serializeDraft(draftWith(), "where", "all", NOW), "all", NOW);
  assert.equal(draftIsOnlyFirstStep(withItems!), false);
  const later = parseDraft(serializeDraft(draftWith({ lines: [] }), "items", "all", NOW), "all", NOW);
  assert.equal(draftIsOnlyFirstStep(later!), false);
});

test("the key is versioned and scoped by the business link", () => {
  assert.equal(draftKey("all"), `${DRAFT_KEY}.all`);
  assert.equal(draftKey(""), `${DRAFT_KEY}.all`);
  assert.equal(draftKey("biz_1"), `${DRAFT_KEY}.biz_1`);
  assert.equal(DRAFT_KEY, "laawol.pkr.draft.v1");
  const text = serializeDraft(draftWith(), "items", "biz_1", NOW) as string;
  assert.equal(parseDraft(text, "biz_1", NOW)?.step, "items");
  assert.equal(parseDraft(text, "all", NOW), null);
});

test("a draft older than 7 days, from another version, or malformed is ignored and deleted", () => {
  const storage = new MemoryStorage();
  assert.equal(saveDraft(storage, draftWith(), "items", "all", NOW), true);
  assert.ok(loadDraft(storage, "all", NOW + DRAFT_MAX_AGE_MS - 1000));
  assert.equal(loadDraft(storage, "all", NOW + DRAFT_MAX_AGE_MS + 1000), null);
  assert.equal(storage.data.size, 0);

  const raw = JSON.parse(serializeDraft(draftWith(), "items", "all", NOW) as string);
  const put = (value: unknown) => storage.setItem(draftKey("all"), typeof value === "string" ? value : JSON.stringify(value));
  for (const bad of [
    "not json",
    "[]",
    { ...raw, v: 2 },
    { ...raw, step: "sent" },
    { ...raw, savedAtMs: NOW + 10 * 60_000 },
    { ...raw, draft: { ...raw.draft, lines: [{ key: "x", type: "mystery" }] } },
    { ...raw, draft: { ...raw.draft, shipMode: "rail" } },
    { ...raw, draft: { ...raw.draft, handoff: "teleport" } },
    { ...raw, draft: { ...raw.draft, countryId: 7 } },
    { ...raw, draft: { ...raw.draft, lines: [{ key: "x", type: "barrel", quantity: -3 }] } },
    { ...raw, draft: { ...raw.draft, lines: [{ key: "x", type: "box", boxSize: "huge", dims: null, quantity: 1 }] } },
  ]) {
    put(bad);
    assert.equal(loadDraft(storage, "all", NOW + 1000), null, JSON.stringify(bad).slice(0, 80));
    assert.equal(storage.data.size, 0, "a draft that fails validation is deleted");
  }
});

test("storage that throws never breaks the form", () => {
  const broken: DraftStorage = {
    getItem() { throw new Error("denied"); },
    setItem() { throw new Error("quota"); },
    removeItem() { throw new Error("denied"); },
  };
  assert.equal(saveDraft(broken, draftWith(), "items", "all", NOW), false);
  assert.equal(loadDraft(broken, "all", NOW), null);
  assert.doesNotThrow(() => clearDraft(broken, "all"));
  assert.equal(saveDraft(null, draftWith(), "items", "all", NOW), false);
  assert.equal(loadDraft(undefined, "all", NOW), null);
  assert.doesNotThrow(() => clearDraft(null, "all"));
});

test("clearing removes the kept draft", () => {
  const storage = new MemoryStorage();
  saveDraft(storage, draftWith(), "items", "all", NOW);
  clearDraft(storage, "all");
  assert.equal(loadDraft(storage, "all", NOW), null);
});

test("a link to another country, or the car link without a car, is a different intent", () => {
  const saved = { draft: draftWith() };
  assert.equal(draftConflictsWithUrl(saved, { linkedCountryId: "", startWithCar: false }), false);
  assert.equal(draftConflictsWithUrl(saved, { linkedCountryId: "guinea", startWithCar: false }), false);
  assert.equal(draftConflictsWithUrl(saved, { linkedCountryId: "sierra", startWithCar: false }), true);
  assert.equal(draftConflictsWithUrl(saved, { linkedCountryId: "", startWithCar: true }), true);
  const withCar = { draft: draftWith({ lines: [{ key: "c", type: "car", make: "A", model: "B", year: "2015", runs: true, vin: "", transport: "", photos: [] }] }) };
  assert.equal(draftConflictsWithUrl(withCar, { linkedCountryId: "", startWithCar: true }), false);
});

// ---------------------------------------------------------------------------

const ctx = (options: RequestOption[], extra: { onlyBusinessId?: string; nowMs?: number } = {}) =>
  ({ options, onlyBusinessId: extra.onlyBusinessId ?? "", sender: { name: "", phone: "" }, nowMs: extra.nowMs ?? NOW });
const load = (draft: SendDraft, step: string) => parseDraft(serializeDraft(draft, step, "all", NOW), "all", NOW) as NonNullable<ReturnType<typeof parseDraft>>;

test("restoring keeps what is still offered and lands on the saved step", () => {
  const options = [option("a"), option("b")];
  const draft = draftWith({
    lines: [LINES[0]],
    handoff: "bring_in",
    businessId: "a",
    locationId: "bronx",
    plannedDate: "2026-11-05",
    plannedWindow: "10:00-12:00",
    receiverName: "Mariama",
  });
  const out = restoreDraft(load(draft, "people"), ctx(options));
  assert.equal(out.step, "people");
  assert.equal(out.draft.businessId, "a");
  assert.equal(out.draft.plannedDate, "2026-11-05");
  assert.equal(out.draft.receiverName, "Mariama");
  assert.equal(out.dropped, false);
});

test("a language switch keeps a country nobody ships to yet; a later visit does not land on it", () => {
  const saved = load(draftWith({ countryId: "mali", lines: [] }), "where");
  const switched = restoreDraft(saved, { ...ctx([option("a")]), keepUncovered: true });
  assert.equal(switched.draft.countryId, "mali");
  assert.equal(switched.step, "where");
  assert.equal(restoreDraft(saved, ctx([option("a")])).draft.countryId, "");
  // A business's own link never shows that screen.
  assert.equal(restoreDraft(saved, { ...ctx([option("a")], { onlyBusinessId: "a" }), keepUncovered: true }).draft.countryId, "");
});

test("a country nobody ships to any more starts over at the first step", () => {
  const out = restoreDraft(load(draftWith({ countryId: "atlantis", handoff: "bring_in" }), "compare"), ctx([option("a")]));
  assert.equal(out.step, "where");
  assert.equal(out.draft.countryId, "");
  assert.deepEqual(out.draft.lines, []);
});

test("a business that no longer takes it is cleared and the customer lands back on compare", () => {
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "gone", locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" });
  const out = restoreDraft(load(draft, "people"), ctx([option("a"), option("b")]));
  assert.equal(out.step, "compare");
  assert.equal(out.draft.businessId, "");
  assert.equal(out.draft.plannedDate, "");
});

test("a business's own link keeps that business", () => {
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "", locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" });
  const out = restoreDraft(load(draft, "people"), ctx([option("a")], { onlyBusinessId: "a" }));
  assert.equal(out.draft.businessId, "a");
  assert.equal(out.step, "people");
});

test("a day already past is dropped, and the customer lands on the step that needs a day", () => {
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "a", locationId: "bronx", plannedDate: "2026-10-30", plannedWindow: "10:00-12:00" });
  const out = restoreDraft(load(draft, "people"), ctx([option("a"), option("b")]));
  assert.equal(out.draft.plannedDate, "");
  assert.equal(out.draft.plannedWindow, "");
  assert.equal(out.step, "when");
});

test("lines the businesses no longer price are dropped and the customer lands on the items", () => {
  const noBarrels = [option("a", "guinea", { barrelPriceCents: null })];
  const out = restoreDraft(load(draftWith({ lines: [LINES[0]], handoff: "bring_in" }), "compare"), ctx(noBarrels));
  assert.equal(out.dropped, true);
  assert.equal(out.step, "items");
  assert.deepEqual(out.draft.lines, []);
});

test("a barrel stays when only its price is hidden (docs/HIDE_BARREL_PRICES.md)", () => {
  const hidden = [option("a", "guinea", { barrelPriceCents: null, takesBarrels: true })];
  const out = restoreDraft(load(draftWith({ lines: [LINES[0]], handoff: "bring_in" }), "compare"), ctx(hidden));
  assert.equal(out.dropped, false);
  assert.deepEqual(out.draft.lines, [LINES[0]]);
});

test("a pickup comes back at the hand-off step, to fetch its fees again", () => {
  const options = [option("a", "guinea", { collect: { available: true, areas: "Bronx" } }), option("b", "guinea", { collect: { available: true, areas: "Bronx" } })];
  const draft = draftWith({ lines: [LINES[0]], handoff: "collect", pickupAddress: "1 Main St, Bronx", businessId: "a" });
  assert.equal(restoreDraft(load(draft, "compare"), ctx(options)).step, "handoff");
});

test("restoring a restored draft changes nothing", () => {
  const options = [option("a"), option("b")];
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "a", locationId: "bronx", plannedDate: "2026-10-30", plannedWindow: "10:00-12:00" });
  const first = restoreDraft(load(draft, "people"), ctx(options));
  const second = restoreDraft(load(first.draft, first.step), ctx(options));
  assert.deepEqual(second.draft, first.draft);
  assert.equal(second.step, first.step);
});

test("with one business left, it is the chosen one and the customer is not sent back to compare", () => {
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "", locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" });
  const out = restoreDraft(load(draft, "people"), ctx([option("a")]));
  assert.equal(out.draft.businessId, "a");
  assert.equal(out.step, "people");
});

test("a language switch flag is good once, for the same form, for 60 seconds", async () => {
  const { LANG_SWITCH_KEY, markLangSwitch, takeLangSwitch, langSwitchFresh } = await import("./package-draft-store.ts");
  const map = new Map<string, string>();
  const storage: DraftStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
  markLangSwitch(storage, "", 1_000);
  assert.ok(map.has(LANG_SWITCH_KEY));
  assert.equal(takeLangSwitch(storage, "", 30_000), true);
  assert.equal(takeLangSwitch(storage, "", 30_000), false, "taken once");
  markLangSwitch(storage, "", 1_000);
  assert.equal(takeLangSwitch(storage, "", 1_000 + 61_000), false, "older than 60 s: the normal banner instead");
  markLangSwitch(storage, "", 1_000);
  assert.equal(takeLangSwitch(storage, "a-business", 2_000), false, "another form's flag");
  assert.equal(langSwitchFresh("not json", "", 0), false);
  assert.equal(takeLangSwitch(null, "", 0), false);
});

test("restoring at an early step still brings back the items and the chosen day", () => {
  const draft = draftWith({ lines: [LINES[0]], handoff: "bring_in", businessId: "a", locationId: "bronx", plannedDate: "2026-11-05", plannedWindow: "10:00-12:00" });
  const out = restoreDraft(load(draft, "where"), ctx([option("a"), option("b")]));
  assert.equal(out.step, "where");
  assert.deepEqual(out.draft.lines.map((line) => line.key), [LINES[0].key]);
  assert.equal(out.draft.plannedDate, "2026-11-05");
  assert.equal(out.draft.plannedWindow, "10:00-12:00");
  assert.equal(out.draft.handoff, "bring_in");
});
