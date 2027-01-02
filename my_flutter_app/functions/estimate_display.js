"use strict";

// What a price means to the customer (docs/PRICE_CLARITY.md, owner
// 2026-12-06): which lines came from the business's price list, which were
// quoted, which are free, and what the customer saves against a REAL normal
// price. Pure: shared by the server views, mirrored in
// admin_web/src/lib/estimate-display.ts (same fixture,
// test/fixtures/estimate-display-cases.json).

const isCents = (value) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * A piece's list price: what the business's price list said for it when
 * the request was made. Pieces saved since 2026-12-06 carry `listCents`;
 * older ones are read from the first automatic estimate, or from the
 * piece's own estimate while no person has priced it yet (a sent estimate
 * overwrites `estimateCents`).
 *
 * @param {object} request The stored request.
 * @param {object} piece One of its pieces.
 * @return {?number} Cents, or null when the list had no price for it.
 */
function listCentsOf(request, piece) {
  if (isCents(piece?.listCents)) return piece.listCents;
  const history = Array.isArray(request?.estimateHistory) ?
    request.estimateHistory : [];
  const versions = [...history, request?.estimate].filter((e) =>
    e && typeof e === "object");
  const auto = versions.find((e) => e.auto === true);
  if (auto) {
    const row = (auto.pieces || []).find((r) => r?.id === piece?.id);
    if (row && isCents(row.cents)) return row.cents;
  }
  const priced = versions.some((e) => e.auto !== true);
  if (!priced && isCents(piece?.estimateCents)) return piece.estimateCents;
  return null;
}

/**
 * The normal price of one estimate row: the list price, else the "Normal
 * price" the business typed for a quoted line.
 *
 * @param {object} row An estimate row {cents, listCents?, normalCents?}.
 * @return {?number} Cents, or null when nobody knows it.
 */
function normalCentsOf(row) {
  if (isCents(row?.listCents)) return row.listCents;
  if (isCents(row?.normalCents) && row.normalCents > 0) {
    return row.normalCents;
  }
  return null;
}

/**
 * What the customer is shown for an estimate: per line the normal price
 * and the saving (item by item only), and for the whole the normal total
 * and the saving. A discount on one total shows only when every line has a
 * real normal price; item by item, each line shows its own.
 *
 * @param {?object} estimate The stored estimate ({pieces, totalCents,
 *   pickupFeeCents, oneTotal?}).
 * @return {{oneTotal: boolean, itemsCents: number, lines: object[],
 *   normalItemsCents: ?number, savedCents: number}}
 */
function estimateSavings(estimate) {
  // A line the business cannot take ("declined") is not part of the price.
  const rows = (Array.isArray(estimate?.pieces) ? estimate.pieces : [])
      .filter((row) => row?.declined !== true);
  // No weight yet (docs/PRICE_PER_KG.md): the lines have no price of their
  // own, so nothing may show them as $0.
  const oneTotal = estimate?.oneTotal === true ||
    rows.some((row) => row?.byWeight === true && !isCents(row?.cents));
  const itemsCents = rows.reduce((sum, row) =>
    sum + (isCents(row?.cents) ? row.cents : 0), 0);
  const lines = rows.map((row) => {
    const cents = isCents(row?.cents) ? row.cents : 0;
    const normal = normalCentsOf(row);
    const free = row?.free === true;
    const saved = !oneTotal && normal !== null && normal > cents ?
      normal - cents : 0;
    return {id: String(row?.id ?? ""), cents, free,
      quoted: !isCents(row?.listCents),
      normalCents: saved > 0 ? normal : null, savedCents: saved};
  });
  if (oneTotal) {
    const normals = rows.map(normalCentsOf);
    const known = rows.length > 0 && normals.every((n) => n !== null);
    const normalItems = known ? normals.reduce((s, n) => s + n, 0) : null;
    const saved = normalItems !== null && normalItems > itemsCents ?
      normalItems - itemsCents : 0;
    return {oneTotal, itemsCents, lines,
      normalItemsCents: saved > 0 ? normalItems : null, savedCents: saved};
  }
  const saved = lines.reduce((sum, line) => sum + line.savedCents, 0);
  return {oneTotal, itemsCents, lines,
    normalItemsCents: saved > 0 ? itemsCents + saved : null,
    savedCents: saved};
}

/**
 * The customer's view of an estimate's rows and savings (no staff names).
 *
 * @param {?object} estimate The stored estimate.
 * @return {object} {oneTotal, normalItemsCents, savedCents, pieces: [{id,
 *   cents, free, quoted, normalCents, savedCents}]}.
 */
function estimateClarityView(estimate) {
  const view = estimateSavings(estimate);
  return {oneTotal: view.oneTotal, normalItemsCents: view.normalItemsCents,
    savedCents: view.savedCents, pieces: view.lines,
    forAll: discountIsForAll(estimate)};
}

/**
 * A clarity view with no normal price and no saving: "Laawol gets my best
 * price" shows each company's final price only (owner 2027-01-02), never a
 * "was" from the best-price round.
 *
 * @param {?object} view estimateClarityView's answer.
 * @return {?object} The same view, every normal price and saving cleared.
 */
function withoutSavings(view) {
  if (!view || typeof view !== "object") return view ?? null;
  return {...view, normalItemsCents: null, savedCents: 0, forAll: false,
    pieces: (Array.isArray(view.pieces) ? view.pieces : []).map((line) =>
      ({...line, normalCents: null, savedCents: 0}))};
}

/**
 * Whether the estimate's discount holds only while the customer sends
 * everything on the list (docs/DISCOUNT_FOR_EVERYTHING.md, owner
 * 2026-12-16): the business ticked it AND the customer really is shown a
 * saving. Without a saving the tick means nothing and is not kept.
 *
 * @param {?object} estimate The stored estimate.
 * @return {boolean} True when the price is "for everything on your list".
 */
function discountIsForAll(estimate) {
  return estimate?.forAll === true &&
    estimateSavings(estimate).savedCents > 0;
}

/**
 * What one estimate row costs once the discount no longer holds: a row
 * shown with a saving goes back to its normal price; under one total every
 * row does (its own cents are only an equal share); any other row keeps its
 * price. A Free row with no normal price stays free.
 *
 * @param {object} row An estimate row {cents, listCents?, normalCents?}.
 * @param {boolean} oneTotal Whether the estimate was one total.
 * @return {number} Cents.
 */
function normalPriceOfRow(row, oneTotal) {
  const cents = isCents(row?.cents) ? row.cents : 0;
  const normal = normalCentsOf(row);
  if (normal === null) return cents;
  return oneTotal || normal > cents ? normal : cents;
}

module.exports = {
  listCentsOf,
  normalCentsOf,
  estimateSavings,
  estimateClarityView,
  withoutSavings,
  discountIsForAll,
  normalPriceOfRow,
};
