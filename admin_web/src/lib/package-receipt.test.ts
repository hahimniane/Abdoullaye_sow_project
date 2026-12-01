import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  RECEIPT_ERROR_MESSAGES,
  TEXT_CONSENT_QUESTION,
  withTextAsk,
  withoutTextAsk,
  receiptErrorText,
  receiptMailtoHref,
  receiptMessageBody,
  receiptPhoneTarget,
  receiptSendMode,
  receiptSendState,
  receiptSmsHref,
} from "./package-receipt.ts";
import { TEXT_TRANSLATIONS } from "./french-dom.ts";

test("a missing or unknown send mode is the button", () => {
  assert.equal(receiptSendMode(null), "button");
  assert.equal(receiptSendMode({}), "button");
  assert.equal(receiptSendMode({ packageReceiptSettings: { sendMode: "weird" } }), "button");
  assert.equal(receiptSendMode({ packageReceiptSettings: { sendMode: "auto" } }), "auto");
});

test("the phone target keeps a leading plus and drops punctuation", () => {
  assert.equal(receiptPhoneTarget("+1 (347) 555-0100"), "+13475550100");
  assert.equal(receiptPhoneTarget("3475550100"), "3475550100");
  assert.equal(receiptPhoneTarget("12"), "");
});

test("sms and mailto links encode the body and the link", () => {
  const body = receiptMessageBody("https://x.test/r?a=1&b=2", "Awa", "Test Shipping");
  const sms = receiptSmsHref("+1 347 555 0100", body);
  assert.ok(sms.startsWith("sms:+13475550100?body="));
  assert.ok(sms.includes(encodeURIComponent("https://x.test/r?a=1&b=2")));
  assert.ok(!sms.includes("&b=2"));
  assert.ok(body.includes("Bonjour Awa") && body.includes("Hello Awa"));
  const mail = receiptMailtoHref("a.b@mail.test", "Reçu & co", body);
  assert.ok(mail.startsWith("mailto:a.b@mail.test?subject=Re%C3%A7u%20%26%20co&body="));
  assert.ok(!mail.includes("+"));
});

test("refusals map to plain sentences and every one has a French entry", () => {
  for (const reason of ["receipt_no_sender_phone", "receipt_sms_not_set_up", "receipt_too_soon", "receipt_line_gone", "receipt_whatsapp_off", "receipt_sms_us_only", "receipt_text_consent", "receipt_text_stopped"]) {
    assert.ok(RECEIPT_ERROR_MESSAGES[reason], reason);
    assert.ok(TEXT_TRANSLATIONS[RECEIPT_ERROR_MESSAGES[reason]], `French for ${reason}`);
    assert.equal(receiptErrorText({ details: { reason } }), RECEIPT_ERROR_MESSAGES[reason]);
  }
  assert.equal(receiptErrorText(new Error("x")), "Could not send the receipt. Try again.");
});

test("send state: nothing, waiting, sent, failed, not on WhatsApp", () => {
  const at = Date.UTC(2026, 10, 23, 12, 0);
  assert.equal(receiptSendState([]).kind, "none");
  assert.equal(receiptSendState([{ update: "received", status: "sent", atMs: at }]).kind, "none");
  assert.equal(receiptSendState([{ update: "receipt", role: "receiver", status: "sent", atMs: at }]).kind, "none");
  assert.equal(receiptSendState([{ update: "receipt", role: "sender", status: "queued", atMs: at }]).text, "Waiting…");
  const sent = receiptSendState([{ update: "receipt", role: "sender", status: "sent", atMs: at }]);
  assert.equal(sent.kind, "sent");
  assert.match(sent.text, /^Receipt sent on WhatsApp Nov 23, 2026, \d{1,2}:\d{2} (AM|PM)$/);
  assert.equal(receiptSendState([{ update: "receipt", role: "sender", status: "failed", errorCode: 131026, atMs: at }]).kind, "not_on_whatsapp");
  assert.equal(receiptSendState([{ update: "receipt", role: "sender", status: "failed", atMs: at }]).kind, "failed");
});

test("send state: the newest row wins and an sms row reads as text", () => {
  const rows = [
    { update: "receipt", role: "sender", status: "failed", errorCode: 131026, atMs: 1000 },
    { update: "receipt", role: "sender", channel: "sms", status: "sent", atMs: 2000 },
  ];
  const state = receiptSendState(rows);
  assert.equal(state.channel, "sms");
  assert.match(state.text, /^Receipt sent by text/);
});

test("French status uses the same month-first moment", () => {
  const state = receiptSendState([{ update: "receipt", role: "sender", status: "sent", atMs: Date.UTC(2026, 10, 23, 12, 0) }], "fr");
  assert.match(state.text, /^Reçu envoyé sur WhatsApp le /);
});

