/**
 * A quoted line that holds several of the same thing ("3 × Large box"): the
 * business types the price of ONE ("Each") or of the whole line ("All 3
 * together"), and sees what the line comes to. Pure - the editor keeps the
 * typed number and the choice; everything downstream (the total, the
 * discount, the payload, the server) still works on the line's total.
 *
 * Nothing is stored about how a line was typed (the same rule as the pieces
 * editor): a saved total that divides evenly opens as "Each", any other as
 * "All together".
 */

import { requestBoxOf } from "./package-box.ts";
import { centsToInput, readDollars, type Lang } from "./package-requests.ts";

export type RowMode = "each" | "all";

/**
 * How many identical things a line the business prices itself holds: a box
 * line's quantity when it is more than one, else 1. A line priced from the
 * price list is never typed, so it is 1 here.
 */
export function quotedRowQuantity(rawPiece: unknown, listCents: number | null, lang: Lang): number {
  if (listCents !== null) return 1;
  const box = requestBoxOf(rawPiece, lang);
  return box && Number.isInteger(box.quantity) && box.quantity > 1 ? box.quantity : 1;
}

/** What the typed number makes for the whole line, in cents; null when it cannot be read. */
export function rowTotalCents(typed: string, mode: RowMode, quantity: number): number | null {
  const cents = readDollars(typed);
  if (cents === null) return null;
  return mode === "each" && quantity > 1 ? cents * quantity : cents;
}

/**
 * The line's total as the rest of the editor reads it. Blank stays blank and
 * an unreadable number is passed through untouched, so the existing checks
 * still say "enter an amount".
 */
export function rowTotalText(typed: string, mode: RowMode, quantity: number, lang: Lang): string {
  if (mode !== "each" || quantity <= 1 || !String(typed ?? "").trim()) return typed ?? "";
  const total = rowTotalCents(typed, mode, quantity);
  return total === null ? typed : centsToInput(total, lang);
}

/**
 * How saved line totals open: "Each" (the totals divided) when every one of
 * them divides evenly by the quantity - or none is saved yet - else "All
 * together" with the totals as they are.
 */
export function rowDraftFromTotals(totals: string[], quantity: number, lang: Lang): { mode: RowMode; typed: string[] } {
  if (quantity <= 1) return { mode: "all", typed: totals };
  const cents = totals.map((value) => (String(value ?? "").trim() ? readDollars(value) : undefined));
  const even = cents.every((value) => value === undefined || (value !== null && value % quantity === 0));
  if (!even) return { mode: "all", typed: totals };
  return {
    mode: "each",
    typed: cents.map((value, index) => (typeof value === "number" ? centsToInput(value / quantity, lang) : (totals[index] ?? ""))),
  };
}

function money(cents: number, lang: Lang): string {
  const value = (cents / 100).toFixed(2);
  return lang === "fr" ? `${value.replace(".", ",")} $` : `$${value}`;
}

/** "3 × $40.00 = $120.00" under a per-piece price; null when there is nothing to add up. */
export function rowSumText(typed: string, mode: RowMode, quantity: number, lang: Lang): string | null {
  if (mode !== "each" || quantity <= 1) return null;
  const each = readDollars(typed);
  if (each === null || each <= 0 || !String(typed ?? "").trim()) return null;
  return `${quantity} × ${money(each, lang)} = ${money(each * quantity, lang)}`;
}

/** The words of the two choices and of the price field. */
export function rowModeWords(quantity: number, lang: Lang): { each: string; all: string; priceEach: string; priceAll: string; normalEach: string; normalAll: string } {
  return lang === "fr"
    ? {
        each: "Chacun",
        all: `Les ${quantity} ensemble`,
        priceEach: "Prix pour 1 ($)",
        priceAll: `Prix pour les ${quantity} ($)`,
        normalEach: "Prix normal pour 1 ($, facultatif)",
        normalAll: `Prix normal pour les ${quantity} ($, facultatif)`,
      }
    : {
        each: "Each",
        all: `All ${quantity} together`,
        priceEach: "Price for 1 ($)",
        priceAll: `Price for all ${quantity} ($)`,
        normalEach: "Normal price for 1 ($, optional)",
        normalAll: `Normal price for all ${quantity} ($, optional)`,
      };
}

function idOf(rawPiece: unknown): string {
  return rawPiece && typeof rawPiece === "object" ? String((rawPiece as { id?: unknown }).id ?? "").trim() : "";
}

/**
 * How the editor's quoted lines open: for each line of several, its choice
 * and the numbers to show (the saved totals divided when it opens as "Each").
 */
export function openRowDrafts(
  rawPieces: unknown[],
  listPrices: Map<string, number | null>,
  prices: Record<string, string>,
  normals: Record<string, string>,
  lang: Lang,
): { modes: Record<string, RowMode>; prices: Record<string, string>; normals: Record<string, string> } {
  const out = { modes: {} as Record<string, RowMode>, prices: { ...prices }, normals: { ...normals } };
  for (const raw of rawPieces) {
    const id = idOf(raw);
    const quantity = quotedRowQuantity(raw, listPrices.get(id) ?? null, lang);
    if (!id || quantity <= 1) continue;
    const opened = rowDraftFromTotals([prices[id] ?? "", normals[id] ?? ""], quantity, lang);
    out.modes[id] = opened.mode;
    out.prices[id] = opened.typed[0];
    if (opened.typed[1]) out.normals[id] = opened.typed[1];
  }
  return out;
}

/** The typed numbers as whole-line totals, which is what the total, the discount and the payload read. */
export function lineTotalTexts(
  rawPieces: unknown[],
  listPrices: Map<string, number | null>,
  typed: Record<string, string>,
  modes: Record<string, RowMode>,
  lang: Lang,
): Record<string, string> {
  const out = { ...typed };
  for (const raw of rawPieces) {
    const id = idOf(raw);
    const quantity = quotedRowQuantity(raw, listPrices.get(id) ?? null, lang);
    if (!id || quantity <= 1 || !(id in typed)) continue;
    out[id] = rowTotalText(typed[id] ?? "", modes[id] ?? "each", quantity, lang);
  }
  return out;
}
