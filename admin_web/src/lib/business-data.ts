"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, doc, getCountFromServer, limit, onSnapshot, query, where } from "firebase/firestore";

import { hasSeaContainerFromCounts } from "@/lib/air-only";
import { db } from "@/lib/firebase";
import { buildVinPlacementIndex, type VinPlacement } from "@/lib/container-manifest";
import {
  DEFAULT_PAGE_SIZE,
  businessCollectionPlan,
  mergePages,
  type BusinessCollectionOptions,
} from "@/lib/paged-query";
import { transferReadOptions, type TransferRead } from "@/lib/inventory-transfers";
import { parkingMonthBoundsMs, parkingMonthQueryPlan, shiftMonthKey } from "@/lib/parking-month-statement";
import { useDocsWhereIn, usePagedQuery, type PagedRows } from "@/lib/use-paged-query";
import type { FirestoreRow } from "@/types/admin";

export type BusinessRowsResult = PagedRows;

export type { BusinessCollectionOptions };

function timestampMs(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === "object") {
    const candidate = value as {
      seconds?: unknown;
      nanoseconds?: unknown;
      toDate?: unknown;
      toMillis?: unknown;
    };
    if (typeof candidate.toMillis === "function") {
      const millis = candidate.toMillis() as unknown;
      return typeof millis === "number" && Number.isFinite(millis) ? millis : 0;
    }
    if (typeof candidate.toDate === "function") {
      const date = candidate.toDate() as unknown;
      return date instanceof Date ? date.getTime() : 0;
    }
    if (typeof candidate.seconds === "number") {
      const nanos =
        typeof candidate.nanoseconds === "number" ? candidate.nanoseconds : 0;
      return candidate.seconds * 1000 + Math.floor(nanos / 1000000);
    }
  }
  return 0;
}

function activityMs(row: FirestoreRow): number {
  return Math.max(timestampMs(row.updatedAt), timestampMs(row.createdAt));
}

export function sortByActivityDesc(rows: FirestoreRow[]): FirestoreRow[] {
  return [...rows].sort((a, b) => {
    const dateCompare = activityMs(b) - activityMs(a);
    if (dateCompare !== 0) return dateCompare;
    return a.id.localeCompare(b.id);
  });
}

/**
 * A business's documents in a top-level collection, scoped by businessId,
 * live, and either paged in order or complete (see the options).
 */
export function useBusinessCollection(
  name: string,
  businessId: string,
  enabled: boolean,
  options: BusinessCollectionOptions = {},
): BusinessRowsResult {
  const scopedBusinessId = businessId.trim();
  const plan = businessCollectionPlan(scopedBusinessId, options);
  const result = usePagedQuery({
    source: scopedBusinessId ? { path: [name] } : null,
    filters: plan.filters,
    orderBy: plan.orderBy,
    pageSize: plan.pageSize,
    enabled: enabled && Boolean(scopedBusinessId),
  });
  const sortMode = options.sort ?? "activity";
  const rows = useMemo(
    () => (sortMode === "activity" ? sortByActivityDesc(result.rows) : result.rows),
    [result.rows, sortMode],
  );
  return { ...result, rows };
}

/**
 * Whether a business has any document in `name` - one document read (plus
 * changes to it), never the collection. For "does this tab have anything to
 * show", which used to subscribe to every car the business ever listed.
 */
export function useBusinessHasRecords(name: string, businessId: string, enabled: boolean): {
  hasRecords: boolean;
  loading: boolean;
} {
  const scopedBusinessId = businessId.trim();
  const active = enabled && Boolean(scopedBusinessId);
  const [state, setState] = useState<{ key: string; hasRecords: boolean }>({ key: "", hasRecords: false });
  const key = `${name}|${scopedBusinessId}`;
  useEffect(() => {
    if (!active) return undefined;
    // Existence only: any one matching document answers the question, so no
    // order is needed (and none is asked of an index).
    return onSnapshot(
      query(collection(db, name), where("businessId", "==", scopedBusinessId), limit(1)),
      (snapshot) => setState({ key, hasRecords: !snapshot.empty }),
      () => setState({ key, hasRecords: false }),
    );
  }, [active, key, name, scopedBusinessId]);
  // An unanswered probe reads as "nothing yet" rather than spinning: the tab
  // it gates simply appears once the answer arrives.
  return { hasRecords: active && state.key === key && state.hasRecords, loading: active && state.key !== key };
}

