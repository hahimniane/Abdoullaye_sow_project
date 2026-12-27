// What a customer has typed in "Send a package" but not sent (docs/UNSENT_REQUESTS.md §1 and §3): the saver that
// sends it to the server as they go, and the box keys of the two forms. Pure: the network call and the timers are
// passed in. Saving is fire and forget; it never blocks or slows the form and never shows an error.

import { callingCodeOptionForCountry, phoneFieldCountry, phoneFieldNationalNumber, phoneFromTyped } from "./calling-code-catalog.ts";
import type { BasketLine, SendDraft } from "./package-compare.ts";
import { newIdempotencyKey } from "./package-requests.ts";
import { CONTENT_LABELS, contentCount, type ContentId, type ToUsDraft } from "./to-us-route.ts";

/** The server callable and its action (saving is folded into the options callable); written only here. */
export const SAVE_DRAFT_CALLABLE = "listPackageRequestOptions";
export const SAVE_DRAFT_ACTION = "saveDraft";
export const DRAFT_DEBOUNCE_MS = 4000;
const MAX_VALUE = 500;
const MAX_KEYS = 80;
const MAX_QUEUED_ERRORS = 40;

export type DraftForm = "to_africa" | "to_us";
export type DraftFields = Record<string, string>;
export type DraftSaveRequest = {
  action: typeof SAVE_DRAFT_ACTION;
  draftId: string;
  form: DraftForm;
  source: "web";
  platform: "web";
  appVersion: "";
  lang: "en" | "fr";
  step: string;
  fields: DraftFields;
  errors: { step: string; codes: string[] }[];
};

export type DraftSaver = ReturnType<typeof createDraftSaver>;

export function createDraftSaver(options: {
  form: DraftForm;
  lang: "en" | "fr";
  /** The form's first screen: nothing is saved while the person is still on it for the first time. */
  firstStep: string;
  send: (request: DraftSaveRequest) => unknown;
  newId?: () => string;
  delayMs?: number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}) {
  const newId = options.newId ?? (() => newIdempotencyKey());
  const delay = options.delayMs ?? DRAFT_DEBOUNCE_MS;
  const setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let draftId = newId();
  let step = options.firstStep;
  let fields: DraftFields = {};
  let engaged = false;
  let dirty = false;
  let timer: unknown = null;
  let errors: DraftSaveRequest["errors"] = [];
  // Keys the server holds: one that empties is sent as "" so it is cleared there too.
  let savedKeys = new Set<string>();
  // What was just sent: the same answers on screen again (browser Back) are not a new unsent request.
  let sentFields = "";

  function cancel() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function save() {
    cancel();
    if (!engaged) return;
    const out: DraftFields = {};
    for (const key of savedKeys) out[key] = "";
    Object.assign(out, fields);
    savedKeys = new Set(Object.keys(fields));
    const queued = errors;
    errors = [];
    dirty = false;
    const failed = () => {
      errors = [...queued, ...errors].slice(-MAX_QUEUED_ERRORS);
      dirty = true;
    };
    try {
      const result = options.send({ action: SAVE_DRAFT_ACTION, draftId, form: options.form, source: "web", platform: "web", appVersion: "", lang: options.lang, step, fields: out, errors: queued });
      void Promise.resolve(result).catch(failed);
    } catch {
      failed();
    }
  }

  return {
    draftId: () => draftId,
    /** The screen and the boxes as they are now. A new screen saves at once, typing 4 s after the last key. */
    update(nextStep: string, nextFields: DraftFields) {
      const stepChanged = nextStep !== step;
      const serialized = JSON.stringify(nextFields);
      const fieldsChanged = serialized !== JSON.stringify(fields);
      step = nextStep;
      fields = nextFields;
      if (!engaged) {
        if (step === options.firstStep || (sentFields && serialized === sentFields)) return;
        engaged = true;
        sentFields = "";
        save();
        return;
      }
      if (stepChanged) {
        save();
      } else if (fieldsChanged) {
        dirty = true;
        cancel();
        timer = setTimer(save, delay);
      }
    },
    /** Continue or Send was refused, on the page or by the server, with these reason codes. */
    refused(atStep: string, codes: readonly string[]) {
      if (codes.length === 0) return;
      errors = [...errors, { step: atStep, codes: [...codes] }].slice(-MAX_QUEUED_ERRORS);
      dirty = true;
      save();
    },
    /** The page is hidden or the form goes away: one save if anything changed. */
    flush() {
      if (dirty) save();
    },
    /** Send succeeded: the next thing typed belongs to a new draft. */
    sent() {
      cancel();
      draftId = newId();
      engaged = false;
      dirty = false;
      errors = [];
      savedKeys = new Set();
      sentFields = JSON.stringify(fields);
      step = options.firstStep;
    },
  };
}

