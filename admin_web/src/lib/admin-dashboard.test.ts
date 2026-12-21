import assert from "node:assert/strict";
import { test } from "node:test";

import {
  axisTicks,
  busiestBlock,
  columnDays,
  columnPath,
  deltaOf,
  flowPath,
  heatBlocks,
  heatLevel,
  labelledColumns,
  oddPrices,
  parseDashboard,
  topCountries,
  sparkPath,
  sparkValues,
  todoList,
  trendColumns,
  type DashActivity,
  type DashDay,
  type PricedRequest,
} from "./admin-dashboard.ts";
import {
  activityText,
  blockText,
  busiestText,
  DASH_WORDS,
  dayText,
  deltaText,
  funnelText,
  greeting,
  namedText,
  remindResult,
  storeCountry,
  todayWord,
  todoText,
  waitingTitle,
  weekdayText,
} from "./admin-dashboard-words.ts";

const day = (n: number, extra: Partial<DashDay> = {}): DashDay => ({
  day: new Date(Date.UTC(2026, 8, 1 + n)).toISOString().slice(0, 10),
  requests: 1, accepted: 0, accounts: 2, accountsAdded: 5, packages: 3, askedPackages: 1, billedCents: 1000, askedBilledCents: 300, paidCents: 400, apple: 4, google: 1, ...extra,
});
const clean = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

test("an answer that is not a dashboard is null; a broken part is empty, never fatal", () => {
  assert.equal(parseDashboard(null), null);
  assert.equal(parseDashboard({ users: { total: 3 } }), null);
  const d = parseDashboard({
    computedAtMs: 5, days: 12, kpis: { requests: { value: 4, prev: "x" } }, series: [{ day: "bad" }, { day: "2026-12-20", requests: 2, apple: null }],
    companies: "no", whenSent: { cells: [[1]] }, activity: [{ kind: "unknown" }, { kind: "account", id: "a", atMs: 1 }],
  });
  assert.ok(d);
  assert.equal(d.days, 30);
  assert.deepEqual(d.kpis.requests, { value: 4, prev: 0 });
  assert.deepEqual(d.kpis.paidCents, { value: 0, prev: 0 });
  assert.equal(d.series.length, 1);
  assert.equal(d.series[0].apple, null);
  assert.deepEqual(d.companies, []);
  assert.equal(d.whenSent.cells.length, 7);
  assert.equal(d.whenSent.cells[6].length, 24);
  assert.equal(d.activity.length, 1);
  assert.equal(d.complete, true);
});

test("a comparison never divides by zero and says which way it went", () => {
  assert.deepEqual(deltaOf({ value: 3, prev: 0 }), { direction: "up", pct: null });
  assert.deepEqual(deltaOf({ value: 0, prev: 0 }), { direction: "same", pct: 0 });
  assert.deepEqual(deltaOf({ value: 5, prev: 10 }), { direction: "down", pct: 50 });
  assert.equal(deltaText(deltaOf({ value: 14, prev: 10 }), 30, "en"), "+40% vs the 30 days before");
  assert.equal(deltaText(deltaOf({ value: 14, prev: 10 }), 30, "fr"), "+40 % par rapport aux 30 jours d’avant");
  assert.equal(deltaText(deltaOf({ value: 3, prev: 0 }), 7, "en"), "None in the 7 days before");
});

test("90 days are drawn by whole weeks ending today, and lose nothing", () => {
  assert.equal(columnDays(90), 7);
  assert.equal(columnDays(30), 1);
  const series = Array.from({ length: 90 }, (_, i) => day(i));
  const columns = trendColumns(series, "requests", 7);
  assert.equal(columns.length, 13);
  assert.equal(columns[12].to, series[89].day);
  assert.equal(columns[0].from, series[0].day);
  assert.equal(columns.reduce((sum, c) => sum + c.total, 0), 90);
});

test("a store's day that is not published yet stays unknown, not zero", () => {
  const [a, b, c] = trendColumns([day(0), day(1, { google: null }), day(2, { apple: null, google: null })], "downloads", 1);
  assert.deepEqual(a.parts, [4, 1]);
  assert.deepEqual(b.parts, [4, null]);
  assert.equal(b.total, 4);
  // Half a day's total is never shown as the whole day's.
  assert.deepEqual([a.partial, b.partial], [false, true]);
  assert.equal(c.known, false);
  // And the small line stops at the last known day instead of falling to 0.
  assert.deepEqual(sparkValues([day(0), day(1), day(2, { apple: null })], (d) => d.apple), [4, 4]);
});

test("a small line is not bent down by days one store still owes", () => {
  const both = (d: DashDay) => (d.apple === null || d.google === null ? null : d.apple + d.google);
  assert.deepEqual(sparkValues([day(0), day(1), day(2, { google: null })], both), [5, 5]);
});

test("money is what was paid plus what is left, and overpaying never goes under the base", () => {
  const [a, b] = trendColumns([day(0), day(1, { billedCents: 100, paidCents: 300 })], "money", 1);
  assert.deepEqual(a.parts, [400, 600]);
  assert.deepEqual(b.parts, [300, 0]);
});