/**
 * One document, live - the record a detail view is open on, so it stays on
 * screen even when it leaves the filtered page it was picked from.
 */
export function useLiveDoc(name: string, id: string, enabled: boolean): FirestoreRow | null {
  return useLiveDocRead(name, id, enabled).row;
}

/**
 * A live document with its read state: `settled` turns true once the server
 * has answered (the document, or "missing"/"refused" as a null row), so a
 * caller can tell "still loading" from "not available".
 */
export function useLiveDocRead(name: string, id: string, enabled: boolean): { row: FirestoreRow | null; settled: boolean; failed: boolean } {
  const [state, setState] = useState<{ key: string; row: FirestoreRow | null; failed?: boolean }>({ key: "", row: null });
  const key = `${name}/${id}`;
  const active = enabled && Boolean(id);
  useEffect(() => {
    if (!active) return undefined;
    return onSnapshot(
      doc(db, name, id),
      (snap) => setState({ key, row: snap.exists() ? { id: snap.id, _path: snap.ref.path, ...snap.data() } : null }),
      () => setState({ key, row: null, failed: true }),
    );
  }, [active, id, key, name]);
  const settled = active && state.key === key;
  return { row: settled ? state.row : null, settled, failed: settled && state.failed === true };
}

/** Midnight UTC of today: a stay whose end is before it has ended. */
export function startOfUtcDayMs(now: Date = new Date()): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/**
 * The stays still running - in the lot, reserved, or open-ended - complete
 * and live. Bounded by the lot's capacity, so read whole: every stay whose
 * `occupancyEndMs` (its leave date, or "never" for an open-ended stay; the
 * server keeps it on every write) is today or later. That is exactly the
 * stays businessParkingEndLabel does not call "Ended".
 */
export function useActiveParkedCars(businessId: string, enabled: boolean): BusinessRowsResult {
  const todayMs = startOfUtcDayMs();
  return useBusinessCollection("parkedCars", businessId, enabled, {
    pageSize: null,
    where: [["occupancyEndMs", ">=", todayMs]],
  });
}

/**
 * The stays that have ended - history that only grows - most recently ended
 * first, a page at a time. Together with useActiveParkedCars this is every
 * stay exactly once (the two split on the same `occupancyEndMs` boundary).
 */
export function useParkedCarHistory(businessId: string, enabled: boolean): BusinessRowsResult {
  const todayMs = startOfUtcDayMs();
  return useBusinessCollection("parkedCars", businessId, enabled, {
    pageSize: DEFAULT_PAGE_SIZE,
    orderBy: "occupancyEndMs",
    direction: "desc",
    where: [["occupancyEndMs", "<", todayMs]],
    sort: "query",
  });
}

/** Open container statuses: a car on an arrived box is no longer "placed". */
export const OPEN_CONTAINER_STATUSES = ["loading", "shipped"] as const;

/**
 * Which open container each VIN is on, for the "In MSKU1234567" badge under a
 * parked car or a ledger job. Reads only the open containers (few, read
 * whole) and their lines (batched `in` by container id) - never the
 * business's whole loading history, which the badge ignores anyway
 * (buildVinPlacementIndex skips arrived boxes).
 */
