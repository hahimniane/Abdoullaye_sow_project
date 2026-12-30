"use strict";

/**
 * The reverse route: packages flown FROM an African country TO the USA
 * (docs/GUINEA_TO_USA.md). Guinea -> USA by air is the only route today;
 * another start country is one more ORIGINS entry.
 *
 * A to_us request is an ordinary package request (packageRequests) with
 * `direction: "to_us"` and a few more fields, so estimates, the request
 * card, Received, labels, containers ("flights") and the WhatsApp updates
 * all keep working. What differs is decided here:
 * - the business's route settings (`businesses/{id}.toUsRoutes[origin]`):
 *   on/off, the drop-off office in the start country, the US arrival city
 *   and its air prices;
 * - the options a customer is offered for the route;
 * - the submission: who started it (the sender in Guinea or the receiver in
 *   the USA), who pays, the receiver's US address;
 * - who is "the customer" for the request's own messages (the person who
 *   filled the form);
 * - the drop-off message to the Guinea sender when the US side started it
 *   (a new template, behind the TO_US_DROPOFF_TEMPLATE switch, OFF);
 * - the business's hand-over decision (pick up in the arrival city, or mail
 *   it on; the receiver pays the mailing).
 *
 * Pure: no Firestore, no clock except the nowMs callers pass. index.js
 * reads, decides with these functions and writes; test/to-us-route.test.js
 * pins every rule.
 */

const packageRequests = require("./package_requests");
const packageAsks = require("./package_asks");
const priceList = require("./package_price_list");
const {phoneForCountry} = require("./business_phone");

const DIRECTION = Object.freeze({FROM_US: "from_us", TO_US: "to_us"});

/**
 * The countries a to_us route can start from (CURATED: only where a
 * business flies from today). Keyed by the country catalog id
 * (country_catalog.js), the id country_waitlist.js uses too.
 */
const ORIGINS = Object.freeze({
  guinea: Object.freeze({id: "guinea", code: "GN", en: "Guinea",
    fr: "Guinée", cityEn: "Conakry", cityFr: "Conakry",
    callingCode: "+224"}),
});
const ORIGIN_IDS = Object.freeze(Object.keys(ORIGINS));

/** Where every to_us request goes (country catalog id). */
const DESTINATION = Object.freeze({id: "united-states", code: "US",
  en: "United States", fr: "États-Unis", shortEn: "USA", shortFr: "USA"});

const SIDES = Object.freeze(["sender", "receiver"]);
const HANDOVER = Object.freeze({UNDECIDED: "undecided", PICKUP: "pickup",
  MAIL: "mail"});
const HANDOVERS = Object.freeze(Object.values(HANDOVER));
/**
 * What the person in the USA asked for on the form (owner 2026-12-19): pick
 * it up in the arrival city, or have it mailed on (they pay the mailing).
 * A wish, never the decision: staff start from it and may change it.
 */
const HANDOVER_WISHES = Object.freeze([HANDOVER.PICKUP, HANDOVER.MAIL]);

/** The request row's update for the drop-off message to the sender. */
const DROPOFF_UPDATE = "to_us_dropoff";
/** The id of the drop-off "location" a to_us request stores. */
const DROPOFF_LOCATION_PREFIX = "to_us_";

const LIMIT = Object.freeze({
  LABEL: 80,
  ADDRESS: 200,
  CITY: 80,
  STREET: 200,
  // "Apt, suite, floor (optional)" (owner 2026-12-19): every address has one.
  APARTMENT: 60,
  NOTE: 300,
  MAIL_CENTS: 1000000, // $10,000
});
const ZIP = /^\d{5}(-\d{4})?$/;

