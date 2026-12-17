import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import {
  MAERSK_TRACKING_URL,
  buildOpenSupportCasePayload,
  buildSupportCaseIdPayload,
  buildSupportMessagePayload,
  buildSupportTypingPayload,
  safeCustomerTrackingUrl,
  trackingCodeFor,
} from "./phase5-customer-actions.ts";

test("phase 5 support builders preserve the mobile callable contracts", () => {
  const reference = {
    collection: "barrelShipments",
    id: "shipment-1",
    label: "LW-100",
  };
  assert.deepEqual(
    buildOpenSupportCasePayload({
      reference,
      subject: "Pickup question",
      message: "When is pickup?",
      priority: "urgent",
    }),
    {
      relatedCollection: "barrelShipments",
      relatedId: "shipment-1",
      subject: "Pickup question",
      message: "When is pickup?",
      priority: "urgent",
    },
  );
  assert.deepEqual(buildSupportMessagePayload("case-1", "Thank you"), {
    caseId: "case-1",
    content: "Thank you",
    messageType: "text",
  });
  assert.deepEqual(buildSupportCaseIdPayload("case-1"), { caseId: "case-1" });
  assert.deepEqual(buildSupportTypingPayload("case-1", true), {
    caseId: "case-1",
    typing: true,
  });
});

test("tracking follows the mobile Maersk handoff and rejects unsafe URLs", () => {
  assert.equal(MAERSK_TRACKING_URL, "https://www.maersk.com/tracking");
  assert.equal(safeCustomerTrackingUrl("javascript:alert(1)"), MAERSK_TRACKING_URL);
  assert.equal(
    safeCustomerTrackingUrl("https://www.maersk.com/tracking/ABC"),
    "https://www.maersk.com/tracking/ABC",
  );
  assert.equal(
    safeCustomerTrackingUrl("https://carrier.example/track/ABC"),
    MAERSK_TRACKING_URL,
  );
  assert.equal(
    trackingCodeFor({ containerNumber: "  MSKU1234567 " }),
    "MSKU1234567",
  );
});

test("phase 5 components use exact callables and ownership-scoped support reads", () => {
  const support = readFileSync("src/components/customer-support.tsx", "utf8");
  assert.match(support, /where\("customerUid", "==", uid\)/);
  assert.match(support, /"createOrOpenSupportCase"/);
  assert.match(support, /"sendSupportMessage"/);
  assert.match(support, /"markSupportCaseRead"/);
  assert.match(support, /"setSupportTyping"/);
  assert.match(support, /"uploadSupportAttachmentMetadata"/);
});

test("the shared public-site script adds a clear customer login without duplicates", () => {
  const source = readFileSync("../public_site/assets/script.js", "utf8");
  assert.match(source, /https:\/\/customer\.laawoldigital\.com/);
  assert.match(source, /data-customer-login/);
  assert.ok(source.includes(`[data-customer-login="true"]`));
  // The login link carries the language, so an existing one is found by prefix.
  assert.match(source, /a\[href\^="https:\/\/customer\.laawoldigital\.com"\]:not\(\[href\*="service="\]\)/);
  assert.match(source, /customer\.laawoldigital\.com\/\?lang=/);
  assert.match(source, /\? "Log in"\s*: "Se connecter"/);
  assert.doesNotMatch(source, /Customer workspace|Espace client/);
});

test("every public HTML page loads the shared customer CTA mechanism", () => {
  const pages = readdirSync("../public_site").filter((file) =>
    // Google Search Console's one-line ownership file is not a page.
    // The error page stands alone on purpose (no shared scripts).
    file.endsWith(".html") && file !== "404.html" && !/^google[0-9a-f]{16}\.html$/.test(file),
  );
  assert.ok(pages.length >= 10);
  for (const page of pages) {
    const html = readFileSync(`../public_site/${page}`, "utf8");
    assert.match(html, /assets\/script\.js\?v=14/, page);
  }
});

test("public service cards expose a visible action and keyboard focus state", () => {
  const styles = readFileSync("../public_site/assets/theme.css", "utf8");
  const services = readFileSync("../public_site/services.html", "utf8");
  // Photo cards since the 2026-11-13 redesign: the whole card is the link,
  // with a visible action line and a keyboard focus ring.
  assert.match(styles, /\.a-card\{[^}]*display:flex/);
  assert.match(styles, /\.a-card-link\{[^}]*min-height:44px/);
  assert.match(styles, /\.a-card:focus-visible/);
  // Four cards: Freight folded into Send a package; the paused shared-barrels
  // card (it only lived on in an HTML comment) removed 2026-12-16.
  assert.equal((services.match(/class="a-card"/g) ?? []).length, 4);
  assert.equal((services.match(/class="a-card-link"/g) ?? []).length, 4);
});