export function useOpenContainerPlacements(businessId: string, enabled: boolean): {
  placements: Map<string, VinPlacement>;
  loading: boolean;
  error: string;
} {
  const open = useBusinessCollection("containers", businessId, enabled, {
    pageSize: null,
    where: [["status", "in", [...OPEN_CONTAINER_STATUSES]]],
    sort: "query",
  });
  const containerIds = useMemo(() => open.rows.map((row) => String(row.id)), [open.rows]);
  const lines = useDocsWhereIn({
    collection: "containerLines",
    field: "containerId",
    values: containerIds,
    filters: [["businessId", "==", businessId.trim()]],
    enabled: enabled && Boolean(businessId.trim()),
  });
  const placements = useMemo(
    () => buildVinPlacementIndex(lines.rows, open.rows),
    [lines.rows, open.rows],
  );
  return { placements, loading: open.loading || lines.loading, error: open.error || lines.error };
}

/**
 * The packages dropped off and still waiting for a container, live and whole:
 * a short list that empties as containers claim them. `containerLines` where
 * businessId and containerStatus both equal a value - the pair the existing
 * composite index already serves.
 */
export function useWaitingPackages(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("containerLines", businessId, enabled, {
    pageSize: null,
    where: [["containerStatus", "==", "waiting"]],
    sort: "query",
  });
}

/**
 * The business's open package requests (docs/PACKAGE_REQUESTS.md §8.3),
 * live and whole: new, estimate sent, confirmed. Newest first, on the
 * businessId + status + createdAt index. Closed ones drop out by themselves.
 */
export function usePackageRequests(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("packageRequests", businessId, enabled, {
    pageSize: null,
    orderBy: "createdAt",
    direction: "desc",
    where: [["status", "in", ["new", "estimate_sent", "confirmed"]]],
    sort: "query",
  });
}

/**
 * The business's requests still waiting for its price (status "new"), live,
 * for the pop-up and red bar on every page (docs/WAITING_REQUESTS.md). On
 * the businessId + status + createdAt index.
 */
export function usePackageRequestsWaiting(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("packageRequests", businessId, enabled, {
    pageSize: null,
    orderBy: "createdAt",
    direction: "desc",
    where: [["status", "==", "new"]],
    sort: "query",
  });
}

/**
 * The asks that ended for this business (docs/ASK_BUSINESSES.md §8 "Closed"):
 * the customer chose another business, did not choose, or this business did
 * not answer. Newest first, the page of 20 the list shows, on the
 * businessId + ask.state + closedAtMs index. The panel keeps the last 14 days.
 */
export function usePackageAskClosed(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("packageRequests", businessId, enabled, {
    pageSize: 20,
    orderBy: "closedAtMs",
    direction: "desc",
    where: [["ask.state", "in", ["lost", "no_choice", "no_answer"]]],
    sort: "query",
  });
}

/**
 * This business's ask counters (`packageAskStats/{businessId}`, docs/ASK_BUSINESSES.md
 * §3): one live document, read by admins and people of the business with the
 * containers section. A missing document is "nothing yet".
 */
export function usePackageAskStats(businessId: string, enabled: boolean): FirestoreRow | null {
  return useLiveDoc("packageAskStats", businessId, enabled);
}

/**
 * A shop's products, live: the ones on sale (`archived == false`) or the ones
 * put away (`archived == true`), whole - a shop's catalogue is bounded the way
 * its team is. Two equalities, so no composite index; the list orders itself
 * by name. Never the sales or stock history, which only grow.
 */
export function useInventoryItems(businessId: string, archived: boolean, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("inventoryItems", businessId, enabled, {
    pageSize: null,
    where: [["archived", "==", archived]],
    sort: "query",
  });
}

/**
 * A shop's counter sales, newest first, a page at a time (the history only
 * grows). Staff who work in one store only are asked for that store's sales
 * (`storeId`), which is what the rules let them read; everyone else reads
 * them all and narrows by store on screen.
 */
export function useInventorySales(businessId: string, enabled: boolean, storeId = ""): BusinessRowsResult {
  const store = storeId.trim();
  return useBusinessCollection("inventorySales", businessId, enabled, {
    ...(store ? { where: [["storeId", "==", store]] } : {}),
    sort: "query",
  });
}

