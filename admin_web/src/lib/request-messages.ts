/**
 * Voice and typed messages on a request (docs/REQUEST_VOICE.md): the pure
 * decisions behind the conversation screens - what a bubble shows, the US
 * date, the unread summary, and the words for each refusal the
 * `requestMessages` callable can give. No Firebase, no React.
 *
 * Typed phone numbers are allowed at any time (owner 2026-12-18), so nothing
 * here checks for them.
 */

export type Lang = "en" | "fr";
export type Viewer = "customer" | "business" | "admin";

type Row = Record<string, unknown>;
const asRow = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 1000): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** The limits the server enforces, mirrored for instant feedback. */
export const TEXT_MAX = 1000;
export const VOICE_MIN_MS = 1000;
export const VOICE_MAX_MS = 5 * 60 * 1000;
export const VOICE_MAX_BYTES = 10 * 1024 * 1024;
/** While a conversation is open on screen it refreshes this often. */
export const REFRESH_MS = 15_000;

export type RequestMessage = {
  id: string;
  from: "customer" | "business";
  byName: string;
  kind: "voice" | "text";
  text: string;
  durationMs: number;
  audioUrl: string;
  expired: boolean;
  createdAtMs: number;
};

/** The messages off a `list` answer: unknown shapes are dropped, oldest first. */
export function readMessages(value: unknown): RequestMessage[] {
  if (!Array.isArray(value)) return [];
  const out: RequestMessage[] = [];
  for (const raw of value) {
    const m = asRow(raw);
    const id = str(m.id, 120);
    const kind = m.kind === "voice" ? "voice" : m.kind === "text" ? "text" : null;
    if (!id || !kind) continue;
    out.push({
      id,
      from: m.from === "business" ? "business" : "customer",
      byName: str(m.byName, 80),
      kind,
      text: kind === "text" ? str(m.text, TEXT_MAX) : "",
      durationMs: num(m.durationMs),
      audioUrl: str(m.audioUrl, 4000),
      expired: m.expired === true,
      createdAtMs: num(m.createdAtMs),
    });
  }
  return out.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
}

export type ConversationState = {
  messages: RequestMessage[];
  open: boolean;
  closedReason: "" | "chosen_other" | "done";
  canSend: boolean;
};

export function readConversation(value: unknown): ConversationState {
  const v = asRow(value);
  const reason = v.closedReason === "chosen_other" || v.closedReason === "done" ? v.closedReason : "";
  const open = v.open !== false && reason === "";
  return { messages: readMessages(v.messages), open, closedReason: reason, canSend: open && v.canSend !== false };
}

/** The summary on a request doc / view: count, last message, unread for each side. */
export type MessageSummary = {
  count: number;
  lastAtMs: number;
  lastFrom: "" | "customer" | "business";
  unreadForBusiness: number;
  unreadForCustomer: number;
  /** `messagesOpen` / `messagesClosedReason` off the view; an older server sends neither (open). */
  open: boolean;
  closedReason: "" | "chosen_other" | "done";
};

export function readMessageSummary(value: unknown): MessageSummary {
  const v = asRow(value);
  const s = asRow(v.messages);
  const reason = v.messagesClosedReason === "chosen_other" || v.messagesClosedReason === "done" ? v.messagesClosedReason : "";
  return {
    count: Math.max(0, Math.floor(num(s.count))),
    lastAtMs: num(s.lastAtMs),
    lastFrom: s.lastFrom === "customer" || s.lastFrom === "business" ? s.lastFrom : "",
    unreadForBusiness: Math.max(0, Math.floor(num(s.unreadForBusiness))),
    unreadForCustomer: Math.max(0, Math.floor(num(s.unreadForCustomer))),
    open: v.messagesOpen !== false && reason === "",
    closedReason: reason,
  };
}

/** A customer message the business has not opened yet: the request is waiting for the business. */
export function hasUnreadForBusiness(row: unknown): boolean {
  return readMessageSummary(row).unreadForBusiness > 0;
}

// ---------------------------------------------------------------------------
// Dates: US style, month first, 12-hour ("12/18, 3:05 PM").
// ---------------------------------------------------------------------------

