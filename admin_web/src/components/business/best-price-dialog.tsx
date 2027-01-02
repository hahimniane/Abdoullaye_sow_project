"use client";

// "Send your best price" (docs/LAAWOL_HANDLES.md §1.3, §4.7): one answer per company on a request Laawol is
// collecting prices for. A card in Requests while it is open, and a sheet right after the price is sent. The
// company never sees another price. Words come from lib/laawol-handles.ts in both languages.

import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { X } from "lucide-react";

import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { answerByLine, bestPriceCheck, bestPricePayload, bestSentText, handledRefusalText, labelled, tooLowText, words, type BestPriceAsk } from "@/lib/laawol-handles";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { moneyText, requestFailure } from "@/lib/package-requests";

const CALL_TIMEOUT_MS = 30_000;

type Props = {
  businessId: string;
  requestId: string;
  code?: string;
  ask: BestPriceAsk;
  answerByMs: number;
  enabled: boolean;
  onSent: (message: string) => void;
};

export function BestPriceForm({ businessId, requestId, code = "", ask, answerByMs, enabled, onSent }: Props) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const w = words(lang);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"" | "lower" | "best">("");
  const [error, setError] = useState("");

  async function answer(kind: "lower" | "best") {
    let cents: number | undefined;
    if (kind === "lower") {
      const checked = bestPriceCheck(typed, ask, lang);
      if ("error" in checked) {
        setError(checked.error);
        return;
      }
      cents = checked.cents;
    }
    setBusy(kind);
    setError("");
    try {
      const result = await httpsCallable<Record<string, unknown>, { totalCents?: number }>(functions, "answerBetterPrice", { timeout: CALL_TIMEOUT_MS })(
        bestPricePayload(businessId, requestId, kind, cents),
      );
      const total = Number(result.data?.totalCents);
      onSent(bestSentText(Number.isInteger(total) && total > 0 ? total : cents ?? ask.fromCents, lang));
    } catch (err) {
      const failure = requestFailure(err);
      const floor = Number(failure.details.floorCents);
      // The sheet is data-no-translate: this feature's refusals carry their own French.
      setError(failure.reason === "best_price_too_low" ? tooLowText(Number.isInteger(floor) ? floor : ask.floorCents, lang) : handledRefusalText(failure.reason, lang) || (lang === "en" ? failure.message : words(lang).failed));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="lh-best">
      <strong data-no-translate>{w.bestTitle}</strong>
      <p className="lh-muted" data-no-translate>{w.bestLine}</p>
      <p data-no-translate>{[code, labelled(w.yourPrice, moneyText(ask.fromCents, lang), lang)].filter(Boolean).join(" · ")}</p>
      <label className="pkr-field">
        <span data-no-translate>{`${w.yourPrice} ($)`}</span>
        <input
          data-no-translate
          inputMode="decimal"
          onChange={(event) => {
            setTyped(event.target.value);
            // An old "too low" / "not lower" line goes as soon as the amount changes.
            setError("");
          }}
          value={typed}
        />
      </label>
      {error && <p className="customer-field-error" data-no-translate role="alert">{error}</p>}
      <button className="primary-button" data-loading={busy === "lower"} disabled={!enabled || busy !== ""} onClick={() => void answer("lower")} type="button">
        <span data-no-translate>{w.bestSend}</span>
      </button>
      <button className="secondary-button" data-loading={busy === "best"} disabled={!enabled || busy !== ""} onClick={() => void answer("best")} type="button">
        <span data-no-translate>{w.bestKeep}</span>
      </button>
      {answerByMs > 0 && <p className="lh-muted" data-no-translate>{answerByLine(answerByMs, lang)}</p>}
    </div>
  );
}

export function BestPriceDialog({ onClose, ...props }: Props & { onClose: () => void }) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  return (
    <div aria-modal="true" className="lst-modal-overlay" role="dialog" {...overlayDismiss(onClose)}>
      <div className="lst-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 440 }}>
        <header className="lst-modal-head">
          <strong data-no-translate>{props.code}</strong>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} style={{ minHeight: 44, minWidth: 44 }} type="button"><X aria-hidden="true" size={18} /></button>
        </header>
        <div className="lst-modal-body">
          <BestPriceForm {...props} />
        </div>
      </div>
    </div>
  );
}
