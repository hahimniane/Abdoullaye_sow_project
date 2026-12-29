import assert from "node:assert/strict";
import test from "node:test";

import { ATTRIBUTE_TRANSLATIONS, TEXT_TRANSLATIONS } from "./french-dom.ts";
import { businessPhoneDisplay, businessPhoneLinks, businessPhoneWords, phoneSignInWords, showsPhoneSignIn } from "./business-phone.ts";

// Company phones for signed-in customers (docs/BUSINESS_NUMBERS.md): the number in US style, Call and WhatsApp.

test("a +1 number reads US style; any other as saved", () => {
  assert.equal(businessPhoneDisplay("+19146774969", "+19146774969"), "(914) 677-4969");
  assert.equal(businessPhoneDisplay("914-677-4969", "+19146774969"), "(914) 677-4969");
  assert.equal(businessPhoneDisplay("+224 620 00 00 00", "+224620000000"), "+224 620 00 00 00");
  assert.equal(businessPhoneDisplay("677-4969", ""), "677-4969");
  assert.equal(businessPhoneDisplay("", "+224620000000"), "+224620000000");
  assert.equal(businessPhoneDisplay(undefined, undefined), "");
});

test("Call always, WhatsApp only with the country code", () => {
  assert.deepEqual(businessPhoneLinks("(914) 677-4969", "+19146774969"), {
    display: "(914) 677-4969",
    callHref: "tel:+19146774969",
    whatsAppHref: "https://wa.me/19146774969",
  });
  // Saved without a country code: the server sends no +E.164, so no WhatsApp chat with a stranger abroad.
  assert.deepEqual(businessPhoneLinks("677-4969", ""), { display: "677-4969", callHref: "tel:6774969", whatsAppHref: null });
  // A guest gets neither field: nothing to show.
  assert.equal(businessPhoneLinks("", ""), null);
  assert.equal(businessPhoneLinks(undefined, undefined), null);
  assert.equal(businessPhoneLinks("call us", ""), null);
});

test("the buttons' words in both languages, with the company's name for screen readers", () => {
  assert.deepEqual(businessPhoneWords("Keren", "en"), { call: "Call", whatsApp: "WhatsApp", callLabel: "Call Keren", whatsAppLabel: "Message Keren on WhatsApp" });
  assert.deepEqual(businessPhoneWords("Keren", "fr"), { call: "Appeler", whatsApp: "WhatsApp", callLabel: "Appeler Keren", whatsAppLabel: "Écrire à Keren sur WhatsApp" });
  assert.equal(businessPhoneWords("", "fr").whatsAppLabel, "Écrire sur WhatsApp");
  // The dictionary agrees with the words written per language.
  assert.equal(TEXT_TRANSLATIONS.Call, businessPhoneWords("", "fr").call);
  assert.equal(TEXT_TRANSLATIONS.WhatsApp, "WhatsApp");
  assert.equal(ATTRIBUTE_TRANSLATIONS[businessPhoneWords("", "en").callLabel], businessPhoneWords("", "fr").callLabel);
  assert.equal(TEXT_TRANSLATIONS[businessPhoneWords("", "en").whatsAppLabel], businessPhoneWords("", "fr").whatsAppLabel);
});

test("a guest on the prices page is told to sign in, in both languages", () => {
  assert.deepEqual(phoneSignInWords("en"), { line: "Sign in to see their phone number", button: "Sign in" });
  assert.deepEqual(phoneSignInWords("fr"), { line: "Connectez-vous pour voir leur numéro", button: "Se connecter" });
  assert.equal(TEXT_TRANSLATIONS[phoneSignInWords("en").line], phoneSignInWords("fr").line);
});

test("only a guest sees the sign-in line, while the ask is open and a company is named", () => {
  const offers = [{ anonymous: false }];
  assert.equal(showsPhoneSignIn({ status: "open", phonesForAccount: false, offers }, false), true);
  // Signed in: the owner has the phones; another account has nothing to sign in to.
  assert.equal(showsPhoneSignIn({ status: "open", phonesForAccount: true, offers }, true), false);
  assert.equal(showsPhoneSignIn({ status: "open", phonesForAccount: false, offers }, true), false);
  assert.equal(showsPhoneSignIn({ status: "ended", phonesForAccount: false, offers }, false), false);
  assert.equal(showsPhoneSignIn({ status: "open", phonesForAccount: false, offers: [{ anonymous: true }] }, false), false);
  assert.equal(showsPhoneSignIn({ status: "open", offers: [] }, false), false);
});