// What a refusal says, in English. Clients show their own copy per code
// (docs/GUINEA_TO_USA.md §5).
const TO_US_MESSAGES = Object.freeze({
  direction_invalid: "Refresh the page and send again.",
  origin_invalid: "Choose the country the package leaves from.",
  to_us_route_unavailable: "This business does not fly from there to the " +
    "USA right now.",
  to_us_ask_unavailable: "Choose one business for this trip.",
  started_by_invalid: "Say who you are: the person sending or receiving.",
  payer_invalid: "Say who pays: the sender or the receiver.",
  receiver_city_required: "Enter the city where the receiver lives.",
  receiver_state_invalid: "Choose the receiver's US state.",
  receiver_zip_invalid: "Enter a 5-digit US ZIP code.",
  dropoff_address_required: "Enter your office address in Conakry.",
  dropoff_phone_invalid: "Enter the office phone with its country code.",
  arrival_city_required: "Enter the US city where packages arrive.",
  arrival_state_invalid: "Choose the US state where packages arrive.",
  handover_invalid: "Choose pickup or mail it on.",
  handover_wish_invalid: "Choose: pick it up, or mail it to you.",
  mail_price_invalid: "Enter a mailing price between $0 and $10,000.",
  not_to_us: "This request is not a Guinea to USA request.",
  update_required: "Update the Laawol app to see this request.",
});

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);
const isObject = (value) => Boolean(value) && typeof value === "object" &&
  !Array.isArray(value);

const US_STATES = new Set(Object.values(packageRequests.US_STATE_CODES));

/**
 * @param {*} value A typed state: "NY", "ny" or "New York".
 * @return {string} The 2-letter code, or "" when it is not a US state.
 */
function usStateCode(value) {
  const raw = text(value, 40);
  if (/^[A-Za-z]{2}$/.test(raw) && US_STATES.has(raw.toUpperCase())) {
    return raw.toUpperCase();
  }
  return packageRequests.US_STATE_CODES[raw.toLowerCase()] || "";
}

/**
 * The direction a client asked for: "to_us" only when it says so (old
 * clients never send one), "from_us" when absent.
 *
 * @param {object} data The callable's data.
 * @return {string} "to_us" | "from_us" | "" (an unknown value).
 */
function directionOf(data) {
  const raw = data && typeof data === "object" ? data.direction : undefined;
  if (raw === undefined || raw === null || raw === "") {
    return DIRECTION.FROM_US;
  }
  const value = text(raw, 20);
  return Object.values(DIRECTION).includes(value) ? value : "";
}

/**
 * @param {object} request A stored request (or line).
 * @return {boolean} Whether it travels to the USA on the reverse route.
 */
function isToUs(request) {
  return text(request?.direction, 20) === DIRECTION.TO_US;
}

/**
 * Whether a client said it can show to_us requests (newer clients send
 * `directions: ["to_us"]` to every read that may return one).
 *
 * @param {object} data The callable's data.
 * @return {boolean} True for a client that knows the reverse route.
 */
function clientKnowsToUs(data) {
  const list = data && typeof data === "object" ? data.directions : null;
  return Array.isArray(list) && list.includes(DIRECTION.TO_US);
}

/**
 * @param {*} id A start country id.
 * @return {?object} Its ORIGINS row, or null.
 */
function originOf(id) {
  const key = text(id, 60).toLowerCase();
  return Object.prototype.hasOwnProperty.call(ORIGINS, key) ?
    ORIGINS[key] : null;
}

// ---------------------------------------------------------------------------
// The business's route settings.
// ---------------------------------------------------------------------------

/**
 * Validates the route settings an owner (or a Laawol admin) saves.
 *
 * @param {object} input {originCountryId, on, dropoff: {label?, address,
 *   phoneE164?, hours?}, arrival: {city, state}, weightUnit?, air}.
 * @return {{originId: string, route: ?object, errors: string[]}} The stored
 *   route (without the who/when bookkeeping) and every problem.
 */
