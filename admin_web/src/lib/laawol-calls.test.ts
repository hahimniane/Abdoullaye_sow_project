import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ATTRIBUTE_TRANSLATIONS, TEXT_TRANSLATIONS } from "./french-dom.ts";
import { phoneSignInWords } from "./business-phone.ts";
import {
  CALL_WORDS,
  callEndedText,
  callTargetOf,
  callTargetPayload,
  callErrorKey,
  callMinutesText,
  callTimeText,
  callTimerText,
  callerLinks,
  callerPhoneText,
  companyInitials,
  dialHref,
  didNotAnswerText,
  frenchToCountry,
  laawolLinePayload,
  maskedPhone,
  oneMinuteLeft,
  readCallCheck,
  readCallsPage,
  readStartAnswer,
  showsLaawolCall,
  showsLaawolLineCall,
  theirNumberText,
  voiceMessagePath,
  whatsAppPrefill,
  whatsAppPrefillHref,
} from "./laawol-calls.ts";

// Calls through Laawol (docs/LAAWOL_CALLS.md). Test numbers only: 555 numbers and made-up foreign ones.

test("the WhatsApp text names the country in both languages, or just says Laawol", () => {
  assert.equal(whatsAppPrefill("Guinea", "en"), "Hi, I found you on Laawol. I want to send a package to Guinea.");
  assert.equal(whatsAppPrefill("", "en"), "Hi, I found you on Laawol.");
  assert.equal(whatsAppPrefill("Guinée", "fr"), "Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis en Guinée.");
  assert.equal(whatsAppPrefill("Sénégal", "fr"), "Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis au Sénégal.");
  assert.equal(whatsAppPrefill("États-Unis", "fr"), "Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis aux États-Unis.");
  assert.equal(whatsAppPrefill("  ", "fr"), "Bonjour, je vous ai trouvé sur Laawol.");
  assert.equal(frenchToCountry("Sierra Leone"), "en Sierra Leone");
  assert.equal(frenchToCountry("Mali"), "au Mali");
});

test("WhatsApp and Dial links need a full +E.164 number", () => {
  assert.equal(
    whatsAppPrefillHref("+19145550101", "Guinea", "en"),
    `https://wa.me/19145550101?text=${encodeURIComponent("Hi, I found you on Laawol. I want to send a package to Guinea.")}`,
  );
  assert.equal(whatsAppPrefillHref("555-0101", "Guinea", "en"), null);
  assert.equal(whatsAppPrefillHref(undefined, "", "en"), null);
  assert.equal(dialHref("+1 (914) 555-0101"), "tel:+19145550101");
  assert.equal(dialHref(""), null);
  assert.equal(theirNumberText("914-555-0101", "+19145550101"), "(914) 555-0101");
});

test("the call buttons show only with the switch on for the viewer and a number to ring", () => {
  assert.equal(showsLaawolCall(true, "+19145550101"), true);
  assert.equal(showsLaawolCall(false, "+19145550101"), false);
  assert.equal(showsLaawolCall(undefined, "+19145550101"), false);
  assert.equal(showsLaawolCall(true, ""), false);
  assert.equal(showsLaawolCall(true, undefined), false);
});

test("the timer reads mm:ss and the last minute is flagged", () => {
  assert.equal(callTimerText(0), "00:00");
  assert.equal(callTimerText(7), "00:07");
  assert.equal(callTimerText(192), "03:12");
  assert.equal(callTimerText(900), "15:00");
  assert.equal(callTimerText(-3), "00:00");
  assert.equal(callTimerText(Number.NaN), "00:00");
  assert.equal(oneMinuteLeft(839, 900), false);
  assert.equal(oneMinuteLeft(840, 900), true);
  assert.equal(oneMinuteLeft(10, 60), false);
  assert.equal(callEndedText(192, "en"), "Call ended · 03:12");
  assert.equal(callEndedText(192, "fr"), "Appel terminé · 03:12");
});

