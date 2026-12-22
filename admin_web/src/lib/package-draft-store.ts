/**
 * Device-only autosave of the customer's "Send a package or a car" form
 * (owner, 2026-12-15). Until now the whole draft lived in React state, so a
 * reload, a phone call or a discarded tab lost everything.
 *
 * What is kept: the `SendDraft` and the step, in the browser's localStorage,
 * under `laawol.pkr.draft.v1.<scope>` (scope = the business id of a business's
 * own link, else "all"). Never sent anywhere. What is not: photos (File
 * objects and their previews cannot be restored; the customer is told to add
 * them again, only when they had some).
 *
 * Pure: storage and the clock are passed in; nothing here throws, whatever
 * the storage does (private mode, full disk, hand-edited values).
 */

import { INSIDE_ELECTRONICS, INSIDE_LIMIT, isCondition, isInsideId, type InsideDraft } from "./package-inside.ts";
import { isBoxSizeId } from "./package-box.ts";
import {
  buildCatalog,
  catalogWeightUnit,
  compareRows,
  emptySendDraft,
  handoffProblems,
  itemsProblems,
  modeOptions,
  startMode,
  whenProblems,
  type BasketLine,
  type SendDraft,
  type ShipMode,
} from "./package-compare.ts";
import { carsOffered } from "./package-cars.ts";
import { readNeededBy } from "./arrive-by.ts";
import { needsWaitlist } from "./country-waitlist.ts";
import { dateKeyValid, todayKeyIn, type RequestOption } from "./package-requests.ts";

/** The storage key prefix; the scope follows. Bump the version when the shape changes. */
export const DRAFT_KEY = "laawol.pkr.draft.v1";
export const DRAFT_VERSION = 1;
/** A draft older than this is ignored and deleted. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type DraftStep = "where" | "items" | "handoff" | "compare" | "when" | "people";
/** The form's steps in the order a customer meets them. */
export const DRAFT_STEPS: readonly DraftStep[] = ["where", "items", "handoff", "compare", "when", "people"];

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type StoredShape = {
  v: number;
  savedAtMs: number;
  scope: string;
  step: DraftStep;
  hadPhotos: boolean;
  draft: SendDraft;
};

/** A draft read back and checked. */
export type LoadedDraft = { savedAtMs: number; step: DraftStep; hadPhotos: boolean; draft: SendDraft };

const MAX_TEXT = 600;