function validateRouteSettings(input) {
  const data = isObject(input) ? input : {};
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const origin = originOf(data.originCountryId);
  if (!origin) add("origin_invalid");
  const on = data.on === true;
  const dropoffIn = isObject(data.dropoff) ? data.dropoff : {};
  const address = String(dropoffIn.address ?? "").trim();
  const label = String(dropoffIn.label ?? "").trim();
  if (address.length > LIMIT.ADDRESS || label.length > LIMIT.LABEL) {
    add("text_too_long");
  }
  if (on && !address) add("dropoff_address_required");
  const phoneRaw = text(dropoffIn.phoneE164, 40);
  const phone = phoneRaw ? packageRequests.e164(phoneRaw) : "";
  if (phoneRaw && !phone) add("dropoff_phone_invalid");
  let hours = null;
  if (dropoffIn.hours !== undefined && dropoffIn.hours !== null) {
    const cleaned = packageRequests.cleanWeek(dropoffIn.hours);
    if (!cleaned.ok) add("hours_invalid");
    else if (packageRequests.weekHasHours(cleaned.week)) hours = cleaned.week;
  }
  const arrivalIn = isObject(data.arrival) ? data.arrival : {};
  const city = String(arrivalIn.city ?? "").trim();
  if (city.length > LIMIT.CITY) add("text_too_long");
  if (on && !city) add("arrival_city_required");
  const state = usStateCode(arrivalIn.state);
  if ((on || text(arrivalIn.state, 40)) && !state) {
    add("arrival_state_invalid");
  }
  const {unit, ok: unitOk} = priceList.cleanUnit(data.weightUnit);
  if (!unitOk) add("unit_invalid");
  const checked = priceList.validateRoute(
      data.air === undefined ? null : data.air, "air", unit);
  checked.errors.forEach(add);
  // No price list is fine (owner 2026-12-20: Keetah Wayz prices each package
  // itself): every request then waits for the business's price.
  const air = checked.route || {items: [], perLbCents: {}};
  if (errors.length > 0) {
    return {originId: origin ? origin.id : "", route: null, errors};
  }
  return {
    originId: origin.id,
    errors,
    route: {
      on,
      dropoff: {
        id: `${DROPOFF_LOCATION_PREFIX}${origin.id}`,
        label: label.slice(0, LIMIT.LABEL) || origin.cityEn,
        address: address.slice(0, LIMIT.ADDRESS),
        phoneE164: phone,
        hours,
      },
      arrival: {city: city.slice(0, LIMIT.CITY), state},
      weightUnit: unit,
      air,
    },
  };
}

/**
 * The business's stored routes, read defensively.
 *
 * @param {object} business The business document.
 * @return {object} {[originId]: route} for every known start country.
 */
function routesOf(business) {
  const raw = isObject(business?.toUsRoutes) ? business.toUsRoutes : {};
  const out = {};
  for (const id of ORIGIN_IDS) {
    const row = isObject(raw[id]) ? raw[id] : null;
    if (!row) continue;
    const dropoff = isObject(row.dropoff) ? row.dropoff : {};
    const arrival = isObject(row.arrival) ? row.arrival : {};
    const hours = packageRequests.cleanWeek(dropoff.hours);
    out[id] = {
      on: row.on === true,
      dropoff: {
        id: `${DROPOFF_LOCATION_PREFIX}${id}`,
        label: text(dropoff.label, LIMIT.LABEL) || ORIGINS[id].cityEn,
        address: text(dropoff.address, LIMIT.ADDRESS),
        phoneE164: packageRequests.e164(dropoff.phoneE164),
        hours: hours.ok && packageRequests.weekHasHours(hours.week) ?
          hours.week : null,
      },
      arrival: {city: text(arrival.city, LIMIT.CITY),
        state: usStateCode(arrival.state)},
      weightUnit: priceList.cleanUnit(row.weightUnit).unit,
      air: isObject(row.air) ? row.air : null,
      updatedAtMs: Number(row.updatedAtMs) || 0,
      updatedByName: text(row.updatedByName, 80),
      updatedByLaawol: row.updatedByLaawol === true,
    };
  }
  return out;
}

/**
 * @param {object} business The business document.
 * @param {string} originId A start country.
 * @return {?object} The route when it is on and complete, else null.
 */
function liveRouteOf(business, originId) {
  const origin = originOf(originId);
  if (!origin) return null;
  const route = routesOf(business)[origin.id];
  if (!route || !route.on || !route.dropoff.address ||
      !route.arrival.city || !route.arrival.state || !route.air) {
    return null;
  }
  return route;
}

