/**
 * The super admin's "Laawol handles it" list (docs/LAAWOL_HANDLES.md §4.8, §6): the server's answers parsed, the
 * tabs, the one-line why, the settings check, and the words in both languages (rendered data-no-translate).
 * Pure: no React, no Firebase.
 */

import { dateTimeText, dayText, tagText, words, type HandledTag, type Priority } from "./laawol-handles.ts";
import { countryName, moneyText, type Lang } from "./package-requests.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(row) : []);
const str = (value: unknown, max = 200): string => (typeof value === "string" ? value.slice(0, max) : "");
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const cents = (value: unknown): number | null => (Number.isInteger(value) ? (value as number) : null);
const tagOf = (value: unknown): HandledTag => (value === "price" || value === "fast" ? value : "both");

export type HandledTab = "needs_call" | "ready" | "waiting" | "sent";
export const HANDLED_TABS: readonly HandledTab[] = ["needs_call", "ready", "waiting", "sent"];

export type CompanyCall = { requestId: string; businessName: string; phone: string; reason: "no_price" | "best_price" };

export type Reached = { push: boolean; sms: boolean; whatsapp: boolean };

export type HandledRow = {
  askId: string;
  code: string;
  createdAtMs: number;
  tab: HandledTab;
  priority: Priority;
  ready: boolean;
  shipMode: "sea" | "air";
  destination: string;
  /** The destination country id ("guinea"), for its French name. */
  destinationId: string;
  customerName: string;
  customerPhone: string;
  deadlineMs: number;
  extended: boolean;
  held: boolean;
  result: { businessName: string; totalCents: number | null; tag: HandledTag } | null;
  sentAtMs: number;
  sentAuto: boolean;
  chosen: boolean;
  agreed: boolean;
  reached: Reached | null;
  companyCalls: CompanyCall[];
  counts: { asked: number; priced: number; final: number };
};

function readReached(value: unknown): Reached | null {
  if (!value || typeof value !== "object") return null;
  const v = row(value);
  return { push: v.push === true, sms: v.sms === true, whatsapp: v.whatsapp === true };
}

export function readHandledRow(value: unknown): HandledRow | null {
  const v = row(value);
  const askId = str(v.askId);
  const tab = HANDLED_TABS.find((t) => t === v.tab);
  if (!askId || !tab) return null;
  const result = v.result && typeof v.result === "object" ? row(v.result) : null;
  const counts = row(v.counts);
  return {
    askId,
    code: str(v.code, 20),
    createdAtMs: num(v.createdAtMs),
    tab,
    priority: v.priority === "price" || v.priority === "fast" ? v.priority : "both",
    ready: v.ready === true,
    shipMode: v.shipMode === "air" ? "air" : "sea",
    destination: str(row(v.destination).name, 120),
    destinationId: str(row(v.destination).id, 80),
    customerName: str(v.customerName, 120),
    customerPhone: str(v.customerPhoneE164, 30),
    deadlineMs: num(v.deadlineMs),
    extended: v.extended === true,
    // The list sends booleans; the detail sends who held / agreed ({byName, atMs}) or null.
    held: v.held === true || (Boolean(v.held) && typeof v.held === "object"),
    result: result ? { businessName: str(result.businessName, 160), totalCents: cents(result.totalCents), tag: tagOf(result.tag) } : null,
    sentAtMs: num(v.sentAtMs),
    sentAuto: v.sentAuto === true,
    chosen: v.chosen === true,
    agreed: v.agreed === true || (Boolean(v.agreed) && typeof v.agreed === "object"),
    reached: readReached(v.reached),
    companyCalls: rows(v.companyCalls).map((call) => ({
      requestId: str(call.requestId),
      businessName: str(call.businessName, 160),
      phone: str(call.businessPhoneE164, 30),
      reason: call.reason === "best_price" ? "best_price" : "no_price",
    })),
    counts: { asked: num(counts.asked), priced: num(counts.priced), final: num(counts.final) },
  };
}

export function parseHandledList(data: unknown): HandledRow[] {
  return rows(row(data).asks).map(readHandledRow).filter((r): r is HandledRow => r !== null);
}

/** The rows of each tab, newest first. */
export function groupByTab(list: readonly HandledRow[]): Record<HandledTab, HandledRow[]> {
  const out: Record<HandledTab, HandledRow[]> = { needs_call: [], ready: [], waiting: [], sent: [] };
  for (const item of [...list].sort((a, b) => b.createdAtMs - a.createdAtMs)) out[item.tab].push(item);
  return out;
}

