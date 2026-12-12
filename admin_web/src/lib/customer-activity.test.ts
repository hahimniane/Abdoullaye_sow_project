import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildActivity,
  canReportNotMine,
  phoneItemMatches,
  pickInnerTab,
  toActivityMs,
  visiblePhoneItems,
  type ActivityAccountRecord,
} from "./customer-activity.ts";
import type { MyShipmentItem } from "./phone-accounts.ts";

function phone(over: Partial<MyShipmentItem>): MyShipmentItem {
  return {
    key: "containerLines/a", collection: "containerLines", role: "sender", roles: ["sender"],
    businessId: "b1", businessName: "Keetah Wayz", service: "shipping", trackingCode: "LW-100",
    stage: "received", pieceCount: 1, parts: [], shipping: null, vehicleLabel: "", parkingState: "",
    createdAtMs: 1000, updatedAtMs: 1000, ...over,
  };
}
const acct = (collection: string, id: string, createdAtMs: number): ActivityAccountRecord => ({ collection, id, createdAtMs });

test("merges newest first across account rows and phone items", () => {
  const out = buildActivity({
    account: [acct("barrelShipments", "x", 2000), acct("parking", "p", 500)],
    phone: [phone({ key: "containerLines/a", createdAtMs: 3000 }), phone({ key: "containerLines/b", createdAtMs: 1000 })],
  });
  assert.deepEqual(out.map((e) => e.key), ["containerLines/a", "barrelShipments/x", "containerLines/b", "parking/p"]);
});

test("a phone item matching an account row is dropped: the account row wins", () => {
  const out = buildActivity({
    account: [acct("barrelShipments", "x", 2000)],
    phone: [phone({ key: "barrelShipments/x", collection: "barrelShipments", createdAtMs: 9000 }), phone({ key: "containerLines/b" })],
  });
  assert.deepEqual(out.map((e) => `${e.kind}:${e.key}`), ["account:barrelShipments/x", "phone:containerLines/b"]);
});

test("a duplicate phone key appears once", () => {
  const out = buildActivity({ account: [], phone: [phone({}), phone({})] });
  assert.equal(out.length, 1);
});

test("Packages filter keeps phone items and package collections only", () => {
  const out = buildActivity({
    account: [acct("barrelShipments", "x", 1), acct("packageRequests", "r", 2), acct("containerLines", "c", 3)],
    phone: [phone({ key: "containerLines/z", createdAtMs: 4 })],
    filter: "packages",
  });
  assert.deepEqual(out.map((e) => e.key), ["containerLines/z", "containerLines/c", "packageRequests/r"]);
});

test("search matches tracking code and business name", () => {
  const items = [
    phone({ key: "containerLines/a", trackingCode: "LW-ABC", businessName: "Keren" }),
    phone({ key: "containerLines/b", trackingCode: "LW-XYZ", businessName: "Nensona" }),
  ];
  assert.deepEqual(visiblePhoneItems([], items, "abc").map((i) => i.key), ["containerLines/a"]);
  assert.deepEqual(visiblePhoneItems([], items, " nenso ").map((i) => i.key), ["containerLines/b"]);
  assert.equal(visiblePhoneItems([], items, "").length, 2);
  assert.equal(phoneItemMatches(phone({ parts: [{ trackingCode: "LW-PART", stage: "received", pieceCount: 1 }] as never }), "part"), true);
});

test("ownRequest hides This isn't mine", () => {
  assert.equal(canReportNotMine({ ownRequest: true }), false);
  assert.equal(canReportNotMine({ ownRequest: false }), true);
  assert.equal(canReportNotMine({}), true);
});

test("toActivityMs reads timestamps", () => {
  assert.equal(toActivityMs({ toMillis: () => 5 }), 5);
  assert.equal(toActivityMs({ seconds: 2 }), 2000);
  assert.equal(toActivityMs(null), 0);
});

test("search matches the car label and the service label", () => {
  const car = phone({ service: "parking", vehicleLabel: "Honda Civic 2019", trackingCode: "P-1" });
  assert.equal(phoneItemMatches(car, "civic"), true);
  assert.equal(phoneItemMatches(car, "parking"), true);
  assert.equal(phoneItemMatches(car, "zzz"), false);
  assert.equal(phoneItemMatches(phone({ vehicleLabel: undefined as unknown as string }), "civic"), false);
});

test("pickInnerTab: a chosen tab wins, Packages is the default while loading or with items", () => {
  const all = ["packages", "barrels"] as const;
  assert.equal(pickInnerTab({ chosen: "barrels", available: all, packagesLoading: false, packagesCount: 3 }), "barrels");
  assert.equal(pickInnerTab({ chosen: null, available: all, packagesLoading: true, packagesCount: 0 }), "packages");
  assert.equal(pickInnerTab({ chosen: null, available: all, packagesLoading: false, packagesCount: 2 }), "packages");
  // Counts known, Packages empty: first non-empty tab.
  assert.equal(pickInnerTab({ chosen: null, available: all, packagesLoading: false, packagesCount: 0 }), "barrels");
  // Arrived on Packages with nothing in it: stays (shows its empty message).
  assert.equal(pickInnerTab({ chosen: "packages", available: all, packagesLoading: false, packagesCount: 0 }), "packages");
  // A chosen tab that disappeared falls back; no tabs gives null.
  assert.equal(pickInnerTab({ chosen: "barrels", available: ["packages"] as const, packagesLoading: false, packagesCount: 1 }), "packages");
  assert.equal(pickInnerTab({ chosen: null, available: [] as string[], packagesLoading: false, packagesCount: 0 }), null);
});
