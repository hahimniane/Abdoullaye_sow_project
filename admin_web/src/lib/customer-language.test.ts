import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { conversationLanguage, requestLanguage } from "./customer-language.ts";
import { translateValue } from "./french-dom.ts";

test("a conversation shows only a language we know", () => {
  assert.equal(conversationLanguage({ customerLanguage: "en", whatsappLang: "en" }), "en");
  assert.equal(conversationLanguage({ customerLanguage: "", whatsappLang: "en" }), "");
  assert.equal(conversationLanguage({ whatsappLang: "fr" }), "fr");
  assert.equal(conversationLanguage({ whatsappLang: "en" }), "", "older rows: English was also the fallback");
  assert.equal(conversationLanguage({}), "");
});

test("a request shows its form's language, a card order none", () => {
  assert.equal(requestLanguage({ language: "fr" }), "fr");
  assert.equal(requestLanguage({ language: "en" }), "en");
  assert.equal(requestLanguage({ language: "en", cardOrder: { orderId: "o1" } }), "");
  assert.equal(requestLanguage({ language: "es" }), "");
  assert.equal(requestLanguage({ language: "en", customerLanguage: "fr" }), "fr", "French words on an English form");
  assert.equal(requestLanguage({ language: "en", customerLanguage: "" }), "en");
});

test("a support message carries the language on the customer's screen", () => {
  const src = readFileSync(new URL("../components/customer-support.tsx", import.meta.url), "utf8");
  assert.match(src, /buildOpenSupportCasePayload\(values\), language: currentWebLanguage\(\)/);
  assert.match(src, /buildSupportMessagePayload\(supportCase\.id, content\), language: currentWebLanguage\(\)/);
});

test("the label speaks French", () => {
  const src = readFileSync(new URL("../components/customer-language-tag.tsx", import.meta.url), "utf8");
  for (const english of ["Writes in French", "Writes in English"]) {
    assert.ok(src.includes(english), english);
    assert.notEqual(translateValue(english, "fr"), english);
  }
});
