// The price per kg a business answers an air request with (docs/PRICE_PER_KG.md).
// Mirror of my_flutter_app/functions/package_per_kg.js (the authority), same
// fixture: functions/test/fixtures/per-kg-cases.json. Weights are whole
// tenths of a kilo.

import { listCentsOf } from "./estimate-display.ts";
import { moneyText as ledgerMoneyText } from "./invoice-ledger.ts";
import { INSIDE_LABELS, type InsideElectronicId } from "./package-inside.ts";

type Row = Record<string, unknown>;
type Lang = "en" | "fr";

export type LowerPrice = { fromTenths: number; cents: number };
export type KgPrice = { cents: number; lower: LowerPrice | null };
/** One kind of device in one piece: each has its own price (owner 2026-12-21). */
export type DeviceRow = { pieceId: string; id: InsideElectronicId; quantity: number; model: string };
/** `normalCents`: what it usually costs, shown crossed out; null when not given. */
export type DevicePrice = { id: InsideElectronicId; quantity: number; cents: number; normalCents: number | null };
export type PerKgScope = { weighedIds: string[]; deviceIds: string[]; deviceRows: DeviceRow[]; tenths: number | null };
/** `devices` is empty for a price sent before each device had its own. */
export type PerKg = KgPrice & Omit<PerKgScope, "deviceRows"> & { devicesCents: number; devices: (DevicePrice & { pieceId: string })[] };
/** What the customer's page gets; `fixedCents` is what the scale does not change. */
export type PerKgView = KgPrice & { tenths: number | null; devicesCents: number; devices: DevicePrice[]; fixedCents: number; weighedIds: string[] };
export type Weighed = {
  tenths: number;
  kgCents: number | null;
  rateCents: number | null;
  lowerUsed: boolean;
  lowerFromTenths: number | null;
  devicesCents: number;
  devices: DevicePrice[];
  totalCents: number;
  hasPhoto: boolean;
};

export const EXAMPLE_TENTHS = 100;
export const SECOND_EXAMPLE_TENTHS = 250;
const MAX_TENTHS = 9000;
const MAX_CENTS = 100_000;
const MAX_DEVICES_CENTS = 10_000_000;
const KG_PER_LB = 0.45359237;
const DEVICES = ["phone", "laptop", "tablet", "electronics"];
const isDevice = (id: unknown): id is InsideElectronicId => DEVICES.includes(String(id));

const asRow = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {});
const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.map(asRow) : []);
const whole = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const ids = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/** What a weight costs: under the lower price's first kilo, never more than that first kilo would. */
export function costOf(price: KgPrice, tenths: number): { cents: number; rateCents: number | null; lowerUsed: boolean } {
  const at = (rate: number, weight: number) => Math.round((rate * weight) / 10);
  const plain = { cents: at(price.cents, tenths), rateCents: price.cents, lowerUsed: false };
  if (!price.lower) return plain;
  if (tenths >= price.lower.fromTenths) return { cents: at(price.lower.cents, tenths), rateCents: price.lower.cents, lowerUsed: true };
  const cap = at(price.lower.cents, price.lower.fromTenths);
  return plain.cents > cap ? { cents: cap, rateCents: null, lowerUsed: true } : plain;
}

const hasDevices = (piece: Row): boolean => rowsOf(asRow(piece.inside).electronics).some((row) => isDevice(row.id));