/** A business's product categories, whole (a short list), archived ones included. */
export function useInventoryCategories(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("inventoryCategories", businessId, enabled, { pageSize: null, sort: "query" });
}

/** A business's product brands, whole (a short list), archived ones included. */
export function useInventoryBrands(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("inventoryBrands", businessId, enabled, { pageSize: null, sort: "query" });
}

/** A business's stores, whole (a handful), archived ones included. */
export function useInventoryStores(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("inventoryStores", businessId, enabled, { pageSize: null, sort: "query" });
}

/**
 * The per-store counts, whole: one row per product and store that holds a
 * count. Staff who work in one store only are asked for that store's rows
 * (`storeId`), the only ones the rules let them read.
 */
export function useInventoryStock(businessId: string, enabled: boolean, storeId = ""): BusinessRowsResult {
  const store = storeId.trim();
  return useBusinessCollection("inventoryStock", businessId, enabled, {
    pageSize: null,
    ...(store ? { where: [["storeId", "==", store]] } : {}),
    sort: "query",
  });
}

/**
 * The sales that still owe money (credit, v4), whole: `creditStatus == "open"`
 * is a short list by nature. Staff of one store ask for their store's only
 * (the rules refuse an unscoped read for them).
 */
export function useInventoryOpenCredit(businessId: string, enabled: boolean, storeId = ""): BusinessRowsResult {
  const store = storeId.trim();
  return useBusinessCollection("inventorySales", businessId, enabled, {
    pageSize: null,
    where: [...(store ? [["storeId", "==", store] as const] : []), ["creditStatus", "==", "open"]],
    sort: "query",
  });
}

/** One credit sale's later payments, whole (reverted ones included), store-scoped like the sale. */
export function useInventoryCreditPayments(businessId: string, saleId: string, enabled: boolean, storeId = ""): BusinessRowsResult {
  const store = storeId.trim();
  return useBusinessCollection("inventoryCreditPayments", businessId, enabled && Boolean(saleId), {
    pageSize: null,
    where: [...(store ? [["storeId", "==", store] as const] : []), ["saleId", "==", saleId]],
    sort: "query",
  });
}

/** The collections the sales history reads by period. */
export type InventoryPeriodCollection = "inventorySales" | "inventoryMovements" | "inventoryCreditPayments";

/**
 * What one period holds in a history collection, newest first: `createdAt`
 * from `startMs` (included) to `endMs` (excluded), capped at `pageSize` with
 * "Load more" past it. Staff of one store read their store's rows only.
 */
export function useInventoryPeriodRows(
  name: InventoryPeriodCollection,
  businessId: string,
  enabled: boolean,
  { storeId = "", startMs, endMs, pageSize }: { storeId?: string; startMs: number; endMs: number; pageSize: number },
): BusinessRowsResult {
  const store = storeId.trim();
  return useBusinessCollection(name, businessId, enabled && endMs > startMs, {
    pageSize,
    where: [
      ...(store ? [["storeId", "==", store] as const] : []),
      ["createdAt", ">=", new Date(startMs)],
      ["createdAt", "<", new Date(endMs)],
    ],
    orderBy: "createdAt",
    direction: "desc",
    sort: "query",
  });
}

/**
 * Store transfers (v5): the open ones (draft, in transit, in review; whole),
 * the recent ones (newest first, capped), or the ones received since the
 * month began. Staff tied to one store may only read transfers from or to it,
 * and the rules refuse an unscoped list, so for them the read is two queries
 * (`fromStoreId ==` and `toStoreId ==`) merged; everyone else reads one. The
 * shapes come from `transferReadOptions`, which the index test checks.
 */
