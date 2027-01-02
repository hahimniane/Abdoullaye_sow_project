"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const clock = require("../business_clock");

// 10:00 on a New York date (no test day here changes its clocks).
const ny = (key, hh = 0, mm = 0) => clock.midnightOf(key) +
  (hh * 60 + mm) * 60 * 1000;
const pausedKindOf = (key, hh, hours) => clock.pausedKindBetween(
    ny(key, hh), clock.windowDeadline(ny(key, hh), hours, false));
const local = (ms) => new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hourCycle: "h23", year: "numeric",
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  timeZoneName: "short"}).format(ms);

describe("federal holidays", () => {
  it("2027 observed days, with Dec 31 for the Saturday New Year of 2028",
      () => {
        assert.deepEqual(clock.observedDays(2027), ["2027-01-01",
          "2027-01-18", "2027-02-15", "2027-05-31", "2027-06-18",
          "2027-07-05", "2027-09-06", "2027-10-11", "2027-11-11",
          "2027-11-25", "2027-12-24", "2027-12-31"]);
        const y2028 = clock.federalHolidays(2028);
        assert.equal(y2028[0].date, "2028-01-01");
        assert.equal(y2028[0].observed, "2027-12-31");
      });
  it("moves Saturday to Friday and Sunday to Monday", () => {
    const y = clock.federalHolidays(2027);
    const by = (name) => y.find((row) => row.name === name);
    assert.deepEqual([by("Juneteenth").date, by("Juneteenth").observed],
        ["2027-06-19", "2027-06-18"]);
    assert.deepEqual([by("Independence Day").date,
      by("Independence Day").observed], ["2027-07-04", "2027-07-05"]);
    assert.deepEqual([by("Christmas Day").date, by("Christmas Day").observed],
        ["2027-12-25", "2027-12-24"]);
    assert.equal(y.length, 11);
  });
  it("works any year without a table", () => {
    // 2026: Jul 4 Saturday -> Fri Jul 3; Thanksgiving Nov 26.
    assert.ok(clock.observedDays(2026).includes("2026-07-03"));
    assert.ok(clock.observedDays(2026).includes("2026-11-26"));
    assert.ok(clock.observedDays(2030).includes("2030-11-28"));
  });
});

describe("closedKind / isClockPaused", () => {
  it("weekends and observed holidays are closed", () => {
    assert.equal(clock.closedKind("2027-01-02"), "weekend");
    assert.equal(clock.closedKind("2027-01-03"), "weekend");
    assert.equal(clock.closedKind("2027-01-18"), "holiday");
    assert.equal(clock.closedKind("2027-12-31"), "holiday");
    assert.equal(clock.closedKind("2027-01-04"), "");
  });
  it("is paused on Sat, Sun and a holiday, running Friday 23:59", () => {
    assert.equal(clock.isClockPaused(ny("2027-01-09", 12)), true);
    assert.equal(clock.isClockPaused(ny("2027-01-10", 0, 1)), true);
    assert.equal(clock.isClockPaused(ny("2027-01-18", 9)), true);
    assert.equal(clock.isClockPaused(ny("2027-01-08", 23, 59)), false);
    assert.equal(clock.isClockPaused(ny("2027-01-04", 0)), false);
  });
  it("nextOpenTime is the instant itself when open, else next midnight",
      () => {
        const open = ny("2027-01-06", 15, 30);
        assert.equal(clock.nextOpenTime(open), open);
        assert.equal(clock.nextOpenTime(ny("2027-01-09", 11)),
            ny("2027-01-11"));
        assert.equal(clock.nextOpenTime(ny("2027-01-16", 11)),
            ny("2027-01-19"));
      });
});

describe("addBusinessHours", () => {
  const add = (key, hh, mm, hours) => clock.addBusinessHours(ny(key, hh, mm),
      hours);
  it("Mon 01/04 10:00 + 24 h = Tue 01/05 10:00", () => {
    assert.equal(add("2027-01-04", 10, 0, 24), ny("2027-01-05", 10));
  });
  it("Fri 01/08 18:00 + 24 h = Mon 01/11 18:00", () => {
    assert.equal(add("2027-01-08", 18, 0, 24), ny("2027-01-11", 18));
  });
  it("from a Saturday: + 24 h = Tue 00:00, + 6 h = Mon 06:00", () => {
    assert.equal(add("2027-01-02", 11, 0, 24), ny("2027-01-05"));
    assert.equal(add("2027-01-02", 11, 0, 6), ny("2027-01-04", 6));
  });
  it("across a weekend and MLK day", () => {
    assert.equal(add("2027-01-15", 18, 0, 24), ny("2027-01-19", 18));
  });
  it("Fri 21:00 + 6 h = Mon 03:00", () => {
    assert.equal(add("2027-01-08", 21, 0, 6), ny("2027-01-11", 3));
  });
  it("keeps the wall clock when the clocks change on the closed Sunday",
      () => {
        const spring = clock.addBusinessHours(ny("2027-03-12", 20), 24);
        assert.match(local(spring), /03\/15\/2027, 20:00 EDT/);
        assert.match(local(ny("2027-03-12", 20)), /EST/);
        const fall = clock.addBusinessHours(ny("2027-11-05", 20), 24);
        assert.match(local(fall), /11\/08\/2027, 20:00 EST/);
      });
  it("Thu 12/23/2027 12:00 + 24 h = Mon 12/27 12:00 (Fri 12/24 closed)",
      () => {
        assert.equal(add("2027-12-23", 12, 0, 24), ny("2027-12-27", 12));
      });
  it("half windows land on open time too", () => {
    assert.equal(add("2027-01-04", 10, 0, 12), ny("2027-01-04", 22));
    assert.equal(add("2027-01-08", 21, 0, 3), ny("2027-01-09"));
  });
});

