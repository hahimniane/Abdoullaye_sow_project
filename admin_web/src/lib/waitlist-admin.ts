// The console's "Waiting for a country" view (docs/COUNTRY_WAITLIST.md): the
// server's answer from listCountryWaitlist, parsed defensively, and the pure
// helpers the view uses. Nothing here reads Firestore.

import { WAITLIST_KIND_LABELS, type WaitlistItemKind } from "./country-waitlist.ts";

/** The way that is missing; "" when nobody ships there at all. */
export type WaitingWay = "air" | "sea" | "";

export type WaitingCountry = {
  /** One row per country and way. */
  key: string;
  shipMode: WaitingWay;
  countryId: string;
  countryName: string;
  count: number;
  notified: number;
  latestMs: number;
};

export type WaitingPerson = {
  id: string;
  countryId: string;
  name: string;
  phone: string;
  itemKind: string;
  shipMode: WaitingWay;
  fromText: string;
  source: string;
  createdAtMs: number;
  notified: boolean;
  notifiedAtMs: number;
};

export type WaitingList = { countries: WaitingCountry[]; people: WaitingPerson[]; truncated: boolean };

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const str = (value: unknown, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
const way = (value: unknown): WaitingWay => (value === "air" || value === "sea" ? value : "");
/** A country and a way: "mali", "c-te-d-ivoire_air". */
const rowKey = (countryId: string, shipMode: WaitingWay) => (shipMode ? `${countryId}_${shipMode}` : countryId);
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object") : [];

/** The callable's answer; junk becomes an empty list, never an error. */
export function parseWaitingList(data: unknown): WaitingList {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    countries: rows(record.countries).map((row) => ({
      key: rowKey(str(row.countryId, 80), way(row.shipMode)),
      shipMode: way(row.shipMode),
      countryId: str(row.countryId, 80),
      countryName: str(row.countryName, 120),
      count: num(row.count),
      notified: num(row.notified),
      latestMs: num(row.latestMs),
    })),
    people: rows(record.people).map((row) => ({
      id: str(row.id, 120),
      countryId: str(row.countryId, 80),
      name: str(row.name, 120),
      phone: str(row.phone, 40),
      itemKind: str(row.itemKind, 20),
      shipMode: way(row.shipMode),
      fromText: str(row.fromText, 120),
      source: str(row.source, 20),
      createdAtMs: num(row.createdAtMs),
      notified: row.notified === true,
      notifiedAtMs: num(row.notifiedAtMs),
    })),
    truncated: record.truncated === true,
  };
}

/** One row's people (a country, and the way they wait for), newest first. */
export function peopleFor(list: WaitingList, key: string): WaitingPerson[] {
  return list.people.filter((person) => rowKey(person.countryId, person.shipMode) === key).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function totalWaiting(list: WaitingList): number {
  return list.countries.reduce((sum, row) => sum + row.count, 0);
}

/** What the "How" column says. */
export function wayText(shipMode: WaitingWay): string {
  return shipMode === "air" ? "By plane" : shipMode === "sea" ? "By boat" : "Any way";
}

export function kindText(kind: string): string {
  // Not asked since 12/19: an empty one is not "Something else".
  if (!kind) return "—";
  return WAITLIST_KIND_LABELS[kind as WaitlistItemKind] ?? "Something else";
}