// ---------------------------------------------------------------------------
// The box keys (contract §1). Empty boxes are left out.
// ---------------------------------------------------------------------------

/** What was typed in a phone box, and the country showing, before the number is put together. */
export type TypedPhone = { raw: string; country: string };

function clean(entries: Record<string, string>): DraftFields {
  const out: DraftFields = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value && Object.keys(out).length < MAX_KEYS) out[key] = value.slice(0, MAX_VALUE);
  }
  return out;
}

export function phoneDraftFields(prefix: "sender" | "receiver", value: string, initialCountry: string, typed?: TypedPhone): DraftFields {
  const kept = typed ? callingCodeOptionForCountry(typed.country) : undefined;
  // The typed text counts only while it still makes the number in the draft (a restore or a prefill replaces it).
  const own = typed && kept && phoneFromTyped(typed.raw, kept, kept.code) === value ? { raw: typed.raw, option: kept } : null;
  const option = own?.option ?? callingCodeOptionForCountry(phoneFieldCountry(value, null, initialCountry));
  const raw = own ? own.raw : option ? phoneFieldNationalNumber(value, option) : value;
  if (!value && !raw) return {};
  return clean({ [`${prefix}Phone`]: value, [`${prefix}PhoneRaw`]: raw, [`${prefix}Country`]: option?.code ?? "" });
}

type Phones = { sender?: TypedPhone; receiver?: TypedPhone };

function neededText(needed: { date: string; reason: string } | null | undefined): string {
  return needed?.date ? `${needed.date} (${needed.reason})` : "";
}

function insideText(line: Extract<BasketLine, { type: "other" }>): string {
  const inside = line.inside;
  const words = inside
    ? [...inside.picks.filter((pick) => pick !== "other"), inside.otherText, inside.weight ? `${inside.weight} ${inside.weightUnit}` : ""]
    : [];
  return [line.description, ...words].map((word) => String(word ?? "").trim()).filter(Boolean).join(", ");
}

/** One line per item: "kind x count - what they typed". */
function itemLine(line: BasketLine): string {
  const row = (kind: string, count: number, words: string) => `${kind} x ${count}${words ? ` - ${words}` : ""}`;
  switch (line.type) {
    case "barrel":
      return row("barrel", line.quantity, "");
    case "item":
      return row("item", line.quantity, line.label);
    case "weight":
      return row("weight", 1, [line.categoryId, line.weightLb ? `${line.weightLb} ${line.weightUnit}` : line.sizePreset].filter(Boolean).join(", "));
    case "box":
      return row("box", line.quantity, line.dims ? `${Object.values(line.dims).join("x")} in` : line.boxSize);
    case "car":
      return row("car", 1, [line.year, line.make, line.model, line.vin, line.runs ? "" : "does not run", line.transport].filter(Boolean).join(" "));
    default:
      return row(line.kind, 1, insideText(line));
  }
}

function electronicText<T>(lines: readonly BasketLine[], read: (inside: NonNullable<Extract<BasketLine, { type: "other" }>["inside"]>, id: "phone" | "laptop" | "tablet" | "electronics") => T | undefined): string {
  const out: string[] = [];
  for (const line of lines) {
    if (line.type !== "other" || !line.inside) continue;
    for (const id of ["phone", "laptop", "tablet", "electronics"] as const) {
      const value = read(line.inside, id);
      if (value) out.push(`${id}: ${String(value)}`);
    }
  }
  return out.join("; ");
}

