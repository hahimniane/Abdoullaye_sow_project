"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {
  cleanSearchInput,
  cleanSessionToken,
  mapFastPredictions,
  validateDetailsRequest,
} = require("../address_search");

describe("mapFastPredictions", () => {
  it("maps structured_formatting and caps at 6", () => {
    const raw = Array.from({length: 9}, (_, i) => ({
      place_id: `p${i}`,
      description: `${i} Main St, Bronx, NY, USA`,
      structured_formatting: {
        main_text: `${i} Main St`,
        secondary_text: "Bronx, NY, USA",
      },
    }));
    const out = mapFastPredictions(raw);
    assert.equal(out.length, 6);
    assert.deepEqual(out[0], {
      placeId: "p0",
      description: "0 Main St, Bronx, NY, USA",
      mainText: "0 Main St",
      secondaryText: "Bronx, NY, USA",
    });
  });
  it("skips rows without place_id, dedupes, tolerates junk", () => {
    const out = mapFastPredictions([
      {description: "x"}, {place_id: "a", description: "A"},
      {place_id: "a", description: "A"}, null,
    ]);
    assert.deepEqual(out, [
      {placeId: "a", description: "A", mainText: "A", secondaryText: ""},
    ]);
    assert.deepEqual(mapFastPredictions(undefined), []);
  });
});

describe("cleanSessionToken", () => {
  it("accepts absent, valid; rejects bad", () => {
    assert.equal(cleanSessionToken(undefined), "");
    assert.equal(cleanSessionToken(""), "");
    assert.equal(cleanSessionToken("abc-_123"), "abc-_123");
    assert.equal(cleanSessionToken("a".repeat(64)).length, 64);
    assert.equal(cleanSessionToken("a".repeat(65)), null);
    assert.equal(cleanSessionToken("a b"), null);
    assert.equal(cleanSessionToken("a&key=1"), null);
    assert.equal(cleanSessionToken(5), null);
  });
});

describe("cleanSearchInput", () => {
  it("trims and enforces 200 chars", () => {
    assert.equal(cleanSearchInput("  31 Main "), "31 Main");
    assert.equal(cleanSearchInput(undefined), "");
    assert.equal(cleanSearchInput("a".repeat(200)).length, 200);
    assert.equal(cleanSearchInput("a".repeat(201)), null);
  });
});

describe("validateDetailsRequest", () => {
  it("accepts a good request", () => {
    assert.deepEqual(
        validateDetailsRequest({placeId: " ChIJabc_-1 ", sessionToken: "tok1"}),
        {ok: true, placeId: "ChIJabc_-1", sessionToken: "tok1"});
    assert.equal(validateDetailsRequest({placeId: "ChIJ"}).sessionToken, "");
  });
  it("refuses bad placeId as address_not_found", () => {
    for (const placeId of [undefined, "", "a b", "x&y=1", "a".repeat(301), 7]) {
      assert.deepEqual(validateDetailsRequest({placeId}),
          {ok: false, error: "address_not_found"});
    }
    assert.equal(validateDetailsRequest(null).ok, false);
  });
  it("refuses a bad session token", () => {
    assert.equal(
        validateDetailsRequest({placeId: "ok", sessionToken: "a b"}).ok, false);
  });
});