export type HandledCompany = {
  requestId: string;
  businessName: string;
  phone: string;
  state: "waiting" | "priced" | "declined" | "no_answer";
  totalCents: number | null;
  bestPrice: { answer: "lowered" | "best"; priceCents: number | null } | null;
  final: boolean;
  transit: { minDays: number; maxDays: number } | null;
  canMeet: "yes" | "maybe" | "no" | "";
  partial: boolean;
  isResult: boolean;
};

export type Why = { code: string; of: number; days: number; percent: number; date: string };

export type HandledDetail = {
  ask: HandledRow & {
    receiverName: string;
    receiverPhone: string;
    pieces: unknown[];
    neededBy: string;
    pickupAddress: string;
    sentByName: string;
    heldByName: string;
    agreedByName: string;
    agreedAtMs: number;
  };
  companies: HandledCompany[];
  result: { requestId: string; tag: HandledTag; why: Why } | null;
};

export function parseHandledDetail(data: unknown): HandledDetail | null {
  const v = row(data);
  const ask = row(v.ask);
  const base = readHandledRow(ask);
  if (!base) return null;
  const result = v.result && typeof v.result === "object" ? row(v.result) : null;
  const why = row(result?.why);
  const neededBy = ask.neededBy;
  return {
    ask: {
      ...base,
      receiverName: str(row(ask.receiver).name, 120),
      receiverPhone: str(row(ask.receiver).phoneE164, 30),
      pieces: Array.isArray(ask.pieces) ? ask.pieces : [],
      neededBy: typeof neededBy === "string" ? neededBy.slice(0, 10) : str(row(neededBy).date, 10),
      pickupAddress: str(ask.pickupAddress, 300) || str(row(ask.pickupAddress).address, 300),
      sentByName: str(row(ask.sentBy).name, 120),
      heldByName: str(row(ask.held).byName, 120),
      agreedByName: str(row(ask.agreed).byName, 120),
      agreedAtMs: num(row(ask.agreed).atMs),
    },
    companies: rows(v.companies).map((c) => {
      const best = c.bestPrice && typeof c.bestPrice === "object" ? row(c.bestPrice) : null;
      const transit = row(c.transit);
      return {
        requestId: str(c.requestId),
        businessName: str(c.businessName, 160),
        phone: str(c.businessPhoneE164, 30),
        state: c.state === "priced" || c.state === "declined" || c.state === "no_answer" ? c.state : "waiting",
        totalCents: cents(c.totalCents),
        bestPrice: best && (best.answer === "lowered" || best.answer === "best") ? { answer: best.answer, priceCents: cents(best.priceCents) } : null,
        final: c.final === true,
        transit: Number.isInteger(transit.minDays) && Number.isInteger(transit.maxDays) ? { minDays: transit.minDays as number, maxDays: transit.maxDays as number } : null,
        canMeet: c.canMeet === "yes" || c.canMeet === "maybe" || c.canMeet === "no" ? c.canMeet : "",
        partial: c.partial === true,
        isResult: c.isResult === true,
      };
    }),
    result: result && str(result.requestId)
      ? {
        requestId: str(result.requestId),
        tag: tagOf(result.tag),
        why: { code: str(why.code, 30), of: num(why.of), days: num(why.days), percent: num(why.percent), date: str(why.date, 10) },
      }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Words (§6 "Laawol admin").
// ---------------------------------------------------------------------------

const EN = {
  title: "Laawol handles it",
  needs_call: "Needs a call",
  ready: "Ready to check",
  waiting: "Waiting",
  sent: "Sent",
  noPriceYet: "No price yet",
  bestUnanswered: "Best price not answered",
  declined: "Declined",
  noAnswer: "Did not answer",
  chosen: "Chosen",
  onlyPrice: "Only price",
  priority: "Priority",
  readyNow: "Ready now",
  noPriceCall: "No price after the extra time. Call the customer.",
  send: "Send to customer",
  sendConfirm: "Send this price to the customer?",
  hold: "Hold",
  held: "Held",
  release: "Release",
  agreed: "Customer agreed on the phone",
  channelApp: "app",
  channelText: "text",
  notReached: "Not reached. Call them.",
  empty: "Nothing here.",
  setEnabled: "Show the choice to customers",
  setAuto: "Send results by themselves",
  setBothDays: "Faster price wins if it arrives this many days sooner",
  setBothPercent: "for at most this % more",
  setWindow: "Time to answer (hours)",
  setFastWindow: "Time to answer when fast (hours)",
  setWhatsApp: "WhatsApp messages (after Meta approves)",
  setPhone: "Laawol number for \"Call Laawol\"",
  settings: "Settings",
  save: "Save",
  saved: "Saved",
  callCustomer: "Call customer",
  receiver: "Person receiving it",
  pickup: "Pickup address",
  noNumber: "No number",
  back: "Back",
  refresh: "Refresh now",
  loadFailed: "Could not load. Try again.",
  actionFailed: "That did not work. Try again.",
  loading: "Loading…",
  checkSettings: "Check the settings.",
  winner: "Best price",
};

export type AdminWords = typeof EN;

const FR: AdminWords = {
  title: "Laawol s'en occupe",
  needs_call: "À appeler",
  ready: "À vérifier",
  waiting: "En attente",
  sent: "Envoyé",
  noPriceYet: "Pas encore de prix",
  bestUnanswered: "Meilleur prix sans réponse",
  declined: "Refusé",
  noAnswer: "N'a pas répondu",
  chosen: "Choisi",
  onlyPrice: "Seul prix",
  priority: "Priorité",
  readyNow: "Prêt maintenant",
  noPriceCall: "Aucun prix après le délai en plus. Appelez le client.",
  send: "Envoyer au client",
  sendConfirm: "Envoyer ce prix au client ?",
  hold: "Retenir",
  held: "Retenu",
  release: "Libérer",
  agreed: "Le client a accepté au téléphone",
  channelApp: "appli",
  channelText: "texto",
  notReached: "Pas joint. Appelez-le.",
  empty: "Rien ici.",
  setEnabled: "Montrer le choix aux clients",
  setAuto: "Envoyer les résultats tout seuls",
  setBothDays: "Le prix plus rapide gagne s'il arrive tant de jours plus tôt",
  setBothPercent: "pour au plus ce % de plus",
  setWindow: "Temps pour répondre (heures)",
  setFastWindow: "Temps pour répondre si pressé (heures)",
  setWhatsApp: "Messages WhatsApp (après accord de Meta)",
  setPhone: "Numéro de Laawol pour « Appeler Laawol »",
  settings: "Réglages",
  save: "Enregistrer",
  saved: "Enregistré",
  callCustomer: "Appeler le client",
  receiver: "Personne qui reçoit",
  pickup: "Adresse de collecte",
  noNumber: "Pas de numéro",
  back: "Retour",
  refresh: "Actualiser",
  loadFailed: "Chargement impossible. Réessayez.",
  actionFailed: "Cela n'a pas marché. Réessayez.",
  loading: "Chargement…",
  checkSettings: "Vérifiez les réglages.",
  winner: "Meilleur prix",
};

export function adminWords(lang: Lang): AdminWords {
  return lang === "fr" ? FR : EN;
}

export function priorityText(priority: Priority, lang: Lang): string {
  const w = words(lang);
  return priority === "price" ? w.price : priority === "fast" ? w.fast : w.both;
}

export function callCompanyText(name: string, lang: Lang): string {
  return lang === "fr" ? `Appeler ${name}` : `Call ${name}`;
}

export function chooseConfirmText(name: string, lang: Lang): string {
  return lang === "fr" ? `Choisir ${name} pour ce client ?` : `Choose ${name} for this customer?`;
}

export function deadlineText(item: Pick<HandledRow, "deadlineMs" | "extended">, lang: Lang): string {
  if (!item.deadlineMs) return "";
  const time = dateTimeText(item.deadlineMs, lang);
  if (item.extended) return lang === "fr" ? `Prolongé jusqu'à ${time}` : `Extended to ${time}`;
  return lang === "fr" ? `Limite ${time}` : `Deadline ${time}`;
}

export function sentByText(ask: { sentAuto: boolean; sentByName: string; sentAtMs: number }, lang: Lang): string {
  if (!ask.sentAtMs) return "";
  const time = dateTimeText(ask.sentAtMs, lang);
  if (ask.sentAuto) return lang === "fr" ? `Envoyé automatiquement, ${time}` : `Sent automatically, ${time}`;
  return lang === "fr" ? `Envoyé par ${ask.sentByName}, ${time}` : `Sent by ${ask.sentByName}, ${time}`;
}

/** The destination in the page's language ("Guinée" in French); the page is data-no-translate. */
export function destinationText(item: { destination: string; destinationId: string }, lang: Lang): string {
  if (!item.destination && !item.destinationId) return "";
  return countryName({ id: item.destinationId, name: item.destination }, lang);
}

export function heldByText(name: string, lang: Lang): string {
  return lang === "fr" ? `Retenu par ${name}` : `Held by ${name}`;
}

export function agreedByText(name: string, atMs: number, lang: Lang): string {
  const time = atMs ? dateTimeText(atMs, lang) : "";
  return lang === "fr" ? `Accepté au téléphone par ${name}, ${time}` : `Agreed on the phone by ${name}, ${time}`;
}

export function reachedText(reached: Reached | null, lang: Lang): string {
  if (!reached) return "";
  const w = adminWords(lang);
  const channels = [reached.push && w.channelApp, reached.sms && w.channelText, reached.whatsapp && "WhatsApp"].filter(Boolean).join(", ");
  if (!channels) return w.notReached;
  return lang === "fr" ? `Prévenu par : ${channels}` : `Reached by: ${channels}`;
}

export function meetText(canMeet: HandledCompany["canMeet"], date: string, lang: Lang): string {
  const day = dayText(date, lang);
  if (!canMeet || !day) return "";
  if (canMeet === "yes") return lang === "fr" ? `Peut arriver d'ici le ${day}` : `Can arrive by ${day}`;
  if (canMeet === "maybe") return lang === "fr" ? `Peut-être d'ici le ${day}` : `Maybe by ${day}`;
  return lang === "fr" ? `Ne peut pas arriver d'ici le ${day}` : `Cannot arrive by ${day}`;
}

export function bestAnswerText(best: HandledCompany["bestPrice"], lang: Lang): string {
  if (!best || best.priceCents === null) return "";
  const price = moneyText(best.priceCents, lang);
  if (best.answer === "lowered") return lang === "fr" ? `Baissé à ${price}` : `Lowered to ${price}`;
  return lang === "fr" ? `${price} gardé comme meilleur prix` : `Kept ${price} as best price`;
}

/** The one line under the winner: "Cheapest of 3", "17 days sooner for 8% more"... */
export function whyText(why: Why, tag: HandledTag, lang: Lang): string {
  const fr = lang === "fr";
  switch (why.code) {
    case "cheapest": return fr ? `Le moins cher sur ${why.of}` : `Cheapest of ${why.of}`;
    case "only_price": return adminWords(lang).onlyPrice;
    case "faster_for_more": return fr ? `${why.days} jours plus tôt pour ${why.percent} % de plus` : `${why.days} days sooner for ${why.percent}% more`;
    case "meets_date": return meetText("yes", why.date, lang);
    default: return tagText(tag, lang);
  }
}

// ---------------------------------------------------------------------------
// Settings (the mirror of the server's validateSettings).
// ---------------------------------------------------------------------------

export type HandlesSettings = {
  enabled: boolean;
  autoSend: boolean;
  bothDays: number;
  bothPercent: number;
  windowHours: number;
  fastWindowHours: number;
  whatsappOn: boolean;
  callPhoneE164: string;
};

export type SettingsDraft = Omit<HandlesSettings, "bothDays" | "bothPercent" | "windowHours" | "fastWindowHours"> & {
  bothDays: string;
  bothPercent: string;
  windowHours: string;
  fastWindowHours: string;
};

export function settingsDraft(raw: unknown): SettingsDraft {
  const v = row(raw);
  const n = (value: unknown, fallback: number) => String(Number.isInteger(value) ? value : fallback);
  return {
    enabled: v.enabled === true,
    autoSend: v.autoSend === true,
    bothDays: n(v.bothDays, 7),
    bothPercent: n(v.bothPercent, 10),
    windowHours: n(v.windowHours, 24),
    fastWindowHours: n(v.fastWindowHours, 6),
    whatsappOn: v.whatsappOn === true,
    callPhoneE164: str(v.callPhoneE164, 30),
  };
}

export type SettingsError = "bothDays" | "bothPercent" | "windowHours" | "fastWindowHours" | "callPhoneE164";

export function validateSettings(draft: SettingsDraft): { settings: HandlesSettings | null; errors: SettingsError[] } {
  const errors: SettingsError[] = [];
  const whole = (key: "bothDays" | "bothPercent" | "windowHours" | "fastWindowHours", min: number, max: number) => {
    const text = draft[key].trim();
    const value = /^\d+$/.test(text) ? Number(text) : NaN;
    if (!(value >= min && value <= max)) errors.push(key);
    return value;
  };
  const bothDays = whole("bothDays", 1, 60);
  const bothPercent = whole("bothPercent", 0, 50);
  const windowHours = whole("windowHours", 1, 72);
  const fastWindowHours = whole("fastWindowHours", 1, 24);
  if (!errors.includes("fastWindowHours") && !errors.includes("windowHours") && fastWindowHours > windowHours) errors.push("fastWindowHours");
  const callPhoneE164 = draft.callPhoneE164.replace(/[\s().-]/g, "");
  if (callPhoneE164 && !/^\+[1-9]\d{7,14}$/.test(callPhoneE164)) errors.push("callPhoneE164");
  return {
    errors,
    settings: errors.length ? null : { enabled: draft.enabled, autoSend: draft.autoSend, whatsappOn: draft.whatsappOn, bothDays, bothPercent, windowHours, fastWindowHours, callPhoneE164 },
  };
}