describe("windowDeadline (owner 2027-01-02: a closed-day start ends the " +
    "next open day at 6:00 PM, Fastest 12:00 PM)", () => {
  const due = (key, hh, hours, fast) => clock.windowDeadline(ny(key, hh),
      hours, fast);
  it("Sat 01/02 11:00: 24 h -> Mon 01/04 6:00 PM, Fastest -> 12:00 PM",
      () => {
        assert.equal(due("2027-01-02", 11, 24, false), ny("2027-01-04", 18));
        assert.equal(due("2027-01-02", 11, 6, true), ny("2027-01-04", 12));
        // The client twins give the same instant (ISO in their tests).
        assert.equal(new Date(due("2027-01-02", 11, 6, true)).toISOString(),
            "2027-01-04T17:00:00.000Z");
        assert.equal(pausedKindOf("2027-01-02", 11, 24), "weekend");
      });
  it("a Monday holiday (MLK 01/18/2027): the next open day is Tuesday", () => {
    assert.equal(due("2027-01-18", 9, 24, false), ny("2027-01-19", 18));
    assert.equal(due("2027-01-18", 9, 6, true), ny("2027-01-19", 12));
    assert.equal(due("2027-01-16", 10, 24, false), ny("2027-01-19", 18));
  });
  it("a Friday-evening start keeps the normal rule: the clock pauses " +
      "over the weekend", () => {
    assert.equal(due("2027-01-08", 21, 24, false), ny("2027-01-11", 21));
    assert.equal(due("2027-01-08", 21, 6, true), ny("2027-01-11", 3));
    assert.equal(due("2027-01-08", 18, 24, false), ny("2027-01-11", 18));
  });
  it("an open-day start is addBusinessHours", () => {
    assert.equal(due("2027-01-04", 10, 24, false), ny("2027-01-05", 10));
  });
  it("a longer window adds its extra open hours after 6:00 PM", () => {
    assert.equal(due("2027-01-02", 11, 30, false), ny("2027-01-05"));
  });
  it("halfway: half the open hours from where the clock runs", () => {
    assert.equal(clock.windowHalfway(ny("2027-01-02", 11), 24, false),
        ny("2027-01-04", 9));
    assert.equal(clock.windowHalfway(ny("2027-01-02", 11), 6, true),
        ny("2027-01-04", 6));
    assert.equal(clock.windowHalfway(ny("2027-01-04", 10), 24, false),
        ny("2027-01-04", 22));
  });
});

describe("pausedKindBetween", () => {
  it("weekend when a Saturday or Sunday is crossed", () => {
    assert.equal(clock.pausedKindBetween(ny("2027-01-08", 18),
        ny("2027-01-11", 18)), "weekend");
    assert.equal(clock.pausedKindBetween(ny("2027-01-15", 18),
        ny("2027-01-19", 18)), "weekend");
  });
  it("holiday only when no weekend day is crossed", () => {
    assert.equal(clock.pausedKindBetween(ny("2027-05-28", 9),
        ny("2027-06-01", 9)), "weekend");
    assert.equal(clock.pausedKindBetween(ny("2027-11-24", 12),
        ny("2027-11-26", 12)), "holiday");
  });
  it("nothing on plain weekdays", () => {
    assert.equal(clock.pausedKindBetween(ny("2027-01-04", 10),
        ny("2027-01-05", 10)), "");
    // Ends exactly at Saturday's midnight: Saturday is not crossed.
    assert.equal(clock.pausedKindBetween(ny("2027-01-08", 10),
        ny("2027-01-09")), "");
  });
});

describe("closedDays", () => {
  it("30 days from Sat 01/02/2027", () => {
    assert.deepEqual(clock.closedDays(ny("2027-01-02", 11), 30), [
      "2027-01-02", "2027-01-03", "2027-01-09", "2027-01-10",
      "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-23",
      "2027-01-24", "2027-01-30", "2027-01-31"]);
  });
  it("dateKeyOf is the New York date", () => {
    // 02:00 UTC on Jan 5 is still Jan 4 in New York.
    assert.equal(clock.dateKeyOf(Date.UTC(2027, 0, 5, 2)), "2027-01-04");
  });
});
