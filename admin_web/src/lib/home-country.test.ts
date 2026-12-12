import assert from "node:assert/strict";
import test from "node:test";

import { COUNTRY_CATALOG } from "./country-catalog.ts";
import { cleanHomeCountryId, homeCountryOptions } from "./home-country.ts";

test("home country options list every catalog country by ISO code", () => {
  const options = homeCountryOptions("en");
  assert.equal(options.length, COUNTRY_CATALOG.length);
  assert.ok(options.some((o) => o.value === "GN"));
  assert.ok(options.every((o) => /^[A-Z]{2}$/.test(o.value)));
});

test("home country labels follow the language and stay searchable in both", () => {
  const fr = homeCountryOptions("fr").find((o) => o.value === "GN");
  assert.ok(fr);
  assert.match(fr.label, /Guinée/);
  assert.match(fr.keywords ?? "", /Guinea/);
});

test("stored home country values are cleaned", () => {
  assert.equal(cleanHomeCountryId("gn"), "GN");
  assert.equal(cleanHomeCountryId("ZZ"), "");
  assert.equal(cleanHomeCountryId(undefined), "");
  assert.equal(cleanHomeCountryId(""), "");
});