export function toAfricaDraftFields(input: {
  draft: SendDraft;
  /** The chosen country's and business's names as on screen. */
  countryName: string;
  businessName: string;
  /** The customer's own answer to "Sea or Air?". */
  shipMode: string;
  receiverCountry: string;
  phones?: Phones;
}): DraftFields {
  const { draft, phones } = input;
  const lines = draft.lines;
  const car = lines.find((line) => line.type === "car");
  const photos = lines.reduce((sum, line) => sum + ("photos" in line ? line.photos.length : 0), 0);
  return clean({
    fromCountry: draft.countryId ? "USA" : "",
    toCountry: input.countryName,
    shipMode: input.shipMode,
    items: lines.map(itemLine).join("\n"),
    itemsOther: lines.map((line) => (line.type === "other" ? insideText(line) : "")).filter(Boolean).join("; "),
    carYear: car?.type === "car" ? car.year : "",
    carMake: car?.type === "car" ? car.make : "",
    carModel: car?.type === "car" ? car.model : "",
    carVin: car?.type === "car" ? car.vin : "",
    weight: lines.map((line) => (line.type === "weight" && line.weightLb ? `${line.weightLb} ${line.weightUnit}` : "")).filter(Boolean).join("; "),
    pricePaid: electronicText(lines, (inside, id) => (inside.paid[id] ? `${inside.paid[id]} ${inside.currency?.[id] ?? "USD"}` : "")),
    deviceModel: electronicText(lines, (inside, id) => inside.model?.[id]),
    deviceCondition: electronicText(lines, (inside, id) => inside.condition?.[id]),
    photos: photos ? String(photos) : "",
    handoff: draft.handoff,
    pickupAddress: draft.pickupAddress,
    business: input.businessName,
    plannedDay: draft.plannedDate,
    plannedTime: draft.plannedWindow,
    pickupDay: draft.pickupDate,
    pickupTime: draft.pickupWindow,
    note: draft.pickupNote,
    arriveBy: neededText(draft.neededBy),
    senderName: draft.senderName,
    ...phoneDraftFields("sender", draft.senderPhone, "US", phones?.sender),
    receiverName: draft.receiverName,
    ...phoneDraftFields("receiver", draft.receiverPhone, input.receiverCountry, phones?.receiver),
  });
}

export function toUsDraftFields(input: {
  draft: ToUsDraft;
  originName: string;
  originCallingCountry: string;
  businessName: string;
  phones?: Phones;
}): DraftFields {
  const { draft, phones } = input;
  const { contents } = draft;
  const counted = (Object.keys(CONTENT_LABELS) as ContentId[])
    .filter((id) => contentCount(contents, id) > 0)
    .map((id) => `${id} x ${contentCount(contents, id)}${id === "other" && contents.otherText ? ` - ${contents.otherText}` : ""}`);
  const perDevice = (read: (id: "phone" | "laptop" | "tablet" | "electronics") => string | undefined) =>
    (["phone", "laptop", "tablet", "electronics"] as const)
      .map((id) => (contentCount(contents, id) > 0 && read(id) ? `${id}: ${read(id)}` : ""))
      .filter(Boolean)
      .join("; ");
  return clean({
    startedBy: draft.startedBy,
    payer: draft.payer,
    // Nothing about the route until the first answer.
    fromCountry: draft.startedBy ? input.originName : "",
    toCountry: draft.startedBy ? "USA" : "",
    toCity: draft.receiverCity,
    shipMode: draft.startedBy ? "air" : "",
    senderName: draft.senderName,
    ...phoneDraftFields("sender", draft.senderPhone, input.originCallingCountry, phones?.sender),
    receiverName: draft.receiverName,
    ...phoneDraftFields("receiver", draft.receiverPhone, "US", phones?.receiver),
    receiverState: draft.receiverState,
    receiverCity: draft.receiverCity,
    receiverStreet: draft.receiverStreet,
    receiverApartment: draft.receiverApartment,
    receiverZip: draft.receiverZip,
    handoverWish: draft.handoverWish,
    items: [...counted, ...draft.lines.map(itemLine)].join("\n"),
    itemsOther: contents.otherText,
    weight: contents.weightUnknown ? "I don't know" : contents.weightKg ? `${contents.weightKg} kg` : "",
    pricePaid: perDevice((id) => (contents.paid[id] ? `${contents.paid[id]} ${contents.currency[id] ?? "GNF"}` : "")),
    deviceModel: perDevice((id) => contents.model[id]),
    deviceCondition: perDevice((id) => contents.condition[id]),
    photos: draft.photos.length ? String(draft.photos.length) : "",
    business: input.businessName,
    arriveBy: neededText(draft.neededBy),
  });
}
