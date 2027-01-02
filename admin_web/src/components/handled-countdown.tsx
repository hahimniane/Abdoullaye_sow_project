"use client";

// The waiting screen of "Laawol gets my best price": a live h : min : s countdown, "By <time>", Call Laawol,
// WhatsApp and the request code. No prices, no company counts (docs/LAAWOL_HANDLES.md §1.6). One 1 s timer per
// mounted countdown, cleared on unmount and once the time is up.

import { useEffect, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";

import { byText, countdownParts, laawolWhatsAppUrl, laterText, pausedLine, words } from "@/lib/laawol-handles";
import type { PausedKind } from "@/lib/business-clock";
import type { Lang } from "@/lib/package-requests";

export function HandledCountdown({ deadlineMs, offsetMs = 0, extended = false, pausedKind = "", code = "", callPhoneE164 = "", whatsappE164 = "", lang }: {
  deadlineMs: number;
  /** Server clock minus this device's clock. */
  offsetMs?: number;
  extended?: boolean;
  pausedKind?: PausedKind;
  code?: string;
  callPhoneE164?: string;
  whatsappE164?: string;
  lang: Lang;
}) {
  const w = words(lang);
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
  const line = pausedLine(pausedKind, deadlineMs, lang);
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
          <p className="lh-by">{extended ? laterText(deadlineMs, lang) : byText(deadlineMs, lang)}</p>
          {line && <p className="lh-paused">{line}</p>}
        </>
      )}
      <div className="lh-contact">
        {callPhoneE164 && (
          <a className="primary-button" href={`tel:${callPhoneE164}`}><Phone aria-hidden="true" size={18} /> {w.callLaawol}</a>
        )}
        <a className="secondary-button" href={laawolWhatsAppUrl(whatsappE164)} rel="noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={18} /> {w.whatsappLaawol}</a>
      </div>
      {code && <p className="lh-code">{w.code} <strong>{code}</strong></p>}
    </div>
  );
}
