"use strict";

// The sailing day and the mattresses (docs/CONTAINER_SHIP_DAY.md). The
// cases are shared with the website and the app.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const ship = require("../container_ship");
const cases = require("./fixtures/container-ship-cases.json");

describe("shipRequest", () => {
  for (const c of cases.shipRequest) {
    it(c.name, () => {
      assert.deepEqual(ship.shipRequest(c.raw, c.ctx), c.expect);
    });
  }
  it("refuses when today itself is unknown", () => {
    assert.deepEqual(ship.shipRequest({}, {todayKey: ""}),
        {ok: false, reason: "ship_day_invalid"});
  });
});

describe("normalizeMattresses", () => {
  for (const c of cases.normalizeMattresses) {
    it(JSON.stringify(c.raw), () => {
      assert.deepEqual(ship.normalizeMattresses(c.raw), c.expect);
    });
  }
  it("totals every size", () => {
    assert.equal(ship.mattressTotal({king: 10, queen: 15}), 25);
    assert.equal(ship.mattressTotal(undefined), 0);
  });
});

describe("shipListOrder", () => {
  for (const c of cases.shipListOrder) {
    it(JSON.stringify(c.expect), () => {
      assert.deepEqual(ship.shipListOrder(c.lines).map((l) => l.id),
          c.expect);
    });
  }
});

describe("pickedDayMoment", () => {
  it("is mid-day UTC, the same calendar day in New York and Conakry", () => {
    const at = ship.pickedDayMoment("2026-11-28");
    assert.equal(at.toISOString(), "2026-11-28T16:00:00.000Z");
    const ny = at.toLocaleDateString("en-CA", {timeZone: "America/New_York"});
    const ck = at.toLocaleDateString("en-CA", {timeZone: "Africa/Conakry"});
    assert.equal(ny, "2026-11-28");
    assert.equal(ck, "2026-11-28");
  });
});