/** Which pieces the scale prices, which hold electronics, and the weight the customer gave (null when not known). */
export function perKgScope(request: unknown, declined: Record<string, boolean> = {}): PerKgScope {
  const row = asRow(request);
  const none: PerKgScope = { weighedIds: [], deviceIds: [], deviceRows: [], tenths: null };
  if (row.shipMode !== "air") return none;
  const pieces = rowsOf(row.pieces).filter((piece) => !declined[String(piece.id)] && piece.kind !== "car" && listCentsOf(row, piece) === null);
  const deviceIds = pieces.filter(hasDevices).map((piece) => String(piece.id));
  const deviceRows = pieces.flatMap((piece) => rowsOf(asRow(piece.inside).electronics).flatMap((item) =>
    isDevice(item.id) ? [{ pieceId: String(piece.id), id: item.id, quantity: Math.max(1, Number(item.quantity) || 1), model: String(item.model ?? "") }] : []));
  const weighed = pieces.filter((piece) => !hasDevices(piece) || rowsOf(asRow(piece.inside).goods).length > 0);
  if (weighed.length === 0) return none;
  let tenths: number | null = 0;
  for (const piece of weighed) {
    const weight = asRow(asRow(piece.inside).weight);
    const value = Number(weight.value);
    if (!(value > 0)) {
      tenths = null;
      break;
    }
    tenths += Math.max(1, Math.round((weight.unit === "kg" ? value : value * KG_PER_LB) * 10));
  }
  if (tenths !== null && tenths > MAX_TENTHS) tenths = null;
  return { weighedIds: weighed.map((piece) => String(piece.id)), deviceIds, deviceRows, tenths };
}

/** Each weighed or electronics piece's share of the price, for a weight. */
export function sharesOf(perKg: PerKg, tenths: number): Map<string, number> {
  const shares = new Map<string, number>();
  const add = (list: readonly string[], cents: number) => {
    if (list.length === 0) return;
    const base = Math.floor(cents / list.length);
    const rest = cents - base * list.length;
    list.forEach((id, i) => shares.set(id, (shares.get(id) ?? 0) + base + (i < rest ? 1 : 0)));
  };
  add(perKg.weighedIds, costOf(perKg, tenths).cents);
  if (perKg.devices.length > 0) perKg.devices.forEach((row) => add([row.pieceId], row.cents));
  else add(perKg.deviceIds, perKg.devicesCents);
  return shares;
}

/** Whether a new price per kg is never above the last one, whatever the scale says (the server's neverHigher). */
export function neverHigher(before: { perKg: PerKg; totalCents: number }, after: { perKg: PerKg; totalCents: number }): boolean {
  const fixed = (e: { perKg: PerKg; totalCents: number }) => e.totalCents - costOf(e.perKg, e.perKg.tenths ?? EXAMPLE_TENTHS).cents;
  const corners = [1, EXAMPLE_TENTHS, SECOND_EXAMPLE_TENTHS, MAX_TENTHS];
  for (const { perKg } of [before, after]) {
    if (!perKg.lower) continue;
    const from = perKg.lower.fromTenths;
    const cap = Math.floor((from * perKg.lower.cents) / perKg.cents);
    corners.push(from, Math.max(1, from - 1), Math.max(1, cap), cap + 1);
  }
  return corners.every((tenths) => costOf(after.perKg, tenths).cents + fixed(after) <= costOf(before.perKg, tenths).cents + fixed(before));
}

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/** "$250", "$34.82", "250 $", "34,82 $": cents only when there are some. */
export function roundMoney(cents: number, lang: Lang): string {
  const text = ledgerMoneyText(Math.max(0, cents), lang);
  return cents % 100 === 0 ? text.replace(/[.,]00(?=\D*$)/, "") : text;
}

/** "20 kg", "23.5 kg", "23,5 kg". */
export function kgText(tenths: number, lang: Lang): string {
  const value = String(tenths / 10);
  return `${lang === "fr" ? value.replace(".", ",") : value} kg`;
}

/** "$12 per kg". */
export function eachKgText(cents: number, lang: Lang): string {
  return `${roundMoney(cents, lang)} ${lang === "fr" ? "par kg" : "per kg"}`;
}

/** "From 20 kg: $10 per kg". */
export function lowerText(lower: LowerPrice, lang: Lang): string {
  return lang === "fr" ? `À partir de ${kgText(lower.fromTenths, lang)} : ${eachKgText(lower.cents, lang)}` : `From ${kgText(lower.fromTenths, lang)}: ${eachKgText(lower.cents, lang)}`;
}

/** "$12 per kg. From 20 kg: $10 per kg." */
export function perKgText(price: KgPrice, lang: Lang): string {
  return [`${eachKgText(price.cents, lang)}.`, price.lower ? `${lowerText(price.lower, lang)}.` : ""].filter(Boolean).join(" ");
}

