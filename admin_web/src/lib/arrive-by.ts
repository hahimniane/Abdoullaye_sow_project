// "When do you need it?" and "Arrives in about" (docs/ARRIVE_BY.md): the web twin of
// my_flutter_app/functions/arrive_by.js. Pure: dates, holiday chips, the too-soon warning,
// the price form's choices, and every word in English and French. Dates are US month-first.
// Never show the day a container leaves: only arrival estimates.

export type Lang = "en" | "fr";
export type NeededReason = "date" | "new_year" | "korite" | "tabaski";
export type NeededBy = { date: string; reason: NeededReason };
export type Mode = "air" | "sea";
export type CanMeet = "yes" | "maybe" | "no";
export type Transit = { minDays: number; maxDays: number };
export type Arrival = { from: string; to: string; text: string };

const ZONE = "America/New_York";
const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_AHEAD_DAYS = 365;
export const SEA_SHORT_DAYS = 42;
export const AIR_SHORT_DAYS = 5;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** One table for the holidays; marked "about" on screen (the moon decides). */
export const HOLIDAYS: Record<"korite" | "tabaski", readonly string[]> = {
  korite: ["2027-03-09", "2028-02-26"],
  tabaski: ["2027-05-16", "2028-05-05"],
};

/** The price form's choices in days (sea weeks x 7). */
export const TRANSIT_CHOICES: Record<Mode, ReadonlyArray<readonly [number, number]>> = {
  air: [[3, 5], [5, 7], [7, 10], [10, 14], [14, 21]],
  sea: [[21, 28], [28, 42], [42, 56], [56, 70], [70, 84]],
};

/** Today in New York, "YYYY-MM-DD". */
export function todayKey(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}