export function useInventoryTransfers(
  read: TransferRead,
  businessId: string,
  enabled: boolean,
  storeId = "",
  monthStart = 0,
): BusinessRowsResult {
  const store = storeId.trim();
  const fromRead = useBusinessCollection("inventoryTransfers", businessId, enabled,
    transferReadOptions(read, store ? "from" : "", store, monthStart));
  const toRead = useBusinessCollection("inventoryTransfers", businessId, enabled && Boolean(store),
    transferReadOptions(read, "to", store, monthStart));
  const rows = useMemo(
    () => (store ? mergePages([fromRead.rows, toRead.rows]) : fromRead.rows),
    [store, fromRead.rows, toRead.rows],
  );
  const { loadMore: loadMoreFrom, refresh: refreshFrom, hasMore: moreFrom } = fromRead;
  const { loadMore: loadMoreTo, refresh: refreshTo, hasMore: moreTo } = toRead;
  return {
    rows,
    loading: fromRead.loading || (Boolean(store) && toRead.loading),
    loadingMore: fromRead.loadingMore || toRead.loadingMore,
    error: fromRead.error || (store ? toRead.error : ""),
    hasMore: moreFrom || (Boolean(store) && moreTo),
    loadMore: () => {
      if (moreFrom) loadMoreFrom();
      if (store && moreTo) loadMoreTo();
    },
    refresh: () => {
      refreshFrom();
      if (store) refreshTo();
    },
  };
}

/** One product's stock history, newest first, a page at a time. */
export function useInventoryMovements(businessId: string, itemId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("inventoryMovements", businessId, enabled && Boolean(itemId), {
    where: [["itemId", "==", itemId]],
    sort: "query",
  });
}

/**
 * What one month's parking bills are built from, live: the five narrow reads
 * of parkingMonthQueryPlan (the server's month-end notice makes the same
 * ones), each complete and bounded by the month - or, for cars still unpaid,
 * by the unpaid state: a car that left in an earlier month still owing comes
 * along as "unpaid from before" (docs/PARKING_CARRYOVER.md), merged by id with
 * the month's cars. A payment recorded on a car flips its bill by itself, as
 * it always did.
 */
export function useParkingMonthInputs(businessId: string, monthKey: string, enabled: boolean): {
  cars: FirestoreRow[];
  activities: FirestoreRow[];
  loading: boolean;
  error: string;
} {
  const plan = parkingMonthQueryPlan(monthKey);
  const active = enabled && plan !== null;
  const complete = { pageSize: null, sort: "query" } as const;
  const cars = useBusinessCollection("parkedCars", businessId, active, {
    ...complete,
    where: plan?.cars.where ?? [],
  });
  const unpaidCars = useBusinessCollection("parkedCars", businessId, active, {
    ...complete,
    where: plan?.unpaidCars.where ?? [],
  });
  const inMonth = useBusinessCollection("lotActivities", businessId, active, {
    ...complete,
    where: plan?.inMonth.where ?? [],
    orderBy: "activityDate",
    direction: "desc",
  });
  const unsettled = useBusinessCollection("lotActivities", businessId, active, {
    ...complete,
    where: plan?.unsettled.where ?? [],
  });
  const undated = useBusinessCollection("lotActivities", businessId, active, {
    ...complete,
    where: plan?.undated.where ?? [],
  });
  const activities = useMemo(
    () => mergePages([inMonth.rows, unsettled.rows, undated.rows]),
    [inMonth.rows, unsettled.rows, undated.rows],
  );
  const allCars = useMemo(
    () => mergePages([cars.rows, unpaidCars.rows]),
    [cars.rows, unpaidCars.rows],
  );
  return {
    cars: allCars,
    activities,
    loading: cars.loading || unpaidCars.loading || inMonth.loading || unsettled.loading || undated.loading,
    error: cars.error || unpaidCars.error || inMonth.error || unsettled.error || undated.error,
  };
}

/**
 * The month's bill payments (docs/PARKING_BILL_PAYMENTS.md): each part of a
 * month bill paid at once, shown on the customer's Month end card. One
 * complete read - two equalities (business, month), so no composite index.
 * `available` is false when the read failed: the card then says the payments
 * could not be loaded, and the rest of the page is unaffected.
 */
