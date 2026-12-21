"use strict";

// The price per kg a business answers an air request with, and the lower
// price it gives for more kilos (docs/PRICE_PER_KG.md, owner 2026-12-21).
// Pure: mirrored in admin_web/src/lib/package-per-kg.ts, same fixture
// (test/fixtures/per-kg-cases.json). Weights are whole tenths of a kilo.

const estimateDisplay = require("./estimate_display");
const {ELECTRONICS} = require("./package_inside");
const {distributeCents} = require("./line_pieces");

const PER_KG = Object.freeze({
  MAX_CENTS: 100000,
  MAX_DEVICES_CENTS: 10000000,
  MAX_TENTHS: 9000,
  // What the total stands for while nobody knows the weight.
  EXAMPLE_TENTHS: 100,
  SECOND_EXAMPLE_TENTHS: 250,
});

const KG_PER_LB = 0.45359237;
const whole = (value, min, max) => typeof value === "number" &&
  Number.isInteger(value) && value >= min && value <= max;

/**
 * What a weight costs. Under the lower price's first kilo it never costs
 * more than that first kilo would: 19 kg is not dearer than 20 kg.
 *
 * @param {object} perKg {cents, lower: {fromTenths, cents} or null}.
 * @param {number} tenths The weight, in tenths of a kilo.
 * @return {{cents: number, rateCents: ?number, lowerUsed: boolean}}
 *   `rateCents` is the price of each kilo; null when the cap set the amount.
 */
function costOf(perKg, tenths) {
  const at = (rate, weight) => Math.round(rate * weight / 10);
  const lower = perKg.lower;
  const plain = {cents: at(perKg.cents, tenths), rateCents: perKg.cents,
    lowerUsed: false};
  if (!lower) return plain;
  if (tenths >= lower.fromTenths) {
    return {cents: at(lower.cents, tenths), rateCents: lower.cents,
      lowerUsed: true};
  }
  const cap = at(lower.cents, lower.fromTenths);
  return plain.cents > cap ?
    {cents: cap, rateCents: null, lowerUsed: true} : plain;
}

/**
 * @param {object} piece A stored request piece.
 * @return {boolean} Whether it holds electronics (priced on their value).
 */
function hasDevices(piece) {
  const rows = piece?.inside?.electronics;
  return Array.isArray(rows) &&
    rows.some((row) => ELECTRONICS.includes(row?.id));
}

/**
 * The electronics to price, one row per kind in each piece: a phone and a
 * tablet each have their price (owner 2026-12-21, R-3DXQF).
 *
 * @param {object} request A stored request.
 * @param {string[]} deviceIds The pieces that hold electronics.
 * @return {object[]} pieceId, id and quantity of each.
 */
function deviceRows(request, deviceIds) {
  return (request?.pieces || []).filter((piece) =>
    deviceIds.includes(piece.id)).flatMap((piece) =>
    piece.inside.electronics.filter((row) => ELECTRONICS.includes(row?.id))
        .map((row) => ({pieceId: piece.id, id: row.id,
          quantity: Number(row.quantity) || 1})));
}

/**
 * Each device's price, for the same rows and no other.
 *
 * @param {*} raw The prices sent: pieceId, id and cents each.
 * @param {object[]} rows deviceRows.
 * @return {object} The rows with `cents`, or null when one is missing.
 */
function priceDevices(raw, rows) {
  if (!Array.isArray(raw) || raw.length !== rows.length) return null;
  const priced = rows.map((row) => {
    const sent = raw.find((one) =>
      one?.pieceId === row.pieceId && one?.id === row.id);
    // "Normal price": what it usually costs, shown crossed out beside the
    // price (owner 2026-12-21). Kept only when it is higher.
    const normal = sent?.normalCents;
    return {...row, cents: sent?.cents,
      ...(Number.isInteger(normal) && normal > sent?.cents ?
        {normalCents: normal} : {})};
  });
  return priced.every((row) => whole(row.cents, 0, PER_KG.MAX_DEVICES_CENTS)) ?
    priced : null;
}

/**
 * Which pieces the scale prices, which hold electronics, and the weight the
 * customer gave.
 *
 * @param {object} request A stored request.
 * @param {Set<string>} [declined] Pieces the business does not take.
 * @return {{weighedIds: string[], deviceIds: string[], tenths: ?number}}
 *   Empty when a price per kg cannot be given; `tenths` is null unless every
 *   weighed piece has a weight.
 */
