import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { translateValue } from "./french-dom.ts";
import {
  bubbleView,
  closedText,
  errorWords,
  hasUnreadForBusiness,
  lengthText,
  onlyYouText,
  readConversation,
  readMessageSummary,
  readMessages,
  reasonOf,
  textPayload,
  textProblem,
  usDateTime,
  voicePayload,
  voiceProblem,
  MESSAGE_ERROR_WORDS,
  talkWithText,
} from "./request-messages.ts";

test("US date is month first, 12-hour", () => {
  assert.equal(usDateTime(new Date(2026, 11, 18, 15, 5).getTime()), "12/18, 3:05 PM");
  assert.equal(usDateTime(new Date(2026, 0, 3, 0, 9).getTime()), "1/3, 12:09 AM");
  assert.equal(usDateTime(new Date(2026, 5, 3, 12, 0).getTime()), "6/3, 12:00 PM");
  assert.equal(usDateTime(0), "");
});

test("length reads 0:42", () => {
  assert.equal(lengthText(42_300), "0:42");
  assert.equal(lengthText(300_000), "5:00");
});

test("messages are read oldest first and junk is dropped", () => {
  const list = readMessages([
    { id: "b", from: "business", kind: "text", text: " Hi ", createdAtMs: 2, byName: "Fatou" },
    { id: "a", from: "customer", kind: "voice", durationMs: 4000, audioUrl: "u", createdAtMs: 1 },
    { id: "", kind: "text" },
    { id: "x", kind: "photo" },
    "nope",
  ]);
  assert.deepEqual(list.map((m) => m.id), ["a", "b"]);
  assert.equal(list[1].text, "Hi");
  assert.deepEqual(readMessages(undefined), []);
});

test("bubbles: mine on the right; staff name only for business and Laawol", () => {
  const [, m] = readMessages([
    { id: "a", from: "customer", kind: "text", text: "x", createdAtMs: 1 },
    { id: "b", from: "business", kind: "text", text: "y", createdAtMs: 2, byName: "Fatou" },
  ]);
  assert.equal(bubbleView(m, "customer", "en").side, "left");
  assert.equal(bubbleView(m, "customer", "en").sentBy, "");
  assert.equal(bubbleView(m, "business", "en").side, "right");
  assert.equal(bubbleView(m, "business", "en").sentBy, "Sent by Fatou");
  assert.equal(bubbleView(m, "admin", "fr").sentBy, "Envoyé par Fatou");
  assert.equal(bubbleView({ ...m, from: "customer" }, "admin", "en").side, "left");
});

test("a voice bubble: ready, expired, or missing", () => {
  const base = { id: "v", from: "customer" as const, byName: "", kind: "voice" as const, text: "", durationMs: 65_000, audioUrl: "https://x", expired: false, createdAtMs: 1 };
  assert.equal(bubbleView(base, "customer", "en").voice?.state, "ready");
  assert.equal(bubbleView(base, "customer", "en").voice?.lengthText, "1:05");
  assert.equal(bubbleView({ ...base, expired: true, audioUrl: "" }, "customer", "en").voice?.state, "expired");
  assert.equal(bubbleView({ ...base, audioUrl: "" }, "customer", "en").voice?.state, "missing");
});

test("conversation: closed reasons stop sending", () => {
  assert.equal(readConversation({ messages: [], open: true, canSend: true }).canSend, true);
  const closed = readConversation({ messages: [], open: false, closedReason: "chosen_other", canSend: true });
  assert.equal(closed.canSend, false);
  assert.equal(closed.closedReason, "chosen_other");
  assert.equal(readConversation({ open: true, canSend: false }).canSend, false);
});

