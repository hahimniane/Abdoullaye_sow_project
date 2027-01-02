// Calls through Laawol (docs/LAAWOL_CALLS.md): the words, links and small sums the call buttons, the calling screen
// and the business's Calls page use. Pure: no React, no Firebase, no Twilio, so `node --test` runs it as is.
//
// The customer's buttons carry the company's name or a typed number next to them, so (like
// lib/business-phone.ts) their words are written per language here and shown under `data-no-translate`;
// french-dom.ts lists the same words so the dictionary agrees (laawol-calls.test.ts checks it).

import { businessPhoneDisplay } from "./business-phone.ts";

export type Lang = "en" | "fr";

/** Where on the website the customer tapped (the callable's `source`). */
export type CallSource = "compare" | "offer" | "chosen" | "company";

/** What a contact tap was (`logBusinessContactTap`'s `kind`). */
export type ContactTapKind = "number" | "whatsapp" | "tel";

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const EN_WORDS = {
    callFree: "Call free in the app",
    callFreeSub: "You pay nothing.",
    otherWays: "Other ways",
    whatsApp: "WhatsApp",
    dial: "Dial",
    intlWarning: "Calls from outside the US cost money.",
    connecting: "Connecting…",
    ringing: "Ringing…",
    freeBadge: "Free call through Laawol",
    mute: "Mute",
    endCall: "End call",
    footer: "Uses your internet, like a WhatsApp call. Weak internet? You can send a WhatsApp instead.",
    micDenied: "Allow the microphone to call",
    couldNotConnect: "The call could not connect",
    tryAgain: "Try again",
    oneMinuteLeft: "1 minute left",
    callEnded: "Call ended",
    close: "Close",
    willCallBack: "They will call you back",
    weSentThem: "We sent them your name and number:",
    weSentThemNoNumber: "We sent them your name and number.",
    leaveVoice: "Leave a voice message",
    sendWhatsApp: "Send a WhatsApp",
    callAgain: "Call again",
    minutesUsed: "You used today's free minutes. Send a WhatsApp or call tomorrow.",
    signInToCall: "Sign in to call",
    signIn: "Sign in",
    // The voice message after a missed call (reuses the request voice recorder).
    stopRecording: "Stop",
    sendVoice: "Send",
    recordAgain: "Record again",
    sendingVoice: "Sending…",
    voiceSent: "Voice message sent",
    voiceFailed: "The voice message could not be sent. Try again.",
    // Staff calling a customer whose number is hidden (docs/CALL_CUSTOMER.md).
    callCustomer: "Call customer",
    customer: "Customer",
    callCustomerSub: "Through Laawol. The number stays hidden.",
    throughLaawolBadge: "Call through Laawol",
    sendMessage: "Send a message",
    customerCallsOff: "Calls are not available right now. Send a message instead.",
    internationalNumber: "Their number is outside the US. Send a message instead.",
    noCustomerPhone: "We don't have a number for this customer. Send a message instead.",
    requestClosed: "This request is closed.",
    customerMinutesUsed: "You used today's call minutes. Send a message or call tomorrow.",
};

export type CallWords = { readonly [K in keyof typeof EN_WORDS]: string };

