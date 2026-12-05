/**
 * The console's sailing-day and mattress rule against the shared cases the
 * server also runs (docs/CONTAINER_SHIP_DAY.md).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  MATTRESS_LABELS,
  SHIP_MESSAGES,
  mattressSummaryText,
  mattressTotal,
  normalizeMattresses,
  sailedDayKeyOf,
  shipEarliestKey,
  shipListOrder,
  shipRequest,
  shipTodayKey,
} from "./container-ship.ts";
import { translateValue } from "./french-dom.ts";

const cases = JSON.parse(readFileSync(new URL("../../../my_flutter_app/functions/test/fixtures/container-ship-cases.json", import.meta.url), "utf8"));

describe("shipRequest (shared cases)", () => {
  for (const c of cases.shipRequest) {
    it(c.name, () => assert.deepEqual(shipRequest(c.raw, c.ctx), c.expect));
  }
});

describe("normalizeMattresses (shared cases)", () => {
  for (const c of cases.normalizeMattresses) {
    it(JSON.stringify(c.raw), () => assert.deepEqual(normalizeMattresses(c.raw), c.expect));
  }
  it("totals and summarises", () => {
    assert.equal(mattressTotal({ king: 10, queen: 15 }), 25);
    assert.equal(mattressSummaryText({ king: 10, queen: 15 }), "10 king · 15 queen");
    assert.equal(mattressSummaryText({ king: 0, queen: 3 }), "3 queen");
    assert.equal(mattressSummaryText(null), "");
  });
});

describe("shipListOrder (shared cases)", () => {
  for (const c of cases.shipListOrder) {
    it(JSON.stringify(c.expect), () => assert.deepEqual(shipListOrder(c.lines as Array<{ id: string }>).map((l) => l.id), c.expect));
  }
});

describe("days", () => {
  it("today is New York's, and the picker goes back 366 days", () => {
    assert.equal(shipTodayKey(new Date("2026-12-06T03:00:00Z")), "2026-12-05");
    assert.equal(shipEarliestKey("2026-12-05"), "2025-12-04");
  });
  it("reads the stored day, else the day sailedAt falls on in New York", () => {
    assert.equal(sailedDayKeyOf({ sailedOnDayKey: "2026-11-28" }), "2026-11-28");
    assert.equal(sailedDayKeyOf({ sailedAt: { toDate: () => new Date("2026-11-29T02:00:00Z") } }), "2026-11-28");
    assert.equal(sailedDayKeyOf({}), "");
  });
});

describe("French", () => {
  it("has every refusal and label", () => {
    for (const message of [...Object.values(SHIP_MESSAGES), ...Object.values(MATTRESS_LABELS)]) {
      assert.notEqual(translateValue(message, "fr"), message, message);
    }
  });
});