export function usDateTime(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const hours24 = d.getHours();
  const hours = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${d.getMonth() + 1}/${d.getDate()}, ${hours}:${String(d.getMinutes()).padStart(2, "0")} ${hours24 < 12 ? "AM" : "PM"}`;
}

/** "0:42" - a duration, never translated. */
export function lengthText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Bubbles.
// ---------------------------------------------------------------------------

export type Bubble = {
  id: string;
  /** Mine on the right, theirs on the left. */
  side: "left" | "right";
  from: "customer" | "business";
  kind: "voice" | "text";
  text: string;
  /** "Sent by Fatou" for a business bubble seen by the business or Laawol; "" otherwise. */
  sentBy: string;
  when: string;
  voice: { state: "ready" | "expired" | "missing"; lengthText: string; audioUrl: string; durationMs: number } | null;
};

/** What one message looks like to the person reading (`viewer`). Laawol reads only: customer on the left, business on the right. */
export function bubbleView(message: RequestMessage, viewer: Viewer, lang: Lang): Bubble {
  const mine = viewer === "admin" ? message.from === "business" : message.from === viewer;
  const showName = message.from === "business" && viewer !== "customer" && message.byName !== "";
  return {
    id: message.id,
    side: mine ? "right" : "left",
    from: message.from,
    kind: message.kind,
    text: message.text,
    sentBy: showName ? sentByText(message.byName, lang) : "",
    when: usDateTime(message.createdAtMs),
    voice:
      message.kind === "voice"
        ? {
            state: message.expired ? "expired" : message.audioUrl ? "ready" : "missing",
            lengthText: lengthText(message.durationMs),
            audioUrl: message.audioUrl,
            durationMs: message.durationMs,
          }
        : null,
  };
}

export function bubblesFor(messages: readonly RequestMessage[], viewer: Viewer, lang: Lang): Bubble[] {
  return messages.map((message) => bubbleView(message, viewer, lang));
}

// ---------------------------------------------------------------------------
// Words. Fixed sentences are English here and translated by french-dom.ts;
// the ones that carry a business or staff name are written per language.
// ---------------------------------------------------------------------------

/** While the name is hidden the pages pass "A company"; "Parler avec Une entreprise" is not French. */
export function talkWithText(business: string, lang: Lang): string {
  const hidden = business === "A company" || business === "Une entreprise";
  if (lang === "fr") return `Parler avec ${hidden ? "l’entreprise" : business}`;
  return `Talk with ${hidden ? "the company" : business}`;
}

const TYPE_MESSAGE: Record<Lang, string> = { en: "Type a message", fr: "Tapez un message" };

/** The text box's placeholder: the page translator skips text boxes. */
export function typeMessageText(lang: Lang): string {
  return TYPE_MESSAGE[lang] ?? TYPE_MESSAGE.en;
}

export function sentByText(name: string, lang: Lang): string {
  return lang === "fr" ? `Envoyé par ${name}` : `Sent by ${name}`;
}

export function onlyYouText(business: string, hidePhone: boolean, lang: Lang): string {
  if (lang === "fr") {
    const base = `Seuls vous et ${business} voyez ceci.`;
    return hidePhone ? `${base} Votre numéro reste caché jusqu’à ce que vous choisissiez une entreprise.` : base;
  }
  const base = `Only you and ${business} see this.`;
  return hidePhone ? `${base} Your phone number stays hidden until you choose a business.` : base;
}

/** The read-only notice: chose another business, or finished. */
export function closedText(reason: "" | "chosen_other" | "done", chosenBusiness: string, lang: Lang): string {
  if (reason === "chosen_other" && chosenBusiness) {
    return lang === "fr"
      ? `Vous avez choisi ${chosenBusiness}. Cette conversation est fermée. Vous pouvez toujours la lire.`
      : `You chose ${chosenBusiness}. This conversation is closed. You can still read it.`;
  }
  return "";
}

/** English words for each refusal (translated by french-dom.ts). */
export const MESSAGE_ERROR_WORDS: Record<string, string> = {
  message_closed: "This conversation is closed.",
  message_too_long: "That message is too long. Keep it under 1,000 letters.",
  message_empty: "Type a message first.",
  voice_too_long: "That voice message is too long. The most is 5 minutes.",
  voice_too_short: "That voice message is too short. Talk for at least 1 second.",
  message_not_allowed: "You cannot send messages here.",
  mic_blocked: "Allow the microphone to send a voice message.",
  rate_limited: "Too many messages. Wait a little and try again.",
  network: "We could not send that. Check your connection and try again.",
};

/** The words for a failure reason; unknown reasons get the connection words. */
export function errorWords(reason: string): string {
  return MESSAGE_ERROR_WORDS[reason] ?? MESSAGE_ERROR_WORDS.network;
}

/** The refusal reason off a callable error (`details.reason`, else its code). */
export function reasonOf(error: unknown): string {
  const e = asRow(error);
  const details = asRow(e.details);
  const reason = str(details.reason, 60);
  if (reason) return reason;
  const code = str(e.code, 60);
  return code.endsWith("resource-exhausted") ? "rate_limited" : "network";
}

/** Instant feedback before sending a typed message: the reason, or "" when fine. */
export function textProblem(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "message_empty";
  if (trimmed.length > TEXT_MAX) return "message_too_long";
  return "";
}

/** Instant feedback for a recording: the reason, or "". */
export function voiceProblem(durationMs: number, sizeBytes: number): string {
  if (durationMs < VOICE_MIN_MS) return "voice_too_short";
  if (durationMs > VOICE_MAX_MS || sizeBytes > VOICE_MAX_BYTES) return "voice_too_long";
  return "";
}

/** The `send` payload for a typed message. */
export function textPayload(base: Row, text: string): Row {
  return { ...base, action: "send", kind: "text", text: text.trim() };
}

/** The `send` payload for a recording (audio already base64). */
export function voicePayload(base: Row, audioBase64: string, mime: string, durationMs: number): Row {
  return { ...base, action: "send", kind: "voice", audioBase64, mime, durationMs: Math.round(durationMs) };
}

/** The line a waiting request shows when the customer wrote to the business. */
export const NEW_MESSAGE_LINE = "New message from the customer";
