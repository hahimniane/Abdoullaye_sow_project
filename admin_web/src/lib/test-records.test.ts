// Owner, 2026-12-14: test businesses and customers are marked so every report
// leaves them out; nothing is deleted and a mark can be undone.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isTestRecord,
  parseTestRecords,
  testRecordCount,
  testRecordKey,
  withTestMark,
  withoutTestRecords,
} from "./test-records.ts";

const mark = (records: ReturnType<typeof parseTestRecords>, kind: "business" | "person", id: string, test = true) =>
  withTestMark(records, { kind, id, label: `L ${id}`, test, by: "admin1", at: 5 });

test("marking, then unmarking, gives back the same list", () => {
  const one = mark({}, "business", "b1");
  assert.equal(isTestRecord(one, "business", "b1"), true);
  assert.deepEqual(mark(one, "business", "b1", false), {});
});

test("a business and a person with the same id never collide", () => {
  const r = mark({}, "business", "x");
  assert.equal(isTestRecord(r, "person", "x"), false);
  assert.equal(testRecordKey("person", " x "), "person:x");
});

test("marking twice keeps the first mark (idempotent)", () => {
  const first = mark({}, "person", "u1");
  const again = withTestMark(first, { kind: "person", id: "u1", label: "other", test: true, by: "admin2", at: 9 });
  assert.deepEqual(again, first);
});

test("the input list is never changed", () => {
  const start = mark({}, "person", "u1");
  const copy = JSON.parse(JSON.stringify(start));
  mark(start, "person", "u1", false);
  assert.deepEqual(start, copy);
});

test("a malformed document reads as an empty list, never an error", () => {
  assert.deepEqual(parseTestRecords(null), {});
  assert.deepEqual(parseTestRecords({ entries: "x" }), {});
  assert.deepEqual(Object.keys(parseTestRecords({ entries: { "robot:1": {}, "business:": {}, "business:b": null, "person:u": { label: 3 } } })), ["person:u"]);
});

test("reports leave only the marked kind out", () => {
  const r = mark(mark({}, "business", "b1"), "person", "b2");
  const rows = [{ id: "b1" }, { id: "b2" }, { id: "b3" }];
  assert.deepEqual(withoutTestRecords(rows, r, "business", (x) => x.id).map((x) => x.id), ["b2", "b3"]);
  assert.equal(testRecordCount(r, "business"), 1);
  assert.equal(isTestRecord(r, "business", undefined), false);
});
