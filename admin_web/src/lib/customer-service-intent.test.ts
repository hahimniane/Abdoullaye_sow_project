import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  customerServiceFromLocation,
  customerServiceFromSearch,
  customerServiceUrl,
} from "./customer-service-intent.ts";
import { translateValue } from "./french-dom.ts";

test("public customer service links select every supported customer journey", () => {
  assert.equal(customerServiceFromSearch("?service=barrel"), "barrel");
  assert.equal(customerServiceFromSearch("?service=car-transport"), "car-transport");
  assert.equal(customerServiceFromSearch("?service=parking"), "parking");
  assert.equal(customerServiceFromSearch("?service=shared-barrels"), "shared-barrels");
  assert.equal(customerServiceFromSearch("?service=cars"), "cars");
  assert.equal(customerServiceFromSearch("?service=tracking"), "tracking");
  assert.equal(customerServiceFromSearch("?service=item-tag"), "item-tag");
  assert.equal(customerServiceFromSearch("?service=unknown"), null);
  assert.equal(customerServiceUrl("barrel"), "https://customer.laawoldigital.com/?service=barrel");
});

test("a from-Guinea link with no service opens the send form, not sign-in", () => {
  // 12/22/2026: ?from=GN&lang=fr shared on WhatsApp opened the sign-in page.
  assert.equal(customerServiceFromSearch("?from=GN&lang=fr"), "barrel");
  assert.equal(customerServiceFromSearch("?from=gn"), "barrel");
  assert.equal(customerServiceFromSearch("?service=barrel&from=GN&to=US"), "barrel");
  assert.equal(customerServiceFromSearch("?service=tracking&from=GN"), "tracking");
  assert.equal(customerServiceFromSearch("?from="), null);
  assert.equal(customerServiceFromSearch("?lang=fr"), null);
});

test("an old freight link opens Send a package, never an error", () => {
  // Freight folded into Send a package (docs/PACKAGE_PRICE_LIST.md decision
  // 12): the public site's and WhatsApp's old ?service=freight links still work.
  assert.equal(customerServiceFromSearch("?service=freight"), "barrel");
  assert.equal(customerServiceFromLocation("/", "?service=freight"), "barrel");
  assert.equal(customerServiceFromSearch("?service=freight&agreedRequest=r1"), "barrel");
  // Not a way to reach anything else.
  assert.equal(customerServiceFromSearch("?service=constructor"), null);
  assert.equal(customerServiceFromSearch("?service=toString"), null);
});

test("the customer's shipping screen no longer offers a Freight tab", () => {
  const shipping = readFileSync("src/components/customer-shipping-services.tsx", "utf8");
  const entry = readFileSync("src/components/customer-service-entry.tsx", "utf8");
  assert.doesNotMatch(shipping, /label="Freight"/);
  assert.doesNotMatch(shipping, /Air or sea by weight/);
  assert.doesNotMatch(shipping, /setService\("freight"\)/);
  assert.doesNotMatch(shipping, /service === "freight" && \(\s*<FreightShipmentForm/);
  assert.match(shipping, /label="Send a package"/);
  assert.match(shipping, /label="Car transport"/);
  // Old freight records stay readable and a running shipment's balance payable.
  assert.match(shipping, /<FreightSettlements shipments=\{freightShipments\} \/>/);
  assert.doesNotMatch(entry, /initialService === "freight"/);
  assert.doesNotMatch(entry, /Save your freight request/);
});

test("guest service entry gates only final submission and preserves the mounted form", () => {
  const entry = readFileSync("src/components/customer-service-entry.tsx", "utf8");
  const shipping = readFileSync(
    "src/components/customer-shipping-services.tsx",
    "utf8",
  );
  const router = readFileSync("src/components/console-router.tsx", "utf8");

  assert.doesNotMatch(
    entry,
    /No account needed/,
  );
  assert.doesNotMatch(
    entry,
    /Sign in or create a free account only/,
  );
  assert.doesNotMatch(
    entry,
    /Compare first\. Create an account only when you continue\./,
  );
  assert.match(entry, /Compare services and prepare your request\./);
  assert.match(entry, /Your details will stay here\./);
  assert.match(entry, /setAuthIntent\("account-access"\)/);
  assert.match(entry, /setAuthIntent\("service-continuation"\)/);
  assert.match(entry, /Access your Laawol account/);
  assert.match(entry, /authIntent === "account-access" \? accountMode : "sign-up"/);
  assert.match(entry, /<CustomerShippingServices/);
  assert.match(entry, /<GuestTracking/);
  // Barrel and freight now offer a guest path, so their submit buttons must
  // not promise a sign-in the customer no longer needs. Car transport is
  // still account-only and keeps its sign-in label.
  assert.doesNotMatch(shipping, /Sign in to save & continue/);
  assert.match(shipping, /"Sign in to send request"/);
  assert.match(shipping, /if \(!authenticated\) \{\s*onAuthenticationRequired\?\.\(\)/);
  // Guest barrel/freight submit waits for Continue-as-guest (or a real
  // sign-in) and then proceeds to checkout. Returning without that wait is
  // what dumped the customer back on Review & pay with no Stripe.
  assert.match(shipping, /ensureGuestOrAccount/);
  assert.match(entry, /askHowToContinue/);
  assert.match(entry, /finishContinuation\(true\)/);
  assert.match(router, /customerServiceFromLocation/);
  assert.match(router, /user\.isAnonymous/);
  assert.match(router, /!firebaseUser\.isAnonymous/);
});

test("a returning guest with session and contact is not asked again", () => {
  // guestReady was decided once, at mount - which races Firebase's async
  // session restore. Arriving by navigation (tracking's Continue-to-booking
  // above all), auth.currentUser is still null at that instant, so a guest
  // whose anonymous session AND stored contact both survived was asked for
  // their email and phone a second time.
  const entry = readFileSync("src/components/customer-service-entry.tsx", "utf8");
  assert.match(
    entry,
    /auth\.currentUser\?\.isAnonymous === true && recallGuestContact\(\) !== null/,
  );
  // The re-check must run when the restored session arrives, keyed on the
  // live auth subscription - not the one-shot mount read.
  assert.match(
    entry,
    /firebaseUser\?\.isAnonymous === true && recallGuestContact\(\) !== null/,
  );
  assert.match(entry, /\}, \[firebaseUser\]\);/);
});

