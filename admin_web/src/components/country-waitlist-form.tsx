"use client";

// "Tell me when you ship to my country" (docs/COUNTRY_WAITLIST.md). Shown by
// the Send a package form in place of the normal steps when the country has
// no business. The rules are in lib/country-waitlist.ts; this only draws them.

import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { CheckCircle2 } from "lucide-react";

import { CustomerPhoneField } from "@/components/customer-phone-field";
import { functions } from "@/lib/firebase";
import {
  WAITLIST_ITEM_KINDS,
  WAITLIST_KIND_LABELS,
  WAITLIST_LIMITS,
  WAITLIST_MESSAGES,
  emptyWaitlistForm,
  fromCountryChoices,
  waitlistFailure,
  waitlistPayload,
  waitlistProblems,
  type WaitlistForm,
} from "@/lib/country-waitlist";
import { ensureRequestSession } from "@/lib/request-photo";

const SEND_TIMEOUT_MS = 20_000;

type Props = {
  countryId: string;
  /** The country's name in the page's language. */
  countryLabel: string;
  lang: "en" | "fr";
  seedName?: string;
  seedPhone?: string;
  /** Companies already ship there (the server says so): carry on with the normal flow. */
  onServed: () => void;
  /** Back to the country list ("Choose another country"). */
  onChooseOther?: () => void;
};

export function CountryWaitlistForm({ countryId, countryLabel, lang, seedName = "", seedPhone = "", onServed, onChooseOther }: Props) {
  const [form, setForm] = useState<WaitlistForm>(() => emptyWaitlistForm({ name: seedName, phone: seedPhone }));
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [served, setServed] = useState(false);
  const [error, setError] = useState("");
  // Pressing "Tell me when it's available" IS the consent (the server needs it recorded as true).
  const consenting = { ...form, consent: true };
  const problems = tried ? waitlistProblems(consenting) : [];
  const update = (patch: Partial<WaitlistForm>) => setForm((f) => ({ ...f, ...patch }));
  const show = (code: string) => (problems.includes(code) ? <small className="customer-field-error">{WAITLIST_MESSAGES[code]}</small> : null);

  async function submit() {
    setTried(true);
    setError("");
    if (waitlistProblems(consenting).length > 0 || sending) return;
    setSending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await ensureRequestSession();
      await Promise.race([
        httpsCallable(functions, "joinCountryWaitlist")(waitlistPayload(countryId, consenting, lang)),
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

  if (done) {
    return (
      <div className="pkr-notice pkr-waitlist-done" role="status">
        <CheckCircle2 aria-hidden="true" size={20} />
        <p data-no-translate>
          {lang === "fr"
            ? "Merci. Nous vous écrirons sur WhatsApp dès que l’envoi vers ce pays ouvre."
            : `Thanks. We’ll message you on WhatsApp as soon as shipping to ${countryLabel} opens.`}
        </p>
        <div className="pkr-actions" data-no-translate>
          {onChooseOther && (
            <button className="secondary-button" onClick={onChooseOther} type="button">{lang === "fr" ? "Choisir un autre pays" : "Choose another country"}</button>
          )}
          <a className="secondary-button" href="/?service=tracking">{lang === "fr" ? "Suivre un envoi" : "Track a shipment"}</a>
        </div>
      </div>
    );
  }

  if (served) {
    return (
      <div className="pkr-notice pkr-waitlist-done" role="status">
        <p>Good news, companies already ship there.</p>
        <button className="primary-button" onClick={onServed} type="button">Continue</button>
      </div>
    );
  }

  return (
    <div className="pkr-waitlist">
      <p className="pkr-notice" role="status">
        <span>We're vetting trusted shipping companies for</span> <span data-no-translate>{countryLabel}</span>
        <span>. Leave your WhatsApp number and we'll tell you as soon as one is available.</span>
      </p>
      <label className="pkr-field">
        <span>Your name</span>
        <input autoComplete="name" maxLength={WAITLIST_LIMITS.name} onChange={(event) => update({ name: event.target.value })} value={form.name} />
        {show("name_required")}
      </label>
      <CustomerPhoneField
        error={problems.includes("phone_invalid") ? WAITLIST_MESSAGES.phone_invalid : undefined}
        id="pkr-waitlist-phone"
        initialCountryCode="US"
        label="Your WhatsApp number"
        onChange={(value) => update({ phone: value })}
        value={form.phone}
      />
      <label className="pkr-field">
        <span>What are you sending?</span>
        <select onChange={(event) => update({ itemKind: event.target.value as WaitlistForm["itemKind"] })} value={form.itemKind}>
          <option value="">Choose one</option>
          {WAITLIST_ITEM_KINDS.map((kind) => (
            <option key={kind} value={kind}>{WAITLIST_KIND_LABELS[kind]}</option>
          ))}
        </select>
        {show("item_kind_invalid")}
      </label>
      <details className="pkr-waitlist-from">
        <summary>Sending from another country?</summary>
      <label className="pkr-field">
        <span>Shipping from</span>
        <select autoComplete="country-name" onChange={(event) => update({ fromText: event.target.value })} value={form.fromText}>
          {fromCountryChoices(lang).map((country) => (
            <option data-no-translate key={country.value} value={country.value}>{country.label}</option>
          ))}
        </select>
      </label>
      </details>
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      <div className="pkr-actions">
        <button aria-busy={sending} className="primary-button" disabled={sending} onClick={submit} type="button">
          {sending ? "Sending…" : "Tell me when it's available"}
        </button>
      </div>
      <p className="pkr-hint" data-no-translate>
        {lang === "fr"
          ? "En appuyant, vous acceptez que nous vous écrivions sur WhatsApp quand une entreprise expédie vers ce pays."
          : "By tapping, you agree we may message you on WhatsApp when a business ships there."}
      </p>
      {onChooseOther && (
        <button className="text-button" onClick={onChooseOther} type="button">
          <span data-no-translate>{lang === "fr" ? "Choisir un autre pays" : "Choose another country"}</span>
        </button>
      )}
    </div>
  );
}
