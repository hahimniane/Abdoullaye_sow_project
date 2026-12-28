"use client";

// The conversation on one request (docs/REQUEST_VOICE.md): bubbles, a slim
// composer (text box + microphone), and the "Talk with {business}" button
// that opens it for the customer. The pure decisions live in
// lib/request-messages.ts; the recorder and player are shared
// (components/voice-recorder.tsx).

import { useCallback, useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { MessageCircle, Mic, RefreshCw, Send, Square } from "lucide-react";

import { VoicePlayer, fileToBase64, useVoiceRecorder } from "@/components/voice-recorder";
import { PageVideo } from "@/components/page-video";
import { functions } from "@/lib/firebase";
import { linkNotWorkingWhatsAppHref } from "@/lib/link-not-working";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import {
  REFRESH_MS,
  TEXT_MAX,
  VOICE_MAX_MS,
  bubblesFor,
  closedText,
  errorWords,
  lengthText,
  onlyYouText,
  readConversation,
  readMessages,
  reasonOf,
  talkWithText,
  typeMessageText,
  textPayload,
  textProblem,
  voicePayload,
  voiceProblem,
  type Bubble,
  type ConversationState,
  type Lang,
  type MessageSummary,
  type Viewer,
} from "@/lib/request-messages";

const CALL_TIMEOUT_MS = 20_000;

async function callMessages<T>(data: Record<string, unknown>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      httpsCallable<Record<string, unknown>, T>(functions, "requestMessages")(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "functions/deadline-exceeded" })), CALL_TIMEOUT_MS);
      }),
    ]);
    return response.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type ConversationProps = {
  viewer: Viewer;
  /** The other side's name: the business (customer view) or shown in the notes. */
  businessName: string;
  /** Who and what: `requestId`, plus `token` / `askId` / `businessId` as the screen has them. */
  base: Record<string, unknown>;
  lang: Lang;
  /** Customer only: the phone number stays hidden until a business is chosen. */
  hidePhone?: boolean;
  /** Customer only: the business they chose instead (for the closed note). */
  chosenBusiness?: string;
  /** Called after the list loads (the unread dot on the screen behind can clear). */
  onRead?: () => void;
  onSent?: () => void;
};

