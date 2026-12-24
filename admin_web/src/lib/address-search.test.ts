import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildRows,
  confirmedCardLines,
  detailsFailureKind,
  isConfirmed,
  LOCATE_FAILURE_TEXT,
  locateFailureKind,
  moveActive,
  newSessionToken,
  normalizePredictions,
  normalizeZip,
  predictionHasParts,
  shouldSearch,
  withCountry,
  zipIsValid,
} from "./address-search.ts";
import { EMPTY_STRUCTURED_ADDRESS } from "./address-fields.ts";

test("search starts after three characters", () => {
  assert.equal(shouldSearch("31"), false);
  assert.equal(shouldSearch("  31 "), false);
  assert.equal(shouldSearch("318"), true);
});

test("predictions map to bold main text and grey secondary text, max six", () => {
  const raw = Array.from({ length: 9 }, (_, i) => ({
    placeId: `p${i}`,
    description: `${i} Webster Ave, Bronx, NY, USA`,
    mainText: `${i} Webster Ave`,
    secondaryText: "Bronx, NY, USA",
  }));
  const rows = normalizePredictions(raw);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].mainText, "0 Webster Ave");
  assert.equal(rows[0].secondaryText, "Bronx, NY, USA");
});

test("an old server answer falls back to splitting the description", () => {
  const [row] = normalizePredictions([
    { placeId: "a", description: "3184 Webster Ave, Bronx, NY, USA" },
    { placeId: "a", description: "duplicate" },
    { description: "no id" },
    null,
  ]);
  assert.equal(row.mainText, "3184 Webster Ave");
  assert.equal(row.secondaryText, "Bronx, NY, USA");
  assert.equal(normalizePredictions(undefined).length, 0);
});

test("rows put locate first and manual last", () => {
  const predictions = normalizePredictions([{ placeId: "a", description: "1 Main St, X" }]);
  const withLocate = buildRows(predictions, { locate: true });
  assert.deepEqual(withLocate.map((r) => r.kind), ["locate", "prediction", "manual"]);
  assert.deepEqual(buildRows(predictions).map((r) => r.kind), ["prediction", "manual"]);
  assert.deepEqual(buildRows([]).map((r) => r.kind), ["manual"]);
});

test("a prediction with parts needs no details call", () => {
  const [full] = normalizePredictions([
    { placeId: "a", description: "1 Main St, X", streetLine: "1 Main St", postalCode: "10467" },
  ]);
  const [fast] = normalizePredictions([{ placeId: "b", description: "1 Main St, X" }]);
  assert.equal(predictionHasParts(full), true);
  assert.equal(predictionHasParts(fast), false);
});

test("session tokens are fresh each time", () => {
  assert.notEqual(newSessionToken(), newSessionToken());
  assert.ok(newSessionToken().length >= 8);
});

test("arrow keys wrap and Home/End jump", () => {
  assert.equal(moveActive(-1, "ArrowDown", 3), 0);
  assert.equal(moveActive(2, "ArrowDown", 3), 0);
  assert.equal(moveActive(-1, "ArrowUp", 3), 2);
  assert.equal(moveActive(0, "ArrowUp", 3), 2);
  assert.equal(moveActive(1, "ArrowUp", 3), 0);
  assert.equal(moveActive(1, "Home", 3), 0);
  assert.equal(moveActive(0, "End", 3), 2);
  assert.equal(moveActive(0, "ArrowDown", 0), -1);
});

test("ZIP keeps five digits", () => {
  assert.equal(normalizeZip("104-67abc99"), "10467");
  assert.equal(zipIsValid("10467"), true);
  assert.equal(zipIsValid("1046"), false);
});

test("confirmed card shows street, then city, state and ZIP", () => {
  const address = {
    ...EMPTY_STRUCTURED_ADDRESS,
    streetLine: "3184 Webster Ave",
    city: "Bronx",
    state: "NY",
    postalCode: "10467",
  };
  assert.deepEqual(confirmedCardLines(address), {
    title: "3184 Webster Ave",
    subtitle: "Bronx, NY 10467",
  });
  assert.equal(isConfirmed(address), true);
  assert.equal(isConfirmed({ ...address, city: "" }), false);
});

test("details refusals are told apart", () => {
  assert.equal(detailsFailureKind({ message: "address_needs_number" }), "needs_number");
  assert.equal(detailsFailureKind({ code: "functions/not-found", details: "address_not_found" }), "not_found");
  assert.equal(detailsFailureKind(new Error("boom")), "other");
  assert.equal(detailsFailureKind(undefined), "other");
});

test("US-only entry always carries the United States", () => {
  const base = { ...EMPTY_STRUCTURED_ADDRESS, streetLine: "1 Main St", country: "" };
  assert.equal(withCountry(base, false).country, "United States");
  assert.equal(withCountry({ ...base, country: "Guinea" }, true).country, "Guinea");
  assert.equal(withCountry(EMPTY_STRUCTURED_ADDRESS, false).country, "");
});

test("use where I am now: each failure gets its own words", () => {
  assert.equal(locateFailureKind({ code: 1, message: "User denied Geolocation" }), "denied");
  assert.equal(locateFailureKind({ code: 2 }), "no_position");
  assert.equal(locateFailureKind({ code: 3 }), "no_position");
  assert.equal(locateFailureKind({ code: "unsupported" }), "no_position");
  assert.equal(
    locateFailureKind({ code: "functions/not-found", message: "We could not find that address.", details: { code: "address_not_found" } }),
    "not_found",
  );
  assert.equal(locateFailureKind({ code: "functions/internal" }), "other");
  assert.equal(locateFailureKind(null), "other");
  for (const kind of ["denied", "no_position", "not_found", "other"] as const) {
    assert.ok(LOCATE_FAILURE_TEXT[kind].length > 0);
  }
});
