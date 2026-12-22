import { offerWords, type Arrival, type CanMeet, type Lang } from "@/lib/arrive-by";

/**
 * "Arrives about 12/28 - 01/02" with a small grey "Estimate, not a promise", and when the customer gave a date an
 * icon and words (never colour alone): can arrive, maybe, too late (docs/ARRIVE_BY.md). Nothing on an offer from an
 * old app (no arrival).
 */
export function OfferArrival({ arrival, canMeet, neededDate, lang }: { arrival?: Arrival | null; canMeet?: CanMeet | null; neededDate?: string | null; lang: Lang }) {
  const w = offerWords(lang, arrival ?? null, canMeet ?? null, neededDate ?? null);
  if (!w.arrives) return null;
  return (
    <div className="pkr-offer-arrives" data-no-translate>
      <strong>{w.arrives}</strong>
      {w.meet && (
        <span className="pkr-offer-meet"><span aria-hidden="true">{w.meet.icon}</span> {w.meet.text}</span>
      )}
      <small>{w.estimate}</small>
    </div>
  );
}
