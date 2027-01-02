/**
 * The super admin's "Calls" page (docs/LAAWOL_HANDLES.md §10-§13): the rows of `listLaawolCalls {scope: "all"}`,
 * who called whom, talk time, filters, date ranges and the words in both languages (rendered data-no-translate).
 * Pure: no React, no Firebase, no clock of its own.
 */

import { nextDayKey, nyDayKey, nyMidnight, ZONE } from "./business-clock.ts";
import type { Lang } from "./package-requests.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 200): string => (typeof value === "string" ? value.slice(0, max) : "");
const numOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const num = (value: unknown): number => numOrNull(value) ?? 0;

export type CallDirection = "to_business" | "to_customer";
export type CallOutcome = "answered" | "fallback_answered" | "busy" | "failed" | "missed" | "ringing" | "";

export type CallRow = {
  rowId: string;
  kind: "call" | "tap";
  atMs: number;
  direction: CallDirection;
  fromName: string;
  fromStaff: string;
  toName: string;
  customerPhone: string;
  businessId: string;
  businessName: string;
  outcome: CallOutcome;
  tapKind: "" | "number" | "whatsapp" | "tel";
  talkSeconds: number | null;
  ringSeconds: number | null;
  requestCode: string;
  voiceMessage: boolean;
  needsFollowUp: boolean;
  followUp: { byName: string; note: string; atMs: number } | null;
};

export type CallTotals = { today: number; week: number; answeredPercent: number | null; talkMinutes: number };

export type CallList = { rows: CallRow[]; totals: CallTotals; nextCursor: number | null };

const OUTCOMES: readonly CallOutcome[] = ["answered", "fallback_answered", "busy", "failed", "missed", "ringing"];

export function parseCalls(data: unknown): CallList {
  const v = row(data);
  const totals = row(v.totals);
  const list = Array.isArray(v.rows) ? v.rows.map(row) : [];
  return {
    nextCursor: numOrNull(v.nextCursor),
    totals: { today: num(totals.today), week: num(totals.week), answeredPercent: numOrNull(totals.answeredPercent), talkMinutes: num(totals.talkMinutes) },
    rows: list.filter((r) => str(r.rowId)).map((r) => {
      const from = row(r.from);
      const follow = r.followUp && typeof r.followUp === "object" ? row(r.followUp) : null;
      return {
        rowId: str(r.rowId),
        kind: r.kind === "tap" ? "tap" : "call",
        atMs: num(r.atMs),
        direction: r.direction === "to_customer" ? "to_customer" : "to_business",
        fromName: str(from.name, 160),
        fromStaff: str(from.staffName, 120),
        toName: str(row(r.to).name, 160),
        customerPhone: str(row(r.customer).phoneE164, 30),
        businessId: str(r.businessId),
        businessName: str(r.businessName, 160),
        outcome: OUTCOMES.find((o) => o === r.outcome) ?? "",
        tapKind: r.tapKind === "number" || r.tapKind === "whatsapp" || r.tapKind === "tel" ? r.tapKind : "",
        talkSeconds: numOrNull(r.talkSeconds),
        ringSeconds: numOrNull(r.ringSeconds),
        requestCode: str(r.requestCode, 20),
        voiceMessage: r.voiceMessage === true,
        needsFollowUp: r.needsFollowUp === true,
        followUp: follow ? { byName: str(follow.byName, 120), note: str(follow.note, 300), atMs: num(follow.atMs) } : null,
      };
    }),
  };
}

/** "Mariama D. → Keren" / "Keren (Yao) → Mariama D.". */
export function whoText(item: Pick<CallRow, "fromName" | "fromStaff" | "toName">): string {
  const from = item.fromStaff && !item.fromName.includes(`(${item.fromStaff})`) ? `${item.fromName} (${item.fromStaff})` : item.fromName;
  return `${from || "?"} → ${item.toName || "?"}`;
}

