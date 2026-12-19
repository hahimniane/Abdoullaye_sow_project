/**
 * WhatsApp "waiting for your reply" - the pure half (docs/WHATSAPP_WAITING.md).
 *
 * The server keeps the counts (businesses/{id}/supportCounters/whatsapp and
 * appConfig/whatsappWaiting, my_flutter_app/functions/whatsapp_waiting.js);
 * this turns them into the red badge, the Today card words and the wait
 * times. Labels are whole English sentences (one french-dom.ts key each); the
 * figures are shown in their own `data-no-translate` span. Nothing imports
 * Firebase, so it is unit-tested in node.
 */

type Row = Record<string, unknown>;

function whole(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function asRow(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
}

/** A business's counter: businesses/{id}/supportCounters/whatsapp. */
export type BusinessWaiting = { waiting: number; oldestWaitingAtMs: number };

export function readBusinessWaiting(data: unknown): BusinessWaiting {
  const row = asRow(data);
  return { waiting: whole(row.waiting), oldestWaitingAtMs: whole(row.oldestWaitingAtMs) };
}

/** Laawol's numbers: appConfig/whatsappWaiting. */
export type LaawolWaiting = {
  laawolWaiting: number;
  oldestLaawolWaitingAtMs: number;
  byBusiness: Record<string, number>;
  /** Still in Laawol's inbox but matched to a business: never Laawol's alert. */
  belongingWaiting: number;
  /** business id -> name, as the server saw it on the conversations. */
  names: Record<string, string>;
};

export function readLaawolWaiting(data: unknown): LaawolWaiting {
  const row = asRow(data);
  const byBusiness: Record<string, number> = {};
  for (const [id, count] of Object.entries(asRow(row.byBusiness))) {
    const n = whole(count);
    if (n > 0) byBusiness[id] = n;
  }
  return {
    laawolWaiting: whole(row.laawolWaiting),
    oldestLaawolWaitingAtMs: whole(row.oldestLaawolWaitingAtMs),
    byBusiness,
    belongingWaiting: whole(row.belongingWaiting),
    names: Object.fromEntries(
      Object.entries(asRow(row.names)).filter(([, v]) => typeof v === "string" && v),
    ) as Record<string, string>,
  };
}

/** The red number on a Support entry: nothing at 0, "9+" above 9. */
export function waitingBadge(count: number): string {
  const n = whole(count);
  if (n <= 0) return "";
  return n > 9 ? "9+" : String(n);
}

/** The card's sentence after the figure (the figure is its own span). */
export function waitingCardLabel(count: number): string {
  return whole(count) === 1 ? "customer waiting for your reply" : "customers waiting for your reply";
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long somebody has waited: "45 min", "3 h", "2 days" / "2 jours". */
export function formatWait(sinceMs: number, nowMs: number, language: "en" | "fr" = "en"): string {
  const since = whole(sinceMs);
  if (since <= 0) return "";
  const elapsed = Math.max(0, nowMs - since);
  if (elapsed < HOUR) return `${Math.max(1, Math.floor(elapsed / MINUTE))} min`;
  if (elapsed < 2 * DAY) return `${Math.floor(elapsed / HOUR)} h`;
  const days = Math.floor(elapsed / DAY);
  if (language === "fr") return `${days} jours`;
  return `${days} days`;
}

export type LaawolWaitingRow = { id: string; name: string; count: number };

/**
 * Laawol-origin conversations per business, biggest first. A business that
 * is not in the list reads as "Unassigned" (the conversation has no
 * suggested business yet).
 */
export function laawolWaitingRows(
  byBusiness: Record<string, number>,
  names: Record<string, string>,
): LaawolWaitingRow[] {
  return Object.entries(byBusiness)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => ({
      id,
      name: id === "unassigned" ? "Unassigned" : names[id] || id,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
