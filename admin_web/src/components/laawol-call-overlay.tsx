"use client";

// The calling screen of Calls through Laawol (docs/LAAWOL_CALLS.md): full screen, deep teal, the company's
// initials, the state (Connecting…, Ringing…, a timer), Mute and a red End call; then Call ended, or the
// No-answer screen with a voice message, a WhatsApp and Call again. Escape never hangs up.
//
// Staff calling a customer whose number is hidden (docs/CALL_CUSTOMER.md) use the same screen with their own
// title (the customer's name), badge, hint line and after-call screens (afterCall="customer": Send a message,
// Try again, the refusals in words).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Mic, MicOff, MessageCircle, PhoneCall, PhoneOff, RotateCcw, Square, X } from "lucide-react";

import { useVoiceRecorder } from "@/components/voice-recorder";
import type { CallController, CallState } from "@/lib/laawol-call-controller";
import { callEndedText, callTimerText, callWords, companyInitials, customerCallErrorWords, didNotAnswerText, maskedPhone, type Lang } from "@/lib/laawol-calls";
import { myPhoneNumber, sendLaawolCallVoice } from "@/lib/laawol-calls-client";
import { durationText } from "@/lib/whatsapp-conversations";

const LIVE = new Set(["connecting", "ringing", "in_call", "checking"]);
/** A voice message after a missed call: two minutes at most (the storage rule takes 5 MB). */
const VOICE_MAX_MS = 2 * 60 * 1000;
const VOICE_SEND_SAFETY_MS = 45_000;

