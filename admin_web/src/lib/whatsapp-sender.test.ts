// A business's own WhatsApp number is shown read-only in English and French
// (docs/WHATSAPP_BUSINESS_NUMBERS.md; guardrails §5).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { TEXT_TRANSLATIONS } from "./french-dom.ts";
import { whatsAppSenderLine, whatsAppSenderView } from "./whatsapp-sender.ts";

const SENDER = {
  phoneNumberId: "1555000111222",
  displayPhone: "+1 (914) 555-0100",
  displayName: "Nensona Shipping by Laawol",
  enabled: true,
};

test("shows nothing for a business without a sender", () => {
  assert.equal(whatsAppSenderView(undefined), null);
  assert.equal(whatsAppSenderView(null), null);
  assert.equal(whatsAppSenderView({}), null);
  assert.equal(whatsAppSenderView("x"), null);
});

test("reads the number, the name and whether it is on", () => {
  const view = whatsAppSenderView(SENDER);
  assert.deepEqual(view, { phone: "+1 (914) 555-0100", name: "Nensona Shipping by Laawol", enabled: true });
  assert.equal(
    whatsAppSenderLine(view!),
    "WhatsApp number: +1 (914) 555-0100 · Nensona Shipping by Laawol · On",
  );
  assert.equal(whatsAppSenderView({ ...SENDER, enabled: false })?.enabled, false);
  // Anything but a real `true` is off.
  assert.equal(whatsAppSenderView({ ...SENDER, enabled: "true" })?.enabled, false);
});

test("the line's own words have a French translation", () => {
  const missing = ["WhatsApp number:", "On", "Switched off"].filter((text) => !TEXT_TRANSLATIONS[text]);
  assert.deepEqual(missing, []);
});

test("both consoles show it, read-only", () => {
  for (const file of ["src/components/admin-console.tsx", "src/components/business/profile-support-people.tsx"]) {
    assert.match(readFileSync(file, "utf8"), /<WhatsAppNumberLine sender=\{business\??\.whatsappSender\}/);
  }
  assert.doesNotMatch(readFileSync("src/components/business/whatsapp-number-line.tsx", "utf8"), /<input|httpsCallable|setDoc/);
});
