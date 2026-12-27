// The console's "Didn't send" list (docs/UNSENT_REQUESTS.md §4): requests people started and never sent, read
// through requestMessages {action: "listDrafts"} (super admin only). Pure. Sentences put together here come in the
// page's language (rendered data-no-translate); fixed words are English and translated by lib/french-dom.ts.

import { telHref, whatsappHref } from "./admin-requests.ts";
import { REQUEST_ERROR_MESSAGES } from "./package-requests.ts";

type Lang = "en" | "fr";
type Row = Record<string, unknown>;

export const DRAFT_DAYS = 30;
export type DraftShow = "open" | "called" | "all";

export type AdminDraft = {
  draftId: string;
  form: string;
  source: string;
  platform: string;
  lang: string;
  createdAtMs: number;
  updatedAtMs: number;
  step: string;
  stepsSeen: { step: string; atMs: number }[];
  fields: Record<string, string>;
  errors: { step: string; codes: string[]; atMs: number }[];
  phones: string[];
  names: string[];
  accountPhone: string;
  accountRole: string;
  status: string;
  called: { atMs: number; note: string } | null;
  sentLater: boolean;
};

const asRow = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string => (typeof value === "string" ? value : "");

/** Every time from listDrafts is epoch milliseconds. */
const ms = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export function parseDrafts(data: unknown): AdminDraft[] {
  return list(asRow(data).drafts).map((raw) => {
    const row = asRow(raw);
    const called = row.called ? asRow(row.called) : null;
    return {
      draftId: str(row.draftId),
      form: str(row.form),
      source: str(row.source),
      platform: str(row.platform),
      lang: str(row.lang),
      createdAtMs: ms(row.createdAt),
      updatedAtMs: ms(row.updatedAt),
      step: str(row.step),
      stepsSeen: list(row.stepsSeen).map((item) => ({ step: str(asRow(item).step), atMs: ms(asRow(item).at) })),
      fields: Object.fromEntries(Object.entries(asRow(row.fields)).filter(([, value]) => str(value) !== "")) as Record<string, string>,
      errors: list(row.errors).map((item) => ({ step: str(asRow(item).step), codes: list(asRow(item).codes).map(str).filter(Boolean), atMs: ms(asRow(item).at) })),
      phones: list(row.phones).map(str).filter(Boolean),
      names: list(row.names).map(str).filter(Boolean),
      accountPhone: str(row.accountPhone),
      accountRole: str(row.accountRole),
      status: str(row.status) || "open",
      called: called ? { atMs: ms(called.at), note: str(called.note) } : null,
      sentLater: row.sentLater === true,
    };
  }).filter((draft) => draft.draftId);
}

/** The server's order (newest activity first), without the rows that do not belong to the filter. */
export function shownDrafts(drafts: readonly AdminDraft[], show: DraftShow): AdminDraft[] {
  return drafts.filter((draft) => show === "all" || (draft.status !== "sent" && (show === "called") === (draft.called !== null)));
}

const digits = (value: string) => value.replace(/\D/g, "");

export type DraftPhone = { phone: string; tel: string; whatsapp: string; account: boolean; complete: boolean; role: "sender" | "receiver" | "" };

/** Whose box a number came from: the sender's or the receiver's (the last digits typed match). */
function phoneRole(number: string, fields: Record<string, string> | undefined): DraftPhone["role"] {
  const tails = (side: string) => [fields?.[`${side}Phone`], fields?.[`${side}PhoneRaw`]]
    .map((value) => digits(String(value ?? "")).replace(/^0+/, ""))
    .filter((tail) => tail.length >= 6);
  if (tails("sender").some((tail) => number.endsWith(tail))) return "sender";
  if (tails("receiver").some((tail) => number.endsWith(tail))) return "receiver";
  return "";
}

/** The call list: every number saved, the account's own marked, the sender's and receiver's named. A number with no "+" is dialed as typed. */
export function draftPhones(draft: Pick<AdminDraft, "phones" | "accountPhone"> & { fields?: Record<string, string> }): DraftPhone[] {
  return draft.phones.map((phone) => {
    const number = digits(phone);
    const complete = phone.startsWith("+");
    return {
      phone,
      tel: complete ? telHref(phone) : number ? `tel:${number}` : "",
      whatsapp: whatsappHref(phone),
      account: number !== "" && number === digits(draft.accountPhone),
      complete,
      role: phoneRole(number, draft.fields),
    };
  });
}

