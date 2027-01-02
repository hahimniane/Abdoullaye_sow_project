"use strict";

/**
 * Customer package requests (docs/PACKAGE_REQUESTS.md §2-§4, §7, §8).
 *
 * A customer asks one business to take a load - "Bring it in" (they drop it
 * off) or "Collect from me" (the business picks it up). The business sends an
 * estimate, the customer confirms it on the /e/<token> page (or agrees by
 * phone), it shows as Expected in the Waiting list, and the "Received" tap
 * turns it into one containerLines line (request_receive.js).
 *
 * Everything here is pure: no Firestore, no network, no clock except the
 * `nowMs` the caller passes. index.js reads, decides with these functions and
 * writes; test/package-requests.test.js pins every rule.
 */

const {isInternationalPhone} = require("./container_manifest");
const {destinationIso, withMissingCode} = require("./phone_missing_code");
const {phoneForCountry, requestCountryOf} = require("./business_phone");
const priceList = require("./package_price_list");
const packageInside = require("./package_inside");
const priceMode = require("./package_price_mode");
const estimateDisplay = require("./estimate_display");
// package_asks.js loads package_requests.js only inside its functions, so
// this top-level require never meets a half-built module.
const {ASK_MESSAGES, nameHidden, shownBusinessName} =
  require("./package_asks");
const packageBargain = require("./package_bargain");
const packagePerKg = require("./package_per_kg");
const {resolveServicePickup} = require("./pickup_plan");
const carOffer = require("./car_offer");
const {requestCustomerLanguage} = require("./customer_language");
const requestMessages = require("./request_messages");
const arriveBy = require("./arrive_by");
const {PHOTO_KEPT, cleanAutoFixed} = require("./request_ai_check");
// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md); loaded when used:
// laawol_handles.js loads this module itself.
const handledOf = (request) => require("./laawol_handles").isHandled(request);
const customerCodeOf = (request) =>
  require("./laawol_handles").customerCode(request);


const STATUS = Object.freeze({
  NEW: "new",
  ESTIMATE_SENT: "estimate_sent",
  CONFIRMED: "confirmed",
  RECEIVED: "received",
  DECLINED: "declined",
  CUSTOMER_DECLINED: "customer_declined",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
});
const STATUSES = Object.freeze(Object.values(STATUS));
const OPEN_STATUSES = Object.freeze(
    [STATUS.NEW, STATUS.ESTIMATE_SENT, STATUS.CONFIRMED]);

const HANDOFF = Object.freeze({BRING_IN: "bring_in", COLLECT: "collect"});
const HANDOFFS = Object.freeze(Object.values(HANDOFF));
// A car is a piece too (docs/ONE_DOOR.md): always "ask me", priced by the
// business through the same estimate as any other piece.
const PIECE_KINDS = Object.freeze(["barrel", "box", "other", "car"]);
const CAR_TRANSPORTS = Object.freeze(["open", "enclosed"]);
// A VIN: 17 letters and digits, never I, O or Q.
const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const CAR_YEAR_MIN = 1950;
const PICKUP_WINDOWS = Object.freeze(["morning", "afternoon", "evening"]);
const WEEK_DAYS = Object.freeze(["mon", "tue", "wed", "thu", "fri", "sat",
  "sun"]);
const LANGUAGES = Object.freeze(["en", "fr"]);
const CONFIRMED_VIA = Object.freeze({
  LINK: "link", STAFF_PHONE: "staff_phone", CARD: "card", FORM: "form",
  // Laawol agreed with the customer on the phone (docs/LAAWOL_HANDLES.md).
  LAAWOL_PHONE: "laawol_phone"});
const SHIP_MODES = Object.freeze(["sea", "air"]);
const CHANNELS = Object.freeze(["web", "app", "whatsapp"]);
// The channels whose form can attach a car's photo, where a car with none is
// refused (car_photo_required). The website can since 2026-12-17; add "app"
// once the store build that has the car photo is the minimum version.
const CAR_PHOTO_CHANNELS = Object.freeze(["web"]);
// A drop-off or pickup window (docs/PACKAGE_PRICE_LIST.md decision 6): up
// to two hours; a pickup inside the day's working hours below.
const WINDOW_MIN_MINUTES = 30;
const WINDOW_MAX_MINUTES = 120;
const PICKUP_DAY = Object.freeze({from: "07:00", to: "21:00"});

const DEFAULT_TIME_ZONE = "America/New_York";

const LIMIT = Object.freeze({
  PIECES: 20,
  CARS: 3,
  CAR_TEXT: 40,
  PHOTOS_PER_PIECE: 5,
  NAME: 80,
  DESCRIPTION: 120,
  ADDRESS: 200,
  NOTE: 300,
  AREAS: 300,
  REASON: 300,
  PIECE_CENTS: 10000000,
  SIZE_IN: 600,
  PLANNED_DAYS_AHEAD: 60,
  HISTORY: 100,
});

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMER = Object.freeze({
  LOCK_MS: 15 * 60 * 1000,
  IDEMPOTENCY_MS: 10 * 60 * 1000,
  ESTIMATE_REMINDER_MS: DAY_MS,
  ESTIMATE_EXPIRY_MS: 14 * DAY_MS,
  NEW_ALERT_MS: 3 * DAY_MS,
  NEW_EXPIRY_MS: 30 * DAY_MS,
  DROPOFF_REMINDER_DAYS: 3,
  // The reminder of a drop-off with a time window: at 8 AM that day when the
  // window starts at 11 AM or later, else at 6 PM the evening before. The
  // sweep is hourly, so an 8 AM reminder for an 8-10 AM window used to
  // arrive after the window had started (R-GY4D8, 2026-11-16).
  DROPOFF_SAME_DAY_FROM_MIN: 11 * 60,
  DROPOFF_MORNING_HOUR: 8,
  DROPOFF_EVENING_BEFORE_HOUR: 18,
  CONFIRMED_EXPIRY_DAYS: 30,
  // Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): the
  // business is reminded while a request has no price, and 2 h before a
  // price comparison ends; never 9 PM-8 AM in its zone. Since 12/30/2026
  // (docs/REQUEST_REMINDERS.md §2) every 20 minutes for the first two
  // hours (STAFF_REMIND_STEPS_MIN) instead of once after 1 h, then 4 h.
  STAFF_REMIND_STEPS_MIN: Object.freeze([20, 40, 60, 80, 100, 120]),
  // The reminders of a request saved before 12/30/2026 that already had
  // its 1 h reminder (staff1hAt) start after this step.
  STAFF_REMIND_OLD_1H_MIN: 60,
  STAFF_REMIND_4H_MS: 4 * 60 * 60 * 1000,
  STAFF_ASK_ENDING_MS: 2 * 60 * 60 * 1000,
  QUIET_FROM_HOUR: 21,
  QUIET_TO_HOUR: 8,
  PHOTO_RETENTION_MS: 90 * DAY_MS,
  // A received request whose line is not ready for pickup yet is looked at
  // again this often, to start the 90 days once it is.
  PHOTO_RECHECK_MS: 7 * DAY_MS,
});

const ACTION = Object.freeze({
  ESTIMATE_REMINDER: "estimate_reminder",
  STAFF_ALERT: "staff_alert",
  // A reminder to the business that a request still waits for its price.
  STAFF_REMIND: "staff_remind",
  DROPOFF_REMINDER: "dropoff_reminder",
  // A drop-off with a time window (docs/PACKAGE_PRICE_LIST.md decision 6):
  // a reminder that morning, and one "Still coming?" the day after.
  DROPOFF_TODAY: "dropoff_today",
  STILL_COMING: "still_coming",
  EXPIRE: "expire",
  DELETE_PHOTOS: "delete_photos",
  CHECK_PHOTOS: "check_photos",
});

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,80}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/;
const PHOTO_FILE = /^[A-Za-z0-9_-]{8,64}(\.(jpg|jpeg|png|webp))?$/;
const PHOTO_CONTENT_TYPES = Object.freeze(
    ["image/jpeg", "image/png", "image/webp"]);
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_ROOT = "packageRequestPhotos";

// What a refusal says, in English. Clients show their own copy per code.
const REQUEST_MESSAGES = Object.freeze({
  business_unavailable: "This business is not taking requests right now.",
  business_not_found: "We could not find that business.",
  requests_off: "This business is not taking requests right now.",
  destination_unavailable: "This business does not ship there any more.",
  bring_in_unavailable: "This business has no drop-off hours yet.",
  collect_unavailable: "This business does not pick up.",
  handoff_invalid: "Choose how the goods reach the business.",
  location_invalid: "Choose where you will drop it off.",
  planned_date_invalid: "Choose a day in the next 60 days.",
  planned_day_closed: "The business is closed that day.",
  pickup_address_required: "Enter the pickup address.",
  pickup_date_invalid: "Choose a pickup day in the next 60 days.",
  pickup_window_invalid: "Choose a time of day for the pickup.",
  sender_name_required: "Enter your name.",
  sender_phone_invalid: "Enter your WhatsApp number with its country code.",
  receiver_name_required: "Enter the receiver's name.",
  receiver_phone_invalid:
    "Enter the receiver's phone number with its country code.",
  pieces_required: "Add at least one piece.",
  too_many_pieces: "A request can hold at most 20 pieces.",
  car_invalid: "Check the car: year, make, model and whether it runs.",
  car_not_offered: "This business does not take cars to that country.",
  too_many_cars: "A request can hold at most 3 cars.",
  car_photo_required: "Add a photo of each car.",
  vin_required: "Enter the VIN of each car.",
  vin_duplicate: "Two of the cars have the same VIN.",
  packages_not_offered: "This business ships cars only. Remove the other " +
    "items or choose another business.",
  piece_kind_invalid: "Choose what each piece is.",
  piece_description_required: "Say what each box or item is.",
  inside_invalid: "Tap what is inside again.",
  inside_empty: "Tap what is inside each package.",
  inside_quantity_invalid: "Say how many, from 1 to 50.",
  inside_paid_required:
    "Write the price you paid for each phone or electronic item.",
  inside_paid_invalid: "Write the price you paid, in dollars.",
  inside_model_required:
    "Write the brand and model of each phone, tablet or laptop.",
  inside_condition_invalid:
    "Say if each phone or electronic item is new or second hand.",
  inside_other_required: "Say what the other thing is.",
  text_too_long: "One of the answers is too long.",
  size_invalid: "Sizes are inches, all three or none.",
  box_size_invalid: "Choose a box size.",
  dims_invalid: "Box inches must be 1 to 120 in each direction.",
  too_many_photos: "Up to 5 photos per piece.",
  photo_invalid: "One of the photos could not be used. Add it again.",
  language_invalid: "Choose a language.",
  idempotency_key_invalid: "Refresh the page and send again.",
  rate_limited: "Too many requests. Please wait and try again.",
  request_not_found: "We could not find that request.",
  request_closed: "This request is closed.",
  estimate_changed: "This estimate changed. See the new one.",
  estimate_missing: "There is no estimate to confirm yet.",
  estimate_locked: "Someone else is writing the estimate.",
  estimate_stale: "Someone sent a newer estimate. Reload it first.",
  estimate_piece_missing: "Every piece needs a price.",
  estimate_piece_unknown: "That piece is not on the request.",
  amount_invalid: "Enter a valid amount.",
  pickup_fee_invalid: "Enter a valid pickup fee.",
  pickup_schedule_invalid: "Choose a valid pickup day and time.",
  transit_invalid: "Choose how long it takes to arrive (1 to 120 days).",
  can_meet_invalid: "Answer Yes, Maybe or Too late.",
  card_order: "This request was paid by card. Refund the barrel order " +
    "instead.",
  reason_required: "Give a reason.",
  slug_invalid: "Use 3 to 40 lowercase letters, digits or dashes.",
  slug_taken: "That link is already taken.",
  slug_locked: "The request link can only be changed once.",
  slug_missing: "Save the request settings first.",
  hours_invalid: "Opening hours need a start before the end.",
  location_unknown: "That location is not one of yours.",
  pickup_areas_required: "Say which areas you pick up from.",
  price_required: "Enter a price for every piece.",
  package_price_required: "Enter the package's price: more than $0.",
  ship_mode_invalid: "Choose Sea or Air.",
  air_unavailable: "This business does not fly packages there.",
  window_invalid: "Choose a time window of up to 2 hours in opening hours.",
  quantity_invalid: "Enter how many (1 to 50).",
  send_less_unavailable: "This list cannot be changed here. Message the " +
    "business.",
  nothing_changed: "Nothing was taken off the list.",
  price_changed: "The price changed. Look at the new price first.",
  contact_hidden: "Only the customer can accept this price. Their number " +
    "appears when they do.",
  weight_invalid: "Enter the weight in pounds (0.1 to 2,000).",
  weight_kg_invalid: "Enter the weight in kilos (0.1 to 900).",
  unit_invalid: "Choose pounds or kilos.",
  category_invalid: "Choose what kind of goods it is.",
  pickup_out_of_area: "This business does not pick up at that address.",
  pickup_out_of_range: "That address is too far for this business.",
  pickup_origin_missing: "This business has not set where pickups start.",
  channel_invalid: "Refresh the page and send again.",
  freight_moved: "Freight is now part of Send a package.",
  photo_ask_not_new: "A photo can only be asked for while the request " +
    "waits for your price.",
  photo_ask_too_soon: "You asked a moment ago. You can ask again in a " +
    "little while.",
  photo_ask_nothing_missing: "Every piece already has a photo.",
  photo_ask_note_too_long: "Keep the note to 200 characters.",
  photo_ask_piece_unknown: "That piece is not on the request.",
  photo_not_asked: "The business did not ask for a photo of that piece.",
  photo_duplicate: "That photo is already on the request.",
  photo_piece_unknown: "That piece is not on the request.",
  photo_bytes_invalid: "Use a JPEG, PNG or WebP photo under 2 MB.",
  estimate_all_declined: "You take none of the items. Use \"Not for us\" " +
    "instead.",
  decline_after_agreed: "The customer already agreed. Take the item off " +
    "when you receive the package, or cancel the request.",
  raise_reason_required: "Say why the new price is higher.",
  raise_reason_invalid: "Choose a reason from the list, and write a few " +
    "words for another reason (120 characters at most).",
  per_kg_unavailable: "A price per kg works only for things sent by plane " +
    "that go on the scale.",
  per_kg_invalid: "Enter a price per kg between $0.01 and $1,000.",
  per_kg_lower_invalid: "Enter from how many kilos, and the lower price " +
    "per kg.",
  per_kg_lower_not_lower: "The price for more kilos must be lower than " +
    "your price per kg.",
  per_kg_devices_required: "Enter the price for the phone or device.",
});

// Why a business raised a price it had already sent (owner, 2026-12-18:
// "when a business raises the price they should tell a reason"). The
// customer is shown the old price, the new one and the reason.
const RAISE_REASONS = Object.freeze(["more_items", "bigger", "typo",
  "other"]);
const RAISE_TEXT_MAX = 120;

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);
const isText = (value) => typeof value === "string";
const intIn = (value, min, max) => Number.isInteger(value) &&
  value >= min && value <= max;

/**
 * @param {*} value A stored or typed phone.
 * @return {string} The E.164 form ("+..."), or "" when it is not one.
 */
function e164(value) {
  const compact = text(value, 40).replace(/[\s().-]/g, "");
  return isInternationalPhone(compact) ? compact : "";
}

/**
 * @param {*} status A stored status.
 * @return {boolean} Whether the request is still open.
 */
function isOpenStatus(status) {
  return OPEN_STATUSES.includes(text(status, 40));
}

// The update of the "We got your request" message: it is queued with the
// request and is only true while no estimate has gone out.
const REQUEST_RECEIVED_UPDATE = "request_received";

/**
 * Why a queued request message should not go out any more, "" when it
 * should. A message about a request that closed says nothing useful, and
 * "the business will send the price soon" is stale once an estimate exists
 * (the row may have waited for its template for days).
 *
 * A "your drop-off is coming" reminder that would arrive once its window
 * has started (a late sweep, or a timer stored under an older rule) is not
 * sent either: by then it reads as a mistake.
 *
 * @param {object} request The stored request.
 * @param {string} update The row's update.
 * @param {number} [nowMs] The moment it would go out; without it the
 *   window is not looked at.
 * @return {string} The reason, or "".
 */
function requestMessageSkipReason(request, update, nowMs) {
  const status = text(request?.status, 40);
  if (!isOpenStatus(status)) return `The request is ${status}.`;
  if (text(update, 40) === ACTION.DROPOFF_TODAY && Number(nowMs) > 0 &&
      dateKeyValid(text(request?.plannedDate, 10))) {
    const from = minutesOf(request.plannedWindow?.from);
    if (Number.isFinite(from) && Number(nowMs) >=
        startOfDayMs(request.plannedDate, request.timeZone) +
        from * 60 * 1000) {
      return "The drop-off window has already started.";
    }
  }
  if (text(update, 40) === REQUEST_RECEIVED_UPDATE &&
      status !== STATUS.NEW) {
    return `The request is already ${status}.`;
  }
  return "";
}

/**
 * @param {object} request A stored request.
 * @return {boolean} Whether it was paid online by card.
 */
function isCardPaid(request) {
  return text(request?.payment?.timing, 20) === "card";
}

// ---------------------------------------------------------------------------
// Dates and time zones. A date a person picks is a "YYYY-MM-DD" key in the
// business's zone; timers compare instants.
// ---------------------------------------------------------------------------

/**
 * @param {*} zone A stored IANA zone.
 * @return {string} It, when Intl knows it, else America/New_York.
 */