export function useParkingBillPayments(businessId: string, monthKey: string, enabled: boolean): {
  rows: FirestoreRow[];
  loading: boolean;
  available: boolean;
} {
  const active = enabled && parkingMonthQueryPlan(monthKey) !== null;
  const read = useBusinessCollection("parkingBillPayments", businessId, active, {
    pageSize: null,
    sort: "query",
    where: [["monthKey", "==", monthKey]],
  });
  return { rows: read.rows, loading: read.loading, available: active && !read.error };
}

/**
 * The month's team settlements ("I paid everything", docs/TEAM_SETTLE.md),
 * shown on each team member's Month end card. Two equalities (business,
 * month), so no composite index; `available` is false when the read failed.
 */
export function useStaffMonthSettlements(businessId: string, monthKey: string, enabled: boolean): {
  rows: FirestoreRow[];
  loading: boolean;
  available: boolean;
} {
  const active = enabled && parkingMonthQueryPlan(monthKey) !== null;
  const read = useBusinessCollection("staffMonthSettlements", businessId, active, {
    pageSize: null,
    sort: "query",
    where: [["monthKey", "==", monthKey]],
  });
  return { rows: read.rows, loading: read.loading, available: active && !read.error };
}

/**
 * What staff expenses are netted from on the month's bills
 * (docs/STAFF_EXPENSE_CREDIT.md): every lot expense and every paid-back
 * record of the business. Both sides are cumulative ("every expense already
 * recorded counts"), so each read is the whole collection, equality-only.
 * `available` is false when either read failed (a team member without the
 * ledger permission is refused): the bills are then shown without netting,
 * never half-netted. The expense lines (`lotExpenseLines`, a short list)
 * only name each expense on the bill ("grosseries · tissu, cups"); without
 * them an expense reads as its note.
 */
export function useStaffExpenseCreditInputs(businessId: string, enabled: boolean): {
  entries: FirestoreRow[];
  repayments: FirestoreRow[];
  lines: FirestoreRow[];
  loading: boolean;
  available: boolean;
} {
  const complete = { pageSize: null, sort: "query" } as const;
  const entries = useBusinessCollection("lotExpenseEntries", businessId, enabled, complete);
  const repayments = useBusinessCollection("staffExpenseRepayments", businessId, enabled, complete);
  const lines = useBusinessCollection("lotExpenseLines", businessId, enabled, complete);
  return {
    entries: entries.rows,
    repayments: repayments.rows,
    lines: lines.rows,
    loading: entries.loading || repayments.loading,
    available: enabled && !entries.error && !repayments.error,
  };
}

/**
 * The parked cars a staff member's parking bill can be linked to: every
 * stay still on the lot or ended in the last twelve months (the same
 * `occupancyEndMs >=` read the month's bills make, so it has its index).
 * Only while the link picker is open.
 */
export function useParkingLinkCars(businessId: string, enabled: boolean): BusinessRowsResult {
  const since = parkingMonthBoundsMs(shiftMonthKey(new Date().toISOString().slice(0, 7), -12))?.startMs ?? 0;
  return useBusinessCollection("parkedCars", businessId, enabled, {
    pageSize: null,
    sort: "query",
    where: [["occupancyEndMs", ">=", since]],
  });
}

/** A business's team. Bounded by nature, so read whole. */
export function useBusinessStaff(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessCollection("users", businessId, enabled, { pageSize: null });
}

function useBusinessSubcollection(
  subcollection: string,
  businessId: string,
  enabled: boolean,
  options: { pageSize: number | null; orderBy?: string },
): BusinessRowsResult {
  const scopedBusinessId = businessId.trim();
  const result = usePagedQuery({
    source: scopedBusinessId ? { path: ["businesses", scopedBusinessId, subcollection] } : null,
    orderBy: options.pageSize != null || options.orderBy
      ? { field: options.orderBy ?? "createdAt", direction: "desc" }
      : null,
    pageSize: options.pageSize,
    enabled: enabled && Boolean(scopedBusinessId),
    rowExtra: () => ({ businessId: scopedBusinessId }),
  });
  const rows = useMemo(() => sortByActivityDesc(result.rows), [result.rows]);
  return { ...result, rows };
}