test("public CTAs deep-link to every guest customer journey", () => {
  const home = readFileSync("../public_site/index.html", "utf8");
  const services = readFileSync("../public_site/services.html", "utf8");
  const publicTranslations = readFileSync(
    "../public_site/assets/i18n.js",
    "utf8",
  );
  for (const service of [
    "barrel",
    "car-transport",
    "parking",
    "cars",
  ]) {
    // Shared barrels are paused: their card only lived on in an HTML comment
    // and was removed with it (2026-12-16).
    const expected = `https://customer.laawoldigital.com/?service=${service}`;
    assert.ok(home.includes(expected), `homepage ${service} CTA`);
    assert.ok(services.includes(expected), `services page ${service} CTA`);
  }
  // Freight folded into Send a package: no separate Freight CTA or card.
  assert.doesNotMatch(services, /service=freight/);
  assert.doesNotMatch(services, /Fret aérien ou maritime/);
  assert.doesNotMatch(home, /service=freight/);
  assert.match(
    publicTranslations,
    /frToEn\["Transport de véhicules"\] = "Car transport"/,
  );
});

test("the public tracking page sends guests to the lookup, not sign-in", () => {
  // Someone with a tracking code has no account and no reason to make one.
  // Both CTAs on that page have to land on the guest lookup itself; a link
  // to the bare console drops them at a sign-in wall instead.
  const tracking = readFileSync("../public_site/tracking.html", "utf8");
  // The hero now carries a box: it posts the number the visitor typed to the
  // same lookup rather than sending them there to type it again. The closing
  // CTA is still a plain deep link.
  assert.match(
    tracking,
    /<form[^>]*action="https:\/\/customer\.laawoldigital\.com\/"[^>]*method="get"/,
  );
  assert.match(tracking, /name="service" value="tracking"/);
  assert.match(tracking, /name="code"/);
  assert.match(
    tracking,
    // Every customer link now carries the page's language.
    /href="https:\/\/customer\.laawoldigital\.com\/\?service=tracking&amp;lang=fr"/,
    "the closing CTA must still deep-link to guest tracking",
  );
  // A bare console link anywhere on this page is the regression: it looks
  // right and lands the guest on a login screen.
  assert.doesNotMatch(
    tracking,
    /href="https:\/\/customer\.laawoldigital\.com\/?"/,
    "no CTA may point at the console root",
  );
});

test("every string on the tracking result card is translated", () => {
  // "Copy number" shipped in English to French users because the label
  // lives inside a ternary rather than as plain markup text, so it was
  // invisible to a read-through of the component.
  for (const [english, french] of [
    ["Copy number", "Copier le numéro"],
    ["Copied", "Copié"],
    ["Tracking result", "Résultat du suivi"],
    ["Track another", "Suivre un autre envoi"],
  ] as const) {
    assert.equal(translateValue(english, "fr"), french, english);
  }
});

test("guest continuation copy is localized in French", () => {
  assert.equal(translateValue("Continue", "fr"), "Continuer");
  assert.equal(
    translateValue("Sign in to send request", "fr"),
    "Se connecter pour envoyer la demande",
  );
  assert.equal(
    translateValue("Save your parking request", "fr"),
    "Enregistrez votre demande de stationnement",
  );
});

test("guest service forms keep their header copy readable on narrow screens", () => {
  const styles = readFileSync("src/app/globals.css", "utf8");
  assert.match(
    styles,
    /\.customer-request-form > \.panel-header > div\s*\{[\s\S]*display: grid;[\s\S]*gap: 5px;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 480px\)\s*\{[\s\S]*\.customer-entry-header\s*\{[\s\S]*display: grid;[\s\S]*\.customer-entry-header-actions \.secondary-button\s*\{[\s\S]*width: 100%;/,
  );
});

test("an inventory tag's link is recognised as a path or as the rewritten service link", () => {
  assert.equal(customerServiceFromLocation("/i/IT-K7M4P2", ""), "item-tag");
  assert.equal(customerServiceFromLocation("/i/IT-K7M4P2/", ""), "item-tag");
  assert.equal(customerServiceFromLocation("/", "?service=item-tag"), "item-tag");
  // Other paths are not tags, and a service link still wins.
  assert.equal(customerServiceFromLocation("/", ""), null);
  assert.equal(customerServiceFromLocation("/i/", ""), null);
  assert.equal(customerServiceFromLocation("/t/CL-K7M4P2", ""), null);
  assert.equal(customerServiceFromLocation("/index.html", "?service=tracking&code=CL-K7M4P2"), "tracking");
  assert.equal(customerServiceFromLocation("/i/a/b", ""), null);
});
