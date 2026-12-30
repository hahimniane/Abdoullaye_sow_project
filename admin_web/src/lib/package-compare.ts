/**
 * The customer's "Send a package" flow, as pure rules (docs/PACKAGE_PRICE_LIST.md
 * §6): country, Sea or Air, the items (built from what the businesses that ship
 * there price), how it reaches the business, the comparison with each
 * business's total, the drop-off or pickup time, and the payload.
 *
 * Pure: no Firebase, no React, no clock except what callers pass.
 * `package-price-list.ts` prices a basket the way the server does; the server
 * (functions/package_requests.js) stays the authority, so everything here only
 * lets a form say what is wrong, and what it will cost, before sending.
 *
 * Copy: sentences built from data (dates, money, hours, counts) are produced
 * here in the page's language and rendered `data-no-translate`; static
 * strings live in the components and french-dom.ts.
 */

import { neededByPayload, type NeededBy } from "./arrive-by.ts";
import { INSIDE_LABELS, emptyInside, insidePayload, insideProblems, insidePicksName, type Inside, type InsideDraft } from "./package-inside.ts";
import { paymentNote } from "./package-form-copy.ts";
import {
  MAX_CARS,
  addCarLine,
  carCount,
  carDescription,
  carLineProblems,
  carPieceFor,
  businessTakesBasket,
  linesForOption,
  optionCarsOnly,
  optionTakesCars,
  packagesLeftOut,
  type CarLine,
  type CarPiece,
} from "./package-cars.ts";
import { boxLineProblems, boxLineSize, boxPieceFor, boxSizeLabel, newBoxLine, type BoxLine } from "./package-box.ts";
import {
  CATEGORIES,
  LIMIT as PRICE_LIMIT,
  SIZE_PRESETS,
  convertWeight,
  priceBasket,
  rankOptions,
  unitOf,
  type BasketResult,
  type NextDepartureResult,
  type PiecePrice,
  type PriceMode,
  type WeightUnit,
} from "./package-price-list.ts";
import {
  DEFAULT_TIME_ZONE,
  PICKUP_WINDOW_LABELS,
  REQUEST_LIMITS,
  addDaysToKey,
  dateKeyValid,
  dayIsOpen,
  e164,
  HIDES_BARREL_PRICE,
  barrelPriceHidden,
  moneyText,
  optionTakesBarrels,
  pickableDays,
  plannedDayText,
  selectedLocation,
  todayKeyIn,
  weekdayOfKey,
  type Handoff,
  type Lang,
  type PhotoDraft,
  type PickupWindow,
  type PublicPiecePrice,
  type PublicRequest,
  type RequestOption,
  type WeekHours,
} from "./package-requests.ts";

export type ShipMode = PriceMode;
export const SHIP_MODES: readonly ShipMode[] = ["sea", "air"];
export type SortKey = "best" | "price" | "rating" | "soonest";
export const SORT_KEYS: readonly SortKey[] = ["best", "price", "rating", "soonest"];

const text = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);

// ---------------------------------------------------------------------------
// Which businesses ship there, and by which mode.
// ---------------------------------------------------------------------------

/** The options for one country that can carry by `mode` (Air only where a business flies). */
export function modeOptions(options: readonly RequestOption[], countryId: string, mode: ShipMode): RequestOption[] {
  return options
    .filter((option) => option.country.id === countryId)
    .filter((option) => (mode === "air" ? option.shipsByAir === true : option.shipsBySea !== false))
    .sort((a, b) => a.businessName.localeCompare(b.businessName));
}

/** Whether any business offers Sea to a country (an air-only business sends `shipsBySea: false`). */
export function seaOffered(options: readonly RequestOption[], countryId: string): boolean {
  return modeOptions(options, countryId, "sea").length > 0;
}

/** The mode a country starts on: Sea, unless nobody ships by sea there and someone flies. */
export function startMode(options: readonly RequestOption[], countryId: string): ShipMode {
  return !seaOffered(options, countryId) && airOffered(options, countryId) ? "air" : "sea";
}

/** Whether any business offers Air to a country. */
export function airOffered(options: readonly RequestOption[], countryId: string): boolean {
  return modeOptions(options, countryId, "air").length > 0;
}

// ---------------------------------------------------------------------------
// The item catalog: what the businesses that ship there price.
// ---------------------------------------------------------------------------

export type ItemEntry = {
  key: string;
  label: string;
  categoryId: string;
  /** The smallest and largest "up to X each" among businesses (0 = no weight limit), in the catalog's unit. */
  minIncludedLb: number;
  maxIncludedLb: number;
};

export type Catalog = {
  items: ItemEntry[];
  /** Categories priced per pound by at least one business, in the shared order. */
  categories: string[];
  /** A barrel (sea only): some business there takes them, its price shown or not. */
  barrel: boolean;
};

const CATEGORY_ORDER = new Map<string, number>(CATEGORIES.map((category, index) => [category.id, index]));

export function itemKey(categoryId: string, label: string): string {
  return `${categoryId}|${text(label, 60).toLowerCase()}`;
}

export function categoryLabel(categoryId: string, lang: Lang): string {
  const category = CATEGORIES.find((row) => row.id === categoryId);
  return category ? category[lang === "fr" ? "fr" : "en"] : categoryId;
}

/**
 * The unit the weight questions are asked in (docs/SHIPPING_SIMPLE_HOME.md
 * K2): the business's own on its own link, pounds when several businesses
 * are compared (each prices the customer's weight in its own unit).
 */
export function catalogWeightUnit(options: readonly RequestOption[], onlyBusinessId = ""): WeightUnit {
  if (!onlyBusinessId) return "lb";
  const mine = options.filter((option) => option.businessId === onlyBusinessId);
  return mine.some((option) => SHIP_MODES.some((mode) => unitOf(option.routes?.[mode]) === "kg")) ? "kg" : "lb";
}

/**
 * Items from `routes[mode].items` by name and category across businesses,
 * plus per-weight categories and the barrel. Included weights are shown in
 * `unit` (a route in the other unit is converted).
 */
export function buildCatalog(options: readonly RequestOption[], mode: ShipMode, unit: WeightUnit = "lb"): Catalog {
  const items = new Map<string, ItemEntry>();
  const categories = new Set<string>();
  for (const option of options) {
    const route = option.routes?.[mode] ?? null;
    for (const item of route?.items ?? []) {
      if (!CATEGORY_ORDER.has(item.categoryId)) continue;
      const key = itemKey(item.categoryId, item.label);
      const included = Number(item.includedLb) > 0 ? convertWeight(Number(item.includedLb), unitOf(route), unit) : 0;
      const known = items.get(key);
      if (known) {
        known.minIncludedLb = Math.min(known.minIncludedLb, included);
        known.maxIncludedLb = Math.max(known.maxIncludedLb, included);
        // "Phone" and "phone" are one item: show the capitalised spelling.
        if (/^\p{Ll}/u.test(known.label) && /^\p{Lu}/u.test(item.label)) known.label = text(item.label, 60);
      } else {
        items.set(key, { key, label: text(item.label, 60), categoryId: item.categoryId, minIncludedLb: included, maxIncludedLb: included });
      }
    }
    for (const [categoryId, cents] of Object.entries(route?.perLbCents ?? {})) {
      if (CATEGORY_ORDER.has(categoryId) && Number(cents) > 0) categories.add(categoryId);
    }
    for (const categoryId of route?.weightCategories ?? []) {
      if (CATEGORY_ORDER.has(categoryId)) categories.add(categoryId);
    }
  }
  const order = (id: string) => CATEGORY_ORDER.get(id) ?? 99;
  return {
    items: [...items.values()].sort((a, b) => order(a.categoryId) - order(b.categoryId) || a.label.localeCompare(b.label)),
    categories: [...categories].sort((a, b) => order(a) - order(b)),
    barrel: mode === "sea" && options.some(optionTakesBarrels),
  };
}