function businessTimeZone(zone) {
  const value = text(zone, 64);
  if (!value) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", {timeZone: value});
    return value;
  } catch (_) {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * @param {number} ms An instant.
 * @param {string} zone A valid zone.
 * @return {number} Local time minus UTC, in ms.
 */
function zoneOffsetMs(ms, zone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(ms));
  const pick = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"),
      pick("hour"), pick("minute"), pick("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * @param {number} ms An instant.
 * @param {string} zone A zone.
 * @return {string} The local date there, "YYYY-MM-DD".
 */
function dateKeyIn(ms, zone) {
  const local = new Date(ms + zoneOffsetMs(ms, businessTimeZone(zone)));
  return local.toISOString().slice(0, 10);
}

/**
 * @param {*} key A typed date.
 * @return {boolean} Whether it is a real calendar date "YYYY-MM-DD".
 */
function dateKeyValid(key) {
  if (!isText(key) || !DATE_KEY.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d;
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @param {number} days Days to add (may be negative).
 * @return {string} The other date.
 */
function addDays(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @return {string} Its weekday, "mon".."sun".
 */
function weekdayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  // getUTCDay: 0 = Sunday.
  return WEEK_DAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
}

/**
 * The first instant of a local date in a zone (DST-safe).
 *
 * @param {string} key "YYYY-MM-DD".
 * @param {string} zone A zone.
 * @return {number} Epoch ms.
 */
function startOfDayMs(key, zone) {
  const tz = businessTimeZone(zone);
  const [y, m, d] = key.split("-").map(Number);
  const midnight = Date.UTC(y, m - 1, d);
  let start = midnight - zoneOffsetMs(midnight, tz);
  start = midnight - zoneOffsetMs(start, tz);
  return start;
}

/**
 * A date a customer picks: today .. today + 60 in the business's zone.
 *
 * @param {*} key The date.
 * @param {number} nowMs Now.
 * @param {string} zone The business's zone.
 * @return {boolean} Whether it may be chosen.
 */
function pickableDate(key, nowMs, zone) {
  if (!dateKeyValid(key)) return false;
  const today = dateKeyIn(nowMs, zone);
  return key >= today && key <= addDays(today, LIMIT.PLANNED_DAYS_AHEAD);
}

// ---------------------------------------------------------------------------
// Business settings.
// ---------------------------------------------------------------------------

/**
 * A request link slug from a business name: lower case, accents dropped,
 * anything else a dash, 3..40 characters.
 *
 * @param {*} name The business's name.
 * @return {string} A slug that passes slugValid.
 */
function slugFromName(name) {
  let slug = text(name, 120).normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      .slice(0, 40).replace(/-+$/g, "");
  if (slug.length < 3) slug = `${slug || "shop"}-ship`.replace(/^-/, "");
  return slug;
}

/**
 * @param {*} slug A typed slug.
 * @return {boolean} `[a-z0-9-]{3,40}`, no dash at either end, no "--".
 */
function slugValid(slug) {
  return isText(slug) && SLUG_PATTERN.test(slug) && !slug.includes("--");
}

/**
 * A request code as the counter types or scans it (docs/AIR_PACKAGES.md
 * §4.10): "r k7m4p", "RK7M4P", "R-K7M4P" all mean "R-K7M4P", and "RK7M4"
 * means "R-RK7M4" (R is a code letter too). "" when
 * what was typed is not five code characters.
 *
 * @param {*} raw What was typed or scanned.
 * @return {string} "R-XXXXX" or "".
 */
function normalizeRequestCode(raw) {
  // "R" is also a code letter: drop the prefix only when six characters
  // were typed, so "RK7M4" (a code that starts with R, typed without its
  // prefix) stays itself.
  const typed = String(raw ?? "").toUpperCase().replace(/[\s-]+/g, "");
  const body = typed.length === 6 && typed.startsWith("R") ?
    typed.slice(1) : typed;
  return /^[A-Z0-9]{5}$/.test(body) ? `R-${body}` : "";
}

/**
 * @param {string} base A valid slug.
 * @param {number} attempt 0 for the slug itself, then 2, 3, ...
 * @return {string} "base", "base-2", ... still within 40 characters.
 */
function slugCandidate(base, attempt) {
  if (!attempt) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, 40 - suffix.length).replace(/-+$/, "")}${suffix}`;
}

/**
 * One location's week of opening hours.
 *
 * @param {*} raw {mon..sun: {open, from, to}}.
 * @return {{week: ?object, ok: boolean}} The cleaned week (every day
 *   present), or ok false when a day is malformed.
 */
function cleanWeek(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const week = {};
  for (const day of WEEK_DAYS) {
    const value = input[day] && typeof input[day] === "object" ?
      input[day] : {open: false};
    if (value.open !== true) {
      week[day] = {open: false, from: "", to: ""};
      continue;
    }
    const from = text(value.from, 5);
    const to = text(value.to, 5);
    if (!TIME_OF_DAY.test(from) || !TIME_OF_DAY.test(to) || from >= to) {
      return {week: null, ok: false};
    }
    week[day] = {open: true, from, to};
  }
  return {week, ok: true};
}

/**
 * @param {object|null} week A cleaned week.
 * @return {boolean} Whether it is open at least one day.
 */
function weekHasHours(week) {
  return Boolean(week) && WEEK_DAYS.some((day) => week[day]?.open === true);
}

/**
 * Validates the owner's request settings.
 *
 * @param {object} input The callable's data.
 * @param {object} ctx {locationIds: string[]} the business's drop-off ids.
 * @return {{settings: object, slug: string, errors: string[]}} What to
 *   store, the slug asked for ("" = keep / assign), and every problem.
 */
function validateRequestSettings(input, ctx = {}) {
  const errors = [];
  const data = input && typeof input === "object" ? input : {};
  const known = new Set(Array.isArray(ctx.locationIds) ? ctx.locationIds : []);
  const openingHours = {};
  const rawHours = data.openingHours && typeof data.openingHours === "object" ?
    data.openingHours : {};
  for (const [locationId, rawWeek] of Object.entries(rawHours)) {
    if (!known.has(locationId)) {
      if (!errors.includes("location_unknown")) errors.push("location_unknown");
      continue;
    }
    const {week, ok} = cleanWeek(rawWeek);
    if (!ok) {
      if (!errors.includes("hours_invalid")) errors.push("hours_invalid");
      continue;
    }
    openingHours[locationId] = week;
  }
  const pickupInput = data.pickup && typeof data.pickup === "object" ?
    data.pickup : {};
  const areasRaw = String(pickupInput.areas ?? "").trim();
  if (areasRaw.length > LIMIT.AREAS) errors.push("text_too_long");
  const pickup = {
    enabled: pickupInput.enabled === true,
    areas: areasRaw.slice(0, LIMIT.AREAS),
  };
  if (pickup.enabled && !pickup.areas) errors.push("pickup_areas_required");
  const slug = data.requestSlug === undefined || data.requestSlug === null ?
    "" : String(data.requestSlug).trim().toLowerCase();
  if (slug && !slugValid(slug)) errors.push("slug_invalid");
  // "Bargaining" (docs/ASK_DISCOUNT.md): saved when sent, else what the
  // business already had (an older page never sends it).
  let bargain = null;
  if (data.bargain !== undefined && data.bargain !== null) {
    const checked = packageBargain.validateBargainSetting(data.bargain);
    if (checked.error) errors.push(checked.error);
    else bargain = checked.setting;
  } else if (ctx.bargain && typeof ctx.bargain === "object") {
    bargain = packageBargain.bargainSettingsOf(ctx.bargain);
  }
  return {
    settings: {
      acceptRequests: data.acceptRequests === true,
      ...(bargain ? {bargain} : {}),
      openingHours,
      pickup,
      cardBarrelBooking: data.cardBarrelBooking === true,
      timeZone: businessTimeZone(data.timeZone),
    },
    slug,
    errors,
  };
}

/**
 * The stored settings, read defensively.
 *
 * @param {object} business The business document.
 * @return {object} {acceptRequests, openingHours, pickup, cardBarrelBooking,
 *   timeZone}.
 */
function requestSettingsOf(business) {
  const raw = business?.packageRequestSettings &&
    typeof business.packageRequestSettings === "object" ?
    business.packageRequestSettings : {};
  const openingHours = {};
  if (raw.openingHours && typeof raw.openingHours === "object") {
    for (const [id, week] of Object.entries(raw.openingHours)) {
      const cleaned = cleanWeek(week);
      if (cleaned.ok) openingHours[id] = cleaned.week;
    }
  }
  return {
    acceptRequests: raw.acceptRequests === true,
    openingHours,
    pickup: {
      enabled: raw.pickup?.enabled === true,
      areas: text(raw.pickup?.areas, LIMIT.AREAS),
    },
    cardBarrelBooking: raw.cardBarrelBooking === true,
    timeZone: businessTimeZone(raw.timeZone),
    // A business that never set it: {on: true, maxPercent: 10}.
    bargain: packageBargain.bargainSettingsOf(raw.bargain),
  };
}

const US_STATE_CODES = Object.freeze({alabama: "AL", alaska: "AK",
  arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", "district of columbia": "DC",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL",
  indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA",
  maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI",
  minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT",
  nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC",
  "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY"});

/**
 * Where a business is, for the customer's comparison list: its city and its
 * 2-letter state, never a street (people should understand where "Dala
 * Shipping" is once businesses join from Atlanta or Dallas). The main
 * drop-off location's own structured `city` / `state` when it has them, else
 * the business document's `city` / `state` (its headquarters).
 *
 * @param {object} business The business document.
 * @param {object} [location] The main drop-off location {city, state}.
 * @return {{city: string, state: string}} Empty strings when unknown.
 */
function areaOf(business, location = null) {
  const stateCode = (value) => {
    const raw = text(value, 40);
    if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
    return US_STATE_CODES[raw.toLowerCase()] || "";
  };
  const own = location && typeof location === "object" ? location : {};
  const ownCity = text(own.city, 80);
  if (ownCity) return {city: ownCity, state: stateCode(own.state)};
  return {city: text(business?.city, 80), state: stateCode(business?.state)};
}

/**
 * The drop-off locations a customer may choose: those with opening hours.
 *
 * @param {object[]} locations {id, label, address} of the business.
 * @param {object} settings requestSettingsOf(business).
 * @return {object[]} {id, label, address, hours}.
 */
function bringInLocations(locations, settings) {
  return (Array.isArray(locations) ? locations : [])
      .filter((loc) => loc && weekHasHours(settings.openingHours[loc.id]))
      .map((loc) => ({
        id: text(loc.id, 120),
        label: text(loc.label, 120),
        address: text(loc.address, 300),
        hours: settings.openingHours[loc.id],
      }));
}

/**
 * One business x destination as the customer form lists it.
 *
 * @param {object} args {businessId, business, destinationId, destination,
 *   locations, hideBarrelPrice}. `hideBarrelPrice`: the barrel price is
 *   left out of what the customer sees before sending
 *   (docs/HIDE_BARREL_PRICES.md); `takesBarrels` still says the business
 *   takes barrels. A submission is priced from an option that has it.
 * @return {object|null} The option, or null when this pair is not offered.
 */
function requestOption({businessId, business, destinationId, destination,
  locations, priceListDoc = null, planned = [], nowMs = 0,
  allowCarsOnly = false, hideBarrelPrice = false}) {
  if (!business || text(business.status, 40) !== "approved") return null;
  const settings = requestSettingsOf(business);
  const regular = settings.acceptRequests && text(business.requestSlug, 40) &&
    destination && destination.isActive === true;
  const spots = bringInLocations(locations, settings);
  const bringIn = {available: spots.length > 0, locations: spots};
  const collect = {available: settings.pickup.enabled,
    areas: settings.pickup.enabled ? settings.pickup.areas : ""};
  if (!regular || (!bringIn.available && !collect.available)) {
    // A business that takes cars but never set up "Send a package" (or has
    // no hand-off for packages) is offered for cars only
    // (docs/ONE_DOOR.md section 9).
    return allowCarsOnly ? carsOnlyOption({businessId, business,
      destinationId, destination, locations, spots, settings, priceListDoc,
      planned, nowMs}) : null;
  }
  const price = Number(destination.barrelShippingPrice || 0);
  const option = {
    businessId,
    businessName: text(business.name, 120) || businessId,
    // The number for this country (docs/BUSINESS_NUMBERS.md).
    businessPhone: text(phoneForCountry(business, {id: destinationId,
      name: destination?.name, code: destination?.code}), 40),
    profileImageUrl: text(business.profileImageUrl, 1000),
    slug: text(business.requestSlug, 40),
    country: {id: destinationId,
      name: text(destination.name, 120) || destinationId},
    barrelPriceCents: Number.isFinite(price) && price > 0 ?
      Math.round(price * 100) : null,
    cardBarrelBooking: settings.cardBarrelBooking,
    area: areaOf(business, (Array.isArray(locations) ? locations : [])[0]),
    // Whether this business takes cars to this country (car_offer.js): the
    // form offers "Car" as a thing to send only where it is true.
    takesCars: carOffer.takesCars(business, destination),
    bringIn,
    collect,
    timeZone: settings.timeZone,
    ...comparisonFields({business, destinationId, destination,
      priceListDoc, planned, nowMs, zone: settings.timeZone}),
  };
  // Sea is offered unless the business only flies: it has a sea price list
  // or a barrel price, or it has never said it ships by air (owner
  // 2026-12-12: an air-only business showed under Sea).
  option.shipsBySea = shipsBySeaOf(option);
  // Both are read from the price, so the price goes last.
  option.takesBarrels = option.barrelPriceCents !== null;
  if (hideBarrelPrice === true) option.barrelPriceCents = null;
  return option;
}

/**
 * The row of a business that takes cars to a country but does not take
 * package requests: `takesCars: true`, `carsOnly: true`. It is offered only
 * for a basket with a car, and takes the car alone (a piece that is not a
 * car is refused `packages_not_offered`). The hand-off is bring-in at its
 * main address with the opening hours it saved, or, with none,
 * `handoffToArrange: true`: the request has no day or time and the business
 * contacts the customer.
 *
 * @param {object} args {businessId, business, destinationId, destination,
 *   locations, spots (bringInLocations), settings, priceListDoc, planned,
 *   nowMs}.
 * @return {object|null} The option, or null when the business does not take
 *   cars there.
 */
function carsOnlyOption({businessId, business, destinationId, destination,
  locations, spots, settings, priceListDoc, planned, nowMs}) {
  if (!destination || !carOffer.takesCars(business, destination)) return null;
  const main = (Array.isArray(locations) ? locations : [])[0];
  const mainLocation = main ? {id: text(main.id, 120),
    label: text(main.label, 120), address: text(main.address, 300)} : null;
  const arrange = spots.length === 0;
  return {
    businessId,
    businessName: text(business.name, 120) || businessId,
    // The number for this country (docs/BUSINESS_NUMBERS.md).
    businessPhone: text(phoneForCountry(business, {id: destinationId,
      name: destination?.name, code: destination?.code}), 40),
    profileImageUrl: text(business.profileImageUrl, 1000),
    // The form link name, when the business has one; never made up here (a
    // read must not write): without one the request is reached by its token.
    slug: text(business.requestSlug, 40),
    country: {id: destinationId,
      name: text(destination.name, 120) || destinationId},
    barrelPriceCents: null,
    takesBarrels: false,
    cardBarrelBooking: false,
    area: areaOf(business, main),
    takesCars: true,
    carsOnly: true,
    handoffToArrange: arrange,
    bringIn: {available: true, locations: spots, mainLocation},
    collect: {available: false, areas: ""},
    timeZone: settings.timeZone,
    ...comparisonFields({business, destinationId, destination,
      priceListDoc, planned, nowMs, zone: settings.timeZone}),
    // Cars go by sea (a car never rides on a flight).
    shipsBySea: true,
    shipsByAir: false,
  };
}

/**
 * Whether a comparison option can carry by sea.
 *
 * @param {object} option {routes, barrelPriceCents, shipsByAir}.
 * @return {boolean} False only for a business that ships by air alone.
 */
function shipsBySeaOf(option) {
  if (option?.routes?.sea) return true;
  if (Number.isInteger(option?.barrelPriceCents)) return true;
  return option?.shipsByAir !== true;
}

/**
 * Whether the business says it flies to a country. `shipsByAir` alone means
 * every country it has on; `airCountryIds` keeps it to those (owner
 * 2026-12-21: Keren flies to Guinea, not to Cote d'Ivoire).
 *
 * @param {object} business The business document.
 * @param {string} destinationId Its destination country's id.
 * @return {boolean}
 */
function fliesTo(business, destinationId) {
  if (business?.shipsByAir !== true) return false;
  const only = business.airCountryIds;
  return !Array.isArray(only) || only.includes(destinationId);
}

const LEGACY_DAY = Object.freeze({monday: "mon", tuesday: "tue",
  wednesday: "wed", thursday: "thu", friday: "fri", saturday: "sat",
  sunday: "sun"});

/**
 * What the comparison list shows for a business on one destination
 * (docs/PACKAGE_PRICE_LIST.md §4): its prices by Sea and Air, the next
 * departure of each, rating, cover and how it prices pickups.
 *
 * @param {object} args {business, destinationId, destination,
 *   priceListDoc, planned: [{mode, countryId, dateKey, departed}], nowMs,
 *   zone}.
 * @return {object} The added option fields.
 */
function comparisonFields({business, destinationId, destination,
  priceListDoc, planned, nowMs, zone}) {
  const routes = {};
  const departures = {};
  const todayKey = nowMs ? dateKeyIn(nowMs, zone) : "";
  for (const mode of SHIP_MODES) {
    const route = priceList.routeOf(priceListDoc, destinationId, mode);
    // A kilo route says so (`unit: "kg"`, docs/SHIPPING_SIMPLE_HOME.md K1):
    // its rates, included weights and the weights a customer types are
    // kilos. A pounds route has no `unit` key.
    routes[mode] = route ? {items: route.items || [],
      perLbCents: route.perLbCents || {},
      boxPricesCents: route.boxPricesCents || {},
      ...(priceList.unitOf(route) === "kg" ? {unit: "kg"} : {})} : null;
    // The route's own schedule, else the days the business set for freight
    // on that destination before price lists existed.
    const legacy = (Array.isArray(destination?.[mode === "air" ?
      "freightAirDepartureDays" : "freightSeaDepartureDays"]) ?
      destination[mode === "air" ? "freightAirDepartureDays" :
        "freightSeaDepartureDays"] : [])
        .map((day) => LEGACY_DAY[String(day).toLowerCase()])
        .filter(Boolean);
    const schedule = route?.departure || (legacy.length ?
      {weekdays: priceList.WEEK_DAYS.filter((d) => legacy.includes(d)),
        everyWeeks: 1, anchorDate: ""} : null);
    departures[mode] = todayKey ? priceList.nextDeparture({
      departure: schedule,
      planned: (Array.isArray(planned) ? planned : []).filter((p) =>
        p && p.mode === mode && p.countryId === destinationId),
      todayKey,
    }) : {dateKey: "", source: "none", approximate: false};
  }
  const count = Number(business?.reviewCount || 0);
  const sum = Number(business?.reviewRatingSum || 0);
  const pickup = resolveServicePickup(business?.pickupPlan, "packages");
  const cents = (dollars) => Number.isFinite(Number(dollars)) ?
    Math.round(Number(dollars) * 100) : 0;
  return {
    routes,
    departures,
    shipsByAir: fliesTo(business, destinationId) || routes.air !== null,
    rating: count > 0 && sum > 0 ? Math.round((sum / count) * 10) / 10 : null,
    reviewCount: count > 0 ? count : 0,
    coversLoss: business?.freightCoverageEnabled === true,
    pickupPricing: pickup ? {
      mode: String(pickup.mode || ""),
      flatFeeCents: cents(pickup.flatFee),
      baseFeeCents: cents(pickup.baseFee),
      perMileCents: cents(pickup.perMileFee),
      minimumFeeCents: cents(pickup.minimumFee),
      maxPickupMiles: Number(pickup.maxPickupMiles || 0) || 0,
      boroughPricesCents: Object.fromEntries(Object.entries(
          pickup.boroughPrices || {}).map(([k, v]) => [k, cents(v)])),
    } : null,
  };
}

// ---------------------------------------------------------------------------
// The customer's submission.
// ---------------------------------------------------------------------------

/**
 * @param {*} path A photo path a client sent.
 * @param {string} businessId The business.
 * @param {string} uid The caller.
 * @return {boolean} Whether it is one of the caller's uploads for it.
 */
function photoPathValid(path, businessId, uid) {
  if (!isText(path) || !businessId || !uid) return false;
  const parts = path.split("/");
  return parts.length === 4 && parts[0] === PHOTO_ROOT &&
    parts[1] === businessId && parts[2] === uid && PHOTO_FILE.test(parts[3]);
}

/**
 * @param {object} meta {contentType, size} of a stored file.
 * @return {boolean} Whether it may be attached.
 */
function photoMetadataValid(meta) {
  return PHOTO_CONTENT_TYPES.includes(text(meta?.contentType, 60)) &&
    Number(meta?.size) > 0 && Number(meta?.size) < PHOTO_MAX_BYTES;
}

/**
 * @param {*} raw {l, w, h} inches, or nothing.
 * @return {{size: ?object, ok: boolean}}
 */
function cleanSize(raw) {
  if (raw === undefined || raw === null) return {size: null, ok: true};
  if (typeof raw !== "object") return {size: null, ok: false};
  const sides = ["l", "w", "h"].map((k) => raw[k]);
  if (sides.every((v) => v === undefined || v === null || v === "")) {
    return {size: null, ok: true};
  }
  const nums = sides.map(Number);
  if (nums.some((n) => !Number.isFinite(n) || n <= 0 || n > LIMIT.SIZE_IN)) {
    return {size: null, ok: false};
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {size: {l: round(nums[0]), w: round(nums[1]), h: round(nums[2])},
    ok: true};
}

/**
 * One car as stored (docs/ONE_DOOR.md §1).
 *
 * @param {*} raw {year, make, model, runs, vin?, transport?}.
 * @param {number} [nowMs] Now: the newest model year is next year's.
 * @return {{car: ?object, description: string}} The cleaned car and the
 *   "<year> <make> <model>" line, or a null car when any field is bad.
 */
function cleanCar(raw, nowMs = Date.now()) {
  const car = raw && typeof raw === "object" && !Array.isArray(raw) ?
    raw : null;
  const bad = {car: null, description: ""};
  if (!car) return bad;
  const yearNumber = typeof car.year === "string" &&
    /^\d{4}$/.test(car.year.trim()) ? Number(car.year) : car.year;
  const maxYear = new Date(Number(nowMs) || Date.now()).getUTCFullYear() + 1;
  if (!intIn(yearNumber, CAR_YEAR_MIN, maxYear)) return bad;
  const words = (value) => isText(value) ?
    value.trim().replace(/\s+/g, " ") : "";
  const make = words(car.make);
  const model = words(car.model);
  if (!make || make.length > LIMIT.CAR_TEXT || !model ||
      model.length > LIMIT.CAR_TEXT) {
    return bad;
  }
  if (typeof car.runs !== "boolean") return bad;
  let vin = "";
  if (car.vin !== undefined && car.vin !== null && car.vin !== "") {
    if (!isText(car.vin)) return bad;
    vin = car.vin.trim().toUpperCase();
    if (vin && !VIN_PATTERN.test(vin)) return bad;
  }
  let transport = "";
  if (car.transport !== undefined && car.transport !== null &&
      car.transport !== "") {
    if (!CAR_TRANSPORTS.includes(car.transport)) return bad;
    transport = car.transport;
  }
  return {
    car: {year: yearNumber, make, model, runs: car.runs,
      ...(vin ? {vin} : {}), ...(transport ? {transport} : {})},
    description: `${yearNumber} ${make} ${model}`,
  };
}

/**
 * What a customer page shows of a car piece (docs/ONE_DOOR.md §1).
 *
 * @param {*} car The stored `car` of a piece.
 * @return {object} {} or {car: {year, make, model, runs, vin, transport}}.
 */
function carView(car) {
  if (!car || typeof car !== "object") return {};
  return {car: {
    year: Number.isInteger(car.year) ? car.year : null,
    make: text(car.make, LIMIT.CAR_TEXT),
    model: text(car.model, LIMIT.CAR_TEXT),
    runs: car.runs === true,
    vin: text(car.vin, 17),
    transport: CAR_TRANSPORTS.includes(car.transport) ? car.transport : "",
  }};
}

/**
 * The pieces as stored, with the barrel price as their estimate.
 *
 * @param {*} raw The client's pieces.
 * @param {object} ctx {barrelPriceCents, businessId, uid, takesCars, nowMs}.
 * @return {{pieces: object[], errors: string[], photoPaths: string[]}}
 */
function cleanPieces(raw, ctx = {}) {
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const list = Array.isArray(raw) ? raw : [];
  if (list.length === 0) add("pieces_required");
  if (list.length > LIMIT.PIECES) add("too_many_pieces");
  const pieces = [];
  const photoPaths = [];
  const carCount = list.slice(0, LIMIT.PIECES).filter((item) =>
    item && typeof item === "object" && text(item.kind, 20) === "car").length;
  if (carCount > LIMIT.CARS) add("too_many_cars");
  if (carCount > 0 && ctx.takesCars !== true) add("car_not_offered");
  // A business that takes cars only takes nothing else.
  if (ctx.carsOnly === true && list.slice(0, LIMIT.PIECES).some((item) =>
    !(item && typeof item === "object" && text(item.kind, 20) === "car"))) {
    add("packages_not_offered");
  }
  list.slice(0, LIMIT.PIECES).forEach((item, index) => {
    const piece = item && typeof item === "object" ? item : {};
    if (text(piece.kind, 20) === "car") {
      // A car is always "ask me": no list price, no size, and nothing a
      // client sent about prices is read (docs/ONE_DOOR.md §1).
      const {car, description} = cleanCar(piece.car, ctx.nowMs);
      if (!car) add("car_invalid");
      const carPaths = Array.isArray(piece.photoPaths) ? piece.photoPaths : [];
      if (carPaths.length > LIMIT.PHOTOS_PER_PIECE) add("too_many_photos");
      const keptPaths = [];
      for (const path of carPaths.slice(0, LIMIT.PHOTOS_PER_PIECE)) {
        if (!photoPathValid(path, ctx.businessId, ctx.uid) ||
            photoPaths.includes(path)) {
          add("photo_invalid");
          continue;
        }
        keptPaths.push(path);
        photoPaths.push(path);
      }
      // A car needs a photo where the form can take one (CAR_PHOTO_CHANNELS):
      // a request for a car that did not exist rang three businesses
      // (owner, 2026-12-17). A bad path already said photo_invalid.
      if (ctx.carPhotoRequired === true && carPaths.length === 0) {
        add("car_photo_required");
      }
      pieces.push({
        id: `p${index + 1}`,
        kind: "car",
        description,
        sizeIn: null,
        photoPaths: keptPaths,
        estimateCents: null,
        ...(car ? {car} : {}),
      });
      return;
    }
    // A piece from the price list (docs/PACKAGE_PRICE_LIST.md): an item
    // with a quantity, or a category by the pound. It says what it is, so
    // it needs no description of its own.
    const fromList = Boolean(text(piece.priceItemId, 44) ||
      (text(piece.categoryId, 40) && piece.weightLb !== undefined &&
        piece.weightLb !== null && piece.weightLb !== ""));
    const kindRaw = text(piece.kind, 20);
    const kind = fromList && !PIECE_KINDS.includes(kindRaw) ? "other" :
      kindRaw;
    if (!PIECE_KINDS.includes(kind)) add("piece_kind_invalid");
    const descriptionRaw = String(piece.description ?? "").trim();
    if (descriptionRaw.length > LIMIT.DESCRIPTION) add("text_too_long");
    const priced = priceList.pricePiece(ctx.route || null,
        {...piece, kind}, {barrelPriceCents: ctx.barrelPriceCents,
          lang: ctx.lang});
    if (priced.error) add(priced.error);
    // Air: what is inside (docs/PACKAGE_INSIDE.md). Sea never asks; a sea
    // piece that sends it anyway keeps only its description.
    const insideRead = ctx.shipMode === "air" && !fromList &&
      kind !== "barrel" ? packageInside.cleanInside(piece.inside) :
      {inside: null, errors: []};
    insideRead.errors.forEach(add);
    const inside = insideRead.inside;
    const description = (descriptionRaw || priced.description ||
      packageInside.insideSummary(inside, ctx.lang))
        .slice(0, LIMIT.DESCRIPTION);
    if (kind !== "barrel" && !description && !fromList && !priced.error &&
        insideRead.errors.length === 0) {
      add("piece_description_required");
    }
    const {size, ok} = cleanSize(piece.sizeIn);
    if (!ok) add("size_invalid");
    const paths = Array.isArray(piece.photoPaths) ? piece.photoPaths : [];
    if (paths.length > LIMIT.PHOTOS_PER_PIECE) add("too_many_photos");
    const cleanPaths = [];
    for (const path of paths.slice(0, LIMIT.PHOTOS_PER_PIECE)) {
      if (!photoPathValid(path, ctx.businessId, ctx.uid) ||
          photoPaths.includes(path)) {
        add("photo_invalid");
        continue;
      }
      cleanPaths.push(path);
      photoPaths.push(path);
    }
    const preset = priceList.SIZE_PRESETS.find((p) =>
      p.id === text(piece.sizePreset, 20));
    // A box says its size, or its inches (which win). Bad input was already
    // refused by pricePiece (box_size_invalid / dims_invalid).
    const box = kind === "box" ? priceList.boxOfPiece(piece) :
      {boxSize: "", dimsIn: null, error: ""};
    pieces.push({
      id: `p${index + 1}`,
      kind: PIECE_KINDS.includes(kind) ? kind : "other",
      description,
      sizeIn: size,
      photoPaths: cleanPaths,
      estimateCents: Number.isInteger(priced.estimateCents) ?
        priced.estimateCents : null,
      // The list price, kept: a sent estimate overwrites estimateCents
      // (docs/PRICE_CLARITY.md).
      ...(Number.isInteger(priced.estimateCents) ?
        {listCents: priced.estimateCents} : {}),
      ...(box.boxSize ? {boxSize: box.boxSize, dimsIn: box.dimsIn} : {}),
      ...(inside ? {inside} : {}),
      ...(fromList || priced.price ? {
        price: priced.price,
        sizePreset: preset ? preset.id : "",
      } : {}),
    });
  });
  return {pieces, errors, photoPaths};
}

/**
 * @param {string} value "HH:MM".
 * @return {number} Minutes after midnight, NaN when not a time.
 */
function minutesOf(value) {
  const match = TIME_OF_DAY.exec(String(value || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

/**
 * A drop-off / pickup window: 30 minutes to 2 hours, inside the hours of
 * that day (docs/PACKAGE_PRICE_LIST.md decision 6).
 *
 * @param {*} raw {from, to} or "HH:MM-HH:MM".
 * @param {{from: string, to: string}} day The day's open hours.
 * @return {?{from: string, to: string}} The window, or null when invalid.
 */
function cleanWindow(raw, day) {
  let from = "";
  let to = "";
  if (typeof raw === "string") {
    [from, to] = raw.split("-").map((part) => part.trim());
  } else if (raw && typeof raw === "object") {
    from = text(raw.from, 5);
    to = text(raw.to, 5);
  }
  const a = minutesOf(from);
  const b = minutesOf(to);
  const open = minutesOf(day?.from);
  const close = minutesOf(day?.to);
  if (![a, b, open, close].every(Number.isFinite)) return null;
  if (b - a < WINDOW_MIN_MINUTES || b - a > WINDOW_MAX_MINUTES) return null;
  if (a < open || b > close) return null;
  return {from, to};
}

/**
 * The customer picks a new drop-off day and window from the /e/ page
 * (docs/PACKAGE_PRICE_LIST.md decision 6, "Still coming?").
 *
 * @param {object} request The stored request.
 * @param {object} input {plannedDate, plannedWindow}.
 * @param {object} ctx {hours: the location's week, nowMs}.
 * @return {{code: string, patch: ?object}} A refusal code, or the fields.
 */
function rescheduleDecision(request, input, ctx) {
  if (!isOpenStatus(request?.status)) {
    return {code: "request_closed", patch: null};
  }
  if (request.handoff !== HANDOFF.BRING_IN) {
    return {code: "handoff_invalid", patch: null};
  }
  const data = input && typeof input === "object" ? input : {};
  const plannedDate = text(data.plannedDate, 10);
  const zone = businessTimeZone(request.timeZone);
  if (!pickableDate(plannedDate, ctx.nowMs, zone)) {
    return {code: "planned_date_invalid", patch: null};
  }
  const day = ctx.hours?.[weekdayOf(plannedDate)];
  if (!day || day.open !== true) {
    return {code: "planned_day_closed", patch: null};
  }
  const plannedWindow = cleanWindow(data.plannedWindow, day);
  if (!plannedWindow) return {code: "window_invalid", patch: null};
  const reminders = {...(request.reminders || {})};
  delete reminders.dropoffTodayAt;
  delete reminders.stillComingAt;
  delete reminders.dropoff3dAt;
  // When this day and window were chosen: a reminder whose moment has
  // already passed by then is never sent (nextTimer).
  return {code: "", patch: {plannedDate, plannedWindow, reminders,
    plannedSetAtMs: Number(ctx.nowMs) || 0}};
}

/**
 * @param {object[]} pieces Stored pieces.
 * @return {{pieceCount: number, barrelPieces: number, packagePieces: number,
 *   carPieces: number}} Every piece is a barrel, a car or a package.
 */
function pieceCounts(pieces) {
  const list = Array.isArray(pieces) ? pieces : [];
  const barrels = list.filter((p) => p?.kind === "barrel").length;
  const cars = list.filter((p) => p?.kind === "car").length;
  return {pieceCount: list.length, barrelPieces: barrels,
    packagePieces: list.length - barrels - cars, carPieces: cars};
}

/**
 * The day and place of the hand-off: a bring-in location, day and window, or
 * a pickup address, day, window and note. Shared by a request's submission
 * and by the day and time a customer picks after choosing a business of an
 * ask (docs/ASK_BUSINESSES.md §4).
 *
 * @param {object} input {locationId, plannedDate, plannedWindow} for a
 *   bring-in, {pickup: {address, date, window, note}} for a collect.
 * @param {object} ctx {option (a requestOption), handoff, nowMs}.
 * @return {{errors: string[], location: ?object, plannedDate: string,
 *   plannedWindow: ?object, pickup: ?object}} The refusal codes and what
 *   was understood.
 */
function cleanWhen(input, {option, handoff, nowMs}) {
  const zone = option.timeZone;
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  let location = null;
  let plannedDate = "";
  let plannedWindow = null;
  let pickup = null;
  if (handoff === HANDOFF.BRING_IN && option.handoffToArrange === true) {
    // A business with no opening hours of its own: no day, no time; it
    // contacts the customer to arrange the hand-over.
    const main = option.bringIn.mainLocation;
    return {errors, plannedDate, plannedWindow, pickup, toArrange: true,
      location: main && main.id ? {id: main.id, label: main.label,
        address: main.address, hours: {}} : null};
  }
  if (handoff === HANDOFF.BRING_IN) {
    const spots = option.bringIn.locations;
    const wanted = text(input.locationId, 120);
    location = wanted ? spots.find((spot) => spot.id === wanted) :
      (spots.length === 1 ? spots[0] : null);
    if (!location) add("location_invalid");
    plannedDate = text(input.plannedDate, 10);
    if (!pickableDate(plannedDate, nowMs, zone)) {
      add("planned_date_invalid");
    } else if (location && location.hours[weekdayOf(plannedDate)]?.open !==
        true) {
      add("planned_day_closed");
    } else if (location && input.plannedWindow !== undefined &&
        input.plannedWindow !== null && input.plannedWindow !== "") {
      plannedWindow = cleanWindow(input.plannedWindow,
          location.hours[weekdayOf(plannedDate)]);
      if (!plannedWindow) add("window_invalid");
    }
  } else if (handoff === HANDOFF.COLLECT) {
    const raw = input.pickup && typeof input.pickup === "object" ?
      input.pickup : {};
    const address = String(raw.address ?? "").trim();
    const note = String(raw.note ?? "").trim();
    if (!address) add("pickup_address_required");
    if (address.length > LIMIT.ADDRESS || note.length > LIMIT.NOTE) {
      add("text_too_long");
    }
    const date = text(raw.date, 10);
    if (!pickableDate(date, nowMs, zone)) add("pickup_date_invalid");
    let window = text(raw.window, 20);
    if (!PICKUP_WINDOWS.includes(window)) {
      // A 2-hour window ("14:00-16:00") from newer clients.
      const timed = cleanWindow(window, PICKUP_DAY);
      if (timed) window = `${timed.from}-${timed.to}`;
      else add("pickup_window_invalid");
    }
    pickup = {address: address.slice(0, LIMIT.ADDRESS), date, window,
      note: note.slice(0, LIMIT.NOTE)};
  }
  return {errors, location, plannedDate, plannedWindow, pickup};
}

/**
 * What validateSubmission checks of the hand-off when the day and time are
 * left for later (an ask): a pickup address, nothing else.
 *
 * @param {object} input The submission.
 * @param {string} handoff The hand-off.
 * @return {{errors: string[], location: null, plannedDate: string,
 *   plannedWindow: null, pickup: ?object}} Shaped like cleanWhen's answer.
 */
function deferredWhen(input, handoff) {
  const errors = [];
  let pickup = null;
  if (handoff === HANDOFF.COLLECT) {
    const raw = input.pickup && typeof input.pickup === "object" ?
      input.pickup : {};
    const address = String(raw.address ?? "").trim();
    if (!address) errors.push("pickup_address_required");
    if (address.length > LIMIT.ADDRESS) errors.push("text_too_long");
    pickup = {address: address.slice(0, LIMIT.ADDRESS), date: "", window: "",
      note: ""};
  }
  return {errors, location: null, plannedDate: "", plannedWindow: null,
    pickup};
}

/**
 * Validates a customer's submission against the business's offer.
 *
 * @param {object} input The callable's data.
 * @param {object} ctx {option (requestOption or null), businessId, uid,
 *   nowMs, business (doc or null), deferWhen (an ask: no day or time yet)}.
 * @return {{precondition: string, errors: string[], record: ?object,
 *   photoPaths: string[]}} `precondition`: a failed-precondition code (the
 *   offer itself is not there), else `errors` (invalid-argument codes).
 */
function validateSubmission(input, ctx) {
  const data = input && typeof input === "object" ? input : {};
  const business = ctx.business;
  if (!business || text(business.status, 40) !== "approved") {
    return {precondition: "business_unavailable", errors: [], record: null,
      photoPaths: []};
  }
  const option = ctx.option;
  // A business that takes cars only is not switched on for requests.
  if (!requestSettingsOf(business).acceptRequests &&
      !(option && option.carsOnly === true)) {
    return {precondition: "requests_off", errors: [], record: null,
      photoPaths: []};
  }
  if (!option) {
    return {precondition: "destination_unavailable", errors: [],
      record: null, photoPaths: []};
  }
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const handoff = text(data.handoff, 20);
  if (!HANDOFFS.includes(handoff)) add("handoff_invalid");
  // Sea or Air, chosen by the customer (docs/PACKAGE_PRICE_LIST.md); an
  // older client sends none: sea, and staff may change it at Received.
  const modeRaw = text(data.shipMode, 10).toLowerCase();
  if (modeRaw && !SHIP_MODES.includes(modeRaw)) add("ship_mode_invalid");
  const shipMode = modeRaw === "air" ? "air" : "sea";
  if (shipMode === "air" && option.shipsByAir === false) {
    return {precondition: "air_unavailable", errors: [], record: null,
      photoPaths: []};
  }
  const channelRaw = text(data.channel, 20);
  if (channelRaw && !CHANNELS.includes(channelRaw)) add("channel_invalid");
  if (handoff === HANDOFF.BRING_IN && !option.bringIn.available) {
    return {precondition: "bring_in_unavailable", errors: [], record: null,
      photoPaths: []};
  }
  if (handoff === HANDOFF.COLLECT && !option.collect.available) {
    return {precondition: "collect_unavailable", errors: [], record: null,
      photoPaths: []};
  }
  // An ask (docs/ASK_BUSINESSES.md §4) asks for the price first: the day,
  // the time and the place come after the customer chooses a business, so
  // only the pickup address is checked here.
  const when = ctx.deferWhen === true ?
    deferredWhen(data, handoff) :
    cleanWhen(data, {option, handoff, nowMs: ctx.nowMs});
  when.errors.forEach(add);
  const {location, plannedDate, plannedWindow, pickup} = when;
  const toArrange = when.toArrange === true;
  const zone = option.timeZone;
  const person = (raw, role) => {
    const value = raw && typeof raw === "object" ? raw : {};
    const name = String(value.name ?? "").trim();
    if (!name) add(`${role}_name_required`);
    if (name.length > LIMIT.NAME) add("text_too_long");
    // A receiver's local number typed after a "+" ("+623567481" in Guinea)
    // gets the destination's code back (phone_missing_code.js).
    const phone = e164(role === "receiver" ?
      withMissingCode(value.phoneE164, destinationIso(option.country)) :
      value.phoneE164);
    if (!phone) add(`${role}_phone_invalid`);
    return {name: name.slice(0, LIMIT.NAME), phoneE164: phone};
  };
  const sender = person(data.sender, "sender");
  const receiver = person(data.receiver, "receiver");
  const {pieces, errors: pieceErrors, photoPaths} = cleanPieces(data.pieces, {
    barrelPriceCents: option.barrelPriceCents,
    route: priceList.routeOf(ctx.priceListDoc || null, option.country.id,
        shipMode),
    businessId: ctx.businessId,
    uid: ctx.uid,
    lang: text(data.language, 5),
    shipMode,
    takesCars: option.takesCars === true,
    carsOnly: option.carsOnly === true,
    // Waived for "ask again": that request's pieces were accepted when it was
    // first sent, and its page has nowhere to add a photo.
    carPhotoRequired: CAR_PHOTO_CHANNELS.includes(channelRaw) &&
      ctx.carPhotoWaived !== true,
    nowMs: ctx.nowMs,
  });
  pieceErrors.forEach(add);
  const language = text(data.language, 5);
  if (!LANGUAGES.includes(language)) add("language_invalid");
  const neededBy = arriveBy.cleanNeededBy(data.neededBy, ctx.nowMs);
  const idempotencyKey = text(data.idempotencyKey, 80);
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) add("idempotency_key_invalid");
  if (errors.length > 0) {
    return {precondition: "", errors, record: null, photoPaths: []};
  }
  return {
    precondition: "",
    errors,
    photoPaths,
    record: {
      businessId: ctx.businessId,
      businessName: option.businessName,
      handoff,
      locationId: location ? location.id : "",
      location: location ?
        {id: location.id, label: location.label, address: location.address} :
        null,
      plannedDate,
      plannedWindow,
      pickup,
      ...(toArrange ? {handoffToArrange: true} : {}),
      // Sent to a business that takes cars only: its alerts also reach the
      // staff with the Transport section.
      ...(option.carsOnly === true ? {carsOnly: true} : {}),
      shipMode,
      // Where the customer found the business (decision 4) and what they
      // sent it from; "" for clients from before price lists.
      foundVia: channelRaw ? priceList.foundVia(data.foundVia) : "",
      channel: channelRaw,
      sender,
      receiver,
      destinationCountryId: option.country.id,
      destinationCountryName: option.country.name,
      pieces,
      ...pieceCounts(pieces),
      language,
      // What staff are told: French words win over an English screen.
      customerLanguage: requestCustomerLanguage(data),
      // "When do you need it?" (docs/ARRIVE_BY.md): optional, dropped when
      // wrong, never fails the request.
      ...(neededBy ? {neededBy} : {}),
      // The check before Send (docs/AI_REQUEST_CHECK.md §10.3): the
      // customer said "This photo is right" to a photo question.
      ...(data.photoChecked === PHOTO_KEPT ? {photoChecked: PHOTO_KEPT} : {}),
      // §10.8: lines the check moved to another picture by itself.
      ...(cleanAutoFixed(data.autoFixed).length > 0 ?
        {autoFixed: cleanAutoFixed(data.autoFixed)} : {}),
      idempotencyKey,
      timeZone: zone,
    },
  };
}

// ---------------------------------------------------------------------------
// Estimates.
// ---------------------------------------------------------------------------

/**
 * The automatic first estimate: only when every piece already has a price
 * (all barrels with the business's barrel price).
 *
 * @param {object[]} pieces Stored pieces.
 * @param {number} nowMs Now.
 * @return {object|null} Version 1, or null when a piece needs an estimate.
 */
function automaticEstimate(pieces, nowMs) {
  const list = Array.isArray(pieces) ? pieces : [];
  if (list.length === 0 ||
      list.some((p) => !Number.isInteger(p.estimateCents))) {
    return null;
  }
  const rows = list.map((p) => ({id: p.id, cents: p.estimateCents,
    listCents: p.estimateCents}));
  return {
    version: 1,
    totalCents: rows.reduce((sum, row) => sum + row.cents, 0),
    pieces: rows,
    pickupFeeCents: 0,
    pickupSchedule: null,
    note: "",
    sentByUid: "",
    sentByName: "",
    sentAtMs: nowMs,
    auto: true,
  };
}

/**
 * @param {object} request A stored request.
 * @return {number} The current estimate version, 0 when none.
 */
function estimateVersion(request) {
  const version = Number(request?.estimate?.version || 0);
  return Number.isInteger(version) && version > 0 ? version : 0;
}

/**
 * Validates a staff estimate.
 *
 * @param {object} input {pieces: [{id, cents}], pickupFeeCents?,
 *   pickupSchedule?, note?}.
 * @param {object} request The stored request.
 * @param {number} nowMs Now.
 * @return {{estimate: ?object, errors: string[]}} The new version's
 *   body (without version/sentBy), or every problem.
 */
function cleanEstimateInput(input, request, nowMs) {
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const data = input && typeof input === "object" ? input : {};
  const ids = new Set((request.pieces || []).map((p) => p.id));
  // docs/PRICE_CLARITY.md: one total for everything (shared equally behind
  // the scenes), a line is never $0 unless marked Free, and a quoted line
  // may carry the business's normal price (a list line's normal price is
  // its list price).
  const oneTotal = data.oneTotal === true && !data.perKg;
  // A price per kg (docs/PRICE_PER_KG.md): the weighed pieces and the
  // electronics are priced together; `pieces` prices only the others.
  let perKg = null;
  let perKgShares = new Map();
  if (data.perKg !== undefined && data.perKg !== null) {
    const refused = new Set((Array.isArray(data.pieces) ? data.pieces : [])
        .filter((row) => row?.declined === true).map((row) =>
          text(row.id, 10)));
    const cleaned = packagePerKg.cleanPerKg(data.perKg, request, refused);
    cleaned.errors.forEach(add);
    perKg = cleaned.perKg;
    if (perKg) {
      perKgShares = packagePerKg.sharesOf(perKg,
          perKg.tenths ?? packagePerKg.PER_KG.EXAMPLE_TENTHS);
    }
  }
  const given = new Map();
  for (const row of Array.isArray(data.pieces) ? data.pieces : []) {
    const id = text(row?.id, 10);
    if (!ids.has(id)) {
      add("estimate_piece_unknown");
      continue;
    }
    if (perKgShares.has(id)) continue;
    // "We cannot take this" (owner, 2026-12-18): the line has no price, is
    // left out of the total and the customer is told.
    if (row?.declined === true) {
      given.set(id, {cents: 0, free: false, normalCents: null,
        declined: true});
      continue;
    }
    const free = !oneTotal && row?.free === true;
    let normalCents = null;
    if (row?.normalCents !== undefined && row?.normalCents !== null) {
      if (!intIn(row.normalCents, 1, LIMIT.PIECE_CENTS)) {
        add("amount_invalid");
        continue;
      }
      normalCents = row.normalCents;
    }
    if (oneTotal) {
      given.set(id, {cents: 0, free: false, normalCents});
      continue;
    }
    if (!intIn(row?.cents, 0, LIMIT.PIECE_CENTS)) {
      add("amount_invalid");
      continue;
    }
    if (row.cents === 0 && !free) {
      add("piece_price_required");
      continue;
    }
    given.set(id, {cents: free ? 0 : row.cents, free, normalCents});
  }
  let shares = [];
  if (oneTotal) {
    if (!intIn(data.itemsCents, 1, LIMIT.PIECE_CENTS)) {
      add("total_required");
    } else {
      // The same pieces and the same total as the last estimate keep its
      // shares (packagePiecePrices' edit rule).
      const before = Array.isArray(request.estimate?.pieces) ?
        request.estimate.pieces.map((r) => ({id: r.id, priceCents: r.cents})) :
        null;
      // Only the pieces the business takes share the total.
      const taken = (request.pieces || []).map((p) => p.id)
          .filter((id) => given.get(id)?.declined !== true);
      const split = priceMode.packagePiecePrices(data.itemsCents, taken,
          before ? before.filter((r) => taken.includes(r.id)) : null);
      shares = (request.pieces || []).map((p) => {
        const at = taken.indexOf(p.id);
        return at < 0 ? 0 : (split[at] ?? 0);
      });
    }
  }
  const rows = [];
  (request.pieces || []).forEach((piece, index) => {
    if (perKgShares.has(piece.id)) {
      const byWeight = perKg.weighedIds.includes(piece.id);
      // Nobody knows the weight: no amount to prefill or to show.
      rows.push({id: piece.id, cents: byWeight && perKg.tenths === null ?
        null : perKgShares.get(piece.id), ...(byWeight ? {byWeight} : {})});
      return;
    }
    if (!given.has(piece.id)) {
      // Its price per kg was refused above: that is the problem to show.
      if (data.perKg && !perKg) return;
      add("estimate_piece_missing");
      return;
    }
    const line = given.get(piece.id);
    if (line.declined) {
      rows.push({id: piece.id, cents: 0, declined: true});
      return;
    }
    const listCents = estimateDisplay.listCentsOf(request, piece);
    if (line.normalCents !== null && listCents === null &&
        !oneTotal && line.normalCents < line.cents) {
      add("normal_price_below");
    }
    rows.push({
      id: piece.id,
      cents: oneTotal ? (shares[index] ?? 0) : line.cents,
      ...(line.free ? {free: true} : {}),
      ...(listCents !== null ? {listCents} :
        (line.normalCents !== null ? {normalCents: line.normalCents} : {})),
    });
  });
  const collect = request.handoff === HANDOFF.COLLECT;
  let pickupFeeCents = 0;
  if (data.pickupFeeCents !== undefined && data.pickupFeeCents !== null) {
    if (!collect || !intIn(data.pickupFeeCents, 0, LIMIT.PIECE_CENTS)) {
      add("pickup_fee_invalid");
    } else {
      pickupFeeCents = data.pickupFeeCents;
    }
  }
  let pickupSchedule = null;
  if (data.pickupSchedule !== undefined && data.pickupSchedule !== null) {
    const date = text(data.pickupSchedule?.date, 10);
    const window = text(data.pickupSchedule?.window, 20);
    if (!collect || !pickableDate(date, nowMs, request.timeZone) ||
        !PICKUP_WINDOWS.includes(window)) {
      add("pickup_schedule_invalid");
    } else {
      pickupSchedule = {date, window};
    }
  }
  const note = String(data.note ?? "").trim();
  if (note.length > LIMIT.NOTE) add("text_too_long");
  // Refusing every line is "Not for us", not a price.
  if (rows.length > 0 && rows.every((row) => row.declined === true)) {
    add("estimate_all_declined");
  }
  // After the customer agreed nothing is taken off by a new price: the
  // refused lines went off the request when they accepted, and a new one
  // would leave without their OK. Receiving the package is where an item
  // that did not come is taken off.
  if (request?.status === STATUS.CONFIRMED &&
      rows.some((row) => row.declined === true)) {
    add("decline_after_agreed");
  }
  // "Arrives in about" (docs/ARRIVE_BY.md): optional, so apps from before it
  // still send prices; a wrong value is refused with a clear message.
  const cleanedTransit = arriveBy.cleanTransit(data.transit);
  if (!cleanedTransit.ok) add("transit_invalid");
  const cleanedMeet = arriveBy.cleanCanMeet(data.canMeet);
  if (!cleanedMeet.ok) add("can_meet_invalid");
  if (errors.length > 0) return {estimate: null, errors};
  const body = {
    totalCents: rows.reduce((sum, row) =>
      sum + (perKgShares.get(row.id) ?? row.cents), 0) + pickupFeeCents,
    pieces: rows,
    ...(perKg ? {perKg} : {}),
    ...(oneTotal ? {oneTotal: true} : {}),
    pickupFeeCents,
    pickupSchedule,
    note,
    ...(cleanedTransit.transit ? {transit: cleanedTransit.transit} : {}),
    // The answer only means something when the customer gave a date.
    ...(cleanedTransit.transit && cleanedMeet.canMeet && request.neededBy ?
      {canMeet: cleanedMeet.canMeet} : {}),
  };
  // "Only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md): kept
  // only when the customer is really shown a saving.
  if (data.forAll === true &&
      estimateDisplay.estimateSavings(body).savedCents > 0) {
    body.forAll = true;
  }
  return {errors, estimate: body};
}

/**
 * @param {?object} estimate A stored estimate.
 * @return {string[]} The ids of the lines the business cannot take.
 */
function declinedPieceIds(estimate) {
  return (Array.isArray(estimate?.pieces) ? estimate.pieces : [])
      .filter((row) => row?.declined === true)
      .map((row) => text(row.id, 10));
}

/**
 * Whether a new price is a raise that needs a reason, and the reason to
 * keep with it. A total that is higher only because the business now takes
 * a line it had refused is not a raise.
 *
 * @param {object} request The stored request (its last estimate).
 * @param {object} body The new estimate body (cleanEstimateInput).
 * @param {object} input The callable data ({raise: {reason, text}}).
 * @param {object} [args] {required: a raise without a reason is refused
 *   (an ask to several businesses); hasContact: a check on the words}.
 * @return {{code: ?string, raise: ?object}} `raise` {fromCents, reason,
 *   text} to store on the estimate, null when the price did not go up.
 */
function raiseDecision(request, body, input, args = {}) {
  const before = Number(request?.estimate?.totalCents) || 0;
  const last = request?.estimate;
  if (!(before > 0)) return {code: null, raise: null};
  // A price per kg against one price: two different offers, not a raise.
  if (Boolean(last.perKg) !== Boolean(body?.perKg)) {
    return {code: null, raise: null};
  }
  if (packagePerKg.neverHigher(last, body)) return {code: null, raise: null};
  const wasDeclined = new Set(declinedPieceIds(request.estimate));
  const takesMore = (body.pieces || []).some((row) =>
    row.declined !== true && wasDeclined.has(row.id));
  if (takesMore) return {code: null, raise: null};
  const given = input?.raise && typeof input.raise === "object" ?
    input.raise : null;
  if (!given) {
    return args.required ? {code: "raise_reason_required", raise: null} :
      {code: null, raise: {fromCents: before, reason: "", text: ""}};
  }
  const reason = text(given.reason, 20);
  const words = String(given.text ?? "").trim();
  if (!RAISE_REASONS.includes(reason) || words.length > RAISE_TEXT_MAX ||
      (reason === "other" && !words)) {
    return {code: "raise_reason_invalid", raise: null};
  }
  if (typeof args.hasContact === "function" && args.hasContact(words)) {
    return {code: "ask_no_contact", raise: null};
  }
  return {code: null, raise: {fromCents: before, reason, text: words}};
}

/**
 * The raises of a request's price the customer is shown, oldest first.
 *
 * @param {object} request A stored request.
 * @return {object[]} [{fromCents, toCents, reason, text, atMs}], 5 at most.
 */
function raisesOf(request) {
  const history = Array.isArray(request?.estimateHistory) ?
    request.estimateHistory : [];
  // Per kg, the amounts are for an example weight: only a raise that shows
  // in them can be said in money.
  return history.filter((e) => e?.raise && Number(e.raise.fromCents) > 0 &&
    Boolean(e.perKg) === Boolean(request.estimate?.perKg) &&
    Number(e.totalCents) > Number(e.raise.fromCents))
      .map((e) => ({
        fromCents: Number(e.raise.fromCents),
        toCents: Number(e.totalCents) || 0,
        reason: RAISE_REASONS.includes(e.raise.reason) ? e.raise.reason : "",
        text: text(e.raise.text, RAISE_TEXT_MAX),
        atMs: Number(e.sentAtMs) || 0,
      })).slice(-5);
}

/**
 * What a request becomes once the customer accepts a price that leaves
 * lines out: the refused pieces go off the request (kept in
 * `removedPieces`, never thrown away) and the estimate keeps its rows, so
 * the customer page can still say what was not taken.
 *
 * @param {object} request The stored request.
 * @param {number} nowMs Now.
 * @return {?object} The fields to write ({pieces, the piece counts,
 *   removedPieces}); null when the estimate takes every piece.
 */
function takenPlan(request, nowMs) {
  const declined = new Set(declinedPieceIds(request?.estimate));
  const pieces = Array.isArray(request?.pieces) ? request.pieces : [];
  const gone = pieces.filter((p) => declined.has(text(p.id, 10)));
  if (gone.length === 0 || gone.length === pieces.length) return null;
  const kept = pieces.filter((p) => !declined.has(text(p.id, 10)));
  return {
    pieces: kept,
    ...pieceCounts(kept),
    removedPieces: [...(Array.isArray(request.removedPieces) ?
      request.removedPieces : []), ...gone.map((piece) => ({
      ...piece, removedAtMs: nowMs, removedBy: "business"}))].slice(-60),
  };
}

/**
 * The lines a business does not take, for the customer: from the estimate's
 * refused rows, named from the request's pieces (or the ones already taken
 * off after the customer accepted).
 *
 * @param {object} request A stored request.
 * @return {object[]} [{id, kind, description}].
 */
function declinedView(request) {
  const ids = declinedPieceIds(request?.estimate);
  if (ids.length === 0) return [];
  const known = [...(Array.isArray(request.pieces) ? request.pieces : []),
    ...(Array.isArray(request.removedPieces) ? request.removedPieces : [])];
  return ids.map((id) => {
    const piece = known.find((p) => text(p?.id, 10) === id) || {};
    return {id, kind: text(piece.kind, 20),
      description: text(piece.description, 120)};
  });
}

/**
 * Whether the caller may send a new estimate now.
 *
 * @param {object} request The stored request (read in the transaction).
 * @param {object} args {uid, nowMs, baseVersion}.
 * @return {object|null} A refusal {code, details}, or null.
 */
function estimateSendRefusal(request, {uid, nowMs, baseVersion}) {
  if (!isOpenStatus(request.status)) {
    return {code: "request_closed", details: {status: request.status}};
  }
  if (isCardPaid(request)) return {code: "card_order", details: {}};
  const lock = lockState(request, nowMs);
  if (lock.live && lock.uid !== uid) {
    return {code: "estimate_locked",
      details: {lockedByName: lock.name, untilMs: lock.untilMs}};
  }
  const current = estimateVersion(request);
  if (!Number.isInteger(baseVersion) || baseVersion !== current) {
    return {code: "estimate_stale", details: {currentVersion: current}};
  }
  return null;
}

/**
 * The status a new estimate version leaves the request in.
 *
 * @param {object} request The stored request.
 * @param {number} totalCents The new total.
 * @param {object} [body] The new estimate, when it can be per kg.
 * @return {{status: string, reconfirmRequired: boolean,
 *   priceDropped: boolean}}
 */
function statusAfterEstimate(request, totalCents, body = null) {
  if (request.status === STATUS.CONFIRMED) {
    const confirmed = Number(request.confirmedTotalCents);
    // Per kg: what the customer agreed to is the price of a kilo, so the
    // new one must never be higher at any weight.
    const agreed = (Array.isArray(request.estimateHistory) ?
      request.estimateHistory : []).find((e) =>
      e?.version === request.confirmedVersion) || request.estimate;
    const lower = agreed?.perKg || body?.perKg ?
      Boolean(body) && packagePerKg.neverHigher(agreed, body) :
      Number.isFinite(confirmed) && totalCents <= confirmed;
    if (lower) {
      return {status: STATUS.CONFIRMED, reconfirmRequired: false,
        priceDropped: true};
    }
    return {status: STATUS.ESTIMATE_SENT, reconfirmRequired: true,
      priceDropped: false};
  }
  return {status: STATUS.ESTIMATE_SENT, reconfirmRequired: false,
    priceDropped: false};
}

// ---------------------------------------------------------------------------
// The estimate lock: one person at a time, 15 minutes of idleness.
// ---------------------------------------------------------------------------

/**
 * @param {object} request A stored request.
 * @param {number} nowMs Now.
 * @return {{live: boolean, uid: string, name: string, untilMs: number}}
 */
function lockState(request, nowMs) {
  const lock = request?.lock && typeof request.lock === "object" ?
    request.lock : null;
  const untilMs = Number(lock?.untilMs || 0);
  return {
    live: Boolean(lock) && untilMs > nowMs && Boolean(text(lock.uid, 128)),
    uid: text(lock?.uid, 128),
    name: text(lock?.name, 120),
    untilMs,
  };
}

/**
 * What asking for the lock does.
 *
 * @param {object} request The stored request.
 * @param {object} args {uid, nowMs}.
 * @return {{action: string, lock: ?object, previous: object}} take,
 *   extend, takeover, locked, closed or card. `takeover`: someone else's lock
 *   ran out and is taken (History says so).
 */
function lockDecision(request, {uid, nowMs}) {
  const previous = lockState(request, nowMs);
  if (!isOpenStatus(request.status)) {
    return {action: "closed", lock: null, previous};
  }
  if (isCardPaid(request)) return {action: "card", lock: null, previous};
  if (previous.live && previous.uid !== uid) {
    return {action: "locked", lock: null, previous};
  }
  const action = previous.live ? "extend" :
    (previous.uid && previous.uid !== uid ? "takeover" : "take");
  return {action, lock: {uid, untilMs: nowMs + TIMER.LOCK_MS}, previous};
}

// ---------------------------------------------------------------------------
// Confirming, declining, cancelling.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// "I will send less" (docs/DISCOUNT_FOR_EVERYTHING.md, owner 2026-12-16).
// A discount given because the customer sends a lot belongs to the whole
// list: taking items off puts the rest back at the normal price. The
// customer sees the new price before agreeing; the business is told and can
// still send a discount.
// ---------------------------------------------------------------------------

/**
 * How many of a row the customer may keep: a price-list item or a sized box
 * asked for several times can be brought in part; any other row is kept or
 * taken off whole.
 *
 * @param {object} piece A stored request piece.
 * @return {number} 1 or the row's quantity.
 */
function sendLessMax(piece) {
  const price = piece?.price;
  const quantity = Number(price?.quantity);
  const several = price && typeof price === "object" &&
    ["item", "box_size"].includes(text(price.source, 10)) &&
    Number.isInteger(price.unitCents) && price.unitCents > 0 &&
    Number.isInteger(quantity) && quantity > 1;
  return several ? quantity : 1;
}

/**
 * Whether the customer may take items off the list now, and what each row
 * would cost: only while a "for everything" discount is in force, on an
 * open request the customer is dealing with alone (not an ask still open,
 * not paid by card, not waiting for a photo).
 *
 * @param {object} request The stored request.
 * @return {?{pickupFeeCents: number, savedCents: number,
 *   rows: {id: string, max: number, normalCents: number}[]}} Null when it
 *   is not offered. `normalCents` is the row's price, all of it kept, once
 *   the discount is gone.
 */
function sendLessOptions(request) {
  const estimate = request?.estimate;
  if (!estimateDisplay.discountIsForAll(estimate)) return null;
  const status = text(request.status, 40);
  if (status !== STATUS.ESTIMATE_SENT && status !== STATUS.CONFIRMED) {
    return null;
  }
  if (isCardPaid(request) || askIsOpen(request) ||
      (request.ask && request.ask.state !== "chosen")) {
    return null;
  }
  const pieces = Array.isArray(request.pieces) ? request.pieces : [];
  const rows = new Map((estimate.pieces || []).map((row) => [row?.id, row]));
  if (pieces.length < 1 || pieces.some((p) => !rows.has(p.id) ||
      rows.get(p.id)?.declined === true)) {
    return null;
  }
  const oneTotal = estimate.oneTotal === true;
  return {
    pickupFeeCents: Number.isInteger(estimate.pickupFeeCents) ?
      estimate.pickupFeeCents : 0,
    savedCents: estimateDisplay.estimateSavings(estimate).savedCents,
    rows: pieces.map((piece) => ({
      id: text(piece.id, 10),
      max: sendLessMax(piece),
      normalCents: estimateDisplay.normalPriceOfRow(rows.get(piece.id),
          oneTotal),
    })),
  };
}

/**
 * A part of an amount: `cents` for `max` of a thing, `quantity` kept.
 *
 * @param {number} cents The amount for all of them.
 * @param {number} quantity How many are kept.
 * @param {number} max How many there were.
 * @return {number} Whole cents.
 */
function partOf(cents, quantity, max) {
  return quantity >= max ? cents : Math.round(cents * quantity / max);
}

/**
 * What the customer keeps, and the list and estimate that follow.
 *
 * @param {object} request The stored request.
 * @param {*} picks [{id, quantity}]: how many of each row the customer
 *   still sends; a row left out, or at 0, is taken off.
 * @return {{errors: string[], pieces: object[], removed: object[],
 *   reduced: number, estimate: ?object, totalCents: number}} The refusal
 *   codes (`send_less_unavailable`, `estimate_piece_unknown`,
 *   `quantity_invalid`, `pieces_required`, `nothing_changed`), else the new
 *   pieces, the pieces taken off whole, how many rows were made smaller,
 *   and the new estimate body (no version, no sender).
 */
function sendLessPlan(request, picks) {
  const empty = {pieces: [], removed: [], reduced: 0, estimate: null,
    totalCents: 0};
  const options = sendLessOptions(request);
  if (!options) return {...empty, errors: ["send_less_unavailable"]};
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const limits = new Map(options.rows.map((row) => [row.id, row]));
  const kept = new Map();
  for (const value of Array.isArray(picks) ? picks : []) {
    const id = text(value?.id, 10);
    if (!limits.has(id) || kept.has(id)) {
      add("estimate_piece_unknown");
      continue;
    }
    const quantity = value?.quantity;
    if (!intIn(quantity, 0, limits.get(id).max)) {
      add("quantity_invalid");
      continue;
    }
    kept.set(id, quantity);
  }
  if (errors.length > 0) return {...empty, errors};
  const estimate = request.estimate;
  const rows = new Map(estimate.pieces.map((row) => [row.id, row]));
  const pieces = [];
  const removed = [];
  const estimateRows = [];
  let reduced = 0;
  for (const piece of request.pieces) {
    const limit = limits.get(piece.id);
    const quantity = kept.get(piece.id) || 0;
    if (quantity < 1) {
      removed.push(piece);
      continue;
    }
    const row = rows.get(piece.id);
    const cents = partOf(limit.normalCents, quantity, limit.max);
    const less = quantity < limit.max;
    if (less) reduced += 1;
    const listCents = Number.isInteger(row.listCents) ?
      partOf(row.listCents, quantity, limit.max) : null;
    const normalCents = listCents === null &&
      Number.isInteger(row.normalCents) && row.normalCents > 0 ?
      partOf(row.normalCents, quantity, limit.max) : null;
    estimateRows.push({
      id: piece.id,
      cents,
      ...(row.free === true && cents === 0 ? {free: true} : {}),
      ...(listCents !== null ? {listCents} :
        (normalCents !== null ? {normalCents} : {})),
    });
    const before = `${limit.max} \u00d7 `;
    const description = less && String(piece.description || "")
        .startsWith(before) ?
      (quantity > 1 ? `${quantity} \u00d7 ` : "") +
        String(piece.description).slice(before.length) :
      piece.description;
    pieces.push({
      ...piece,
      description,
      estimateCents: cents,
      ...(Number.isInteger(piece.listCents) && listCents !== null ?
        {listCents} : {}),
      ...(less ? {price: {...piece.price, quantity}} : {}),
    });
  }
  if (pieces.length < 1) return {...empty, errors: ["pieces_required"]};
  if (removed.length < 1 && reduced < 1) {
    return {...empty, errors: ["nothing_changed"]};
  }
  const pickupFeeCents = options.pickupFeeCents;
  const totalCents = estimateRows.reduce((sum, row) => sum + row.cents, 0) +
    pickupFeeCents;
  return {
    errors,
    pieces,
    removed,
    reduced,
    totalCents,
    estimate: {
      totalCents,
      pieces: estimateRows,
      pickupFeeCents,
      pickupSchedule: estimate.pickupSchedule || null,
      note: text(estimate.note, LIMIT.NOTE),
      // What the customer gave up, for the business and the page.
      listChange: {
        fromVersion: estimateVersion(request),
        fromTotalCents: Number(estimate.totalCents) || 0,
        savedCents: options.savedCents,
        removed: removed.length,
        reduced,
      },
    },
  };
}

/**
 * What confirming the version the customer saw does.
 *
 * @param {object} request The stored request.
 * @param {*} version The version the page showed.
 * @return {{action: string, code: string, details: object}} confirm,
 *   already or refuse.
 */
function confirmDecision(request, version) {
  const status = text(request.status, 40);
  if (status === STATUS.CONFIRMED) return {action: "already"};
  if (!isOpenStatus(status)) {
    return {action: "refuse", code: "request_closed", details: {status}};
  }
  const current = estimateVersion(request);
  if (status === STATUS.NEW || current === 0) {
    return {action: "refuse", code: "estimate_missing", details: {}};
  }
  if (!Number.isInteger(version) || version !== current) {
    return {action: "refuse", code: "estimate_changed",
      details: {currentVersion: current}};
  }
  return {action: "confirm"};
}

/**
 * The customer's "No thanks".
 *
 * @param {object} request The stored request.
 * @return {{action: string, code: string, details: object}} decline,
 *   already or refuse.
 */
function customerDeclineDecision(request) {
  const status = text(request.status, 40);
  if (status === STATUS.CUSTOMER_DECLINED) return {action: "already"};
  if (!isOpenStatus(status)) {
    return {action: "refuse", code: "request_closed", details: {status}};
  }
  if (isCardPaid(request)) {
    return {action: "refuse", code: "card_order", details: {}};
  }
  return {action: "decline"};
}

/**
 * Staff decline (new / estimate_sent) or cancel (any open status).
 *
 * @param {object} request The stored request.
 * @param {"decline"|"cancel"} kind Which.
 * @return {object|null} A refusal {code, details}, or null.
 */
function staffCloseRefusal(request, kind) {
  const status = text(request.status, 40);
  const allowed = kind === "decline" ?
    [STATUS.NEW, STATUS.ESTIMATE_SENT] : OPEN_STATUSES;
  if (!allowed.includes(status)) {
    return {code: "request_closed", details: {status}};
  }
  if (isCardPaid(request)) return {code: "card_order", details: {}};
  return null;
}

/**
 * @param {*} raw A typed reason.
 * @return {{reason: string, error: string}} The reason, or why not.
 */
function cleanReason(raw) {
  const reason = String(raw ?? "").trim();
  if (!reason) return {reason: "", error: "reason_required"};
  if (reason.length > LIMIT.REASON) return {reason: "", error: "text_too_long"};
  return {reason, error: ""};
}

// ---------------------------------------------------------------------------
// History.
// ---------------------------------------------------------------------------

/**
 * @param {object[]} history The stored history.
 * @param {object} entry {atMs, action, byUid, byName, ...}.
 * @return {object[]} With the entry appended, the oldest dropped past 100.
 */
function appendHistory(history, entry) {
  const list = Array.isArray(history) ? history : [];
  const clean = {
    atMs: Number(entry.atMs) || 0,
    action: text(entry.action, 40),
    byUid: text(entry.byUid, 128),
    byName: text(entry.byName, 120),
  };
  for (const key of ["version", "totalCents", "piecesAdded",
    "piecesRemoved"]) {
    if (Number.isInteger(entry[key])) clean[key] = entry[key];
  }
  if (entry.reason) clean.reason = text(entry.reason, LIMIT.REASON);
  return [...list, clean].slice(-LIMIT.HISTORY);
}

// ---------------------------------------------------------------------------
// "Ask for a photo" (docs/PACKAGE_REQUESTS.md, "Ask for a photo"). The
// business asks the customer for a photo of the pieces that have none; the
// request keeps its status. `photoAsk` is the only trace.
// ---------------------------------------------------------------------------

const PHOTO_ASK = Object.freeze({
  NOTE_MAX: 200,
  COOLDOWN_MS: 30 * 60 * 1000,
  // What the customer's own upload may weigh once decoded: the same
  // ceiling as every other request photo (the browser aims at ~1.5 MB, so
  // a photo right at its target is never refused here).
  UPLOAD_MAX_BYTES: PHOTO_MAX_BYTES - 1,
  ASKED: "photo_asked",
  ADDED: "photo_added_by_customer",
  // "Send now, add the photo later" (docs section 11): the ask is made by
  // the customer, never by staff.
  SOURCE_CUSTOMER: "customer",
  SOURCE_BUSINESS: "business",
  LATER: "photo_later",
  REMINDED: "photo_reminder",
  // Reminders: at most two, the first 3 h after the ask, the second the
  // next day at 10:00 (and at least 12 h later); never 9 PM - 9 AM.
  REMINDER_FIRST_MS: 3 * 60 * 60 * 1000,
  REMINDER_GAP_MS: 12 * 60 * 60 * 1000,
  REMINDER_MAX: 2,
  QUIET_FROM_HOUR: 21,
  QUIET_TO_HOUR: 9,
  REMINDER_SECOND_HOUR: 10,
});

/**
 * @param {object} request A stored request.
 * @return {boolean} Whether the business is waiting for a photo: asked, not
 *   answered, and still waiting for its price (derived, never stored).
 */
function waitingForPhoto(request) {
  const ask = request?.photoAsk;
  return Boolean(ask && typeof ask === "object" && !ask.doneAtMs &&
    request.status === STATUS.NEW);
}

/**
 * Owner, 2026-12-16 ("why offices get this even though the company is
 * waiting for the customer to send a photo"): once the business has asked
 * for a photo, the request waits on the customer, not on the business. The
 * customer's own "photo later" is not that: nothing holds the business back.
 *
 * @param {object} request A stored request.
 * @return {boolean} Whether the business asked for a photo that has not come.
 */
function businessWaitsForPhoto(request) {
  return waitingForPhoto(request) &&
    request.photoAsk.source !== PHOTO_ASK.SOURCE_CUSTOMER;
}

/**
 * When the business's wait began: when the request arrived, or later, when
 * the photo it asked for came in.
 *
 * @param {object} request A stored request.
 * @return {number} Milliseconds; 0 when the request has no arrival time.
 */
function waitingSinceMs(request) {
  const created = msOf(request, "createdAt");
  if (!created) return 0;
  const ask = request?.photoAsk;
  const asked = ask && typeof ask === "object" &&
    ask.source !== PHOTO_ASK.SOURCE_CUSTOMER;
  // A request Laawol fixed waits again from the fix (docs/FIX_REQUEST.md).
  return Math.max(created, asked ? Number(ask.doneAtMs) || 0 : 0,
      Number(request?.fixedAtMs) || 0);
}

/**
 * @param {object} piece A stored piece.
 * @return {boolean} Whether it has at least one photo.
 */
function pieceHasPhoto(piece) {
  return Array.isArray(piece?.photoPaths) && piece.photoPaths.length > 0;
}

/**
 * Whether the business may ask for a photo now, and what the ask writes.
 *
 * @param {object} request The stored request.
 * @param {object} data {pieceIds?: string[], note?: string}.
 * @param {object} args {nowMs, uid, name}.
 * @return {object} {code, details?} (a REQUEST_MESSAGES code), or {patch,
 *   pieceIds}.
 */
function photoAskDecision(request, data, args) {
  const nowMs = Number(args?.nowMs) || 0;
  if (!request || !isOpenStatus(request.status)) {
    return {code: "request_closed", details: {status: request?.status}};
  }
  if (request.status !== STATUS.NEW) return {code: "photo_ask_not_new"};
  const note = String(data?.note ?? "").trim();
  if (note.length > PHOTO_ASK.NOTE_MAX) {
    return {code: "photo_ask_note_too_long"};
  }
  const previous = request.photoAsk && typeof request.photoAsk === "object" ?
    request.photoAsk : null;
  const askedAtMs = Number(previous?.askedAtMs) || 0;
  // The customer's own "photo later" never holds the business back.
  const fromCustomer = previous?.source === PHOTO_ASK.SOURCE_CUSTOMER;
  if (!fromCustomer && askedAtMs &&
      nowMs - askedAtMs < PHOTO_ASK.COOLDOWN_MS) {
    return {code: "photo_ask_too_soon",
      details: {retryAtMs: askedAtMs + PHOTO_ASK.COOLDOWN_MS}};
  }
  const pieces = Array.isArray(request.pieces) ? request.pieces : [];
  const lacking = pieces.filter((p) => !pieceHasPhoto(p)).map((p) =>
    text(p.id, 10));
  let pieceIds = lacking;
  if (Array.isArray(data?.pieceIds) && data.pieceIds.length > 0) {
    const wanted = data.pieceIds.map((id) => text(id, 10));
    if (wanted.some((id) => !pieces.some((p) => text(p.id, 10) === id))) {
      return {code: "photo_ask_piece_unknown"};
    }
    pieceIds = lacking.filter((id) => wanted.includes(id));
  }
  if (pieceIds.length === 0) return {code: "photo_ask_nothing_missing"};
  const photoAsk = {
    askedAtMs: nowMs,
    askedByUid: text(args?.uid, 128),
    askedByName: text(args?.name, 120),
    note,
    pieceIds,
    count: (Number(previous?.count) || 0) + 1,
    doneAtMs: null,
    source: PHOTO_ASK.SOURCE_BUSINESS,
    reminders: 0,
    nextReminderAtMs: nowMs + PHOTO_ASK.REMINDER_FIRST_MS,
  };
  return {
    pieceIds,
    patch: {
      photoAsk,
      history: appendHistory(request.history, {
        atMs: nowMs, action: PHOTO_ASK.ASKED, byUid: photoAsk.askedByUid,
        byName: photoAsk.askedByName, reason: pieceIds.join(", ")}),
    },
  };
}

/**
 * "Send now, add the photo later": the ask the customer makes themselves
 * when they send without a photo. The pieces are the box / other pieces with
 * no photo and no price yet (what a business can only quote once it sees
 * them). count 0 and source "customer" keep the business's 30-minute rule
 * from applying; nothing is pushed or messaged at creation.
 *
 * @param {object[]} pieces The stored pieces.
 * @param {number} nowMs Now.
 * @return {?object} The photoAsk to store, null when no piece needs one.
 */
function photoLaterAsk(pieces, nowMs) {
  const ids = (Array.isArray(pieces) ? pieces : []).filter((p) =>
    ["box", "other"].includes(p?.kind) && !pieceHasPhoto(p) &&
    !Number.isInteger(p.estimateCents)).map((p) => text(p.id, 10));
  if (ids.length === 0) return null;
  return {
    askedAtMs: nowMs,
    askedByUid: "",
    askedByName: "",
    note: "",
    pieceIds: ids,
    count: 0,
    doneAtMs: null,
    source: PHOTO_ASK.SOURCE_CUSTOMER,
    reminders: 0,
    nextReminderAtMs: nowMs + PHOTO_ASK.REMINDER_FIRST_MS,
  };
}

/**
 * "Send a photo" in a question about one item of an ask: the photo ask that
 * makes the customer's next photo land on that item. An ask already open
 * keeps its source and gains the item (first, so it is served first).
 *
 * @param {object} request The stored child request.
 * @param {string} pieceId The item.
 * @param {object} args {nowMs, uid, name}.
 * @return {?object} The photoAsk to store; null when the item is unknown or
 *   already has all the photos it can hold.
 */
function questionPhotoAsk(request, pieceId, args) {
  const id = text(pieceId, 10);
  const pieces = Array.isArray(request?.pieces) ? request.pieces : [];
  const piece = pieces.find((p) => text(p.id, 10) === id);
  if (!id || !piece) return null;
  if ((piece.photoPaths || []).length >= LIMIT.PHOTOS_PER_PIECE) return null;
  const nowMs = Number(args?.nowMs) || 0;
  const previous = request.photoAsk && typeof request.photoAsk === "object" ?
    request.photoAsk : null;
  if (previous && !previous.doneAtMs) {
    const others = (Array.isArray(previous.pieceIds) ? previous.pieceIds :
      []).filter((other) => text(other, 10) !== id);
    return {...previous, askedAtMs: nowMs, pieceIds: [id, ...others]};
  }
  return {
    askedAtMs: nowMs,
    askedByUid: text(args?.uid, 128),
    askedByName: text(args?.name, 120),
    note: "",
    pieceIds: [id],
    count: (Number(previous?.count) || 0) + 1,
    doneAtMs: null,
    source: PHOTO_ASK.SOURCE_BUSINESS,
    reminders: 0,
    nextReminderAtMs: nowMs + PHOTO_ASK.REMINDER_FIRST_MS,
  };
}

/**
 * @param {object[]} history The stored history.
 * @param {?object} photoAsk What photoLaterAsk returned.
 * @param {string} name The customer's name.
 * @return {object[]} The history, with "photo_later" added when it applies.
 */
function photoLaterHistory(history, photoAsk, name) {
  if (!photoAsk) return history;
  return appendHistory(history, {atMs: photoAsk.askedAtMs,
    action: PHOTO_ASK.LATER, byUid: "", byName: name,
    reason: photoAsk.pieceIds.join(", ")});
}

/**
 * The piece of another request of the same ask that stands for this one:
 * the same position and kind (each business gets the customer's lines in the
 * same order).
 *
 * @param {object[]} fromPieces The pieces the photo was added to.
 * @param {string} pieceId The piece that got it.
 * @param {object[]} toPieces The sibling's pieces.
 * @return {string} The sibling's piece id, "" when none matches.
 */
function siblingPieceId(fromPieces, pieceId, toPieces) {
  const from = Array.isArray(fromPieces) ? fromPieces : [];
  const to = Array.isArray(toPieces) ? toPieces : [];
  const index = from.findIndex((p) => text(p?.id, 10) === pieceId);
  if (index < 0 || !to[index] || to[index].kind !== from[index].kind) {
    return "";
  }
  return text(to[index].id, 10);
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @param {number} hour The local hour, 0-23.
 * @param {string} zone A zone.
 * @return {number} That local wall-clock time as epoch ms (DST-safe: a
 *   25-hour day still gives 10:00 on the clock).
 */
function localHourMs(key, hour, zone) {
  const tz = businessTimeZone(zone);
  const [y, m, d] = key.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, hour);
  let ms = wall - zoneOffsetMs(wall, tz);
  ms = wall - zoneOffsetMs(ms, tz);
  return ms;
}

/**
 * The next 09:00 local at or after an instant when it falls in the quiet
 * hours (21:00 - 09:00), else the instant itself.
 *
 * @param {number} ms An instant.
 * @param {string} zone The business's zone.
 * @return {number} Epoch ms.
 */
function outsideQuietHours(ms, zone) {
  const tz = businessTimeZone(zone);
  const local = new Date(ms + zoneOffsetMs(ms, tz));
  const hour = local.getUTCHours();
  if (hour >= PHOTO_ASK.QUIET_FROM_HOUR) {
    const next = addDays(dateKeyIn(ms, tz), 1);
    return localHourMs(next, PHOTO_ASK.QUIET_TO_HOUR, tz);
  }
  if (hour < PHOTO_ASK.QUIET_TO_HOUR) {
    return localHourMs(dateKeyIn(ms, tz), PHOTO_ASK.QUIET_TO_HOUR, tz);
  }
  return ms;
}

/**
 * What the sweep does with a photo ask whose reminder is due. Pure: the
 * caller writes `patch` in a transaction BEFORE sending, so a re-run of the
 * sweep never sends twice.
 *
 * - "none": not due (or nothing to do).
 * - "stop": answered, or the request left new / estimate_sent; the timer is
 *   cleared.
 * - "defer": inside 9 PM - 9 AM local; moved to 9 AM.
 * - "send": reminder number `number` goes now; the next one (the next day at
 *   10:00 local, at least 12 h later) is set, none after the second.
 *
 * @param {object} request The stored request.
 * @param {number} nowMs Now.
 * @return {object} {action, patch, number}: patch and number when they apply.
 */
function photoReminderDecision(request, nowMs) {
  const ask = request?.photoAsk;
  if (!ask || typeof ask !== "object") return {action: "none"};
  const due = Number(ask.nextReminderAtMs) || 0;
  if (!due) return {action: "none"};
  const sent = Number(ask.reminders) || 0;
  const open = [STATUS.NEW, STATUS.ESTIMATE_SENT].includes(request.status);
  if (ask.doneAtMs || !open || sent >= PHOTO_ASK.REMINDER_MAX) {
    return {action: "stop",
      patch: {photoAsk: {...ask, nextReminderAtMs: null}}};
  }
  if (due > nowMs) return {action: "none"};
  const zone = businessTimeZone(request.timeZone);
  const allowed = outsideQuietHours(nowMs, zone);
  if (allowed > nowMs) {
    return {action: "defer",
      patch: {photoAsk: {...ask, nextReminderAtMs: allowed}}};
  }
  const number = sent + 1;
  let next = null;
  if (number < PHOTO_ASK.REMINDER_MAX) {
    let day = addDays(dateKeyIn(nowMs, zone), 1);
    next = localHourMs(day, PHOTO_ASK.REMINDER_SECOND_HOUR, zone);
    while (next < nowMs + PHOTO_ASK.REMINDER_GAP_MS) {
      day = addDays(day, 1);
      next = localHourMs(day, PHOTO_ASK.REMINDER_SECOND_HOUR, zone);
    }
  }
  return {
    action: "send",
    number,
    patch: {
      photoAsk: {...ask, reminders: number, nextReminderAtMs: next},
      history: appendHistory(request.history, {
        atMs: nowMs, action: PHOTO_ASK.REMINDED, byUid: "", byName: "",
        reason: `#${number}`}),
    },
  };
}

