// The admin dashboard (docs/ADMIN_DASHBOARD.md): the server's answer from
// getAdminOverview {view: "dashboard"} read defensively, and the pure parts of
// the screen (groups of days, comparisons, chart geometry). No React, no
// Firebase, so it is unit-tested in node. The words are in
// admin-dashboard-words.ts.

export type DashLang = "en" | "fr";
export const DASH_PERIODS = [7, 30, 90] as const;
export type DashPeriod = (typeof DASH_PERIODS)[number];

export type Compared = { value: number; prev: number };
export const KPI_KEYS = [
  "requests", "people", "priced", "accepted", "dealsCents", "accounts", "accountsAdded", "accountsNamed",
  "packages", "billedCents", "paidCents", "askedPackages", "askedBilledCents", "askedPaidCents",
  "savedPackages", "savedBilledCents", "savedPaidCents", "downloads",
] as const;
export type KpiKey = (typeof KPI_KEYS)[number];
export const TODAY_KEYS = ["requests", "accounts", "accountsAdded", "packages", "askedPackages", "savedPackages", "billedCents"] as const;
export type TodayKey = (typeof TODAY_KEYS)[number];

export type DashDay = {
  day: string;
  requests: number;
  accepted: number;
  /** Made by the customer; `accountsAdded` by a company. */
  accounts: number;
  accountsAdded: number;
  /** Every package; `askedPackages` began as a customer's request. */
  packages: number;
  askedPackages: number;
  billedCents: number;
  askedBilledCents: number;
  paidCents: number;
  /** null: the store has not published that day yet. */
  apple: number | null;
  google: number | null;
};

export type DashCompany = {
  businessId: string;
  name: string;
  status: string;
  asked: number;
  answered: number;
  waiting: number;
  declined: number;
  /** Requests it replied to, by a price or a no: each counted once. */
  replied: number;
  accepted: number;
  automatic: number;
  medianMinutes: number | null;
  packages: number;
  askedPackages: number;
  billedCents: number;
  paidCents: number;
  unpaidCents: number | null;
};

export const ACTIVITY_KINDS = [
  "request_sent", "price_sent", "accepted", "refused", "customer_refused", "account", "packages", "received", "application", "waitlist",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type DashActivity = {
  id: string;
  atMs: number;
  kind: ActivityKind;
  name: string;
  businessName: string;
  countryId: string;
  countryName: string;
  cents: number;
  count: number;
  what: unknown[];
  requestId: string;
};

export type DownloadCountry = { code: string; apple: number; google: number; allTime: number };

export type Dashboard = {
  days: DashPeriod;
  fromMs: number;
  toMs: number;
  computedAtMs: number;
  complete: boolean;
  kpis: Record<KpiKey, Compared>;
  today: Record<TodayKey, Compared>;
  series: DashDay[];
  funnel: { sent: number; priced: number; accepted: number; received: number };
  speed: { medianMinutes: number | null; answered: number; automatic: number; withinHourPct: number };
  companies: DashCompany[];
  routes: Array<{ countryId: string; countryName: string; requests: number; packages: number; askedPackages: number; billedCents: number }>;
  mix: {
    ship: { sea: number; air: number };
    kinds: { barrel: number; box: number; car: number; other: number };
    language: { fr: number; en: number; unknown: number };
    channel: { web: number; app: number; whatsapp: number; other: number };
    /** How the customer reached the company: on Laawol, or by the company's own link. */
    found: { laawol: number; business: number; unknown: number };
  };
  whenSent: { days: number; cells: number[][]; total: number };
  lost: {
    total: number;
    byStatus: { declined: number; customerDeclined: number; cancelled: number; expired: number };
    byReason: Array<{ reason: string; count: number }>;
  };
  repeat: { windowDays: number; customers: number; repeatCustomers: number; sharePct: number };
  downloads: {
    apple: number;
    google: number;
    allTime: { apple: number; google: number };
    throughApple: string;
    throughGoogle: string;
    /** Most downloads first; null until the stores' country figures were read once. */
    countries: DownloadCountry[] | null;
    /** Downloads no store placed in a country. */
    noCountry: { period: number; allTime: number };
  };
  /** `shipMode`: only that way is missing ("" = nobody ships there). */
  waitlist: Array<{ countryId: string; countryName: string; shipMode: "air" | "sea" | ""; count: number }>;
  /** null when the bills could not be read: never shown as $0. */
  bills: { unpaidCents: number | null; byBusiness: Array<{ businessId: string; name: string; unpaidCents: number }> };
  activity: DashActivity[];
};

type Row = Record<string, unknown>;
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const numOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const obj = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {});
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((row): row is Row => Boolean(row) && typeof row === "object") : [];

