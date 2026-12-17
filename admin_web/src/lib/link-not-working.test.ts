import assert from "node:assert/strict";
import test from "node:test";

import { LINK_NOT_WORKING_SEND_HREF, LINK_NOT_WORKING_TRACK_HREF, linkIsDead, linkNotWorkingCopy, linkNotWorkingWhatsAppHref } from "./link-not-working.ts";

test("the not-found screen speaks both languages and links the two ways on", () => {
  assert.equal(linkNotWorkingCopy("en").title, "This link doesn’t work anymore.");
  assert.equal(linkNotWorkingCopy("fr").title, "Ce lien ne fonctionne plus.");
  assert.equal(linkNotWorkingCopy("en").send, "Send a package");
  assert.equal(linkNotWorkingCopy("en").track, "Track a shipment");
  assert.equal(LINK_NOT_WORKING_SEND_HREF, "/?service=barrel");
  assert.equal(LINK_NOT_WORKING_TRACK_HREF, "/?service=tracking");
  assert.match(linkNotWorkingWhatsAppHref(), /^https:\/\/wa\.me\/\d{10,15}$/);
});

test("a missing token or a not-found answer is a dead link; a network failure is not", () => {
  assert.equal(linkIsDead(undefined, ""), true);
  assert.equal(linkIsDead("request_not_found", "x".repeat(43)), true);
  assert.equal(linkIsDead("ask_not_found", "x".repeat(43)), true);
  assert.equal(linkIsDead("network", "x".repeat(43)), false);
});