/**
 * The reminder push to the customer.
 *
 * @param {object} request The stored request (with photoAsk).
 * @param {"en"|"fr"} language The customer's language.
 * @return {{title: string, body: string}} The words.
 */
function photoReminderPushText(request, language) {
  const fr = language === "fr";
  const business = text(shownBusinessName(request, language), 80) ||
    (fr ? "L'entreprise" : "The business");
  const pieces = photoAskPiecesText(request, fr ? "fr" : "en")
      .replace(/\s+/g, " ").slice(0, 200);
  return fr ?
    {title: "Ajoutez votre photo pour recevoir votre prix",
      body: `${business} a besoin d'une photo de ${pieces} pour vous ` +
        "envoyer son prix."} :
    {title: "Add your photo to get your price",
      body: `${business} needs a photo of ${pieces} to send your price.`};
}

/**
 * Whether the customer's photo may be added, and what the add writes.
 *
 * @param {object} request The stored request.
 * @param {object} data {pieceId}.
 * @param {object} args {nowMs, path} the stored file's path.
 * @return {{code: string}|{patch: object, firstForPiece: boolean,
 *   doneNow: boolean}} A refusal code, or the patch.
 */
function addPhotoDecision(request, data, args) {
  const nowMs = Number(args?.nowMs) || 0;
  if (!request || ![STATUS.NEW, STATUS.ESTIMATE_SENT].includes(
      request.status)) {
    return {code: "request_closed", details: {status: request?.status}};
  }
  const pieceId = text(data?.pieceId, 10);
  const pieces = Array.isArray(request.pieces) ? request.pieces : [];
  const piece = pieces.find((p) => text(p.id, 10) === pieceId);
  if (!pieceId || !piece) return {code: "photo_piece_unknown"};
  const ask = request.photoAsk && typeof request.photoAsk === "object" ?
    request.photoAsk : null;
  const asked = Array.isArray(ask?.pieceIds) ? ask.pieceIds : [];
  // `shared`: the customer's photo for one business of an ask is handed to
  // the others too, asked or not (they price the same item).
  if (args?.shared !== true && (!ask || !asked.includes(pieceId))) {
    return {code: "photo_not_asked"};
  }
  const existing = Array.isArray(piece.photoPaths) ? piece.photoPaths : [];
  // The same stored file twice (a WhatsApp message delivered again): once.
  if (args?.path && pieces.some((p) => Array.isArray(p.photoPaths) &&
      p.photoPaths.includes(String(args.path)))) {
    return {code: "photo_duplicate"};
  }
  if (existing.length >= LIMIT.PHOTOS_PER_PIECE) {
    return {code: "too_many_photos"};
  }
  const nextPieces = pieces.map((p) => text(p.id, 10) === pieceId ?
    {...p, photoPaths: [...existing, String(args.path)]} : p);
  const everyAskedHasPhoto = asked.every((id) => pieceHasPhoto(
      nextPieces.find((p) => text(p.id, 10) === id)));
  const doneNow = Boolean(ask) && !ask.doneAtMs && everyAskedHasPhoto;
  const patch = {
    pieces: nextPieces,
    history: appendHistory(request.history, {
      atMs: nowMs, action: PHOTO_ASK.ADDED, byUid: "",
      byName: text(request.sender?.name, 120), reason: pieceId}),
  };
  if (doneNow) {
    patch.photoAsk = {...ask, doneAtMs: nowMs, nextReminderAtMs: null};
  }
  return {patch, firstForPiece: existing.length === 0, doneNow};
}