export function LaawolCallOverlay({ businessName, controller, state, lang, whatsAppHref = null, onWhatsApp, title, badge, hint, afterCall = "company", onMessage = null }: {
  businessName: string;
  controller: CallController;
  state: CallState;
  lang: Lang;
  whatsAppHref?: string | null;
  onWhatsApp?: () => void;
  /** Who is being called (default: the company). */
  title?: string;
  /** The pill at the top (default "Free call through Laawol"). */
  badge?: string;
  /** The line under the buttons during the call (default: the internet footer; "" shows none). */
  hint?: string;
  /** The screens after the call: the customer's (voice message, WhatsApp) or staff calling a customer. */
  afterCall?: "company" | "customer";
  /** Staff calling a customer: opens the request's "Messages with the customer" (no button without one). */
  onMessage?: (() => void) | null;
}) {
  const words = callWords(lang);
  const name = title ?? businessName;
  const toCustomer = afterCall === "customer";
  const footer = hint ?? words.footer;
  const card = useRef<HTMLDivElement | null>(null);
  const live = LIVE.has(state.phase);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Tab stays inside; the page behind does not scroll; Escape closes only a screen after the call.
  useEffect(() => {
    if (!mounted) return undefined;
    const previous = document.body.style.overflow;
    // Focus goes back to the button that opened the screen when it closes.
    const opener = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!LIVE.has(controller.getState().phase)) controller.close();
        return;
      }
      if (event.key !== "Tab" || !card.current) return;
      const focusable = Array.from(card.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], audio[controls], [tabindex]:not([tabindex='-1'])"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !card.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !card.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
      if (opener && opener.isConnected) opener.focus();
    };
  }, [controller, mounted]);

  // Focus the screen's main button each time the screen changes.
  useEffect(() => {
    if (!mounted) return;
    const main = card.current?.querySelector<HTMLElement>("[data-call-focus]");
    (main ?? card.current)?.focus();
  }, [mounted, state.phase]);

  if (!mounted) return null;

  const status = state.phase === "connecting"
    ? words.connecting
    : state.phase === "ringing"
      ? words.ringing
      : state.phase === "in_call" || (state.phase === "checking" && state.seconds > 0)
        ? callTimerText(state.seconds)
        : state.phase === "checking"
          ? words.ringing
          : "";

  const whatsAppButton = whatsAppHref && (
    <a className="pkr-call-secondary pkr-call-wide" href={whatsAppHref} onClick={onWhatsApp} rel="noreferrer" target="_blank">
      <MessageCircle aria-hidden="true" size={20} /> <span>{words.sendWhatsApp}</span>
    </a>
  );
  const messageButton = onMessage && (
    <button className="pkr-call-secondary pkr-call-wide" onClick={() => { controller.close(); onMessage(); }} type="button">
      <MessageCircle aria-hidden="true" size={20} /> <span>{words.sendMessage}</span>
    </button>
  );
  // The other way to reach them when the call does not happen.
  const otherWay = toCustomer ? messageButton : whatsAppButton;
  const closeButton = (
    <button className="pkr-call-secondary pkr-call-wide" data-call-focus onClick={() => controller.close()} type="button">
      <span>{words.close}</span>
    </button>
  );
  // calls_off (the customer's buttons never open the screen for it) and the refusals of startCustomerCall.
  const refusal = toCustomer && (state.phase === "calls_off" || state.phase === "refused")
    ? customerCallErrorWords(state.phase === "calls_off" ? "calls_off" : state.reason ?? "failed", lang)
    : null;

  return createPortal(
    <div className="pkr-call-overlay" data-no-translate onClick={(event) => event.stopPropagation()}>
      <div aria-labelledby="pkr-call-company" aria-modal="true" className="pkr-call-screen" ref={card} role="dialog" tabIndex={-1}>
        {!live && (
          <button aria-label={words.close} className="pkr-call-close" onClick={() => controller.close()} type="button">
            <X aria-hidden="true" size={22} />
          </button>
        )}
        <span className="pkr-call-badge"><PhoneCall aria-hidden="true" size={14} /> {badge ?? words.freeBadge}</span>
        <span aria-hidden="true" className="pkr-call-tile">{companyInitials(name)}</span>
        <h2 className="pkr-call-company" id="pkr-call-company">
          {state.phase === "missed" ? didNotAnswerText(name, lang) : name}
        </h2>

        {live && (
          <>
            <p aria-live="polite" className="pkr-call-status">{status}</p>
            {state.oneMinuteLeft && state.phase === "in_call" && <p className="pkr-call-note" role="status">{words.oneMinuteLeft}</p>}
            <div className="pkr-call-controls">
              <button
                aria-pressed={state.muted}
                className={`pkr-call-round${state.muted ? " on" : ""}`}
                disabled={state.phase !== "in_call" && state.phase !== "ringing"}
                onClick={() => controller.toggleMute()}
                type="button"
              >
                {state.muted ? <MicOff aria-hidden="true" size={26} /> : <Mic aria-hidden="true" size={26} />}
                <span>{words.mute}</span>
              </button>
              <button
                className="pkr-call-round pkr-call-end"
                data-call-focus
                disabled={state.phase === "checking"}
                onClick={() => controller.hangUp()}
                type="button"
              >
                <PhoneOff aria-hidden="true" size={30} />
                <span>{words.endCall}</span>
              </button>
            </div>
            {footer && <p className="pkr-call-footer">{footer}</p>}
          </>
        )}

        {state.phase === "ended" && (
          <div className="pkr-call-result">
            <p className="pkr-call-status" role="status">{callEndedText(state.seconds, lang)}</p>
            <button className="pkr-call-primary pkr-call-wide" data-call-focus onClick={() => controller.close()} type="button">
              <strong>{words.close}</strong>
            </button>
          </div>
        )}

        {state.phase === "missed" && toCustomer && (
          <div className="pkr-call-result pkr-call-panel">
            {messageButton}
            <button className="pkr-call-primary pkr-call-wide" data-call-focus onClick={() => controller.call()} type="button">
              <RotateCcw aria-hidden="true" size={20} /> <strong>{words.tryAgain}</strong>
            </button>
            {closeButton}
          </div>
        )}

        {state.phase === "missed" && !toCustomer && (
          <div className="pkr-call-result pkr-call-panel">
            <p className="pkr-call-back" role="status">
              <CheckCircle2 aria-hidden="true" size={28} />
              <strong>{words.willCallBack}</strong>
            </p>
            <SentNumberLine lang={lang} />
            <VoiceMessage callId={state.callId} lang={lang} />
            {whatsAppButton}
            <button className="pkr-call-secondary pkr-call-wide" onClick={() => controller.call()} type="button">
              <RotateCcw aria-hidden="true" size={20} /> <span>{words.callAgain}</span>
            </button>
          </div>
        )}

        {state.phase === "mic_denied" && (
          <div className="pkr-call-result pkr-call-panel">
            <p className="pkr-call-problem" role="alert">{words.micDenied}</p>
            {otherWay}
            <button className="pkr-call-primary pkr-call-wide" data-call-focus onClick={() => controller.call()} type="button">
              <strong>{words.tryAgain}</strong>
            </button>
          </div>
        )}

        {(state.phase === "failed" || state.phase === "signin") && (
          <div className="pkr-call-result pkr-call-panel">
            <p className="pkr-call-problem" role="alert">{words.couldNotConnect}</p>
            {otherWay}
            <button className="pkr-call-primary pkr-call-wide" data-call-focus onClick={() => controller.call()} type="button">
              <strong>{words.tryAgain}</strong>
            </button>
          </div>
        )}

        {state.phase === "minutes_used" && (
          <div className="pkr-call-result pkr-call-panel">
            <p className="pkr-call-problem" role="alert">{toCustomer ? words.customerMinutesUsed : words.minutesUsed}</p>
            {otherWay}
            {closeButton}
          </div>
        )}

        {refusal && (
          <div className="pkr-call-result pkr-call-panel">
            <p className="pkr-call-problem" role="alert">{refusal.text}</p>
            {messageButton}
            {closeButton}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function SentNumberLine({ lang }: { lang: Lang }) {
  const words = callWords(lang);
  const masked = maskedPhone(myPhoneNumber());
  if (!masked) return <p className="pkr-call-sent">{words.weSentThemNoNumber}</p>;
  return <p className="pkr-call-sent">{words.weSentThem} <strong>{masked}</strong></p>;
}

/** "Leave a voice message": the request voice recorder, uploaded to the call, then `attachLaawolCallVoice`. */
function VoiceMessage({ callId, lang }: { callId: string; lang: Lang }) {
  const words = callWords(lang);
  const recorder = useVoiceRecorder(VOICE_MAX_MS);
  const [sending, setSending] = useState<"" | "sending" | "sent" | "failed">("");

  if (!recorder.supported || !callId) return null;
  if (sending === "sent") {
    return <p className="pkr-call-back small" role="status"><CheckCircle2 aria-hidden="true" size={20} /> <span>{words.voiceSent}</span></p>;
  }

  async function send() {
    if (!recorder.recording || sending === "sending") return;
    setSending("sending");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        sendLaawolCallVoice(callId, recorder.recording.file),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), VOICE_SEND_SAFETY_MS); }),
      ]);
      setSending("sent");
    } catch {
      setSending("failed");
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (recorder.state === "recording") {
    return (
      <div className="pkr-call-voice">
        <span className="pkr-call-voice-time"><span aria-hidden="true" className="pkr-call-rec-dot" /> {durationText(recorder.elapsed)}</span>
        <button className="pkr-call-primary pkr-call-wide" data-call-focus onClick={recorder.stop} type="button">
          <Square aria-hidden="true" size={18} /> <strong>{words.stopRecording}</strong>
        </button>
      </div>
    );
  }

  if (recorder.state === "ready" && recorder.recording) {
    return (
      <div className="pkr-call-voice">
        <audio className="pkr-call-audio" controls src={recorder.recording.url} />
        {sending === "failed" && <p className="pkr-call-problem small" role="alert">{words.voiceFailed}</p>}
        <button className="pkr-call-primary pkr-call-wide" data-call-focus disabled={sending === "sending"} onClick={() => void send()} type="button">
          <strong>{sending === "sending" ? words.sendingVoice : words.sendVoice}</strong>
        </button>
        <button className="pkr-call-secondary pkr-call-wide" disabled={sending === "sending"} onClick={() => { setSending(""); recorder.discard(); }} type="button">
          <RotateCcw aria-hidden="true" size={18} /> <span>{words.recordAgain}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pkr-call-voice">
      {recorder.blocked && <p className="pkr-call-problem small" role="alert">{words.micDenied}</p>}
      <button className="pkr-call-primary pkr-call-wide" data-call-focus disabled={recorder.state === "starting"} onClick={() => void recorder.start()} type="button">
        <Mic aria-hidden="true" size={20} /> <strong>{words.leaveVoice}</strong>
      </button>
    </div>
  );
}