function perKgScope(request, declined = new Set()) {
  const none = {weighedIds: [], deviceIds: [], tenths: null};
  if (request?.shipMode !== "air") return none;
  const pieces = (Array.isArray(request.pieces) ? request.pieces : [])
      .filter((piece) => !declined.has(piece.id) && piece.kind !== "car" &&
        estimateDisplay.listCentsOf(request, piece) === null);
  const deviceIds = pieces.filter(hasDevices).map((p) => p.id);
  const weighed = pieces.filter((piece) => !hasDevices(piece) ||
    (piece.inside.goods || []).length > 0);
  if (weighed.length === 0) return none;
  let tenths = 0;
  for (const piece of weighed) {
    const weight = piece.inside?.weight;
    const value = Number(weight?.value);
    if (!(value > 0)) {
      tenths = null;
      break;
    }
    tenths += Math.max(1, Math.round((weight.unit === "kg" ? value :
      value * KG_PER_LB) * 10));
  }
  if (tenths !== null && tenths > PER_KG.MAX_TENTHS) tenths = null;
  return {weighedIds: weighed.map((p) => p.id), deviceIds, tenths};
}

/**
 * The price per kg a business sent, checked against the request.
 *
 * @param {*} raw {cents, lower?: {fromTenths, cents}, devices?: [{pieceId,
 *   id, cents, normalCents?}], devicesCents? (one price for them all: older
 *   clients)}.
 * @param {object} request The stored request.
 * @param {Set<string>} declined Pieces the business does not take.
 * @return {{perKg: ?object, errors: string[]}}
 */
function cleanPerKg(raw, request, declined) {
  const errors = [];
  const scope = perKgScope(request, declined);
  if (scope.weighedIds.length === 0) {
    return {perKg: null, errors: ["per_kg_unavailable"]};
  }
  if (!whole(raw?.cents, 1, PER_KG.MAX_CENTS)) errors.push("per_kg_invalid");
  let lower = null;
  if (raw?.lower !== undefined && raw?.lower !== null) {
    const {fromTenths, cents} = raw.lower;
    if (!whole(fromTenths, 1, PER_KG.MAX_TENTHS) ||
        !whole(cents, 1, PER_KG.MAX_CENTS)) {
      errors.push("per_kg_lower_invalid");
    } else if (whole(raw.cents, 1, PER_KG.MAX_CENTS) && cents >= raw.cents) {
      errors.push("per_kg_lower_not_lower");
    } else {
      lower = {fromTenths, cents};
    }
  }
  let devicesCents = 0;
  let devices = null;
  if (scope.deviceIds.length > 0) {
    if (raw?.devices !== undefined) {
      devices = priceDevices(raw.devices,
          deviceRows(request, scope.deviceIds));
      devicesCents = (devices || []).reduce((sum, row) => sum + row.cents, 0);
      if (!devices || devicesCents > PER_KG.MAX_DEVICES_CENTS) {
        errors.push("per_kg_devices_required");
      } else if (raw.devices.some((one) =>
        one?.normalCents !== undefined && one?.normalCents !== null &&
          (!whole(one.normalCents, 1, PER_KG.MAX_DEVICES_CENTS) ||
            one.normalCents < one.cents))) {
        errors.push("normal_price_below");
      }
    } else if (!whole(raw?.devicesCents, 0, PER_KG.MAX_DEVICES_CENTS)) {
      errors.push("per_kg_devices_required");
    } else {
      devicesCents = raw.devicesCents;
    }
  }
  if (errors.length > 0) return {perKg: null, errors};
  return {errors, perKg: {cents: raw.cents, lower, ...scope, devicesCents,
    ...(devices ? {devices} : {})}};
}

/**
 * Each weighed or electronics piece's share of the price, for a weight.
 *
 * @param {object} perKg A cleaned perKg.
 * @param {number} tenths The weight.
 * @return {Map<string, number>} Piece id -> cents.
 */