/**
 * Reads the real type of an image from its first bytes.
 *
 * @param {Buffer|Uint8Array} bytes The decoded upload.
 * @return {{type: string, ext: string}|null} JPEG, PNG or WebP; else null.
 */
function imageTypeOfBytes(bytes) {
  const b = bytes || [];
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return {type: "image/jpeg", ext: "jpg"};
  }
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e &&
      b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a &&
      b[7] === 0x0a) {
    return {type: "image/png", ext: "png"};
  }
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 &&
      b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 &&
      b[11] === 0x50) {
    return {type: "image/webp", ext: "webp"};
  }
  return null;
}

/**
 * Checks a base64 upload from the customer's page.
 *
 * @param {*} raw The base64 string (a data URL prefix is tolerated).
 * @return {{bytes: Buffer, type: string, ext: string}|{code: string}}
 */
function cleanPhotoUpload(raw) {
  const value = String(raw ?? "").replace(/^data:[^,]*,/, "");
  // Reject before decoding what cannot fit (base64 is 4/3 the size).
  if (!value || value.length > Math.ceil(PHOTO_ASK.UPLOAD_MAX_BYTES * 4 / 3) +
      8) {
    return {code: "photo_bytes_invalid"};
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return {code: "photo_bytes_invalid"};
  }
  const bytes = Buffer.from(value, "base64");
  const kind = imageTypeOfBytes(bytes);
  if (!kind || bytes.length === 0 ||
      bytes.length > PHOTO_ASK.UPLOAD_MAX_BYTES) {
    return {code: "photo_bytes_invalid"};
  }
  return {bytes, ...kind};
}