/** "25 kg at $10", or just "19 kg" when the lower price's first kilo set the amount. */
export function weightAtText(price: KgPrice, tenths: number, lang: Lang): string {
  const { rateCents } = costOf(price, tenths);
  if (rateCents === null) return kgText(tenths, lang);
  return `${kgText(tenths, lang)} ${lang === "fr" ? "à" : "at"} ${roundMoney(rateCents, lang)}`;
}

/** Why the lower price was used, or "". */
export function lowerUsedText(price: KgPrice, tenths: number, lang: Lang): string {
  return price.lower && costOf(price, tenths).lowerUsed ? lowerReasonText(price.lower.fromTenths, tenths, lang) : "";
}

/** The reason alone, for a weight that got the lower price. `yours` speaks to the customer. */
export function lowerReasonText(fromTenths: number, tenths: number, lang: Lang, yours = false): string {
  const from = kgText(fromTenths, lang);
  if (tenths < fromTenths) {
    return lang === "fr" ? `Pas plus cher que ${from}.` : `Never more than the price of ${from}.`;
  }
  if (lang === "fr") return `${yours ? "Vous avez le prix réduit" : "Prix réduit utilisé"}, car il y a ${from} ou plus.`;
  return `${yours ? "You got the lower price" : "Lower price used"}, because it is ${from} or more.`;
}

/** "Phone", "2 × Tablet": a device's line in a price. */
export function deviceText(row: { id: InsideElectronicId; quantity: number }, lang: Lang): string {
  return `${row.quantity > 1 ? `${row.quantity} × ` : ""}${INSIDE_LABELS[row.id][lang]}`;
}

/** The lines of a price for its devices: one each, or one for all of an older price. */
export function deviceLines(price: { devices: readonly DevicePrice[]; devicesCents: number }, lang: Lang): { label: string; cents: number; normalCents: number | null }[] {
  if (price.devices.length > 0) return price.devices.map((row) => ({ label: deviceText(row, lang), cents: row.cents, normalCents: row.normalCents }));
  return price.devicesCents > 0 ? [{ label: lang === "fr" ? "Téléphone ou appareil" : "Phone or device", cents: price.devicesCents, normalCents: null }] : [];
}

/** The name of a device's price box: "Price for: Phone (iPhone 13)". */
export function deviceBoxLabel(row: DeviceRow, lang: Lang): string {
  return `${lang === "fr" ? "Prix pour :" : "Price for:"} ${deviceText(row, lang)}${row.model ? ` (${row.model})` : ""}`;
}

/** The price in words while the weight is not known; "" for a price with a real total. */
export function perKgUnknownText(view: (KgPrice & { tenths: number | null }) | null | undefined, lang: Lang): string {
  return view && view.tenths === null ? perKgText(view, lang).replace(/\.$/, "") : "";
}

/** The same from a stored request (the staff screens). */
export function storedPerKgText(request: unknown, lang: Lang): string {
  return perKgUnknownText(storedPerKg(request), lang);
}

// ---------------------------------------------------------------------------
// Reading what is stored or sent.
// ---------------------------------------------------------------------------

function readPrice(raw: Row): KgPrice | null {
  if (!whole(raw.cents, 1, MAX_CENTS)) return null;
  const lower = asRow(raw.lower);
  return { cents: raw.cents, lower: whole(lower.fromTenths, 1, MAX_TENTHS) && whole(lower.cents, 1, MAX_CENTS) ? { fromTenths: lower.fromTenths, cents: lower.cents } : null };
}

function readDevices(value: unknown): (DevicePrice & { pieceId: string })[] {
  return rowsOf(value).flatMap((row) => (isDevice(row.id) && whole(row.cents, 0, MAX_DEVICES_CENTS) ?
    [{ pieceId: String(row.pieceId ?? ""), id: row.id, quantity: Math.max(1, Number(row.quantity) || 1), cents: row.cents,
      normalCents: whole(row.normalCents, 1, MAX_DEVICES_CENTS) && row.normalCents > row.cents ? row.normalCents : null }] : []));
}

