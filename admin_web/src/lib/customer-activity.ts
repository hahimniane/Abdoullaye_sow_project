import type { MyShipmentItem } from "./phone-accounts.ts";

/**
 * "My activity" (owner decision 2026-12-12): the account-based rows
 * (barrels, freight, transport, parking, cars, quotes) and the packages
 * businesses recorded with the customer's verified phone are one list, each
 * record once. Pure logic, no React, so it is unit-tested.
 */

/** A record the signed-in account already lists (from Firestore by uid). */
export type ActivityAccountRecord = {
  collection: string;
  id: string;
  createdAtMs: number;
};

export type ActivityEntry =
  | { kind: "account"; key: string; sortMs: number; record: ActivityAccountRecord }
  | { kind: "phone"; key: string; sortMs: number; item: MyShipmentItem };

/** The filter chip: everything, or the Laawol packages (phone items + container lines / requests). */
export type ActivityFilter = "all" | "packages";

const PACKAGE_COLLECTIONS = new Set(["containerLines", "packageRequests"]);

export function activityKey(collection: string, id: string): string {
  return `${collection}/${id}`;
}

/** Firestore Timestamp | Date | number | {seconds} -> ms; 0 when unknown. */
export function toActivityMs(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (value && typeof value === "object") {
    const v = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof v.toMillis === "function") {
      const ms = v.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    const seconds = typeof v.seconds === "number" ? v.seconds : v._seconds;
    if (typeof seconds === "number") return seconds * 1000;
  }
  return 0;
}

export function accountKeySet(records: readonly Pick<ActivityAccountRecord, "collection" | "id">[]): Set<string> {
  return new Set(records.map((record) => activityKey(record.collection, record.id)));
}

/** A phone item matches the search by tracking code or business name (case-insensitive). */
export function phoneItemMatches(item: MyShipmentItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (item.trackingCode.toLowerCase().includes(needle)) return true;
  if (item.businessName.toLowerCase().includes(needle)) return true;
  return item.parts.some((part) => part.trackingCode.toLowerCase().includes(needle));
}

/** "This isn't mine" is hidden on a request the customer sent from their own account. */
export function canReportNotMine(item: Pick<MyShipmentItem, "ownRequest">): boolean {
  return !item.ownRequest;
}

/**
 * One list, newest first, each record once. A phone item whose key matches an
 * account record is dropped: the account row wins. Ties keep input order
 * (account rows before phone items).
 */
export function buildActivity(input: {
  account: readonly ActivityAccountRecord[];
  phone: readonly MyShipmentItem[];
  filter?: ActivityFilter;
  query?: string;
}): ActivityEntry[] {
  const filter = input.filter ?? "all";
  const query = input.query ?? "";
  const taken = accountKeySet(input.account);
  const entries: ActivityEntry[] = [];
  for (const record of input.account) {
    if (filter === "packages" && !PACKAGE_COLLECTIONS.has(record.collection)) continue;
    if (query.trim()) continue; // account rows have no tracking code / business here; search narrows to phone items
    entries.push({
      kind: "account",
      key: activityKey(record.collection, record.id),
      sortMs: record.createdAtMs,
      record,
    });
  }
  const seen = new Set<string>();
  for (const item of input.phone) {
    if (taken.has(item.key) || seen.has(item.key)) continue;
    if (!phoneItemMatches(item, query)) continue;
    seen.add(item.key);
    entries.push({ kind: "phone", key: item.key, sortMs: item.createdAtMs, item });
  }
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.sortMs - a.entry.sortMs || a.index - b.index)
    .map(({ entry }) => entry);
}

/** The phone items to show in the Packages list: deduped against the account rows, filtered, newest first. */
export function visiblePhoneItems(
  account: readonly ActivityAccountRecord[],
  phone: readonly MyShipmentItem[],
  query = "",
): MyShipmentItem[] {
  return buildActivity({ account, phone, filter: "packages", query }).flatMap((entry) =>
    entry.kind === "phone" ? [entry.item] : [],
  );
}
