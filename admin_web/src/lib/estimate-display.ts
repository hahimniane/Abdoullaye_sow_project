// Mirror of my_flutter_app/functions/estimate_display.js (the authority;
// docs/PRICE_CLARITY.md): Free, quoted and list lines, the normal price and
// what the customer saves. Same fixture:
// functions/test/fixtures/estimate-display-cases.json.

type Row = Record<string, unknown>;

export type ClarityLine = { id: string; cents: number; free: boolean; quoted: boolean; normalCents: number | null; savedCents: number };
export type Clarity = { oneTotal: boolean; itemsCents: number; lines: ClarityLine[]; normalItemsCents: number | null; savedCents: number; forAll?: boolean };

const isCents = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * A piece's list price (the server's listCentsOf): the stored `listCents`,
 * else the first automatic estimate, else the piece's own price while no
 * person has priced it yet.
 */
export function listCentsOf(request: Row | null | undefined, piece: Row | null | undefined): number | null {
  if (isCents(piece?.listCents)) return piece.listCents;
  const history = (Array.isArray(request?.estimateHistory) ? request.estimateHistory : []) as unknown[];
  const versions = [...history, request?.estimate].filter((e): e is Row => Boolean(e) && typeof e === "object");
  const auto = versions.find((e) => e.auto === true);
  if (auto) {
    const row = ((Array.isArray(auto.pieces) ? auto.pieces : []) as Row[]).find((r) => r?.id === piece?.id);
    if (row && isCents(row.cents)) return row.cents;
  }
  const priced = versions.some((e) => e.auto !== true);
  if (!priced && isCents(piece?.estimateCents)) return piece.estimateCents;
  return null;
}

/** A row's normal price: the list price, else the typed "Normal price". */
export function normalCentsOf(row: Row | null | undefined): number | null {
  if (isCents(row?.listCents)) return row.listCents;
  if (isCents(row?.normalCents) && row.normalCents > 0) return row.normalCents;
  return null;
}

/** What the customer is shown for an estimate (see the server's estimateSavings). */
export function estimateSavings(estimate: Row | null | undefined): Clarity {
  const rows = (Array.isArray(estimate?.pieces) ? estimate.pieces : []) as Row[];
  // No weight yet (docs/PRICE_PER_KG.md): the lines have no price of their own.
  const oneTotal = estimate?.oneTotal === true || rows.some((row) => row?.byWeight === true && !isCents(row?.cents));
  const itemsCents = rows.reduce((sum, row) => sum + (isCents(row?.cents) ? row.cents : 0), 0);
  const lines: ClarityLine[] = rows.map((row) => {
    const cents = isCents(row?.cents) ? row.cents : 0;
    const normal = normalCentsOf(row);
    const saved = !oneTotal && normal !== null && normal > cents ? normal - cents : 0;
    return { id: String(row?.id ?? ""), cents, free: row?.free === true, quoted: !isCents(row?.listCents), normalCents: saved > 0 ? normal : null, savedCents: saved };
  });
  if (oneTotal) {
    const normals = rows.map(normalCentsOf);
    const known = rows.length > 0 && normals.every((n) => n !== null);
    const normalItems = known ? (normals as number[]).reduce((s, n) => s + n, 0) : null;
    const saved = normalItems !== null && normalItems > itemsCents ? normalItems - itemsCents : 0;
    return { oneTotal, itemsCents, lines, normalItemsCents: saved > 0 ? normalItems : null, savedCents: saved };
  }
  const saved = lines.reduce((sum, line) => sum + line.savedCents, 0);
  return { oneTotal, itemsCents, lines, normalItemsCents: saved > 0 ? itemsCents + saved : null, savedCents: saved };
}

/**
 * Whether the discount holds only while the customer sends everything
 * (docs/DISCOUNT_FOR_EVERYTHING.md): ticked by the business AND a real
 * saving is shown. Mirrors the server's discountIsForAll.
 */