test("minutes on the Calls page and the date in New York time, month first", () => {
  assert.equal(callMinutesText(240), "4 min");
  assert.equal(callMinutesText(241), "5 min");
  assert.equal(callMinutesText(20), "1 min");
  assert.equal(callMinutesText(0), "1 min");
  const ms = Date.UTC(2026, 11, 30, 20, 22); // 3:22 PM in New York
  assert.equal(callTimeText(ms, "en"), "Dec 30, 2026 · 3:22 PM");
  assert.equal(callTimeText(ms, "fr"), "30 déc. 2026 · 15:22");
  assert.equal(callTimeText(0, "en"), "");
});

test("startLaawolCall refusals lead to their screens", () => {
  assert.equal(callErrorKey({ code: "functions/resource-exhausted", message: "minutes_used" }), "minutes_used");
  assert.equal(callErrorKey({ code: "functions/internal", details: { reason: "minutes_used" } }), "minutes_used");
  assert.equal(callErrorKey({ code: "functions/failed-precondition", message: "calls_off" }), "calls_off");
  assert.equal(callErrorKey({ code: "functions/unauthenticated" }), "signin");
  assert.equal(callErrorKey({ code: "functions/not-found" }), "failed");
  assert.equal(callErrorKey(new Error("timeout")), "failed");
  assert.equal(callErrorKey(null), "failed");
});

test("the customer's own number is half hidden: first digit and last two", () => {
  assert.equal(maskedPhone("+224620000012"), "+224 6XX XX XX 12");
  assert.equal(maskedPhone("+19145550112"), "+1 (9XX) XXX-XX12");
  assert.equal(maskedPhone("+221771234512"), "+221 7XX XX XX 12");
  assert.equal(maskedPhone("9145550112"), "(9XX) XXX-XX12");
  assert.equal(maskedPhone(""), "");
  assert.equal(maskedPhone("12"), "");
  // Never more than the last two digits of the number show.
  assert.doesNotMatch(maskedPhone("+224620000099"), /0000/);
});

test("initials for the calling screen's tile", () => {
  assert.equal(companyInitials("Keren Shipping"), "KS");
  assert.equal(companyInitials("Nensona"), "N");
  assert.equal(companyInitials("  l&a  shipping llc"), "LS");
  assert.equal(companyInitials(""), "");
});

test("the voice message goes under the call in storage", () => {
  assert.equal(voiceMessagePath("call1", "audio/webm;codecs=opus"), "laawolCalls/call1/voice.webm");
  assert.equal(voiceMessagePath("call1", "audio/mp4"), "laawolCalls/call1/voice.m4a");
  assert.equal(voiceMessagePath("call1", "audio/ogg"), "laawolCalls/call1/voice.ogg");
  assert.equal(voiceMessagePath("call1", ""), "laawolCalls/call1/voice.webm");
});

test("server answers are read defensively", () => {
  assert.deepEqual(readStartAnswer({ callId: "c1", token: "t", identity: "c_u1", maxSeconds: 600 }), { callId: "c1", token: "t", identity: "c_u1", maxSeconds: 600 });
  assert.equal(readStartAnswer({ callId: "c1" }), null);
  assert.equal(readStartAnswer(null), null);
  assert.equal(readStartAnswer({ callId: "c1", token: "t" })?.maxSeconds, 900);
  assert.deepEqual(readCallCheck({ status: "answered", seconds: 61.7, businessName: "Keren" }), { status: "answered", seconds: 61, businessName: "Keren" });
  assert.deepEqual(readCallCheck({ status: "weird" }), { status: "", seconds: 0, businessName: "" });

  const page = readCallsPage({
    calls: [
      { callId: "a", customerName: "Aminata", customerPhone: "+1 914 555 0101", customerPhoneE164: "+19145550101", customerCountry: "Guinea", status: "answered", seconds: 240, createdAt: 1767126120000, voiceMessageUrl: null },
      { callId: "b", customerName: "Moussa", customerPhone: "620 00 00 12", customerPhoneE164: "", status: "missed", seconds: 0, createdAt: 1767126000000, voiceMessageUrl: "https://storage.example/v.webm" },
      { callId: "", customerName: "nobody" },
      { callId: "c", status: "starting", voiceMessageUrl: "javascript:alert(1)" },
    ],
    cursor: "next-1",
  });
  assert.deepEqual(page.calls.map((c) => [c.callId, c.status, c.voiceMessageUrl]), [["a", "answered", null], ["b", "missed", "https://storage.example/v.webm"], ["c", "other", null]]);
  assert.equal(page.cursor, "next-1");
  assert.equal(readCallsPage({ calls: [] }).cursor, null);
  assert.deepEqual(readCallsPage(undefined), { calls: [], cursor: null });

  assert.equal(callerPhoneText(page.calls[0]), "(914) 555-0101");
  assert.deepEqual(callerLinks(page.calls[0]), { tel: "tel:+19145550101", whatsApp: "https://wa.me/19145550101" });
  // Saved without a country code: Call back only.
  assert.deepEqual(callerLinks(page.calls[1]), { tel: "tel:620000012", whatsApp: null });
});