/**
 * The start countries a business is switched on for: stored beside the
 * routes (`toUsRouteOrigins`) so the options query is one array-contains.
 *
 * @param {object} routes routesOf-shaped map.
 * @return {string[]} Origin ids, sorted.
 */
function liveOriginIds(routes) {
  return ORIGIN_IDS.filter((id) => {
    const route = routes?.[id];
    return Boolean(route && route.on && text(route.dropoff?.address) &&
      text(route.arrival?.city) && text(route.arrival?.state) && route.air);
  });
}

// ---------------------------------------------------------------------------
// What a customer is offered.
// ---------------------------------------------------------------------------

/**
 * One business x start country as the customer form lists it.
 *
 * @param {object} args {businessId, business, originId, planned
 *   ([{mode, countryId, dateKey}], the business's flights to the USA),
 *   nowMs}.
 * @return {?object} The option, or null when the route is not offered.
 */
function routeOption({businessId, business, originId, planned = [],
  nowMs = 0}) {
  if (!business || text(business.status, 40) !== "approved") return null;
  const origin = originOf(originId);
  const route = liveRouteOf(business, originId);
  if (!origin || !route) return null;
  const settings = packageRequests.requestSettingsOf(business);
  const unitKg = priceList.unitOf(route.air) === "kg" ||
    route.weightUnit === "kg";
  const todayKey = nowMs ? packageRequests.dateKeyIn(nowMs,
      settings.timeZone) : "";
  const count = Number(business?.reviewCount || 0);
  const sum = Number(business?.reviewRatingSum || 0);
  return {
    direction: DIRECTION.TO_US,
    businessId,
    businessName: text(business.name, 120) || businessId,
    // The customer is in the origin country: its number
    // (docs/BUSINESS_NUMBERS.md "One number per country").
    businessPhone: text(phoneForCountry(business, {id: origin.id,
      name: origin.en, code: origin.code}), 40),
    profileImageUrl: text(business.profileImageUrl, 1000),
    slug: text(business.requestSlug, 40),
    origin: {id: origin.id, name: origin.en, nameFr: origin.fr,
      city: origin.cityEn},
    country: {id: DESTINATION.id, name: DESTINATION.en},
    dropoff: {id: route.dropoff.id, label: route.dropoff.label,
      address: route.dropoff.address, phoneE164: route.dropoff.phoneE164,
      hours: route.dropoff.hours},
    arrival: {city: route.arrival.city, state: route.arrival.state},
    routes: {
      sea: null,
      air: {items: route.air.items || [],
        perLbCents: route.air.perLbCents || {},
        boxPricesCents: {},
        ...(unitKg ? {unit: "kg"} : {})},
    },
    departures: {
      sea: {dateKey: "", source: "none", approximate: false},
      air: todayKey ? priceList.nextDeparture({
        departure: route.air.departure || null,
        planned: (Array.isArray(planned) ? planned : []).filter((p) =>
          p && p.mode === "air" && p.countryId === DESTINATION.id),
        todayKey,
      }) : {dateKey: "", source: "none", approximate: false},
    },
    shipsByAir: true,
    shipsBySea: false,
    takesCars: false,
    rating: count > 0 && sum > 0 ? Math.round((sum / count) * 10) / 10 : null,
    reviewCount: count > 0 ? count : 0,
    coversLoss: business?.freightCoverageEnabled === true,
    timeZone: settings.timeZone,
  };
}

/**
 * What a guest gets while company names are hidden
 * (docs/HIDE_BUSINESS_NAMES.md): the trip and the prices, never who, where
 * its office is, or how many companies there are.
 *
 * @param {object[]} options routeOption rows.
 * @return {object[]} At most one row per start country, without its name.
 */