/** "Sat 12/26, 12:30 AM": month first, 12 hours, New York, in both languages (the weekday follows the page). */
export function draftWhen(atMs: number, lang: Lang): string {
  if (!atMs) return "";
  const zone = "America/New_York";
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", { weekday: "short", timeZone: zone }).format(atMs);
  const rest = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: zone }).format(atMs);
  return `${day} ${rest.replace(/\u202f/g, " ")}`;
}

/** "iPhone app", "Android app", "Website". */
export function draftDevice(draft: Pick<AdminDraft, "source" | "platform">, lang: Lang): string {
  if (draft.source !== "app") return lang === "fr" ? "Site web" : "Website";
  const kind = draft.platform === "ios" ? "iPhone" : draft.platform === "android" ? "Android" : "";
  return lang === "fr" ? `Application ${kind}`.trim() : `${kind} app`.trim();
}

export function draftLanguage(draft: Pick<AdminDraft, "lang">, lang: Lang): string {
  if (draft.lang === "fr") return lang === "fr" ? "Écrit en français" : "Writes in French";
  return lang === "fr" ? "Écrit en anglais" : "Writes in English";
}

/** "Guinea → USA · By air" from what was chosen so far, "" when nothing was. */
export function draftRoute(draft: Pick<AdminDraft, "form" | "fields">, lang: Lang): string {
  const fields = draft.fields;
  const from = fields.fromCountry || (draft.form === "to_us" ? (lang === "fr" ? "Guinée" : "Guinea") : "USA");
  const to = fields.toCountry || (draft.form === "to_us" ? "USA" : "?");
  const city = fields.toCity ? ` (${fields.toCity})` : "";
  const mode = fields.shipMode === "air" || draft.form === "to_us" ? (lang === "fr" ? "Par avion" : "By air")
    : fields.shipMode === "sea" ? (lang === "fr" ? "Par bateau" : "By sea") : "";
  return [`${from} → ${to}${city}`, mode].filter(Boolean).join(" · ");
}

/** The step in words; both forms' step names, the website's and the app's. */
const STEP_WORDS: Record<string, string> = {
  where: "Where is it going",
  who: "Where the person is now",
  guinea: "Sender's name and WhatsApp",
  usa: "Receiver's name, phone and address",
  pays: "Who pays?",
  items: "What is inside",
  prices: "What was paid for it",
  handoff: "How the business gets it",
  pickup: "Pickup address",
  compare: "Choosing a business",
  business: "Choosing a business",
  when: "Day and time",
  people: "Names and numbers, then Send",
  review: "Last look before Send",
};

export function draftStepWords(step: string): string {
  return STEP_WORDS[step] ?? step;
}

/** Refusals the forms make that the server has no sentence for. */
const PAGE_REFUSALS: Record<string, string> = {
  country_required: "Choose a country.",
  business_required: "Choose a business.",
  electronics_question: "Is it electronic?",
};

export type DraftRefusal = { key: string; step: string; times: number; messages: string[] };

/** The same refusal tapped again and again reads as one line with its count; the latest first. */
export function draftRefusals(draft: Pick<AdminDraft, "errors">): DraftRefusal[] {
  const found = new Map<string, DraftRefusal & { atMs: number }>();
  for (const error of draft.errors) {
    const key = `${error.step}|${[...error.codes].sort().join(",")}`;
    const before = found.get(key);
    found.set(key, {
      key,
      step: error.step,
      times: (before?.times ?? 0) + 1,
      messages: [...new Set(error.codes.map((code) => REQUEST_ERROR_MESSAGES[code] ?? PAGE_REFUSALS[code] ?? code))],
      atMs: Math.max(error.atMs, before?.atMs ?? 0),
    });
  }
  return [...found.values()].sort((a, b) => b.atMs - a.atMs).map(({ key, step, times, messages }) => ({ key, step, times, messages }));
}