const FR_WORDS: CallWords = {
    callFree: "Appel gratuit dans l'app",
    callFreeSub: "Vous ne payez rien.",
    otherWays: "Autres moyens",
    whatsApp: "WhatsApp",
    dial: "Composer",
    intlWarning: "Hors des États-Unis, l'appel est payant.",
    connecting: "Connexion…",
    ringing: "Ça sonne…",
    freeBadge: "Appel gratuit par Laawol",
    mute: "Muet",
    endCall: "Raccrocher",
    footer: "Utilise votre internet, comme un appel WhatsApp. Internet faible ? Envoyez plutôt un WhatsApp.",
    micDenied: "Autorisez le micro pour appeler",
    couldNotConnect: "L'appel n'a pas pu se connecter",
    tryAgain: "Réessayer",
    oneMinuteLeft: "Il reste 1 minute",
    callEnded: "Appel terminé",
    close: "Fermer",
    willCallBack: "Ils vont vous rappeler",
    weSentThem: "Nous leur avons envoyé votre nom et votre numéro :",
    weSentThemNoNumber: "Nous leur avons envoyé votre nom et votre numéro.",
    leaveVoice: "Laisser un message vocal",
    sendWhatsApp: "Envoyer un WhatsApp",
    callAgain: "Rappeler",
    minutesUsed: "Vous avez utilisé vos minutes gratuites du jour. Envoyez un WhatsApp ou appelez demain.",
    signInToCall: "Connectez-vous pour appeler",
    signIn: "Se connecter",
    stopRecording: "Arrêter",
    sendVoice: "Envoyer",
    recordAgain: "Enregistrer à nouveau",
    sendingVoice: "Envoi…",
    voiceSent: "Message vocal envoyé",
    voiceFailed: "Le message vocal n'a pas pu être envoyé. Réessayez.",
    callCustomer: "Appeler le client",
    customer: "Client",
    callCustomerSub: "Par Laawol. Le numéro reste caché.",
    throughLaawolBadge: "Appel par Laawol",
    sendMessage: "Envoyer un message",
    customerCallsOff: "Les appels ne sont pas disponibles pour le moment. Envoyez plutôt un message.",
    internationalNumber: "Son numéro est hors des États-Unis. Envoyez plutôt un message.",
    noCustomerPhone: "Nous n'avons pas de numéro pour ce client. Envoyez plutôt un message.",
    requestClosed: "Cette demande est fermée.",
    customerMinutesUsed: "Vous avez utilisé les minutes d'appel du jour. Envoyez un message ou appelez demain.",
};

export const CALL_WORDS: Readonly<Record<Lang, CallWords>> = { en: EN_WORDS, fr: FR_WORDS };

export function callWords(lang: Lang): CallWords {
  return lang === "fr" ? FR_WORDS : EN_WORDS;
}

/** "{Company} did not answer" with the company's own name. */
export function didNotAnswerText(company: string, lang: Lang): string {
  const name = String(company ?? "").trim();
  if (lang === "fr") return name ? `${name} n'a pas répondu` : "Pas de réponse";
  return name ? `${name} did not answer` : "No answer";
}

/** The calling screen's hint when staff call a customer: "Say: Hello, this is {company}." ("" without a name). */
export function sayHelloText(company: string, lang: Lang): string {
  const name = String(company ?? "").trim();
  if (!name) return "";
  return lang === "fr" ? `Dites : Bonjour, c'est ${name}.` : `Say: Hello, this is ${name}.`;
}

/** "Call ended · 03:12". */
export function callEndedText(seconds: number, lang: Lang): string {
  return `${callWords(lang).callEnded} · ${callTimerText(seconds)}`;
}

// ---------------------------------------------------------------------------
// WhatsApp, prefilled
// ---------------------------------------------------------------------------

// Countries said with "au" / "aux" in French; every other one takes "en" ("en Guinée", "en Sierra Leone").
const FR_AU = new Set([
  "Bénin", "Burkina Faso", "Burundi", "Cameroun", "Canada", "Cap-Vert", "Congo", "Gabon", "Ghana", "Kenya", "Libéria", "Liberia",
  "Mali", "Maroc", "Mexique", "Niger", "Nigeria", "Nigéria", "Portugal", "Royaume-Uni", "Rwanda", "Sénégal", "Soudan", "Tchad", "Togo",
  "Brésil", "Japon", "Pérou", "Venezuela", "Zimbabwe", "Mozambique", "Malawi", "Botswana", "Lesotho",
]);
const FR_AUX = new Set(["États-Unis", "Etats-Unis", "Émirats arabes unis", "Pays-Bas", "Comores", "Philippines", "Seychelles", "Maldives"]);

/** "en Guinée", "au Sénégal", "aux États-Unis". */
export function frenchToCountry(country: string): string {
  const name = String(country ?? "").trim();
  if (FR_AUX.has(name)) return `aux ${name}`;
  if (FR_AU.has(name)) return `au ${name}`;
  return `en ${name}`;
}

/** The text a WhatsApp chat opens with: "Hi, I found you on Laawol. I want to send a package to {country}." */
export function whatsAppPrefill(country: string, lang: Lang): string {
  const name = String(country ?? "").trim();
  if (lang === "fr") {
    return name ? `Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis ${frenchToCountry(name)}.` : "Bonjour, je vous ai trouvé sur Laawol.";
  }
  return name ? `Hi, I found you on Laawol. I want to send a package to ${name}.` : "Hi, I found you on Laawol.";
}