function Composer({ viewer, base, lang, onSent, onClosed }: { viewer: Viewer; base: Record<string, unknown>; lang: Lang; onSent: () => void; onClosed: () => void }) {
  const recorder = useVoiceRecorder(VOICE_MAX_MS);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sendingRef = useRef(false);
  const big = viewer === "customer";

  const fail = useCallback((reason: string) => {
    if (reason === "message_closed") onClosed();
    setError(errorWords(reason));
  }, [onClosed]);

  async function sendText() {
    const problem = textProblem(text);
    if (problem) {
      setError(errorWords(problem));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callMessages(textPayload(base, text));
      setText("");
      onSent();
    } catch (err) {
      fail(reasonOf(err));
    } finally {
      setBusy(false);
    }
  }

  // Letting go of the microphone sends what was recorded.
  const { recording, discard } = recorder;
  useEffect(() => {
    if (!recording || sendingRef.current) return;
    sendingRef.current = true;
    const problem = voiceProblem(recording.durationMs, recording.file.size);
    if (problem) {
      setError(errorWords(problem));
      discard();
      sendingRef.current = false;
      return;
    }
    setBusy(true);
    setError("");
    fileToBase64(recording.file)
      .then((audio) => callMessages(voicePayload(base, audio, recording.file.type || "audio/webm", recording.durationMs)))
      .then(() => onSent())
      .catch((err) => fail(reasonOf(err)))
      .finally(() => {
        setBusy(false);
        discard();
        sendingRef.current = false;
      });
    // Runs once per finished recording.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const recording_ = recorder.state === "recording";
  const micSize = big ? 64 : 48;
  const showSend = !recording_ && text.trim() !== "";

  return (
    <div className="rvm-composer">
      <div className="rvm-row">
        {recording_ ? (
          <div className="rvm-field rvm-live" role="status">
            <span aria-hidden="true" className="rvm-dot" />
            <span className="rvm-timer" data-no-translate>{lengthText(recorder.elapsed)}</span>
            <button className="rvm-cancel" onClick={recorder.cancel} type="button">Cancel</button>
          </div>
        ) : (
          <textarea
            aria-label={typeMessageText(lang)}
            className="rvm-field rvm-text"
            disabled={busy}
            maxLength={TEXT_MAX}
            onChange={(event) => setText(event.target.value)}
            placeholder={typeMessageText(lang)}
            rows={1}
            value={text}
          />
        )}
        {showSend ? (
          <button aria-label="Send" className="rvm-mic send" disabled={busy} onClick={() => void sendText()} style={{ width: micSize, height: micSize }} type="button">
            {busy ? <RefreshCw aria-hidden="true" className="spin" size={22} /> : <Send aria-hidden="true" size={22} />}
          </button>
        ) : recorder.supported ? (
          <button
            aria-label={recording_ ? "Stop and send" : "Record a voice message"}
            className={`rvm-mic ${recording_ ? "live" : ""}`}
            disabled={busy || recorder.state === "starting"}
            onClick={() => (recording_ ? recorder.stop() : void recorder.start())}
            style={{ width: micSize, height: micSize }}
            type="button"
          >
            {busy ? <RefreshCw aria-hidden="true" className="spin" size={22} /> : recording_ ? <Square aria-hidden="true" size={20} /> : <Mic aria-hidden="true" size={24} />}
          </button>
        ) : null}
      </div>
      {recording_ && <small className="rvm-hint">Click to send · up to 5:00</small>}
      {recorder.blocked && !recording_ && <small className="rvm-error" role="alert">{errorWords("mic_blocked")}</small>}
      {error && <small className="rvm-error" role="alert">{error}</small>}
    </div>
  );
}


function BubbleList({ bubbles }: { bubbles: Bubble[] }) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const count = bubbles.length;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count]);
  return (
    <div className="rvm-list" role="log" aria-live="polite">
      {bubbles.length === 0 && <p className="rvm-empty">No messages yet.</p>}
      {bubbles.map((bubble) => (
        <div className={`rvm-bubble ${bubble.side}`} key={bubble.id}>
          {bubble.sentBy && <small className="rvm-by" data-no-translate>{bubble.sentBy}</small>}
          {bubble.kind === "text" && <p className="rvm-text-body" data-no-translate>{bubble.text}</p>}
          {bubble.voice?.state === "ready" && (
            <VoicePlayer audioUrl={bubble.voice.audioUrl} durationMs={bubble.voice.durationMs} label="Play voice message" lengthText={bubble.voice.lengthText} />
          )}
          {bubble.voice?.state === "expired" && <p className="rvm-expired">Voice message (expired)</p>}
          {bubble.voice?.state === "missing" && <p className="rvm-expired">Voice message</p>}
          <small className="rvm-when" data-no-translate>{bubble.when}</small>
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}

/** The conversation itself: loads, refreshes every 15 s while mounted, shows bubbles and the composer. */
export function RequestConversation({ viewer, businessName, base, lang, hidePhone = false, chosenBusiness = "", onRead, onSent }: ConversationProps) {
  const [state, setState] = useState<ConversationState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const baseKey = JSON.stringify(base);

  const load = useCallback(async () => {
    try {
      const result = await callMessages<unknown>({ ...JSON.parse(baseKey), action: "list" });
      setState(readConversation(result));
      setLoadError(false);
      onRead?.();
    } catch {
      setLoadError(true);
    }
    // onRead is a notification, not an input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey, viewer]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!state) {
    return loadError ? (
      <p className="rvm-note" role="alert">
        {errorWords("network")} <button className="rvm-link" onClick={() => void load()} type="button">Retry</button>
      </p>
    ) : (
      <p className="rvm-note" role="status"><RefreshCw aria-hidden="true" className="spin" size={14} /> Loading…</p>
    );
  }

  const bubbles = bubblesFor(state.messages, viewer, lang);
  const closed = !state.open || !state.canSend;
  const closedNote = closedText(state.closedReason, chosenBusiness, lang);

  return (
    <div className="rvm">
      {viewer === "customer" && <p className="rvm-note" data-no-translate>{onlyYouText(businessName, hidePhone, lang)}</p>}
      <BubbleList bubbles={bubbles} />
      {viewer === "admin" ? null : closed ? (
        <div className="rvm-closed" role="status">
          {closedNote ? (
            <p data-no-translate>{closedNote}</p>
          ) : (
            <>
              <p>This conversation is closed. A problem?</p>
              {viewer === "customer" && (
                <a className="secondary-button" href={linkNotWorkingWhatsAppHref()} rel="noreferrer" style={{ minHeight: 44 }} target="_blank">Contact Laawol Support</a>
              )}
            </>
          )}
        </div>
      ) : (
        <Composer
          base={base}
          lang={lang}
          onClosed={() => setState((old) => (old ? { ...old, open: false, canSend: false } : old))}
          onSent={() => {
            void load();
            onSent?.();
          }}
          viewer={viewer}
        />
      )}
    </div>
  );
}

/** "Talk with {business}" with an unread dot; opens the conversation in a sheet. */
export function TalkButton({ businessName, summary, base, lang, hidePhone = false, chosenBusiness = "", disabled = false }: {
  businessName: string;
  summary: MessageSummary;
  base: Record<string, unknown>;
  lang: Lang;
  hidePhone?: boolean;
  chosenBusiness?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(false);
  const unread = summary.unreadForCustomer > 0 && !read;
  const label = talkWithText(businessName, lang);
  return (
    <div className="rvm-talk">
      <button className="secondary-button pkr-big rvm-talk-btn" disabled={disabled} onClick={() => setOpen(true)} style={{ minHeight: 44 }} type="button">
        <MessageCircle aria-hidden="true" size={16} /> <span data-no-translate>{label}</span>
        {unread && <><span aria-hidden="true" className="rvm-unread" /><span className="rvm-sr">New message</span></>}
      </button>
      {open && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" aria-label={label} {...overlayDismiss(() => setOpen(false))}>
          <div className="lst-modal rvm-sheet" onClick={(event) => event.stopPropagation()}>
            <header className="rvm-sheet-head">
              <h3 data-no-translate>{label}</h3>
              <PageVideo pageId="messages" />
              <button className="secondary-button" onClick={() => setOpen(false)} style={{ minHeight: 44 }} type="button">Close</button>
            </header>
            <RequestConversation base={base} businessName={businessName} chosenBusiness={chosenBusiness} hidePhone={hidePhone} lang={lang} onRead={() => setRead(true)} viewer="customer" />
          </div>
        </div>
      )}
    </div>
  );
}

/** "Messages with the customer" on the business's request (board 37). */
export function BusinessMessagesBlock({ businessId, requestId, lang }: { businessId: string; requestId: string; lang: Lang }) {
  return (
    <section className="rvm-block" aria-label="Messages with the customer">
      <h4>Messages with the customer</h4>
      <RequestConversation base={{ requestId, businessId }} businessName="" lang={lang} viewer="business" />
    </section>
  );
}

type AdminConversation = {
  businessId: string;
  businessName: string;
  chosen: boolean;
  closedReason: string;
  count: number;
  messages: unknown;
};

/** Laawol super admin (board 40): every business's conversation on a request, read and listen only. */
export function AdminConversations({ requestId, askId = "", lang }: { requestId: string; askId?: string; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AdminConversation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const result = await callMessages<{ conversations?: AdminConversation[] }>({ action: "adminList", requestId, ...(askId ? { askId } : {}) });
      setRows(Array.isArray(result.conversations) ? result.conversations : []);
    } catch {
      setFailed(true);
    }
  }, [requestId, askId]);
  return (
    <div className="rvm-admin">
      <button className="lst-btn ghost" onClick={() => { setOpen(!open); if (!open) void load(); }} style={{ minHeight: 44 }} type="button">
        <MessageCircle aria-hidden="true" size={14} /> Conversations
      </button>
      {open && (
        <div className="rvm-block">
          {failed && <p className="rvm-note" role="alert">{errorWords("network")} <button className="rvm-link" onClick={() => void load()} type="button">Retry</button></p>}
          {!rows && !failed && <p className="rvm-note" role="status">Loading…</p>}
          {rows && rows.length === 0 && <p className="rvm-note">No conversations yet.</p>}
          {rows?.map((row) => (
            <div key={row.businessId}>
              <h4><span data-no-translate>{row.businessName || row.businessId}</span>{row.chosen && <span> · Chosen</span>}</h4>
              <BubbleList bubbles={bubblesFor(readMessages(row.messages), "admin", lang)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
