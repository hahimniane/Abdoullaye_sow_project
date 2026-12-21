"use client";

// "We're working on it": a country no business ships to yet, or not the way the
// customer picked (`way`: air or sea; owner 12/21) (docs/COUNTRY_WAITLIST.md). Takes the whole card in place of the normal
// steps. One question only, the WhatsApp number (owner 12/19: the left
// design, the box that opens on a bell). The rules are in
// lib/country-waitlist.ts; this only draws them.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { ArrowRight, Bell, CheckCircle2, Plane, Ship } from "lucide-react";

import { CustomerPhoneField } from "@/components/customer-phone-field";
import { functions } from "@/lib/firebase";
import {
  WAITLIST_MESSAGES,
  WAITLIST_SORRY,
  emptyWaitlistForm,
  waitlistDoneText,
  waitlistFailure,
  waitlistPayload,
  waitlistProblems,
  type MissingWay,
  type WaitlistForm,
} from "@/lib/country-waitlist";
import { ensureRequestSession } from "@/lib/request-photo";

const SEND_TIMEOUT_MS = 20_000;

type Props = {
  countryId: string;
  /** The country's name in the page's language. */
  countryLabel: string;
  /** Its flag, "" when it has none. */
  countryFlag?: string;
  lang: "en" | "fr";
  /** Only this way is missing (the country is open the other way): kept with the number. */
  way?: MissingWay;
  /** The ways to send it today, shown under the number (and after it). */
  otherWays?: ReactNode;
  seedName?: string;
  seedPhone?: string;
  /** Companies already ship there (the server says so): carry on with the normal flow. */
  onServed: () => void;
  /** Back to the country list ("Choose another destination"). */
  onChooseOther?: () => void;
};

export function CountryWaitlistForm({ countryId, countryLabel, countryFlag = "", lang, way, otherWays, seedName = "", seedPhone = "", onServed, onChooseOther }: Props) {
  const [form, setForm] = useState<WaitlistForm>(() => emptyWaitlistForm({ name: seedName, phone: seedPhone }));
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [served, setServed] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);
  // Pressing the button IS the consent (the server needs it recorded as true).
  const consenting = { ...form, consent: true };
  const problems = tried ? waitlistProblems(consenting) : [];

  // The country list can leave the page scrolled: the answer starts at its picture.
  useEffect(() => {
    const box = top.current?.getBoundingClientRect();
    if (box && box.top < 0) top.current?.scrollIntoView({ block: "start" });
  }, [done]);

  async function submit() {
    setTried(true);
    setError("");
    if (sending) return;
    if (waitlistProblems(consenting).length > 0) {
      document.getElementById("pkr-waitlist-phone")?.focus();
      return;
    }
    setSending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await ensureRequestSession();
      await Promise.race([
        httpsCallable(functions, "joinCountryWaitlist")(waitlistPayload(countryId, consenting, lang, way)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "functions/deadline-exceeded" })), SEND_TIMEOUT_MS);
        }),
      ]);
      setDone(true);
    } catch (err) {
      const failure = waitlistFailure(err);
      if (failure.kind === "served") setServed(true);
      else setError(failure.message);
    } finally {
      if (timer) clearTimeout(timer);
      setSending(false);
    }
  }

  const another = onChooseOther && (
    <button className="pkr-soon-other" onClick={onChooseOther} type="button">
      <span>Choose another destination</span> <ArrowRight aria-hidden="true" size={18} />
    </button>
  );

  return (
    <div className="pkr-soon" ref={top}>
      {/* An image, not a video: it also plays in iPhone low-power mode. Still for people who turned motion off. */}
      <picture className="pkr-soon-picture">
        {done && <source srcSet="/card-art/country-soon-still.webp" type="image/webp" />}
        <source media="(prefers-reduced-motion: reduce)" srcSet="/card-art/country-soon-still.webp" type="image/webp" />
        {/* 100 KB; the WebP under it is for older phones. */}
        <source srcSet="/card-art/country-soon.avif" type="image/avif" />
        <img alt="" height={504} src="/card-art/country-soon.webp" width={900} />
      </picture>
      <p className="pkr-soon-route">
        <span aria-hidden="true" className="pkr-soon-flag">🇺🇸</span>
        <strong>USA</strong>
        {way === "air" ? <Plane aria-hidden="true" className="pkr-soon-plane" size={22} /> : way === "sea" ? <Ship aria-hidden="true" size={22} /> : <ArrowRight aria-hidden="true" size={20} />}
        {countryFlag && <span aria-hidden="true" className="pkr-soon-flag">{countryFlag}</span>}
        <strong data-no-translate>{countryLabel}</strong>
      </p>
      {done ? (
        <div className="pkr-soon-body" role="status">
          <h2 className="pkr-soon-done"><CheckCircle2 aria-hidden="true" size={28} /> <span>Done!</span></h2>
          <p data-no-translate>{waitlistDoneText(countryLabel, way ?? "", lang)}</p>
          {otherWays}
          {another}
        </div>
      ) : served ? (
        <div className="pkr-soon-body" role="status">
          <p>Good news, companies already ship there.</p>
          <button className="primary-button pkr-soon-send" onClick={onServed} type="button">Continue</button>
        </div>
      ) : (
        <div className="pkr-soon-body">
          <h2>We’re working on it</h2>
          <p className="pkr-soon-sorry">{WAITLIST_SORRY[way ?? "any"]}</p>
          <p><strong className="pkr-soon-counts">Your request counts.</strong> <span>{way ? "We focus on what people ask for most." : "We focus on the countries people ask for most."}</span></p>
          <CustomerPhoneField
            compact
            error={problems.includes("phone_invalid") ? WAITLIST_MESSAGES.phone_invalid : undefined}
            id="pkr-waitlist-phone"
            initialCountryCode="US"
            label="WhatsApp number"
            onChange={(phone) => setForm((f) => ({ ...f, phone }))}
            value={form.phone}
          />
          {error && <p className="customer-field-error" role="alert">{error}</p>}
          <button aria-busy={sending} className="primary-button pkr-soon-send" disabled={sending} onClick={submit} type="button">
            <Bell aria-hidden="true" size={22} /> <span>{sending ? "Sending…" : "Notify me when it opens"}</span>
          </button>
          <p className="pkr-soon-fine">By tapping, you agree to get a WhatsApp message when shipping opens.</p>
          {otherWays}
          {another}
        </div>
      )}
    </div>
  );
}
