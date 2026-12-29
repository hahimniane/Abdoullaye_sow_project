import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";

// Seen on the French customer home 12/28: English left on screen, and US
// state names mangled word by word by the fallback.
test("customer home words are French", () => {
  assert.equal(translateValue("Welcome,", "fr"), "Bienvenue,");
  assert.equal(translateValue("Barrels, freight, and car transport", "fr"), "Barils, fret et transport de voitures");
  assert.equal(translateValue("Reserve a parking space", "fr"), "Réserver une place de stationnement");
  assert.equal(translateValue("Car viewings", "fr"), "Visites de voitures");
  assert.equal(translateValue("Appointments to see a car", "fr"), "Rendez-vous pour voir une voiture");
  assert.equal(translateValue("Messages about your orders", "fr"), "Messages sur vos commandes");
});

test("US state names are not translated word by word", () => {
  assert.equal(translateValue("New York", "fr"), "New York");
  assert.equal(translateValue("New Jersey", "fr"), "New Jersey");
  assert.equal(translateValue("New Hampshire", "fr"), "New Hampshire");
  assert.equal(translateValue("New Mexico", "fr"), "Nouveau-Mexique");
  assert.equal(translateValue("District of Columbia", "fr"), "District de Columbia");
  // Longer phrases that contain a state still use their own entry.
  assert.equal(translateValue("New York time", "fr"), "Heure de New York");
  assert.equal(translateValue("New request", "fr"), "Nouvelle demande");
});

test("tab title stays right when translated again", async () => {
  const { translateTitle } = await import("./french-dom.ts");
  const once = translateTitle("My activity · Laawol", "fr");
  assert.equal(once, "Mon activité · Laawol");
  assert.equal(translateTitle(once, "fr"), "Mon activité · Laawol");
});
