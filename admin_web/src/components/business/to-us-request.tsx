"use client";

import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { MapPin, MessageCircle, Plane, Truck } from "lucide-react";

import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { requestContactSealed, requestFailure } from "@/lib/package-requests";
import {
  TO_US_SETTINGS_MESSAGES,
  dropoffShareText,
  handoverDraftOf,
  handoverPayload,
  handoverSavedText,
  livesFarText,
  livesInText,
  paysText,
  pickupInText,
  routeText,
  startedByText,
  tellWhereText,
  toUsRequestOf,
  whatsAppShareLink,
  type HandoverDraft,
  type ToUsRequestView,
} from "@/lib/to-us-route";

type Row = Record<string, unknown>;

const lang = (): "en" | "fr" => (currentLanguage() === "fr" ? "fr" : "en");
const str = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * A Guinea -> USA request's own lines on a console card (docs/GUINEA_TO_USA.md §9.3): the route badge, who started
 * it, who pays, where the receiver lives (and far from the arrival city), and the hand-over once decided. Nothing
 * for any other request. No buttons: it sits inside the clickable card.
 */
export function ToUsCardLines({ row }: { row: Row }) {
  const view = toUsRequestOf(row);
  if (!view) return null;
  const l = lang();
  const saved = handoverSavedText(view.handover, view.arrival.city, l);
  return (
    <span className="pkq-to-us">
      <span className="pkq-badges">
        <span className="status-pill to-us"><Plane aria-hidden="true" size={12} /> <span data-no-translate>{routeText(view.originId, l, view.originName)}</span></span>
        {view.outsideArrivalState && view.arrival.city && <span className="status-pill warn" data-no-translate>{livesFarText(view.arrival.city, l)}</span>}
      </span>
      <small data-no-translate>{`${startedByText(view.startedBy, l)} · ${paysText(view.payer, l)}`}</small>
      {view.receiverCity && <small data-no-translate>{livesInText(view.receiverCity, view.receiverState, l)}</small>}
      {saved && (
        <small className="pkq-when">
          {view.handover.mode === "mail" ? <Truck aria-hidden="true" size={13} /> : <MapPin aria-hidden="true" size={13} />}
          <span data-no-translate>{saved}</span>
        </small>
      )}
    </span>
  );
}

/**
 * Staff decide how this package reaches its receiver: picked up in the arrival city, or mailed on (the receiver pays
 * the mailing; the price is optional). With the drop-off message switched off, staff share the drop-off address with
 * the sender on their own WhatsApp (free: a wa.me link).
 */
export function ToUsHandoverBlock({ businessId, row, enabled, onFlash }: { businessId: string; row: Row; enabled: boolean; onFlash: (message: string) => void }) {
  const view = toUsRequestOf(row);
  if (!view) return null;
  return <HandoverEditor businessId={businessId} enabled={enabled} key={`${str(row.id)}-${view.handover.atMs}`} onFlash={onFlash} row={row} view={view} />;
}

function HandoverEditor({ businessId, row, view, enabled, onFlash }: { businessId: string; row: Row; view: ToUsRequestView; enabled: boolean; onFlash: (message: string) => void }) {
  const l = lang();
  const [draft, setDraft] = useState<HandoverDraft>(() => handoverDraftOf(view.handover, l));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = str(row.id, 128);
  const sender = row.sender && typeof row.sender === "object" ? (row.sender as Row) : {};
  const senderName = str(sender.name, 80);
  // A number still hidden (a Laawol-found request not accepted yet) is never put in a link.
  const senderPhone = requestContactSealed(row) ? "" : str(sender.phoneE164, 40);
  const share = view.dropoffStatus === "switched_off" && view.dropoff.address
    ? whatsAppShareLink(senderPhone, dropoffShareText({ office: view.dropoff.label, address: view.dropoff.address, originCity: "", code: str(row.code, 20) }, l))
    : "";
  const changed = draft.mode !== view.handover.mode || (draft.mode === "mail" && draft.mailPrice !== handoverDraftOf(view.handover, l).mailPrice);

  async function save() {
    const { payload, error: problem } = handoverPayload(businessId, requestId, draft);
    if (!payload) {
      setError(TO_US_SETTINGS_MESSAGES[problem] ?? problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await httpsCallable(functions, "setPackageRequestSettings")(payload);
      onFlash(l === "fr" ? "Enregistré" : "Saved");
    } catch (err) {
      const failure = requestFailure(err);
      setError(TO_US_SETTINGS_MESSAGES[failure.reason] ?? failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="How the receiver gets it" className="pkq-to-us-handover">
      <h4>How the receiver gets it</h4>
      <div className="pkq-to-us-choices" role="group">
        <button aria-pressed={draft.mode === "pickup"} className={`pkq-to-us-choice ${draft.mode === "pickup" ? "active" : ""}`} disabled={!enabled || busy} onClick={() => setDraft({ mode: "pickup", mailPrice: "" })} type="button">
          <MapPin aria-hidden="true" size={20} />
          <span data-no-translate>{pickupInText(view.arrival.city || "New York", l)}</span>
        </button>
        <button aria-pressed={draft.mode === "mail"} className={`pkq-to-us-choice ${draft.mode === "mail" ? "active" : ""}`} disabled={!enabled || busy} onClick={() => setDraft((d) => ({ mode: "mail", mailPrice: d.mode === "mail" ? d.mailPrice : "" }))} type="button">
          <Truck aria-hidden="true" size={20} />
          <span>Mail it on</span>
        </button>
      </div>
      {draft.mode === "mail" && (
        <label className="lst-field">
          <span>Mailing price (receiver pays)</span>
          <input disabled={!enabled || busy} inputMode="decimal" maxLength={10} onChange={(event) => setDraft((d) => ({ ...d, mailPrice: event.target.value }))} placeholder="0.00" value={draft.mailPrice} />
        </label>
      )}
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      {(changed || busy) && (
        <button className="lst-btn" disabled={!enabled || busy || draft.mode === "undecided"} onClick={() => void save()} type="button">
          {busy ? "Saving..." : "Save"}
        </button>
      )}
      {share && (
        <div className="pkq-to-us-share">
          <strong data-no-translate>{tellWhereText(senderName || (l === "fr" ? "l’expéditeur" : "the sender"), l)}</strong>
          <a className="lst-btn" href={share} rel="noopener noreferrer" target="_blank">
            <MessageCircle aria-hidden="true" size={16} /> Share on WhatsApp
          </a>
        </div>
      )}
    </section>
  );
}
