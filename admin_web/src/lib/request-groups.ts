/**
 * The simple business request screen (docs/BUSINESS_REQUEST_SIMPLE.md): what
 * the price form shows, worked out once and kept pure so it is tested.
 *
 * - Identical items sit in ONE row ("Suitcase × 5") with one price box.
 *   Typing the group's price writes the same per-item price into every item,
 *   so the payload is exactly what typing each item would have sent.
 * - "More options" opens by itself when one of its fields holds a value or
 *   an error.
 * - A closed request reads as one line and two tiles.
 * - A sent price shows a 3-step progress.
 *
 * UI only: nothing here changes what is sent to the server.
 */

import { centsToInput, readDollars, type Lang } from "./package-requests.ts";
import { rowSumText } from "./estimate-row-price.ts";

type Row = Record<string, unknown>;

function asRow(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

function text(value: unknown, max = 500): string {
  return String(value ?? "").trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// Groups of identical items.
// ---------------------------------------------------------------------------

/** What one item is, as the form sees it now. */
export type GroupInput = {
  id: string;
  /** The raw request piece (kind, description, box size, car, inside, the customer's words). */
  raw: unknown;
  /** Its price-list price; null when the business types it. */
  listCents: number | null;
  /** The pieces a line of several holds ("3 × Large box"): such a line keeps its own row. */
  quantity: number;
  /** Refused ("We can't take it"). Refused items group only with refused items. */
  declined: boolean;
  /** Given for free: never grouped. */
  free: boolean;
  /** Has its own normal price typed: never grouped. */
  normal: boolean;
  /** Priced by the scale or as a device (air, per kg). */
  byKg: boolean;
};

export type PieceGroup = {
  /** The first item's id: the group's name for "Price separately". */
  id: string;
  pieceIds: string[];
  /** True when the row stands for more than one item. */
  grouped: boolean;
};

/**
 * Same kind + same description + same box size (and inches) + same car
 * details + same "what is inside" + same words from the customer. Null when
 * the item never groups (free, its own normal price, a line of several).
 */
export function groupKeyOf(input: GroupInput): string | null {
  if (input.free || input.normal || input.quantity > 1) return null;
  const piece = asRow(input.raw);
  const price = asRow(piece.price);
  const car = piece.kind === "car"
    ? [text(piece.year, 8), text(piece.make, 60).toLowerCase(), text(piece.model, 60).toLowerCase(), text(piece.vin, 40).toUpperCase(), piece.runs === false ? "0" : "1", text(piece.transport, 40)]
    : [];
  return JSON.stringify([
    text(piece.kind, 20),
    text(piece.description).toLowerCase(),
    text(piece.boxSize ?? price.boxSize, 20),
    JSON.stringify(piece.dimsIn ?? null),
    car,
    JSON.stringify(piece.inside ?? null),
    text(piece.said).toLowerCase(),
    input.listCents,
    input.declined,
    input.byKg,
  ]);
}

/**
 * The rows of "What they send", in the order the customer listed the items.
 * A group named in `split` ("Price separately") shows one row per item again.
 */
export function groupPieces(inputs: readonly GroupInput[], split: ReadonlySet<string> = new Set()): PieceGroup[] {
  const byKey = new Map<string, string[]>();
  const order: { key: string | null; id: string }[] = [];
  for (const input of inputs) {
    const key = groupKeyOf(input);
    if (key === null) {
      order.push({ key: null, id: input.id });
      continue;
    }
    const members = byKey.get(key);
    if (members) {
      members.push(input.id);
    } else {
      byKey.set(key, [input.id]);
      order.push({ key, id: input.id });
    }
  }
  const out: PieceGroup[] = [];
  for (const entry of order) {
    const ids = entry.key === null ? [entry.id] : (byKey.get(entry.key) ?? [entry.id]);
    if (ids.length > 1 && split.has(ids[0])) {
      for (const id of ids) out.push({ id, pieceIds: [id], grouped: false });
    } else {
      out.push({ id: ids[0], pieceIds: ids, grouped: ids.length > 1 });
    }
  }
  return out;
}

/**
 * The groups that open as separate rows: their items already hold different
 * prices (a price sent before), so one box could not show them.
 */
export function initialSplit(groups: readonly PieceGroup[], prices: Readonly<Record<string, string>>): Set<string> {
  const out = new Set<string>();
  for (const group of groups) {
    if (!group.grouped) continue;
    const typed = group.pieceIds.map((id) => readDollars(prices[id] ?? "") ?? text(prices[id], 20));
    if (typed.some((value) => value !== typed[0])) out.add(group.id);
  }
  return out;
}

export type GroupMode = "each" | "all";

/**
 * The group's typed price, as one price per item. "Each": the very same text
 * in every item (what typing each one sends). "All N together": the total
 * shared out to the cent, the first items taking the odd cents so the items
 * add up to exactly what was typed. Blank or unreadable text is passed on, so
 * the usual check still says what is wrong.
 */
export function groupPriceToPieces(typed: string, mode: GroupMode, count: number, lang: Lang): string[] {
  const n = Math.max(1, Math.floor(count));
  if (mode === "each" || n === 1 || !String(typed ?? "").trim()) return Array.from({ length: n }, () => typed ?? "");
  const cents = readDollars(typed);
  if (cents === null) return Array.from({ length: n }, () => typed);
  const base = Math.floor(cents / n);
  const odd = cents - base * n;
  return Array.from({ length: n }, (_, index) => centsToInput(base + (index < odd ? 1 : 0), lang));
}

/** What the group's box shows when nothing was typed in it yet: the items' price ("Each") or their sum ("All"). */
export function groupTypedFromPieces(prices: readonly string[], mode: GroupMode, lang: Lang): string {
  if (prices.length === 0) return "";
  if (mode === "each" || prices.length === 1) return prices[0] ?? "";
  if (prices.every((value) => !String(value ?? "").trim())) return "";
  let sum = 0;
  for (const value of prices) {
    const cents = readDollars(value ?? "");
    if (cents === null) return "";
    sum += cents;
  }
  return centsToInput(sum, lang);
}

function money(cents: number, lang: Lang): string {
  const value = (cents / 100).toFixed(2);
  return lang === "fr" ? `${value.replace(".", ",")} $` : `$${value}`;
}

/** The sum line of a group: "5 × $60.00 = $300.00" or "All 5 = $300.00"; null when there is nothing to add up. */
export function groupSumText(typed: string, mode: GroupMode, count: number, lang: Lang): string | null {
  if (count <= 1) return null;
  if (mode === "each") return rowSumText(typed, "each", count, lang);
  const cents = readDollars(typed);
  if (cents === null || cents <= 0 || !String(typed ?? "").trim()) return null;
  return lang === "fr" ? `Les ${count} = ${money(cents, lang)}` : `All ${count} = ${money(cents, lang)}`;
}

/** "Suitcase × 5" (or just "Suitcase" for one). */
export function groupTitle(kindLabel: string, count: number): string {
  return count > 1 ? `${kindLabel} × ${count}` : kindLabel;
}

// ---------------------------------------------------------------------------
// "More options".
// ---------------------------------------------------------------------------

export type MoreOptionsState = {
  /** "One price for everything" is ticked on a request of several items. */
  oneTotal: boolean;
  free: Readonly<Record<string, boolean>>;
  normals: Readonly<Record<string, string>>;
  pickupFee: string;
  note: string;
  /** "Arrives in about" has no answer yet (it is required). */
  transitMissing: boolean;
  /** The customer asked "by [date]" and it has no answer yet (it is required). */
  canMeetMissing: boolean;
  /** The last refusal belongs to a field under More options. */
  optionError: boolean;
};

/** Whether "More options" opens by itself: one of its fields holds a value, needs an answer, or has an error. */
export function moreOptionsOpen(state: MoreOptionsState): boolean {
  if (state.optionError || state.oneTotal || state.transitMissing || state.canMeetMissing) return true;
  if (Object.values(state.free).some(Boolean)) return true;
  if (Object.values(state.normals).some((value) => String(value ?? "").trim() !== "")) return true;
  return state.pickupFee.trim() !== "" || state.note.trim() !== "";
}

/** The refusals (server or form codes) that point at a field under More options. */
export const OPTION_ERROR_CODES: ReadonlySet<string> = new Set([
  "total_required",
  "normal_price_below",
  "pickup_fee_invalid",
  "pickup_schedule_invalid",
  "text_too_long",
  "ask_no_contact",
]);

// ---------------------------------------------------------------------------
// The closed summary and the 3-step progress.
// ---------------------------------------------------------------------------

export type ClosedLine = "no_choice" | "lost" | "no_answer" | "declined" | "closed";

/** Which one line a closed request reads. */
export function closedLineOf(request: unknown): ClosedLine {
  const r = asRow(request);
  const state = text(asRow(r.ask).state, 20);
  if (state === "no_choice" || state === "lost" || state === "no_answer") return state;
  if (state === "declined" || text(r.status, 40) === "declined") return "declined";
  return "closed";
}

/** The one line, in both languages. */
export function closedLineText(line: ClosedLine, lang: Lang): string {
  const fr = lang === "fr";
  switch (line) {
    case "no_choice":
      return fr ? "Le client n’a choisi personne" : "The customer did not choose anyone";
    case "lost":
      return fr ? "Le client a choisi une autre entreprise" : "The customer chose another company";
    case "no_answer":
      return fr ? "Vous n’avez pas répondu à temps" : "You did not answer in time";
    case "declined":
      return fr ? "Vous avez dit pas pour nous" : "You said not for us";
    default:
      return fr ? "Cette demande est fermée" : "This request is closed";
  }
}

/** The result tile: "Lowest of 2" (green) or "2nd lowest of 3"; null without a rank. */
export function closedResultTile(request: unknown, lang: Lang): { text: string; good: boolean } | null {
  // Laawol collected the prices (docs/LAAWOL_HANDLES.md): the company is not told where its price ranked.
  if (asRow(request).handledBy === "laawol" || asRow(asRow(request).handling).by === "laawol") return null;
  const rank = asRow(asRow(asRow(request).ask).rank);
  const position = Number(rank.position);
  const of = Number(rank.of);
  if (!Number.isInteger(position) || !Number.isInteger(of) || of < 2 || position < 1 || position > of) return null;
  if (position === 1) return { text: lang === "fr" ? `Le plus bas sur ${of}` : `Lowest of ${of}`, good: true };
  if (lang === "fr") return { text: `${position}e plus bas sur ${of}`, good: false };
  const tens = position % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[position % 10] ?? "th";
  return { text: `${position}${suffix} lowest of ${of}`, good: false };
}

export type ProgressStep = 0 | 1 | 2 | 3;

/**
 * Where a sent price stands: 1 = "They choose" (the price is sent), 2 =
 * "They pay" (chosen / agreed), 3 = all done (paid). 0 = no price yet.
 */
export function progressStep(state: { priceSent: boolean; chosen: boolean; paid: boolean }): ProgressStep {
  if (!state.priceSent) return 0;
  if (!state.chosen) return 1;
  return state.paid ? 3 : 2;
}

/** The request's own progress state, read defensively. */
export function progressOf(request: unknown): ProgressStep {
  const r = asRow(request);
  const version = Number(asRow(r.estimate).version || 0);
  const status = text(r.status, 40);
  const pay = text(asRow(r.payNow).status, 20);
  const chosen = status === "confirmed" || status === "received" || text(asRow(r.ask).state, 20) === "chosen";
  const paid = pay === "paid" || pay === "partly_refunded" || text(asRow(r.payment).timing, 20) === "card";
  return progressStep({ priceSent: Number.isInteger(version) && version > 0, chosen, paid });
}

/** The words of the 3 steps, in both languages. */
export function progressWords(lang: Lang): [string, string, string] {
  return lang === "fr" ? ["Prix envoyé", "Ils choisissent", "Ils paient"] : ["Price sent", "They choose", "They pay"];
}