/**
 * Checks a photo that is already bytes (one a customer sent on WhatsApp):
 * the same rules as the upload from the page.
 *
 * @param {Buffer|Uint8Array} bytes The file.
 * @return {{bytes: Buffer, type: string, ext: string}|{code: string}}
 *   code is photo_too_large (a real image over the ceiling) or
 *   photo_bytes_invalid (empty, or not a JPEG, PNG or WebP).
 */
function cleanPhotoBytes(bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  const kind = imageTypeOfBytes(buffer);
  if (!kind || buffer.length === 0) return {code: "photo_bytes_invalid"};
  if (buffer.length > PHOTO_ASK.UPLOAD_MAX_BYTES) {
    return {code: "photo_too_large"};
  }
  return {bytes: buffer, ...kind};
}

/**
 * Which open ask a photo sent on WhatsApp answers. `requests` are the
 * requests of one sender phone ({id, ...data}). Among those still waiting
 * (status new or estimate_sent, photoAsk present, not done) the most
 * recently asked wins; inside it the first asked piece with no photo; when
 * every asked piece has one, the first asked piece under the per-piece
 * limit.
 *
 * @param {object[]} requests Requests ({id} plus their data).
 * @param {number} [nowMs] Now (an ask dated in the future is not open yet).
 * @param {string} [phone] When given, only requests of this sender phone.
 * @return {?{requestId: string, pieceId: string, request: object}} Null when
 *   nothing is open.
 */