/** `https://wa.me/<digits>?text=…` for a +E.164 number, or null without one. */
export function whatsAppPrefillHref(phoneE164: unknown, country: string, lang: Lang): string | null {
  const e164 = String(phoneE164 ?? "").replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(e164)) return null;
  return `https://wa.me/${e164.slice(1)}?text=${encodeURIComponent(whatsAppPrefill(country, lang))}`;
}

/** `tel:+…` for the Dial button, or null. */
export function dialHref(phoneE164: unknown): string | null {
  const e164 = String(phoneE164 ?? "").replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(e164) ? `tel:${e164}` : null;
}

/** The company's number as people read it: US style for +1, otherwise as saved. */
export function theirNumberText(phone: unknown, phoneE164: unknown): string {
  return businessPhoneDisplay(phone, phoneE164);
}

/** The new call buttons show only with the switch on for this viewer and a full number to ring. */
export function showsLaawolCall(callsEnabled: boolean | undefined, phoneE164: unknown): boolean {
  return callsEnabled === true && dialHref(phoneE164) !== null;
}

/** Which company a call or contact tap is for: the caller's own ask, else the row's country (docs/LAAWOL_CALLS.md). */
export type CallTarget = { businessId: string; askToken?: string; countryId?: string; source: CallSource };

/**
 * The callables' data for one target. `countryId` (the row's destination id; the origin on a Guinea -> USA row)
 * lets a call made before any request ring the company's number for that country ("One number per country");
 * the server uses the ask's country first when there is one.
 */
export function callTargetPayload(target: CallTarget): Record<string, unknown> {
  const countryId = String(target.countryId ?? "").trim();
  return {
    businessId: target.businessId,
    source: target.source,
    ...(target.askToken ? { askToken: target.askToken } : {}),
    ...(countryId ? { countryId } : {}),
  };
}

/**
 * "Call Laawol" on a request Laawol handles (docs/LAAWOL_HANDLES.md §16): the same free call, rung to Laawol's
 * number by the server. `startLaawolCall`'s data for it.
 */
export function laawolLinePayload(askToken: string): Record<string, unknown> {
  return { target: "laawol", askToken: String(askToken ?? "").trim() };
}

/**
 * Whether "Call Laawol" is the free call in the app: calls on for this signed-in viewer, the ask's token, and a
 * Laawol number set. Otherwise the button stays the `tel:` link (or hidden without a number).
 */
export function showsLaawolLineCall(callsEnabled: boolean | undefined, askToken: unknown, callPhoneE164: unknown): boolean {
  return callsEnabled === true && String(askToken ?? "").trim() !== "" && dialHref(callPhoneE164) !== null;
}

/** The target a call button builds from its props: only the fields it has. */
export function callTargetOf(businessId: string, source: CallSource, askToken?: string, countryId?: string): CallTarget {
  const country = String(countryId ?? "").trim();
  return { businessId, source, ...(askToken ? { askToken } : {}), ...(country ? { countryId: country } : {}) };
}

// ---------------------------------------------------------------------------
// Timer, minutes, dates
// ---------------------------------------------------------------------------

/** "03:07": minutes and seconds, never translated. */
export function callTimerText(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Whether the "1 minute left" note shows: the last minute of a call that may last longer than one. */
export function oneMinuteLeft(seconds: number, maxSeconds: number): boolean {
  return maxSeconds > 60 && seconds >= maxSeconds - 60;
}

/** The pill on an answered call: "4 min" (a call under a minute still reads "1 min"). */
export function callMinutesText(seconds: number): string {
  const s = Math.max(0, Number(seconds) || 0);
  return `${Math.max(1, Math.ceil(s / 60))} min`;
}

function tidy(value: string): string {
  // Newer ICU puts a narrow no-break space before AM/PM.
  return value.replace(/[\u202f\u00a0]/g, " ");
}

/** "Dec 30, 2026 · 3:22 PM" in New York time ("30 déc. 2026 · 15:22" in French); "" for no time. */
export function callTimeText(ms: number, lang: Lang, zone = "America/New_York"): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const date = new Date(ms);
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const day = new Intl.DateTimeFormat(locale, { timeZone: zone, month: "short", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: lang !== "fr" }).format(date);
  return tidy(`${day} · ${time}`);
}

// ---------------------------------------------------------------------------
// Errors from startLaawolCall
// ---------------------------------------------------------------------------