export function discountIsForAll(estimate: Row | null | undefined): boolean {
  return estimate?.forAll === true && estimateSavings(estimate).savedCents > 0;
}

/** A row's price once the discount no longer holds (the server's normalPriceOfRow). */
export function normalPriceOfRow(row: Row | null | undefined, oneTotal: boolean): number {
  const cents = isCents(row?.cents) ? row.cents : 0;
  const normal = normalCentsOf(row);
  if (normal === null) return cents;
  return oneTotal || normal > cents ? normal : cents;
}

/** What "I will send less" may keep, as the server sends it (`estimate.sendLess`). */
export type SendLessRow = { id: string; max: number; normalCents: number };
export type SendLessOptions = { pickupFeeCents: number; savedCents: number; rows: SendLessRow[] };

export function sendLessOf(raw: unknown): SendLessOptions | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Row;
  const rows = ((Array.isArray(value.rows) ? value.rows : []) as Row[])
    .map((r) => ({ id: String(r.id ?? ""), max: Number.isInteger(r.max) && (r.max as number) > 0 ? (r.max as number) : 1, normalCents: isCents(r.normalCents) ? r.normalCents : 0 }))
    .filter((r) => r.id);
  if (rows.length === 0) return null;
  return { pickupFeeCents: isCents(value.pickupFeeCents) ? value.pickupFeeCents : 0, savedCents: isCents(value.savedCents) ? value.savedCents : 0, rows };
}

/** The price of what is kept (the server's sendLessPlan total): `kept` is how many of each row. */
export function sendLessTotal(options: SendLessOptions, kept: Record<string, number>): number {
  return options.rows.reduce((sum, row) => {
    const quantity = Math.max(0, Math.min(row.max, Math.trunc(kept[row.id] ?? 0)));
    if (quantity < 1) return sum;
    return sum + (quantity >= row.max ? row.normalCents : Math.round((row.normalCents * quantity) / row.max));
  }, 0) + options.pickupFeeCents;
}

/** Whether the customer took something off: fewer of a row, or a row gone. */
export function sendLessChanged(options: SendLessOptions, kept: Record<string, number>): boolean {
  return options.rows.some((row) => (kept[row.id] ?? 0) < row.max);
}

/** How many things are kept in all. */
export function sendLessCount(options: SendLessOptions, kept: Record<string, number>): number {
  return options.rows.reduce((sum, row) => sum + Math.max(0, Math.min(row.max, Math.trunc(kept[row.id] ?? 0))), 0);
}

/** The `clarity` the server puts on a customer view, read defensively. */
/**
 * The same price with no "normal price / you save" (docs/LAAWOL_HANDLES.md, owner 2027-01-02): on an ask Laawol
 * handles the customer sees each company's final price only, never what it was before.
 */
export function withoutSavings(clarity: Clarity | null): Clarity | null {
  if (!clarity) return null;
  return {
    ...clarity,
    normalItemsCents: null,
    savedCents: 0,
    forAll: false,
    lines: clarity.lines.map((line) => ({ ...line, normalCents: null, savedCents: 0 })),
  };
}

export function clarityOf(raw: unknown): Clarity | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Row;
  const pieces = (Array.isArray(value.pieces) ? value.pieces : []) as Row[];
  return {
    oneTotal: value.oneTotal === true,
    itemsCents: pieces.reduce((sum, p) => sum + (isCents(p.cents) ? p.cents : 0), 0),
    normalItemsCents: isCents(value.normalItemsCents) ? value.normalItemsCents : null,
    savedCents: isCents(value.savedCents) ? value.savedCents : 0,
    forAll: value.forAll === true,
    lines: pieces.map((p) => ({
      id: String(p.id ?? ""), cents: isCents(p.cents) ? p.cents : 0, free: p.free === true, quoted: p.quoted === true,
      normalCents: isCents(p.normalCents) ? p.normalCents : null, savedCents: isCents(p.savedCents) ? p.savedCents : 0,
    })),
  };
}