function photoAskTargetForPhone(requests, nowMs = 0, phone = "") {
  const wanted = phone ? e164(phone) : "";
  const open = (Array.isArray(requests) ? requests : []).filter((r) => {
    const ask = r?.photoAsk;
    if (!ask || typeof ask !== "object" || ask.doneAtMs) return false;
    if (![STATUS.NEW, STATUS.ESTIMATE_SENT].includes(r.status)) return false;
    if (wanted && e164(r.sender?.phoneE164) !== wanted) return false;
    if (nowMs && Number(ask.askedAtMs) > nowMs) return false;
    return Array.isArray(ask.pieceIds) && ask.pieceIds.length > 0;
  }).sort((a, b) => (Number(b.photoAsk.askedAtMs) || 0) -
    (Number(a.photoAsk.askedAtMs) || 0));
  for (const request of open) {
    const pieces = Array.isArray(request.pieces) ? request.pieces : [];
    const asked = request.photoAsk.pieceIds.map((id) => text(id, 10))
        .map((id) => pieces.find((p) => text(p.id, 10) === id))
        .filter(Boolean);
    const pick = asked.find((p) => !pieceHasPhoto(p)) ||
      asked.find((p) => (p.photoPaths || []).length <
        LIMIT.PHOTOS_PER_PIECE);
    if (pick) {
      return {requestId: String(request.id || ""),
        pieceId: text(pick.id, 10), request};
    }
  }
  return null;
}

/**
 * What the customer is told on WhatsApp after sending a photo (inside the
 * session window they just opened).
 *
 * @param {object} args {kind: "more"|"done"|"too_large"|"unreadable",
 *   language, business, pieceTitle, remaining: string[]}.
 * @return {string} One short message.
 */
function photoAskReplyText({kind, language, business, pieceTitle,
  remaining} = {}) {
  const fr = language === "fr";
  const name = text(business, 80) || (fr ? "L'entreprise" : "The business");
  const piece = text(pieceTitle, 80);
  const left = (Array.isArray(remaining) ? remaining : [])
      .map((t) => text(t, 80)).filter(Boolean).join(", ");
  switch (kind) {
    case "more":
      return fr ?
        `Merci ! Photo reçue${piece ? ` : ${piece}` : ""}. Envoyez aussi ` +
          `une photo de : ${left}.` :
        `Got your photo${piece ? ` of ${piece}` : ""}. Please also send a ` +
          `photo of: ${left}.`;
    case "done":
      return fr ?
        `Merci ! Photo reçue. ${name} vous enverra votre prix.` :
        `Got your photo. ${name} will send your price.`;
    case "too_large":
      return fr ?
        "Cette photo est trop lourde pour être envoyée ici (2 Mo au " +
          "maximum). Utilisez le bouton « Ajouter une photo » du message " +
          "précédent, ou envoyez une photo plus légère." :
        "That photo is too big to send here (2 MB at most). Please use the " +
          "\"Add a photo\" button in the earlier message, or send a " +
          "smaller photo.";
    default:
      return fr ?
        "Nous n'avons pas pu lire cette photo. Envoyez une image JPEG, " +
          "PNG ou WebP, ou utilisez le bouton « Ajouter une photo »." :
        "We could not read that photo. Please send a JPEG, PNG or WebP " +
          "image, or use the \"Add a photo\" button.";
  }
}

/**
 * The note the customer's page shows: only what it needs.
 *
 * @param {object} request The stored request.
 * @return {?{note: string, pieceIds: string[], done: boolean,
 *   askedAt: string, source: string}} Null when nothing was asked or the
 *   request is closed.
 */
function publicPhotoAsk(request) {
  const ask = request?.photoAsk;
  if (!ask || typeof ask !== "object" || !isOpenStatus(request.status)) {
    return null;
  }
  const ms = Number(ask.askedAtMs) || 0;
  return {
    note: text(ask.note, PHOTO_ASK.NOTE_MAX),
    pieceIds: (Array.isArray(ask.pieceIds) ? ask.pieceIds : []).map((id) =>
      text(id, 10)),
    done: Boolean(ask.doneAtMs),
    askedAt: ms ? new Date(ms).toISOString() : "",
    source: ask.source === PHOTO_ASK.SOURCE_CUSTOMER ?
      PHOTO_ASK.SOURCE_CUSTOMER : PHOTO_ASK.SOURCE_BUSINESS,
  };
}

/**
 * @param {object} piece A stored piece.
 * @param {"en"|"fr"} language The language.
 * @return {string} What to call it: its description, else its kind.
 */
function pieceTitle(piece, language) {
  const description = text(piece?.description, LIMIT.DESCRIPTION)
      .replace(/\s+/g, " ");
  if (description) return description;
  const words = KIND_WORDS[language === "fr" ? "fr" : "en"];
  return (words[piece?.kind] || words.other)[0];
}

/**
 * {{3}} and {{5}} of the photo template: the asked pieces' titles joined
 * with ", ", then ". " and the staff's note when there is one. One line, at
 * most 300 characters; "your package" / "votre colis" when nothing names it.
 *
 * @param {object} request The stored request (with photoAsk).
 * @return {{en: string, fr: string}} The two texts.
 */
function photoAskTemplateTexts(request) {
  const ask = request?.photoAsk || {};
  const note = text(ask.note, PHOTO_ASK.NOTE_MAX).replace(/\s+/g, " ");
  const build = (language) => {
    const head = photoAskPiecesText(request, language);
    return (note ? `${head}. ${note}` : head).replace(/\s+/g, " ")
        .slice(0, 300);
  };
  return {en: build("en"), fr: build("fr")};
}

/**
 * The asked pieces' titles joined with ", " (no note); "your package" /
 * "votre colis" when nothing names them.
 *
 * @param {object} request The stored request (with photoAsk).
 * @param {"en"|"fr"} language The language.
 * @return {string} The text.
 */
function photoAskPiecesText(request, language) {
  const ask = request?.photoAsk || {};
  const ids = Array.isArray(ask.pieceIds) ? ask.pieceIds : [];
  const titles = (Array.isArray(request?.pieces) ? request.pieces : [])
      .filter((p) => ids.includes(text(p.id, 10)))
      .map((p) => pieceTitle(p, language)).join(", ");
  return titles || (language === "fr" ? "votre colis" : "your package");
}

/**
 * The app notification to the customer when the business asks for a photo.
 *
 * @param {object} request The stored request (with photoAsk).
 * @param {"en"|"fr"} language The customer's language.
 * @return {{title: string, body: string}} The words.
 */
function photoAskPushText(request, language) {
  const fr = language === "fr";
  const business = text(shownBusinessName(request, language), 80) ||
    (fr ? "L'entreprise" : "The business");
  const pieces = photoAskPiecesText(request, fr ? "fr" : "en")
      .replace(/\s+/g, " ").slice(0, 200);
  return fr ?
    {title: `${business} demande une photo`,
      body: `Ajoutez une photo de ${pieces} pour recevoir votre prix.`} :
    {title: `${business} asked for a photo`,
      body: `Add a photo of ${pieces} so they can send your price.`};
}

/**
 * The words of the "add a photo" message to the customer, inside their
 * WhatsApp window.
 *
 * @param {object} request The stored request.
 * @param {string} url The customer's link.
 * @return {{body: string, button: string}} In the request's language.
 */
function photoAskSessionText(request, url) {
  const fr = request?.language === "fr";
  const name = text(request?.sender?.name, 60);
  const business = text(shownBusinessName(request, request?.language, true),
      80);
  const code = text(request?.code, 20);
  const own = request?.photoAsk?.source === PHOTO_ASK.SOURCE_CUSTOMER;
  const body = own ? (fr ?
    `Bonjour ${name}, ${business} peut vous envoyer son prix pour votre ` +
      `demande ${code} dès qu'elle voit votre photo. Ajoutez-la ici.` :
    `Hi ${name}, ${business} can send your price for your request ${code} ` +
      "as soon as it sees your photo. Add it here.") : (fr ?
    `Bonjour ${name}, ${business} vous demande une photo pour votre ` +
      `demande ${code}. Ajoutez-la ici et vous recevrez votre prix.` :
    `Hi ${name}, ${business} asked for a photo for your request ${code}. ` +
      "Add it here and you will get your price.");
  const reply = fr ?
    "Vous pouvez aussi répondre à ce message avec la photo." :
    "You can also reply to this message with the photo.";
  return {body: `${body}\n\n${reply}`.slice(0, 1000),
    button: fr ? "Ajouter une photo" : "Add a photo", url: text(url, 500)};
}

// ---------------------------------------------------------------------------
// Timers. Every write recomputes `nextAction`/`nextActionAt`; the hourly
// sweep reads what is due.
// ---------------------------------------------------------------------------

/**
 * @param {*} value A Timestamp, Date, ms or ISO string.
 * @return {number} Epoch ms, 0 when none.
 */
function toMillis(value) {
  if (!value) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return value.seconds * 1000;
  }
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * @param {object} request A stored request.
 * @param {string} field "createdAt", "confirmedAt", ...
 * @return {number} The instant, from `<field>Ms` (written with every
 *   server timestamp so pure code can read it before the write lands) or
 *   the Timestamp itself.
 */
function msOf(request, field) {
  return toMillis(request?.[`${field}Ms`]) || toMillis(request?.[field]);
}

/**
 * @param {object} request A stored request.
 * @return {boolean} Whether it belongs to an ask still open: the ask, not
 *   the request, owns its deadlines (docs/ASK_BUSINESSES.md §4).
 */
function askIsOpen(request) {
  return Boolean(request?.ask && request.ask.state === "open");
}

/**
 * @param {number} ms An instant.
 * @param {string} zone The business's zone.
 * @return {number} The local hour there, 0-23.
 */
function localHourIn(ms, zone) {
  const local = new Date(ms + zoneOffsetMs(ms, businessTimeZone(zone)));
  return local.getUTCHours();
}

/**
 * Moves a reminder out of the night (TIMER.QUIET_FROM_HOUR to
 * QUIET_TO_HOUR in the business's zone) to the next morning. With a
 * deadline the morning may come too late: then the evening before quiet
 * time, or null when that is already past too.
 *
 * @param {number} atMs When the reminder would go.
 * @param {string} zone The business's zone.
 * @param {number} [deadlineMs] It must go before this (0 = none).
 * @param {number} [notBeforeMs] Nor before this (the request's arrival).
 * @return {?number} When it goes.
 */
function quietAdjustedMs(atMs, zone, deadlineMs = 0, notBeforeMs = 0) {
  const hour = localHourIn(atMs, zone);
  if (hour >= TIMER.QUIET_TO_HOUR && hour < TIMER.QUIET_FROM_HOUR) {
    return atMs;
  }
  const today = dateKeyIn(atMs, zone);
  const morningDay = hour >= TIMER.QUIET_FROM_HOUR ? addDays(today, 1) : today;
  const morning = startOfDayMs(morningDay, zone) +
    TIMER.QUIET_TO_HOUR * 60 * 60 * 1000;
  if (!deadlineMs || morning < deadlineMs) return morning;
  const eveningDay = hour >= TIMER.QUIET_FROM_HOUR ? today : addDays(today, -1);
  const evening = startOfDayMs(eveningDay, zone) +
    TIMER.QUIET_FROM_HOUR * 60 * 60 * 1000 - 15 * 60 * 1000;
  return evening > notBeforeMs && evening < deadlineMs ? evening : null;
}

/**
 * The waiting-request reminders still to send to the business, earliest
 * first (docs/WAITING_REQUESTS.md, docs/REQUEST_REMINDERS.md §2). Only a
 * request with no price yet: every 20 minutes for two hours, then 4 hours.
 *
 * While the business waits for a photo it asked for, the waiting reminders
 * stop; they start again, counted from the photo's arrival, once it comes
 * (one sent before the ask does not use up the one after). The
 * comparison's end is a real deadline either way.
 *
 * @param {object} request A stored request.
 * @param {number} [nowMs] Now, when known: a reminder already due while it
 *   is night there waits for the morning too (one overdue since the
 *   afternoon went at 11:45 PM on 2026-12-06), or drops when the morning is
 *   past the comparison's end.
 * @return {{key: string, atMs: number}[]} key is the `reminders` field that
 *   records it: staff20mAt .. staff120mAt, staff4hAt, staffAskEndingAt.
 */