test("Laawol's own and what companies typed in are never one colour", () => {
  const parts = (metric: "packages" | "accounts" | "source") => trendColumns([day(0)], metric, 1)[0].parts;
  assert.deepEqual(parts("packages"), [1, 2]);
  assert.deepEqual(parts("accounts"), [2, 5]);
  assert.deepEqual(parts("source"), [300, 700]);
});

test("downloads by country: the rows add up, and the unplaced ones are said", () => {
  const parse = (downloads: unknown) => parseDashboard({ computedAtMs: 1, kpis: {}, downloads })!.downloads;
  const downloads = parse({
    countries: [
      { code: "GN", apple: 1, google: 4, allTime: 10 }, { code: "US", apple: 3, google: 0, allTime: 40 },
      { code: "FR", apple: 0, google: 0, allTime: 6 }, { code: "bad", apple: 9 },
    ],
    noCountry: { period: 2, allTime: 5 },
  });
  assert.deepEqual(topCountries(downloads, false), { rows: [{ code: "GN", value: 5, apple: 1, google: 4 }, { code: "US", value: 3, apple: 3, google: 0 }], others: 0, unknown: 2, total: 10 });
  const all = topCountries(downloads, true, 2);
  assert.deepEqual(all.rows.map((row) => [row.code, row.value]), [["US", 40], ["GN", 10]]);
  assert.deepEqual([all.others, all.unknown, all.total], [6, 5, 61]);
  // Never read yet is not the same as no download.
  assert.equal(parse({}).countries, null);
  assert.equal(storeCountry("GN", "fr"), "Guinée");
  assert.equal(storeCountry("US", "en"), "United States");
  assert.match(namedText(1, "fr"), /^1 autre compte est/);
  assert.equal(todayWord("askedPackages", 1, "en"), "package from a request");
  assert.equal(todayWord("accounts", 0, "fr"), "compte créé par un client");
  assert.equal(todayWord("accounts", 0, "en"), "accounts customers made");
});

test("the axis uses round steps, never half a request", () => {
  assert.deepEqual(axisTicks(0), [0, 1]);
  assert.deepEqual(axisTicks(3), [0, 1, 2, 3]);
  assert.deepEqual(axisTicks(49), [0, 20, 40, 60]);
  for (const max of [1, 2, 7, 9, 13, 226, 12914]) {
    const ticks = axisTicks(max);
    assert.ok(ticks[ticks.length - 1] >= max && ticks.length <= 6, String(max));
    assert.ok(ticks.every(Number.isInteger), String(max));
  }
});

test("dates under the columns fit, and today always has one", () => {
  const shown = labelledColumns(30, 8);
  assert.ok(shown.has(29));
  assert.ok(shown.size <= 8);
  assert.equal(labelledColumns(7, 12).size, 7);
});

test("the drawings never hold NaN", () => {
  for (const path of [columnPath(0, 0, 3, 1), sparkPath([0, 0], 10, 10), sparkPath([1, 5, 2], 120, 34), flowPath([0, 0, 0, 0], 400, 96), flowPath([12, 5, 1, 0], 400, 96)]) {
    assert.ok(path.length > 0);
    assert.doesNotMatch(path, /NaN|Infinity|undefined/);
  }
  assert.equal(sparkPath([1], 10, 10), "");
});

test("the week starts on Monday and adds up, and a tie has no busiest time", () => {
  const cells = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  cells[5][18] = 2;
  cells[5][20] = 1;
  cells[0][9] = 1;
  const blocks = heatBlocks(cells);
  assert.equal(blocks[0].weekday, 1);
  assert.equal(blocks[6].weekday, 0);
  assert.equal(blocks.flatMap((b) => b.counts).reduce((a, b) => a + b, 0), 4);
  assert.deepEqual(busiestBlock(cells), { weekday: 5, block: 6, count: 3 });
  assert.equal(busiestText(busiestBlock(cells), "en"), "Most often on Friday, 6 PM to 9 PM.");
  assert.equal(busiestText(busiestBlock(cells), "fr"), "Le plus souvent le vendredi, de 18 h à 21 h.");
  cells[0][9] = 3;
  assert.equal(busiestBlock(cells), null);
  assert.equal(blockText(7, "en"), "9 PM to 12 AM");
  assert.equal(weekdayText(0, "en"), "Sun");
  assert.equal(heatLevel(0, 3), 0);
  assert.equal(heatLevel(3, 3), 4);
  assert.equal(heatLevel(1, 100), 1);
});

const request = (over: Partial<PricedRequest> = {}): PricedRequest => ({
  id: "r", name: "Awa", stage: "priced", test: false, createdAtMs: 0,
  companies: [{ businessName: "A", status: "estimate_sent", totalCents: 250000 }, { businessName: "B", status: "estimate_sent", totalCents: 1000 }], ...over,
});

