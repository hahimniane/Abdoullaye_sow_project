import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";

const consoleSource = readFileSync(new URL("../components/customer-console.tsx", import.meta.url), "utf8");

// The app's customer home leads with "Send a package"; the website's did not
// (only Browse cars / View my activity), so a signed-in customer had to find
// "Shipping services" in the sidebar. The page video for home says "Tap Send a
// package", so the button must exist and open the shipping services tab.
test("website customer home offers Send a package, opening shipping services", () => {
  const home = consoleSource.slice(consoleSource.indexOf("function CustomerHome("));
  assert.match(home, /onClick=\{onSendPackage\}[\s\S]{0,80}Send a package/);
  assert.match(consoleSource, /onSendPackage=\{\(\) => setActiveTab\("services"\)\}/);
});

test("Send a package has its French words", () => {
  assert.equal(translateValue("Send a package", "fr"), "Envoyer un colis");
});
