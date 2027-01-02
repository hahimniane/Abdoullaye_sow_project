import assert from "node:assert/strict";
import test from "node:test";

import { addBusinessHours, nyDayKey, nyMidnight, pausedKindBetween, windowDeadline } from "./business-clock.ts";

// docs/LAAWOL_HANDLES.md §5, fed with the closed days the server would send.
const CLOSED = [
  "2027-01-02", "2027-01-03", "2027-01-09", "2027-01-10", "2027-01-16", "2027-01-17", "2027-01-18",
  "2027-01-23", "2027-01-24", "2027-01-30", "2027-01-31",
];
/** A New York wall time, standard time unless `offset` says otherwise. */
const ny = (day: string, time: string, offset = "-05:00") => Date.parse(`${day}T${time}:00${offset}`);

test("24 hours on open days are 24 hours", () => {
  assert.equal(addBusinessHours(ny("2027-01-04", "10:00"), 24, CLOSED), ny("2027-01-05", "10:00"));
});

test("the weekend is skipped: Friday 6 PM plus 24 h is Monday 6 PM", () => {
  assert.equal(addBusinessHours(ny("2027-01-08", "18:00"), 24, CLOSED), ny("2027-01-11", "18:00"));
  assert.equal(addBusinessHours(ny("2027-01-08", "21:00"), 6, CLOSED), ny("2027-01-11", "03:00"));
});

test("a window started on a closed day starts counting at Monday midnight", () => {
  assert.equal(addBusinessHours(ny("2027-01-02", "11:00"), 24, CLOSED), ny("2027-01-05", "00:00"));
  assert.equal(addBusinessHours(ny("2027-01-02", "11:00"), 6, CLOSED), ny("2027-01-04", "06:00"));
});

test("weekend and holiday together", () => {
  assert.equal(addBusinessHours(ny("2027-01-15", "18:00"), 24, CLOSED), ny("2027-01-19", "18:00"));
  assert.equal(addBusinessHours(ny("2027-12-23", "12:00"), 24, ["2027-12-24", "2027-12-25", "2027-12-26"]), ny("2027-12-27", "12:00"));
});

test("clocks change on a closed Sunday", () => {
  assert.equal(addBusinessHours(ny("2027-03-12", "20:00"), 24, ["2027-03-13", "2027-03-14"]), ny("2027-03-15", "20:00", "-04:00"));
  assert.equal(addBusinessHours(ny("2027-11-05", "20:00", "-04:00"), 24, ["2027-11-06", "2027-11-07"]), ny("2027-11-08", "20:00"));
});

test("New York days and midnights", () => {
  assert.equal(nyDayKey(ny("2027-01-04", "23:59")), "2027-01-04");
  assert.equal(nyMidnight("2027-03-15"), ny("2027-03-15", "00:00", "-04:00"));
});

test("what the window crosses: weekend, holiday only, or nothing", () => {
  assert.equal(pausedKindBetween(ny("2027-01-08", "18:00"), ny("2027-01-11", "18:00"), CLOSED), "weekend");
  assert.equal(pausedKindBetween(ny("2027-01-04", "10:00"), ny("2027-01-05", "10:00"), CLOSED), "");
  assert.equal(pausedKindBetween(ny("2027-11-24", "18:00"), ny("2027-11-26", "18:00"), ["2027-11-25"]), "holiday");
  assert.equal(pausedKindBetween(ny("2027-01-15", "18:00"), ny("2027-01-19", "18:00"), CLOSED), "weekend");
  // Ending exactly as the weekend begins does not cross it.
  assert.equal(pausedKindBetween(ny("2027-01-08", "18:00"), ny("2027-01-09", "00:00"), CLOSED), "");
});

// The window's deadline (owner 2027-01-02): started on a closed day, the next open day at 6:00 PM (Fastest 12:00 PM).
// The same cases as functions/test/business-clock.test.js and test/business_clock_test.dart.
test("a window started on a closed day ends the next open day at 6 PM, Fastest at noon", () => {
  assert.equal(windowDeadline(ny("2027-01-02", "11:00"), 24, false, CLOSED), ny("2027-01-04", "18:00"));
  assert.equal(windowDeadline(ny("2027-01-02", "11:00"), 6, true, CLOSED), ny("2027-01-04", "12:00"));
});

test("a Monday holiday moves it to Tuesday", () => {
  assert.equal(windowDeadline(ny("2027-01-18", "09:00"), 24, false, CLOSED), ny("2027-01-19", "18:00"));
  assert.equal(windowDeadline(ny("2027-01-18", "09:00"), 6, true, CLOSED), ny("2027-01-19", "12:00"));
  assert.equal(windowDeadline(ny("2027-01-16", "10:00"), 24, false, CLOSED), ny("2027-01-19", "18:00"));
});

test("a window started on an open day keeps today's rule, also into the weekend", () => {
  assert.equal(windowDeadline(ny("2027-01-04", "10:00"), 24, false, CLOSED), ny("2027-01-05", "10:00"));
  assert.equal(windowDeadline(ny("2027-01-08", "21:00"), 24, false, CLOSED), ny("2027-01-11", "21:00"));
  assert.equal(windowDeadline(ny("2027-01-08", "21:00"), 6, true, CLOSED), ny("2027-01-11", "03:00"));
});

test("a longer window adds its extra open hours after the anchor", () => {
  assert.equal(windowDeadline(ny("2027-01-02", "11:00"), 30, false, CLOSED), ny("2027-01-05", "00:00"));
});