export function draftKey(scope: string): string {
  const clean = String(scope ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  return `${DRAFT_KEY}.${clean || "all"}`;
}

/** The browser's localStorage, or null where it is blocked. */
export function draftStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Nothing worth keeping yet: no country chosen and nothing in the basket. */
export function draftIsEmpty(draft: Pick<SendDraft, "countryId" | "lines">): boolean {
  return !draft.countryId && draft.lines.length === 0;
}

/**
 * A kept draft that is only the first screen (a country, nothing in the
 * basket): the customer did no work yet, so asking "Continue where you left
 * off?" would be noise. It is put back without a banner.
 */
export function draftIsOnlyFirstStep(loaded: { step: string; draft: Pick<SendDraft, "lines"> }): boolean {
  return loaded.step === "where" && loaded.draft.lines.length === 0;
}

/** A line as stored: its photos are dropped (they are files on this tab only). */
function lineForStorage(line: BasketLine): BasketLine {
  return line.type === "other" || line.type === "box" || line.type === "car" ? { ...line, photos: [] } : line;
}

function hasPhotos(lines: readonly BasketLine[]): boolean {
  return lines.some((line) => (line.type === "other" || line.type === "box") && line.photos.length > 0);
}

/** The text to store, or null when there is nothing to keep. */
export function serializeDraft(draft: SendDraft, step: string, scope: string, nowMs: number): string | null {
  if (draftIsEmpty(draft)) return null;
  const saved: DraftStep = (DRAFT_STEPS as readonly string[]).includes(step) ? (step as DraftStep) : "where";
  const shape: StoredShape = {
    v: DRAFT_VERSION,
    savedAtMs: nowMs,
    scope: String(scope ?? "") || "all",
    step: saved,
    hadPhotos: hasPhotos(draft.lines),
    draft: { ...draft, lines: draft.lines.map(lineForStorage) },
  };
  try {
    return JSON.stringify(shape);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Reading it back: every field is checked; anything off drops the whole draft.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const str = (value: unknown): string | null => (typeof value === "string" && value.length <= MAX_TEXT ? value : null);
const int = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;

function readLine(raw: unknown): BasketLine | null {
  if (!isRow(raw)) return null;
  const key = str(raw.key);
  if (!key) return null;
  switch (raw.type) {
    case "item": {
      const catalogKey = str(raw.catalogKey), label = str(raw.label), categoryId = str(raw.categoryId), quantity = int(raw.quantity, 1, 999);
      return catalogKey !== null && label !== null && categoryId !== null && quantity !== null ? { key, type: "item", catalogKey, label, categoryId, quantity } : null;
    }
    case "barrel": {
      const quantity = int(raw.quantity, 1, 999);
      return quantity !== null ? { key, type: "barrel", quantity } : null;
    }
    case "weight": {
      const categoryId = str(raw.categoryId), weightLb = str(raw.weightLb), sizePreset = str(raw.sizePreset);
      if (categoryId === null || weightLb === null || sizePreset === null || (raw.weightUnit !== "lb" && raw.weightUnit !== "kg")) return null;
      return { key, type: "weight", categoryId, weightLb, weightUnit: raw.weightUnit, sizePreset };
    }
    case "other": {
      const description = str(raw.description);
      if (description === null || (raw.kind !== "box" && raw.kind !== "other")) return null;
      const inside = readInsideDraft(raw.inside);
      return { key, type: "other", kind: raw.kind, description, photos: [], ...(inside ? { inside } : {}) };
    }
    case "box": {
      const quantity = int(raw.quantity, 1, 999);
      if (quantity === null || !isBoxSizeId(raw.boxSize)) return null;
      let dims: { l: number; w: number; h: number } | null = null;
      if (raw.dims !== null && raw.dims !== undefined) {
        const d = raw.dims;
        if (!isRow(d) || ![d.l, d.w, d.h].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1000)) return null;
        dims = { l: d.l as number, w: d.w as number, h: d.h as number };
      }
      return { key, type: "box", boxSize: raw.boxSize, dims, quantity, photos: [] };
    }
    case "car": {
      const make = str(raw.make), model = str(raw.model), year = str(raw.year), vin = str(raw.vin);
      if (make === null || model === null || year === null || vin === null || typeof raw.runs !== "boolean") return null;
      if (raw.transport !== "" && raw.transport !== "open" && raw.transport !== "enclosed") return null;
      return { key, type: "car", make, model, year, runs: raw.runs, vin, transport: raw.transport, photos: [] };
    }
    default:
      return null;
  }
}

/** A kept "what is inside" read back; anything that does not read is dropped (the customer taps again). */
function readInsideDraft(raw: unknown): InsideDraft | null {
  if (!isRow(raw) || !Array.isArray(raw.picks)) return null;
  const picks = raw.picks.filter(isInsideId).filter((id, i, all) => all.indexOf(id) === i);
  const counts: InsideDraft["counts"] = {};
  const paid: InsideDraft["paid"] = {};
  const model: NonNullable<InsideDraft["model"]> = {};
  const condition: NonNullable<InsideDraft["condition"]> = {};
  for (const id of INSIDE_ELECTRONICS) {
    const n = isRow(raw.counts) ? int(raw.counts[id], 1, INSIDE_LIMIT.quantity) : null;
    if (n !== null) counts[id] = n;
    const typed = isRow(raw.paid) ? str(raw.paid[id]) : null;
    if (typed !== null) paid[id] = typed;
    const which = isRow(raw.model) ? str(raw.model[id]) : null;
    if (which) model[id] = which.slice(0, INSIDE_LIMIT.model);
    const state = isRow(raw.condition) ? raw.condition[id] : null;
    if (isCondition(state)) condition[id] = state;
  }
  return {
    picks,
    counts,
    paid,
    ...(Object.keys(model).length ? { model } : {}),
    ...(Object.keys(condition).length ? { condition } : {}),
    otherText: str(raw.otherText) ?? "",
    weight: str(raw.weight) ?? "",
    weightUnit: raw.weightUnit === "kg" ? "kg" : "lb",
  };
}

/** The text read back as a checked draft, or null (too old, another version or scope, or not a draft). */
export function parseDraft(raw: string | null | undefined, scope: string, nowMs: number): LoadedDraft | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRow(parsed) || parsed.v !== DRAFT_VERSION) return null;
    const savedAtMs = Number(parsed.savedAtMs);
    if (!Number.isFinite(savedAtMs) || nowMs - savedAtMs > DRAFT_MAX_AGE_MS || savedAtMs > nowMs + 60_000) return null;
    if (String(parsed.scope ?? "") !== (String(scope ?? "") || "all")) return null;
    if (!(DRAFT_STEPS as readonly string[]).includes(String(parsed.step))) return null;
    const d = parsed.draft;
    if (!isRow(d) || !Array.isArray(d.lines) || d.lines.length > 100) return null;
    const lines: BasketLine[] = [];
    for (const rawLine of d.lines) {
      const line = readLine(rawLine);
      if (!line) return null;
      lines.push(line);
    }
    const text = (name: string): string | null => str(d[name]);
    const countryId = text("countryId"), pickupAddress = text("pickupAddress"), businessId = text("businessId"), locationId = text("locationId");
    const plannedDate = text("plannedDate"), plannedWindow = text("plannedWindow"), pickupDate = text("pickupDate"), pickupWindow = text("pickupWindow");
    const pickupNote = text("pickupNote"), senderName = text("senderName"), senderPhone = text("senderPhone"), receiverName = text("receiverName"), receiverPhone = text("receiverPhone");
    const fields = [countryId, pickupAddress, businessId, locationId, plannedDate, plannedWindow, pickupDate, pickupWindow, pickupNote, senderName, senderPhone, receiverName, receiverPhone];
    if (fields.some((value) => value === null)) return null;
    if (d.shipMode !== "sea" && d.shipMode !== "air") return null;
    if (d.handoff !== "" && d.handoff !== "bring_in" && d.handoff !== "collect") return null;
    const draft: SendDraft = {
      countryId: countryId as string,
      shipMode: d.shipMode,
      lines,
      handoff: d.handoff,
      pickupAddress: pickupAddress as string,
      businessId: businessId as string,
      locationId: locationId as string,
      plannedDate: plannedDate as string,
      plannedWindow: plannedWindow as string,
      pickupDate: pickupDate as string,
      pickupWindow: pickupWindow as string,
      pickupNote: pickupNote as string,
      senderName: senderName as string,
      senderPhone: senderPhone as string,
      receiverName: receiverName as string,
      receiverPhone: receiverPhone as string,
      // "When do you need it?" survives the language button (12/22/2026: it fell back to "No rush").
      neededBy: readNeededBy(d.neededBy),
    };
    if (draftIsEmpty(draft)) return null;
    return { savedAtMs, step: parsed.step as DraftStep, hadPhotos: parsed.hadPhotos === true, draft };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The storage side (best effort: never throws).
// ---------------------------------------------------------------------------

/** Keeps the draft. Returns whether it was written (false for an empty draft or blocked storage). */
export function saveDraft(storage: DraftStorage | null | undefined, draft: SendDraft, step: string, scope: string, nowMs: number): boolean {
  if (!storage) return false;
  try {
    const text = serializeDraft(draft, step, scope, nowMs);
    if (!text) return false;
    storage.setItem(draftKey(scope), text);
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage: DraftStorage | null | undefined, scope: string): void {
  if (!storage) return;
  try {
    storage.removeItem(draftKey(scope));
  } catch {
    // Blocked storage: nothing was kept to clear.
  }
}

/** The kept draft; one that is too old, from another version or that fails the checks is deleted. */
export function loadDraft(storage: DraftStorage | null | undefined, scope: string, nowMs: number): LoadedDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftKey(scope));
    if (raw === null) return null;
    const loaded = parseDraft(raw, scope, nowMs);
    if (!loaded) clearDraft(storage, scope);
    return loaded;
  } catch {
    return null;
  }
}

