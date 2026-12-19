"use client";

import { MapPin, MessageCircle, Plane, Truck, Wallet } from "lucide-react";

import type { Lang } from "@/lib/package-requests";
import {
  arrivesInLine,
  customerPayerText,
  dropoffShareText,
  farNote,
  handoverLine,
  livesFar,
  routeText,
  whatsAppShareLink,
  type ToUsPublicView,
} from "@/lib/to-us-route";

/**
 * The customer's page for a Guinea -> USA request (docs/GUINEA_TO_USA.md §9.5): the route, where it arrives, who
 * pays, how the receiver gets it once the business decided, and, for family in the USA who started it, a free
 * WhatsApp share of the drop-off address for the person in Guinea. Never Pay now (the business is paid directly).
 */
export function ToUsEstimateBlock({ view, lang, open, code }: { view: ToUsPublicView; lang: Lang; open: boolean; code: string }) {
  const handover = handoverLine(view, lang);
  const far = view.handover.mode === "undecided" && livesFar(view.receiverState, view.arrival);
  const share = view.startedBy === "receiver" && open && !view.dropoffMessageSent && view.dropoff.address
    ? whatsAppShareLink("", dropoffShareText({ office: view.dropoff.label, address: view.dropoff.address, originCity: "", code }, lang))
    : "";
  return (
    <div className="pkr-to-us">
      <p className="pkr-route-badge"><Plane aria-hidden="true" size={16} /><span data-no-translate>{routeText(view.originId, lang, view.originName)}</span></p>
      {view.arrival.city && (
        <p className="pkr-review-mode"><Plane aria-hidden="true" size={18} /><strong data-no-translate>{arrivesInLine(view.arrival.city, lang)}</strong></p>
      )}
      <p className="pkr-review-mode"><Wallet aria-hidden="true" size={18} /><span data-no-translate>{customerPayerText(view.payer, view.originId, lang)}</span></p>
      {handover && (
        <p className="pkr-review-mode">
          {view.handover.mode === "mail" ? <Truck aria-hidden="true" size={18} /> : <MapPin aria-hidden="true" size={18} />}
          <strong data-no-translate>{handover}</strong>
        </p>
      )}
      {far && view.arrival.city && <p className="pkr-hint" data-no-translate>{farNote(view.arrival.city, lang, view.startedBy)}</p>}
      {share && (
        <a className="primary-button pkr-whatsapp-share" href={share} rel="noopener noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={18} /> Send the address on WhatsApp
        </a>
      )}
      <p className="pkr-hint">You pay the business, not Laawol.</p>
    </div>
  );
}
