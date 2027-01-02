// Staff call a customer whose number is hidden (docs/CALL_CUSTOMER.md): when the button shows, what each refusal
// says, and the words in both languages. Made-up people and 555 numbers only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { TEXT_TRANSLATIONS } from "./french-dom.ts";
import { customerCallErrorWords, callErrorKey, callWords, didNotAnswerText, sayHelloText } from "./laawol-calls.ts";
import { customerCallRequestOpen, customerCallTarget, customerNumberHidden, showsCustomerCall } from "./customer-call.ts";

const sealed = { id: "r1", status: "estimate_sent", contactSealed: true, sender: { name: "Fatou Diallo", phoneE164: "" } };
const askOpen = { id: "r2", status: "new", askId: "a1", ask: { state: "open", count: 3 }, sender: { name: "", phoneE164: "" } };

test("the button shows when the number is hidden: sealed, or an ask's share with no sender number", () => {
  assert.equal(customerNumberHidden(sealed), true);
  assert.equal(customerNumberHidden(askOpen), true);
  // Shown numbers keep today's number + tel: link: no button.
  assert.equal(customerNumberHidden({ ...sealed, contactSealed: false, sender: { name: "Fatou", phoneE164: "+19145550101" } }), false);
  assert.equal(customerNumberHidden({ status: "new", sender: { phoneE164: "" } }), false, "a missing number alone is not a hidden one");
  assert.equal(customerNumberHidden({ ...askOpen, sender: { name: "Fatou", phoneE164: "+19145550101" } }), false, "a chosen ask has the number");
  assert.equal(customerNumberHidden(null), false);
});

test("the button shows only while the request is open", () => {
  for (const status of ["new", "estimate_sent", "confirmed"]) {
    assert.equal(customerCallRequestOpen({ ...sealed, status }), true, status);
    assert.equal(showsCustomerCall({ ...sealed, status }), true, status);
  }
  for (const status of ["declined", "customer_declined", "cancelled", "expired", "received"]) {
    assert.equal(customerCallRequestOpen({ ...sealed, status }), false, status);
    assert.equal(showsCustomerCall({ ...sealed, status }), false, status);
  }
  assert.equal(showsCustomerCall(askOpen), true);
  for (const state of ["lost", "no_choice", "no_answer"]) {
    assert.equal(showsCustomerCall({ ...askOpen, ask: { state } }), false, `ask ${state}`);
  }
  assert.equal(showsCustomerCall({ ...sealed, contactSealed: false }), false);
});

test("the callable gets the business and the request", () => {
  assert.deepEqual(customerCallTarget("keren", sealed), { businessId: "keren", requestId: "r1" });
  assert.deepEqual(customerCallTarget(" keren ", { id: " r9 " }), { businessId: "keren", requestId: "r9" });
});

test("startCustomerCall's refusals read as their reason key", () => {
  const refusal = (reason: string, code = "functions/failed-precondition") => Object.assign(new Error(reason), { code });
  assert.equal(callErrorKey(refusal("calls_off")), "calls_off");
  assert.equal(callErrorKey(refusal("request_closed")), "request_closed");
  assert.equal(callErrorKey(refusal("international_number")), "international_number");
  assert.equal(callErrorKey(refusal("no_customer_phone")), "no_customer_phone");
  assert.equal(callErrorKey(refusal("minutes_used", "functions/resource-exhausted")), "minutes_used");
  assert.equal(callErrorKey(refusal("", "functions/permission-denied")), "failed");
  assert.equal(callErrorKey(refusal("", "functions/not-found")), "failed");
  assert.equal(callErrorKey(new Error("timeout")), "failed");
  // The customer's own Call free still reads a bare failed-precondition as the switch off.
  assert.equal(callErrorKey({ code: "functions/failed-precondition" }), "calls_off");
});

