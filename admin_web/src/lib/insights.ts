// Insights (owner, 2026-12-14): six numbers about what works, worked out each
// night by the server into platformInsights/latest. The page only reads them;
// this file is the pure part - reading the stored document safely and the
// words for its numbers - so it can be tested without a browser.

export type InsightsLang = "en" | "fr";

export const INSIGHTS_DOC = ["platformInsights", "latest"] as const;

export type FunnelStage = { id: string; count: number; pct: number };
export type SpeedRow = {
  businessId: string;
  businessName: string;
  answered: number;
  automatic: number;
  waiting: number;
  medianMinutes: number;
};
export type MoneyRow = {
  id: string;
  name: string;
  packages: number;
  priceCents: number;
  paidCents: number;
};
export type CountRow = { id: string; count: number };
export type LostBusinessRow = {
  businessId: string;
  businessName: string;
  declined: number;
  customerDeclined: number;
  cancelled: number;
  expired: number;
  total: number;
};

export type Insights = {
  computedAtMs: number;
  windowDays: number;
  truncated: boolean;
  funnel: { stages: FunnelStage[]; delivered: number; paid: number };
  responseSpeed: SpeedRow[];
  repeat: { windowDays: number; customers: number; repeatCustomers: number; sharePct: number };
  money: { totalPriceCents: number; totalPaidCents: number; byBusiness: MoneyRow[]; byRoute: MoneyRow[] };
  sources: { total: number; byChannel: CountRow[]; byFoundVia: CountRow[]; adTracked: boolean };
  lost: {
    total: number;
    byStatus: { declined: number; customerDeclined: number; cancelled: number; expired: number };
    byReason: Array<{ reason: string; count: number }>;
    byBusiness: LostBusinessRow[];
  };
};

const STAGE_IDS = ["created", "priced", "confirmed", "received", "deliveredOrPaid"];

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function list(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    : [];
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Reads the stored document; null when there is none yet. Malformed parts become empty, never fatal. */
export function parseInsights(raw: unknown): Insights | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const computedAtMs = num(d.computedAtMs);
  if (!computedAtMs) return null;
  const funnel = obj(d.funnel);
  const stagesById = new Map(list(funnel.stages).map((s) => [str(s.id), s]));
  const money = obj(d.money);
  const moneyRow = (row: Record<string, unknown>, idKey: string, nameKey: string): MoneyRow => ({
    id: str(row[idKey]),
    name: str(row[nameKey]) || str(row[idKey]),
    packages: num(row.packages),
    priceCents: num(row.priceCents),
    paidCents: num(row.paidCents),
  });
  const sources = obj(d.sources);
  const countRows = (value: unknown): CountRow[] =>
    list(value).map((row) => ({ id: str(row.id) || "unknown", count: num(row.count) }));
  const lost = obj(d.lost);
  const lostStatus = obj(lost.byStatus);
  const repeat = obj(d.repeat);
  return {
    computedAtMs,
    windowDays: num(d.windowDays) || 30,
    truncated: d.truncated === true,
    funnel: {
      stages: STAGE_IDS.map((id) => {
        const s = stagesById.get(id);
        return { id, count: num(s?.count), pct: num(s?.pct) };
      }),
      delivered: num(funnel.delivered),
      paid: num(funnel.paid),
    },
    responseSpeed: list(d.responseSpeed).map((row) => ({
      businessId: str(row.businessId),
      businessName: str(row.businessName) || str(row.businessId),
      answered: num(row.answered),
      automatic: num(row.automatic),
      waiting: num(row.waiting),
      medianMinutes: num(row.medianMinutes),
    })),
    repeat: {
      windowDays: num(repeat.windowDays) || 90,
      customers: num(repeat.customers),
      repeatCustomers: num(repeat.repeatCustomers),
      sharePct: num(repeat.sharePct),
    },
    money: {
      totalPriceCents: num(money.totalPriceCents),
      totalPaidCents: num(money.totalPaidCents),
      byBusiness: list(money.byBusiness).map((r) => moneyRow(r, "businessId", "businessName")),
      byRoute: list(money.byRoute).map((r) => moneyRow(r, "countryId", "countryName")),
    },
    sources: {
      total: num(sources.total),
      byChannel: countRows(sources.byChannel),
      byFoundVia: countRows(sources.byFoundVia),
      adTracked: sources.adTracked === true,
    },
    lost: {
      total: num(lost.total),
      byStatus: {
        declined: num(lostStatus.declined),
        customerDeclined: num(lostStatus.customerDeclined),
        cancelled: num(lostStatus.cancelled),
        expired: num(lostStatus.expired),
      },
      byReason: list(lost.byReason).map((r) => ({ reason: str(r.reason), count: num(r.count) })),
      byBusiness: list(lost.byBusiness).map((r) => ({
        businessId: str(r.businessId),
        businessName: str(r.businessName) || str(r.businessId),
        declined: num(r.declined),
        customerDeclined: num(r.customerDeclined),
        cancelled: num(r.cancelled),
        expired: num(r.expired),
        total: num(r.total),
      })),
    },
  };
}

function number(value: number, lang: InsightsLang, digits = 1): string {
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: digits }).format(value);
}

/** "45 min", "2.5 h", "3 d" - the median wait for a first estimate. */
export function formatMinutes(minutes: number, lang: InsightsLang = "en"): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "-";
  if (minutes < 60) return `${number(minutes, lang)} min`;
  if (minutes < 60 * 48) return `${number(minutes / 60, lang)} h`;
  return `${number(minutes / 1440, lang)} ${lang === "fr" ? "j" : "d"}`;
}

/** "12.5%" (French: "12,5 %"). */
export function formatPercent(value: number, lang: InsightsLang = "en"): string {
  const n = number(Number.isFinite(value) ? value : 0, lang);
  return lang === "fr" ? `${n} %` : `${n}%`;
}

/** Whole dollars from cents, "$1,234" (fr: "1 234 $US"). */
export function formatDollars(cents: number, lang: InsightsLang = "en"): string {
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format((Number.isFinite(cents) ? cents : 0) / 100);
}

/** The share of the previous stage that carried on, 0 for the first stage or an empty one. */
export function carriedOnPct(stages: FunnelStage[], index: number): number {
  if (index <= 0 || index >= stages.length) return 0;
  const before = stages[index - 1].count;
  return before > 0 ? Math.round((stages[index].count / before) * 1000) / 10 : 0;
}

const SOURCE_LABELS: Record<string, Record<InsightsLang, string>> = {
  web: { en: "Website", fr: "Site web" },
  app: { en: "App", fr: "Application" },
  whatsapp: { en: "WhatsApp", fr: "WhatsApp" },
  laawol: { en: "Found on Laawol", fr: "Trouvé sur Laawol" },
  business: { en: "Business's own link", fr: "Lien de l’entreprise" },
  unknown: { en: "Not recorded", fr: "Non enregistré" },
};

/** A channel or "found via" id in words; an id the page does not know is shown as stored. */
export function sourceLabel(id: string, lang: InsightsLang = "en"): string {
  return SOURCE_LABELS[id]?.[lang] ?? id;
}

/** The reason line the server stores when nobody gave one. */
export const NO_REASON = "(no reason given)";
export function reasonLabel(reason: string, lang: InsightsLang = "en"): string {
  if (reason === NO_REASON) return lang === "fr" ? "(aucune raison donnée)" : NO_REASON;
  return reason;
}
