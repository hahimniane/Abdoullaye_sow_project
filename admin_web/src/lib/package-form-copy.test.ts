import assert from "node:assert/strict";
import test from "node:test";

import { airOnlyNote, paymentNote, receiverPhoneHelp, trustLine, whatIsItError } from "./package-form-copy.ts";

test("the payment message is exact in both languages", () => {
  assert.equal(paymentNote("en"), "Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.");
  assert.equal(paymentNote("fr"), "Rien à payer maintenant. Vous payez l’entreprise à la remise de vos articles ; le prix final est fixé à la pesée.");
});

test("the trust line, single and ask", () => {
  assert.equal(trustLine(false, "en"), "Only the business you chose sees your number. It answers on WhatsApp. Nothing is paid now.");
  assert.equal(trustLine(false, "fr"), "Seule l’entreprise choisie voit votre numéro. Elle répond sur WhatsApp. Rien n’est payé maintenant.");
  assert.match(trustLine(true, "en"), /^Only the businesses you chose see your number\./);
  assert.match(trustLine(true, "fr"), /^Seules les entreprises choisies voient votre numéro\. Elles répondent/);
});

test("receiver helper, air note and the what-is-it error", () => {
  assert.equal(receiverPhoneHelp("en"), "The business may call or message this number at delivery.");
  assert.equal(receiverPhoneHelp("fr"), "L’entreprise peut appeler ou écrire à ce numéro à la livraison.");
  assert.equal(airOnlyNote("en"), "By air, businesses take boxes and small items. Barrels and cars go by sea.");
  assert.equal(whatIsItError("fr"), "Dites-nous ce que c’est.");
  assert.equal(whatIsItError("en"), "Tell us what it is.");
});

test("French dates are day first and times 24 h; English stays month first, 12 h", async () => {
  const { plannedDayText } = await import("./package-requests.ts");
  const { windowText } = await import("./package-compare.ts");
  assert.match(plannedDayText("2026-12-16", "fr"), /^mer\.? 16 déc/);
  assert.match(plannedDayText("2026-12-16", "en"), /^Wed, Dec 16/);
  assert.equal(windowText("14:00-16:00", "fr"), "14 h–16 h");
  assert.equal(windowText("14:00-16:00", "en"), "2–4 PM");
});
