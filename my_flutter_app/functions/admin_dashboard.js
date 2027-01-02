"use strict";

/**
 * The super admins' dashboard (docs/ADMIN_DASHBOARD.md): what customers and
 * companies did on Laawol over 7, 30 or 90 New York days, against the same
 * length just before.
 *
 * Pure: no Firestore and no clock (`nowMs` is passed in). console_totals.js
 * reads the records and caches the answer; every figure is decided here and
 * unit-tested (test/admin-dashboard.test.js).
 *
 * Rules held everywhere: test records are left out, one ask to several
 * companies is one request, a package split over several containers is one
 * package, and no phone number is ever in the answer.
 */

const adminRequests = require("./admin_requests");
const insights = require("./insights");
const packagePerKg = require("./package_per_kg");
const {testSets} = require("./new_accounts");
const {ADDED_BY, accountAddedBy} = require("./people_origin");
const countryWaitlist = require("./country_waitlist");
const {zonedDayKey} = require("./console_summaries");
const {FIRST_DAY: FIRST_DOWNLOAD_DAY} = require("./app_downloads");
const {addDays, dateKeyIn, startOfDayMs, zoneOffsetMs} =
  require("./package_requests");

const VIEW = "dashboard";
const ZONE = "America/New_York";
const DAY_CHOICES = Object.freeze([7, 30, 90]);
const DEFAULT_DAYS = 30;
/** "Customers who came back" and "when they send" always look this far. */
const LONG_DAYS = 90;
const ACTIVITY_MAX = 40;
const WAITLIST_MAX = 12;
const {DAY_MS, num, ms, pct, median} = insights;

const KIND = Object.freeze({
  REQUEST_SENT: "request_sent",
  PRICE_SENT: "price_sent",
  ACCEPTED: "accepted",
  REFUSED: "refused",
  CUSTOMER_REFUSED: "customer_refused",
  ACCOUNT: "account",
  PACKAGES: "packages",
  // Packages a company received from customers' requests.
  RECEIVED: "received",
  APPLICATION: "application",
  WAITLIST: "waitlist",
});

// One formatter for every request: building one per record is the slow part.
const WEEK_HOUR = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE, weekday: "short", hour: "2-digit", hourCycle: "h23"});
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ---------------------------------------------------------------------------
// Small helpers.
// ---------------------------------------------------------------------------

/**
 * @param {*} value Anything.
 * @param {number} [max] Longest kept.
 * @return {string} Trimmed text.
 */
