import assert from "node:assert/strict";
import { test } from "node:test";

import { withMissingCode } from "./phone-missing-code.ts";

test("a Guinean number typed after a + gets +224 back (R-8Q7RP)", () => {
  assert.equal(withMissingCode("+623567481", "GN"), "+224623567481");
  assert.equal(withMissingCode("+620000000", "gn"), "+224620000000");
  assert.equal(withMissingCode("+771234567", "SN"), "+221771234567");
  assert.equal(withMissingCode("+76123456", "ML"), "+22376123456");
  assert.equal(withMissingCode("+0707123456", "CI"), "+2250707123456");
});

test("real and unfinished numbers are left as typed", () => {
  assert.equal(withMissingCode("+224623567481", "GN"), "+224623567481");
  assert.equal(withMissingCode("+6281234567890", "GN"), "+6281234567890");
  assert.equal(withMissingCode("+62356748", "GN"), "+62356748");
  assert.equal(withMissingCode("+672312345", "GN"), "+672312345");
  assert.equal(withMissingCode("+623567481", "US"), "+623567481");
  assert.equal(withMissingCode("623567481", "GN"), "623567481");
});
