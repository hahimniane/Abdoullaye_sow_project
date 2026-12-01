import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { MessageSquare } from "lucide-react";

import { functions } from "@/lib/firebase";
import { TEXT_CONSENT_ERROR, TEXT_CONSENT_QUESTION, receiptErrorText, withoutTextAsk, type TextAsk } from "@/lib/package-receipt";

/** The customer's yes or no to texts, kept by the server for their number. */
export async function saveTextConsent(businessId: string, lineId: string, agreed: boolean): Promise<void> {
  await httpsCallable(functions, "updateContainerLine", { timeout: 30_000 })({ action: "text_consent", businessId, lineId, agreed });
}

/**
 * Right after a package is saved: the question staff read to a customer whose
 * answer Laawol does not have yet (docs/WHATSAPP_SMS_FALLBACK.md). The server
 * says when to ask (`textAsk`), so nothing shows while texting is off.
 */
export function TextConsentAsk({ asks, businessId, onChange, onFlash }: {
  asks: readonly TextAsk[];
  businessId: string;
  onChange: (asks: readonly TextAsk[]) => void;
  onFlash: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ask = asks[0];
  if (!ask) return null;

  async function answer(agreed: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await saveTextConsent(businessId, ask.lineId, agreed);
      onChange(withoutTextAsk(asks, ask));
      onFlash(agreed ? "Their yes is saved. They get a confirmation text." : "Saved. No text will be sent to this number.");
    } catch (failure) {
      setError(receiptErrorText(failure, TEXT_CONSENT_ERROR));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wpk-text-ask" role="region" aria-label="Texts from Laawol">
      <strong><MessageSquare size={14} aria-hidden="true" /> <span>Read this to the customer</span></strong>
      <p className="wpk-text-ask-who"><span data-no-translate>{ask.name || "—"}</span> · <span data-no-translate>{ask.phone}</span>{ask.trackingCode && <> · <code data-no-translate>{ask.trackingCode}</code></>}</p>
      <p>{TEXT_CONSENT_QUESTION}</p>
      {error && <p className="wpk-text-ask-error" role="alert">{error}</p>}
      <div className="wpk-text-ask-actions">
        <button className="lst-btn" disabled={busy} onClick={() => void answer(true)} type="button">{busy ? "Saving…" : "The customer said yes"}</button>
        <button className="lst-btn ghost" disabled={busy} onClick={() => void answer(false)} type="button">The customer said no</button>
        <button className="lst-btn ghost" disabled={busy} onClick={() => onChange(withoutTextAsk(asks, ask))} type="button">Ask later</button>
      </div>
    </div>
  );
}