export function keyValid(key: unknown): key is string {
  if (typeof key !== "string" || !DATE_KEY.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const at = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((at(to) - at(from)) / DAY_MS);
}

/** "12/31/2026": a date key as the customer reads it (month first). */
export function usDate(key: string): string {
  if (!keyValid(key)) return "";
  const [y, m, d] = key.split("-");
  return `${m}/${d}/${y}`;
}

/** "12/31": no year (the line already says which day it is). */
export function monthDay(key: string): string {
  return keyValid(key) ? key.slice(5).replace("-", "/") : "";
}

/** What the server accepts: a real day from today to a year ahead; anything else is no date. */
export function neededByPayload(value: NeededBy | null | undefined, nowMs: number): NeededBy | null {
  if (!value || !keyValid(value.date)) return null;
  const away = daysBetween(todayKey(nowMs), value.date);
  if (away < 0 || away > MAX_AHEAD_DAYS) return null;
  const reason: NeededReason = (["date", "new_year", "korite", "tabaski"] as const).includes(value.reason) ? value.reason : "date";
  return { date: value.date, reason };
}

/** The chips under "By a date": a past holiday is never offered. */
export function holidayChips(nowMs: number): NeededBy[] {
  const today = todayKey(nowMs);
  const year = Number(today.slice(0, 4));
  let newYear = `${year}-12-31`;
  if (newYear < today) newYear = `${year + 1}-12-31`;
  const chips: NeededBy[] = [{ reason: "new_year", date: newYear }];
  for (const reason of ["korite", "tabaski"] as const) {
    const date = HOLIDAYS[reason].find((key) => key >= today && daysBetween(today, key) <= MAX_AHEAD_DAYS);
    if (date) chips.push({ reason, date });
  }
  return chips.sort((a, b) => a.date.localeCompare(b.date));
}

/** Which "too soon" warning to show (never blocks). */
export function tooSoon(mode: Mode, date: string, nowMs: number): "sea_short" | "air_short" | null {
  if (!keyValid(date)) return null;
  const away = daysBetween(todayKey(nowMs), date);
  if (mode === "air") return away < AIR_SHORT_DAYS ? "air_short" : null;
  return away < SEA_SHORT_DAYS ? "sea_short" : null;
}

/** The answer the price form starts on: start (planned drop-off day, else today) + range against the needed day. */
export function canMeetFor(startKey: string, transit: Transit | null, neededKey: string): CanMeet | null {
  if (!transit || !keyValid(startKey) || !keyValid(neededKey)) return null;
  const left = daysBetween(startKey, neededKey);
  if (transit.maxDays <= left) return "yes";
  if (transit.minDays <= left) return "maybe";
  return "no";
}

/** Whether a range is one the server accepts (1 <= min <= max <= 120, whole days). */
export function transitValid(t: Transit | null | undefined): t is Transit {
  return !!t && Number.isInteger(t.minDays) && Number.isInteger(t.maxDays) && t.minDays >= 1 && t.maxDays >= t.minDays && t.maxDays <= 120;
}

/** The drop-down's value for a range: "3-5". */
export function transitValue(t: Transit | null | undefined): string {
  return t ? `${t.minDays}-${t.maxDays}` : "";
}

export function readTransitValue(value: string): Transit | null {
  const m = /^(\d+)-(\d+)$/.exec(value);
  return m ? { minDays: Number(m[1]), maxDays: Number(m[2]) } : null;
}

/** The saved default of a business for a country and mode (read from the business document). */
export function transitDefaultOf(business: unknown, countryId: string, mode: Mode): Transit | null {
  const all = (business as { transitDefaults?: Record<string, unknown> } | null)?.transitDefaults;
  const raw = all?.[`${countryId.trim().toUpperCase()}_${mode}`] as Partial<Transit> | undefined;
  const t = raw ? { minDays: Number(raw.minDays), maxDays: Number(raw.maxDays) } : null;
  return transitValid(t) ? t : null;
}

/** "3 to 5 days" / "4 to 6 weeks" (sea choices are whole weeks). */
export function transitLabel(t: Transit, lang: Lang): string {
  const weeks = t.minDays % 7 === 0 && t.maxDays % 7 === 0 && t.minDays >= 14;
  const a = weeks ? t.minDays / 7 : t.minDays;
  const b = weeks ? t.maxDays / 7 : t.maxDays;
  const unit = lang === "fr" ? (weeks ? "semaines" : "jours") : weeks ? "weeks" : "days";
  return lang === "fr" ? `${a} à ${b} ${unit}` : `${a} to ${b} ${unit}`;
}

/** The planned drop-off day when it is still ahead, else today. */
export function startKeyOf(plannedDate: string | undefined, nowMs: number): string {
  const today = todayKey(nowMs);
  return plannedDate && keyValid(plannedDate) && plannedDate >= today ? plannedDate : today;
}

export type Words = {
  title: string;
  noRush: string;
  byDate: string;
  pickDate: string;
  chip: Record<"new_year" | "korite" | "tabaski", string>;
  about: string;
  seaShort: string;
  airShort: string;
  switchToAir: string;
  needed: (date: string) => string;
  reviewTitle: string;
  reviewNoRush: string;
};

export function words(lang: Lang): Words {
  const fr = lang === "fr";
  return {
    title: fr ? "Pour quand en avez-vous besoin ?" : "When do you need it?",
    noRush: fr ? "Pas pressé" : "No rush",
    byDate: fr ? "Avant une date" : "By a date",
    pickDate: fr ? "Choisissez la date" : "Choose the date",
    chip: fr ? { new_year: "Avant le Nouvel An", korite: "Avant la Korité", tabaski: "Avant la Tabaski" } : { new_year: "Before New Year", korite: "Before Korité", tabaski: "Before Tabaski" },
    about: fr ? "environ" : "about",
    seaShort: fr ? "Par mer, c'est souvent 4 à 8 semaines. L'avion est plus rapide." : "Sea usually takes 4 to 8 weeks. Air is faster.",
    airShort: fr ? "C'est très bientôt. Les entreprises vous diront si elles peuvent." : "This is very soon. The companies will tell you if they can.",
    switchToAir: fr ? "Passer à l'avion" : "Switch to Air",
    needed: (date) => (fr ? `Besoin avant le ${usDate(date)}` : `Needed by ${usDate(date)}`),
    reviewTitle: fr ? "Pour quand" : "When you need it",
    reviewNoRush: fr ? "Pas pressé" : "No rush",
  };
}

/** The company's strong line: "Needs it by 12/31 (9 days)". */
export function neededLine(neededBy: NeededBy | null | undefined, nowMs: number, lang: Lang): string {
  if (!neededBy || !keyValid(neededBy.date)) return "";
  const fr = lang === "fr";
  const days = daysBetween(todayKey(nowMs), neededBy.date);
  const day = monthDay(neededBy.date);
  const head = fr ? `À livrer avant le ${day}` : `Needs it by ${day}`;
  if (days < 0) return `${head} (${fr ? "en retard" : "Late"})`;
  if (days === 0) return `${head} (${fr ? "aujourd'hui" : "Today"})`;
  if (days === 1) return `${head} (${fr ? "1 jour" : "1 day"})`;
  return `${head} (${days} ${fr ? "jours" : "days"})`;
}

/** The price form's question: "Can it arrive by 12/31?" and its three answers. */
export function canMeetWords(neededDate: string, lang: Lang): { question: string; answers: Record<CanMeet, string> } {
  const fr = lang === "fr";
  const day = monthDay(neededDate);
  return {
    question: fr ? `Peut-il arriver avant le ${day} ?` : `Can it arrive by ${day}?`,
    answers: fr ? { yes: "Oui", maybe: "Peut-être", no: "Trop tard" } : { yes: "Yes", maybe: "Maybe", no: "Too late" },
  };
}

export function priceFormWords(lang: Lang) {
  const fr = lang === "fr";
  return {
    label: fr ? "Arrive en environ" : "Arrives in about",
    hint: fr ? "À compter du dépôt" : "Counting from drop-off",
    choose: fr ? "Choisissez" : "Choose",
    required: fr ? "Choisissez le délai d'arrivée." : "Choose how long it takes to arrive.",
    canMeetRequired: fr ? "Répondez Oui, Peut-être ou Trop tard." : "Answer Yes, Maybe or Too late.",
  };
}

/** What the customer sees on an offer: "Arrives about 12/28 - 01/02", the grey line and the date answer. */
export function offerWords(lang: Lang, arrival: Arrival | null | undefined, canMeet: CanMeet | null | undefined, neededDate: string | null | undefined) {
  const fr = lang === "fr";
  const day = neededDate ? monthDay(neededDate) : "";
  const meet = canMeet && day
    ? {
        yes: { icon: "✅", text: fr ? `Peut arriver avant le ${day}` : `Can arrive by ${day}` },
        maybe: { icon: "🟡", text: fr ? `Peut-être avant le ${day}` : `Maybe by ${day}` },
        no: { icon: "🔴", text: fr ? `Trop tard pour le ${day}` : `Too late for ${day}` },
      }[canMeet]
    : null;
  return {
    arrives: arrival ? (fr ? `Arrive vers le ${arrival.text}` : `Arrives about ${arrival.text}`) : "",
    estimate: arrival ? (fr ? "Estimation, pas une promesse" : "Estimate, not a promise") : "",
    meet,
  };
}

// Readers for what the server sends (askView offers, publicRequestView estimate). Anything odd is nothing.

export function readNeededBy(raw: unknown): NeededBy | null {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!keyValid(v.date)) return null;
  const reason = v.reason === "new_year" || v.reason === "korite" || v.reason === "tabaski" ? v.reason : "date";
  return { date: v.date, reason };
}

export function readArrival(raw: unknown): Arrival | null {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!keyValid(v.from) || !keyValid(v.to) || typeof v.text !== "string" || !v.text) return null;
  return { from: v.from, to: v.to, text: v.text.slice(0, 40) };
}

export function readCanMeet(raw: unknown): CanMeet | null {
  return raw === "yes" || raw === "maybe" || raw === "no" ? raw : null;
}