/** "up to 2 lb each" ("2 kg" on a kilo catalog) for an item some business limits by weight, else "". */
export function includedLbText(entry: Pick<ItemEntry, "minIncludedLb" | "maxIncludedLb">, lang: Lang, unit: WeightUnit = "lb"): string {
  const lo = entry.minIncludedLb;
  const hi = entry.maxIncludedLb;
  if (!(hi > 0)) return "";
  const num = (n: number) => (lang === "fr" ? String(n).replace(".", ",") : String(n));
  const range = lo > 0 && lo !== hi ? `${num(lo)}–${num(hi)}` : num(hi);
  // A business with no limit beside one with a limit: say the limit, not a promise.
  return lang === "fr" ? `jusqu’à ${range} ${unit} chacun` : `up to ${range} ${unit} each`;
}

// ---------------------------------------------------------------------------
// The basket the customer builds.
// ---------------------------------------------------------------------------

export type BasketLine =
  | { key: string; type: "item"; catalogKey: string; label: string; categoryId: string; quantity: number }
  | { key: string; type: "barrel"; quantity: number }
  | { key: string; type: "weight"; categoryId: string; weightLb: string; weightUnit: WeightUnit; sizePreset: string }
  | { key: string; type: "other"; kind: "box" | "other"; description: string; photos: PhotoDraft[]; inside?: InsideDraft }
  | BoxLine
  | CarLine;

let lineSerial = 0;
export function newLineKey(): string {
  lineSerial += 1;
  return `line-${Date.now()}-${lineSerial}`;
}

export function itemQuantity(lines: readonly BasketLine[], catalogKey: string): number {
  const line = lines.find((row) => row.type === "item" && row.catalogKey === catalogKey);
  return line && line.type === "item" ? line.quantity : 0;
}

/** Sets how many of an item (0 removes it); never above the server's 50. */
export function setItemQuantity(lines: readonly BasketLine[], entry: Pick<ItemEntry, "key" | "label" | "categoryId">, quantity: number): BasketLine[] {
  const n = Math.max(0, Math.min(PRICE_LIMIT.QUANTITY, Math.floor(Number(quantity) || 0)));
  const rest = lines.filter((row) => !(row.type === "item" && row.catalogKey === entry.key));
  if (n === 0) return rest;
  const own = lines.find((row) => row.type === "item" && row.catalogKey === entry.key);
  const next: BasketLine = { key: own?.key ?? newLineKey(), type: "item", catalogKey: entry.key, label: entry.label, categoryId: entry.categoryId, quantity: n };
  return own ? lines.map((row) => (row === own ? next : row)) : [...rest, next];
}

export function barrelQuantity(lines: readonly BasketLine[]): number {
  const line = lines.find((row) => row.type === "barrel");
  return line && line.type === "barrel" ? line.quantity : 0;
}

export function setBarrelQuantity(lines: readonly BasketLine[], quantity: number): BasketLine[] {
  const n = Math.max(0, Math.min(REQUEST_LIMITS.pieces, Math.floor(Number(quantity) || 0)));
  const own = lines.find((row) => row.type === "barrel");
  if (n === 0) return lines.filter((row) => row.type !== "barrel");
  if (own) return lines.map((row) => (row === own ? { ...row, quantity: n } : row));
  return [...lines, { key: newLineKey(), type: "barrel", quantity: n }];
}

/** A by-weight line; `weightLb` is the number as typed, in `weightUnit` (the name is legacy). */
export function addWeightLine(lines: readonly BasketLine[], categoryId: string, weightUnit: WeightUnit = "lb"): BasketLine[] {
  return [...lines, { key: newLineKey(), type: "weight", categoryId, weightLb: "", weightUnit, sizePreset: "" }];
}

/** "Something else": a box by default on Air; on Sea a box is its own line (addBoxLine), so this one starts as "other". */
export function addOtherLine(lines: readonly BasketLine[], kind: "box" | "other" = "box"): BasketLine[] {
  return [...lines, { key: newLineKey(), type: "other", kind, description: "", photos: [] }];
}

/** A Sea box: a size card, optional inches, a quantity and up to 3 photos (docs/PACKAGE_BOX_SIZES_PAY_NOW.md). */
export function addBoxLine(lines: readonly BasketLine[]): BasketLine[] {
  return [...lines, newBoxLine(newLineKey())];
}

/** A car (up to 3 a request): make, model and year from the car catalog, runs or not, optional VIN and transport. */
export function addCar(lines: readonly BasketLine[]): BasketLine[] {
  return addCarLine(lines, newLineKey()) as BasketLine[];
}

/** A size button: fills the weight with the preset's, in the line's unit (still editable). */
export function applySizePreset(line: Extract<BasketLine, { type: "weight" }>, presetId: string): Extract<BasketLine, { type: "weight" }> {
  const preset = SIZE_PRESETS.find((row) => row.id === presetId);
  return preset ? { ...line, sizePreset: preset.id, weightLb: String(preset[line.weightUnit]) } : line;
}

/** Typing a weight by hand drops the size preset unless it still says the same number. */
export function typeWeight(line: Extract<BasketLine, { type: "weight" }>, typed: string): Extract<BasketLine, { type: "weight" }> {
  const preset = SIZE_PRESETS.find((row) => row.id === line.sizePreset);
  return { ...line, weightLb: typed, sizePreset: preset && String(preset[line.weightUnit]) === typed.trim() ? preset.id : "" };
}

/**
 * The lb / kg choice on a weight line. A size button keeps its meaning (its
 * weight in the new unit); a number typed by hand is converted, to a tenth,
 * as the server would before pricing; one that does not read stays as typed.
 */
export function setWeightUnit(line: Extract<BasketLine, { type: "weight" }>, unit: WeightUnit): Extract<BasketLine, { type: "weight" }> {
  if (line.weightUnit === unit) return line;
  const preset = SIZE_PRESETS.find((row) => row.id === line.sizePreset);
  if (preset) return { ...line, weightUnit: unit, weightLb: String(preset[unit]) };
  const read = readWeight(line.weightLb, line.weightUnit);
  return { ...line, weightUnit: unit, weightLb: read === null ? line.weightLb : String(convertWeight(read, line.weightUnit, unit)) };
}

/** A weight as typed ("10", "10,5") to a tenth, or null outside the server's 0.1 to 2,000 lb (0.1 to 900 kg). */
export function readWeight(typed: string, unit: WeightUnit = "lb"): number | null {
  const raw = text(typed, 12).replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const value = Math.round(Number(raw) * 10) / 10;
  return value >= 0.1 && value <= (unit === "kg" ? PRICE_LIMIT.WEIGHT_KG : PRICE_LIMIT.WEIGHT_LB) ? value : null;
}

/** How many physical pieces the basket is: a barrel each, one for any other line (an item's quantity is one piece). */
export function pieceCount(lines: readonly BasketLine[]): number {
  return lines.reduce((sum, line) => sum + (line.type === "barrel" ? line.quantity : 1), 0);
}

/**
 * One line per piece of the basket that is not a car (cars have carSummaryLines), for the review's
 * "What they will see": "2 × Barrel", "Large box", "Phone (iPhone 13 Pro)". An air package names the
 * devices tapped with their brand or model (12/30: the review said only "1 piece").
 */
export function pieceSummaryLines(lines: readonly BasketLine[], lang: Lang): string[] {
  return lines.filter((line) => line.type !== "car").map((line) => {
    if (line.type === "other" && !line.description.trim()) {
      const inside = insidePicksName(line.inside, lang);
      if (inside) return inside;
    }
    const name = lineName(line);
    const label = lang === "fr" ? name.fr : name.en;
    return name.quantity > 1 ? `${name.quantity} × ${label}` : label;
  });
}

