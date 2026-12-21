"use strict";

/**
 * Company names hidden before they answer (docs/HIDE_BUSINESS_NAMES.md).
 *
 * The customer describes the package and the server asks every company that
 * can take it: `mergedOptions` is what the form needs without saying who is
 * behind it or how many they are, `companiesFor` is who is asked, and
 * `piecesForCompany` turns the one basket the form sends into each
 * company's own pieces. Pure: no Firestore, no network, no clock.
 */

const priceList = require("./package_price_list");

// The folder of the photos of an ask whose companies the form does not know.
const PHOTO_FOLDER = "all";
// Never more than this many companies in one ask.
const MAX_COMPANIES = 40;
const LABEL_MAX = 60;

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * The key of an item whoever prices it: the same name in the same category
 * is one item (the website's itemKey).
 *
 * @param {string} categoryId The category.
 * @param {string} label The item's name.
 * @return {string} "electronics|phone".
 */
function itemKey(categoryId, label) {
  return `${text(categoryId, 40)}|${text(label, LABEL_MAX)
      .toLowerCase()}`;
}

/**
 * @param {object} option A requestOption row.
 * @param {string} mode "sea" | "air".
 * @return {boolean} Whether the company carries by this mode.
 */
function carries(option, mode) {
  return mode === "air" ? option?.shipsByAir === true :
    option?.shipsBySea !== false;
}

/**
 * @param {object} option A requestOption row.
 * @param {string} handoff "bring_in" | "collect".
 * @return {boolean} Whether the company takes a package this way.
 */
function takesHandoff(option, handoff) {
  return handoff === "collect" ? option?.collect?.available === true :
    option?.bringIn?.available === true;
}

/**
 * Whether the company takes a car by this mode. `takesCars` is about the
 * country: a car never goes by air, whoever ships it by sea.
 *
 * @param {object} option A requestOption row.
 * @param {string} mode "sea" | "air".
 * @return {boolean} Whether it does.
 */
function takesCarsBy(option, mode) {
  return mode === "sea" && option?.takesCars === true;
}

/**
 * The price lists of several companies as one, with no price in it.
 *
 * @param {object[]} rows The companies' rows.
 * @param {string} mode "sea" | "air".
 * @return {?object} {items, perLbCents, boxPricesCents, weightCategories};
 *   null when nobody there has a price list.
 */
function mergedRoute(rows, mode) {
  const items = new Map();
  const weights = new Set();
  let any = false;
  for (const option of rows) {
    const route = option.routes?.[mode];
    if (!route) continue;
    any = true;
    for (const item of route.items || []) {
      const id = itemKey(item.categoryId, item.label);
      const limit = Number(item.includedLb) > 0 ? priceList.convertWeight(
          Number(item.includedLb), priceList.unitOf(route), "lb") : 0;
      const known = items.get(id);
      if (!known) {
        items.set(id, {id, categoryId: item.categoryId,
          label: text(item.label, LABEL_MAX), priceCents: null,
          includedLb: limit});
        continue;
      }
      // "Phone" and "phone" are one item: show the capitalised spelling.
      if (/^\p{Ll}/u.test(known.label) && /^\p{Lu}/u.test(item.label)) {
        known.label = text(item.label, LABEL_MAX);
      }
      // The smallest limit: the one every company there accepts.
      if (limit > 0 && (known.includedLb === 0 || limit < known.includedLb)) {
        known.includedLb = limit;
      }
    }
    for (const [categoryId, cents] of Object.entries(route.perLbCents || {})) {
      if (Number(cents) > 0) weights.add(categoryId);
    }
  }
  return any ? {
    items: [...items.values()].sort((a, b) => a.id.localeCompare(b.id)),
    perLbCents: {}, boxPricesCents: {},
    weightCategories: [...weights].sort(),
  } : null;
}

/**
 * One row of the merged answer: the shape of a requestOption row, with
 * nothing that says who the companies are.
 *
 * @param {object[]} rows The companies behind it.
 * @param {string} mode "sea" | "air".
 * @param {string} handoff "bring_in" | "collect".
 * @param {boolean} carsOnly Whether they take cars alone.
 * @return {object} The row.
 */
function mergedRow(rows, mode, handoff, carsOnly) {
  return {
    businessId: "",
    businessName: "",
    businessPhone: "",
    profileImageUrl: "",
    slug: "",
    country: {id: rows[0].country.id, name: rows[0].country.name},
    barrelPriceCents: null,
    takesBarrels: !carsOnly && mode === "sea" &&
      rows.some((row) => row.takesBarrels === true),
    cardBarrelBooking: false,
    area: {city: "", state: ""},
    takesCars: rows.some((row) => takesCarsBy(row, mode)),
    ...(carsOnly ? {carsOnly: true} : {}),
    bringIn: {available: handoff === "bring_in", locations: []},
    collect: {available: handoff === "collect", areas: ""},
    timeZone: "America/New_York",
    routes: {sea: null, air: null,
      [mode]: carsOnly ? null : mergedRoute(rows, mode)},
    departures: {},
    shipsBySea: mode === "sea",
    shipsByAir: mode === "air",
    rating: null,
    reviewCount: 0,
    coversLoss: false,
    pickupPricing: null,
  };
}

/**
 * What the form may know while the names are hidden: for each country, what
 * can be sent, how it travels and how it is handed over. One row per way
 * (country, Sea or Air, bring in or collect), never one per company: the
 * number of rows says nothing about how many companies there are.
 *
 * @param {object[]} options requestOption rows of every company.
 * @return {object[]} The merged rows, by country name.
 */
function mergedOptions(options) {
  const groups = new Map();
  for (const option of Array.isArray(options) ? options : []) {
    if (!option?.country?.id) continue;
    const carsOnly = option.carsOnly === true;
    for (const mode of ["sea", "air"]) {
      if (!carries(option, mode)) continue;
      for (const handoff of ["bring_in", "collect"]) {
        if (!takesHandoff(option, handoff)) continue;
        const key = [option.country.id, carsOnly ? 1 : 0, mode === "sea" ?
          0 : 1, handoff].join("|");
        if (!groups.has(key)) {
          groups.set(key, {rows: [], mode, handoff, carsOnly});
        }
        groups.get(key).rows.push(option);
      }
    }
  }
  const name = (group) => group.rows[0].country.name;
  return [...groups.entries()]
      .sort(([ka, a], [kb, b]) => name(a).localeCompare(name(b)) ||
        ka.localeCompare(kb))
      .map(([, group]) => mergedRow(group.rows, group.mode, group.handoff,
          group.carsOnly));
}

/**
 * Who is asked: every company that ships there, by this mode, with this
 * hand-off, and takes everything in the basket. Only when nobody takes it
 * all are those that take a part of it asked, and their offer says what is
 * left out.
 *
 * @param {object[]} options requestOption rows of every company.
 * @param {object} want {countryId, shipMode, handoff, pieces}.
 * @return {{companies: Array<{businessId: string, leftOut: string}>,
 *   reason: string}} `leftOut`: "" | "cars" | "packages". `reason` when
 *   nobody is asked: "car_not_offered" (a car by air) or "ask_nobody".
 */
function companiesFor(options, {countryId, shipMode, handoff, pieces}) {
  const mode = shipMode === "air" ? "air" : "sea";
  const list = Array.isArray(pieces) ? pieces : [];
  const cars = list.filter(isCar).length;
  const packages = list.length - cars;
  if (cars > 0 && mode === "air") {
    return {companies: [], reason: "car_not_offered"};
  }
  const there = (Array.isArray(options) ? options : []).filter((option) =>
    option?.businessId && option.country?.id === countryId &&
    carries(option, mode) && takesHandoff(option, handoff));
  const rows = [];
  for (const option of there) {
    const takesCars = cars === 0 || takesCarsBy(option, mode);
    const takesPackages = packages === 0 || option.carsOnly !== true;
    // A cars-only company has nothing to price without a car.
    if (option.carsOnly === true && cars === 0) continue;
    if (!takesCars && packages === 0) continue;
    rows.push({businessId: option.businessId,
      leftOut: !takesCars ? "cars" : !takesPackages ? "packages" : "",
      slow: option.ask?.slow === true});
  }
  const whole = rows.filter((row) => !row.leftOut);
  const asked = (whole.length > 0 ? whole : rows)
      .sort((a, b) => Number(a.slow) - Number(b.slow))
      .slice(0, MAX_COMPANIES)
      .map(({businessId, leftOut}) => ({businessId, leftOut}));
  return {companies: asked, reason: asked.length > 0 ? "" : "ask_nobody"};
}

/**
 * @param {*} piece A piece as sent.
 * @return {boolean} Whether it is a car.
 */
function isCar(piece) {
  return text(piece?.kind, 20) === "car";
}

/**
 * The basket as one company's own pieces: an item goes by that company's
 * item, one it does not list waits for its price, and what it does not take
 * stays out.
 *
 * @param {object[]} pieces The pieces as the form sent them (an item by
 *   its merged id, see itemKey).
 * @param {?object} route The company's route of this country and mode.
 * @param {string} leftOut companiesFor's answer.
 * @return {object[]} The pieces to check and price.
 */
function piecesForCompany(pieces, route, leftOut) {
  return (Array.isArray(pieces) ? pieces : [])
      .filter((piece) => !leftOut || isCar(piece) !== (leftOut === "cars"))
      .map((piece) => {
        const key = text(piece?.priceItemId, 120);
        if (!key) return piece;
        const item = (route?.items || []).find((row) =>
          itemKey(row.categoryId, row.label) === key);
        return item ? {...piece, priceItemId: item.id, label: item.label} :
          {...piece, priceItemId: "not_listed"};
      });
}

module.exports = {
  PHOTO_FOLDER,
  MAX_COMPANIES,
  itemKey,
  mergedOptions,
  companiesFor,
  piecesForCompany,
};
