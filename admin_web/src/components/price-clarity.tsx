"use client";

import type { Clarity } from "@/lib/estimate-display";
import { moneyText, type Lang } from "@/lib/package-requests";
import { EXAMPLE_TENTHS, kgText, type PerKgView } from "@/lib/package-per-kg";
import { currentRaise, raiseLineText, raiseReasonText, type PriceRaise } from "@/lib/package-ask";

// What the customer sees of a price (docs/PRICE_CLARITY.md): a Free line, a
// crossed-out normal price when there is a real one, and one total that
// hides the line prices. Amounts are data-no-translate; words are
// translated by french-dom.

/** One line's price cell. */
export function LinePrice({ clarity, id, cents, lang }: { clarity: Clarity | null; id: string; cents: number | null; lang: Lang }) {
  const line = clarity?.lines.find((l) => l.id === id) ?? null;
  if (clarity?.oneTotal) return <span className="pc-in-total">In the total</span>;
  if (line?.free) {
    return (
      <span className="pc-price">
        {line.normalCents !== null && <s data-no-translate>{moneyText(line.normalCents, lang)}</s>} <strong>Free</strong>
      </span>
    );
  }
  if (cents === null) return <span className="pc-in-total">The business will price this</span>;
  return (
    <span className="pc-price">
      {line && line.normalCents !== null && <s data-no-translate>{moneyText(line.normalCents, lang)}</s>} <span data-no-translate>{moneyText(cents, lang)}</span>
    </span>
  );
}

/** The one-total line (under the items) or the saving (under the total). */
export function SavingLines({ clarity, lang, part }: { clarity: Clarity | null; lang: Lang; part: "items" | "saving" }) {
  if (!clarity) return null;
  return (
    <>
      {part === "items" && clarity.oneTotal && (
        <div className="pkr-estimate-line">
          <span><strong>Price for everything</strong></span>
          <span className="pc-price">
            {clarity.normalItemsCents !== null && <s data-no-translate>{moneyText(clarity.normalItemsCents, lang)}</s>} <span data-no-translate>{moneyText(clarity.itemsCents, lang)}</span>
          </span>
        </div>
      )}
      {part === "saving" && clarity.savedCents > 0 && (
        <div className="pkr-estimate-line pc-saving">
          <span>You save</span>
          <strong data-no-translate>{moneyText(clarity.savedCents, lang)}</strong>
        </div>
      )}
    </>
  );
}

/** Under a discounted price that holds only while everything is sent (docs/DISCOUNT_FOR_EVERYTHING.md). */
export function ForAllNote({ clarity }: { clarity: Clarity | null }) {
  if (!clarity?.forAll || clarity.savedCents <= 0) return null;
  return <small className="pc-forall">This price is for everything on your list.</small>;
}

/** Under an offer's total: the crossed-out normal total and what is saved. */
export function SavingNote({ clarity, totalCents, lang }: { clarity: Clarity | null; totalCents: number | null; lang: Lang }) {
  if (!clarity || clarity.savedCents <= 0 || totalCents === null) return null;
  return (
    <small className="pc-saving-note">
      <s data-no-translate>{moneyText(totalCents + clarity.savedCents, lang)}</s> <span>You save</span> <span data-no-translate>{moneyText(clarity.savedCents, lang)}</span>
    </small>
  );
}

/**
 * A price that went up (docs/REQUEST_FIXES.md §2): the old price, the new
 * one and the business's reason. Nothing when the price never went up, or
 * came back down under the old one.
 */
export function PriceRaiseNote({ raises, totalCents, lang, perKg = null }: { raises: readonly PriceRaise[]; totalCents: number | null; lang: Lang; perKg?: PerKgView | null }) {
  const raise = currentRaise(raises, totalCents);
  if (!raise || totalCents === null) return null;
  const reason = raiseReasonText(raise, lang);
  return (
    <p className="pkr-ask-change" role="status">
      <strong data-no-translate>{raiseLineText(raise.fromCents, totalCents, lang, perKg && perKg.tenths === null ? kgText(EXAMPLE_TENTHS, lang) : "")}</strong>
      {reason && <span><span>Why:</span> <span data-no-translate>{reason}</span></span>}
    </p>
  );
}