test("reads the fields the server really writes (deliveryStatus, deliveryErrorCode, sentAt)", () => {
  // The WhatsApp row is "sent" to Meta first; the webhook then says Meta could not deliver.
  const notOn = receiptSendState([
    { update: "receipt", role: "sender", status: "sent", deliveryStatus: "failed", deliveryErrorCode: 131026, sentAt: { seconds: 1795000000 } },
  ]);
  assert.equal(notOn.kind, "not_on_whatsapp");
  const other = receiptSendState([
    { update: "receipt", role: "sender", status: "sent", deliveryStatus: "failed", deliveryErrorCode: 131047, sentAt: { seconds: 1795000000 } },
  ]);
  assert.equal(other.kind, "failed");
  const ok = receiptSendState([
    { update: "receipt", role: "sender", status: "sent", deliveryStatus: "delivered", sentAt: { seconds: 1795000000 } },
  ]);
  assert.equal(ok.kind, "sent");
  assert.ok(ok.atMs > 0, "the time comes from sentAt");
  assert.equal(receiptErrorText({ details: { reason: "receipt_sms_failed" } }), RECEIPT_ERROR_MESSAGES.receipt_sms_failed);
});

// 2026-11-23, on a live package: the Send receipt dialog closed by itself when
// the row's first "Delivered" tick arrived, because the button moved in the
// tree (bare button with no ticks, a fragment once there were some) and React
// remounted it. The row has one shape; the dialog's status is a live query.
test("the Send receipt button keeps one place in the row, and its status is live", () => {
  const row = readFileSync("src/components/business/line-update-failures.tsx", "utf8");
  const component = row.slice(row.indexOf("export function LineUpdateFailures"));
  assert.equal((component.match(/<SendReceiptButton\b/g) ?? []).length, 1);
  assert.equal((component.match(/\breturn\b/g) ?? []).length, 1, "one return: no early exit that changes the tree");
  const dialog = readFileSync("src/components/business/receipt-send-dialog.tsx", "utf8");
  assert.match(dialog, /onSnapshot\(/);
  assert.doesNotMatch(dialog, /getDocs\(/);
});

// 2026-12-01: the toll-free registration promises no text before a recorded
// yes, and that the customer hears the words printed on sms-en.html.
test("the counter question is the public page's, in both languages, and texting waits for a yes", () => {
  const dialog = readFileSync("src/components/business/receipt-send-dialog.tsx", "utf8");
  const ask = readFileSync("src/components/business/text-consent-ask.tsx", "utf8");
  const question = TEXT_CONSENT_QUESTION;
  assert.ok(dialog.includes("{TEXT_CONSENT_QUESTION}") && ask.includes("{TEXT_CONSENT_QUESTION}"));
  const page = (file: string) => readFileSync(`../public_site/${file}`, "utf8");
  assert.ok(page("sms-en.html").includes(question));
  assert.ok(TEXT_TRANSLATIONS[question]);
  assert.ok(page("sms.html").includes(TEXT_TRANSLATIONS[question]));
  assert.match(dialog, /smsReady && link\.textConsent \?/);
  assert.equal((dialog.match(/send\("sms"\)/g) ?? []).length, 1);
  for (const copy of ["The customer said yes", "The customer said no", "The customer no longer wants texts", "Their yes is saved. They get a confirmation text.", "Saved. No text will be sent to this number.", "Could not save the answer. Try again.", "The customer agreed to texts from Laawol. Laawol sends the text with the receipt link.", "Read this to the customer, and record their answer. No text goes out before they say yes:"]) {
    assert.ok(dialog.includes(copy) || copy.startsWith("Could not"), copy);
    assert.ok(TEXT_TRANSLATIONS[copy], `French for ${copy}`);
  }
});

test("the question after a save is asked once per number, only when the server says so", () => {
  const line = { customerName: "Awa", customerPhone: "+1 646 555 0100" };
  const saved = (lineId: string, textAsk: unknown = true) => ({ lineId, trackingCode: "CL-TEST12", textAsk });
  // Older servers, and texting off, send no textAsk: nothing shows.
  for (const answer of [saved("a", false), saved("a", null), { lineId: "a" }, saved(""), null, {}]) assert.deepEqual(withTextAsk([], answer, line), []);
  assert.deepEqual(withTextAsk([], { lineId: "a", textAsk: true }, { customerPhone: "" }), []);
  const one = withTextAsk([], saved("a"), line);
  assert.deepEqual(one, [{ lineId: "a", name: "Awa", phone: "+1 646 555 0100", trackingCode: "CL-TEST12" }]);
  assert.equal(withTextAsk(one, saved("b"), { ...line, customerPhone: "+16465550100" }), one);
  const two = withTextAsk(one, saved("c"), { customerName: "Binta", customerPhone: "+16465550111" });
  assert.deepEqual(withoutTextAsk(two, two[0]).map((ask) => ask.lineId), ["c"]);
});

test("the question shows on the Waiting list and the containers, in both languages", () => {
  for (const file of ["waiting-packages-panel", "containers-panel"]) {
    const source = readFileSync(`src/components/business/${file}.tsx`, "utf8");
    assert.match(source, /<TextConsentAsk asks=\{textAsks\}/);
    assert.match(source, /withTextAsk\(asks, /);
  }
  for (const copy of ["Read this to the customer", "Ask later", "Texts from Laawol", "Text delivered"]) assert.ok(TEXT_TRANSLATIONS[copy], copy);
});