function numbers<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> {
  const from = obj(value);
  return Object.fromEntries(keys.map((key) => [key, num(from[key])])) as Record<K, number>;
}

function comparisons<K extends string>(value: unknown, keys: readonly K[]): Record<K, Compared> {
  const from = obj(value);
  return Object.fromEntries(keys.map((key) => {
    const pair = obj(from[key]);
    return [key, { value: num(pair.value), prev: num(pair.prev) }];
  })) as Record<K, Compared>;
}

/** The callable's answer, or null when it is not one. A malformed part becomes empty, never fatal. */
export function parseDashboard(raw: unknown): Dashboard | null {
  const d = obj(raw);
  if (!num(d.computedAtMs) || !d.kpis) return null;
  const speed = obj(d.speed);
  const mix = obj(d.mix);
  const when = obj(d.whenSent);
  const lost = obj(d.lost);
  const downloads = obj(d.downloads);
  const bills = obj(d.bills);
  const cells = Array.isArray(when.cells) ? when.cells : [];
  return {
    days: DASH_PERIODS.find((days) => days === d.days) ?? 30,
    fromMs: num(d.fromMs),
    toMs: num(d.toMs),
    computedAtMs: num(d.computedAtMs),
    complete: d.complete !== false,
    kpis: comparisons(d.kpis, KPI_KEYS),
    today: comparisons(d.today, TODAY_KEYS),
    series: rows(d.series).filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(str(row.day))).map((row) => ({
      day: str(row.day),
      ...numbers(row, ["requests", "accepted", "accounts", "accountsAdded", "packages", "askedPackages", "billedCents", "askedBilledCents", "paidCents"]),
      apple: numOrNull(row.apple),
      google: numOrNull(row.google),
    })),
    funnel: numbers(d.funnel, ["sent", "priced", "accepted", "received"]),
    speed: {
      medianMinutes: numOrNull(speed.medianMinutes),
      ...numbers(speed, ["answered", "automatic", "withinHourPct"]),
    },
    companies: rows(d.companies).map((row) => ({
      businessId: str(row.businessId),
      name: str(row.name) || str(row.businessId),
      status: str(row.status),
      ...numbers(row, ["asked", "answered", "waiting", "declined", "replied", "accepted", "automatic", "packages", "askedPackages", "billedCents", "paidCents"]),
      medianMinutes: numOrNull(row.medianMinutes),
      unpaidCents: numOrNull(row.unpaidCents),
    })),
    routes: rows(d.routes).map((row) => ({
      countryId: str(row.countryId),
      countryName: str(row.countryName),
      ...numbers(row, ["requests", "packages", "askedPackages", "billedCents"]),
    })),
    mix: {
      ship: numbers(mix.ship, ["sea", "air"]),
      kinds: numbers(mix.kinds, ["barrel", "box", "car", "other"]),
      language: numbers(mix.language, ["fr", "en", "unknown"]),
      channel: numbers(mix.channel, ["web", "app", "whatsapp", "other"]),
      found: numbers(mix.found, ["laawol", "business", "unknown"]),
    },
    whenSent: {
      days: num(when.days) || 90,
      total: num(when.total),
      cells: Array.from({ length: 7 }, (_, day) => {
        const hours = Array.isArray(cells[day]) ? (cells[day] as unknown[]) : [];
        return Array.from({ length: 24 }, (__, hour) => num(hours[hour]));
      }),
    },
    lost: {
      total: num(lost.total),
      byStatus: numbers(lost.byStatus, ["declined", "customerDeclined", "cancelled", "expired"]),
      byReason: rows(lost.byReason).map((row) => ({ reason: str(row.reason), count: num(row.count) })),
    },
    repeat: numbers(d.repeat, ["windowDays", "customers", "repeatCustomers", "sharePct"]),
    downloads: {
      ...numbers(downloads, ["apple", "google"]),
      allTime: numbers(downloads.allTime, ["apple", "google"]),
      throughApple: str(downloads.throughApple),
      throughGoogle: str(downloads.throughGoogle),
      countries: Array.isArray(downloads.countries) ? rows(downloads.countries)
        .filter((row) => /^[A-Z]{2}$/.test(str(row.code)))
        .map((row) => ({ code: str(row.code), ...numbers(row, ["apple", "google", "allTime"]) })) : null,
      noCountry: numbers(downloads.noCountry, ["period", "allTime"]),
    },
    waitlist: rows(d.waitlist).map((row) => ({ countryId: str(row.countryId), countryName: str(row.countryName), shipMode: row.shipMode === "air" || row.shipMode === "sea" ? row.shipMode : "", count: num(row.count) })),
    bills: {
      unpaidCents: numOrNull(bills.unpaidCents),
      byBusiness: rows(bills.byBusiness).map((row) => ({
        businessId: str(row.businessId),
        name: str(row.name) || str(row.businessId),
        unpaidCents: num(row.unpaidCents),
      })),
    },
    activity: rows(d.activity).flatMap((row) => {
      const kind = ACTIVITY_KINDS.find((known) => known === row.kind);
      return kind ? [{
        id: str(row.id),
        atMs: num(row.atMs),
        kind,
        name: str(row.name),
        businessName: str(row.businessName),
        countryId: str(row.countryId),
        countryName: str(row.countryName),
        cents: num(row.cents),
        count: num(row.count),
        what: Array.isArray(row.what) ? row.what : [],
        requestId: str(row.requestId),
      }] : [];
    }),
  };
}