export type CallErrorKey =
  | "minutes_used"
  | "calls_off"
  | "signin"
  | "failed"
  // Only from startCustomerCall (docs/CALL_CUSTOMER.md).
  | "request_closed"
  | "international_number"
  | "no_customer_phone";

const CUSTOMER_CALL_REASONS = ["request_closed", "international_number", "no_customer_phone"] as const;

/** A refusal from `startLaawolCall` / `startCustomerCall` as the screen it leads to. */
export function callErrorKey(error: unknown): CallErrorKey {
  const e = (error && typeof error === "object" ? error : {}) as { code?: unknown; message?: unknown; details?: unknown };
  const code = String(e.code ?? "").replace(/^functions\//, "");
  const details = e.details && typeof e.details === "object" ? JSON.stringify(e.details) : String(e.details ?? "");
  const said = `${String(e.message ?? "")} ${details}`;
  if (/minutes_used/.test(said) || code === "resource-exhausted") return "minutes_used";
  // Named before calls_off: they come as failed-precondition too.
  for (const reason of CUSTOMER_CALL_REASONS) if (said.includes(reason)) return reason;
  if (/calls_off/.test(said) || code === "failed-precondition") return "calls_off";
  if (code === "unauthenticated") return "signin";
  return "failed";
}

/**
 * What the calling screen says when staff cannot call a customer (docs/CALL_CUSTOMER.md, Errors), and whether
 * it offers Try again. Every one of them offers Send a message when the request has a Messages thread.
 */
export function customerCallErrorWords(key: CallErrorKey, lang: Lang): { text: string; retry: boolean } {
  const words = callWords(lang);
  switch (key) {
    case "calls_off": return { text: words.customerCallsOff, retry: false };
    case "international_number": return { text: words.internationalNumber, retry: false };
    case "no_customer_phone": return { text: words.noCustomerPhone, retry: false };
    case "request_closed": return { text: words.requestClosed, retry: false };
    case "minutes_used": return { text: words.customerMinutesUsed, retry: false };
    default: return { text: words.couldNotConnect, retry: true };
  }
}

// ---------------------------------------------------------------------------
// The customer's own number, half hidden
// ---------------------------------------------------------------------------

// Calling codes of the countries Laawol customers write from, longest first when matching.
const CALLING_CODES = ["1", "7", "20", "27", "30", "31", "32", "33", "34", "39", "41", "44", "49", "212", "213", "216", "220", "221", "222", "223", "224", "225", "226", "227", "228", "229", "231", "232", "233", "234", "235", "236", "237", "238", "240", "241", "242", "243", "244", "245", "250", "254", "255", "256", "260", "263", "351", "352", "971"];

function splitCallingCode(digits: string): [string, string] {
  for (const length of [3, 2, 1]) {
    const head = digits.slice(0, length);
    if (CALLING_CODES.includes(head) && digits.length - length >= 6) return [head, digits.slice(length)];
  }
  return [digits.slice(0, 3), digits.slice(3)];
}

function maskNational(national: string): string {
  if (national.length <= 3) return national;
  const masked = national[0] + "X".repeat(national.length - 3) + national.slice(-2);
  const groups = [masked.slice(0, 3)];
  for (let i = 3; i < masked.length; i += 2) groups.push(masked.slice(i, i + 2));
  if (groups.length > 1 && groups[groups.length - 1].length === 1) {
    const last = groups.pop() as string;
    groups[groups.length - 1] += last;
  }
  return groups.join(" ");
}

/**
 * The customer's number with only the first digit and the last two showing: "+224 6XX XX XX 12",
 * "+1 (9XX) XXX-XX12". Shown after a missed call so they know which number the company will ring.
 */
export function maskedPhone(phone: unknown): string {
  const raw = String(phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 6) return "";
  if (raw.startsWith("+")) {
    if (digits.length === 11 && digits.startsWith("1")) {
      const n = digits.slice(1);
      return `+1 (${n[0]}XX) XXX-XX${n.slice(-2)}`;
    }
    const [code, national] = splitCallingCode(digits);
    return `+${code} ${maskNational(national)}`;
  }
  if (digits.length === 10) return `(${digits[0]}XX) XXX-XX${digits.slice(-2)}`;
  return maskNational(digits);
}

/** "KE" for "Keren Shipping", "N" for "Nensona": the calling screen's tile. */
export function companyInitials(name: string): string {
  const words = String(name ?? "").trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length === 0) return "";
  const first = (w: string) => (w.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[1]);
}