function hiddenOptions(options) {
  const seen = new Set();
  return options.filter((row) => {
    if (seen.has(row.origin.id)) return false;
    seen.add(row.origin.id);
    return true;
  }).map((row) => ({...row,
    companyHidden: true,
    businessName: "",
    businessPhone: "",
    profileImageUrl: "",
    slug: "",
    dropoff: {id: row.dropoff.id, label: "", address: "", phoneE164: "",
      hours: null},
    rating: null,
    reviewCount: 0,
  }));
}

/**
 * The shape validateSubmission (package_requests.js) checks a submission
 * against: a drop-off at the business's office in the start country with no
 * day or time ("to arrange"), by air, to the USA, priced by the route.
 *
 * @param {object} option A routeOption.
 * @return {object} The option validateSubmission expects.
 */
function validationOption(option) {
  return {
    businessId: option.businessId,
    businessName: option.businessName,
    country: option.country,
    barrelPriceCents: null,
    takesCars: false,
    carsOnly: false,
    handoffToArrange: true,
    bringIn: {available: true, locations: [],
      mainLocation: {id: option.dropoff.id, label: option.dropoff.label,
        address: option.dropoff.address}},
    collect: {available: false, areas: ""},
    shipsByAir: true,
    timeZone: option.timeZone,
  };
}

// ---------------------------------------------------------------------------
// The customer's submission.
// ---------------------------------------------------------------------------

/**
 * Validates a to_us submission. The pieces, names, phones, photos and
 * prices go through the same validateSubmission as every request; this
 * adds the route, who started it, who pays and the receiver's US address.
 *
 * @param {object} input The callable's data.
 * @param {object} ctx {business, businessId, option (routeOption or null),
 *   uid, nowMs}.
 * @return {{precondition: string, errors: string[], record: ?object,
 *   photoPaths: string[]}} Like validateSubmission.
 */