/** The stored `estimate.perKg` of a request, or null. */
export function storedPerKg(request: unknown): PerKg | null {
  const raw = asRow(asRow(asRow(request).estimate).perKg);
  const price = readPrice(raw);
  if (!price) return null;
  return {
    ...price,
    tenths: whole(raw.tenths, 1, MAX_TENTHS) ? raw.tenths : null,
    weighedIds: ids(raw.weighedIds),
    deviceIds: ids(raw.deviceIds),
    devicesCents: whole(raw.devicesCents, 0, MAX_DEVICES_CENTS) ? raw.devicesCents : 0,
    devices: readDevices(raw.devices),
  };
}

/** The `perKg` of a customer view, or null. */
export function readPerKgView(value: unknown): PerKgView | null {
  const raw = asRow(value);
  const price = readPrice(raw);
  if (!price) return null;
  return {
    ...price,
    tenths: whole(raw.tenths, 1, MAX_TENTHS) ? raw.tenths : null,
    devicesCents: whole(raw.devicesCents, 0, MAX_DEVICES_CENTS) ? raw.devicesCents : 0,
    devices: readDevices(raw.devices),
    fixedCents: Math.max(0, Number(raw.fixedCents) || 0),
    weighedIds: ids(raw.weighedIds),
  };
}

/** The whole price of an offer for a weight: the kilos and everything the scale does not change. */
export function totalAt(view: PerKgView, tenths: number): number {
  return costOf(view, tenths).cents + view.fixedCents;
}

/** What the scale said (`request.weighed`), or null before that. */
export function readWeighed(value: unknown): Weighed | null {
  const raw = asRow(value);
  if (!whole(raw.tenths, 1, MAX_TENTHS)) return null;
  const cents = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  return {
    tenths: raw.tenths,
    kgCents: cents(raw.kgCents),
    rateCents: cents(raw.rateCents),
    lowerUsed: raw.lowerUsed === true,
    lowerFromTenths: whole(raw.lowerFromTenths, 1, MAX_TENTHS) ? raw.lowerFromTenths : null,
    devicesCents: cents(raw.devicesCents) ?? 0,
    devices: readDevices(raw.devices),
    totalCents: cents(raw.totalCents) ?? 0,
    hasPhoto: raw.hasPhoto === true,
  };
}

// ---------------------------------------------------------------------------
// The business's form.
// ---------------------------------------------------------------------------

/** `normals`: each device's optional "Normal price", by deviceKey. */
export type PerKgDraft = { on: boolean; price: string; lowerOn: boolean; from: string; lowerPrice: string; devices: Record<string, string>; normals: Record<string, string>; remember: boolean };

/** Typed dollars to cents ("12", "12.5", "12,50"), null when it is not an amount. */
export function readKgDollars(typed: string): number | null {
  const raw = typed.trim().replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : null;
}

/** Typed kilos to tenths ("23.5", "23,5"), null when it is not a weight up to 900 kg. */
export function readTenths(typed: string): number | null {
  const raw = typed.trim().replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(raw)) return null;
  const tenths = Math.round(Number(raw) * 10);
  return tenths >= 1 && tenths <= MAX_TENTHS ? tenths : null;
}

const dollarsInput = (cents: number, lang: Lang): string => {
  const value = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
  return lang === "fr" ? value.replace(".", ",") : value;
};

/** A price put back in the form's boxes. */
export function draftOfPrice(price: KgPrice, lang: Lang): Pick<PerKgDraft, "price" | "lowerOn" | "from" | "lowerPrice"> {
  return {
    price: dollarsInput(price.cents, lang),
    lowerOn: price.lower !== null,
    from: price.lower ? kgText(price.lower.fromTenths, lang).replace(" kg", "") : "",
    lowerPrice: price.lower ? dollarsInput(price.lower.cents, lang) : "",
  };
}

/** A device's place in the form's `devices`. */
export const deviceKey = (row: { pieceId: string; id: string }): string => `${row.pieceId}|${row.id}`;