export function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export type CallFilters = { businessId: string; direction: "" | CallDirection; outcome: "" | "answered" | "missed" };
export const NO_CALL_FILTERS: CallFilters = { businessId: "", direction: "", outcome: "" };

export function filterCalls(list: readonly CallRow[], filters: CallFilters): CallRow[] {
  return list.filter((item) => {
    if (filters.businessId && item.businessId !== filters.businessId) return false;
    if (filters.direction && item.direction !== filters.direction) return false;
    if (filters.outcome === "answered") return item.outcome === "answered" || item.outcome === "fallback_answered";
    if (filters.outcome === "missed") return item.outcome === "missed" || item.outcome === "busy" || item.outcome === "failed";
    return true;
  });
}

/** The companies in the rows, by name, for the drop-down. */
export function companiesIn(list: readonly CallRow[]): { id: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const item of list) {
    if (item.businessId && (item.businessName || !seen.has(item.businessId))) seen.set(item.businessId, item.businessName || item.businessId);
  }
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export type RangeKind = "today" | "7" | "30" | "custom";

/** New York days to `fromMs..toMs` (at most 31 days); null for a custom range that is incomplete or backwards. */
export function callRange(kind: RangeKind, nowMs: number, from = "", to = ""): { fromMs: number; toMs: number } | null {
  const today = nyDayKey(nowMs);
  const back = (days: number) => {
    const [y, m, d] = today.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
  };
  const first = kind === "today" ? today : kind === "7" ? back(6) : kind === "30" ? back(29) : from;
  const last = kind === "custom" ? to : today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !/^\d{4}-\d{2}-\d{2}$/.test(last) || first > last) return null;
  const toMs = nyMidnight(nextDayKey(last)) - 1;
  return { fromMs: Math.max(nyMidnight(first), toMs - 31 * 24 * 60 * 60 * 1000 + 1), toMs };
}

/** The most days one custom range may cover (the server reads at most 31). */
export const MAX_RANGE_DAYS = 31;

/** A custom range from `from` to `to` (both "YYYY-MM-DD", both counted) longer than 31 days: the page says so and loads nothing. */
export function rangeTooLong(from: string, to: string): boolean {
  const day = (key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(key) ? Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) : NaN);
  const days = (day(to) - day(from)) / 86_400_000 + 1;
  return Number.isFinite(days) && days > MAX_RANGE_DAYS;
}

/** "01/06/2027, 10:00 AM" / "6 janv. 2027, 10:00". */
export function callTimeText(ms: number, lang: Lang): string {
  if (!ms) return "";
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
    timeZone: ZONE,
    year: "numeric",
    month: lang === "fr" ? "short" : "2-digit",
    day: lang === "fr" ? "numeric" : "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: lang === "fr" ? "h23" : "h12",
  }).format(new Date(ms)).replace(/\u202f/g, " ");
}

// ---------------------------------------------------------------------------
// Words (§13).
// ---------------------------------------------------------------------------

const EN = {
  title: "Calls",
  customerCalled: "Customer called",
  companyCalled: "Company called",
  all: "All",
  answered: "Answered",
  missed: "Missed",
  busy: "Busy",
  failed: "Failed",
  byLaawol: "Answered by Laawol",
  ringing: "Ringing",
  needsFollowUp: "Needs follow-up",
  markFollowed: "Mark followed up",
  note: "Note (optional)",
  tappedWhatsApp: "Tapped WhatsApp",
  tappedNumber: "Tapped number",
  tappedCall: "Tapped call",
  voice: "Voice message",
  today: "Today",
  days7: "7 days",
  days30: "30 days",
  custom: "Custom",
  company: "Company",
  direction: "Who called",
  outcome: "Result",
  dates: "Dates",
  fromDate: "From",
  toDate: "To",
  rangeTooLong: "Up to 31 days at a time.",
  tests: "Show our tests",
  empty: "No calls here.",
  loadFailed: "Could not load. Try again.",
  noteTooLong: "The note is too long.",
  notFound: "This call was not found.",
  call: "Call",
  save: "Save",
  cancel: "Cancel",
  retry: "Try again",
  loading: "Loading…",
  older: "Show older calls",
  refresh: "Refresh now",
};

