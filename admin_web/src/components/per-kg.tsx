"use client";

import { useEffect, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { Scale, TrendingDown } from "lucide-react";

import { DeviceLines } from "@/components/device-lines";
import { functions } from "@/lib/firebase";
import {
  EXAMPLE_TENTHS,
  SECOND_EXAMPLE_TENTHS,
  costOf,
  kgText,
  lowerText,
  lowerReasonText,
  roundMoney,
  totalAt,
  weightAtText,
  type PerKgView,
  type Weighed,
} from "@/lib/package-per-kg";
import type { Lang } from "@/lib/package-requests";

// What the customer sees of a price per kg (docs/PRICE_PER_KG.md, drawing
// approved 2026-12-21). Amounts are data-no-translate; words are translated
// by french-dom.

/** The scale decides: the total after weighing, or (a weight was given) the final price after weighing. */
export function WeighNote({ known = false }: { known?: boolean }) {
  return (
    <p className="pkg-note">
      <Scale aria-hidden="true" size={24} /> {known ? <span>The company weighs your bag. The final price comes after.</span> : <span>The company weighs your bag, then you know the total.</span>}
    </p>
  );
}

/** The price of a kilo, big; then the total for the customer's weight, or for 10 and 25 kg while nobody knows it. */
export function PerKgOffer({ price, lang }: { price: PerKgView; lang: Lang }) {
  const other = price.fixedCents - price.devicesCents;
  return (
    <div className="pkg-offer">
      <p className="pkg-each"><strong data-no-translate>{roundMoney(price.cents, lang)}</strong> <span>per kg</span></p>
      {price.lower ? (
        <p className="pkg-lower"><TrendingDown aria-hidden="true" size={20} /> <span data-no-translate>{lowerText(price.lower, lang)}</span></p>
      ) : (
        <p className="pkg-same">Same price for any weight</p>
      )}
      {price.tenths === null ? (
        <div className="pkg-examples">
          {[EXAMPLE_TENTHS, SECOND_EXAMPLE_TENTHS].map((tenths) => (
            <p key={tenths}>
              <span data-no-translate>{lang === "fr" ? `Pour ${kgText(tenths, lang)}` : `If it is ${kgText(tenths, lang)}`}</span>
              <strong data-no-translate>{roundMoney(totalAt(price, tenths), lang)}</strong>
            </p>
          ))}
        </div>
      ) : (
        <div className="pkg-sum">
          <p><span data-no-translate>{weightAtText(price, price.tenths, lang)}</span> <strong data-no-translate>{roundMoney(costOf(price, price.tenths).cents, lang)}</strong></p>
          <FixedLines lang={lang} otherCents={other} price={price} />
          <p className="total"><span>Total for your weight</span> <strong data-no-translate>{roundMoney(totalAt(price, price.tenths), lang)}</strong></p>
        </div>
      )}
      {price.tenths === null && price.devices.length > 0 && (
        <div className="pkg-sum"><DeviceLines lang={lang} price={price} /></div>
      )}
      {price.tenths === null && price.fixedCents > 0 && (
        <p className="pkg-same"><span>These totals include</span> <span data-no-translate>{roundMoney(price.fixedCents, lang)}</span> <span>{price.devicesCents > 0 && other <= 0 ? price.devices.length > 1 ? "for the devices" : "for the phone or device" : "that does not change with the weight"}</span></p>
      )}
    </div>
  );
}

/** A line the scale prices says so; any other keeps its own price. */
export function ByWeight({ on, children }: { on: boolean | undefined; children: ReactNode }) {
  return on ? <span className="pc-in-total">By weight</span> : <>{children}</>;
}

function FixedLines({ price, otherCents, lang }: { price: Pick<PerKgView, "devices" | "devicesCents">; otherCents: number; lang: Lang }) {
  return (
    <>
      <DeviceLines lang={lang} price={price} />
      {otherCents > 0 && <p><span>Other items and pickup</span> <strong data-no-translate>{roundMoney(otherCents, lang)}</strong></p>}
    </>
  );
}

/** "Your bag was weighed": the scale's photo, the weight, the price and what to pay. */
export function WeighedCard({ weighed, token, trackingCode, lang }: { weighed: Weighed; token: string; trackingCode: string; lang: Lang }) {
  const [photo, setPhoto] = useState("");
  useEffect(() => {
    if (!weighed.hasPhoto) return undefined;
    let live = true;
    httpsCallable<Record<string, unknown>, { photoDataUrl?: string }>(functions, "getPackageRequestByToken")({ token, action: "scale_photo", directions: ["to_us"] })
      .then((result) => {
        const url = String(result.data?.photoDataUrl ?? "");
        if (live && /^data:image\/(jpeg|png|webp);base64,/.test(url)) setPhoto(url);
      })
      // The photo is a plus: without it the weight and the price still show.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [token, weighed.hasPhoto]);
  const lower = weighed.lowerUsed && weighed.lowerFromTenths !== null ? lowerReasonText(weighed.lowerFromTenths, weighed.tenths, lang, true) : "";
  return (
    <section className="pkg-weighed">
      <h2>Your bag was weighed</h2>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="Photo of the scale" src={photo} />
      )}
      <div className="pkg-sum plain">
        <p><span>Weight</span> <strong data-no-translate>{kgText(weighed.tenths, lang)}</strong></p>
        {weighed.kgCents !== null && (
          <>
            {weighed.rateCents !== null && <p><span>Price per kg</span> <strong data-no-translate>{roundMoney(weighed.rateCents, lang)}</strong></p>}
            {weighed.kgCents !== weighed.totalCents && <p><span>For the weight</span> <strong data-no-translate>{roundMoney(weighed.kgCents, lang)}</strong></p>}
            <FixedLines lang={lang} otherCents={weighed.totalCents - weighed.kgCents - weighed.devicesCents} price={weighed} />
          </>
        )}
        <p className="total"><span>You pay</span> <strong data-no-translate>{roundMoney(weighed.totalCents, lang)}</strong></p>
      </div>
      {lower && <p className="pkg-lower"><TrendingDown aria-hidden="true" size={20} /> <span data-no-translate>{lower}</span></p>}
      {trackingCode && <a className="primary-button pkr-big" href={`/t/${trackingCode}`}>See my package</a>}
    </section>
  );
}