/**
 * Whether the page was opened with an intent of its own that the kept draft
 * must not override: a link to another country (`?to=`), or the old car link
 * when the draft has no car. (A different business link is a different scope.)
 */
export function draftConflictsWithUrl(
  saved: Pick<LoadedDraft, "draft">,
  link: { linkedCountryId: string; startWithCar: boolean },
): boolean {
  if (link.linkedCountryId && saved.draft.countryId && link.linkedCountryId !== saved.draft.countryId) return true;
  if (link.startWithCar && !saved.draft.lines.some((line) => line.type === "car")) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Restoring: what is still valid today, and the earliest step that needs an answer.
// ---------------------------------------------------------------------------

export type RestoreContext = {
  options: readonly RequestOption[];
  /** The business of a business's own link, else "". */
  onlyBusinessId: string;
  sender: { name?: string; phone?: string };
  nowMs: number;
  /** A language switch: the customer is still on a country nobody ships to yet ("We’re working on it"). */
  keepUncovered?: boolean;
  /** Company names are hidden (docs/HIDE_BUSINESS_NAMES.md): no comparison and no day to pick, "handoff" leads to "people". */
  namesHidden?: boolean;
};

export type Restored = { draft: SendDraft; step: DraftStep; dropped: boolean };

function stepIndex(step: DraftStep): number {
  return DRAFT_STEPS.indexOf(step);
}

/**
 * The kept draft against what is offered now. A country no longer offered
 * starts over at "where"; lines the business list no longer prices are
 * dropped; a business that no longer takes it, and days already past, are
 * cleared. The step is the saved one, or the earliest step before it that
 * needs an answer again. A pickup needs its fees fetched again, so it comes
 * back at "handoff" rather than past it. Idempotent: restoring a restored
 * draft changes nothing.
 */
export function restoreDraft(loaded: LoadedDraft, ctx: RestoreContext): Restored {
  const saved = loaded.draft;
  const sender = { name: saved.senderName || ctx.sender.name || "", phone: saved.senderPhone || ctx.sender.phone || "" };
  const base = { ...emptySendDraft(sender), receiverName: saved.receiverName, receiverPhone: saved.receiverPhone, businessId: ctx.onlyBusinessId };
  if (!ctx.options.some((option) => option.country.id === saved.countryId)) {
    const uncovered = ctx.keepUncovered === true && !ctx.onlyBusinessId && needsWaitlist(ctx.options, saved.countryId);
    return { draft: uncovered ? { ...base, countryId: saved.countryId } : base, step: "where", dropped: saved.lines.length > 0 };
  }
  // The mode first: where nobody ships by sea any more, start on Air.
  let mode: ShipMode = saved.shipMode;
  let modeChanged = false;
  if (modeOptions(ctx.options, saved.countryId, mode).length === 0) {
    mode = startMode(ctx.options, saved.countryId);
    modeChanged = true;
  }
  const modeOpts = modeOptions(ctx.options, saved.countryId, mode);
  const catalog = buildCatalog(modeOpts, mode, catalogWeightUnit(modeOpts, ctx.onlyBusinessId));
  const carsOk = carsOffered(modeOpts, mode);
  const keep = (line: BasketLine): boolean => {
    switch (line.type) {
      case "item": return catalog.items.some((entry) => entry.key === line.catalogKey);
      case "barrel": return catalog.barrel;
      case "weight": return catalog.categories.includes(line.categoryId);
      case "box": return mode === "sea";
      case "car": return carsOk;
      default: return true;
    }
  };
  const lines = modeChanged ? [] : saved.lines.filter(keep);
  const dropped = modeChanged ? saved.lines.length > 0 : lines.length !== saved.lines.length;

  let draft: SendDraft = {
    ...base,
    countryId: saved.countryId,
    shipMode: mode,
    lines,
    handoff: saved.handoff,
    pickupAddress: saved.pickupAddress,
    locationId: saved.locationId,
    plannedDate: saved.plannedDate,
    plannedWindow: saved.plannedWindow,
    pickupDate: saved.pickupDate,
    pickupWindow: saved.pickupWindow,
    pickupNote: saved.pickupNote,
    businessId: ctx.onlyBusinessId || saved.businessId,
    neededBy: saved.neededBy ?? null,
  };

  // Nobody to choose and no day to pick: who is asked is the server's answer, the day comes after a price.
  if (ctx.namesHidden && !ctx.onlyBusinessId) {
    draft = { ...draft, businessId: "", locationId: "", plannedDate: "", plannedWindow: "", pickupDate: "", pickupWindow: "" };
    const open: DraftStep = dropped || itemsProblems(lines, mode).length > 0 ? "items" : handoffProblems(draft).length > 0 ? "handoff" : "people";
    // A form kept on a step this path does not have had answered everything before it.
    const reached: DraftStep = loaded.step === "compare" || loaded.step === "when" ? "people" : loaded.step;
    return { draft, step: stepIndex(reached) < stepIndex(open) ? reached : open, dropped };
  }

  // The business: still among those that take this basket, and not blocked.
  const rows = draft.handoff ? compareRows(ctx.options, { countryId: draft.countryId, mode, lines, handoff: draft.handoff, quotes: [] }) : [];
  // With exactly one business that takes it, it is the answer (the compare step ticks it for the customer).
  const soleRow = rows.length === 1 && !rows[0].blocked ? rows[0] : null;
  const chosenRow = rows.find((row) => row.businessId === draft.businessId && !row.blocked) ?? soleRow;
  if (chosenRow && !ctx.onlyBusinessId) draft = { ...draft, businessId: chosenRow.businessId };
  if (!ctx.onlyBusinessId && !chosenRow) draft = { ...draft, businessId: "", locationId: "", plannedDate: "", plannedWindow: "" };
  const option = chosenRow?.option ?? null;
  if (option && draft.locationId && !option.bringIn.locations.some((spot) => spot.id === draft.locationId)) {
    draft = { ...draft, locationId: "", plannedDate: "", plannedWindow: "" };
  }

  // Days already past are dropped (with their window).
  const today = todayKeyIn(option?.timeZone || "America/New_York", ctx.nowMs);
  const stale = (key: string) => Boolean(key) && (!dateKeyValid(key) || key < today);
  if (stale(draft.plannedDate)) draft = { ...draft, plannedDate: "", plannedWindow: "" };
  if (stale(draft.pickupDate)) draft = { ...draft, pickupDate: "", pickupWindow: "" };

  // The earliest step that needs an answer, up to the one the customer was on.
  const satisfied: Record<DraftStep, boolean> = {
    where: true,
    items: !dropped && itemsProblems(draft.lines, draft.shipMode).length === 0,
    handoff: handoffProblems(draft).length === 0,
    compare: Boolean(ctx.onlyBusinessId) || Boolean(chosenRow),
    when: Boolean(option) && whenProblems(draft, option, ctx.nowMs).length === 0,
    people: true,
  };
  let step: DraftStep = loaded.step;
  for (const candidate of DRAFT_STEPS) {
    if (stepIndex(candidate) >= stepIndex(loaded.step)) break;
    if (!satisfied[candidate]) {
      step = candidate;
      break;
    }
  }
  // Pickup fees are fetched when "Continue" is pressed on the handoff step.
  if (draft.handoff === "collect" && stepIndex(step) > stepIndex("handoff")) step = "handoff";
  // A step past the answers is never landed on with the answers missing (the "when" step, with no day).
  if (step === "people" && !satisfied.when) step = ctx.onlyBusinessId || chosenRow ? "when" : "compare";
  return { draft, step, dropped };
}

// ---------------------------------------------------------------------------
// The language switch (EN <-> FR reloads the page): the form is saved at once,
// flagged, and the reload that follows restores it without asking.
// ---------------------------------------------------------------------------

export const LANG_SWITCH_KEY = "laawol.pkr.langswitch.v1";
/** A language switch's flag is good for this long. */
export const LANG_SWITCH_MAX_AGE_MS = 60 * 1000;
/** The event the language button fires before it reloads the page. */
export const LANG_SWITCH_EVENT = "laawol:language-switch";

/** Whether a stored flag is for this scope and younger than 60 seconds (pure). */
export function langSwitchFresh(raw: string | null | undefined, scope: string, nowMs: number): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { at?: unknown; scope?: unknown };
    const at = Number(parsed.at);
    return Number.isFinite(at) && parsed.scope === draftKey(scope) && nowMs - at >= 0 && nowMs - at <= LANG_SWITCH_MAX_AGE_MS;
  } catch {
    return false;
  }
}

/** Flags the kept draft as saved for a language switch. */
export function markLangSwitch(storage: DraftStorage | null | undefined, scope: string, nowMs: number): void {
  if (!storage) return;
  try {
    storage.setItem(LANG_SWITCH_KEY, JSON.stringify({ at: nowMs, scope: draftKey(scope) }));
  } catch {
    // Blocked storage: the form comes back through the normal offer.
  }
}

/** Reads and removes the flag: true once, and only within 60 seconds of the switch. */
export function takeLangSwitch(storage: DraftStorage | null | undefined, scope: string, nowMs: number): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(LANG_SWITCH_KEY);
    storage.removeItem(LANG_SWITCH_KEY);
    return langSwitchFresh(raw, scope, nowMs);
  } catch {
    return false;
  }
}