/** The prices sent before, back in their boxes; one price for several devices cannot be split, so those stay empty. */
function openDevices(last: PerKg | null, rows: readonly DeviceRow[], lang: Lang): Record<string, string> {
  if (!last) return {};
  if (last.devices.length > 0) return Object.fromEntries(last.devices.map((row) => [deviceKey(row), dollarsInput(row.cents, lang)]));
  return rows.length === 1 && last.deviceIds.length > 0 ? { [deviceKey(rows[0])]: dollarsInput(last.devicesCents, lang) } : {};
}

/** What the form opens with: the price sent before, else per kg with empty boxes. */
export function openPerKgDraft(request: unknown, lang: Lang): PerKgDraft {
  const estimate = asRow(asRow(request).estimate);
  const last = storedPerKg(request);
  const sentByPerson = Number(estimate.version || 0) > 0 && estimate.auto !== true;
  const empty = { price: "", lowerOn: false, from: "", lowerPrice: "" };
  return {
    on: last !== null || !sentByPerson,
    ...(last ? draftOfPrice(last, lang) : empty),
    devices: openDevices(last, perKgScope(request).deviceRows, lang),
    normals: Object.fromEntries((last?.devices ?? []).flatMap((row) => (row.normalCents !== null ? [[deviceKey(row), dollarsInput(row.normalCents, lang)]] : []))),
    remember: true,
  };
}

/** The business's remembered price (`startPackageEstimate`'s perKgPrice), or null. */
export function readSavedPrice(value: unknown): KgPrice | null {
  return readPrice(asRow(value));
}

/** The form as a price, or the first problem (a server code). */
export function readPerKgDraft(draft: PerKgDraft, scope: PerKgScope): { perKg: PerKg | null; error: string } {
  const fail = (error: string) => ({ perKg: null, error });
  const cents = readKgDollars(draft.price);
  if (!whole(cents, 1, MAX_CENTS)) return fail("per_kg_invalid");
  let lower: LowerPrice | null = null;
  if (draft.lowerOn) {
    const fromTenths = readTenths(draft.from);
    const lowerCents = readKgDollars(draft.lowerPrice);
    if (fromTenths === null || !whole(lowerCents, 1, MAX_CENTS)) return fail("per_kg_lower_invalid");
    if (lowerCents >= cents) return fail("per_kg_lower_not_lower");
    lower = { fromTenths, cents: lowerCents };
  }
  const devices: PerKg["devices"] = [];
  for (const row of scope.deviceRows) {
    const typed = readKgDollars(draft.devices[deviceKey(row)] ?? "");
    if (!whole(typed, 0, MAX_DEVICES_CENTS)) return fail("per_kg_devices_required");
    const normalTyped = (draft.normals?.[deviceKey(row)] ?? "").trim();
    const normalCents = normalTyped ? readKgDollars(normalTyped) : null;
    if (normalTyped && (!whole(normalCents, 1, MAX_DEVICES_CENTS) || normalCents < typed)) return fail("normal_price_below");
    devices.push({ pieceId: row.pieceId, id: row.id, quantity: row.quantity, cents: typed, normalCents: normalCents !== null && normalCents > typed ? normalCents : null });
  }
  const devicesCents = devices.reduce((sum, row) => sum + row.cents, 0);
  if (devicesCents > MAX_DEVICES_CENTS) return fail("per_kg_devices_required");
  return { perKg: { cents, lower, weighedIds: scope.weighedIds, deviceIds: scope.deviceIds, tenths: scope.tenths, devicesCents, devices }, error: "" };
}

/** `sendPackageEstimate`'s `perKg`. */
export function perKgPayload(perKg: PerKg, remember: boolean): Record<string, unknown> {
  return { cents: perKg.cents, ...(perKg.lower ? { lower: perKg.lower } : {}), ...(perKg.devices.length > 0 ? { devices: perKg.devices.map(({ pieceId, id, cents, normalCents }) => ({ pieceId, id, cents, ...(normalCents !== null ? { normalCents } : {}) })) } : {}), remember };
}