function sharesOf(perKg, tenths) {
  const shares = new Map();
  const add = (ids, cents) => {
    distributeCents(cents, ids.length).forEach((part, i) =>
      shares.set(ids[i], (shares.get(ids[i]) || 0) + part));
  };
  add(perKg.weighedIds, costOf(perKg, tenths).cents);
  if (perKg.devices) {
    perKg.devices.forEach((row) => add([row.pieceId], row.cents));
  } else if (perKg.deviceIds.length > 0) {
    add(perKg.deviceIds, perKg.devicesCents);
  }
  return shares;
}

/**
 * @param {?object} estimate A stored estimate.
 * @return {boolean} Whether its total is only an example (no weight yet).
 */
function weightUnknown(estimate) {
  return Boolean(estimate?.perKg) && estimate.perKg.tenths === null;
}

/**
 * An estimate's total for a history line: null while it is only an example.
 *
 * @param {?object} estimate An estimate.
 * @return {?number}
 */
function knownTotal(estimate) {
  return weightUnknown(estimate) ? null : Number(estimate?.totalCents) || 0;
}

/**
 * Whether one price is never above another, whatever the scale says. Both
 * are per kg, or both are plain totals; anything else cannot be compared.
 *
 * @param {object} before An estimate.
 * @param {object} after The estimate that would replace it.
 * @return {boolean}
 */
function neverHigher(before, after) {
  if (!before?.perKg && !after?.perKg) {
    return Number(after?.totalCents) <= Number(before?.totalCents);
  }
  if (!before?.perKg || !after?.perKg) return false;
  const fixed = (estimate) => {
    const tenths = estimate.perKg.tenths ?? PER_KG.EXAMPLE_TENTHS;
    return estimate.totalCents - costOf(estimate.perKg, tenths).cents;
  };
  // Straight lines between these weights, so checking the corners is enough.
  const corners = [1, PER_KG.EXAMPLE_TENTHS, PER_KG.SECOND_EXAMPLE_TENTHS,
    PER_KG.MAX_TENTHS];
  for (const {perKg} of [before, after]) {
    if (!perKg.lower) continue;
    const from = perKg.lower.fromTenths;
    const cap = Math.floor(from * perKg.lower.cents / perKg.cents);
    corners.push(from, Math.max(1, from - 1), Math.max(1, cap), cap + 1);
  }
  return corners.every((tenths) =>
    costOf(after.perKg, tenths).cents + fixed(after) <=
      costOf(before.perKg, tenths).cents + fixed(before));
}

/**
 * @param {number} cents Whole cents.
 * @param {string} lang "en" | "fr".
 * @return {string} "$12", "$12.50", "12 $", "12,50 $".
 */
function shortMoney(cents, lang) {
  const value = cents % 100 === 0 ? String(cents / 100) :
    (cents / 100).toFixed(2);
  return lang === "fr" ? `${value.replace(".", ",")} $` : `$${value}`;
}

/**
 * @param {number} tenths A weight.
 * @param {string} lang "en" | "fr".
 * @return {string} "20 kg", "23.5 kg", "23,5 kg".
 */
function kgText(tenths, lang) {
  const value = String(tenths / 10);
  return `${lang === "fr" ? value.replace(".", ",") : value} kg`;
}

/**
 * The price in words, for a sentence: "$12 per kg. From 20 kg: $10 per kg."
 *
 * @param {object} perKg A perKg.
 * @param {string} lang "en" | "fr".
 * @return {string}
 */
function perKgText(perKg, lang) {
  const fr = lang === "fr";
  const each = (cents) => `${shortMoney(cents, lang)} ${
    fr ? "par kg" : "per kg"}`;
  return [`${each(perKg.cents)}.`, perKg.lower ? `${
    fr ? "À partir de" : "From"} ${kgText(perKg.lower.fromTenths, lang)}${
    fr ? " :" : ":"} ${each(perKg.lower.cents)}.` : ""]
      .filter(Boolean).join(" ");
}

/**
 * The same for a message's 40 characters: "$12/kg, $10/kg from 20 kg".
 *
 * @param {object} perKg A perKg.
 * @param {string} lang "en" | "fr".
 * @return {string}
 */
function perKgShort(perKg, lang) {
  const base = `${shortMoney(perKg.cents, lang)}/kg`;
  if (!perKg.lower) return base;
  const full = `${base}, ${shortMoney(perKg.lower.cents, lang)}/kg ${
    lang === "fr" ? "dès" : "from"} ${kgText(perKg.lower.fromTenths, lang)}`;
  return full.length <= 40 ? full : base;
}

