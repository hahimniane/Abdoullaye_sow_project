"use strict";

/**
 * What customers see before they send a request
 * (docs/HIDE_BARREL_PRICES.md).
 *
 * platformConfig/packagePricing {barrelPricesHidden: boolean}, written by a
 * super admin in the admin console. Missing = shown. One switch for every
 * business. Installed apps show the Barrel button only with a price, so a
 * price is hidden only from a client that says it can do without it
 * (`hidesBarrelPrice: true`); WhatsApp forms are built on the server and
 * follow the switch by themselves.
 */

const SWITCH_DOC = Object.freeze(["platformConfig", "packagePricing"]);
const SWITCH_MS = 60 * 1000;

/**
 * @param {*} data The switch document's data.
 * @return {boolean} Whether barrel prices are hidden.
 */
function barrelPricesHiddenIn(data) {
  return data?.barrelPricesHidden === true;
}

/**
 * Whether a submitted request holds a barrel whose price the customer has
 * not seen: it is priced, but they accept the price before anything is
 * agreed.
 *
 * @param {*} data The callable's data. `barrelPriceUnseen: true`: the form
 *   showed no barrel price (it was opened before the switch changed).
 * @param {object[]} pieces The stored pieces.
 * @param {boolean} hidden barrelsHiddenFor(data).
 * @return {boolean} Whether the price must be accepted first.
 */
function barrelPriceUnseen(data, pieces, hidden) {
  return (hidden === true || data?.barrelPriceUnseen === true) &&
    (Array.isArray(pieces) ? pieces : []).some((piece) =>
      piece?.kind === "barrel");
}

/**
 * The switch, read at most once a minute (every time with `fresh`, so an
 * emulator test can flip it).
 *
 * @param {object} deps {read() -> Promise<?object> (the document's data),
 *   nowMs() -> number, fresh() -> boolean, warn(error)}.
 * @return {{barrelsHidden: function(): Promise<boolean>,
 *   barrelsHiddenFor: function(*): Promise<boolean>}} `barrelsHidden`: the
 *   switch itself; `barrelsHiddenFor(data)`: for one callable's data, only
 *   for a client that said `hidesBarrelPrice: true`.
 */
function createPackagePricingSwitch(deps) {
  // When a read fails the last answer stands, so a hiccup never shows the
  // prices again on an instance that already knew they are hidden.
  let cache = {value: null, atMs: 0};
  const current = async () => {
    const nowMs = deps.nowMs();
    if (!deps.fresh() && cache.atMs > 0 && nowMs - cache.atMs < SWITCH_MS) {
      return cache.value;
    }
    try {
      cache = {value: await deps.read(), atMs: nowMs};
    } catch (error) {
      deps.warn(error);
    }
    return cache.value;
  };
  const barrelsHidden = async () => barrelPricesHiddenIn(await current());
  return {
    barrelsHidden,
    barrelsHiddenFor: async (data) => data?.hidesBarrelPrice === true &&
      await barrelsHidden(),
  };
}

module.exports = {
  SWITCH_DOC,
  SWITCH_MS,
  barrelPricesHiddenIn,
  barrelPriceUnseen,
  createPackagePricingSwitch,
};