function staffReminderPlan(request, nowMs = 0) {
  if (text(request?.status, 40) !== STATUS.NEW) return [];
  const created = msOf(request, "createdAt");
  if (!created) return [];
  const zone = request.timeZone;
  const sent = request.reminders || {};
  const answerBy = askIsOpen(request) ?
    Number(request.ask?.answerByMs) || 0 : 0;
  const plan = [];
  const nightNow = nowMs > 0 && quietAdjustedMs(nowMs, zone) !== nowMs;
  const since = waitingSinceMs(request);
  const onCustomer = businessWaitsForPhoto(request);
  // Sent for this wait: once the photo has restarted the wait, a stamp from
  // before it came does not count.
  const wasSent = (key, restarts) => {
    if (!sent[key]) return false;
    if (!restarts || since <= created) return true;
    const stamp = toMillis(sent[key]);
    return !(stamp > 0 && stamp < since);
  };
  const add = (key, at, restarts = false) => {
    let atMs = at;
    if (wasSent(key, restarts) || atMs === null) return;
    if (nightNow && atMs <= nowMs) {
      atMs = quietAdjustedMs(nowMs, zone, answerBy, created);
      if (atMs === null || atMs <= nowMs) return;
    }
    if (answerBy && atMs >= answerBy) return;
    plan.push({key, atMs});
  };
  // The 20-minute steps and 4 h wait for the morning; past the comparison's
  // end they drop. A request reminded at 1 h before 12/30/2026 (staff1hAt,
  // for this wait) skips the steps up to an hour; one already reminded at
  // 4 h skips them all (they would only repeat an older wait).
  if (!onCustomer) {
    const old1h = wasSent("staff1hAt", true);
    const past4h = wasSent("staff4hAt", true);
    for (const minutes of TIMER.STAFF_REMIND_STEPS_MIN) {
      if (past4h) break;
      if (old1h && minutes <= TIMER.STAFF_REMIND_OLD_1H_MIN) continue;
      add(staffStepKey(minutes),
          quietAdjustedMs(since + minutes * 60 * 1000, zone), true);
    }
    add("staff4hAt",
        quietAdjustedMs(since + TIMER.STAFF_REMIND_4H_MS, zone), true);
  }
  if (answerBy && answerBy - TIMER.STAFF_ASK_ENDING_MS > created) {
    add("staffAskEndingAt", quietAdjustedMs(
        answerBy - TIMER.STAFF_ASK_ENDING_MS, zone, answerBy, created));
  }
  return plan.sort((a, b) => a.atMs - b.atMs);
}

/**
 * @param {number} minutes A reminder step (TIMER.STAFF_REMIND_STEPS_MIN).
 * @return {string} Its `reminders` field: staff20mAt, staff40mAt, ...
 */
function staffStepKey(minutes) {
  return `staff${minutes}mAt`;
}

/**
 * The push event of a reminder step: waiting_20m .. waiting_120m.
 *
 * @param {number} minutes The step.
 * @return {string} The event.
 */
function waitingStepEvent(minutes) {
  return `waiting_${minutes}m`;
}

/**
 * @param {string} event A request notification event.
 * @return {number} The minutes of a waiting_<N>m step; 0 for anything else.
 */
function waitingStepMinutes(event) {
  const match = /^waiting_(\d{1,4})m$/.exec(String(event || ""));
  return match ? Number(match[1]) : 0;
}

/**
 * The reminders due now, and the one push they make: the ask ending wins,
 * then 4 hours, then the latest 20-minute step (several due at once after
 * the night go as one).
 *
 * @param {object} request A stored request.
 * @param {number} nowMs Now.
 * @return {?{keys: string[], event: string, minutes: number}} event:
 *   ask_ending | waiting_4h | waiting_<N>m (minutes N, else 0); null when
 *   none is due.
 */
function dueStaffReminders(request, nowMs) {
  const due = staffReminderPlan(request, nowMs)
      .filter((r) => r.atMs <= nowMs);
  if (due.length === 0) return null;
  const keys = due.map((r) => r.key);
  if (keys.includes("staffAskEndingAt")) {
    return {keys, event: "ask_ending", minutes: 0};
  }
  if (keys.includes("staff4hAt")) {
    return {keys, event: "waiting_4h", minutes: 0};
  }
  const minutes = Math.max(...TIMER.STAFF_REMIND_STEPS_MIN
      .filter((m) => keys.includes(staffStepKey(m))));
  return {keys, event: waitingStepEvent(minutes), minutes};
}

/**
 * When an open request expires.
 *
 * @param {object} request A stored request (createdAtMs, estimate.sentAtMs,
 *   confirmedAtMs as numbers or Timestamps).
 * @return {number} Epoch ms, 0 for never (card-paid, closed).
 */
function expiryMs(request) {
  const status = text(request.status, 40);
  // A request of an open ask lives and dies with its ask.
  if (askIsOpen(request)) return 0;
  const zone = request.timeZone;
  if (status === STATUS.NEW) {
    return msOf(request, "createdAt") + TIMER.NEW_EXPIRY_MS;
  }
  if (status === STATUS.ESTIMATE_SENT) {
    const sent = toMillis(request.estimate?.sentAtMs ||
      request.estimate?.sentAt);
    return sent ? sent + TIMER.ESTIMATE_EXPIRY_MS : 0;
  }
  if (status === STATUS.CONFIRMED) {
    if (isCardPaid(request)) return 0;
    const confirmed = msOf(request, "confirmedAt");
    const day = request.handoff === HANDOFF.COLLECT ?
      text(request.pickup?.date, 10) : text(request.plannedDate, 10);
    const dayMs = dateKeyValid(day) ?
      startOfDayMs(addDays(day, TIMER.CONFIRMED_EXPIRY_DAYS + 1), zone) : 0;
    const confirmedEnd = confirmed ?
      confirmed + TIMER.CONFIRMED_EXPIRY_DAYS * DAY_MS : 0;
    return Math.max(dayMs, confirmedEnd);
  }
  return 0;
}

/**
 * When the reminder of a windowed drop-off goes out: 8 AM on the day when
 * the window starts at 11 AM or later, else 6 PM the evening before, so it
 * always arrives well before the window (the sweep runs hourly).
 *
 * @param {object} request A stored request with plannedDate and
 *   plannedWindow.
 * @return {number} Epoch ms.
 */
function dropoffReminderMs(request) {
  const hour = 60 * 60 * 1000;
  const from = minutesOf(request.plannedWindow?.from);
  if (Number.isFinite(from) && from < TIMER.DROPOFF_SAME_DAY_FROM_MIN) {
    return startOfDayMs(addDays(request.plannedDate, -1), request.timeZone) +
      TIMER.DROPOFF_EVENING_BEFORE_HOUR * hour;
  }
  return startOfDayMs(request.plannedDate, request.timeZone) +
    TIMER.DROPOFF_MORNING_HOUR * hour;
}

/**
 * The next thing the sweep must do for a request, and when.
 *
 * @param {object} request A stored request (as it will be written).
 * @param {object} [extra] {lineArrivedAtMs} for a received request whose
 *   line is ready for pickup; {nowMs} from the sweep, so a reminder due at
 *   night moves to the morning instead of holding up the other timers.
 * @return {{action: string, atMs: number}|null} null: nothing, ever.
 */
function nextTimer(request, extra = {}) {
  const status = text(request.status, 40);
  const reminders = request.reminders || {};
  const candidates = [];
  const expires = expiryMs(request);
  if (expires) candidates.push({action: ACTION.EXPIRE, atMs: expires});
  const driven = askIsOpen(request);
  if (status === STATUS.NEW && !reminders.staffAlert3dAt && !driven) {
    candidates.push({action: ACTION.STAFF_ALERT,
      atMs: msOf(request, "createdAt") + TIMER.NEW_ALERT_MS});
  }
  const remind = staffReminderPlan(request, Number(extra.nowMs) || 0)[0];
  if (remind) candidates.push({action: ACTION.STAFF_REMIND, atMs: remind.atMs});
  if (status === STATUS.ESTIMATE_SENT && !reminders.estimate24hAt &&
      !driven) {
    const sent = toMillis(request.estimate?.sentAtMs ||
      request.estimate?.sentAt);
    if (sent) {
      candidates.push({action: ACTION.ESTIMATE_REMINDER,
        atMs: sent + TIMER.ESTIMATE_REMINDER_MS});
    }
  }
  const windowed = Boolean(request.plannedWindow?.from);
  if (status === STATUS.CONFIRMED && request.handoff === HANDOFF.BRING_IN &&
      windowed && !isCardPaid(request) &&
      dateKeyValid(text(request.plannedDate, 10))) {
    // Ahead of the window (dropoffReminderMs), only when the day and window
    // were chosen before that moment: someone who confirmed or picked a new
    // time after it has just seen the plan. And 10 AM the day after if they
    // did not come.
    const remindAt = dropoffReminderMs(request);
    const chosenAt = Math.max(
        toMillis(request.confirmedAtMs || request.confirmedAt) || 0,
        toMillis(request.plannedSetAtMs) || 0);
    if (!reminders.dropoffTodayAt && (!chosenAt || chosenAt < remindAt)) {
      candidates.push({action: ACTION.DROPOFF_TODAY, atMs: remindAt});
    }
    if (!reminders.stillComingAt) {
      candidates.push({action: ACTION.STILL_COMING,
        atMs: startOfDayMs(addDays(request.plannedDate, 1),
            request.timeZone) + 10 * 60 * 60 * 1000});
    }
  }
  if (status === STATUS.CONFIRMED && request.handoff === HANDOFF.BRING_IN &&
      !windowed && !reminders.dropoff3dAt && !isCardPaid(request) &&
      dateKeyValid(text(request.plannedDate, 10))) {
    // Three days after the planned day: the morning of plannedDate + 3, in
    // the business's zone (9 AM so nobody is woken).
    const day = addDays(request.plannedDate, TIMER.DROPOFF_REMINDER_DAYS);
    candidates.push({action: ACTION.DROPOFF_REMINDER,
      atMs: startOfDayMs(day, request.timeZone) + 9 * 60 * 60 * 1000});
  }
  const hasPhotos = (request.pieces || [])
      .some((p) => Array.isArray(p.photoPaths) && p.photoPaths.length > 0);
  if (hasPhotos && !request.photosDeletedAt) {
    if (status === STATUS.RECEIVED) {
      candidates.push(extra.lineArrivedAtMs ?
        {action: ACTION.DELETE_PHOTOS,
          atMs: extra.lineArrivedAtMs + TIMER.PHOTO_RETENTION_MS} :
        {action: ACTION.CHECK_PHOTOS,
          atMs: Math.max(msOf(request, "receivedAt"),
              toMillis(extra.checkedAtMs)) + TIMER.PHOTO_RECHECK_MS});
    } else if (!isOpenStatus(status)) {
      const closed = msOf(request, "closedAt");
      candidates.push({action: ACTION.DELETE_PHOTOS,
        atMs: (closed || 0) + TIMER.PHOTO_RETENTION_MS});
    }
  }
  if (candidates.length === 0) return null;
  // Reminders before expiry when both fall due: sorting by time, ties to the
  // non-expiry action.
  candidates.sort((a, b) => a.atMs - b.atMs ||
    (a.action === ACTION.EXPIRE ? 1 : 0) -
      (b.action === ACTION.EXPIRE ? 1 : 0));
  return candidates[0];
}

// ---------------------------------------------------------------------------
// Words: pieces, money, hours - for WhatsApp (both languages) and History.
// ---------------------------------------------------------------------------

const KIND_WORDS = Object.freeze({
  en: {barrel: ["barrel", "barrels"], box: ["box", "boxes"],
    other: ["item", "items"], car: ["car", "cars"]},
  fr: {barrel: ["baril", "barils"], box: ["carton", "cartons"],
    other: ["article", "articles"], car: ["voiture", "voitures"]},
});

/**
 * @param {object[]} pieces Stored pieces.
 * @param {"en"|"fr"} language The language.
 * @return {string} e.g. "2 barrels, 1 box, 1 item" / "2 barils, 1 carton,
 *   1 article".
 */
function describePieces(pieces, language) {
  const words = KIND_WORDS[language === "fr" ? "fr" : "en"];
  const counts = {barrel: 0, box: 0, other: 0, car: 0};
  for (const piece of Array.isArray(pieces) ? pieces : []) {
    if (counts[piece?.kind] !== undefined) counts[piece.kind] += 1;
  }
  // Cars first: it is the one thing a business reads before the rest.
  return ["car", ...PIECE_KINDS.filter((kind) => kind !== "car")]
      .filter((kind) => counts[kind] > 0)
      .map((kind) => `${counts[kind]} ${words[kind][counts[kind] === 1 ? 0 :
        1]}`)
      .join(", ");
}

/**
 * @param {number} cents Money.
 * @param {"en"|"fr"} language The language.
 * @return {string} "$1,250.00" / "1 250,00 $".
 */
function moneyText(cents, language) {
  const value = Math.max(0, Number(cents) || 0) / 100;
  const [whole, part] = value.toFixed(2).split(".");
  if (language === "fr") {
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${part} $`;
  }
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${part}`;
}

const DAY_WORDS = Object.freeze({
  en: {mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri",
    sat: "Sat", sun: "Sun"},
  fr: {mon: "lun.", tue: "mar.", wed: "mer.", thu: "jeu.", fri: "ven.",
    sat: "sam.", sun: "dim."},
});

/**
 * @param {string} hhmm "14:30".
 * @param {"en"|"fr"} language The language.
 * @return {string} "2:30 PM" / "14 h 30".
 */
function clockText(hhmm, language) {
  const [h, m] = hhmm.split(":").map(Number);
  if (language === "fr") return `${h} h ${String(m).padStart(2, "0")}`;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * A week of hours in one line, consecutive days with the same hours joined.
 *
 * @param {object} week {mon..sun: {open, from, to}}.
 * @param {"en"|"fr"} language The language.
 * @return {string} "Mon–Fri 9:00 AM–6:00 PM, Sat 10:00 AM–2:00 PM".
 */
function hoursText(week, language) {
  const lang = language === "fr" ? "fr" : "en";
  if (!weekHasHours(week)) {
    return lang === "fr" ? "sur rendez-vous" : "by appointment";
  }
  const groups = [];
  for (const day of WEEK_DAYS) {
    const value = week[day];
    if (!value?.open) continue;
    const key = `${value.from}-${value.to}`;
    const last = groups[groups.length - 1];
    const previousDay = WEEK_DAYS[WEEK_DAYS.indexOf(day) - 1];
    if (last && last.key === key && last.days[last.days.length - 1] ===
        previousDay) {
      last.days.push(day);
    } else {
      groups.push({key, days: [day], from: value.from, to: value.to});
    }
  }
  return groups.map((group) => {
    const first = DAY_WORDS[lang][group.days[0]];
    const last = DAY_WORDS[lang][group.days[group.days.length - 1]];
    const days = group.days.length === 1 ? first : `${first}–${last}`;
    return `${days} ${clockText(group.from, lang)}–${clockText(group.to,
        lang)}`;
  }).join(", ");
}

/**
 * The estimate's total for a message, with the saving when there is a real
 * one (docs/PRICE_CLARITY.md): "$270.00 (you save $30.00)". Fits the 40
 * characters of the TOTAL variables.
 *
 * @param {object} request The stored request.
 * @param {number} total Cents.
 * @param {string} lang "en" | "fr".
 * @return {string} The text.
 */
function totalWithSaving(request, total, lang) {
  const perKg = request.estimate?.perKg;
  if (perKg && packagePerKg.weightUnknown(request.estimate)) {
    return packagePerKg.perKgShort(perKg, lang);
  }
  if (perKg) {
    return `${moneyText(total, lang)} (${lang === "fr" ?
      "définitif après la pesée" : "final after weighing"})`;
  }
  const saved = estimateDisplay.estimateSavings(request.estimate).savedCents;
  if (!(saved > 0)) return moneyText(total, lang);
  return lang === "fr" ?
    `${moneyText(total, "fr")} (économie ${moneyText(saved, "fr")})` :
    `${moneyText(total, "en")} (you save ${moneyText(saved, "en")})`;
}

/**
 * The values a request message fills (whatsapp_templates.js REQUEST_*).
 *
 * @param {object} request The stored request.
 * @param {object} args {destinationFr, hours (week or null)}.
 * @return {object} By request VARIABLE name.
 */
function requestMessageValues(request, args = {}) {
  const total = Number(request.estimate?.totalCents);
  const hours = args.hours || request.location?.hours || null;
  // The reminder ahead of a drop-off names the window the customer chose,
  // and the day as it is when the message goes out: it is sent the evening
  // before for a morning window.
  const slot = args.update === ACTION.DROPOFF_TODAY &&
    request.plannedWindow?.from ? request.plannedWindow : null;
  const sentOn = dateKeyIn(Number(args.nowMs) || Date.now(),
      request.timeZone);
  const planned = text(request.plannedDate, 10);
  const dayText = (lang) => {
    if (!dateKeyValid(planned) || planned === sentOn) {
      return lang === "fr" ? "aujourd'hui" : "today";
    }
    if (planned === addDays(sentOn, 1)) {
      return lang === "fr" ? "demain" : "tomorrow";
    }
    const [y, m, d] = planned.split("-").map(Number);
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US",
        {weekday: "short", month: "short", day: "numeric", timeZone: "UTC"})
        .format(new Date(Date.UTC(y, m - 1, d)));
  };
  const slotText = (lang) => slot ? `${dayText(lang)}, ` +
    `${clockText(slot.from, lang)}–${clockText(slot.to, lang)}` : "";
  // Guinea -> USA (docs/GUINEA_TO_USA.md): the request's messages go to
  // whoever filled the form, and say where in the USA it lands. Loaded here,
  // not at the top: to_us_route.js loads this module.
  const toUs = require("./to_us_route");
  const reverse = toUs.isToUs(request);
  return {
    name: reverse ? text(toUs.customerOf(request).name, 60) :
      text(request.sender?.name, 60),
    business: text(shownBusinessName(request, "en"), 80),
    businessFr: text(shownBusinessName(request, "fr"), 80),
    totalEn: Number.isFinite(total) ? totalWithSaving(request, total, "en") :
      "",
    totalFr: Number.isFinite(total) ? totalWithSaving(request, total, "fr") :
      "",
    piecesEn: describePieces(request.pieces, "en"),
    piecesFr: describePieces(request.pieces, "fr"),
    destinationEn: reverse ? text(toUs.destinationText(request, "en"), 80) :
      text(request.destinationCountryName, 80),
    destinationFr: reverse ? text(toUs.destinationText(request, "fr"), 80) :
      text(args.destinationFr || request.destinationCountryName, 80),
    hoursEn: slot ? slotText("en") : (hours ? hoursText(hours, "en") : ""),
    hoursFr: slot ? slotText("fr") : (hours ? hoursText(hours, "fr") : ""),
    requestCode: text(customerCodeOf(request), 20),
    token: text(request.token, 80),
  };
}

// ---------------------------------------------------------------------------
// What the customer's /e/ page may see.
// ---------------------------------------------------------------------------

const iso = (value) => {
  const ms = toMillis(value);
  return ms ? new Date(ms).toISOString() : "";
};

/**
 * The customer's view of a request (the token is the capability): no phone
 * numbers, no photos, no staff names, no lock.
 *
 * @param {string} id The request id.
 * @param {object} request The stored request.
 * @param {object} business The business document (or {}).
 * @param {object} [extra] {hours} the drop-off location's current hours;
 *   {bargain, nowMs} the business's bargain setting and now.
 * @return {object} The PublicRequest of §8.5.
 */
function publicRequestView(id, request, business = {}, extra = {}) {
  const estimate = request.estimate && typeof request.estimate === "object" ?
    request.estimate : null;
  return {
    id,
    // A request Laawol handles is known to the customer by its L- code.
    code: text(customerCodeOf(request), 20),
    status: text(request.status, 40),
    handoff: text(request.handoff, 20),
    language: text(request.language, 5) || "en",
    // Voice and typed messages (docs/REQUEST_VOICE.md): a summary and
    // whether the conversation is still open.
    ...requestMessages.viewFields(request, extra.nowMs || Date.now()),
    business: nameHidden(request) ? {id: "",
      name: shownBusinessName(request, request.language), phone: "",
      anonymous: true} : {
        id: text(request.businessId, 128),
        name: text(business.name || request.businessName, 120),
        // The number for the request's country (docs/BUSINESS_NUMBERS.md).
        phone: text(phoneForCountry(business, requestCountryOf(request)),
            40),
      },
    destination: {id: text(request.destinationCountryId, 60),
      name: text(request.destinationCountryName, 120)},
    // A hidden company's office would say who it is (Guinea -> USA).
    location: request.location && !(request.toUs && nameHidden(request)) ? {
      id: text(request.location.id, 120),
      label: text(request.location.label, 120),
      address: text(request.location.address, 300),
      hours: extra.hours || null,
    } : null,
    plannedDate: text(request.plannedDate, 10),
    plannedWindow: request.plannedWindow?.from ? {
      from: text(request.plannedWindow.from, 5),
      to: text(request.plannedWindow.to, 5)} : null,
    // A business with no hours of its own: no day, it contacts the customer.
    handoffToArrange: request.handoffToArrange === true,
    shipMode: request.shipMode === "air" ? "air" : "sea",
    // "When do you need it?" (docs/ARRIVE_BY.md); null without one.
    neededBy: request.neededBy && arriveBy.keyValid(request.neededBy.date) ?
      {date: request.neededBy.date,
        reason: arriveBy.REASONS.includes(request.neededBy.reason) ?
          request.neededBy.reason : "date"} : null,
    pickup: request.pickup ? {
      address: text(request.pickup.address, LIMIT.ADDRESS),
      date: text(request.pickup.date, 10),
      window: text(request.pickup.window, 20),
      note: text(request.pickup.note, LIMIT.NOTE),
      feeCents: Number.isInteger(request.pickup.feeCents) ?
        request.pickup.feeCents : null,
    } : null,
    sender: {name: text(request.sender?.name, LIMIT.NAME)},
    receiver: {name: text(request.receiver?.name, LIMIT.NAME)},
    pieces: (request.pieces || []).map((p) => ({
      id: text(p.id, 10),
      kind: text(p.kind, 20),
      description: text(p.description, LIMIT.DESCRIPTION),
      sizeIn: p.sizeIn || null,
      boxSize: text(p.boxSize, 10),
      dimsIn: p.dimsIn || null,
      photoCount: Array.isArray(p.photoPaths) ? p.photoPaths.length : 0,
      ...carView(p.car),
      ...(p.inside && typeof p.inside === "object" ? {inside: p.inside} : {}),
      // How the price list priced it (docs/PACKAGE_PRICE_LIST.md): the
      // page explains "up to 2 lb each" and "weighed at drop-off".
      price: p.price && typeof p.price === "object" ? {
        source: text(p.price.source, 10),
        boxSize: text(p.price.boxSize, 10),
        label: text(p.price.label, 60),
        quantity: Number(p.price.quantity) || 1,
        unitCents: Number.isInteger(p.price.unitCents) ?
          p.price.unitCents : null,
        includedLb: Number(p.price.includedLb) || 0,
        perLbCents: Number.isInteger(p.price.perLbCents) ?
          p.price.perLbCents : null,
        weightLb: Number(p.price.weightLb) || null,
        // Kilos only: includedLb and weightLb above are in this unit.
        ...(p.price.unit === "kg" ? {unit: "kg"} : {}),
      } : null,
    })),
    estimate: estimate ? {
      version: estimateVersion(request),
      totalCents: Number(estimate.totalCents) || 0,
      pieces: (estimate.pieces || []).filter((row) =>
        row?.declined !== true).map((row) => ({id: text(row.id, 10),
        cents: Number(row.cents) || 0})),
      // "We cannot take this" and a raised price with its reason
      // (docs/REQUEST_FIXES.md).
      declined: declinedView(request),
      raises: raisesOf(request),
      // docs/PRICE_CLARITY.md: Free lines, quoted lines, the normal price
      // and what the customer saves; one total hides the line prices.
      // "Laawol gets my best price": the final price only.
      clarity: handledOf(request) ?
        estimateDisplay.withoutSavings(
            estimateDisplay.estimateClarityView(estimate)) :
        estimateDisplay.estimateClarityView(estimate),
      // docs/DISCOUNT_FOR_EVERYTHING.md: what "I will send less" may keep
      // (null: not offered), and the change the customer already made.
      sendLess: sendLessOptions(request),
      listChange: estimate.listChange &&
          typeof estimate.listChange === "object" ? {
            savedCents: Number(estimate.listChange.savedCents) || 0,
            fromTotalCents: Number(estimate.listChange.fromTotalCents) || 0,
          } : null,
      pickupFeeCents: Number(estimate.pickupFeeCents) || 0,
      pickupSchedule: estimate.pickupSchedule || null,
      perKg: packagePerKg.perKgView(estimate),
      note: estimate.perKg && extra.perKgAware !== true ?
        [packagePerKg.plainNote(estimate, request.language),
          text(estimate.note, LIMIT.NOTE)].filter(Boolean).join(" ") :
        text(estimate.note, LIMIT.NOTE),
      sentAt: iso(estimate.sentAtMs || estimate.sentAt),
      // "Arrives in about" (docs/ARRIVE_BY.md): transit, canMeet, arrival
      // {from, to, text}; all null on a price from before it.
      ...arriveBy.offerFields(request, estimate,
          Number(extra.nowMs) || Date.now()),
    } : null,
    // What the scale said (docs/PRICE_PER_KG.md), once received.
    weighed: request.weighed && typeof request.weighed === "object" ? {
      tenths: Number(request.weighed.tenths) || 0,
      kgCents: request.weighed.kgCents ?? null,
      rateCents: request.weighed.rateCents ?? null,
      lowerUsed: request.weighed.lowerUsed === true,
      devicesCents: Number(request.weighed.devicesCents) || 0,
      ...packagePerKg.devicesView(request.weighed.devices),
      totalCents: request.weighed.totalCents ?? null,
      lowerFromTenths: estimate?.perKg?.lower?.fromTenths ?? null,
      hasPhoto: Boolean(request.weighed.photoPath),
    } : null,
    confirmedVersion: Number.isInteger(request.confirmedVersion) ?
      request.confirmedVersion : null,
    confirmedAt: iso(request.confirmedAtMs || request.confirmedAt),
    confirmedVia: text(request.confirmedVia, 20),
    priceDropped: request.priceDropped === true,
    declineReason: text(request.declineReason, LIMIT.REASON),
    expiresAt: iso(request.expiresAtMs || request.expiresAt),
    payment: {
      timing: text(request.payment?.timing, 20) || "at_handoff",
      paidCents: Number(request.payment?.paidCents) || 0,
    },
    trackingCode: text(request.trackingCode, 40),
    // The photo the business asked for ("Ask for a photo").
    photoAsk: publicPhotoAsk(request),
    // One entry per line Received made (a package and each car): a car gets
    // its own code (docs/ONE_DOOR.md section 5). Absent on older requests.
    lines: receivedLinesView(request.receivedLines),
    receivedAt: iso(request.receivedAtMs || request.receivedAt),
    timeZone: businessTimeZone(request.timeZone),
    // "Ask for a better price" (docs/ASK_DISCOUNT.md).
    ...packageBargain.bargainView(request, extra.bargain,
        Number(extra.nowMs) || Date.now()),
    // Guinea -> USA (docs/GUINEA_TO_USA.md §4.4): the route, who started it,
    // who pays, the drop-off office and the arrival city. Nothing on any
    // other request.
    ...require("./to_us_route").publicView(request),
  };
}

/**
 * The staff sections whose holders are told about a request (and who ring
 * for it): the Containers section, always. A request to a business that
 * takes cars only (`carsOnly`) also goes to the staff with the Transport
 * section - the people who work its cars (docs/ONE_DOOR.md section 9). The
 * owner is always told.
 *
 * @param {object} request The stored request.
 * @return {string[]} The sections: any one of them is enough.
 */
function requestAlertSections(request) {
  return request && request.carsOnly === true ?
    ["containers", "transport"] : ["containers"];
}

/**
 * The lines a received request became, as the customer's page shows them.
 *
 * @param {*} raw The stored `receivedLines`.
 * @return {Array<{trackingCode: string, kind: string, label: string}>}
 *   Each line's code, "package" or "car", and what it holds.
 */
function receivedLinesView(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 25).map((entry) => ({
    trackingCode: text(entry?.trackingCode, 40),
    kind: entry?.kind === "car" ? "car" : "package",
    label: text(entry?.label, 160),
  })).filter((entry) => entry.trackingCode);
}