test("a price far under another company's is flagged; one price alone, or a close one, is not", () => {
  assert.deepEqual(oddPrices([request()]), [{ id: "r", name: "Awa", businessName: "B", cents: 1000, otherCents: 250000 }]);
  assert.deepEqual(oddPrices([request({ companies: [request().companies[1]] })]), []);
  assert.deepEqual(oddPrices([request({ companies: [{ businessName: "A", status: "estimate_sent", totalCents: 200000 }, { businessName: "B", status: "estimate_sent", totalCents: 230000 }] })]), []);
  assert.deepEqual(oddPrices([request({ test: true })]), []);
  assert.deepEqual(oddPrices([request({ stage: "ended" })]), []);
});

test("to do: customers first, nothing invented when nothing waits", () => {
  const quiet = { requests: [], nowMs: 0, whatsapp: { count: 0, oldestMs: 0 }, approvals: 0, purchases: 0, shipments: 0, profiles: 0, bills: { unpaidCents: 0, companies: 0 }, waitlist: [] };
  assert.deepEqual(todoList(quiet), []);
  const list = todoList({ ...quiet, requests: [request()], nowMs: 25 * 3600_000, whatsapp: { count: 6, oldestMs: 1 }, approvals: 3, bills: { unpaidCents: 73492, companies: 1 }, waitlist: [{ count: 2 }, { count: 1 }] });
  assert.deepEqual(list.map((item) => item.kind), ["whatsapp", "price", "undecided", "approvals", "bills", "countries"]);
  for (const item of list) {
    for (const lang of ["en", "fr"] as const) {
      const words = todoText(item, 3 * 24 * 3600_000, lang);
      assert.ok(words.title && words.note && words.button);
      assert.doesNotMatch(Object.values(words).join(" "), /undefined|NaN/);
    }
  }
  // A price sent this morning is not late yet.
  assert.equal(todoList({ ...quiet, requests: [request({ companies: [] })], nowMs: 3600_000 }).length, 0);
});

test("every word is in both languages, and the French is not the English", () => {
  const same = new Set(["iphone", "android", "total", "whatsapp"]);
  for (const key of Object.keys(DASH_WORDS.en) as Array<keyof typeof DASH_WORDS.en>) {
    assert.ok(DASH_WORDS.fr[key], key);
    if (!same.has(key)) assert.notEqual(DASH_WORDS.fr[key], DASH_WORDS.en[key], key);
  }
});

test("sentences agree with their number", () => {
  assert.equal(waitingTitle(1, "en"), "1 customer is still waiting for a price");
  assert.equal(waitingTitle(3, "fr"), "3 clients attendent encore un prix");
  assert.equal(funnelText({ sent: 10, priced: 5, accepted: 1 }, "en"), "Biggest loss: 5 of 10 never got a price.");
  assert.equal(funnelText({ sent: 10, priced: 9, accepted: 1 }, "en"), "Biggest loss: 8 of 9 got a price but did not say yes.");
  assert.equal(funnelText({ sent: 0, priced: 0, accepted: 0 }, "en"), "No request in this period.");
  assert.equal(dayText("2026-12-20", "en", true), "Sun, Dec 20");
  // 3 PM and 11 PM in New York.
  assert.equal(greeting(Date.UTC(2026, 11, 20, 20), "en"), "Good afternoon");
  assert.equal(greeting(Date.UTC(2026, 11, 21, 4), "fr"), "Bonsoir");
});

test("an activity line reads well in both languages, with or without a name", () => {
  const row: DashActivity = { id: "1", atMs: 1, kind: "price_sent", name: "", businessName: "Keren", countryId: "", countryName: "", cents: 125000, count: 0, what: [], requestId: "" };
  const words = { what: "", country: "", lang: "en" as const };
  assert.equal(activityText(row, words), "Keren sent a customer a price: $1,250");
  assert.match(clean(activityText(row, { ...words, lang: "fr" })), /^Keren a envoyé un prix de 1 250 \$(US)? à un client$/);
  assert.equal(activityText({ ...row, kind: "packages", count: 12, cents: 0 }, words), "Keren saved 12 packages");
  assert.equal(activityText({ ...row, kind: "received", count: 2, cents: 0 }, words), "Keren received 2 packages from Laawol requests");
  assert.equal(activityText({ ...row, kind: "request_sent", name: "Awa" }, { ...words, what: "1 phone", country: "Guinea" }), "Awa asked for a price: 1 phone, Guinea");
});

test("the Remind answer says what really happened", () => {
  assert.deepEqual(remindResult({ reminded: [{ businessName: "Keren", people: 2 }] }, "en"), { done: true, text: "Reminder sent to Keren." });
  assert.equal(remindResult({ reminded: [], skipped: [{ businessName: "Keren", why: "nobody" }] }, "en").done, false);
  assert.match(remindResult({ skipped: [{ businessName: "Keren", why: "quiet" }] }, "fr").text, /8 h/);
  assert.equal(remindResult(null, "en").done, true);
});