/** A line that carries photos: a box, a "something else", or a car. */
export type PhotoCarryingLine = Extract<BasketLine, { type: "other" | "box" | "car" }>;
export function hasPhotos(line: BasketLine): line is PhotoCarryingLine {
  return line.type === "other" || line.type === "box" || line.type === "car";
}

export function photosStillUploading(lines: readonly BasketLine[]): boolean {
  return lines.some((line) => hasPhotos(line) && line.photos.some((photo) => photo.status === "uploading"));
}

/** What is wrong with the items step, as the server's codes. */
export function itemsProblems(lines: readonly BasketLine[], mode: ShipMode = "sea"): string[] {
  const errors: string[] = [];
  const add = (code: string) => {
    if (!errors.includes(code)) errors.push(code);
  };
  if (lines.length === 0) add("pieces_required");
  if (pieceCount(lines) > REQUEST_LIMITS.pieces) add("too_many_pieces");
  if (carCount(lines) > MAX_CARS) add("too_many_cars");
  for (const line of lines) {
    if (line.type === "car") carLineProblems(line).forEach(add);
    if (line.type === "item" && !(line.quantity >= 1 && line.quantity <= PRICE_LIMIT.QUANTITY)) add("quantity_invalid");
    if (line.type === "weight" && readWeight(line.weightLb, line.weightUnit) === null) add(line.weightUnit === "kg" ? "weight_kg_invalid" : "weight_invalid");
    if (line.type === "box") boxLineProblems(line).forEach(add);
    if (line.type === "other") {
      // Air: the pictures say what is inside (docs/PACKAGE_INSIDE.md).
      if (mode === "air") insideProblems(line.inside ?? emptyInside()).forEach(add);
      else if (!line.description.trim()) add("piece_description_required");
      if (line.description.trim().length > REQUEST_LIMITS.description) add("text_too_long");
      if (line.photos.length > REQUEST_LIMITS.photosPerPiece) add("too_many_photos");
      if (line.photos.some((photo) => photo.status === "error")) add("photo_invalid");
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// The pieces a business is asked to price, and what it answers.
// ---------------------------------------------------------------------------

export type SendPiece = {
  priceItemId?: string;
  quantity?: number;
  label?: string;
  categoryId?: string;
  /** The number typed, in `weightUnit` (the name is legacy). */
  weightLb?: number;
  weightUnit?: WeightUnit;
  sizePreset?: string;
  kind?: "barrel" | "box" | "other" | "car";
  description?: string;
  photoPaths?: string[];
  boxSize?: string;
  dimsIn?: { l: number; w: number; h: number };
  /** A car piece (kind "car"): always priced on request. */
  car?: CarPiece["car"];
  /** Air: what is inside (docs/PACKAGE_INSIDE.md). */
  inside?: Inside;
};

/**
 * The basket as one business's pieces (the `submitPackageRequest` shape):
 * an item it prices goes by its own item id; one it does not price waits for
 * a staff estimate (a described piece), as the server treats it.
 */
export function piecesFor(lines: readonly BasketLine[], option: RequestOption, mode: ShipMode): SendPiece[] {
  const route = option.routes?.[mode] ?? null;
  const pieces: SendPiece[] = [];
  // A business that does not take cars is never sent one (the form tells the
  // customer before it gets here: `singleBusinessCarProblem`).
  for (const line of linesForOption(option, lines)) {
    if (line.type === "car") {
      pieces.push(carPieceFor(line));
    } else if (line.type === "item") {
      const item = (route?.items ?? []).find((row) => itemKey(row.categoryId, row.label) === line.catalogKey);
      pieces.push(item
        ? { priceItemId: item.id, quantity: line.quantity, label: item.label }
        : { kind: "other", description: `${line.quantity} × ${line.label}`.slice(0, REQUEST_LIMITS.description) });
    } else if (line.type === "box") {
      pieces.push(boxPieceFor(line));
    } else if (line.type === "barrel") {
      for (let i = 0; i < line.quantity; i++) pieces.push({ kind: "barrel" });
    } else if (line.type === "weight") {
      const weightLb = readWeight(line.weightLb, line.weightUnit);
      // The unit travels with the number: each business prices it in its own unit.
      pieces.push(weightLb === null
        ? { kind: "other", description: categoryLabel(line.categoryId, "en") }
        : { categoryId: line.categoryId, weightLb, weightUnit: line.weightUnit, ...(line.sizePreset ? { sizePreset: line.sizePreset } : {}) });
    } else {
      pieces.push({
        kind: line.kind,
        // Air: the server writes the words from what is inside.
        description: mode === "air" && line.inside ? "" : line.description.trim(),
        photoPaths: line.photos.filter((photo) => photo.status === "ready" && photo.path).map((photo) => photo.path),
        ...(mode === "air" && line.inside ? { inside: insidePayload(line.inside) } : {}),
      });
    }
  }
  return pieces;
}

/** The basket priced at one business's list (today's prices, as the server will). */
export function basketFor(option: RequestOption, lines: readonly BasketLine[], mode: ShipMode, pickupFeeCents: number | null = null): BasketResult {
  return priceBasket(option.routes?.[mode] ?? null, piecesFor(lines, option, mode), {
    barrelPriceCents: option.barrelPriceCents,
    pickupFeeCents,
  });
}

// ---------------------------------------------------------------------------
// The comparison.
// ---------------------------------------------------------------------------

/** One answer of `listPackageRequestOptions {action: "pickup_quote"}`. */
export type PickupQuote = {
  businessId: string;
  available: boolean;
  priced: boolean;
  feeCents: number | null;
  distanceMiles: number | null;
  borough: string;
  reason: string;
};

/** One named piece of the basket, in both languages (`kind: "pickup"` is the business's pickup fee). */
export type PriceNote = { en: string; fr: string; quantity: number; cents: number | null; kind: "piece" | "pickup" };

export type CompareRow = {
  businessId: string;
  businessName: string;
  option: RequestOption;
  allPriced: boolean;
  /** Pieces still to quote, counting a pickup fee the business sets itself. */
  unpricedCount: number;
  /** Pieces of the basket the list could not price. */
  piecesToQuote: number;
  /** Which pieces are priced (with their price) and which wait for the business's price. */
  pricedItems: PriceNote[];
  waitingItems: PriceNote[];
  totalCents: number | null;
  pricedCents: number;
  weighsAtCounter: boolean;
  pickupFeeCents: number | null;
  pickupToQuote: boolean;
  /** The business picks up, but not at the address. */
  blocked: boolean;
  picksUp: boolean;
  coversLoss: boolean;
  rating: number | null;
  reviewCount: number;
  departure: NextDepartureResult;
  departureKey: string;
  /** This business takes cars (the server's `takesCars`). */
  takesCars: boolean;
  /** Cars in the basket this business does not take: its price covers the rest only. */
  carsLeftOut: number;
  /** This business ships cars only (the server's `carsOnly`): it is priced and sent the car alone. */
  carsOnlyBusiness: boolean;
  /** Items of the basket that are not cars, which a cars-only business leaves behind. */
  packagesLeftOut: number;
  /** No opening hours of its own: the hand-over is arranged, there is no day or time to pick. */
  handoffToArrange: boolean;
  /** The basket holds a car this business will price on request. */
  hasCar: boolean;
  /** Often slow to answer an ask (docs/ASK_BUSINESSES.md): last in "Best match", never ticked by "Select all". */
  slow: boolean;
  answerRate: number | null;
};

/** A basket line's own name in both languages; `quantity` is how many of it. */
function lineName(line: BasketLine): { en: string; fr: string; quantity: number } {
  const both = (en: string, fr: string, quantity: number) => ({ en, fr, quantity });
  switch (line.type) {
    case "item": return both(line.label, line.label, line.quantity);
    case "barrel": return both("Barrel", "Baril", line.quantity);
    case "weight": return both(categoryLabel(line.categoryId, "en"), categoryLabel(line.categoryId, "fr"), 1);
    case "car": {
      const name = carDescription(line);
      return both(name || "Car", name || "Voiture", 1);
    }
    case "box": return both(boxSizeLabel(boxLineSize(line), "en"), boxSizeLabel(boxLineSize(line), "fr"), line.quantity);
    default: {
      const said = line.description.trim();
      // Air: the pictures tapped name it (docs/PACKAGE_INSIDE.md).
      const picks = said ? [] : (line.inside?.picks ?? []);
      const named = (lang: "en" | "fr") => picks.map((id) => (id === "other" && line.inside?.otherText.trim() ? line.inside.otherText.trim() : INSIDE_LABELS[id][lang])).join(", ");
      return both(said || named("en") || "Other", said || named("fr") || "Autre", 1);
    }
  }
}

/**
 * Whether one business has no listed price for a basket line (the piece waits
 * for its price): the same rule that fills a row's "waiting for a price"
 * list (`priceNotes`) and `piecesToQuote`. The photo reminder reads it
 * (package-photo-reminder.ts).
 */
export function lineWaitsForPrice(option: RequestOption, line: BasketLine, mode: ShipMode): boolean {
  return !basketFor(option, [line], mode).allPriced;
}

/** Splits the basket, line by line, into what this business prices and what waits for its price. */
export function priceNotes(
  option: RequestOption,
  lines: readonly BasketLine[],
  mode: ShipMode,
  pickupFeeCents: number | null,
  pickupToQuote: boolean,
): { pricedItems: PriceNote[]; waitingItems: PriceNote[] } {
  const pricedItems: PriceNote[] = [];
  const waitingItems: PriceNote[] = [];
  for (const line of lines) {
    const part = basketFor(option, [line], mode);
    const named = lineName(line);
    if (part.allPriced) pricedItems.push({ ...named, cents: part.pricedCents, kind: "piece" });
    else waitingItems.push({ ...named, cents: null, kind: "piece" });
  }
  if (pickupFeeCents !== null && pickupFeeCents > 0) pricedItems.push({ en: "Pickup", fr: "Collecte", quantity: 1, cents: pickupFeeCents, kind: "pickup" });
  if (pickupToQuote) waitingItems.push({ en: "Pickup", fr: "Collecte", quantity: 1, cents: null, kind: "pickup" });
  return { pricedItems, waitingItems };
}

const NO_DEPARTURE: NextDepartureResult = { dateKey: "", source: "none", approximate: false };

/** One row per business that ships there and takes the goods the chosen way. */
export function compareRows(
  options: readonly RequestOption[],
  input: { countryId: string; mode: ShipMode; lines: readonly BasketLine[]; handoff: Handoff; quotes: readonly PickupQuote[] },
): CompareRow[] {
  const rows: CompareRow[] = [];
  for (const option of modeOptions(options, input.countryId, input.mode)) {
    // A cars-only request lists only the businesses that take cars.
    if (!businessTakesBasket(option, input.lines)) continue;
    if (input.handoff === "bring_in" && !option.bringIn.available) continue;
    if (input.handoff === "collect" && !option.collect.available) continue;
    const quote = input.handoff === "collect" ? input.quotes.find((row) => row.businessId === option.businessId) ?? null : null;
    const blocked = input.handoff === "collect" && quote !== null && !quote.available;
    const feeKnown = input.handoff === "collect" && quote !== null && quote.available && quote.priced && Number.isInteger(quote.feeCents);
    const pickupFeeCents = feeKnown ? (quote?.feeCents as number) : null;
    const pickupToQuote = input.handoff === "collect" && !blocked && !feeKnown;
    // A business that does not take cars is priced on the rest of the basket.
    const lines = linesForOption(option, input.lines);
    const basket = basketFor(option, lines, input.mode, pickupFeeCents);
    const allPriced = basket.allPriced && !pickupToQuote;
    const departure = option.departures?.[input.mode] ?? NO_DEPARTURE;
    rows.push({
      businessId: option.businessId,
      businessName: option.businessName,
      option,
      allPriced,
      unpricedCount: basket.unpricedCount + (pickupToQuote ? 1 : 0),
      piecesToQuote: basket.unpricedCount,
      ...priceNotes(option, lines, input.mode, pickupFeeCents, pickupToQuote),
      totalCents: allPriced ? basket.totalCents : null,
      pricedCents: basket.pricedCents,
      weighsAtCounter: basket.weighsAtCounter,
      pickupFeeCents,
      pickupToQuote,
      blocked,
      picksUp: option.collect.available,
      coversLoss: option.coversLoss === true,
      rating: typeof option.rating === "number" && Number(option.reviewCount) > 0 ? option.rating : null,
      reviewCount: Number(option.reviewCount) > 0 ? Number(option.reviewCount) : 0,
      departure,
      departureKey: departure.dateKey,
      takesCars: optionTakesCars(option),
      carsLeftOut: carCount(input.lines) - carCount(lines),
      carsOnlyBusiness: optionCarsOnly(option),
      packagesLeftOut: packagesLeftOut(option, input.lines),
      handoffToArrange: arrangesHandover(option, input.handoff),
      hasCar: carCount(lines) > 0,
      slow: option.ask?.slow === true,
      answerRate: typeof option.ask?.answerRate === "number" ? option.ask.answerRate : null,
    });
  }
  return rows;
}

export type RowFilters = { picksUp: boolean; coversLoss: boolean; rated: boolean };
export const NO_FILTERS: RowFilters = { picksUp: false, coversLoss: false, rated: false };

/** The rows a customer sees: filtered, ranked by `sort`; a business that cannot pick up there goes last. */
export function visibleRows(rows: readonly CompareRow[], sort: SortKey, filters: RowFilters): { shown: CompareRow[]; blocked: CompareRow[] } {
  const kept = rows.filter((row) =>
    (!filters.picksUp || row.picksUp) &&
    (!filters.coversLoss || row.coversLoss) &&
    (!filters.rated || (row.rating !== null && row.reviewCount > 0)));
  return {
    // A business that would leave the car behind comes after those that take everything.
    shown: ((ranked) => [
      ...ranked.filter((row) => row.carsLeftOut === 0 && row.packagesLeftOut === 0),
      ...ranked.filter((row) => row.carsLeftOut > 0 || row.packagesLeftOut > 0),
    ])(
      rankOptions(kept.filter((row) => !row.blocked), sort)),
    blocked: kept.filter((row) => row.blocked).sort((a, b) => a.businessName.localeCompare(b.businessName)),
  };
}

/** Fewer rows than this and sorting and filtering are noise. */
export const COMPARE_TOOLS_MIN_ROWS = 3;

export type CompareTools = { show: boolean; sorts: SortKey[]; filters: (keyof RowFilters)[] };

/**
 * The sort options and "Show only" filters worth offering: none below 3 rows, and never one no row has
 * data for (no ratings: no "Highest rated" and no "Has a rating"; no departure dates: no "Soonest departure").
 */
export function compareTools(rows: readonly CompareRow[], handoff: Handoff | ""): CompareTools {
  const open = rows.filter((row) => !row.blocked);
  if (rows.length < COMPARE_TOOLS_MIN_ROWS) return { show: false, sorts: ["best"], filters: [] };
  const sorts: SortKey[] = ["best", "price"];
  if (open.some((row) => row.rating !== null && row.reviewCount > 0)) sorts.push("rating");
  if (open.some((row) => row.departureKey !== "")) sorts.push("soonest");
  const filters: (keyof RowFilters)[] = [];
  if (handoff !== "collect" && open.some((row) => row.picksUp)) filters.push("picksUp");
  if (open.some((row) => row.coversLoss)) filters.push("coversLoss");
  if (open.some((row) => row.rating !== null && row.reviewCount > 0)) filters.push("rated");
  return { show: sorts.length > 1 || filters.length > 0, sorts, filters };
}

// ---------------------------------------------------------------------------
// Words for a row (built from data, in the page's language).
// ---------------------------------------------------------------------------

/** "3 pieces" / "3 colis". */
export function piecesCountText(count: number, lang: Lang): string {
  return lang === "fr" ? `${count} colis` : `${count} ${count === 1 ? "piece" : "pieces"}`;
}

/**
 * Says who is taking requests for the country, never how many businesses
 * there are (owner, 2026-12-15: "people shouldn't be able to tell how many
 * shipping businesses we have"). One row: "<Name> is accepting requests for
 * <Country> right now."; several: "These businesses are accepting requests
 * for <Country> right now." Never a number.
 */
export function acceptingText(rows: readonly Pick<CompareRow, "businessName">[], country: string, lang: Lang): string {
  const fr = lang === "fr";
  if (rows.length === 1) {
    const name = rows[0].businessName;
    // French puts the country first: its article differs per country, so "pour <pays>" is never built.
    return fr ? `${country} : ${name} accepte les demandes en ce moment.` : `${name} is accepting requests for ${country} right now.`;
  }
  return fr ? `${country} : ces entreprises acceptent les demandes en ce moment.` : `These businesses are accepting requests for ${country} right now.`;
}

/** The compare step's heading when exactly one business is on it (the sentence under it names the country and the business). */
export function acceptingHeading(_country: string, lang: Lang): string {
  return lang === "fr" ? "Votre entreprise d’expédition" : "Your shipping business";
}

/** The button that reveals the rest of a long list: no count on it. */
export function showMoreText(lang: Lang): string {
  return lang === "fr" ? "Voir plus" : "Show more";
}

/** How many businesses the compare step shows before "Show more" (the rest are one tap away, never counted). */
export const COMPARE_ROWS_LIMIT = 5;

/**
 * The rows the compare step renders. With more than `COMPARE_ROWS_LIMIT`
 * businesses that can be chosen, only the first ones (in the current sort)
 * show until the customer taps "Show more"; the blocked ones go with the
 * rest. A business that is already chosen (or ticked) is never hidden. No
 * number of hidden businesses is ever reported.
 */
export function limitedRows(
  visible: { shown: CompareRow[]; blocked: CompareRow[] },
  expanded: boolean,
  keepIds: readonly string[] = [],
  limit: number = COMPARE_ROWS_LIMIT,
): { shown: CompareRow[]; blocked: CompareRow[]; hasMore: boolean; visibleIds: string[] } {
  const hasMore = visible.shown.length > limit;
  const keep = new Set(keepIds);
  const open = expanded || (hasMore && visible.shown.slice(limit).some((row) => keep.has(row.businessId)));
  if (!hasMore || open) {
    return { shown: visible.shown, blocked: visible.blocked, hasMore: false, visibleIds: visible.shown.map((row) => row.businessId) };
  }
  const shown = visible.shown.slice(0, limit);
  return { shown, blocked: [], hasMore: true, visibleIds: shown.map((row) => row.businessId) };
}

/** "$140.00", "about $140.00" when everything is priced; the known part ("$100.00") when only some is; "" when nothing is. */
export function totalText(
  row: Pick<CompareRow, "allPriced" | "totalCents" | "pricedCents" | "piecesToQuote" | "pickupToQuote" | "weighsAtCounter">,
  lang: Lang,
): string {
  const fr = lang === "fr";
  if (!row.allPriced && row.pricedCents <= 0) return "";
  const money = moneyText(row.allPriced && row.totalCents !== null ? row.totalCents : row.pricedCents, lang);
  return row.weighsAtCounter ? (fr ? `environ ${money}` : `about ${money}`) : money;
}

function noteName(note: PriceNote, lang: Lang): string {
  return `${lang === "fr" ? note.fr : note.en}${note.quantity > 1 ? ` ×${note.quantity}` : ""}`;
}

/**
 * Which pieces are priced and which wait, for a row that is not fully priced:
 * "Priced: Barrel $100.00" / "Waiting for a price: Suitcase ×2, Pickup". A
 * part with nothing in it is "" (nothing priced never says "$0").
 */
export function priceBreakdown(
  row: Pick<CompareRow, "pricedItems" | "waitingItems">,
  lang: Lang,
): { priced: string; waiting: string } {
  const fr = lang === "fr";
  const priced = row.pricedItems.map((note) => `${noteName(note, lang)}${note.cents !== null ? ` ${moneyText(note.cents, lang)}` : ""}`).join(", ");
  const waiting = row.waitingItems.map((note) => noteName(note, lang)).join(", ");
  return {
    priced: priced ? `${fr ? "Prix connu" : "Priced"}${fr ? " : " : ": "}${priced}` : "",
    waiting: waiting ? `${fr ? "L’entreprise enverra un prix pour" : "The business will send a price for"}${fr ? " : " : ": "}${waiting}` : "",
  };
}

function monthDayText(key: string, lang: Lang): string {
  if (!dateKeyValid(key)) return "";
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "Next flight: Fri, Nov 7" / "Next container: around Nov 22" / "Departure date not confirmed" / "" when none. */
export function departureText(departure: NextDepartureResult, mode: ShipMode, lang: Lang): string {
  const fr = lang === "fr";
  if (departure.source === "unconfirmed") return fr ? "Date de départ non confirmée" : "Departure date not confirmed";
  if (!departure.dateKey || (departure.source !== "planned" && departure.source !== "schedule")) return "";
  const lead = mode === "air" ? (fr ? "Prochain vol : " : "Next flight: ") : fr ? "Prochain conteneur : " : "Next container: ";
  if (departure.approximate) return `${lead}${fr ? "vers le " : "around "}${monthDayText(departure.dateKey, lang)}`;
  return `${lead}${plannedDayText(departure.dateKey, lang)}`;
}

/** "★ 4.6 (23)". */
export function ratingText(rating: number | null, reviewCount: number): string {
  return rating === null || reviewCount <= 0 ? "" : `★ ${rating.toFixed(1)} (${reviewCount})`;
}

/** "Pickup fee: $12.00" / "Pickup fee: the business will confirm it" (French: "Frais de collecte : ..."), the whole line. */
export function pickupFeeLine(row: Pick<CompareRow, "pickupFeeCents" | "pickupToQuote">, lang: Lang): string {
  const fr = lang === "fr";
  const head = fr ? "Frais de collecte : " : "Pickup fee: ";
  if (row.pickupFeeCents !== null) return `${head}${moneyText(row.pickupFeeCents, lang)}`;
  return row.pickupToQuote ? `${head}${fr ? "à confirmer par l’entreprise" : "the business will confirm it"}` : "";
}

/**
 * "Picks up in: Bronx, Queens" / "Collecte à : Bronx, Queens": where the business collects, in its own words,
 * under its name when the customer chose "Collect from me". "" when it states no areas.
 */
export function pickupAreasLine(areas: string | null | undefined, lang: Lang): string {
  const text = String(areas ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!text) return "";
  return `${lang === "fr" ? "Collecte à : " : "Picks up in: "}${text}`;
}

/** "Pickup fee $12.00" / "Pickup fee to quote" for a row of a pickup comparison. */
export function pickupFeeText(row: Pick<CompareRow, "pickupFeeCents" | "pickupToQuote">, lang: Lang): string {
  if (row.pickupFeeCents !== null) return moneyText(row.pickupFeeCents, lang);
  return row.pickupToQuote ? (lang === "fr" ? "à confirmer" : "to quote") : "";
}

// ---------------------------------------------------------------------------
// Drop-off and pickup times: a day and a window of up to two hours.
// ---------------------------------------------------------------------------

/** A pickup may be asked between 07:00 and 21:00 (the server's PICKUP_DAY). */
export const PICKUP_HOURS = { from: "07:00", to: "21:00" } as const;
export const WINDOW_MIN_MINUTES = 30;
export const WINDOW_MAX_MINUTES = 120;

export type WindowSlot = { value: string; from: string; to: string };

export function minutesOf(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function windowValue(from: string, to: string): string {
  return `${from}-${to}`;
}

export function parseWindow(value: string | { from: string; to: string } | null | undefined): { from: string; to: string } | null {
  let from = "";
  let to = "";
  if (typeof value === "string") [from, to] = value.split("-").map((part) => part.trim());
  else if (value) ({ from, to } = value);
  return Number.isFinite(minutesOf(from)) && Number.isFinite(minutesOf(to)) ? { from, to } : null;
}

/** The server's window rule: 30 minutes to 2 hours, inside the day's hours. */
export function windowFits(value: string | { from: string; to: string }, day: { from: string; to: string } | null | undefined): boolean {
  const window = parseWindow(value);
  if (!window || !day) return false;
  const a = minutesOf(window.from);
  const b = minutesOf(window.to);
  const open = minutesOf(day.from);
  const close = minutesOf(day.to);
  if (![open, close].every(Number.isFinite)) return false;
  return b - a >= WINDOW_MIN_MINUTES && b - a <= WINDOW_MAX_MINUTES && a >= open && b <= close;
}

/**
 * The two-hour windows a day offers: hourly starts from opening to closing
 * minus two hours (the last one ends at closing), or the one shorter window
 * when the hours are short. `afterMinutes` hides windows already over today.
 */
export function windowSlots(day: { from: string; to: string } | null | undefined, afterMinutes = -1): WindowSlot[] {
  const open = minutesOf(day?.from ?? "");
  const close = minutesOf(day?.to ?? "");
  if (!Number.isFinite(open) || !Number.isFinite(close) || close - open < WINDOW_MIN_MINUTES) return [];
  const starts: number[] = [];
  if (close - open <= WINDOW_MAX_MINUTES) {
    starts.push(open);
  } else {
    for (let s = open; s + WINDOW_MAX_MINUTES <= close; s += 60) starts.push(s);
    if (starts[starts.length - 1] !== close - WINDOW_MAX_MINUTES) starts.push(close - WINDOW_MAX_MINUTES);
  }
  return starts
    .map((s) => ({ from: clock(s), to: clock(Math.min(close, s + WINDOW_MAX_MINUTES)) }))
    .filter((slot) => minutesOf(slot.to) > afterMinutes)
    .map((slot) => ({ ...slot, value: windowValue(slot.from, slot.to) }));
}

/** Minutes after midnight in a zone (to hide today's windows already over). */
export function nowMinutesIn(zone: string, nowMs = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone || DEFAULT_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(nowMs));
    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    const minute = Number(parts.find((p) => p.type === "minute")?.value);
    return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : -1;
  } catch {
    return -1;
  }
}

/** "2–4 PM", "11 AM–1 PM", "2:30–4:30 PM" / "14 h–16 h". */
export function windowText(value: string | { from: string; to: string } | null | undefined, lang: Lang): string {
  const window = parseWindow(value);
  if (!window) return "";
  const a = minutesOf(window.from);
  const b = minutesOf(window.to);
  if (lang === "fr") {
    const fr = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
    return `${fr(a)}–${fr(b)}`;
  }
  const hm = (m: number) => {
    const h = Math.floor(m / 60) % 12 === 0 ? 12 : Math.floor(m / 60) % 12;
    return `${h}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""}`;
  };
  const half = (m: number) => (m < 12 * 60 ? "AM" : "PM");
  return half(a) === half(b) ? `${hm(a)}–${hm(b)} ${half(b)}` : `${hm(a)} ${half(a)}–${hm(b)} ${half(b)}`;
}

/** A pickup's window as the request stores it: a timed one ("14:00-16:00") or an old "morning". */
export function pickupWindowText(raw: string, lang: Lang): string {
  const timed = windowText(raw, lang);
  if (timed) return timed;
  const known = raw as PickupWindow;
  if (!(known in PICKUP_WINDOW_LABELS)) return "";
  const french: Record<PickupWindow, string> = { morning: "Matin", afternoon: "Après-midi", evening: "Soir" };
  return lang === "fr" ? french[known] : PICKUP_WINDOW_LABELS[known];
}

export type DayChoice = { key: string; open: boolean; label: string };

/** Every day a customer may pick (today to +60 in the zone): a drop-off day is open or shown closed. */
export function dayChoices(hours: WeekHours | null | undefined, zone: string, lang: Lang, nowMs = Date.now(), alwaysOpen = false): DayChoice[] {
  const { min, max } = pickableDays(zone, nowMs);
  const out: DayChoice[] = [];
  for (let key = min; key <= max; key = addDaysToKey(key, 1)) {
    const open = alwaysOpen || dayIsOpen(hours, key);
    out.push({ key, open, label: `${plannedDayText(key, lang)}${open ? "" : lang === "fr" ? " — fermé" : " — closed"}` });
  }
  return out;
}

/**
 * The days to offer: today is left out when it is open but no window is left (the last window already
 * started), so the list starts at the first day with a free window. Closed days stay (shown as closed).
 */
export function offerableDays(
  days: DayChoice[],
  input: { handoff: Handoff; hours: WeekHours | null | undefined; zone: string },
  nowMs = Date.now(),
): DayChoice[] {
  const today = todayKeyIn(input.zone, nowMs);
  return days.filter((day) => !(day.key === today && day.open && windowsForDay({ ...input, dateKey: day.key }, nowMs).length === 0));
}

/** The windows offered on a drop-off day (the location's hours) or a pickup day (07:00-21:00); today's past windows are hidden. */
export function windowsForDay(
  input: { handoff: Handoff; hours: WeekHours | null | undefined; dateKey: string; zone: string },
  nowMs = Date.now(),
): WindowSlot[] {
  if (!dateKeyValid(input.dateKey)) return [];
  const day = input.handoff === "collect"
    ? PICKUP_HOURS
    : input.hours?.[weekdayOfKey(input.dateKey)]?.open === true ? input.hours[weekdayOfKey(input.dateKey)] : null;
  const today = todayKeyIn(input.zone, nowMs);
  return windowSlots(day, input.dateKey === today ? nowMinutesIn(input.zone, nowMs) : -1);
}

// ---------------------------------------------------------------------------
// The form's draft and its problems.
// ---------------------------------------------------------------------------

export type SendDraft = {
  countryId: string;
  shipMode: ShipMode;
  lines: BasketLine[];
  handoff: Handoff | "";
  pickupAddress: string;
  businessId: string;
  locationId: string;
  plannedDate: string;
  /** "HH:MM-HH:MM". */
  plannedWindow: string;
  pickupDate: string;
  pickupWindow: string;
  pickupNote: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  /** "When do you need it?" (docs/ARRIVE_BY.md): absent or null is "No rush"; drafts saved before it have none. */
  neededBy?: NeededBy | null;
};

export function emptySendDraft(sender: { name?: string; phone?: string } = {}): SendDraft {
  return {
    countryId: "",
    shipMode: "sea",
    lines: [],
    handoff: "",
    pickupAddress: "",
    businessId: "",
    locationId: "",
    plannedDate: "",
    plannedWindow: "",
    pickupDate: "",
    pickupWindow: "",
    pickupNote: "",
    senderName: sender.name ?? "",
    senderPhone: sender.phone ?? "",
    receiverName: "",
    receiverPhone: "",
    neededBy: null,
  };
}

/** The first answers again: another country or mode starts the basket over. */
export function chooseCountry(draft: SendDraft, countryId: string, onlyBusinessId = ""): SendDraft {
  return { ...emptySendDraft({ name: draft.senderName, phone: draft.senderPhone }), receiverName: draft.receiverName, receiverPhone: draft.receiverPhone, neededBy: draft.neededBy ?? null, countryId, businessId: onlyBusinessId };
}

export function chooseMode(draft: SendDraft, mode: ShipMode, onlyBusinessId = ""): SendDraft {
  return mode === draft.shipMode ? draft : { ...chooseCountry(draft, draft.countryId, onlyBusinessId), shipMode: mode };
}

/**
 * Choosing how the goods reach the business: the other answer's fields are
 * cleared (guardrails §4 rule 3 - never submit an address for a drop-off),
 * and so is the business, whose price depended on the answer.
 */
export function chooseHandoff(draft: SendDraft, handoff: Handoff, onlyBusinessId = ""): SendDraft {
  if (draft.handoff === handoff) return draft;
  return {
    ...draft,
    handoff,
    businessId: onlyBusinessId,
    locationId: "",
    plannedDate: "",
    plannedWindow: "",
    pickupAddress: handoff === "collect" ? draft.pickupAddress : "",
    pickupDate: "",
    pickupWindow: "",
    pickupNote: "",
  };
}

export function handoffProblems(draft: Pick<SendDraft, "handoff" | "pickupAddress">): string[] {
  const errors: string[] = [];
  if (draft.handoff !== "bring_in" && draft.handoff !== "collect") errors.push("handoff_invalid");
  if (draft.handoff === "collect") {
    if (!draft.pickupAddress.trim()) errors.push("pickup_address_required");
    else if (draft.pickupAddress.trim().length > REQUEST_LIMITS.address) errors.push("text_too_long");
  }
  return errors;
}

/** When the goods come: the day and window, as the server will check them. */
export function whenProblems(draft: SendDraft, option: RequestOption | null, nowMs = Date.now()): string[] {
  const errors: string[] = [];
  // A business with no hours of its own: nothing to pick, it contacts the customer.
  if (arrangesHandover(option, draft.handoff)) return errors;
  const zone = option?.timeZone || DEFAULT_TIME_ZONE;
  const { min, max } = pickableDays(zone, nowMs);
  const inRange = (key: string) => dateKeyValid(key) && key >= min && key <= max;
  if (draft.handoff === "bring_in") {
    const location = selectedLocation(option, draft);
    if (!location) errors.push("location_invalid");
    if (!inRange(draft.plannedDate)) errors.push("planned_date_invalid");
    else if (location && !dayIsOpen(location.hours, draft.plannedDate)) errors.push("planned_day_closed");
    else if (location && !windowFits(draft.plannedWindow, location.hours?.[weekdayOfKey(draft.plannedDate)])) errors.push("window_invalid");
  } else if (draft.handoff === "collect") {
    if (!inRange(draft.pickupDate)) errors.push("pickup_date_invalid");
    if (!windowFits(draft.pickupWindow, PICKUP_HOURS)) errors.push("pickup_window_invalid");
    if (draft.pickupNote.trim().length > REQUEST_LIMITS.note) errors.push("text_too_long");
  } else {
    errors.push("handoff_invalid");
  }
  return errors;
}

/** A bring-in to a business with no opening hours of its own: no day or time, the business arranges it. */
export function arrangesHandover(option: Pick<RequestOption, "handoffToArrange"> | null | undefined, handoff: string): boolean {
  return option?.handoffToArrange === true && handoff === "bring_in";
}

export function peopleProblems(draft: Pick<SendDraft, "senderName" | "senderPhone" | "receiverName" | "receiverPhone">): string[] {
  const errors: string[] = [];
  if (!draft.senderName.trim()) errors.push("sender_name_required");
  if (!e164(draft.senderPhone)) errors.push("sender_phone_invalid");
  if (!draft.receiverName.trim()) errors.push("receiver_name_required");
  if (!e164(draft.receiverPhone)) errors.push("receiver_phone_invalid");
  if (draft.senderName.trim().length > REQUEST_LIMITS.name || draft.receiverName.trim().length > REQUEST_LIMITS.name) errors.push("text_too_long");
  return errors;
}

// ---------------------------------------------------------------------------
// What is sent.
// ---------------------------------------------------------------------------

/** The `listPackageRequestOptions` pickup quote call. */
export function pickupQuotePayload(address: string, options: readonly RequestOption[], countryId: string, mode: ShipMode) {
  return pickupQuotePayloads(address, options, countryId, mode)[0];
}

/** One pickup_quote call per 20 businesses (the server's cap per call), so every business that picks up gets a fee. */
export function pickupQuotePayloads(address: string, options: readonly RequestOption[], countryId: string, mode: ShipMode) {
  const ids = [...new Set(modeOptions(options, countryId, mode).filter((option) => option.collect.available).map((option) => option.businessId))];
  const clean = address.trim().slice(0, REQUEST_LIMITS.address);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
  return (chunks.length ? chunks : [[]]).map((businessIds) => ({ action: "pickup_quote" as const, address: clean, businessIds }));
}

/** `neededBy` for a payload: only a day the server would keep (docs/ARRIVE_BY.md); "No rush" sends nothing. */
export function neededByField(value: NeededBy | null | undefined): { neededBy?: NeededBy } {
  const clean = neededByPayload(value, Date.now());
  return clean ? { neededBy: clean } : {};
}

/** The submitPackageRequest payload (docs/PACKAGE_PRICE_LIST.md §4). */
export function submitPayload(
  draft: SendDraft,
  option: RequestOption,
  extra: { lang: Lang; idempotencyKey: string; viaBusiness: boolean; photoLater?: boolean },
) {
  const location = selectedLocation(option, draft);
  const window = parseWindow(draft.plannedWindow);
  return {
    businessId: option.businessId,
    destinationCountryId: option.country.id,
    handoff: draft.handoff,
    shipMode: draft.shipMode,
    channel: "web" as const,
    foundVia: extra.viaBusiness ? ("business" as const) : ("laawol" as const),
    ...(arrangesHandover(option, draft.handoff)
      ? { locationId: option.bringIn.mainLocation?.id ?? "" }
      : draft.handoff === "bring_in"
      ? {
          locationId: location?.id ?? draft.locationId,
          plannedDate: draft.plannedDate,
          ...(window ? { plannedWindow: window } : {}),
        }
      : {
          pickup: {
            address: draft.pickupAddress.trim(),
            date: draft.pickupDate,
            window: draft.pickupWindow,
            note: draft.pickupNote.trim(),
          },
        }),
    sender: { name: draft.senderName.trim(), phoneE164: e164(draft.senderPhone) },
    receiver: { name: draft.receiverName.trim(), phoneE164: e164(draft.receiverPhone) },
    ...neededByField(draft.neededBy),
    pieces: piecesFor(draft.lines, option, draft.shipMode),
    // "Send now, add the photo later": the server ignores it when no piece needs a photo.
    ...(extra.photoLater ? { photoLater: true as const } : {}),
    ...HIDES_BARREL_PRICE,
    // The form showed no barrel price: it is never agreed for the customer, they accept it after Send.
    ...(barrelPriceHidden(option) && draft.lines.some((line) => line.type === "barrel") ? { barrelPriceUnseen: true as const } : {}),
    language: extra.lang,
    idempotencyKey: extra.idempotencyKey,
  };
}

// ---------------------------------------------------------------------------
// The sent screen.
// ---------------------------------------------------------------------------

/**
 * "Thu, Nov 6, 2–4 PM": a day and a window, US month-first and 12-hour in
 * English. Just the day when the window is missing (an older request).
 */
export function whenText(dateKey: string, window: string | { from: string; to: string } | null | undefined, lang: Lang): string {
  const day = plannedDayText(dateKey, lang);
  const time = typeof window === "string" ? pickupWindowText(window, lang) : windowText(window, lang);
  return [day, time].filter(Boolean).join(", ");
}

export type SentView = { title: string; plan: string; totalLine: string; payNote: string };

/**
 * What the sent screen says. A request priced in full is "confirmed": the
 * customer is all set, with the day, window and place. One with pieces to
 * quote waits for the business's price on WhatsApp.
 */
export function sentView(
  input: {
    status: string;
    handoff: Handoff;
    businessName: string;
    when: string;
    place: string;
    totalCents: number | null;
    weighs: boolean;
    /** Part of the request is priced, the rest waits for the business ("the rest of your price"). */
    partPriced?: boolean;
  },
  lang: Lang,
): SentView {
  const fr = lang === "fr";
  const bring = input.handoff === "bring_in";
  const confirmed = input.status === "confirmed";
  const place = input.place ? (fr ? ` à ${input.place}` : ` to ${input.place}`) : "";
  const at = input.place ? (fr ? ` à ${input.place}` : ` at ${input.place}`) : "";
  // No day was chosen: the business has no hours saved and arranges it.
  const arrange = bring && !input.when.trim();
  const plan = arrange
    ? `${arrangeHandoverText(lang)}.`
    : bring
    ? fr ? `Vous l’apportez ${input.when}${place}.` : `You bring it ${input.when}${place}.`
    : fr ? `${input.businessName} vient le chercher ${input.when}${at}.` : `${input.businessName} picks it up ${input.when}${at}.`;
  const title = confirmed
    ? bring
      ? fr ? `Tout est prêt — apportez-le ${input.when}${place}` : `You’re all set — bring it ${input.when}${place}`
      : fr ? `Tout est prêt — ${input.businessName} vient le chercher ${input.when}${at}` : `You’re all set — ${input.businessName} will pick it up ${input.when}${at}`
    : input.partPriced
      ? fr ? `${input.businessName} vous enverra le reste de votre prix sur WhatsApp.` : `${input.businessName} will send the rest of your price on WhatsApp.`
      : fr ? `${input.businessName} vous enverra votre prix sur WhatsApp.` : `${input.businessName} will send your price on WhatsApp.`;
  const totalLine = confirmed && input.totalCents !== null
    ? (input.weighs ? (fr ? `Total : environ ${moneyText(input.totalCents, lang)}` : `Total: about ${moneyText(input.totalCents, lang)}`) : fr ? `Total : ${moneyText(input.totalCents, lang)}` : `Total: ${moneyText(input.totalCents, lang)}`)
    : "";
  // One payment sentence everywhere in the customer form (package-form-copy.ts), drop-off or pickup.
  const payNote = paymentNote(lang);
  // The price came back with Send, and the customer has not agreed to it yet (a barrel price that was hidden).
  if (input.status === "estimate_sent" && input.totalCents !== null) {
    const total = moneyText(input.totalCents, lang);
    return {
      title: fr ? "Ouvrez votre demande pour accepter ce prix." : "Open your request to accept this price.",
      plan,
      totalLine: fr ? `Votre prix : ${total}` : `Your price: ${total}`,
      payNote,
    };
  }
  return { title, plan: confirmed ? "" : plan, totalLine, payNote };
}

// ---------------------------------------------------------------------------
// The /e/<token> page: how a piece was priced, and a new time.
// ---------------------------------------------------------------------------

/** "2 × $40.00 · up to 2 lb each" / "$6.00 per lb × 50 lb, weighed at drop-off" / "" (kg on a kilo price). */
export function priceExplanation(price: PublicPiecePrice | PiecePrice | null | undefined, lang: Lang): string {
  if (!price) return "";
  const fr = lang === "fr";
  const unit = unitOf(price);
  const num = (n: number) => (fr ? String(n).replace(".", ",") : String(n));
  const money = (cents: number | null) => moneyText(cents ?? 0, lang);
  if (price.source === "item") {
    const each = price.quantity > 1 ? `${price.quantity} × ${money(price.unitCents)}` : money(price.unitCents);
    const limit = price.includedLb > 0 ? (fr ? ` · jusqu’à ${num(price.includedLb)} ${unit} chacun, le surplus est facturé au comptoir` : ` · up to ${price.includedLb} ${unit} each, extra weight is charged at the counter`) : "";
    return `${each}${limit}`;
  }
  if (price.source === "per_lb") {
    const weight = price.weightLb ? `${fr ? num(price.weightLb) : price.weightLb} ${unit}` : "";
    return fr
      ? `${money(price.perLbCents)} ${unit === "kg" ? "le" : "la"} ${unit}${weight ? ` × ${weight}` : ""}, pesé au dépôt`
      : `${money(price.perLbCents)} per ${unit}${weight ? ` × ${weight}` : ""}, weighed at drop-off`;
  }
  if (price.source === "barrel") return fr ? "Prix du baril" : "Barrel price";
  if (price.source === "box_size") {
    const each = price.quantity > 1 ? `${price.quantity} × ${money(price.unitCents)}` : money(price.unitCents);
    const name = price.boxSize ? boxSizeLabel(price.boxSize, lang) : "";
    return name ? `${name} · ${each}` : each;
  }
  return "";
}

/** What the list priced a piece at (before any weighing at the counter), or null. */
export function listPriceCents(price: PublicPiecePrice | PiecePrice | null | undefined): number | null {
  if (!price) return null;
  if (price.source === "item" && price.unitCents !== null) return price.unitCents * (price.quantity || 1);
  if (price.source === "per_lb" && price.perLbCents !== null && price.weightLb) return Math.round(price.perLbCents * price.weightLb);
  if (price.source === "barrel" && price.unitCents !== null) return price.unitCents;
  if (price.source === "box_size" && price.unitCents !== null) return price.unitCents * (price.quantity || 1);
  return null;
}

/** Whether the /e page may offer "Pick a new time": an open drop-off with its location's hours. */
export function canReschedule(request: Pick<PublicRequest, "status" | "handoff" | "location">): boolean {
  return (
    request.handoff === "bring_in" &&
    ["new", "estimate_sent", "confirmed"].includes(request.status) &&
    Boolean(request.location?.hours)
  );
}

export function reschedulePayload(token: string, plannedDate: string, plannedWindow: string) {
  const window = parseWindow(plannedWindow);
  return { token, action: "reschedule" as const, plannedDate, plannedWindow: window ?? { from: "", to: "" } };
}

/** "The business will contact you to arrange the hand-over", in the page's language. */
export function arrangeHandoverText(lang: Lang): string {
  return lang === "fr" ? "L’entreprise vous contactera pour organiser la remise" : "The business will contact you to arrange the hand-over";
}

/** The plan a request page shows: "Thu, Nov 6, 2–4 PM" for a drop-off, the pickup day and window for a collection. */
export function requestPlanText(request: Pick<PublicRequest, "handoff" | "plannedDate" | "plannedWindow" | "pickup"> & { handoffToArrange?: boolean }, lang: Lang): string {
  if (request.handoff === "bring_in" && request.handoffToArrange === true) return arrangeHandoverText(lang);
  if (request.handoff === "collect") return request.pickup?.date ? whenText(request.pickup.date, request.pickup.window, lang) : "";
  return request.plannedDate ? whenText(request.plannedDate, request.plannedWindow, lang) : "";
}

/**
 * Whether the pickup comparison silently leaves out a business only because it does not pick up: one that ships
 * there and takes these goods, but offers no collection. No count is ever shown, only the fact.
 */
export function pickupLeavesOutBusinesses(
  options: readonly RequestOption[],
  input: { countryId: string; mode: ShipMode; lines: readonly BasketLine[]; handoff: Handoff },
): boolean {
  if (input.handoff !== "collect") return false;
  return modeOptions(options, input.countryId, input.mode).some((option) => businessTakesBasket(option, input.lines) && option.bringIn.available && !option.collect.available);
}

export function pickupLeftOutText(lang: Lang): { line: string; action: string } {
  return lang === "fr"
    ? { line: "Les entreprises qui ne font pas de collecte ne sont pas affichées. Pour les voir, choisissez ", action: "« Je le dépose sur place »." }
    : { line: "Businesses that don’t pick up are not shown. To see them, choose ", action: "“Bring it in”." };
}
