// "Fix this request" (docs/FIX_REQUEST.md, owner approved 2026-12-22): the pure part of the panel on the admin
// Requests page. What the customer sent becomes rows to edit (the same kinds, the same car lists and the same
// "What is inside?" facts the customer form uses), and the rows become the pieces the server's `adminFixPackageAsk`
// takes. Nothing here reads Firestore or calls the network.

import { carDescription, MAX_CARS, OLDEST_CAR_YEAR } from "./package-cars.ts";
import {
  emptyInside,
  insidePayload,
  insideProblems,
  isCondition,
  isInsideId,
  readInside,
  type InsideDraft,
} from "./package-inside.ts";

export type FixKind = "barrel" | "box" | "car" | "other";
export const FIX_KINDS: readonly FixKind[] = ["barrel", "box", "car", "other"];
export type FixShipMode = "sea" | "air";

/** One row of the editor: `count` identical pieces. A piece the editor cannot show (a price-list item) is kept as `raw`. */
export type FixRow = {
  key: string;
  kind: FixKind;
  count: number;
  description: string;
  make: string;
  model: string;
  year: string;
  runs: boolean;
  inside: InsideDraft;
  raw: Record<string, unknown> | null;
};

export const FIX_NOTE_MAX = 300;
export const FIX_MAX_PIECES = 50;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const str = (value: unknown, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object") : []);

let nextKey = 0;
/** A React key for a new row. */
export function freshRowKey(): string {
  nextKey += 1;
  return `fix-row-${nextKey}`;
}

export function newRow(kind: FixKind = "barrel", weightUnit: "lb" | "kg" = "lb"): FixRow {
  return { key: freshRowKey(), kind, count: 1, description: "", make: "", model: "", year: "", runs: true, inside: emptyInside(weightUnit), raw: null };
}

/** The stored `inside` facts back into what the picker edits (a price as the customer typed it). */
export function insideToDraft(raw: unknown): InsideDraft {
  const inside = readInside(raw);
  const draft = emptyInside(inside?.weight?.unit ?? "lb");
  if (!inside) return draft;
  const picks = [...inside.electronics.map((row) => row.id), ...inside.goods];
  const counts: InsideDraft["counts"] = {};
  const paid: NonNullable<InsideDraft["paid"]> = {};
  const model: NonNullable<InsideDraft["model"]> = {};
  const currency: NonNullable<InsideDraft["currency"]> = {};
  const condition: NonNullable<InsideDraft["condition"]> = {};
  for (const row of inside.electronics) {
    counts[row.id] = row.quantity;
    paid[row.id] = row.currency === "GNF" ? String(Math.round(row.paidCents / 100)) : String(row.paidCents / 100);
    if (row.model) model[row.id] = row.model;
    if (row.currency === "GNF") currency[row.id] = "GNF";
    if (isCondition(row.condition)) condition[row.id] = row.condition;
  }
  return {
    ...draft,
    picks: picks.filter((id) => isInsideId(id)),
    counts,
    paid,
    model,
    currency,
    condition,
    otherText: inside.otherText ?? "",
    weight: inside.weight ? String(inside.weight.value) : "",
  };
}

function rowOf(piece: Record<string, unknown>): FixRow {
  const kind = str(piece.kind, 20);
  // An item taken from a company's price list is priced by that list: it is kept exactly as it was.
  if (piece.priceItemId || piece.categoryId || piece.weightLb !== undefined) {
    return { ...newRow("other"), description: str(piece.label ?? piece.description, 200), raw: piece };
  }
  if (kind === "car") {
    const car = record(piece.car);
    return { ...newRow("car"), make: str(car.make, 40), model: str(car.model, 40), year: car.year ? String(car.year) : "", runs: car.runs !== false };
  }
  if (kind === "barrel" || kind === "box" || kind === "other") {
    return { ...newRow(kind), description: str(piece.description, 200), inside: insideToDraft(piece.inside) };
  }
  return { ...newRow("other"), description: str(piece.description, 200) };
}

const sameRow = (a: FixRow, b: FixRow) => a.raw === null && b.raw === null && a.kind === b.kind && a.description === b.description && a.make === b.make && a.model === b.model && a.year === b.year && a.runs === b.runs && JSON.stringify(a.inside) === JSON.stringify(b.inside);

/** What the customer sent, as rows: identical neighbours are one row with a count. */
export function rowsFromPieces(pieces: unknown): FixRow[] {
  const rows: FixRow[] = [];
  for (const piece of list(pieces)) {
    const row = rowOf(piece);
    const last = rows[rows.length - 1];
    if (last && sameRow(last, row)) last.count += 1;
    else rows.push(row);
  }
  return rows;
}

/** Row problems as the server's codes, so one list of words serves both ends. */
export function rowProblems(rows: readonly FixRow[], shipMode: FixShipMode, nowYear = new Date().getFullYear()): string[] {
  const codes: string[] = [];
  const add = (code: string) => {
    if (!codes.includes(code)) codes.push(code);
  };
  if (rows.length === 0) add("pieces_required");
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (total > FIX_MAX_PIECES) add("too_many_pieces");
  const cars = rows.filter((row) => row.kind === "car").reduce((sum, row) => sum + row.count, 0);
  if (cars > MAX_CARS) add("too_many_cars");
  for (const row of rows) {
    if (row.raw) continue;
    if (row.kind === "car") {
      const year = Number(row.year);
      const ok = row.make.trim() && row.model.trim() && Number.isInteger(year) && year >= OLDEST_CAR_YEAR && year <= nowYear + 1;
      if (!ok) add("car_invalid");
      continue;
    }
    if (row.kind === "barrel") continue;
    const insideUsed = shipMode === "air" && row.inside.picks.length > 0;
    if (insideUsed) insideProblems(row.inside).forEach(add);
    else if (!row.description.trim()) add("piece_description_required");
  }
  return codes;
}

/** The pieces the server takes: one per piece, a row of several repeated. */
export function piecesFromRows(rows: readonly FixRow[], shipMode: FixShipMode): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const row of rows) {
    for (let i = 0; i < Math.max(1, Math.round(row.count)); i += 1) {
      if (row.raw) {
        out.push({ ...row.raw });
      } else if (row.kind === "car") {
        out.push({ kind: "car", car: { year: Number(row.year), make: row.make.trim(), model: row.model.trim(), runs: row.runs } });
      } else if (row.kind === "barrel") {
        out.push({ kind: "barrel" });
      } else {
        const inside = shipMode === "air" && row.inside.picks.length > 0 ? insidePayload(row.inside) : null;
        const description = row.description.trim();
        out.push({ kind: row.kind, ...(description ? { description } : {}), ...(inside ? { inside } : {}) });
      }
    }
  }
  return out;
}