function text(value, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Words people typed, with any phone number in them taken out: seven digits
 * or more in a row, spaced or dashed or not (as package_asks.hasContact).
 *
 * @param {*} value Anything.
 * @param {number} [max] Longest kept.
 * @return {string} The words.
 */
function withoutNumbers(value, max = 160) {
  return text(value, 1000)
      .replace(/\+?\(?\d(?:[\s().-]{0,3}\d)*/g, (run) =>
        run.replace(/\D/g, "").length >= 7 ? "" : run)
      .replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * @param {number} atMs An instant, 0 for unknown.
 * @param {{fromMs: number, toMs: number}} span Both ends included.
 * @return {boolean} Whether it falls in the span.
 */
function inSpan(atMs, span) {
  return atMs >= span.fromMs && atMs <= span.toMs;
}

/**
 * @param {*} value The days asked for.
 * @return {number} 7, 30 or 90; 30 for anything else.
 */
function cleanDays(value) {
  const days = Number(value);
  return DAY_CHOICES.includes(days) ? days : DEFAULT_DAYS;
}

/**
 * The moment of a New York day that has the same time on the clock as now,
 * whatever daylight saving did in between.
 *
 * @param {string} day "YYYY-MM-DD".
 * @param {number} nowMs Now.
 * @return {number} Epoch ms.
 */
function sameTimeOn(day, nowMs) {
  const local = nowMs + zoneOffsetMs(nowMs, ZONE);
  const wall = Date.parse(`${day}T00:00:00Z`) +
    ((local % DAY_MS) + DAY_MS) % DAY_MS;
  const first = wall - zoneOffsetMs(wall, ZONE);
  return wall - zoneOffsetMs(first, ZONE);
}

/**
 * The spans the figures are told over.
 *
 * @param {number} nowMs Now.
 * @param {number} days 7, 30 or 90.
 * @return {object} {days, dayKeys (oldest first), dayStarts, current, prev,
 *   today, yesterday, long (the last 90 days), readFromMs (the oldest
 *   record any figure needs), prevFromDay}.
 */
function dashboardWindows(nowMs, days) {
  const today = dateKeyIn(nowMs, ZONE);
  const dayKeys = Array.from({length: days}, (_, i) =>
    addDays(today, i - days + 1));
  const dayStarts = dayKeys.map((day) => startOfDayMs(day, ZONE));
  const prevFromDay = addDays(today, 1 - 2 * days);
  const yesterday = addDays(today, -1);
  const prev = {fromMs: startOfDayMs(prevFromDay, ZONE),
    toMs: sameTimeOn(addDays(today, -days), nowMs)};
  const long = {
    fromMs: startOfDayMs(addDays(today, 1 - LONG_DAYS), ZONE), toMs: nowMs};
  return {
    days, dayKeys, dayStarts, prevFromDay, prev, long,
    current: {fromMs: dayStarts[0], toMs: nowMs},
    today: {fromMs: dayStarts[days - 1], toMs: nowMs},
    yesterday: {fromMs: startOfDayMs(yesterday, ZONE),
      toMs: sameTimeOn(yesterday, nowMs)},
    readFromMs: Math.min(prev.fromMs, long.fromMs),
  };
}

/**
 * @param {number} atMs An instant.
 * @param {object} windows dashboardWindows' answer.
 * @return {number} Its day in the series, -1 when outside the window.
 */
function dayIndex(atMs, windows) {
  if (!inSpan(atMs, windows.current)) return -1;
  const starts = windows.dayStarts;
  // A day is 23 to 25 hours, so the guess is at most one day off.
  let i = Math.min(starts.length - 1,
      Math.floor((atMs - starts[0]) / DAY_MS));
  while (i + 1 < starts.length && atMs >= starts[i + 1]) i += 1;
  while (i > 0 && atMs < starts[i]) i -= 1;
  return i;
}

/**
 * The row of a key, made the first time it is asked for.
 *
 * @param {Map} map The rows so far.
 * @param {string} key The row.
 * @param {function(): object} make A new row.
 * @return {object} The row.
 */
function rowOf(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

// ---------------------------------------------------------------------------
// Records, test ones left out.
// ---------------------------------------------------------------------------

/**
 * @param {object} row A company's request.
 * @return {boolean} Whether the customer accepted its price and it still
 *   stands (one called off later is no deal).
 */
function isAccepted(row) {
  return ["confirmed", "received"].includes(row.status) ||
    Boolean(row.lineId);
}

/**
 * @param {?object} ask A handled ask (docs/LAAWOL_HANDLES.md §3).
 * @return {number} When its one price reached the customer: sent, or agreed
 *   on the phone; 0 while it is held.
 */
function handledSentAtMs(ask) {
  const h = ask?.handling || {};
  return ms(h.sentAtMs) || ms(h.agreed?.atMs);
}

/**
 * One entry per customer request (admin_requests.buildRequests), with what
 * the dashboard needs worked out once.
 *
 * @param {Array<object>} requests packageRequests with `id`.
 * @param {object} extra {contacts, asks, tests}.
 * @return {Array<object>} Entries.
 */
function customerRequests(requests, {contacts, asks, tests}) {
  const real = (requests || []).filter((row) =>
    !insights.isTestRequest(row, tests));
  const byId = new Map(real.map((row) => [row.id, row]));
  const entries = adminRequests.buildRequests(
      real.map((row) => ({id: row.id, data: row})), {contacts, asks, tests});
  return entries.filter((entry) => !entry.test).map((entry) => {
    const rows = entry.companies.map((c) => byId.get(c.requestId));
    // "Laawol gets my best price": the companies' prices are held, so the
    // customer got a price only once Laawol sent the result.
    const prices = entry.handledBy === "laawol" ?
      [handledSentAtMs(asks?.[entry.askId])].filter((at) => at > 0) :
      rows.map(insights.firstEstimateMs).filter((at) => at > 0);
    const deal = rows.find(isAccepted) || null;
    return {
      ...entry,
      rows,
      // The same person on two phones has two ids but one number.
      person: entry.phone ||
        `uid:${text(rows[0].submittedByUid, 128) || entry.id}`,
      countryId: countryWaitlist.servedKey(
          {id: entry.countryId, name: entry.countryName}),
      customerLanguage: text(rows[0].customerLanguage, 5) || entry.language,
      pricedAtMs: prices.length ? Math.min(...prices) : 0,
      deal,
      acceptedAtMs: deal ?
        ms(deal.confirmedAtMs) || ms(deal.receivedAtMs) : 0,
      // A price per kg with no weight yet is worth nothing known.
      dealCents: deal && !packagePerKg.weightUnknown(deal.estimate) ?
        Math.max(0, num(deal.confirmedTotalCents) ||
        num(deal.estimate?.totalCents)) : 0,
      received: rows.some((row) => row.status === "received" ||
        Boolean(row.lineId)),
    };
  });
}

/**
 * Customers' packages. The part a package leaves behind when it is split
 * over two containers is no new package: its money goes to the day the
 * package came in.
 *
 * @param {Array<object>} lines containerLines with `id`.
 * @param {object} tests testSets' answer.
 * @return {Array<object>} {atMs, part, asked, businessId, billedCents,
 *   paidCents, line}. `asked`: it began as a customer's request on Laawol;
 *   the others were saved by the company itself.
 */
function customerPackages(lines, tests) {
  return (lines || []).filter((line) => line.ownerKind !== "stock" &&
    !insights.isTestLine(line, tests) &&
    !adminRequests.namedTest(line.customerName)).map((line) => {
    const part = Boolean(line.splitFromLineId);
    return {
      line, part, asked: Boolean(text(line.requestId, 160)),
      atMs: (part ? ms(line.receivedAt) : 0) || ms(line.createdAt),
      businessId: text(line.businessId, 128),
      billedCents: Math.max(0, num(line.priceCents)),
      paidCents: Math.max(0, num(line.paidCents)),
    };
  });
}

/**
 * Customers' accounts, by who made them (people_origin.js, the rule of the
 * People page). A receiver another customer named is neither.
 *
 * @param {Array<object>} users users with `id`.
 * @param {object} tests testSets' answer.
 * @return {Array<object>} {id, atMs, addedBy, name}.
 */
function customerAccounts(users, tests) {
  return (users || []).filter((user) => !tests.people.has(user.id) &&
    !tests.businesses.has(text(user.businessId, 128)) &&
    !adminRequests.namedTest(user.fullName || user.displayName))
      .map((user) => ({id: user.id, atMs: ms(user.createdAt),
        addedBy: accountAddedBy(user),
        name: text(user.fullName) || text(user.displayName)}))
      .filter((user) => user.addedBy);
}

// ---------------------------------------------------------------------------
// The parts of the answer.
// ---------------------------------------------------------------------------

/**
 * @param {Array<object>} entries customerRequests' answer.
 * @param {{fromMs: number, toMs: number}} span The window.
 * @return {object} Requests sent in it, and what became of them by its end:
 *   the window before is not given the days it has had since.
 */
function requestFigures(entries, span) {
  const people = new Set();
  const out = {requests: 0, people: 0, priced: 0, accepted: 0, dealsCents: 0,
    received: 0};
  for (const entry of entries) {
    if (!inSpan(entry.createdAtMs, span)) continue;
    out.requests += 1;
    people.add(entry.person);
    const accepted = Boolean(entry.deal) && entry.acceptedAtMs <= span.toMs;
    if (accepted || (entry.pricedAtMs > 0 && entry.pricedAtMs <= span.toMs)) {
      out.priced += 1;
    }
    if (accepted) {
      out.accepted += 1;
      out.dealsCents += entry.dealCents;
      if (entry.received) out.received += 1;
    }
  }
  out.people = people.size;
  return out;
}

/**
 * @param {Array<object>} packages customerPackages' answer.
 * @param {{fromMs: number, toMs: number}} span The window.
 * @return {object} {packages, billedCents, paidCents}, and the same three
 *   for those that began as a request (asked…) and for those the company
 *   saved itself (saved…): the two always add up to the first three.
 */
function packageFigures(packages, span) {
  const out = {packages: 0, billedCents: 0, paidCents: 0,
    askedPackages: 0, askedBilledCents: 0, askedPaidCents: 0,
    savedPackages: 0, savedBilledCents: 0, savedPaidCents: 0};
  for (const row of packages) {
    if (!inSpan(row.atMs, span)) continue;
    const from = row.asked ? "asked" : "saved";
    if (!row.part) {
      out.packages += 1;
      out[`${from}Packages`] += 1;
    }
    out.billedCents += row.billedCents;
    out[`${from}BilledCents`] += row.billedCents;
    out.paidCents += row.paidCents;
    out[`${from}PaidCents`] += row.paidCents;
  }
  return out;
}

/**
 * @param {Array<object>} accounts customerAccounts' answer.
 * @param {{fromMs: number, toMs: number}} span The window.
 * @return {object} {accounts (made by the customer), accountsAdded (by a
 *   company), accountsNamed (a receiver another customer named)}.
 */
function accountFigures(accounts, span) {
  const made = (addedBy) => accounts.filter((user) =>
    user.addedBy === addedBy && inSpan(user.atMs, span)).length;
  return {accounts: made(ADDED_BY.SELF),
    accountsAdded: made(ADDED_BY.BUSINESS),
    accountsNamed: made(ADDED_BY.CUSTOMER)};
}

/**
 * The first-time downloads of a store, day by day.
 *
 * @param {Array<object>} rows appDownloadDays {store, day, first}.
 * @param {string} store apple | play.
 * @param {string} through The last day the store published ("" for none).
 * @return {function(string): ?number} Downloads of a day; null when the
 *   store has not published it (or has no figures that far back).
 */
function storeDays(rows, store, through) {
  const byDay = new Map((rows || []).filter((row) => row.store === store)
      .map((row) => [text(row.day, 10), Math.max(0, num(row.first))]));
  // A published day with no row is a day without downloads.
  return (day) => byDay.has(day) ? byDay.get(day) :
    through && day <= through && day >= FIRST_DOWNLOAD_DAY ? 0 : null;
}

/**
 * @param {object} input {rows (appDownloadDays), state
 *   (appDownloadState/summary), countryState (appDownloadState/countries)}.
 * @param {object} windows dashboardWindows' answer.
 * @return {object} {days: [{apple, google}], totals (the answer's
 *   `downloads`), kpi: {value, prev}}.
 */
function downloadFigures({rows, state, countryState}, windows) {
  const throughApple = text(state?.apple?.through, 10);
  const throughGoogle = text(state?.play?.through, 10);
  const stores = [storeDays(rows, "apple", throughApple),
    storeDays(rows, "play", throughGoogle)];
  const kpi = {value: 0, prev: 0};
  const sums = [0, 0];
  const days = windows.dayKeys.map((day) => {
    const before = addDays(day, -windows.days);
    const known = stores.map((of, i) => {
      const count = of(day);
      if (count === null) return null;
      sums[i] += count;
      kpi.value += count;
      // The stores run a day or two late: only the days that are known are
      // compared, never 5 days against 7.
      kpi.prev += of(before) || 0;
      return count;
    });
    return {apple: known[0], google: known[1]};
  });
  return {days, kpi, totals: {
    apple: sums[0], google: sums[1],
    allTime: {apple: Math.max(0, num(state?.apple?.first)),
      google: Math.max(0, num(state?.play?.first))},
    throughApple, throughGoogle,
    ...downloadCountries({rows, state, countryState}, windows),
  }};
}

/**
 * Where the downloads are from (docs/APP_DOWNLOADS.md): each store's country
 * figures are read after its totals, so a day can have one without the
 * other; what no store placed is `noCountry`, never hidden.
 *
 * @param {object} input {rows (appDownloadDays), state, countryState}.
 * @param {object} windows dashboardWindows' answer.
 * @return {object} {countries: ?Array<object> ({code, apple, google,
 *   allTime}, most downloads of the window first; null when no store's
 *   countries were read yet), noCountry: {period, allTime}}.
 */
function downloadCountries({rows, state, countryState}, windows) {
  const stores = [["apple", "apple"], ["play", "google"]];
  const read = stores.some(([store]) => countryState?.[store]?.through);
  const by = new Map();
  const of = (code) => rowOf(by, code, () => ({code, apple: 0, google: 0,
    allTime: 0}));
  const noCountry = {period: 0, allTime: 0};
  const window = new Set(windows.dayKeys);
  for (const [store, key] of stores) {
    let placed = 0;
    for (const [code, count] of Object.entries(
        countryState?.[store]?.byCountry || {})) {
      of(code).allTime += Math.max(0, num(count));
      placed += Math.max(0, num(count));
    }
    noCountry.allTime += Math.max(0, num(state?.[store]?.first) - placed);
    for (const row of rows || []) {
      if (row.store !== store || !window.has(text(row.day, 10))) continue;
      let known = 0;
      for (const [code, count] of Object.entries(row.countries || {})) {
        of(code)[key] += Math.max(0, num(count));
        known += Math.max(0, num(count));
      }
      noCountry.period += Math.max(0, num(row.first) - known);
    }
  }
  return {countries: read ? [...by.values()].sort((a, b) =>
    (b.apple + b.google) - (a.apple + a.google) || b.allTime - a.allTime ||
      a.code.localeCompare(b.code)) : null, noCountry};
}

/**
 * One point per day, oldest first.
 *
 * @param {object} args {entries, packages, accounts, downloads, windows}.
 * @return {Array<object>} The series.
 */
function dailySeries({entries, packages, accounts, downloads, windows}) {
  const series = windows.dayKeys.map((day, i) => ({day, requests: 0,
    accepted: 0, accounts: 0, accountsAdded: 0, packages: 0, askedPackages: 0,
    billedCents: 0, askedBilledCents: 0, paidCents: 0,
    ...downloads.days[i]}));
  const add = (atMs, key, value = 1) => {
    const i = dayIndex(atMs, windows);
    if (i >= 0) series[i][key] += value;
  };
  for (const entry of entries) {
    add(entry.createdAtMs, "requests");
    if (entry.deal) add(entry.acceptedAtMs, "accepted");
  }
  for (const user of accounts) {
    if (user.addedBy === ADDED_BY.SELF) add(user.atMs, "accounts");
    if (user.addedBy === ADDED_BY.BUSINESS) add(user.atMs, "accountsAdded");
  }
  for (const row of packages) {
    if (!row.part) add(row.atMs, "packages");
    if (!row.part && row.asked) add(row.atMs, "askedPackages");
    add(row.atMs, "billedCents", row.billedCents);
    if (row.asked) add(row.atMs, "askedBilledCents", row.billedCents);
    add(row.atMs, "paidCents", row.paidCents);
  }
  return series;
}

/**
 * @param {number[]} minutes How long each answer took.
 * @return {?number} The median, one decimal; null when nobody answered.
 */
function medianMinutes(minutes) {
  return minutes.length ? Math.round(median(minutes) * 10) / 10 : null;
}

/**
 * @param {Array<object>} rows Companies' requests of the window.
 * @return {object} The answer's `speed`: every company's own answer counts.
 */
function speedOf(rows) {
  const answers = rows.map(insights.answerOf);
  const minutes = answers.filter((a) => a.kind === "answered")
      .map((a) => a.minutes);
  return {
    medianMinutes: medianMinutes(minutes),
    answered: minutes.length,
    automatic: answers.filter((a) => a.kind === "automatic").length,
    withinHourPct: pct(minutes.filter((m) => m <= 60).length, minutes.length),
  };
}

/**
 * @param {object} args {rows (companies' requests of the window), packages
 *   (of the window), businesses, bills (Map of business id to cents, null
 *   when not read)}.
 * @return {Array<object>} The answer's `companies`.
 */
function companyRows({rows, packages, businesses, bills}) {
  const known = new Map(businesses.map((b) => [b.id, b]));
  const by = new Map();
  const of = (id, name) => rowOf(by, id, () => ({
    businessId: id, name: text(known.get(id)?.name) || text(name) || id,
    status: text(known.get(id)?.status, 40), asked: 0, answered: 0,
    waiting: 0, declined: 0, replied: 0, accepted: 0, automatic: 0,
    minutes: [],
    packages: 0, askedPackages: 0, billedCents: 0, paidCents: 0,
    unpaidCents: bills ? bills.get(id) || 0 : null}));
  for (const business of businesses) {
    if (business.status === "approved") of(business.id);
  }
  for (const id of bills ? bills.keys() : []) of(id);
  for (const row of rows) {
    if (!row.businessId) continue;
    const company = of(String(row.businessId), row.businessName);
    const answer = insights.answerOf(row);
    company.asked += 1;
    if (answer.kind) company[answer.kind] += 1;
    if (answer.kind === "answered") company.minutes.push(answer.minutes);
    if (row.status === "declined") company.declined += 1;
    // A price taken back later is one reply, not two.
    if (["answered", "automatic"].includes(answer.kind) ||
      row.status === "declined") company.replied += 1;
    if (isAccepted(row)) company.accepted += 1;
  }
  for (const row of packages) {
    if (!row.businessId) continue;
    const company = of(row.businessId);
    if (!row.part) company.packages += 1;
    if (!row.part && row.asked) company.askedPackages += 1;
    company.billedCents += row.billedCents;
    company.paidCents += row.paidCents;
  }
  return [...by.values()].map(({minutes, ...company}) =>
    ({...company, medianMinutes: medianMinutes(minutes)}))
      .sort((a, b) => b.billedCents - a.billedCents || b.asked - a.asked ||
        a.name.localeCompare(b.name));
}

/**
 * @param {Array<object>} entries Requests of the window.
 * @param {Array<object>} packages Packages of the window.
 * @return {Array<object>} The answer's `routes`, most requests first.
 */
function routeRows(entries, packages) {
  const by = new Map();
  const of = (rawId, rawName) => {
    const name = text(rawName, 120);
    const id = countryWaitlist.servedKey({id: text(rawId, 80), name});
    if (!id && !name) return null;
    const row = rowOf(by, id || name.toLowerCase(), () => ({countryId: id,
      countryName: "", requests: 0, packages: 0, askedPackages: 0,
      billedCents: 0}));
    row.countryName = row.countryName || name;
    return row;
  };
  for (const entry of entries) {
    const row = of(entry.countryId, entry.countryName);
    if (row) row.requests += 1;
  }
  for (const one of packages) {
    const row = of(one.line.destinationCountryId,
        one.line.destinationCountryName);
    if (!row) continue;
    if (!one.part) row.packages += 1;
    if (!one.part && one.asked) row.askedPackages += 1;
    row.billedCents += one.billedCents;
  }
  return [...by.values()]
      .map((row) => ({...row, countryName: row.countryName || row.countryId}))
      .sort((a, b) => b.requests - a.requests || b.packages - a.packages ||
        b.billedCents - a.billedCents ||
        a.countryName.localeCompare(b.countryName));
}

/**
 * @param {Array<object>} entries Requests of the window.
 * @return {object} The answer's `mix`.
 */
function mixOf(entries) {
  const mix = {
    ship: {sea: 0, air: 0},
    kinds: {barrel: 0, box: 0, car: 0, other: 0},
    language: {fr: 0, en: 0, unknown: 0},
    channel: {web: 0, app: 0, whatsapp: 0, other: 0},
    // Found the company on Laawol, or came by the company's own link.
    found: {laawol: 0, business: 0, unknown: 0},
  };
  const into = (group, key, rest) => {
    group[Object.hasOwn(group, key) ? key : rest] += 1;
  };
  for (const entry of entries) {
    mix.ship[entry.shipMode] += 1;
    into(mix.language, entry.customerLanguage, "unknown");
    into(mix.channel, entry.channel, "other");
    into(mix.found, text(entry.rows[0].foundVia, 20), "unknown");
    // A company that cannot take everything holds only its part.
    const kinds = new Set(entry.rows.flatMap((row) =>
      Array.isArray(row.pieces) ? row.pieces : []).map((piece) =>
      Object.hasOwn(mix.kinds, piece?.kind) ? piece.kind : "other"));
    for (const kind of kinds) mix.kinds[kind] += 1;
  }
  return mix;
}

/**
 * @param {Array<object>} entries Requests of the last 90 days.
 * @return {object} The answer's `whenSent`: New York weekday and hour.
 */
function whenSentOf(entries) {
  const cells = WEEK.map(() => new Array(24).fill(0));
  for (const entry of entries) {
    const parts = WEEK_HOUR.formatToParts(new Date(entry.createdAtMs));
    const pick = (type) => parts.find((p) => p.type === type).value;
    cells[WEEK.indexOf(pick("weekday"))][Number(pick("hour"))] += 1;
  }
  return {days: LONG_DAYS, cells, total: entries.length};
}

/**
 * How a customer's request ended without a package, over every company
 * asked: null while one can still take it, or took it.
 *
 * @param {object} entry A customerRequests entry.
 * @return {?object} {status, declineReason, closedAtMs, createdAtMs}.
 */
function lostRequest(entry) {
  const {STAGE} = adminRequests;
  if (entry.deal || ![STAGE.REFUSED, STAGE.ENDED].includes(entry.stage)) {
    return null;
  }
  // Choosing one company closes the others: how those closed is no reason.
  const chosen = entry.rows.filter((row) =>
    !(row.status === "customer_declined" && row.ask?.state === "lost"));
  const rows = chosen.length ? chosen : entry.rows;
  // What the customer did says more than a company that had no time left.
  const status = ["customer_declined", "cancelled", "expired", "declined"]
      .find((wanted) => rows.some((row) => row.status === wanted));
  const ended = rows.filter((row) => row.status === status)
      .sort((a, b) => num(b.closedAtMs) - num(a.closedAtMs));
  return {
    status,
    declineReason: withoutNumbers(ended.map((row) => row.declineReason)
        .find((reason) => withoutNumbers(reason)), 80),
    closedAtMs: Math.max(0, ...entry.rows.map((row) => num(row.closedAtMs))),
    createdAtMs: entry.createdAtMs,
  };
}

/**
 * @param {Array<object>} entries Every request read.
 * @param {object} windows dashboardWindows' answer.
 * @return {object} The answer's `lost`: requests that ended in the window.
 */
function lostOf(entries, windows) {
  const rows = entries.map(lostRequest).filter(Boolean);
  const {total, byStatus, byReason} = insights.computeLost(
      rows, {}, windows.current.toMs, windows.current.fromMs);
  return {total, byStatus, byReason};
}

/**
 * @param {Array<object>} entries Requests of the last 90 days.
 * @param {Array<object>} packages Packages of the last 90 days.
 * @return {object} The answer's `repeat`.
 */
function repeatOf(entries, packages) {
  return insights.computeRepeat(
      entries.map((entry) => ({sender: {phoneE164: entry.phone}})),
      packages.filter((row) => !row.part).map((row) => row.line));
}

/**
 * @param {Array<object>} rows countryWaitlist with `id`.
 * @param {object} tests testSets' answer.
 * @return {Array<object>} The people still waiting, test ones left out.
 */
function waitingPeople(rows, tests) {
  return (rows || []).filter((row) => !tests.people.has(text(row.uid, 128)) &&
    !adminRequests.namedTest(row.name));
}

/**
 * What the pieces are, for the console's own words: no photos, notes,
 * prices or VIN.
 *
 * @param {*} pieces Stored pieces.
 * @return {Array<object>} Light pieces.
 */
function lightPieces(pieces) {
  return (Array.isArray(pieces) ? pieces : []).slice(0, 20).map((piece) => {
    const boxSize = text(piece?.boxSize, 20) || text(piece?.price?.boxSize, 20);
    const quantity = num(piece?.price?.quantity);
    return {
      kind: text(piece?.kind, 20),
      description: withoutNumbers(piece?.description, 120),
      ...(boxSize ? {boxSize} : {}),
      ...(quantity > 0 ? {price: {quantity}} : {}),
      ...(piece?.car && typeof piece.car === "object" ? {car: {
        year: num(piece.car.year), make: text(piece.car.make, 60),
        model: text(piece.car.model, 80)}} : {}),
    };
  });
}

/**
 * The newest things that happened. Nothing from before the window that the
 * figures are compared with: the accounts are not read further back, so an
 * older line would be missing others around it.
 *
 * @param {object} args {entries, packages, accounts, applications, waiting,
 *   names (Map of business id to name), tests, windows}.
 * @return {Array<object>} The answer's `activity`.
 */
function activityOf({entries, packages, accounts, applications, waiting,
  names, tests, windows}) {
  const list = [];
  const span = {fromMs: windows.prev.fromMs, toMs: windows.current.toMs};
  const add = (atMs, id, kind, more) => {
    if (!inSpan(atMs, span)) return;
    list.push({id, atMs, kind, name: "", businessName: "", countryId: "",
      countryName: "", cents: 0, count: 0, what: [], requestId: "", ...more});
  };
  const nameOf = (row) => names.get(String(row.businessId || "")) ||
    text(row.businessName);
  for (const entry of entries) {
    const about = {name: withoutNumbers(entry.name),
      countryId: entry.countryId, countryName: entry.countryName,
      what: entry.pieces};
    const alone = entry.rows.length === 1;
    add(entry.createdAtMs, `request_${entry.id}`, KIND.REQUEST_SENT, {
      ...about, requestId: entry.requestId,
      businessName: alone ? nameOf(entry.rows[0]) : "",
      count: alone ? 0 : entry.rows.length});
    for (const row of entry.rows) {
      const own = {...about, requestId: row.id, businessName: nameOf(row)};
      // A price the server sent at once is the request itself, not news.
      if (insights.answerOf(row).kind === "answered") {
        const first = (Array.isArray(row.estimateHistory) ?
          row.estimateHistory : [])[0] || row.estimate;
        add(insights.firstEstimateMs(row), `price_${row.id}`,
            KIND.PRICE_SENT, {...own,
              cents: packagePerKg.weightUnknown(first) ? 0 :
                Math.max(0, num(first?.totalCents))});
      }
      if (row === entry.deal) {
        add(entry.acceptedAtMs, `accepted_${row.id}`, KIND.ACCEPTED,
            {...own, cents: entry.dealCents});
      }
      if (row.status === "declined") {
        add(num(row.closedAtMs), `refused_${row.id}`, KIND.REFUSED, own);
      }
      // Choosing one company closes the others: that is the accepted line.
      if (row.status === "customer_declined" && row.ask?.state !== "lost") {
        add(num(row.closedAtMs), `customer_refused_${row.id}`,
            KIND.CUSTOMER_REFUSED, own);
      }
    }
  }
  for (const user of accounts) {
    if (user.addedBy !== ADDED_BY.SELF) continue;
    add(user.atMs, `account_${user.id}`, KIND.ACCOUNT,
        {name: withoutNumbers(user.name)});
  }
  const saved = new Map();
  for (const row of packages) {
    if (row.part || !inSpan(row.atMs, span)) continue;
    const key = zonedDayKey(new Date(row.atMs), ZONE);
    const from = row.asked ? "asked_" : "";
    const day = rowOf(saved, `packages_${from}${row.businessId}_${key}`,
        () => ({kind: row.asked ? KIND.RECEIVED : KIND.PACKAGES, atMs: 0,
          count: 0, cents: 0, businessName: nameOf(row)}));
    day.atMs = Math.max(day.atMs, row.atMs);
    day.count += 1;
    day.cents += row.billedCents;
  }
  for (const [id, {atMs, kind, ...more}] of saved) {
    add(atMs, id, kind, more);
  }
  for (const row of applications || []) {
    if (tests.businesses.has(text(row.businessId, 128)) ||
      tests.people.has(text(row.applicantUid, 128)) ||
      adminRequests.namedTest(row.ownerName)) continue;
    add(ms(row.submittedAt), `application_${row.id}`, KIND.APPLICATION,
        {name: withoutNumbers(row.ownerName),
          businessName: withoutNumbers(row.businessName)});
  }
  waiting.forEach((row, i) => {
    // The stored id is the person's number: never used here.
    add(ms(row.createdAt), `waitlist_${ms(row.createdAt)}_${i}`,
        KIND.WAITLIST, {name: withoutNumbers(row.name),
          countryId: text(row.countryId, 80),
          countryName: text(row.countryName, 120)});
  });
  return list.sort((a, b) => b.atMs - a.atMs || a.id.localeCompare(b.id))
      .slice(0, ACTIVITY_MAX)
      .map((row) => ({...row, what: lightPieces(row.what)}));
}

// ---------------------------------------------------------------------------
// The answer.
// ---------------------------------------------------------------------------

/**
 * @param {object} input What console_totals.js read: {nowMs, days, requests,
 *   contacts (by request id), asks (by ask id), lines, users, businesses,
 *   applications, waitlist, downloadDays, downloadState, downloadCountries,
 *   bills (unpaid
 *   closed months, null when not read), testEntries, complete}. Every row
 *   carries its `id`.
 * @return {object} The answer of docs/ADMIN_DASHBOARD.md, without
 *   computedAtMs.
 */
function buildDashboard(input) {
  const days = cleanDays(input.days);
  const windows = dashboardWindows(num(input.nowMs), days);
  const {current, prev, today, yesterday, long} = windows;
  const tests = testSets(input.testEntries);
  const entries = customerRequests(input.requests, {
    contacts: input.contacts || {}, asks: input.asks || {}, tests});
  const packages = customerPackages(input.lines, tests);
  const accounts = customerAccounts(input.users, tests);
  const businesses = (input.businesses || [])
      .filter((business) => !tests.businesses.has(business.id));
  const names = new Map(businesses.map((b) => [b.id, text(b.name)]));
  const downloads = downloadFigures({rows: input.downloadDays,
    state: input.downloadState, countryState: input.downloadCountries},
  windows);
  const waiting = waitingPeople(input.waitlist, tests);

  let bills = null;
  if (input.bills) {
    bills = new Map();
    for (const row of input.bills) {
      const id = text(row.businessId, 128);
      const cents = Math.max(0, num(row.unpaidCents));
      if (!id || !cents || tests.businesses.has(id)) continue;
      bills.set(id, (bills.get(id) || 0) + cents);
    }
  }

  const within = (rows, span, at) => rows.filter((r) => inSpan(r[at], span));
  const sent = within(entries, current, "createdAtMs");
  const saved = within(packages, current, "atMs");
  const sentLong = within(entries, long, "createdAtMs");
  const asked = sent.flatMap((entry) => entry.rows);
  const figures = (span) => ({...requestFigures(entries, span),
    ...accountFigures(accounts, span), ...packageFigures(packages, span)});
  const compare = (keys, now, before) => Object.fromEntries(keys.map((key) =>
    [key, {value: now[key], prev: before[key]}]));
  const now = figures(current);

  return {
    days,
    fromMs: current.fromMs,
    toMs: current.toMs,
    prevFromMs: prev.fromMs,
    prevToMs: prev.toMs,
    complete: input.complete !== false,
    kpis: {
      ...compare(["requests", "people", "priced", "accepted", "dealsCents",
        "accounts", "accountsAdded", "accountsNamed", "packages",
        "billedCents", "paidCents", "askedPackages", "askedBilledCents",
        "askedPaidCents", "savedPackages", "savedBilledCents",
        "savedPaidCents"],
      now, figures(prev)),
      downloads: downloads.kpi,
    },
    today: compare(["requests", "accounts", "accountsAdded", "packages",
      "askedPackages", "savedPackages", "billedCents"],
    figures(today), figures(yesterday)),
    series: dailySeries({entries, packages, accounts, downloads, windows}),
    funnel: {sent: now.requests, priced: now.priced, accepted: now.accepted,
      received: now.received},
    speed: speedOf(asked),
    companies: companyRows({rows: asked, packages: saved, businesses, bills}),
    routes: routeRows(sent, saved),
    mix: mixOf(sent),
    whenSent: whenSentOf(sentLong),
    lost: lostOf(entries, windows),
    repeat: repeatOf(sentLong, within(packages, long, "atMs")),
    downloads: downloads.totals,
    // People already told "we ship there now" are no longer waiting.
    waitlist: countryWaitlist.countByCountry(waiting
        .filter((row) => !row.notifiedAt)
        .map((row) => ({data: {...row, createdAtMs: ms(row.createdAt)}})))
        .slice(0, WAITLIST_MAX)
        .map(({countryId, countryName, shipMode, count}) =>
          ({countryId, countryName, count,
            // Only one way is missing: "air" or "sea".
            ...(shipMode ? {shipMode} : {})})),
    bills: {
      unpaidCents: bills ?
        [...bills.values()].reduce((sum, cents) => sum + cents, 0) : null,
      byBusiness: [...(bills || [])].map(([businessId, unpaidCents]) =>
        ({businessId, name: names.get(businessId) || businessId,
          unpaidCents}))
          .sort((a, b) => b.unpaidCents - a.unpaidCents ||
            a.name.localeCompare(b.name)),
    },
    activity: activityOf({entries, packages, accounts,
      applications: input.applications, waiting, names, tests, windows}),
  };
}

module.exports = {
  VIEW, ZONE, DAY_CHOICES, DEFAULT_DAYS, LONG_DAYS, ACTIVITY_MAX,
  WAITLIST_MAX, KIND,
  cleanDays, sameTimeOn, dashboardWindows, dayIndex, withoutNumbers,
  buildDashboard,
};
