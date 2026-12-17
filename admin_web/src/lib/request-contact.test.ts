// The customer's number on a request found on Laawol stays off the request
// until they accept the price (docs/REQUEST_CONTACT.md): what the console
// reads, the words it shows, and their French.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import { packageMessageContacts } from "./whatsapp-conversations.ts";
import { REQUEST_ERROR_MESSAGES, requestContactSealed } from "./package-requests.ts";

const sealed = {
  status: "estimate_sent",
  contactSealed: true,
  sender: { name: "Fatou Diallo", phoneE164: "" },
  receiver: { name: "Mariama Bah", phoneE164: "" },
};

test("only the server's flag hides the number", () => {
  assert.equal(requestContactSealed(sealed), true);
  assert.equal(requestContactSealed({ ...sealed, contactSealed: false }), false, "shown once the customer accepted");
  assert.equal(requestContactSealed({ sender: { phoneE164: "" } }), false, "a missing number alone is not a hidden one");
  assert.equal(requestContactSealed({ contactSealed: "true" }), false);
  assert.equal(requestContactSealed(null), false);
});

test("no conversation can be opened while the number is hidden", () => {
  assert.deepEqual(packageMessageContacts(sealed), []);
});

test("the lock line, the unreachable line and the refusal read in French", () => {
  assert.equal(translateValue("The number appears when the customer accepts the price", "fr"), "Le numéro apparaît quand le client accepte le prix");
  assert.equal(translateValue("Customer not reachable on WhatsApp yet.", "fr"), "Client pas encore joignable sur WhatsApp.");
  assert.equal(translateValue(REQUEST_ERROR_MESSAGES.contact_hidden, "fr"), "Seul le client peut accepter ce prix. Son numéro apparaît à ce moment-là.");
});

test("the request card shows the lock line in place of the number, and no 'agreed by phone'", () => {
  const panel = readFileSync(new URL("../components/business/package-requests-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /\{!sealed && <small data-no-translate>\{str\(sender\.phoneE164\)\}<\/small>\}/);
  assert.match(panel, /\{sealed && <ContactLockLine \/>\}/);
  assert.match(panel, /status === "estimate_sent" && estimate && !isAsk && !requestContactSealed\(row\)/);
});