/** The voice message's place in storage: `laawolCalls/{callId}/voice.{ext}` (ext from the recording's type). */
export function voiceMessagePath(callId: string, mimeType: string): string {
  const base = String(mimeType ?? "").split(";")[0].trim().toLowerCase();
  const ext = base === "audio/mp4" || base === "audio/aac" || base === "audio/x-m4a" ? "m4a" : base === "audio/ogg" ? "ogg" : base === "audio/mpeg" ? "mp3" : "webm";
  return `laawolCalls/${String(callId).trim()}/voice.${ext}`;
}

// ---------------------------------------------------------------------------
// Server answers, read defensively
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

export type StartCallAnswer = { callId: string; token: string; identity: string; maxSeconds: number };

/** `startLaawolCall`'s answer, or null when it is not one. */
export function readStartAnswer(value: unknown): StartCallAnswer | null {
  const v = row(value);
  const callId = str(v.callId, 128);
  const token = str(v.token, 8000);
  if (!callId || !token) return null;
  const max = num(v.maxSeconds);
  return { callId, token, identity: str(v.identity, 200), maxSeconds: max > 0 ? Math.floor(max) : 15 * 60 };
}

export type CallStatus = "starting" | "ringing" | "answered" | "missed" | "";

export type CallCheck = { status: CallStatus; seconds: number; businessName: string };

/** `getLaawolCall`'s answer. */
export function readCallCheck(value: unknown): CallCheck {
  const v = row(value);
  const status = str(v.status, 20);
  return {
    status: status === "starting" || status === "ringing" || status === "answered" || status === "missed" ? status : "",
    seconds: Math.max(0, Math.floor(num(v.seconds))),
    businessName: str(v.businessName, 120),
  };
}

export type LaawolCallRow = {
  callId: string;
  customerName: string;
  customerPhone: string;
  customerPhoneE164: string;
  customerCountry: string;
  status: "answered" | "missed" | "other";
  seconds: number;
  createdAtMs: number;
  voiceMessageUrl: string | null;
};

export type LaawolCallsPage = { calls: LaawolCallRow[]; cursor: string | null };

const e164Of = (value: unknown): string => {
  const compact = String(value ?? "").replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : "";
};

/** One page of `listLaawolCalls`. */
export function readCallsPage(value: unknown): LaawolCallsPage {
  const v = row(value);
  const calls = (Array.isArray(v.calls) ? v.calls : []).map((raw): LaawolCallRow | null => {
    const c = row(raw);
    const callId = str(c.callId, 128);
    if (!callId) return null;
    const status = str(c.status, 20);
    const url = str(c.voiceMessageUrl, 4000);
    return {
      callId,
      customerName: str(c.customerName, 120),
      customerPhone: str(c.customerPhone, 40),
      customerPhoneE164: e164Of(c.customerPhoneE164),
      customerCountry: str(c.customerCountry, 80),
      status: status === "answered" || status === "missed" ? status : "other",
      seconds: Math.max(0, Math.floor(num(c.seconds))),
      createdAtMs: num(c.createdAt),
      voiceMessageUrl: /^https:\/\//.test(url) ? url : null,
    };
  }).filter((c): c is LaawolCallRow => c !== null);
  const cursor = str(v.cursor ?? v.nextCursor, 400);
  return { calls, cursor: cursor || null };
}

/** A caller's number on the Calls page: US style for +1, otherwise as saved. */
export function callerPhoneText(call: Pick<LaawolCallRow, "customerPhone" | "customerPhoneE164">): string {
  return businessPhoneDisplay(call.customerPhone, call.customerPhoneE164);
}

/** Call back (`tel:`) and WhatsApp (`wa.me`) for a caller; WhatsApp needs the country code. */
export function callerLinks(call: Pick<LaawolCallRow, "customerPhone" | "customerPhoneE164">): { tel: string | null; whatsApp: string | null } {
  const e164 = call.customerPhoneE164;
  const digits = String(call.customerPhone ?? "").replace(/[^\d+]/g, "");
  return {
    tel: e164 ? `tel:${e164}` : digits.length >= 6 ? `tel:${digits}` : null,
    whatsApp: e164 ? `https://wa.me/${e164.slice(1)}` : null,
  };
}