/** The countries a business serves: a short list, read whole. */
export function useBusinessDestinations(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessSubcollection("destinationCountries", businessId, enabled, { pageSize: null });
}

/** A business's office locations: a short list, read whole. */
export function useBusinessOfficeLocations(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessSubcollection("officeLocations", businessId, enabled, { pageSize: null });
}

/** Reviews grow without bound: newest first, paged. */
export function useBusinessReviews(businessId: string, enabled: boolean): BusinessRowsResult {
  return useBusinessSubcollection("reviews", businessId, enabled, { pageSize: DEFAULT_PAGE_SIZE });
}

/**
 * How many of a business's documents carry each value of `field` - a count
 * aggregation per value (one index-entry read per 1,000 matches), never a
 * read of the documents. null until answered, and null again if it fails, so
 * a count is never a guess. Asked once per distinct set of values.
 */
export function useBusinessCountsByValue(
  name: string,
  businessId: string,
  field: string,
  values: readonly string[],
  enabled: boolean,
): Map<string, number | null> {
  const scopedBusinessId = businessId.trim();
  const wanted = useMemo(
    () => Array.from(new Set(values.filter(Boolean))).sort(),
    // Compared by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [values.join("\u0000")],
  );
  const key = JSON.stringify([name, scopedBusinessId, field, wanted]);
  const [state, setState] = useState<{ key: string; counts: Map<string, number | null> }>(
    { key: "", counts: new Map() },
  );
  useEffect(() => {
    if (!enabled || !scopedBusinessId || wanted.length === 0) return undefined;
    let cancelled = false;
    void Promise.all(wanted.map(async (value) => {
      try {
        const snap = await getCountFromServer(query(
          collection(db, name),
          where("businessId", "==", scopedBusinessId),
          where(field, "==", value),
        ));
        return [value, snap.data().count] as const;
      } catch {
        return [value, null] as const;
      }
    })).then((entries) => {
      if (!cancelled) setState({ key, counts: new Map(entries) });
    });
    return () => {
      cancelled = true;
    };
    // `key` carries every input by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return state.key === key ? state.counts : new Map();
}

/**
 * Whether the business has a sea container (docs/SHIPPING_SIMPLE_HOME.md W1):
 * two counts, every container of the business and those marked Air. An old
 * sea container carries no `shipMode`, so sea is "all but air". Both are
 * equalities the merged single-field indexes serve.
 *
 * Null until both counts answered and when either failed: the caller then
 * shows the console as it was. Asked again when `refreshKey` changes (a
 * container was started), never on a timer; the last answer for the business
 * stands while it is asked again, so the page never flips back and forth.
 */
export function useBusinessHasSeaContainer(
  businessId: string,
  enabled: boolean,
  refreshKey: string | number = "",
): boolean | null {
  const scopedBusinessId = businessId.trim();
  const key = JSON.stringify([scopedBusinessId, refreshKey]);
  const [state, setState] = useState<{ businessId: string; hasSea: boolean | null }>(
    { businessId: "", hasSea: null },
  );
  useEffect(() => {
    if (!enabled || !scopedBusinessId) return undefined;
    let cancelled = false;
    const mine = where("businessId", "==", scopedBusinessId);
    void Promise.all([
      getCountFromServer(query(collection(db, "containers"), mine)),
      getCountFromServer(query(collection(db, "containers"), mine, where("shipMode", "==", "air"))),
    ]).then(
      ([all, air]) => {
        if (cancelled) return;
        setState({
          businessId: scopedBusinessId,
          hasSea: hasSeaContainerFromCounts(all.data().count, air.data().count),
        });
      },
      () => {
        if (!cancelled) setState({ businessId: scopedBusinessId, hasSea: null });
      },
    );
    return () => {
      cancelled = true;
    };
    // `key` carries every input by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  if (!enabled) return null;
  return state.businessId === scopedBusinessId ? state.hasSea : null;
}