test("each refusal in words, in English and French (the contract's table)", () => {
  const en = (key: Parameters<typeof customerCallErrorWords>[0]) => customerCallErrorWords(key, "en");
  const fr = (key: Parameters<typeof customerCallErrorWords>[0]) => customerCallErrorWords(key, "fr");
  assert.deepEqual(en("calls_off"), { text: "Calls are not available right now. Send a message instead.", retry: false });
  assert.deepEqual(en("international_number"), { text: "Their number is outside the US. Send a message instead.", retry: false });
  assert.deepEqual(en("no_customer_phone"), { text: "We don't have a number for this customer. Send a message instead.", retry: false });
  assert.deepEqual(en("request_closed"), { text: "This request is closed.", retry: false });
  assert.deepEqual(en("minutes_used"), { text: "You used today's call minutes. Send a message or call tomorrow.", retry: false });
  assert.deepEqual(en("failed"), { text: "The call could not connect", retry: true });
  assert.deepEqual(en("signin"), { text: "The call could not connect", retry: true });
  assert.equal(fr("calls_off").text, "Les appels ne sont pas disponibles pour le moment. Envoyez plutôt un message.");
  assert.equal(fr("international_number").text, "Son numéro est hors des États-Unis. Envoyez plutôt un message.");
  assert.equal(fr("no_customer_phone").text, "Nous n'avons pas de numéro pour ce client. Envoyez plutôt un message.");
  assert.equal(fr("request_closed").text, "Cette demande est fermée.");
  assert.equal(fr("minutes_used").text, "Vous avez utilisé les minutes d'appel du jour. Envoyez un message ou appelez demain.");
  assert.equal(fr("failed").text, "L'appel n'a pas pu se connecter");
});

test("the button, the badge, the hint and the missed line read in both languages", () => {
  const en = callWords("en");
  const fr = callWords("fr");
  assert.equal(en.callCustomer, "Call customer");
  assert.equal(fr.callCustomer, "Appeler le client");
  assert.equal(fr.callCustomerSub, "Par Laawol. Le numéro reste caché.");
  assert.equal(fr.throughLaawolBadge, "Appel par Laawol");
  assert.equal(fr.sendMessage, "Envoyer un message");
  assert.equal(sayHelloText("Keren Shipping", "en"), "Say: Hello, this is Keren Shipping.");
  assert.equal(sayHelloText("Keren Shipping", "fr"), "Dites : Bonjour, c'est Keren Shipping.");
  assert.equal(sayHelloText("  ", "en"), "");
  assert.equal(didNotAnswerText("Fatou Diallo", "en"), "Fatou Diallo did not answer");
  assert.equal(didNotAnswerText("Fatou Diallo", "fr"), "Fatou Diallo n'a pas répondu");
  // The dictionary agrees (it keeps "Cette demande est close." for the older screens).
  const keys = ["callCustomer", "callCustomerSub", "throughLaawolBadge", "sendMessage", "customerCallsOff", "internationalNumber", "noCustomerPhone", "customerMinutesUsed", "customer"] as const;
  assert.deepEqual(keys.filter((key) => TEXT_TRANSLATIONS[en[key]] !== fr[key]), []);
  assert.ok(TEXT_TRANSLATIONS[en.requestClosed]);
});

test("the button sits under the lock line of the opened request (not on open asks), and the calling screen is the shared one", () => {
  const panel = readFileSync(new URL("../components/business/package-requests-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /\{sealed && call && <CallCustomerButton businessId=\{call\.businessId\} onMessage=\{call\.onMessage\} row=\{row\} \/>\}/);
  // An open ask: the customer has not picked anyone, so no call there (same as the app).
  assert.doesNotMatch(panel, /<AskLockLine \/>\s*<CallCustomerButton/);
  // Never inside the clickable request card (a button in a button).
  assert.match(panel, /<button className=\{`pkq-card [^`]*`\} onClick=\{\(\) => setOpenId\(str\(row\.id\)\)\} type="button">\s*<RequestTitle row=\{row\} \/>\s*(?:<HandlingTags row=\{row\} \/>\s*)?<PersonLines row=\{row\} \/>/);
  const button = readFileSync(new URL("../components/business/call-customer-button.tsx", import.meta.url), "utf8");
  assert.match(button, /import \{ LaawolCallOverlay \} from "@\/components\/laawol-call-overlay";/);
  assert.match(button, /createCallController\(liveCustomerCallDeps\(/);
  assert.match(button, /afterCall="customer"/);
});
