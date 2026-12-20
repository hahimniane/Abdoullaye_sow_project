"use client";

import { useState } from "react";
import { CheckCircle2, Clock3, Tag } from "lucide-react";

import {
  LATE_TEXT,
  answerText,
  askOnceText,
  askReading,
  customerBargainView,
  noTriesText,
  theirPriceText,
  tooLowText,
  triesLeftText,
  youAskedText,
  type AskFailure,
  type BargainInfo,
} from "@/lib/package-bargain";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { REQUEST_ERROR_MESSAGES, type Lang } from "@/lib/package-requests";

/**
 * "Ask for a better price" under one price (docs/ASK_DISCOUNT.md section 6):
 * the button, then "You asked for $900. Waiting for the business.", then the
 * answer. `onAsk` sends the callable and returns "" or the words of a refusal.
 */
export function BargainBlock({
  info,
  totalCents,
  businessName,
  lang,
  disabled = false,
  onAsk,
}: {
  info: BargainInfo | undefined;
  totalCents: number;
  businessName: string;
  lang: Lang;
  disabled?: boolean;
  onAsk: (cents: number) => Promise<AskFailure | null>;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [triesLeft, setTriesLeft] = useState<number | null>(null);
  const [noTries, setNoTries] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!info) return null;
  const view = customerBargainView(info);
  if (view === "none") return null;

  if (view === "waiting" && info.bargain) {
    return (
      <p className="pkr-banner" data-no-translate role="status"><Clock3 aria-hidden="true" size={18} /> <span>{youAskedText(info.bargain.askedCents, lang)}</span></p>
    );
  }
  if (view === "answered" && info.bargain) {
    return (
      <p className="pkr-banner ok" data-no-translate role="status"><CheckCircle2 aria-hidden="true" size={18} /> <span>{answerText(info.bargain, lang)}</span></p>
    );
  }
  if (view === "late") return <p className="pkr-hint" role="status">{LATE_TEXT}</p>;
  if (view === "tries" || noTries) {
    return <p className="pkr-hint" data-no-translate role="status">{noTriesText(businessName, totalCents, lang)}</p>;
  }

  async function send() {
    const reading = askReading(typed, totalCents);
    if (reading.cents === null) {
      setError(REQUEST_ERROR_MESSAGES[reading.problem] ?? "");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const failure = await onAsk(reading.cents);
      if (!failure) {
        setOpen(false);
      } else if (failure.reason === "bargain_no_tries" || (failure.reason === "bargain_too_low" && failure.triesLeft === 0)) {
        setNoTries(true);
        setOpen(false);
      } else if (failure.reason === "bargain_too_low") {
        // The sheet stays open so they can type again.
        setTriesLeft(failure.triesLeft);
        setError(tooLowText(businessName, lang));
      } else {
        setTriesLeft(null);
        setError(failure.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pkr-bargain">
      <button className="secondary-button pkr-big" disabled={disabled} onClick={() => { setOpen(true); setTyped(""); setError(""); setTriesLeft(null); }} style={{ minHeight: 44 }} type="button">
        <Tag aria-hidden="true" size={16} /> Ask for a better price
      </button>
      {open && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" aria-label="Ask for a better price" {...overlayDismiss(() => { if (!busy) setOpen(false); })}>
          <div className="lst-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 420, padding: 16 }}>
            <h3>Ask for a better price</h3>
            <label className="pkr-field">
              <span>What price would work for you?</span>
              <input
                autoFocus
                inputMode="decimal"
                onChange={(event) => setTyped(event.target.value)}
                                style={{ fontSize: 18, minHeight: 44 }}
                value={typed}
              />
            </label>
            <p className="pkr-hint" data-no-translate>{theirPriceText(totalCents, lang)}</p>
            {error && <p className="customer-field-error" data-no-translate={triesLeft !== null ? true : undefined} role="alert">{error}</p>}
            {triesLeft !== null && triesLeft > 0 && <p className="pkr-hint" data-no-translate role="status">{triesLeftText(triesLeft, lang)}</p>}
            <p className="pkr-hint" data-no-translate>{askOnceText(businessName, lang)}</p>
            <div className="pkr-actions" style={{ marginTop: 12 }}>
              <button className="secondary-button" disabled={busy} onClick={() => setOpen(false)} style={{ minHeight: 44 }} type="button">Not now</button>
              <button className="primary-button" data-loading={busy} disabled={busy} onClick={() => void send()} style={{ minHeight: 44 }} type="button">
                {busy ? "Sending..." : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
