// Test records (owner, 2026-12-14: "yes please" to marking test businesses
// and customers so every report leaves them out). One admin-only document,
// platformConfig/testRecords, lists them; the records themselves are never
// changed or deleted, and a mark can always be undone. Reports and the
// coming Insights page read this one list.

export type TestRecordKind = "business" | "person";

export type TestRecordEntry = {
  kind: TestRecordKind;
  label: string;
  markedBy: string;
  markedAt: number;
};

export type TestRecords = Record<string, TestRecordEntry>;

export const TEST_RECORDS_DOC = ["platformConfig", "testRecords"] as const;

const KINDS: TestRecordKind[] = ["business", "person"];

/** The key of one record in the list: kinds never collide. */
export function testRecordKey(kind: TestRecordKind, id: string): string {
  return `${kind}:${id.trim()}`;
}

/** Reads the stored document; anything malformed is left out, never fatal. */
export function parseTestRecords(raw: unknown): TestRecords {
  const entries = (raw as { entries?: unknown } | null)?.entries;
  if (!entries || typeof entries !== "object") return {};
  const out: TestRecords = {};
  for (const [key, value] of Object.entries(entries as Record<string, unknown>)) {
    const v = value as Partial<TestRecordEntry> | null;
    const kind = key.split(":")[0] as TestRecordKind;
    if (!v || !KINDS.includes(kind) || !key.slice(kind.length + 1)) continue;
    out[key] = {
      kind,
      label: String(v.label || ""),
      markedBy: String(v.markedBy || ""),
      markedAt: Number(v.markedAt) || 0,
    };
  }
  return out;
}

export function isTestRecord(
  records: TestRecords,
  kind: TestRecordKind,
  id: string | undefined | null,
): boolean {
  if (!id) return false;
  return Boolean(records[testRecordKey(kind, String(id))]);
}

/** The list after marking or unmarking one record. Pure; same input, same output. */
export function withTestMark(
  records: TestRecords,
  input: {
    kind: TestRecordKind;
    id: string;
    label: string;
    test: boolean;
    by: string;
    at: number;
  },
): TestRecords {
  const key = testRecordKey(input.kind, input.id);
  const next = { ...records };
  if (!input.test) {
    delete next[key];
    return next;
  }
  if (next[key]) return next; // already marked: keep who marked it first
  next[key] = {
    kind: input.kind,
    label: input.label.trim().slice(0, 120),
    markedBy: input.by,
    markedAt: input.at,
  };
  return next;
}

/** Leaves test records out of a list (for reports and counts). */
export function withoutTestRecords<T>(
  rows: T[],
  records: TestRecords,
  kind: TestRecordKind,
  idOf: (row: T) => string | undefined | null,
): T[] {
  if (!Object.keys(records).length) return rows;
  return rows.filter((row) => !isTestRecord(records, kind, idOf(row)));
}

export function testRecordCount(records: TestRecords, kind: TestRecordKind): number {
  return Object.values(records).filter((r) => r.kind === kind).length;
}
