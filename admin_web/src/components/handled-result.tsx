"use client";

// The one price Laawol sends (docs/LAAWOL_HANDLES.md §1.6): tag, company, price, arrival, Accept, and a small
// link to the other prices.

import { Check } from "lucide-react";

import { arrivesAbout, arrivesBy, seeOthersText, tagText, words, type HandledTag } from "@/lib/laawol-handles";
import { offerName, offerPriceText, type AskOffer } from "@/lib/package-ask";
import type { Lang } from "@/lib/package-requests";

export function HandledResult({ offer, tag, otherCount, neededDate, showingOthers, canAccept, disabled, lang, onAccept, onToggleOthers }: {
  offer: AskOffer;
  tag: HandledTag;
  otherCount: number;
  neededDate?: string;
  showingOthers: boolean;
  canAccept: boolean;
  disabled: boolean;
  lang: Lang;
  onAccept: () => void;
  onToggleOthers: () => void;
}) {
  const w = words(lang);
  const about = arrivesAbout(offer.transit, lang);
  const by = offer.canMeet === "yes" && neededDate ? arrivesBy(neededDate, lang) : "";
  return (
    <div className="lh-result" data-no-translate>
      <span className="lh-tag">{tagText(tag, lang)}</span>
      <strong className="lh-company">{offerName(offer, lang)}</strong>
      <strong className="lh-price">{offerPriceText(offer, lang)}</strong>
      {about && <p>{about}</p>}
      {by && <p className="lh-meets"><Check aria-hidden="true" size={18} strokeWidth={3} /> {by}</p>}
      {canAccept && <button className="primary-button lh-accept" disabled={disabled} onClick={onAccept} type="button">{w.accept}</button>}
      {otherCount > 0 && (
        <button aria-expanded={showingOthers} className="text-button lh-others" onClick={onToggleOthers} type="button">
          {showingOthers ? w.hideOthers : seeOthersText(otherCount, lang)}
        </button>
      )}
    </div>
  );
}