/**
 * The note for a client that cannot show a price per kg.
 *
 * @param {object} estimate A stored estimate with perKg.
 * @param {string} lang "en" | "fr".
 * @return {string}
 */
function plainNote(estimate, lang) {
  const fr = lang === "fr";
  const tenths = estimate.perKg.tenths ?? PER_KG.EXAMPLE_TENTHS;
  return `${perKgText(estimate.perKg, lang)} ${fr ?
    `Le total affiché est pour ${kgText(tenths, lang)}. ` +
      "Le vrai total vient après la pesée." :
    `The total shown is for ${kgText(tenths, lang)}. ` +
      "The real total comes after weighing."}`;
}

/**
 * @param {*} devices Stored priced devices.
 * @return {object} `devices` with id, quantity and cents each, or nothing
 *   when they have one price together.
 */
function devicesView(devices) {
  return Array.isArray(devices) && devices.length > 0 ? {devices: devices.map(
      ({id, quantity, cents, normalCents}) => ({id, quantity, cents,
        ...(Number.isInteger(normalCents) ? {normalCents} : {})}))} : {};
}

/**
 * What the customer's page gets.
 *
 * @param {?object} estimate A stored estimate.
 * @return {?object} {cents, lower, tenths, devicesCents, devices?, fixedCents,
 *   weighedIds}: `fixedCents` is everything in the total that the scale does
 *   not change.
 */
function perKgView(estimate) {
  const perKg = estimate?.perKg;
  if (!perKg) return null;
  const tenths = perKg.tenths ?? PER_KG.EXAMPLE_TENTHS;
  return {cents: perKg.cents, lower: perKg.lower || null,
    tenths: perKg.tenths ?? null, devicesCents: perKg.devicesCents || 0,
    ...devicesView(perKg.devices),
    weighedIds: [...(perKg.weighedIds || [])],
    fixedCents: Math.max(0, (Number(estimate.totalCents) || 0) -
      costOf(perKg, tenths).cents)};
}

/**
 * What the scale said, kept on the request when the package is received.
 *
 * @param {object} request The stored request.
 * @param {*} tenths The weight typed.
 * @param {object} args {totalCents, photoPath, nowMs, weighedCents (what the
 *   weighed and electronics pieces were charged)}.
 * @return {{weighed: ?object, error: string}} Null for a request without a
 *   price per kg. When staff typed another price than the sum, `kgCents` is
 *   null and only the total is shown.
 */
function weighedRecord(request, tenths, args) {
  const perKg = request?.estimate?.perKg;
  if (!perKg || tenths === undefined || tenths === null) {
    return {weighed: null, error: ""};
  }
  if (!whole(tenths, 1, PER_KG.MAX_TENTHS)) {
    return {weighed: null, error: "weight_kg_invalid"};
  }
  const cost = costOf(perKg, tenths);
  const agreed = cost.cents + perKg.devicesCents === args.weighedCents;
  return {error: "", weighed: {
    tenths,
    kgCents: agreed ? cost.cents : null,
    rateCents: agreed ? cost.rateCents : null,
    lowerUsed: agreed && cost.lowerUsed,
    devicesCents: agreed ? perKg.devicesCents : 0,
    ...(agreed ? devicesView(perKg.devices) : {}),
    totalCents: args.totalCents,
    photoPath: String(args.photoPath || "").slice(0, 400),
    atMs: args.nowMs,
  }};
}

/**
 * Where a business's remembered price is kept: one per direction and
 * country.
 *
 * @param {object} request A stored request.
 * @return {string}
 */
function rememberKey(request) {
  const direction = request?.direction === "to_us" ? "to_us" : "from_us";
  const country = String(request?.destinationCountryId || "any")
      .replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60);
  return `${direction}_${country}`;
}

module.exports = {
  PER_KG,
  costOf,
  perKgScope,
  cleanPerKg,
  devicesView,
  sharesOf,
  weightUnknown,
  knownTotal,
  neverHigher,
  shortMoney,
  kgText,
  perKgText,
  perKgShort,
  plainNote,
  perKgView,
  weighedRecord,
  rememberKey,
};
