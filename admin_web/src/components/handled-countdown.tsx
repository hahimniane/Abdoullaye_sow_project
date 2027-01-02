"use client";

// The waiting screen of "Laawol gets my best price": a live h : min : s countdown, "By <time>", Call Laawol,
// WhatsApp and the request code. No prices, no company counts (docs/LAAWOL_HANDLES.md §1.6). One 1 s timer per
// mounted countdown, cleared on unmount and once the time is up.
//
// Call Laawol is the same free call in the app as calling a company (docs/LAAWOL_HANDLES.md §16): customers are
// often abroad, where a tel: call to Laawol's US number costs money. Without calls for this viewer (guest, switch
// off, calls_off from the server) it is today's tel: link.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MessageCircle, Phone, PhoneCall } from "lucide-react";

import { LaawolCallOverlay } from "@/components/laawol-call-overlay";
import { createCallController } from "@/lib/laawol-call-controller";
import { showsLaawolLineCall } from "@/lib/laawol-calls";
import { liveLaawolLineDeps } from "@/lib/laawol-calls-client";
import { countdownParts, deadlineLine, laawolWhatsAppUrl, words } from "@/lib/laawol-handles";
import type { PausedKind } from "@/lib/business-clock";
import type { Lang } from "@/lib/package-requests";

export function HandledCountdown({ deadlineMs, offsetMs = 0, extended = false, pausedKind = "", code = "", callPhoneE164 = "", whatsappE164 = "", askToken = "", callsEnabled = false, lang }: {
  deadlineMs: number;
  /** Server clock minus this device's clock. */
  offsetMs?: number;
  extended?: boolean;
  pausedKind?: PausedKind;
  code?: string;
  callPhoneE164?: string;
  whatsappE164?: string;
  /** The ask's link token: the free call is about this request. */
  askToken?: string;
  /** The server's `callsEnabled`: the switch is on and this viewer is signed in. */
  callsEnabled?: boolean;
  lang: Lang;
}) {
  const w = words(lang);
  const [callsOff, setCallsOff] = useState(false);
  const inApp = !callsOff && showsLaawolLineCall(callsEnabled, askToken, callPhoneE164);
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    if (!deadlineMs) return;
    const tick = () => {
      const next = Date.now() + offsetMs;
      setNow(next);
      if (next >= deadlineMs) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [deadlineMs, offsetMs]);

  const left = countdownParts(deadlineMs, now);
  const line = deadlineLine(pausedKind, deadlineMs, extended, lang);
  return (
    <div className="lh-wait" data-no-translate>
      {!deadlineMs || left.done ? (
        <p className="lh-coming" role="status">{w.coming}</p>
      ) : (
        <>
          <p className="lh-time-title">{w.timeLeft}</p>
          <div aria-label={`${w.timeLeft} ${left.hours}:${left.minutes}`} className="lh-boxes" role="timer">
            <span className="lh-box"><b>{left.hours}</b><small>{w.hours}</small></span>
            <span className="lh-box"><b>{left.minutes}</b><small>{w.minutes}</small></span>
            <span className="lh-box"><b>{left.seconds}</b><small>{w.seconds}</small></span>
          </div>
          {line && <p className={pausedKind && !extended ? "lh-paused" : "lh-by"}>{line}</p>}
        </>
      )}
      <div className="lh-contact">
        {inApp ? (
          <LaawolLineCall askToken={askToken} label={w.callLaawol} lang={lang} onCallsOff={() => setCallsOff(true)} whatsAppHref={laawolWhatsAppUrl(whatsappE164)} />
        ) : callPhoneE164 && (
          <a className="primary-button" href={`tel:${callPhoneE164}`}><Phone aria-hidden="true" size={18} /> {w.callLaawol}</a>
        )}
        <a className="secondary-button" href={laawolWhatsAppUrl(whatsappE164)} rel="noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={18} /> {w.whatsappLaawol}</a>
      </div>
      {code && <p className="lh-code">{w.code} <strong>{code}</strong></p>}
    </div>
  );
}

/** "Call Laawol" as the free call: the company-call engine and calling screen, titled Laawol. */
function LaawolLineCall({ askToken, label, lang, whatsAppHref, onCallsOff }: {
  askToken: string;
  label: string;
  lang: Lang;
  whatsAppHref: string;
  onCallsOff: () => void;
}) {
  const controller = useMemo(() => createCallController(liveLaawolLineDeps(askToken)), [askToken]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useEffect(() => () => controller.close(), [controller]);
  useEffect(() => {
    if (state.phase !== "calls_off") return;
    controller.close();
    onCallsOff();
  }, [controller, state.phase, onCallsOff]);
  return (
    <>
      <button className="primary-button" data-testid="handled-call-laawol" onClick={() => controller.call()} type="button">
        <PhoneCall aria-hidden="true" size={18} /> {label}
      </button>
      {state.phase !== "idle" && state.phase !== "calls_off" && (
        <LaawolCallOverlay businessName="Laawol" controller={controller} lang={lang} state={state} whatsAppHref={whatsAppHref} />
      )}
    </>
  );
}