test("every word has its French, and the dictionary agrees with the words written per language", () => {
  const en = CALL_WORDS.en;
  const fr = CALL_WORDS.fr;
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  // The contract's own words (docs/LAAWOL_CALLS.md, Words).
  assert.equal(fr.callFree, "Appel gratuit dans l'app");
  assert.equal(fr.otherWays, "Autres moyens");
  assert.equal(fr.tryAgain, "Réessayer");
  assert.equal(fr.callAgain, "Rappeler");
  assert.equal(fr.signInToCall, "Connectez-vous pour appeler");
  // Written per language; the dictionary keeps its older wording for these elsewhere on the site.
  const ownWording = new Set(["whatsApp", "tryAgain", "signIn", "stopRecording", "sendVoice", "close", "connecting", "sendingVoice", "requestClosed"]);
  const disagree = (Object.keys(en) as (keyof typeof en)[])
    .filter((key) => !ownWording.has(key))
    .filter((key) => TEXT_TRANSLATIONS[en[key]] !== fr[key])
    .map((key) => `${key}: ${JSON.stringify(en[key])} -> ${JSON.stringify(TEXT_TRANSLATIONS[en[key]])}, want ${JSON.stringify(fr[key])}`);
  assert.deepEqual(disagree, []);
  assert.equal(TEXT_TRANSLATIONS[en.close], fr.close);
  assert.equal(TEXT_TRANSLATIONS[en.connecting], fr.connecting);
  assert.equal(TEXT_TRANSLATIONS[en.sendingVoice], fr.sendingVoice);
  assert.equal(didNotAnswerText("Keren", "en"), "Keren did not answer");
  assert.equal(didNotAnswerText("Keren", "fr"), "Keren n'a pas répondu");
  assert.equal(TEXT_TRANSLATIONS[didNotAnswerText("", "en")], didNotAnswerText("", "fr"));
  assert.equal(TEXT_TRANSLATIONS[whatsAppPrefill("", "en")], whatsAppPrefill("", "fr"));
});

test("a guest's sign-in line reads Sign in to call once calls are on", () => {
  assert.deepEqual(phoneSignInWords("en", true), { line: "Sign in to call", button: "Sign in" });
  assert.deepEqual(phoneSignInWords("fr", true), { line: "Connectez-vous pour appeler", button: "Se connecter" });
  assert.equal(phoneSignInWords("en").line, "Sign in to see their phone number");
  assert.equal(TEXT_TRANSLATIONS[phoneSignInWords("en", true).line], phoneSignInWords("fr", true).line);
});

test("the business's Calls page words are in the dictionary", () => {
  const page = [
    "Calls",
    "Customers who called you",
    "Missed",
    "Found you on Laawol",
    "Call back",
    "Voice message",
    "No calls yet. Customers can call you free through Laawol.",
    "Loading calls...",
    "Could not load calls.",
    "Try again",
    "Load more",
    "Loading...",
  ];
  assert.deepEqual(page.filter((text) => !(text in TEXT_TRANSLATIONS)), []);
  assert.equal(TEXT_TRANSLATIONS.Calls, "Appels");
  assert.equal(TEXT_TRANSLATIONS.Missed, "Manqué");
  assert.equal(TEXT_TRANSLATIONS["Call back"], "Rappeler");
  assert.equal(TEXT_TRANSLATIONS["Found you on Laawol"], "Vous a trouvé sur Laawol");
  assert.equal(ATTRIBUTE_TRANSLATIONS["Refresh calls"], "Actualiser les appels");
});