/** "2 barrels, 1 box, 1 2027 Toyota Corolla": what the panel says the request is (English; French in french-dom.ts per part). */
export function rowSummary(row: FixRow): string {
  if (row.kind === "car") return carDescription({ year: row.year, make: row.make, model: row.model }) || "Car";
  if (row.kind === "barrel") return "Barrel";
  return row.description.trim() || (row.kind === "box" ? "Box" : "Other");
}

export type FixLoad = {
  askId: string;
  shipMode: FixShipMode;
  destinationCountryId: string;
  destinationCountryName: string;
  pieces: unknown[];
  companies: { businessId: string; businessName: string; code: string; status: string }[];
};

/** `adminFixPackageAsk {askId}`, read defensively. */
export function parseFixLoad(data: unknown): FixLoad {
  const row = record(data);
  return {
    askId: str(row.askId, 160),
    shipMode: row.shipMode === "air" ? "air" : "sea",
    destinationCountryId: str(row.destinationCountryId, 80),
    destinationCountryName: str(row.destinationCountryName, 120),
    pieces: Array.isArray(row.pieces) ? row.pieces : [],
    companies: list(row.companies).map((c) => ({ businessId: str(c.businessId, 160), businessName: str(c.businessName, 160), code: str(c.code, 20), status: str(c.status, 40) })),
  };
}

export type FixCompany = { businessId: string; businessName: string; hasIt: boolean; willAdd: boolean; action: string };
export type FixPreview = { companies: FixCompany[]; closes: { businessId: string; businessName: string }[] };

/** `adminFixPackageAsk {askId, input, dryRun: true}`, read defensively. */
export function parseFixPreview(data: unknown): FixPreview {
  const row = record(data);
  return {
    companies: list(row.companies)
      .map((c) => ({ businessId: str(c.businessId, 160), businessName: str(c.businessName, 160), hasIt: c.hasIt === true, willAdd: c.willAdd === true, action: str(c.action, 20) }))
      .filter((c) => c.businessId),
    closes: list(row.closes).map((c) => ({ businessId: str(c.businessId, 160), businessName: str(c.businessName, 160) })).filter((c) => c.businessId),
  };
}

export type FixResult = { updated: string[]; added: string[]; closed: string[]; failed: string[] };

const codes = (value: unknown) => (Array.isArray(value) ? value.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 20)) : []);

/** `adminFixPackageAsk {askId, input}`: the request numbers of every copy it touched. */
export function parseFixResult(data: unknown): FixResult {
  const row = record(data);
  return { updated: codes(row.updated), added: codes(row.added), closed: codes(row.closed), failed: list(row.failed).map((f) => str(f.businessId, 160)) };
}

/** The companies the panel ticks by default: every one that does not have the request yet. */
export function defaultSendTo(preview: FixPreview): string[] {
  return preview.companies.filter((c) => !c.hasIt).map((c) => c.businessId);
}

/** Static English (French in french-dom.ts). */
export function fixErrorText(error: unknown): string {
  const details = ((error as { details?: { reason?: unknown } } | null)?.details ?? {}) as { reason?: unknown };
  const reason = typeof details.reason === "string" ? details.reason : "";
  if (reason === "ask_ended") return "This request has ended, so it cannot be fixed.";
  if (reason === "chosen_received_or_paid") return "The package was already received or paid, so this request cannot be fixed.";
  if (reason === "ask_nobody" || reason === "car_not_offered") return "No company takes this corrected request.";
  if (reason === "car_invalid") return "Check the car: make, model and year.";
  if (reason === "piece_description_required") return "Say what the item is.";
  if (reason.startsWith("inside_")) return "Check what is inside: the model, the price paid, and new or second hand.";
  return "It was not fixed. Try again in a moment.";
}

/** The rows a customer-facing problem code points at, as short English lines (French in french-dom.ts). */
export function problemText(code: string): string {
  switch (code) {
    case "pieces_required":
      return "Add at least one item.";
    case "too_many_pieces":
      return "That is too many items.";
    case "too_many_cars":
      return "That is too many cars.";
    case "car_invalid":
      return "Check the car: make, model and year.";
    case "piece_description_required":
      return "Say what the item is.";
    case "text_too_long":
      // Was "Check the items." (2026-12-27): nothing said which box was too long.
      return "Some writing is too long. \"Which one?\" takes 40 letters at most.";
    default:
      return code.startsWith("inside_") ? "Check what is inside: the model, the price paid, and new or second hand." : "Check the items.";
  }
}
