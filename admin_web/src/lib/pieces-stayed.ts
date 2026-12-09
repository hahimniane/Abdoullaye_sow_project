/**
 * Boxes that stayed (docs/PIECES_STAYED.md; the server's `pieces_stayed.js`).
 *
 * A container filled up and some boxes of a package stayed at the shop. On
 * the container (loading, or already shipped) staff tick the box numbers
 * that stayed; they go back to Waiting as a part of the same package and
 * the customer is told. A line remembers its box numbers afterwards
 * (`pieceNumbers`, `pieceNumbersOf`), so "box 4 of 7" is still box 4.
 *
 * Pure: tested in `pieces-stayed.test.ts`.
 */

import { linePieces, pieceLabelName } from "./line-pieces.ts";

type Row = Record<string, unknown>;
const asRow = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {});
const positiveInt = (value: unknown): number => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/** The container states boxes can be marked as stayed in. */
export const STAYED_CONTAINER_STATUSES = ["loading", "shipped"] as const;

export type PieceNumbers = { numbers: number[]; of: number; kept: boolean };

/** The box number of each piece, as its labels print them (1..n of n unless the line kept others). */
export function pieceNumbersOf(line: unknown): PieceNumbers {
  const row = asRow(line);
  const count = linePieces(row).length;
  const raw = row.pieceNumbers;
  const of = positiveInt(row.pieceNumbersOf);
  if (Array.isArray(raw) && raw.length === count && count > 0 && of) {
    const numbers = raw.map(positiveInt);
    if (numbers.every((n) => n > 0 && n <= of) && new Set(numbers).size === numbers.length) {
      return { numbers, of, kept: true };
    }
  }
  return { numbers: Array.from({ length: count }, (_, i) => i + 1), of: count, kept: false };
}

/** "1–2, 4, 6–7": runs of three or more as a range. */
export function numbersText(numbers: number[]): string {
  const list = [...new Set(numbers.map(positiveInt).filter(Boolean))].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    if (j - i >= 2) out.push(`${list[i]}–${list[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(list[k]));
    i = j + 1;
  }
  return out.join(", ");
}

/** Whether "Boxes stayed" is offered: a package of two pieces or more, on a container loading or shipped. */
export function canMarkStayed(line: unknown, containerStatus: unknown): boolean {
  const row = asRow(line);
  if (String(row.kind ?? "") === "car") return false;
  const status = String(containerStatus ?? "") || "loading";
  if (!(STAYED_CONTAINER_STATUSES as readonly string[]).includes(status)) return false;
  return linePieces(row).length >= 2;
}

export type StayedChoice = { number: number; name: string };

/** The boxes to tick, by the number on their label. */
export function stayedChoices(line: unknown): StayedChoice[] {
  const pieces = linePieces(line);
  const { numbers } = pieceNumbersOf(line);
  return pieces.map((piece, i) => ({ number: numbers[i], name: pieceLabelName(piece) }));
}

/** What the confirm button says: refused (null) when none or all are ticked. */
export function stayedSelectionProblem(ticked: number[], total: number): "none" | "all" | null {
  if (ticked.length === 0) return "none";
  if (ticked.length >= total) return "all";
  return null;
}

/**
 * The note under a package that kept box numbers: on the container "Boxes 1, 2, 4, 6, 7 of 7 · 3, 5 stayed";
 * waiting "Boxes 3, 5 of 7 · stayed behind". "" for a package without kept numbers.
 */
export function stayedNoteText(line: unknown, lang: "en" | "fr" = "en"): string {
  const row = asRow(line);
  const own = pieceNumbersOf(row);
  if (!own.kept) return "";
  const fr = lang === "fr";
  const these = numbersText(own.numbers);
  const waiting = !String(row.containerId ?? "");
  if (waiting && String(row.stayedFromContainerId ?? "")) {
    return fr ? `Colis n° ${these} sur ${own.of} · restés au magasin` : `Boxes ${these} of ${own.of} · stayed behind`;
  }
  const stayed = (Array.isArray(row.piecesStayedNumbers) ? row.piecesStayedNumbers : [])
    .map(positiveInt)
    .filter((n) => n > 0 && !own.numbers.includes(n));
  const tail = stayed.length ? (fr ? ` · n° ${numbersText(stayed)} restés` : ` · ${numbersText(stayed)} stayed`) : "";
  return fr ? `Colis n° ${these} sur ${own.of}${tail}` : `Boxes ${these} of ${own.of}${tail}`;
}

/** A fresh id for one "Boxes stayed" request: a retry with the same id changes nothing twice. */
export function newStayedRequestId(random: () => number = Math.random, now: number = Date.now()): string {
  return `stayed-${now.toString(36)}-${Math.floor(random() * 1e9).toString(36)}`;
}

/** The ship warning: packages scanned in part (some scanned, not all). Those boxes may have stayed. */
export function partlyScannedLines<T extends Row>(lines: T[]): T[] {
  return lines.filter((line) => {
    const scanned = positiveInt(line.loadScannedPieces);
    return scanned > 0 && scanned < linePieces(line).length && String(line.kind ?? "") !== "car";
  });
}

/** What the console says once saved, in the reader's language (shown as is, never re-translated). */
export function stayedDoneText(ticked: number[], partCode: string, messaged: boolean, lang: "en" | "fr" = "en"): string {
  const list = numbersText(ticked);
  if (lang === "fr") {
    return `Colis n° ${list} remis en attente${partCode ? ` sous ${partCode}` : ""}.${messaged ? " L’expéditeur et le destinataire ont été prévenus sur WhatsApp." : ""}`;
  }
  return `Boxes ${list} are back in Waiting${partCode ? ` as ${partCode}` : ""}.${messaged ? " The sender and receiver were told on WhatsApp." : ""}`;
}