function validateSubmission(input, ctx) {
  const data = isObject(input) ? input : {};
  const none = (precondition, errors = []) => ({precondition, errors,
    record: null, photoPaths: []});
  const business = ctx.business;
  if (!business || text(business.status, 40) !== "approved") {
    return none("business_unavailable");
  }
  if (directionOf(data) !== DIRECTION.TO_US) {
    return none("", ["direction_invalid"]);
  }
  if (data.ask === true) return none("to_us_ask_unavailable");
  const origin = originOf(data.originCountryId);
  if (!origin) return none("", ["origin_invalid"]);
  const option = ctx.option;
  if (!option) return none("to_us_route_unavailable");
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  // Always a drop-off at the office, always by air: a client that says
  // otherwise is wrong, not overridden.
  const handoff = text(data.handoff, 20);
  if (handoff && handoff !== packageRequests.HANDOFF.BRING_IN) {
    add("handoff_invalid");
  }
  const mode = text(data.shipMode, 10).toLowerCase();
  if (mode && mode !== "air") add("ship_mode_invalid");
  const startedBy = text(data.startedBy, 20);
  if (!SIDES.includes(startedBy)) add("started_by_invalid");
  const payer = text(data.payer, 20);
  if (!SIDES.includes(payer)) add("payer_invalid");
  const addressIn = isObject(data.receiver?.address) ?
    data.receiver.address : {};
  const street = String(addressIn.street ?? "").trim();
  const apartment = String(addressIn.apartment ?? "").replace(/\s+/g, " ")
      .trim();
  const city = String(addressIn.city ?? "").trim();
  const zip = text(addressIn.zip, 20);
  if (street.length > LIMIT.STREET || city.length > LIMIT.CITY ||
      apartment.length > LIMIT.APARTMENT) {
    add("text_too_long");
  }
  // Optional: an older client never asks. Sent, it must be one of the two.
  const wish = text(data.handoverWish, 20);
  if (wish && !HANDOVER_WISHES.includes(wish)) add("handover_wish_invalid");
  if (!city) add("receiver_city_required");
  const state = usStateCode(addressIn.state);
  if (!state) add("receiver_state_invalid");
  if (zip && !ZIP.test(zip)) add("receiver_zip_invalid");
  // The business's own acceptRequests switch is for its US -> Africa form;
  // this route has its own switch (checked by routeOption).
  const routeBusiness = {...business, packageRequestSettings: {
    ...(isObject(business.packageRequestSettings) ?
      business.packageRequestSettings : {}),
    acceptRequests: true}};
  const base = packageRequests.validateSubmission({
    ...data,
    handoff: packageRequests.HANDOFF.BRING_IN,
    shipMode: "air",
    receiver: {name: data.receiver?.name,
      phoneE164: data.receiver?.phoneE164},
  }, {
    option: validationOption(option),
    business: routeBusiness,
    businessId: ctx.businessId,
    uid: ctx.uid,
    nowMs: ctx.nowMs,
    priceListDoc: {routes: {[DESTINATION.id]: {air: option.routes.air}}},
  });
  if (base.precondition) return none(base.precondition);
  base.errors.forEach(add);
  if (errors.length > 0) return none("", errors);
  const record = base.record;
  return {
    precondition: "",
    errors,
    photoPaths: base.photoPaths,
    record: {
      ...record,
      direction: DIRECTION.TO_US,
      originCountryId: origin.id,
      originCountryName: origin.en,
      destinationCountryId: DESTINATION.id,
      destinationCountryName: DESTINATION.en,
      startedBy,
      payer,
      receiver: {...record.receiver, address: {
        street: street.slice(0, LIMIT.STREET),
        apartment: apartment.slice(0, LIMIT.APARTMENT),
        city: city.slice(0, LIMIT.CITY),
        state,
        zip,
      }},
      toUs: {
        originId: origin.id,
        dropoff: {...option.dropoff},
        arrival: {...option.arrival},
        // A hint for staff, never a rule: the business decides per person
        // whether the receiver picks it up or it is mailed on.
        receiverOutsideArrivalState: state !== option.arrival.state,
        handover: {mode: HANDOVER.UNDECIDED, mailCents: null, note: "",
          byUid: "", byName: "", atMs: 0},
        // What the receiver asked for ("" when the form did not ask).
        handoverWish: wish,
        ...(ctx.namesHidden === true ? {namesHidden: true} : {}),
        dropoffMessage: {status: startedBy === "receiver" ? "pending" :
          "not_needed", atMs: Number(ctx.nowMs) || 0},
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Who is "the customer" of a request.
// ---------------------------------------------------------------------------

/**
 * The side that filled the form: the request's own messages ("we got your
 * request", the price, reminders) go to them. Every request that is not
 * to_us: the sender, as always.
 *
 * @param {object} request A stored request.
 * @return {"sender"|"receiver"} The customer's side.
 */
function customerSide(request) {
  return isToUs(request) && text(request?.startedBy, 20) === "receiver" ?
    "receiver" : "sender";
}

/**
 * @param {object} request A stored request (numbers put back when sealed).
 * @return {{name: string, phoneE164: string}} The customer.
 */
function customerOf(request) {
  const person = request?.[customerSide(request)] || {};
  return {name: text(person.name, 80),
    phoneE164: packageRequests.e164(person.phoneE164)};
}

/**
 * The account a to_us request belongs to: only the signed-in person who
 * started it (`ownerUid`). Never the phone's account, so an app that cannot
 * render the route is never told about it.
 *
 * @param {object} request A stored request.
 * @return {string} The uid, or "".
 */
function ownerUidOf(request) {
  return text(request?.ownerUid, 128);
}

// ---------------------------------------------------------------------------
// The drop-off message to the sender (the US side started it).
// ---------------------------------------------------------------------------

/**
 * @param {object} env The environment.
 * @return {boolean} True when `TO_US_DROPOFF_TEMPLATE` is "on". Off until
 *   the owner approves the template and Meta does (docs/GUINEA_TO_USA.md
 *   §7).
 */
function dropoffSwitchOn(env = process.env) {
  return text(env?.TO_US_DROPOFF_TEMPLATE, 20).toLowerCase() === "on";
}

/**
 * Whether the sender in the start country gets the drop-off message.
 *
 * @param {object} request The stored request.
 * @param {object} args {switchOn}.
 * @return {{send: boolean, status: string}} status: not_needed (the sender
 *   started it: they saw the address), switched_off (the template is not
 *   approved yet), no_phone, closed, or queued.
 */
function dropoffMessageDecision(request, {switchOn}) {
  if (!isToUs(request) || text(request?.startedBy, 20) !== "receiver") {
    return {send: false, status: "not_needed"};
  }
  if (!packageRequests.isOpenStatus(request?.status)) {
    return {send: false, status: "closed"};
  }
  if (switchOn !== true) return {send: false, status: "switched_off"};
  if (!packageRequests.e164(request?.sender?.phoneE164)) {
    return {send: false, status: "no_phone"};
  }
  return {send: true, status: "queued"};
}

/**
 * The drop-off template's values (whatsapp_templates.js names them).
 *
 * @param {object} request The stored request.
 * @return {object} Values by VARIABLE name.
 */
function dropoffMessageValues(request) {
  const dropoff = request?.toUs?.dropoff || request?.location || {};
  const office = [text(dropoff.label, LIMIT.LABEL),
    text(dropoff.address, LIMIT.ADDRESS)].filter(Boolean).join(", ");
  return {
    name: text(request?.sender?.name, 60),
    askedBy: text(request?.receiver?.name, 60),
    business: text(request?.businessName, 80),
    piecesEn: packageRequests.describePieces(request?.pieces, "en"),
    piecesFr: packageRequests.describePieces(request?.pieces, "fr"),
    dropoffAddress: office,
    dropoffPhone: text(dropoff.phoneE164, 40),
    requestCode: text(request?.code, 20),
    token: text(request?.token, 80),
  };
}

// ---------------------------------------------------------------------------
// The business's hand-over decision in the USA.
// ---------------------------------------------------------------------------

/**
 * Staff decide how the receiver gets the package once it lands: pick it up
 * in the arrival city, or the business mails it on (the receiver pays the
 * mailing; its price is optional and can come later).
 *
 * @param {object} request The stored request.
 * @param {object} input {mode: pickup|mail|undecided, mailCents?, note?}.
 * @param {object} who {uid, name, nowMs}.
 * @return {{error: string, precondition: string, handover: ?object}} The
 *   new `toUs.handover`, or why not.
 */
function handoverDecision(request, input, who) {
  const refuse = (error, precondition = "") => ({error, precondition,
    handover: null});
  if (!isToUs(request)) return refuse("", "not_to_us");
  const status = text(request?.status, 40);
  if ([packageRequests.STATUS.DECLINED,
    packageRequests.STATUS.CUSTOMER_DECLINED,
    packageRequests.STATUS.CANCELLED,
    packageRequests.STATUS.EXPIRED].includes(status)) {
    return refuse("", "request_closed");
  }
  const data = isObject(input) ? input : {};
  const mode = text(data.mode, 20);
  if (!HANDOVERS.includes(mode)) return refuse("handover_invalid");
  let mailCents = null;
  if (data.mailCents !== undefined && data.mailCents !== null &&
      data.mailCents !== "") {
    if (mode !== HANDOVER.MAIL || !Number.isInteger(data.mailCents) ||
        data.mailCents < 0 || data.mailCents > LIMIT.MAIL_CENTS) {
      return refuse("mail_price_invalid");
    }
    mailCents = data.mailCents;
  }
  const note = String(data.note ?? "").trim();
  if (note.length > LIMIT.NOTE) return refuse("text_too_long");
  return {error: "", precondition: "", handover: {
    mode,
    mailCents,
    note: note.slice(0, LIMIT.NOTE),
    byUid: text(who?.uid, 128),
    byName: text(who?.name, 80),
    atMs: Number(who?.nowMs) || 0,
  }};
}

// ---------------------------------------------------------------------------
// Words and views.
// ---------------------------------------------------------------------------

/**
 * Where the package goes, for the request messages: "New York, United
 * States" / "New York, États-Unis".
 *
 * @param {object} request A stored request.
 * @param {"en"|"fr"} language The language.
 * @return {string} The words.
 */
function destinationText(request, language) {
  const city = text(request?.toUs?.arrival?.city, LIMIT.CITY);
  const country = language === "fr" ? DESTINATION.fr : DESTINATION.en;
  return city ? `${city}, ${country}` : country;
}

/**
 * The route in a few words: "Guinea → USA" / "Guinée → USA".
 *
 * @param {object} request A stored request.
 * @param {"en"|"fr"} language The language.
 * @return {string} The words.
 */
function routeText(request, language) {
  const origin = originOf(request?.originCountryId);
  const from = origin ? (language === "fr" ? origin.fr : origin.en) :
    text(request?.originCountryName, 80);
  return `${from} → ${language === "fr" ? DESTINATION.shortFr :
    DESTINATION.shortEn}`;
}

/**
 * The to_us part of the customer's /e/ view (publicRequestView adds it).
 * No phone numbers, no street: the city and state only.
 *
 * @param {object} request A stored request.
 * @return {object} {} for any other request.
 */
function publicView(request) {
  if (!isToUs(request)) return {};
  const handover = isObject(request.toUs?.handover) ?
    request.toUs.handover : {};
  // The office tells who the company is: hidden with its name, until it
  // answers with a price.
  const hidden = packageAsks.nameHidden(request);
  const dropoff = !hidden && isObject(request.toUs?.dropoff) ?
    request.toUs.dropoff : {};
  return {
    direction: DIRECTION.TO_US,
    origin: {id: text(request.originCountryId, 60),
      name: text(request.originCountryName, 80)},
    startedBy: customerSide(request),
    payer: text(request.payer, 20) === "receiver" ? "receiver" : "sender",
    receiverCity: text(request.receiver?.address?.city, LIMIT.CITY),
    receiverState: text(request.receiver?.address?.state, 2),
    toUs: {
      dropoff: {label: text(dropoff.label, LIMIT.LABEL),
        address: text(dropoff.address, LIMIT.ADDRESS),
        phoneE164: text(dropoff.phoneE164, 40),
        hours: isObject(dropoff.hours) ? dropoff.hours : null},
      arrival: {city: text(request.toUs?.arrival?.city, LIMIT.CITY),
        state: text(request.toUs?.arrival?.state, 2)},
      handover: {mode: HANDOVERS.includes(handover.mode) ? handover.mode :
        HANDOVER.UNDECIDED,
      mailCents: Number.isInteger(handover.mailCents) ?
        handover.mailCents : null},
      handoverWish: HANDOVER_WISHES.includes(request.toUs?.handoverWish) ?
        request.toUs.handoverWish : "",
      ...(hidden ? {companyHidden: true} : {}),
      dropoffMessageSent: text(request.toUs?.dropoffMessage?.status, 30) ===
        "queued",
    },
  };
}

/**
 * The fields a line received from a to_us request carries, so every
 * reader of lines can tell the route.
 *
 * @param {object} request A stored request.
 * @return {object} {} for any other request.
 */
function lineFields(request) {
  if (!isToUs(request)) return {};
  return {
    direction: DIRECTION.TO_US,
    originCountryId: text(request.originCountryId, 60),
    originCountryName: text(request.originCountryName, 80),
    payer: text(request.payer, 20) === "receiver" ? "receiver" : "sender",
  };
}

module.exports = {
  DIRECTION,
  ORIGINS,
  ORIGIN_IDS,
  DESTINATION,
  SIDES,
  HANDOVER,
  HANDOVERS,
  HANDOVER_WISHES,
  DROPOFF_UPDATE,
  LIMIT,
  TO_US_MESSAGES,
  usStateCode,
  directionOf,
  isToUs,
  clientKnowsToUs,
  originOf,
  validateRouteSettings,
  routesOf,
  liveRouteOf,
  liveOriginIds,
  routeOption,
  hiddenOptions,
  validationOption,
  validateSubmission,
  customerSide,
  customerOf,
  ownerUidOf,
  dropoffSwitchOn,
  dropoffMessageDecision,
  dropoffMessageValues,
  handoverDecision,
  destinationText,
  routeText,
  publicView,
  lineFields,
};