export type CallWordList = typeof EN;

const FR: CallWordList = {
  title: "Appels",
  customerCalled: "Appel du client",
  companyCalled: "Appel de l'entreprise",
  all: "Tous",
  answered: "Répondu",
  missed: "Manqué",
  busy: "Occupé",
  failed: "Échoué",
  byLaawol: "Répondu par Laawol",
  ringing: "Sonne",
  needsFollowUp: "À relancer",
  markFollowed: "Marquer comme relancé",
  note: "Note (facultatif)",
  tappedWhatsApp: "A touché WhatsApp",
  tappedNumber: "A touché le numéro",
  tappedCall: "A touché Appeler",
  voice: "Message vocal",
  today: "Aujourd'hui",
  days7: "7 jours",
  days30: "30 jours",
  custom: "Personnalisé",
  company: "Entreprise",
  direction: "Qui a appelé",
  outcome: "Résultat",
  dates: "Dates",
  fromDate: "Du",
  toDate: "Au",
  rangeTooLong: "31 jours au maximum.",
  tests: "Voir nos tests",
  empty: "Aucun appel ici.",
  loadFailed: "Chargement impossible. Réessayez.",
  noteTooLong: "La note est trop longue.",
  notFound: "Cet appel est introuvable.",
  call: "Appeler",
  save: "Enregistrer",
  cancel: "Annuler",
  retry: "Réessayer",
  loading: "Chargement…",
  older: "Voir les appels plus anciens",
  refresh: "Actualiser",
};

export function callsWords(lang: Lang): CallWordList {
  return lang === "fr" ? FR : EN;
}

/** The result of one row: "2:05", "Missed", "Answered by Laawol · 1:10", "Tapped WhatsApp". */
export function resultText(item: Pick<CallRow, "kind" | "tapKind" | "outcome" | "talkSeconds">, lang: Lang): string {
  const w = callsWords(lang);
  if (item.kind === "tap") return item.tapKind === "whatsapp" ? w.tappedWhatsApp : item.tapKind === "number" ? w.tappedNumber : w.tappedCall;
  const time = item.talkSeconds === null ? "" : durationText(item.talkSeconds);
  if (item.outcome === "answered") return time || w.answered;
  if (item.outcome === "fallback_answered") return [w.byLaawol, time].filter(Boolean).join(" · ");
  if (item.outcome === "busy") return w.busy;
  if (item.outcome === "failed") return w.failed;
  if (item.outcome === "ringing") return w.ringing;
  return w.missed;
}

export function rangText(seconds: number | null, lang: Lang): string {
  if (seconds === null) return "";
  return lang === "fr" ? `A sonné ${Math.round(seconds)} s` : `Rang ${Math.round(seconds)} s`;
}

export function followedText(follow: { byName: string; atMs: number }, lang: Lang): string {
  const time = callTimeText(follow.atMs, lang);
  return lang === "fr" ? `Relancé par ${follow.byName}, ${time}` : `Followed up by ${follow.byName}, ${time}`;
}

export function totalsText(totals: CallTotals, lang: Lang): string[] {
  const fr = lang === "fr";
  return [
    fr ? `Appels aujourd'hui ${totals.today}` : `Calls today ${totals.today}`,
    fr ? `Cette semaine ${totals.week}` : `This week ${totals.week}`,
    ...(totals.answeredPercent === null ? [] : [fr ? `Répondus ${Math.round(totals.answeredPercent)} %` : `Answered ${Math.round(totals.answeredPercent)}%`]),
    fr ? `Temps de parole ${Math.round(totals.talkMinutes)} min` : `Talk time ${Math.round(totals.talkMinutes)} min`,
  ];
}