test("a call before any request carries the row's country, so it rings that country's number", () => {
  // Keren: Guinea rings Abdoulaye Sow's phone, Côte d'Ivoire Yao's (docs/LAAWOL_CALLS.md "One number per country").
  assert.deepEqual(callTargetPayload(callTargetOf("keren", "compare", undefined, "guinea")), { businessId: "keren", source: "compare", countryId: "guinea" });
  assert.deepEqual(callTargetPayload(callTargetOf("keren", "compare", "", "c-te-d-ivoire")), { businessId: "keren", source: "compare", countryId: "c-te-d-ivoire" });
  // No country known: the company's main phone, exactly as before.
  assert.deepEqual(callTargetPayload(callTargetOf("keren", "company")), { businessId: "keren", source: "company" });
  assert.deepEqual(callTargetPayload(callTargetOf("keren", "compare", undefined, "  ")), { businessId: "keren", source: "compare" });
  // With an ask the server uses the ask's country; the token is still sent.
  assert.deepEqual(callTargetPayload(callTargetOf("keren", "offer", "tok123")), { businessId: "keren", source: "offer", askToken: "tok123" });
  assert.deepEqual(callTargetPayload({ businessId: "keren", source: "compare", countryId: " guinea " }), { businessId: "keren", source: "compare", countryId: "guinea" });
});

test("French compare rows keep Appel gratuit dans l'app on one line; English rows are untouched (12/30)", () => {
  const buttons = readFileSync(new URL("../components/laawol-call-buttons.tsx", import.meta.url), "utf8");
  assert.match(buttons, /row && lang === "fr" \? " pkr-call-fit" : ""/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const rule = css.match(/\.pkr-call-row\.pkr-call-fit \.pkr-call-primary-words strong \{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /white-space: nowrap/);
  assert.match(rule, /clamp\(11\.5px, calc\(\(100cqi - 44px\) \/ 11\.8\), 15px\)/);
  assert.match(css, /\.pkr-call-row\.pkr-call-fit \{ container-type: inline-size; \}/);
  // The English row rule is the one it always was.
  assert.match(css, /\.pkr-call-row \.pkr-call-primary-words strong \{ font-size: 15px; \}/);
  assert.equal(CALL_WORDS.fr.callFree, "Appel gratuit dans l'app");
});

// "Call Laawol" on a request Laawol handles (docs/LAAWOL_HANDLES.md §16).
test("Call Laawol: the Laawol target, free in the app only with calls, a token and a number", () => {
  assert.deepEqual(laawolLinePayload(" tok_123 "), { target: "laawol", askToken: "tok_123" });
  assert.equal(showsLaawolLineCall(true, "tok", "+13475550100"), true);
  assert.equal(showsLaawolLineCall(false, "tok", "+13475550100"), false);
  assert.equal(showsLaawolLineCall(undefined, "tok", "+13475550100"), false);
  assert.equal(showsLaawolLineCall(true, "", "+13475550100"), false);
  assert.equal(showsLaawolLineCall(true, "tok", ""), false);
  assert.equal(showsLaawolLineCall(true, "tok", "12345"), false);
});

test("Call Laawol: the waiting screen opens the same calling screen, tel: only as the fallback", () => {
  const source = readFileSync(new URL("../components/handled-countdown.tsx", import.meta.url), "utf8");
  assert.match(source, /liveLaawolLineDeps\(askToken\)/);
  assert.match(source, /<LaawolCallOverlay /);
  assert.match(source, /inApp \? \(/);
  assert.match(source, /href=\{`tel:\$\{callPhoneE164\}`\}/);
  for (const page of ["../components/package-ask-page.tsx", "../components/package-request-form.tsx"]) {
    const text = readFileSync(new URL(page, import.meta.url), "utf8");
    const block = text.slice(text.indexOf("<HandledCountdown"), text.indexOf("/>", text.indexOf("<HandledCountdown")));
    assert.match(block, /askToken=/, page);
    assert.match(block, /callsEnabled=/, page);
  }
  const client = readFileSync(new URL("./laawol-calls-client.ts", import.meta.url), "utf8");
  assert.match(client, /"startLaawolCall", laawolLinePayload\(askToken\)/);
});