// ---------------------------------------------------------------------------
// Card barrel orders (§8.10).
// ---------------------------------------------------------------------------

/**
 * Whether a barrel shipment's update ends its card request.
 *
 * @param {object} shipment The barrelShipments document after the write.
 * @return {boolean} Cancelled or refunded.
 */
function shipmentEndsCardRequest(shipment) {
  const ended = ["cancelled", "canceled", "refunded"];
  return ended.includes(text(shipment?.status, 40)) ||
    ended.includes(text(shipment?.paymentStatus, 40));
}

/**
 * The confirmed request a paid card barrel shipment becomes.
 *
 * @param {object} shipment The barrelShipments document.
 * @param {object} args {shipmentId, businessName, nowMs, timeZone}.
 * @return {object} The request body (without code/token/timestamps).
 */
function cardRequestFromShipment(shipment, args) {
  const quantity = Math.max(1, Math.min(LIMIT.PIECES,
      Math.trunc(Number(shipment.quantity) || 1)));
  const unitFromFee = Math.round(Number(shipment.unitShippingFee || 0) * 100);
  const lineCents = Math.round(Number(shipment.shippingFee || 0) * 100);
  const unitCents = unitFromFee > 0 ? unitFromFee :
    (lineCents > 0 ? Math.round(lineCents / quantity) : 0);
  const chargedCents = Number.isInteger(shipment.cardChargeAmountCents) ?
    shipment.cardChargeAmountCents :
    Math.round(Number(shipment.price || 0) * 100);
  const pieces = Array.from({length: quantity}, (_, i) => ({
    id: `p${i + 1}`, kind: "barrel", description: "", sizeIn: null,
    photoPaths: [], estimateCents: unitCents,
  }));
  const collect = shipment.pickupRequested === true;
  const barrelsCents = unitCents * quantity;
  const pickupFeeCents = collect ? Math.max(0, chargedCents - barrelsCents) :
    0;
  const totalCents = barrelsCents + pickupFeeCents;
  const pickupMs = toMillis(shipment.pickupDateTime);
  const estimate = {
    version: 1,
    totalCents,
    pieces: pieces.map((p) => ({id: p.id, cents: unitCents})),
    pickupFeeCents,
    pickupSchedule: null,
    note: "",
    sentByUid: "",
    sentByName: "",
    sentAtMs: args.nowMs,
    auto: true,
  };
  return {
    businessId: text(shipment.businessId, 128),
    businessName: text(args.businessName || shipment.businessName, 120),
    handoff: collect ? HANDOFF.COLLECT : HANDOFF.BRING_IN,
    locationId: text(shipment.officeLocationId, 120),
    location: collect ? null : {
      id: text(shipment.officeLocationId, 120),
      label: text(shipment.officeLocationLabel, 120),
      address: text(shipment.pickupAddress, 300),
    },
    plannedDate: "",
    pickup: collect ? {
      address: text(shipment.pickupAddress, LIMIT.ADDRESS),
      date: pickupMs ? dateKeyIn(pickupMs, args.timeZone) : "",
      window: "",
      note: "",
    } : null,
    sender: {
      name: text(shipment.senderName || shipment.customerName, LIMIT.NAME),
      phoneE164: e164(shipment.customerPhone),
      ...(text(shipment.customerUid, 128) && shipment.isGuest !== true ?
        {uid: text(shipment.customerUid, 128)} : {}),
    },
    receiver: {name: text(shipment.receiverName, LIMIT.NAME),
      phoneE164: e164(shipment.receiverPhone)},
    submittedByUid: text(shipment.customerUid, 128),
    destinationCountryId: text(shipment.destinationCountryId, 60),
    destinationCountryName: text(shipment.destinationCountryName, 120),
    pieces,
    ...pieceCounts(pieces),
    status: STATUS.CONFIRMED,
    estimate,
    estimateHistory: [estimate],
    confirmedVersion: 1,
    confirmedTotalCents: totalCents,
    confirmedVia: CONFIRMED_VIA.CARD,
    priceDropped: false,
    lock: null,
    reminders: {},
    lineId: "",
    trackingCode: "",
    payment: {timing: "card",
      paidCents: chargedCents > 0 ? chargedCents : totalCents},
    cardOrder: {orderId: text(shipment.orderId, 128),
      shipmentId: text(args.shipmentId, 128)},
    language: "en",
    idempotencyKey: "",
    declineReason: "",
    whatsapp: null,
    whatsappUnreachable: false,
    timeZone: businessTimeZone(args.timeZone),
  };
}

// ---------------------------------------------------------------------------
// Staff notifications (§8.7).
// ---------------------------------------------------------------------------

/**
 * How a request travels, for the business (docs/REQUEST_REMINDERS.md §3):
 * "air" when the customer chose air or the request comes to the USA
 * (direction to_us is always air), else "sea" (missing = sea).
 *
 * @param {object} request A stored request.
 * @return {"air"|"sea"} The mode.
 */
function requestShipMode(request) {
  if (text(request?.direction, 20) === "to_us") return "air";
  return text(request?.shipMode, 10) === "air" ? "air" : "sea";
}

/**
 * The start of every push and bell title a business gets about a request,
 * so a company that ships both ways never misreads one.
 *
 * @param {object} request A stored request.
 * @param {"en"|"fr"} language The reader's language.
 * @return {string} "✈️ AIR · ", "✈️ AVION · ", "🚢 SEA · " or "🚢 MER · ".
 */
function shipModeTitlePrefix(request, language) {
  const fr = language === "fr";
  return requestShipMode(request) === "air" ?
    (fr ? "✈️ AVION · " : "✈️ AIR · ") :
    (fr ? "🚢 MER · " : "🚢 SEA · ");
}

/**
 * The business's words with the mode in front of the title. Idempotent:
 * a title that already starts with the mode is left as it is. Customers'
 * words never pass through here.
 *
 * @param {{title: string, body: string}} words The push words.
 * @param {object} request The stored request.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}} The words with the mode.
 */
function withShipModeTitle(words, request, language) {
  const prefix = shipModeTitlePrefix(request, language);
  const title = String(words?.title || "");
  if (title.startsWith(prefix)) return {...words, title};
  return {...words, title: `${prefix}${title}`};
}

/**
 * The title of a 20-minute reminder (docs/REQUEST_REMINDERS.md §2).
 *
 * @param {number} minutes Minutes since the wait started.
 * @param {boolean} fr French.
 * @return {string} "Waiting 20 min for your price", 120 -> "2 hours".
 */
function waitingStepTitle(minutes, fr) {
  if (minutes > 0 && minutes % 60 === 0 && minutes >= 120) {
    const hours = minutes / 60;
    return fr ? `En attente de votre prix depuis ${hours} heures` :
      `Waiting ${hours} hours for your price`;
  }
  return fr ? `En attente de votre prix depuis ${minutes} min` :
    `Waiting ${minutes} min for your price`;
}

/**
 * The bell + push for one event, in the reader's language.
 *
 * @param {string} event new | confirmed | customer_declined | stale_new |
 *   card_paid.
 * @param {object} request The stored request.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}}
 */
function requestNotificationText(event, request, language) {
  const fr = language === "fr";
  const who = text(request.sender?.name, 60) || (fr ? "Un client" :
    "A customer");
  const what = describePieces(request.pieces, fr ? "fr" : "en");
  const code = text(request.code, 20);
  const tail = [what, code].filter(Boolean).join(" · ");
  switch (event) {
    case "confirmed":
      return {title: fr ? "Estimation acceptée" : "Estimate confirmed",
        body: `${who} · ${tail}`};
    case "customer_declined":
      return {title: fr ? "Estimation refusée" : "Estimate declined",
        body: `${who} · ${tail}`};
    case "stale_new":
      return {title: fr ? "Demande sans estimation depuis 3 jours" :
        "Request waiting 3 days for an estimate", body: `${who} · ${tail}`};
    case "waiting_1h":
      // Still used by the super admin's "Remind the companies".
      return {title: fr ? "Un client attend votre prix" :
        "A customer is waiting for your price", body: `${who} · ${tail}`};
    case "waiting_20m":
    case "waiting_40m":
    case "waiting_60m":
    case "waiting_80m":
    case "waiting_100m":
    case "waiting_120m":
      return {title: waitingStepTitle(waitingStepMinutes(event), fr),
        body: `${who} · ${tail}`};
    case "waiting_4h":
      return {title: fr ? "Toujours sans prix depuis 4 heures" :
        "Still no price after 4 hours", body: `${who} · ${tail}`};
    case "ask_ending":
      return {title: fr ? "Plus que 2 heures pour envoyer votre prix" :
        "2 hours left to send your price", body: fr ?
        `${who} compare les prix · ${tail}` :
        `${who} is comparing prices · ${tail}`};
    case "card_paid":
      return {title: fr ? "Barils payés en ligne" : "Barrels paid online",
        body: `${who} · ${tail}`};
    case "sent_less":
      // The customer took items off a list whose discount was for
      // everything: the rest is back at the normal price.
      return {title: fr ? "Le client envoie moins" :
        "The customer is sending less", body: fr ?
        `${who} · prix normal ${moneyText(
            Number(request.estimate?.totalCents) || 0, "fr")} · ${code}` :
        `${who} · normal price ${moneyText(
            Number(request.estimate?.totalCents) || 0, "en")} · ${code}`};
    case "photo_added":
      return {title: fr ? "Photo ajoutée par le client" :
        "Customer added the photo", body: fr ?
        `${who} a ajouté la photo demandée — demande ${code}` :
        `${who} added the photo you asked for — request ${code}`};
    default:
      // A Guinea -> USA request says its route in the title, so staff see
      // at once it is the reverse trip (docs/GUINEA_TO_USA.md §6).
      if (text(request?.direction, 20) === "to_us") {
        const route = require("./to_us_route").routeText(request,
            fr ? "fr" : "en");
        return {title: fr ? `Nouvelle demande ${route}` :
          `New request ${route}`, body: `${who} · ${tail}`};
      }
      return {title: fr ? "Nouvelle demande d'envoi" : "New package request",
        body: `${who} · ${tail}`};
  }
}

module.exports = {
  questionPhotoAsk,
  RAISE_REASONS,
  RAISE_TEXT_MAX,
  declinedPieceIds,
  raiseDecision,
  raisesOf,
  takenPlan,
  declinedView,
  sendLessOptions,
  sendLessPlan,
  receivedLinesView,
  requestAlertSections,
  shipsBySeaOf,
  normalizeRequestCode,
  staffReminderPlan,
  dueStaffReminders,
  staffStepKey,
  waitingStepEvent,
  waitingStepMinutes,
  requestShipMode,
  shipModeTitlePrefix,
  withShipModeTitle,
  quietAdjustedMs,
  STATUS,
  STATUSES,
  OPEN_STATUSES,
  HANDOFF,
  HANDOFFS,
  PIECE_KINDS,
  cleanCar,
  carView,
  CAR_TRANSPORTS,
  PICKUP_WINDOWS,
  WEEK_DAYS,
  CONFIRMED_VIA,
  DEFAULT_TIME_ZONE,
  LIMIT,
  TIMER,
  ACTION,
  PHOTO_ROOT,
  PHOTO_CONTENT_TYPES,
  PHOTO_MAX_BYTES,
  REQUEST_MESSAGES: Object.freeze({...REQUEST_MESSAGES, ...ASK_MESSAGES,
    ...packageBargain.BARGAIN_MESSAGES,
    ...require("./laawol_handles").HANDLES_MESSAGES}),
  e164,
  US_STATE_CODES,
  isOpenStatus,
  REQUEST_RECEIVED_UPDATE,
  requestMessageSkipReason,
  dropoffReminderMs,
  isCardPaid,
  businessTimeZone,
  dateKeyIn,
  dateKeyValid,
  addDays,
  weekdayOf,
  startOfDayMs,
  zoneOffsetMs,
  pickableDate,
  slugFromName,
  slugValid,
  slugCandidate,
  cleanWeek,
  weekHasHours,
  validateRequestSettings,
  requestSettingsOf,
  areaOf,
  bringInLocations,
  requestOption,
  photoPathValid,
  photoMetadataValid,
  cleanSize,
  cleanPieces,
  cleanWindow,
  cleanWhen,
  askIsOpen,
  rescheduleDecision,
  minutesOf,
  comparisonFields,
  fliesTo,
  SHIP_MODES,
  CHANNELS,
  CAR_PHOTO_CHANNELS,
  pieceCounts,
  validateSubmission,
  automaticEstimate,
  estimateVersion,
  cleanEstimateInput,
  estimateSendRefusal,
  statusAfterEstimate,
  lockState,
  lockDecision,
  confirmDecision,
  customerDeclineDecision,
  staffCloseRefusal,
  cleanReason,
  appendHistory,
  toMillis,
  msOf,
  expiryMs,
  nextTimer,
  describePieces,
  moneyText,
  hoursText,
  requestMessageValues,
  publicRequestView,
  shipmentEndsCardRequest,
  cardRequestFromShipment,
  requestNotificationText,
  PHOTO_ASK,
  waitingForPhoto,
  businessWaitsForPhoto,
  waitingSinceMs,
  photoAskDecision,
  photoLaterAsk,
  photoLaterHistory,
  photoReminderDecision,
  photoReminderPushText,
  siblingPieceId,
  outsideQuietHours,
  addPhotoDecision,
  imageTypeOfBytes,
  cleanPhotoUpload,
  cleanPhotoBytes,
  photoAskTargetForPhone,
  photoAskReplyText,
  photoAskPiecesText,
  photoAskPushText,
  publicPhotoAsk,
  photoAskSessionText,
  pieceTitle,
  photoAskTemplateTexts,
};
