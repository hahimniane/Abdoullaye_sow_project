"use client";

import { ToUsOfficeCard } from "@/components/to-us-office-card";
import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Check, Mail, MapPin, MessageCircle, Plane, Store } from "lucide-react";

import { countryFlag } from "@/lib/calling-code-catalog";
import { functions } from "@/lib/firebase";
import { parseGuestTrackingResponse, type GuestTrackingPhoto } from "@/lib/guest-tracking";
import type { Lang } from "@/lib/package-requests";
import {
  arrivesSentence,
  dropoffShareText,
  mailingPayerText,
  stageOf,
  toUsTimeline,
  whatsAppShareLink,
  whereToBringText,
  type ToUsPublicView,
  type ToUsStage,
} from "@/lib/to-us-route";

const ORIGIN_FLAGS: Record<string, string> = { guinea: "GN" };
const TRACK_TIMEOUT_MS = 10_000;

/**
 * The package's stage and drop-off photos, from the public tracking lookup of its code (the same call /t/ makes).
 * Photos come back only for a signed-in sender or receiver. Never blocks the page: no answer = the request's own state.
 */
function useTracking(trackingCode: string): { stage: ToUsStage; photos: GuestTrackingPhoto[] } {
  const [state, setState] = useState<{ stage: ToUsStage; photos: GuestTrackingPhoto[] }>({ stage: "", photos: [] });
  useEffect(() => {
    if (!trackingCode) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      active = false;
    }, TRACK_TIMEOUT_MS);
    httpsCallable(functions, "lookupGuestTracking")({ identifier: trackingCode })
      .then((response) => {
        if (!active) return;
        const parsed = parseGuestTrackingResponse(response.data);
        if (!parsed.found) return;
        setState({ stage: stageOf(parsed.record.stage), photos: (parsed.record.photos ?? []).filter((photo) => photo.kind === "dropoff") });
      })
      .catch(() => {
        // The timeline stays on what the request itself says.
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [trackingCode]);
  return state;
}

/**
 * The customer's page for a Guinea -> USA request (docs/GUINEA_TO_USA.md §9.5, redesigned 2026-12-19): flags, plane
 * and the business; a timeline from "Request sent" to "Picked up in New York" (or "Mailed to you" and the city); the
 * drop-off photos under "Brought to the office"; then where it arrives, who pays (and who pays the mailing) and the
 * air price. For family in the USA who started it, a free WhatsApp share of the drop-off address. Never Pay now.
 */
export function ToUsEstimateBlock({ view, lang, open, code, businessName, received, trackingCode, payerName, priceText }: {
  view: ToUsPublicView;
  lang: Lang;
  open: boolean;
  code: string;
  businessName: string;
  received: boolean;
  trackingCode: string;
  payerName: string;
  /** The air price once the business sent it ("" = still coming). */
  priceText: string;
}) {
  const tracking = useTracking(received ? trackingCode : "");
  // The start country's city (ORIGINS on the server): Guinea -> Conakry.
  const originCity = view.originId === "guinea" ? "Conakry" : "";
  const steps = toUsTimeline(view, { received, stage: tracking.stage, originCity }, lang);
  const mail = view.handover.mode === "mail" || (view.handover.mode === "undecided" && view.handoverWish === "mail");
  const share = view.startedBy === "receiver" && open && !view.dropoffMessageSent && view.dropoff.address
    ? whatsAppShareLink("", dropoffShareText({ office: view.dropoff.label, address: view.dropoff.address, originCity: "", code }, lang))
    : "";
  return (
    <div className="tus-track">
      <div className="tus-card tus-track-card">
        <div className="tus-track-head">
          <span aria-hidden="true" className="tus-flag tus-flag-md">{countryFlag(ORIGIN_FLAGS[view.originId] || "GN")}</span>
          <Plane aria-hidden="true" className="tus-track-plane" size={20} />
          <span aria-hidden="true" className="tus-flag tus-flag-md">{countryFlag("US")}</span>
          <strong data-no-translate>{businessName}</strong>
        </div>
        <ol className="tus-timeline">
          {steps.map((step) => (
            <li className={`${step.done ? "done" : ""}${step.current ? " current" : ""}`} key={step.id}>
              <span aria-hidden="true" className="tus-dot">
                {step.done ? <Check size={18} strokeWidth={3} /> : step.id === "office" ? <Store size={18} /> : step.id === "plane" ? <Plane size={18} /> : step.id === "arrived" ? <MapPin size={18} /> : mail ? <Mail size={18} /> : <Store size={18} />}
              </span>
              <div>
                <strong data-no-translate>{step.label}</strong>
                {step.sub && <small data-no-translate>{step.sub}</small>}
                {step.id === "office" && tracking.photos.length > 0 && (
                  <span className="tus-track-photos">
                    {tracking.photos.slice(0, 6).map((photo) => (
                      <a href={photo.url} key={photo.url} rel="noopener noreferrer" target="_blank">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt="Drop-off" height={64} src={photo.url} width={64} />
                      </a>
                    ))}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="tus-band tus-track-facts">
        {view.arrival.city && (
          <p className="tus-track-arrives"><MapPin aria-hidden="true" size={20} /><strong data-no-translate>{arrivesSentence(view.arrival.city, lang)}</strong></p>
        )}
        <p className="tus-fact"><span>Who pays?</span><strong data-no-translate>{payerName || (view.payer === "receiver" ? (lang === "fr" ? "Le destinataire" : "The receiver") : (lang === "fr" ? "L’expéditeur" : "The sender"))}</strong></p>
        {mail && <p className="tus-fact"><span>Mailing</span><strong data-no-translate>{mailingPayerText(lang)}</strong></p>}
        <p className="tus-fact"><span>Air price</span>{priceText ? <strong className="tus-money" data-no-translate>{priceText}</strong> : <strong>Price coming</strong>}</p>
      </div>
      {open && !received && view.dropoff.address && (
        <ToUsOfficeCard
          address={view.dropoff.address}
          office={view.dropoff.label}
          originCity={originCity}
          phone={view.dropoff.phoneE164}
          title={whereToBringText(lang)}
        />
      )}
      {share && (
        <a className="tus-whatsapp" href={share} rel="noopener noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={22} /> <span>Send the address on WhatsApp</span>
        </a>
      )}
      <p className="tus-note">You pay the business, not Laawol.</p>
    </div>
  );
}
