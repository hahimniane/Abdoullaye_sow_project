"use client";

import { storedPerKgText } from "@/lib/package-per-kg";
import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Mail, MapPin, MessageCircle, Plane, Store, Truck } from "lucide-react";

import { countryFlag } from "@/lib/calling-code-catalog";
import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { moneyText, requestContactSealed, requestFailure } from "@/lib/package-requests";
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

/** "Asked: mail it on" / "Asked: pick up in New York" (the receiver's answer on the form). */
function wishAskedText(wish: "pickup" | "mail", arrivalCity: string, l: "en" | "fr"): string {
  if (wish === "mail") return l === "fr" ? "Demande : envoi par la poste" : "Asked: mail it on";
  return l === "fr" ? `Demande : retrait à ${arrivalCity}` : `Asked: pick up in ${arrivalCity}`;
}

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
        {view.handover.mode === "undecided" && view.handoverWish === "mail" && <span className="status-pill" data-no-translate>{wishAskedText("mail", view.arrival.city, l)}</span>}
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
  // Undecided: start from what the receiver asked for on the form (staff may change it).
  const [draft, setDraft] = useState<HandoverDraft>(() => handoverDraftOf(view.handover, l, view.handoverWish));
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
  const saved = handoverDraftOf(view.handover, l);
  const changed = draft.mode !== saved.mode || (draft.mode === "mail" && draft.mailPrice !== saved.mailPrice);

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

  const city = view.arrival.city || "New York";
  const estimate = row.estimate && typeof row.estimate === "object" ? (row.estimate as Row) : null;
  const airCents = estimate && Number(estimate.totalCents) > 0 ? Number(estimate.totalCents) : 0;
  const payerName = view.payer === "receiver" ? view.receiverName : view.senderName;
  const routeLabel = routeText(view.originId, l, view.originName);
  return (
    <section aria-label="Air shipment" className="tus-staff">
      <header className="tus-staff-head">
        <span className="tus-route-pill">
          <span aria-hidden="true">{countryFlag(view.originId === "guinea" ? "GN" : "")}</span>
          <span data-no-translate>{routeLabel}</span>
          <span aria-hidden="true">{countryFlag("US")}</span>
          <Plane aria-hidden="true" size={16} />
        </span>
        <strong data-no-translate>{str(row.code, 20)}</strong>
      </header>
      <div className="tus-staff-cards">
        <div className="tus-staff-card">
          <small>Receiver</small>
          <strong data-no-translate>{view.receiverName}</strong>
          <span data-no-translate>{view.receiverAddress || livesInText(view.receiverCity, view.receiverState, l)}</span>
          {view.outsideArrivalState && view.arrival.city && (
            <span className="tus-staff-far"><MapPin aria-hidden="true" size={18} /><span data-no-translate>{livesFarText(view.arrival.city, l)}</span></span>
          )}
          {view.handoverWish && <span className="tus-staff-wish" data-no-translate>{wishAskedText(view.handoverWish, city, l)}</span>}
        </div>
        <div className="tus-staff-card">
          <small>Who pays?</small>
          <strong data-no-translate>{payerName}</strong>
          <span>{view.payer === "receiver" ? "Receiver in the USA" : "Sender in Guinea"}</span>
          <span className="tus-staff-price"><span>Air price</span><span aria-hidden="true"> · </span>{airCents ? <span className="tus-money" data-no-translate>{storedPerKgText(row, l) || moneyText(airCents, l)}</span> : <span>Price coming</span>}</span>
          {draft.mode === "mail" && <span data-no-translate>{l === "fr" ? "Le destinataire paie l’envoi." : "The receiver pays the mailing."}</span>}
        </div>
      </div>
      <h4 data-no-translate>{l === "fr" ? `Après l’arrivée à ${city}` : `After arrival in ${city}`}</h4>
      <div className="tus-staff-choices" role="radiogroup">
        <button aria-checked={draft.mode === "pickup"} className={`tus-staff-choice${draft.mode === "pickup" ? " active" : ""}`} disabled={!enabled || busy} onClick={() => setDraft({ mode: "pickup", mailPrice: "" })} role="radio" type="button">
          <Store aria-hidden="true" size={20} />
          <span data-no-translate>{pickupInText(city, l)}</span>
          <i aria-hidden="true" className="tus-staff-radio" />
        </button>
        <button aria-checked={draft.mode === "mail"} className={`tus-staff-choice${draft.mode === "mail" ? " active" : ""}`} disabled={!enabled || busy} onClick={() => setDraft((d) => ({ mode: "mail", mailPrice: d.mode === "mail" ? d.mailPrice : "" }))} role="radio" type="button">
          <Mail aria-hidden="true" size={20} />
          <span>Mail it on</span>
          <i aria-hidden="true" className="tus-staff-radio" />
        </button>
      </div>
      {draft.mode === "mail" && (
        <label className="lst-field">
          <span>Mailing price (USD)</span>
          <input disabled={!enabled || busy} inputMode="decimal" maxLength={10} onChange={(event) => setDraft((d) => ({ ...d, mailPrice: event.target.value }))} placeholder="0.00" value={draft.mailPrice} />
          <small>Mailing price (receiver pays)</small>
        </label>
      )}
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      {(changed || busy) && (
        <div className="tus-staff-actions">
          <button className="lst-add tus-staff-save" data-loading={busy} disabled={!enabled || busy || draft.mode === "undecided"} onClick={() => void save()} type="button">
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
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