/** "Tapped Continue 5 times:" / "Tapped Send once:". */
export function tappedText(refusal: Pick<DraftRefusal, "step" | "times">, lang: Lang): string {
  const button = refusal.step === "people" || refusal.step === "review" ? (lang === "fr" ? "Envoyer" : "Send") : (lang === "fr" ? "Continuer" : "Continue");
  if (lang === "fr") return `A touché ${button} ${refusal.times === 1 ? "une fois" : `${refusal.times} fois`} :`;
  return `Tapped ${button} ${refusal.times === 1 ? "once" : `${refusal.times} times`}:`;
}

/** Each box's label, in the order shown (contract §1 keys). */
const FIELD_LABELS: Record<string, string> = {
  startedBy: "Where they are",
  payer: "Who pays?",
  fromCountry: "From country",
  toCountry: "To country",
  toCity: "To city",
  shipMode: "Sea or air",
  senderName: "Sender's name",
  senderPhone: "Sender's number",
  senderPhoneRaw: "Sender's number as typed",
  senderCountry: "Sender's number country",
  senderEmail: "Sender's email",
  senderAddress: "Sender's address",
  senderCity: "Sender's city",
  receiverName: "Receiver's name",
  receiverPhone: "Receiver's number",
  receiverPhoneRaw: "Receiver's number as typed",
  receiverCountry: "Receiver's number country",
  receiverState: "Receiver's state",
  receiverCity: "Receiver's city",
  receiverStreet: "Receiver's street",
  receiverApartment: "Receiver's apartment",
  receiverZip: "Receiver's ZIP code",
  receiverAddress: "Receiver's address",
  handoverWish: "How it reaches the receiver",
  items: "What they are sending",
  itemsOther: "Other things, in their words",
  carYear: "Car year",
  carMake: "Car make",
  carModel: "Car model",
  carVin: "Car VIN",
  weight: "Weight entered",
  pricePaid: "Price paid",
  deviceBrand: "Device brand",
  deviceModel: "Device model",
  deviceCondition: "Device condition",
  photos: "Photos added",
  voice: "Voice message",
  handoff: "Drop off or pickup",
  pickupAddress: "Pickup address",
  business: "Business chosen",
  company: "Business chosen",
  dropOffDay: "Drop-off day",
  dropOffTime: "Drop-off time",
  plannedDay: "Drop-off day",
  plannedTime: "Drop-off time",
  pickupDay: "Pickup day",
  pickupTime: "Pickup time",
  arriveBy: "Needed by",
  note: "Note",
};

/** The answers that are a tap, not typed text: said in words. Anything else shows exactly as it was saved. */
const TAPPED: Record<string, Record<string, { en: string; fr: string }>> = {
  startedBy: { sender: { en: "Sending it", fr: "Envoie le colis" }, receiver: { en: "Receiving it, in the USA", fr: "Le reçoit, aux USA" } },
  payer: { sender: { en: "The sender", fr: "L’expéditeur" }, receiver: { en: "The receiver", fr: "Le destinataire" } },
  shipMode: { sea: { en: "Sea", fr: "Bateau" }, air: { en: "Air", fr: "Avion" } },
  handoff: { bring_in: { en: "Drop off", fr: "Dépose le colis" }, collect: { en: "Pickup", fr: "Collecte" } },
  handoverWish: { pickup: { en: "Picks it up", fr: "Vient le chercher" }, mail: { en: "By mail", fr: "Par la poste" } },
};

/** Every box as typed. A box with no label shows under its own key, so nothing typed is ever hidden. */
export function draftFieldRows(fields: Record<string, string>, lang: Lang): { key: string; label: string; value: string }[] {
  const known = Object.keys(FIELD_LABELS).filter((key) => fields[key]);
  const other = Object.keys(fields).filter((key) => !FIELD_LABELS[key] && fields[key]);
  return [...known, ...other].map((key) => ({ key, label: FIELD_LABELS[key] ?? key, value: TAPPED[key]?.[fields[key]]?.[lang] ?? fields[key] }));
}

export const DRAFT_LABELS_FOR_TESTS = [...Object.values(FIELD_LABELS), ...Object.values(STEP_WORDS), ...Object.values(PAGE_REFUSALS)];
