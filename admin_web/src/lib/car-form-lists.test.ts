import assert from "node:assert/strict";
import test from "node:test";

import { readFileSync } from "node:fs";

import { chooseFirstText, cleanOther, emptyCarFields, formMakes, formModels, formYears, isListed, showsOther, typingOther } from "./car-form-lists.ts";

test("junk makes are hidden on the form and the common ones are added", () => {
  const makes = formMakes(["Toyota", "Wolseley", "Zil", "Packard", "Moskvitch", "Iran Khodro", "Hima (Huawei/Changan)", "Renault", "Honda"]);
  for (const junk of ["Wolseley", "Zil", "Packard", "Moskvitch", "Iran Khodro", "Hima (Huawei/Changan)"]) assert.equal(makes.includes(junk), false, junk);
  for (const wanted of ["Peugeot", "Renault", "Tata", "Mahindra", "Daihatsu", "Hino", "Scion", "Toyota", "Honda"]) assert.ok(makes.includes(wanted), wanted);
  assert.equal(makes.filter((m) => m === "Renault").length, 1, "never twice");
  assert.deepEqual(makes, [...makes].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
});

test("the 1930s Toyota codes are hidden, real models stay", () => {
  assert.deepEqual(formModels("Toyota", ["AA", "AB", "AC", "Camry", "86"]), ["Camry", "86"]);
  assert.deepEqual(formModels("Honda", ["AA", "Civic"]), ["AA", "Civic"]);
});

test("years run from next year back to 1960", () => {
  const years = formYears(2026);
  assert.equal(years[0], "2027");
  assert.equal(years.at(-1), "1960");
  assert.equal(years.length, 2027 - 1960 + 1);
});

test("a typed make or model is trimmed, single-spaced and capped at 40", () => {
  assert.equal(cleanOther("  Tata   Nano "), "Tata Nano");
  assert.equal(cleanOther("x".repeat(60)).length, 40);
  assert.equal(typingOther("  Ta  ta").startsWith(" "), false);
  assert.equal(typingOther("y".repeat(50)).length, 40);
});

test("listed or typed", () => {
  assert.equal(isListed("toyota", ["Toyota"]), true);
  assert.equal(isListed("Tata", ["Toyota"]), false);
  assert.equal(isListed("", ["Toyota"]), false);
});

test("the empty field itself is named", () => {
  assert.deepEqual(emptyCarFields({ make: "Toyota", model: "", year: "" }), { make: false, model: true, year: true });
  assert.deepEqual(emptyCarFields({ make: " ", model: "Camry", year: "2015" }), { make: true, model: false, year: false });
});

test("the helper for a disabled list, both languages", () => {
  assert.equal(chooseFirstText("model", "en"), "Choose the make first");
  assert.equal(chooseFirstText("model", "fr"), "Choisissez d’abord la marque");
  assert.equal(chooseFirstText("year", "en"), "Choose the model first");
  assert.equal(chooseFirstText("year", "fr"), "Choisissez d’abord le modèle");
});

test("a restored draft keeps a listed make and model while the car list is still loading (12/30)", () => {
  // Before the catalog loads the form offers only the extra makes: Toyota is not in it yet.
  const loadingMakes = formMakes([]);
  assert.equal(isListed("Toyota", loadingMakes), false);
  assert.equal(showsOther("Toyota", loadingMakes, false, null), false, "never decide Other on an empty list");
  assert.equal(showsOther("Corolla", [], false, null), false);
  // Once loaded, the listed choice stays a choice; a typed one becomes Other with its text.
  assert.equal(showsOther("Toyota", formMakes(["Toyota", "Honda"]), true, null), false);
  assert.equal(showsOther("corolla", ["Camry", "Corolla"], true, null), false, "case does not matter");
  assert.equal(showsOther("Lada", formMakes(["Toyota"]), true, null), true);
  assert.equal(showsOther("", formMakes(["Toyota"]), true, null), false);
  // The customer's own pick always wins.
  assert.equal(showsOther("Toyota", formMakes(["Toyota"]), true, true), true);
  assert.equal(showsOther("", [], false, true), true);
  assert.equal(showsOther("Lada", formMakes(["Toyota"]), true, false), false);
});

test("the car card decides Other with showsOther, never in a first-render useState", () => {
  const card = readFileSync(new URL("../components/car-line-card.tsx", import.meta.url), "utf8");
  assert.match(card, /showsOther\(line\.make, makes, ready, pickedOtherMake\)/);
  assert.match(card, /showsOther\(line\.model, models, ready, pickedOtherModel\)/);
  assert.doesNotMatch(card, /useState\(\(\) => line\.(make|model)/);
});