test("summary: unread for the business makes the request waiting", () => {
  const row = { messages: { count: 2, lastAtMs: 5, lastFrom: "customer", unreadForBusiness: 1, unreadForCustomer: 0 } };
  assert.equal(hasUnreadForBusiness(row), true);
  assert.equal(hasUnreadForBusiness({ messages: { unreadForBusiness: 0 } }), false);
  assert.equal(hasUnreadForBusiness({}), false);
  assert.equal(readMessageSummary({ messagesOpen: false, messagesClosedReason: "done" }).open, false);
  assert.equal(readMessageSummary({}).open, true);
});

test("words carry the business and hide the phone only before choosing", () => {
  assert.equal(onlyYouText("Keren", true, "en"), "Only you and Keren see this. Your phone number stays hidden until you choose a business.");
  assert.equal(onlyYouText("Keren", false, "en"), "Only you and Keren see this.");
  assert.equal(onlyYouText("Keren", false, "fr"), "Seuls vous et Keren voyez ceci.");
  assert.equal(closedText("chosen_other", "Nensona", "en"), "You chose Nensona. This conversation is closed. You can still read it.");
  assert.equal(closedText("done", "", "en"), "");
});

test("every refusal has words, and a phone number is not one of them", () => {
  for (const reason of ["message_closed", "message_too_long", "message_empty", "voice_too_long", "voice_too_short", "message_not_allowed"]) {
    assert.ok(MESSAGE_ERROR_WORDS[reason], reason);
  }
  assert.equal(MESSAGE_ERROR_WORDS.message_has_number, undefined);
  assert.equal(errorWords("something_new"), MESSAGE_ERROR_WORDS.network);
  assert.equal(reasonOf({ details: { reason: "message_closed" } }), "message_closed");
  assert.equal(reasonOf({ code: "functions/resource-exhausted" }), "rate_limited");
  assert.equal(reasonOf(new Error("x")), "network");
});

test("typed numbers are fine; empty and too long are not", () => {
  assert.equal(textProblem("Call me on +224 621 000 001"), "");
  assert.equal(textProblem("   "), "message_empty");
  assert.equal(textProblem("a".repeat(1001)), "message_too_long");
  assert.equal(textProblem("a".repeat(1000)), "");
});

test("recordings: too short, too long, too big", () => {
  assert.equal(voiceProblem(999, 10), "voice_too_short");
  assert.equal(voiceProblem(1000, 10), "");
  assert.equal(voiceProblem(300_001, 10), "voice_too_long");
  assert.equal(voiceProblem(5000, 11 * 1024 * 1024), "voice_too_long");
});

test("payloads follow the contract", () => {
  assert.deepEqual(textPayload({ requestId: "r", token: "t" }, " hi "), { requestId: "r", token: "t", action: "send", kind: "text", text: "hi" });
  assert.deepEqual(voicePayload({ requestId: "r" }, "AAA", "audio/webm", 4200.4), { requestId: "r", action: "send", kind: "voice", audioBase64: "AAA", mime: "audio/webm", durationMs: 4200 });
});

test("every request-message string has a French translation", () => {
  const strings = new Set<string>(Object.values(MESSAGE_ERROR_WORDS));
  const source = readFileSync("src/components/request-messages.tsx", "utf8");
  for (const match of source.matchAll(/>\s*([A-Z][^<>{}\n:;=]*)</g)) {
    const value = match[1].trim().replace(/^· /, "");
    if (value && !value.includes("=") && !value.includes("&&")) strings.add(value);
  }
  for (const match of source.matchAll(/(?:placeholder|aria-label|title|label)="([^"]*[A-Za-z][^"]*)"/g)) strings.add(match[1]);
  strings.add("Click to send · up to 5:00");
  strings.add("Messages with the customer");
  strings.add("New message from the customer");
  const missing = [...strings].filter((value) => translateValue(value, "fr") === value);
  assert.deepEqual(missing, []);
});

test("talk with a company whose name is still hidden reads as a sentence", () => {
  assert.equal(talkWithText("Une entreprise", "fr"), "Parler avec l’entreprise");
  assert.equal(talkWithText("A company", "en"), "Talk with the company");
  assert.equal(talkWithText("Keren", "fr"), "Parler avec Keren");
});
