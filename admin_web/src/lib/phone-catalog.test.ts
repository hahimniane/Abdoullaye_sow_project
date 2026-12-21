import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import { INSIDE_LIMIT } from "./package-inside.ts";
import { OTHER_BRAND, PHONE_BRANDS, phoneWords, readPhone } from "./phone-catalog.ts";

test("every phone fits what the server keeps, is listed once and reads back to itself", () => {
  const seen = new Set<string>();
  for (const brand of PHONE_BRANDS) {
    assert.deepEqual(readPhone(brand.name), { brand: brand.id, model: "", typed: false }, brand.name);
    for (const model of brand.groups.flatMap((group) => group.models)) {
      const words = phoneWords(brand, model);
      assert.ok(words.length <= INSIDE_LIMIT.model, words);
      assert.ok(!seen.has(words), `twice: ${words}`);
      seen.add(words);
      assert.deepEqual(readPhone(words), { brand: brand.id, model, typed: false }, words);
    }
  }
});

test("typed words find the phone; unknown ones stay as typed", () => {
  assert.deepEqual(readPhone("iphone 13"), { brand: "apple", model: "iPhone 13", typed: false });
  assert.deepEqual(readPhone("Galaxy S24 Ultra"), { brand: "samsung", model: "Galaxy S24 Ultra", typed: false });
  assert.deepEqual(readPhone("samsung s24"), { brand: "samsung", model: "", typed: true });
  assert.deepEqual(readPhone("aifone"), { brand: OTHER_BRAND, model: "", typed: true });
  assert.deepEqual(readPhone("  "), { brand: "", model: "", typed: false });
});

test("the lists speak French", () => {
  const src = readFileSync(new URL("../components/phone-picker.tsx", import.meta.url), "utf8");
  for (const english of ["Which phone?", "Choose the brand", "Another brand", "Which model?", "Choose the model", "I don’t know the model", "Not in the list", "Write which phone it is"]) {
    assert.ok(src.includes(english), english);
    assert.notEqual(translateValue(english, "fr"), english, english);
  }
});