// ---------------------------------------------------------------------------
// Comparisons.
// ---------------------------------------------------------------------------

export type Delta = { direction: "up" | "down" | "same"; /** null: nothing to compare with (the period before had none). */ pct: number | null };

/** How a figure moved against the period before. From zero there is no percentage, only "up". */
export function deltaOf({ value, prev }: Compared): Delta {
  if (value === prev) return { direction: "same", pct: 0 };
  const direction = value > prev ? "up" : "down";
  return { direction, pct: prev > 0 ? Math.round((Math.abs(value - prev) / prev) * 100) : null };
}

export function share(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/**
 * The countries with the most downloads, of the window or of all time, then
 * the rest and the ones no store placed, so the rows always add up.
 */
export function topCountries(downloads: Dashboard["downloads"], allTime: boolean, size = 6): {
  rows: Array<{ code: string; value: number; apple: number; google: number }>;
  others: number;
  unknown: number;
  total: number;
} {
  const value = (row: DownloadCountry) => (allTime ? row.allTime : row.apple + row.google);
  const all = (downloads.countries ?? []).map((row) => ({ code: row.code, value: value(row), apple: row.apple, google: row.google }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
  const others = all.slice(size).reduce((sum, row) => sum + row.value, 0);
  const unknown = allTime ? downloads.noCountry.allTime : downloads.noCountry.period;
  return { rows: all.slice(0, size), others, unknown, total: all.reduce((sum, row) => sum + row.value, unknown) };
}

// ---------------------------------------------------------------------------
// The trend chart.
// ---------------------------------------------------------------------------

export const TREND_METRICS = ["requests", "downloads", "accounts", "packages", "money", "source"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

/** One column: its days, and the parts stacked in it (bottom first). `null` parts are not known yet. */
export type TrendColumn = { from: string; to: string; parts: Array<number | null>; total: number; known: boolean; /** A day of it is not published yet: the total is only so far. */ partial: boolean };

const PARTS: Record<TrendMetric, (day: DashDay) => Array<number | null>> = {
  // Stacked parts always add up to the whole: accepted is not a part of the
  // same day's requests, so requests is one series.
  requests: (day) => [day.requests],
  downloads: (day) => [day.apple, day.google],
  accounts: (day) => [day.accounts, day.accountsAdded],
  packages: (day) => [day.askedPackages, Math.max(0, day.packages - day.askedPackages)],
  money: (day) => [day.paidCents, Math.max(0, day.billedCents - day.paidCents)],
  source: (day) => [day.askedBilledCents, Math.max(0, day.billedCents - day.askedBilledCents)],
};

/** Days per column: each day up to a month, then whole weeks ending today. */
export function columnDays(period: DashPeriod): number {
  return period > 30 ? 7 : 1;
}

export function trendColumns(series: readonly DashDay[], metric: TrendMetric, size: number): TrendColumn[] {
  const columns: TrendColumn[] = [];
  for (let end = series.length; end > 0; end -= size) {
    const days = series.slice(Math.max(0, end - size), end);
    const perDay = days.map(PARTS[metric]);
    const parts = perDay[0].map((_, i) => {
      const known = perDay.map((day) => day[i]).filter((value): value is number => value !== null);
      return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
    });
    columns.unshift({
      from: days[0].day,
      to: days[days.length - 1].day,
      parts,
      total: parts.reduce<number>((sum, value) => sum + (value ?? 0), 0),
      known: parts.some((value) => value !== null),
      partial: perDay.some((day) => day.some((value) => value === null)),
    });
  }
  return columns;
}

/** Round axis steps from 0 to at or above `max`: at most four lines above the base. Counts never get half steps. */
export function axisTicks(max: number, whole = true): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? 10 * power;
  if (whole) step = Math.max(1, Math.ceil(step));
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks.length * step);
  return ticks;
}

/** Which columns carry a date under them: the last always, the rest evenly, as many as fit. */
export function labelledColumns(count: number, fit: number): Set<number> {
  const every = Math.max(1, Math.ceil(count / Math.max(1, fit)));
  const shown = new Set<number>();
  for (let i = count - 1; i >= 0; i -= every) shown.add(i);
  return shown;
}

/** A column with a rounded top and a flat base, as an SVG path. */
export function columnPath(x: number, y: number, width: number, height: number, radius = 4): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  return `M${x} ${y + height}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + width - r}Q${x + width} ${y} ${x + width} ${y + r}V${y + height}Z`;
}

/** A small line over the whole width; a flat line when nothing moved. */
export function sparkPath(values: readonly number[], width: number, height: number, pad = 3): string {
  if (values.length < 2) return "";
  const max = Math.max(...values, 0);
  const step = width / (values.length - 1);
  return values
    .map((value, i) => {
      const y = max > 0 ? height - pad - (value / max) * (height - 2 * pad) : height - pad;
      return `${i ? "L" : "M"}${(i * step).toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("");
}

/** At most 15 points, so 90 days and 7 days both read as one movement. */
export function sparkValues(series: readonly DashDay[], pick: (day: DashDay) => number | null): number[] {
  const size = Math.max(1, Math.ceil(series.length / 15));
  const values: number[] = [];
  for (let end = series.length; end > 0; end -= size) {
    const picked = series.slice(Math.max(0, end - size), end).map(pick);
    // Days a store has not published yet are left off, not drawn as a fall.
    if (!values.length && picked.includes(null)) continue;
    values.unshift(picked.reduce<number>((sum, value) => sum + (value ?? 0), 0));
  }
  return values;
}

/** The band of the hero's flow: one height per step, from the first step's. Never thinner than a hair. */
export function flowPath(counts: readonly number[], width: number, height: number): string {
  if (!counts.length) return "";
  const top = Math.max(counts[0], 1);
  const half = counts.map((count) => Math.max(2, (Math.min(count, top) / top) * (height - 4)) / 2);
  const band = width / counts.length;
  const middle = height / 2;
  const line = (sign: 1 | -1, order: number[]) =>
    order.map((i, at) => {
      const y = (middle + sign * half[i]).toFixed(1);
      const [start, end] = sign < 0 ? [i * band, (i + 0.62) * band] : [(i + 0.62) * band, i * band];
      // The last step runs to the edge.
      const s = (sign > 0 && i === counts.length - 1 ? width : start).toFixed(1);
      const e = (sign < 0 && i === counts.length - 1 ? width : end).toFixed(1);
      if (at === 0) return `${sign < 0 ? "M" : "L"}${s} ${y}L${e} ${y}`;
      const before = order[at - 1];
      const fromX = sign < 0 ? (before + 0.62) * band : before * band;
      const toX = Number(s);
      const mid = ((fromX + toX) / 2).toFixed(1);
      const fromY = (middle + sign * half[before]).toFixed(1);
      return `C${mid} ${fromY} ${mid} ${y} ${s} ${y}L${e} ${y}`;
    }).join("");
  const forward = counts.map((_, i) => i);
  return `${line(-1, forward)}${line(1, [...forward].reverse())}Z`;
}

// ---------------------------------------------------------------------------
// When customers ask: 7 days by 8 parts of the day.
// ---------------------------------------------------------------------------

export const BLOCK_HOURS = 3;
/** Monday first; the server's weeks start on Sunday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function heatBlocks(cells: readonly number[][]): Array<{ weekday: number; counts: number[] }> {
  return WEEK_ORDER.map((weekday) => ({
    weekday,
    counts: Array.from({ length: 24 / BLOCK_HOURS }, (_, block) =>
      (cells[weekday] ?? []).slice(block * BLOCK_HOURS, (block + 1) * BLOCK_HOURS).reduce((sum, n) => sum + n, 0)),
  }));
}

/** The busiest part of the week; null when there is none or several tie. */
export function busiestBlock(cells: readonly number[][]): { weekday: number; block: number; count: number } | null {
  let best: { weekday: number; block: number; count: number } | null = null;
  let tied = false;
  for (const { weekday, counts } of heatBlocks(cells)) {
    counts.forEach((count, block) => {
      if (count > (best?.count ?? 0)) {
        best = { weekday, block, count };
        tied = false;
      } else if (best && count === best.count) tied = true;
    });
  }
  return tied ? null : best;
}

/** 0 (none) to 4 (the most): the step of one blue a cell wears. */
export function heatLevel(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as 1 | 2 | 3 | 4;
}

/** Requests per part of the day, over the whole week. */
export function blockTotals(blocks: ReadonlyArray<{ counts: readonly number[] }>): number[] {
  return Array.from({ length: 24 / BLOCK_HOURS }, (_, block) => blocks.reduce((sum, row) => sum + (row.counts[block] ?? 0), 0));
}

// ---------------------------------------------------------------------------
// To do: only what Laawol itself can move.
// ---------------------------------------------------------------------------

const HOUR_MS = 60 * 60 * 1000;

export type PricedCompany = { businessName: string; status: string; totalCents: number | null };
export type PricedRequest = { id: string; name: string; stage: string; test: boolean; createdAtMs: number; companies: readonly PricedCompany[] };

/** A price so far under another company's for the same request that it is probably a typing mistake. */
export function oddPrices(requests: readonly PricedRequest[]): Array<{ id: string; name: string; businessName: string; cents: number; otherCents: number }> {
  return requests.filter((request) => !request.test && request.stage === "priced").flatMap((request) => {
    const prices = request.companies.filter((c) => c.status === "estimate_sent" && (c.totalCents ?? 0) > 0);
    const top = Math.max(0, ...prices.map((c) => c.totalCents ?? 0));
    return prices.filter((c) => (c.totalCents ?? 0) * 5 < top)
      .map((c) => ({ id: request.id, name: request.name, businessName: c.businessName, cents: c.totalCents ?? 0, otherCents: top }));
  });
}

export type Todo =
  | { kind: "whatsapp"; count: number; oldestMs: number }
  | { kind: "undecided"; count: number }
  | { kind: "price"; businessName: string; name: string; cents: number; otherCents: number; id: string }
  | { kind: "approvals"; count: number }
  | { kind: "bills"; cents: number; companies: number }
  | { kind: "purchases"; count: number }
  | { kind: "shipments"; count: number }
  | { kind: "countries"; people: number; countries: number }
  | { kind: "profiles"; count: number };

/** What waits for Laawol, the most pressing first. Customers come before paperwork. */
export function todoList(input: {
  requests: readonly PricedRequest[];
  nowMs: number;
  whatsapp: { count: number; oldestMs: number };
  approvals: number;
  purchases: number;
  shipments: number;
  profiles: number;
  bills: { unpaidCents: number; companies: number };
  waitlist: ReadonlyArray<{ count: number; countryId?: string }>;
}): Todo[] {
  const undecided = input.requests.filter((r) => !r.test && r.stage === "priced" && input.nowMs - r.createdAtMs > 24 * HOUR_MS).length;
  const people = input.waitlist.reduce((sum, row) => sum + row.count, 0);
  const list: Array<Todo | false> = [
    input.whatsapp.count > 0 && { kind: "whatsapp", ...input.whatsapp },
    ...oddPrices(input.requests).map((price): Todo => ({ kind: "price", ...price })),
    undecided > 0 && { kind: "undecided", count: undecided },
    input.approvals > 0 && { kind: "approvals", count: input.approvals },
    input.purchases > 0 && { kind: "purchases", count: input.purchases },
    input.shipments > 0 && { kind: "shipments", count: input.shipments },
    input.bills.unpaidCents > 0 && { kind: "bills", cents: input.bills.unpaidCents, companies: input.bills.companies },
    people > 0 && { kind: "countries", people, countries: new Set(input.waitlist.filter((row) => row.count > 0).map((row, i) => row.countryId || i)).size },
    input.profiles > 0 && { kind: "profiles", count: input.profiles },
  ];
  return list.filter((item): item is Todo => Boolean(item));
}
