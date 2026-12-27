"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {destinationIso, withMissingCode} = require("../phone_missing_code");

describe("a local number typed after a +", () => {
  it("gets the destination's code back", () => {
    assert.equal(withMissingCode("+623567481", "GN"), "+224623567481");
    assert.equal(withMissingCode("+620 00 00 00", "GN"), "+224620000000");
    assert.equal(withMissingCode("+771234567", "SN"), "+221771234567");
    assert.equal(withMissingCode("+76123456", "ML"), "+22376123456");
    assert.equal(withMissingCode("+0707123456", "CI"), "+2250707123456");
  });

  it("leaves real and complete numbers exactly as typed", () => {
    assert.equal(withMissingCode("+224623567481", "GN"), "+224623567481");
    assert.equal(withMissingCode("+6281234567890", "GN"), "+6281234567890");
    // Norfolk Island and other short "+67..." numbers are not Guinean shapes.
    assert.equal(withMissingCode("+672312345", "GN"), "+672312345");
    assert.equal(withMissingCode("623567481", "GN"), "623567481");
    assert.equal(withMissingCode("+623567481", "US"), "+623567481");
    assert.equal(withMissingCode("+623567481", ""), "+623567481");
    assert.equal(withMissingCode(undefined, "GN"), "");
  });

  it("reads destinations the way they are stored", () => {
    assert.equal(destinationIso({id: "gn"}), "GN");
    assert.equal(destinationIso({id: "guinea", name: "Guinea"}), "GN");
    assert.equal(destinationIso({id: "c-te-d-ivoire"}), "CI");
    assert.equal(destinationIso({id: "x", name: "Sénégal"}), "SN");
    assert.equal(destinationIso({id: "guinea-bissau",
      name: "Guinea-Bissau"}), "");
    assert.equal(destinationIso({name: "Equatorial Guinea"}), "");
    assert.equal(destinationIso(null), "");
  });
});
