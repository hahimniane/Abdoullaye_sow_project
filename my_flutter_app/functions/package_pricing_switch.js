"use strict";

/**
 * What customers see before they send a request
 * (docs/HIDE_BARREL_PRICES.md, docs/HIDE_BUSINESS_NAMES.md).
 *
 * platformConfig/packagePricing {barrelPricesHidden: boolean,
 * businessNamesHidden: boolean}, written by a super admin in the admin
 * console. Missing = shown. One switch each, for every business. Installed
 * apps show the Barrel button only with a price and a compare step with the
 * companies, so each is hidden only from a client that says it can do
 * without it (`hidesBarrelPrice: true`, `hidesBusinessNames: true`);
 * WhatsApp forms are built on the server and follow the switches by
 * themselves.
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
 * @param {*} data The switch document's data.
 * @return {boolean} Whether company names are hidden until they answer.
 */
function businessNamesHiddenIn(data) {
  return data?.businessNamesHidden === true;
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
 *   barrelsHiddenFor: function(*): Promise<boolean>,
 *   namesHidden: function(): Promise<boolean>,
 *   namesHiddenFor: function(*, boolean=): Promise<boolean>}}
 *   `barrelsHidden` and
 *   `namesHidden`: the switches themselves; `...HiddenFor(data)`: for one
 *   callable's data, only for a client that said `hidesBarrelPrice: true` /
 *   `hidesBusinessNames: true`. A customer with an account (`hasAccount`)
 *   always sees the companies and chooses who to ask (owner, 12/20/2026).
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
  const namesHidden = async () => businessNamesHiddenIn(await current());
  return {
    barrelsHidden,
    barrelsHiddenFor: async (data) => data?.hidesBarrelPrice === true &&
      await barrelsHidden(),
    namesHidden,
    namesHiddenFor: async (data, hasAccount = false) =>
      data?.hidesBusinessNames === true && hasAccount !== true &&
      await namesHidden(),
  };
}

module.exports = {
  SWITCH_DOC,
  SWITCH_MS,
  barrelPricesHiddenIn,
  barrelPriceUnseen,
  businessNamesHiddenIn,
  createPackagePricingSwitch,
};
