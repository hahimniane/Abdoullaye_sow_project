"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, MapPin, MessageCircle, Plane, Plus, Store, Truck, User, Users, Wallet } from "lucide-react";

import { CustomerPhoneField } from "@/components/customer-phone-field";
import { CatalogItemRows, OtherLineCard, WeightCategoriesGroup, fieldFlags } from "@/components/package-items";
import { reportAdRequest } from "@/lib/ad-conversion";
import { countryFlag } from "@/lib/calling-code-catalog";
import { functions } from "@/lib/firebase";
import { currentWebLanguage } from "@/lib/language";
import {
  addOtherLine,
  buildCatalog,
  compareRows,
  hasPhotos,
  itemsProblems,
  pieceCount,
  piecesCountText,
  totalText,
  type BasketLine,
  type CompareRow,
  type PhotoCarryingLine,
} from "@/lib/package-compare";
import { LANG_SWITCH_EVENT } from "@/lib/package-draft-store";
import { progressText } from "@/lib/package-progress";
import { REQUEST_ERROR_MESSAGES, REQUEST_LIMITS, hoursLines, newIdempotencyKey, requestFailure } from "@/lib/package-requests";
import { ensureRequestSession, uploadRequestPhoto } from "@/lib/request-photo";
import {
  TO_US_ERROR_STEP,
  TO_US_STEPS,
  US_COUNTRY_ID,
  arrivalCities,
  arrivesInLine,
  arrivesInText,
  asRequestOption,
  bringItText,
  chooseStarter,
  dropOffInText,
  dropOffLine,
  dropoffShareText,
  emptyToUsDraft,
  farNote,
  forgetToUsDraft,
  fromOriginText,
  guineaProblems,
  iAmInOriginText,
  keepToUsDraft,
  livesFar,
  payChoiceOf,
  payerFor,
  senderInText,
  senderNameLabel,
  stateCode,
  tellSenderText,
  toUsPayload,
  typeZip,
  usaProblems,
  whatsAppShareLink,
  type Side,
  type ToUsAnswer,
  type ToUsDraft,
  type ToUsOption,
  type ToUsStep,
} from "@/lib/to-us-route";
import { OTHER_CITY, US_STATE_OPTIONS, citiesForState } from "@/lib/us-locations";

const CALL_TIMEOUT_MS = 20_000;

async function call<T>(name: string, data: Record<string, unknown>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      httpsCallable<Record<string, unknown>, T>(functions, name)(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "functions/deadline-exceeded" })), CALL_TIMEOUT_MS);
      }),
    ]);
    return response.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function deviceStore() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

type SentSnapshot = {
  code: string;
  token: string;
  startedBy: Side;
  senderName: string;
  senderPhone: string;
  businessName: string;
  office: string;
  address: string;
  originCity: string;
  hours: string[];
};

function FieldError({ codes, show, id }: { codes: string[]; show: string[]; id?: string }) {
  const code = show.find((c) => codes.includes(c));
  if (!code) return null;
  return <small className="customer-field-error" id={id} role="alert">{REQUEST_ERROR_MESSAGES[code]}</small>;
}

/**
 * The very first question of "Send a package" when a business flies from Africa to the USA
 * (docs/GUINEA_TO_USA.md §9.1): two big picture buttons. Shown only when the route has businesses.
 */
export function DirectionChoice({ answer, onFromUs, onToUs }: { answer: ToUsAnswer; onFromUs: () => void; onToUs: () => void }) {
  const lang = currentWebLanguage();
  const origin = answer.origins[0] ?? answer.options[0]?.origin ?? null;
  return (
    <section className="pkr-card">
      <h2>Send a package</h2>
      <p className="pkr-nothing-now"><Check aria-hidden="true" size={16} strokeWidth={3} /><span>Nothing to pay now.</span></p>
      <div className="pkr-travel pkr-direction">
        <button className="pkr-travel-btn" onClick={onFromUs} type="button">
          <span aria-hidden="true" className="pkr-dir-art">
            <span>{countryFlag("US")}</span>
            {/* Sea or air: the next screens ask. */}
            <ArrowRight size={34} />
            <span>🌍</span>
          </span>
          <span className="pkr-travel-bar">
            <span className="pkr-travel-words">
              <strong>From the USA to Africa</strong>
            </span>
            <span aria-hidden="true" className="pkr-travel-go"><ChevronRight size={22} strokeWidth={3} /></span>
          </span>
        </button>
        <button className="pkr-travel-btn" onClick={onToUs} type="button">
          <span aria-hidden="true" className="pkr-dir-art">
            <span>{countryFlag(origin?.code || "GN")}</span>
            <Plane size={34} />
            <span>{countryFlag("US")}</span>
          </span>
          <span className="pkr-travel-bar">
            <span className="pkr-travel-words">
              <strong data-no-translate>{fromOriginText(origin, lang)}</strong>
              <small>By plane only</small>
            </span>
            <span aria-hidden="true" className="pkr-travel-go"><ChevronRight size={22} strokeWidth={3} /></span>
          </span>
        </button>
      </div>
    </section>
  );
}

/**
 * Guinea -> USA by air (docs/GUINEA_TO_USA.md §9.2): who starts it (the person in Guinea or family in the USA),
 * both people, who pays, what is inside (the air screen, shared with the other direction), the business, a last
 * look, Send. No day, no place to pick (the business's office in Conakry), no money through Laawol.
 */
export function ToUsRequestForm({ answer, viaBusiness, senderName = "", senderPhone = "", initial, onBack }: {
  answer: ToUsAnswer;
  /** Opened on a business's own link (`/r/<slug>`). */
  viaBusiness: boolean;
  /** A signed-in customer's own name and number go on their side. */
  senderName?: string;
  senderPhone?: string;
  /** A form kept across a language switch. */
  initial?: { draft: ToUsDraft; step: ToUsStep } | null;
  /** Back to the direction choice. */
  onBack: () => void;
}) {
  const lang = currentWebLanguage();
  const origin = answer.origins[0] ?? answer.options[0]?.origin ?? null;
  const originId = origin?.id ?? "";
  const options = useMemo(() => answer.options.filter((option) => option.origin.id === originId), [answer.options, originId]);
  const requestOptions = useMemo(() => options.map(asRequestOption), [options]);
  const [step, setStep] = useState<ToUsStep | "sent">(initial?.step ?? "who");
  const [draft, setDraft] = useState<ToUsDraft>(() => initial?.draft ?? emptyToUsDraft(originId));
  const [tried, setTried] = useState<ToUsStep | "">("");
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState<SentSnapshot | null>(null);
  // The city list for the state, or "Other" typed (a city the list does not have, or one kept from before).
  const [typingCity, setTypingCity] = useState(() => Boolean(initial?.draft.receiverCity) && !citiesForState(initial?.draft.receiverState ?? "").includes(initial?.draft.receiverCity ?? ""));
  const idempotencyKey = useRef(newIdempotencyKey());
  const photoFiles = useRef<Record<string, File>>({});
  const uploadedFor = useRef<Record<string, string>>({});
  const cardRef = useRef<HTMLElement | null>(null);

  const arrivals = useMemo(() => arrivalCities(options), [options]);
  // One arrival city for every business: it can be said on the address screen already.
  const oneArrival = arrivals.length === 1 ? arrivals[0] : null;
  const catalog = useMemo(() => buildCatalog(requestOptions, "air", "lb"), [requestOptions]);
  const rows = useMemo(
    () => compareRows(requestOptions, { countryId: US_COUNTRY_ID, mode: "air", lines: draft.lines, handoff: "bring_in", quotes: [] }),
    [requestOptions, draft.lines],
  );
  const soleRow = rows.length === 1 ? rows[0] : null;
  const chosenRow: CompareRow | null = rows.find((row) => row.businessId === (draft.businessId || soleRow?.businessId || "")) ?? null;
  const chosen: ToUsOption | null = options.find((option) => option.businessId === chosenRow?.businessId) ?? null;

  const itemErrors = itemsProblems(draft.lines, "air");
  const guineaErrors = guineaProblems(draft);
  const usaErrors = usaProblems(draft);
  const shown = (at: ToUsStep, own: string[]) => (tried === at ? [...own, ...serverErrors] : serverErrors);

  // A new screen opens at its top, and its heading takes the focus (a screen reader starts there).
  const firstStep = useRef(true);
  useEffect(() => {
    try {
      cardRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      const heading = cardRef.current?.querySelector("h2");
      if (heading && !firstStep.current) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
      firstStep.current = false;
    } catch {
      // Older browsers: the page just stays where it is.
    }
  }, [step]);

  // The language button reloads the page: the form is kept and comes back where the customer was.
  const keep = useRef({ draft, step });
  keep.current = { draft, step };
  useEffect(() => {
    function keepForSwitch() {
      const current = keep.current;
      if (current.step !== "sent") keepToUsDraft(deviceStore(), current.draft, current.step, Date.now());
    }
    window.addEventListener(LANG_SWITCH_EVENT, keepForSwitch);
    return () => window.removeEventListener(LANG_SWITCH_EVENT, keepForSwitch);
  }, []);

  function update(patch: Partial<ToUsDraft>) {
    setServerErrors([]);
    setError("");
    setDraft((d) => ({ ...d, ...patch }));
  }

  function setLines(next: (lines: BasketLine[]) => BasketLine[]) {
    setServerErrors([]);
    setError("");
    setDraft((d) => ({ ...d, lines: next(d.lines), businessId: viaBusiness ? d.businessId : "" }));
  }

  function updateLine(key: string, patch: (line: BasketLine) => BasketLine) {
    setLines((lines) => lines.map((line) => (line.key === key ? patch(line) : line)));
  }

  function go(next: ToUsStep | "sent") {
    setTried("");
    setError("");
    setStep(next);
  }

  function back(from: ToUsStep) {
    const at = TO_US_STEPS.indexOf(from);
    // The business screen is skipped with one business: Back from the last look goes to the items.
    let target = TO_US_STEPS[at - 1];
    if (target === "business" && rows.length <= 1) target = "items";
    if (at <= 0) onBack();
    else go(target);
  }

  function tapStarter(side: Side) {
    setServerErrors([]);
    setError("");
    setDraft((d) => chooseStarter(d, side, { name: senderName, phone: senderPhone }));
    go("guinea");
  }

  function tapPayer(choice: "me" | "other") {
    setServerErrors([]);
    setError("");
    setDraft((d) => ({ ...d, payer: payerFor(d.startedBy, choice) }));
    go("items");
  }

  function continueFrom(at: ToUsStep, problems: string[], next: ToUsStep) {
    if (problems.length > 0) {
      setTried(at);
      return;
    }
    go(next);
  }

  function continueFromItems() {
    if (itemErrors.length > 0) {
      setTried("items");
      return;
    }
    // One business: it is the answer (nothing to choose); the screen keeps its number.
    if (rows.length === 1 || viaBusiness) {
      update({ businessId: rows[0]?.businessId ?? "" });
      go("review");
      return;
    }
    go("business");
  }

  function pickState(code: string) {
    const keepCity = citiesForState(code).includes(draft.receiverCity);
    setTypingCity(false);
    update({ receiverState: code, receiverCity: keepCity ? draft.receiverCity : "" });
  }

  function pickCity(value: string) {
    if (value === OTHER_CITY) {
      setTypingCity(true);
      update({ receiverCity: "" });
      return;
    }
    update({ receiverCity: value });
  }

  function addPhotos(line: PhotoCarryingLine, files: FileList | null) {
    if (!files) return;
    const room = REQUEST_LIMITS.photosPerPiece - line.photos.length;
    const added = Array.from(files).slice(0, Math.max(0, room)).map((file) => {
      const key = `${line.key}-photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      photoFiles.current[key] = file;
      return { key, path: "", previewUrl: URL.createObjectURL(file), status: "ready" as const };
    });
    updateLine(line.key, (current) => (hasPhotos(current) ? { ...current, photos: [...current.photos, ...added] } : current));
  }

  function removePhoto(lineKey: string, photoKey: string) {
    updateLine(lineKey, (row) => (hasPhotos(row) ? { ...row, photos: row.photos.filter((p) => p.key !== photoKey) } : row));
  }

  /** The photos not yet in the chosen business's folder go up first (the same rule as the other direction). */
  async function uploadPhotos(lines: BasketLine[], businessId: string): Promise<{ lines: BasketLine[]; failed: boolean }> {
    let next = lines;
    let failed = false;
    for (const line of lines) {
      if (!hasPhotos(line)) continue;
      for (const photo of line.photos) {
        if (photo.status !== "ready" || (photo.path && uploadedFor.current[photo.key] === businessId)) continue;
        const file = photoFiles.current[photo.key];
        let outcome: { path: string; status: "ready" | "error" } = { path: "", status: "error" };
        if (file) {
          try {
            outcome = { path: await uploadRequestPhoto(businessId, file), status: "ready" };
            uploadedFor.current[photo.key] = businessId;
          } catch {
            failed = true;
          }
        } else {
          failed = true;
        }
        next = next.map((row) => (row.key === line.key && hasPhotos(row) ? { ...row, photos: row.photos.map((p) => (p.key === photo.key ? { ...p, ...outcome } : p)) } : row));
      }
    }
    return { lines: next, failed };
  }

  async function send() {
    if (!chosen || sending) return;
    const problems = [...guineaErrors, ...usaErrors, ...itemErrors];
    if (problems.length > 0 || !draft.startedBy || !draft.payer) {
      const first = !draft.startedBy ? "who" : guineaErrors.length ? "guinea" : usaErrors.length ? "usa" : !draft.payer ? "pays" : "items";
      setTried(first as ToUsStep);
      setStep(first as ToUsStep);
      return;
    }
    setSending(true);
    setError("");
    try {
      await ensureRequestSession();
      let lines = draft.lines;
      if (lines.some((line) => hasPhotos(line) && line.photos.length > 0)) {
        setUploading(true);
        const uploaded = await uploadPhotos(lines, chosen.businessId);
        setUploading(false);
        lines = uploaded.lines;
        setDraft((d) => ({ ...d, lines }));
        if (uploaded.failed) {
          setServerErrors(["photo_invalid"]);
          setError(REQUEST_ERROR_MESSAGES.photo_invalid);
          setStep("items");
          return;
        }
      }
      const result = await call<{ code: string; token: string }>(
        "submitPackageRequest",
        toUsPayload({ ...draft, lines }, chosen, { lang, idempotencyKey: idempotencyKey.current, viaBusiness }),
      );
      setSent({
        code: String(result.code ?? ""),
        token: String(result.token ?? ""),
        startedBy: draft.startedBy === "receiver" ? "receiver" : "sender",
        senderName: draft.senderName.trim(),
        senderPhone: draft.senderPhone,
        businessName: chosen.businessName,
        office: chosen.dropoff.label,
        address: chosen.dropoff.address,
        originCity: chosen.origin.city,
        hours: hoursLines(chosen.dropoff.hours, lang),
      });
      forgetToUsDraft(deviceStore());
      reportAdRequest();
      go("sent");
    } catch (err) {
      const failure = requestFailure(err);
      setServerErrors(failure.reasons);
      setError(failure.message);
      const backTo = failure.reasons.map((reason) => TO_US_ERROR_STEP[reason]).find(Boolean);
      if (backTo && backTo !== "review") setStep(backTo);
      if (backTo) idempotencyKey.current = newIdempotencyKey();
    } finally {
      setUploading(false);
      setSending(false);
    }
  }

  // -------------------------------------------------------------------------

  const index = step === "sent" ? -1 : TO_US_STEPS.indexOf(step);
  const progress = index >= 0 ? { index: index + 1, total: TO_US_STEPS.length, fraction: (index + 1) / TO_US_STEPS.length } : null;
  const top = (at: ToUsStep): ReactNode => (
    <>
      {progress && (
        <div className="pkr-progress" data-no-translate>
          <span>{progressText(progress, lang)}</span>
          <div aria-label={progressText(progress, lang)} aria-valuemax={progress.total} aria-valuemin={1} aria-valuenow={progress.index} className="pkr-progress-bar" role="progressbar">
            <i style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
          </div>
        </div>
      )}
      <button className="text-button pkr-back" disabled={sending} onClick={() => back(at)} type="button"><ArrowLeft aria-hidden="true" size={16} /> Back</button>
      <p className="pkr-route-badge"><Plane aria-hidden="true" size={16} /><span data-no-translate>{origin ? `${lang === "fr" ? origin.nameFr : origin.name} → USA` : "USA"}</span></p>
    </>
  );

  if (options.length === 0) {
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>{REQUEST_ERROR_MESSAGES.to_us_route_unavailable}</p>
        <button className="secondary-button" onClick={onBack} type="button">Back</button>
      </section>
    );
  }

  if (step === "sent" && sent) {
    const share = sent.startedBy === "receiver"
      ? whatsAppShareLink(sent.senderPhone, dropoffShareText({ office: sent.office, address: sent.address, originCity: sent.originCity, code: sent.code }, lang))
      : "";
    return (
      <section className="pkr-card pkr-sent" ref={cardRef}>
        <CheckCircle2 aria-hidden="true" className="pkr-sent-icon" size={40} />
        <h2>Request sent</h2>
        <p className="pkr-sent-business" data-no-translate><strong>{sent.businessName}</strong></p>
        <p className="pkr-sent-title" data-no-translate>
          {sent.startedBy === "receiver" ? tellSenderText(sent.senderName, sent.office, sent.originCity, lang) : bringItText(sent.office, sent.originCity, lang)}
        </p>
        <div className="pkr-place">
          <MapPin aria-hidden="true" size={18} />
          <div>
            <strong data-no-translate>{sent.office}</strong>
            <span data-no-translate>{sent.address}</span>
            {sent.hours.length > 0 && <span className="pkr-hours" data-no-translate>{sent.hours.join(" · ")}</span>}
          </div>
        </div>
        {share && (
          <a className="primary-button pkr-whatsapp-share" href={share} rel="noopener noreferrer" target="_blank">
            <MessageCircle aria-hidden="true" size={18} /> Send the address on WhatsApp
          </a>
        )}
        <p className="pkr-code"><span>Your request code</span> <strong data-no-translate>{sent.code}</strong></p>
        <p className="pkr-hint">You pay the business, not Laawol.</p>
        <a className={share ? "secondary-button" : "primary-button"} href={`/e/${sent.token}`}>See your request</a>
      </section>
    );
  }

  if (step === "who") {
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("who")}
        <h2 className="pkr-handoff-q" id="pkr-who-q">Who are you?</h2>
        <div aria-labelledby="pkr-who-q" className="pkr-handoff" role="group">
          {(["sender", "receiver"] as const).map((side) => (
            <button aria-pressed={draft.startedBy === side} className={`pkr-handoff-card ${draft.startedBy === side ? "active" : ""}`} key={side} onClick={() => tapStarter(side)} type="button">
              <span aria-hidden="true" className="pkr-handoff-icon pkr-flag-icon">{side === "sender" ? countryFlag(origin?.code || "GN") : countryFlag("US")}</span>
              <span className="pkr-handoff-words">
                {side === "sender" ? <strong data-no-translate>{iAmInOriginText(originId, lang)}</strong> : <strong>I am in the USA. I receive.</strong>}
              </span>
              <span aria-hidden="true" className="pkr-handoff-go">{draft.startedBy === side ? <Check size={20} strokeWidth={3.5} /> : <ChevronRight size={20} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>
        <FieldError codes={shown("who", [])} show={["started_by_invalid", "origin_invalid"]} />
      </section>
    );
  }

  if (step === "guinea") {
    const errors = shown("guinea", guineaErrors);
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("guinea")}
        <h2 className="pkr-person-title"><span aria-hidden="true" className="pkr-flag-big">{countryFlag(origin?.code || "GN")}</span><span data-no-translate>{senderInText(originId, lang)}</span></h2>
        <div className="pkr-group">
        <label className="pkr-field">
          {draft.startedBy === "sender" ? <span>Your name</span> : <span data-no-translate>{senderNameLabel(originId, lang)}</span>}
          <input autoComplete={draft.startedBy === "sender" ? "name" : "off"} maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ senderName: event.target.value })} value={draft.senderName} {...fieldFlags(errors, ["sender_name_required"], "pkr-gn-name-error")} />
          <FieldError codes={errors} id="pkr-gn-name-error" show={["sender_name_required"]} />
        </label>
        <CustomerPhoneField
          error={errors.includes("sender_phone_invalid") ? REQUEST_ERROR_MESSAGES.sender_phone_invalid : undefined}
          id="pkr-gn-phone"
          initialCountryCode={origin?.callingCountry || "GN"}
          key={`gn-phone-${draft.startedBy}`}
          label={draft.startedBy === "sender" ? "Your WhatsApp number" : "Their WhatsApp number"}
          onChange={(value) => update({ senderPhone: value })}
          value={draft.senderPhone}
        />
        </div>
        <FieldError codes={errors} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        <div className="pkr-actions">
          <button className="primary-button" onClick={() => continueFrom("guinea", guineaErrors, "usa")} type="button">Continue</button>
        </div>
      </section>
    );
  }

  if (step === "usa") {
    const errors = shown("usa", usaErrors);
    const code = stateCode(draft.receiverState);
    const cities = citiesForState(code);
    const cityListed = !typingCity && (!draft.receiverCity || cities.includes(draft.receiverCity));
    const far = oneArrival ? livesFar(code, oneArrival) : false;
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("usa")}
        <h2 className="pkr-person-title"><span aria-hidden="true" className="pkr-flag-big">{countryFlag("US")}</span><span>Receiver in the USA</span></h2>
        <div className="pkr-group">
        <label className="pkr-field">
          <span>{draft.startedBy === "receiver" ? "Your name" : "Name of the person in the USA"}</span>
          <input autoComplete={draft.startedBy === "receiver" ? "name" : "off"} maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ receiverName: event.target.value })} value={draft.receiverName} {...fieldFlags(errors, ["receiver_name_required"], "pkr-us-name-error")} />
          <FieldError codes={errors} id="pkr-us-name-error" show={["receiver_name_required"]} />
        </label>
        <CustomerPhoneField
          error={errors.includes("receiver_phone_invalid") ? REQUEST_ERROR_MESSAGES.receiver_phone_invalid : undefined}
          id="pkr-us-phone"
          initialCountryCode="US"
          key={`us-phone-${draft.startedBy}`}
          label={draft.startedBy === "receiver" ? "Your WhatsApp number" : "Their phone number"}
          onChange={(value) => update({ receiverPhone: value })}
          value={draft.receiverPhone}
        />
        </div>
        <div className="pkr-group">
          <h3 className="pkr-group-title"><span aria-hidden="true" className="pkr-pic pkr-pic-icon"><MapPin size={28} /></span><span>{draft.startedBy === "receiver" ? "Where do you live?" : "Where does the person in America live?"}</span></h3>
          <label className="pkr-field">
            <span>State</span>
            <select onChange={(event) => pickState(event.target.value)} value={code} {...fieldFlags(errors, ["receiver_state_invalid"], "pkr-us-state-error")}>
              <option value="">Choose the state</option>
              {US_STATE_OPTIONS.map((state) => (
                <option data-no-translate key={state.code} value={state.code}>{state.name}</option>
              ))}
            </select>
            <FieldError codes={errors} id="pkr-us-state-error" show={["receiver_state_invalid"]} />
          </label>
          {code && (
            <label className="pkr-field">
              <span>City</span>
              {cityListed ? (
                <select onChange={(event) => pickCity(event.target.value)} value={draft.receiverCity} {...fieldFlags(errors, ["receiver_city_required"], "pkr-us-city-error")}>
                  <option value="">Choose the city</option>
                  {cities.filter((city) => city !== OTHER_CITY).map((city) => (
                    <option data-no-translate key={city} value={city}>{city}</option>
                  ))}
                  <option value={OTHER_CITY}>Other city</option>
                </select>
              ) : (
                <input autoComplete="address-level2" maxLength={80} onChange={(event) => update({ receiverCity: event.target.value })} value={draft.receiverCity} {...fieldFlags(errors, ["receiver_city_required"], "pkr-us-city-error")} />
              )}
              <FieldError codes={errors} id="pkr-us-city-error" show={["receiver_city_required"]} />
            </label>
          )}
          {code && (
            <>
              <label className="pkr-field">
                <span>Street (optional)</span>
                <input autoComplete="address-line1" maxLength={200} onChange={(event) => update({ receiverStreet: event.target.value })} value={draft.receiverStreet} />
              </label>
              <label className="pkr-field">
                <span>ZIP code (optional)</span>
                <input autoComplete="postal-code" inputMode="numeric" maxLength={10} onChange={(event) => update({ receiverZip: typeZip(event.target.value) })} value={draft.receiverZip} {...fieldFlags(errors, ["receiver_zip_invalid"], "pkr-us-zip-error")} />
                <FieldError codes={errors} id="pkr-us-zip-error" show={["receiver_zip_invalid"]} />
              </label>
            </>
          )}
          {oneArrival && code && (
            <div className={`pkr-arrival ${far ? "far" : ""}`} role="status">
              <Plane aria-hidden="true" size={20} />
              <div>
                <strong data-no-translate>{arrivesInText(oneArrival.city, lang)}</strong>
                {far && <span data-no-translate>{farNote(oneArrival.city, lang, draft.startedBy)}</span>}
              </div>
              {far && <Truck aria-hidden="true" className="pkr-arrival-mail" size={20} />}
            </div>
          )}
        </div>
        <FieldError codes={errors} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        <div className="pkr-actions">
          <button className="primary-button" onClick={() => continueFrom("usa", usaErrors, "pays")} type="button">Continue</button>
        </div>
      </section>
    );
  }

  if (step === "pays") {
    const picked = payChoiceOf(draft);
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("pays")}
        <h2 className="pkr-handoff-q" id="pkr-pays-q">Who pays?</h2>
        <div aria-labelledby="pkr-pays-q" className="pkr-handoff" role="group">
          {(["me", "other"] as const).map((choice) => (
            <button aria-pressed={picked === choice} className={`pkr-handoff-card ${picked === choice ? "active" : ""}`} key={choice} onClick={() => tapPayer(choice)} type="button">
              <span aria-hidden="true" className="pkr-handoff-icon">{choice === "me" ? <Wallet size={30} /> : <Users size={30} />}</span>
              <span className="pkr-handoff-words">
                <strong>{choice === "me" ? "I pay" : "The other person pays"}</strong>
              </span>
              <span aria-hidden="true" className="pkr-handoff-go">{picked === choice ? <Check size={20} strokeWidth={3.5} /> : <ChevronRight size={20} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>
        <p className="pkr-hint">You pay the business, not Laawol.</p>
        <FieldError codes={shown("pays", [])} show={["payer_invalid"]} />
      </section>
    );
  }

  if (step === "items") {
    const count = pieceCount(draft.lines);
    const otherLines = draft.lines.filter((line): line is Extract<BasketLine, { type: "other" }> => line.type === "other");
    const errors = shown("items", itemErrors);
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("items")}
        <h2>What are you sending?</h2>
        {catalog.items.length > 0 && (
          <div className="pkr-catalog">
            <CatalogItemRows items={catalog.items} lang={lang} lines={draft.lines} onLines={setLines} weightUnit="lb" />
          </div>
        )}
        {catalog.categories.length > 0 && (
          <WeightCategoriesGroup categories={catalog.categories} lang={lang} lines={draft.lines} onLines={setLines} onUpdateLine={updateLine} weightUnit="lb" />
        )}
        <div className="pkr-group">
          <h3 className="pkr-group-title">
            <span aria-hidden="true" className="pkr-pic pkr-pic-drawing">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" height={56} src="/box-sizes/medium.svg" width={56} />
            </span>
            <span>Packages</span>
          </h3>
          <p className="pkr-hint">Tap what is inside each package. The business sends you its price on WhatsApp.</p>
          {otherLines.map((line) => (
            <OtherLineCard
              key={line.key}
              lang={lang}
              line={line}
              onAddPhotos={(files) => addPhotos(line, files)}
              onRemove={() => setLines((lines) => lines.filter((row) => row.key !== line.key))}
              onRemovePhoto={(photoKey) => removePhoto(line.key, photoKey)}
              onUpdateLine={updateLine}
              sea={false}
              sending={sending}
              showErrors={tried === "items"}
              shownItems={errors}
              weightUnit="lb"
            />
          ))}
          <button className="secondary-button pkr-add" disabled={sending} onClick={() => setLines((lines) => addOtherLine(lines, "box"))} type="button">
            <Plus aria-hidden="true" size={16} /> Add a package
          </button>
        </div>
        <FieldError codes={errors} show={["pieces_required", "too_many_pieces", "inside_empty", "inside_invalid", "inside_quantity_invalid", "inside_paid_required", "inside_paid_invalid", "inside_other_required", "weight_invalid", "weight_kg_invalid", "unit_invalid", "quantity_invalid", "too_many_photos", "photo_invalid", "text_too_long", "category_invalid"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        <div className="pkr-actions pkr-actions-sticky">
          {count > 0 && <span className="pkr-hint pkr-actions-count" data-no-translate>{piecesCountText(count, lang)}</span>}
          <button className="primary-button" onClick={continueFromItems} type="button">Continue</button>
        </div>
      </section>
    );
  }

  if (step === "business") {
    return (
      <section className="pkr-card" ref={cardRef}>
        {top("business")}
        <h2 className="pkr-handoff-q" id="pkr-business-q">Choose a business</h2>
        {rows.length === 0 ? (
          <p className="pkr-notice" role="status">{REQUEST_ERROR_MESSAGES.to_us_route_unavailable}</p>
        ) : (
          <div aria-labelledby="pkr-business-q" className="pkr-handoff" role="group">
            {rows.map((row) => {
              const option = options.find((o) => o.businessId === row.businessId);
              const total = totalText(row, lang);
              const active = draft.businessId === row.businessId;
              return (
                <button aria-pressed={active} className={`pkr-handoff-card ${active ? "active" : ""}`} key={row.businessId} onClick={() => { update({ businessId: row.businessId }); go("review"); }} type="button">
                  <span aria-hidden="true" className="pkr-handoff-icon pkr-business-logo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {option?.profileImageUrl ? <img alt="" src={option.profileImageUrl} /> : <Store size={28} />}
                  </span>
                  <span className="pkr-handoff-words">
                    <strong data-no-translate>{row.businessName}</strong>
                    {option && <small data-no-translate>{arrivesInText(option.arrival.city, lang)}</small>}
                    {option && <small data-no-translate>{dropOffInText(option.origin.city, lang)}</small>}
                    {total && <small className="pkr-business-total" data-no-translate>{total}</small>}
                  </span>
                  <span aria-hidden="true" className="pkr-handoff-go">{active ? <Check size={20} strokeWidth={3.5} /> : <ChevronRight size={20} strokeWidth={3} />}</span>
                </button>
              );
            })}
          </div>
        )}
        {error && <p className="customer-field-error" role="alert">{error}</p>}
      </section>
    );
  }

  // step === "review": the last look, each answer with its own way back.
  if (!chosen || !chosenRow) {
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>Choose a business.</p>
        <button className="secondary-button" onClick={() => go(rows.length > 1 ? "business" : "items")} type="button">Back</button>
      </section>
    );
  }
  const far = livesFar(draft.receiverState, chosen.arrival);
  const total = totalText(chosenRow, lang);
  const hours = hoursLines(chosen.dropoff.hours, lang);
  return (
    <section className="pkr-card" ref={cardRef}>
      {top("review")}
      <header className="pkr-business">
        <span aria-hidden="true" className="pkr-business-badge"><Store size={20} /></span>
        <div>
          <strong data-no-translate>{chosen.businessName}</strong>
        </div>
      </header>
      <h2>Check your request</h2>
      <div className="pkr-review">
        <div className="pkr-review-row">
          <div>
            <span className="pkr-review-mode"><MapPin aria-hidden="true" size={18} /><strong data-no-translate>{dropOffLine(chosen.dropoff.label, chosen.origin.city, lang)}</strong></span>
            <span data-no-translate>{chosen.dropoff.address}</span>
            {hours.length > 0 && <span className="pkr-hours" data-no-translate>{hours.join(" · ")}</span>}
          </div>
        </div>
        <div className="pkr-review-row">
          <div>
            <span className="pkr-review-mode"><Plane aria-hidden="true" size={18} /><strong data-no-translate>{arrivesInLine(chosen.arrival.city, lang)}</strong></span>
            {far && <span data-no-translate>{farNote(chosen.arrival.city, lang, draft.startedBy)}</span>}
          </div>
        </div>
        <div className="pkr-review-row">
          <div>
            <small>Who pays?</small>
            <span className="pkr-review-mode">{payChoiceOf(draft) === "me" ? <Wallet aria-hidden="true" size={18} /> : <User aria-hidden="true" size={18} />}<span>{payChoiceOf(draft) === "me" ? "I pay" : "The other person pays"}</span></span>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("pays")} type="button">Change</button>
        </div>
        <div className="pkr-review-row">
          <div>
            <small>The people</small>
            <span data-no-translate>{`${countryFlag(origin?.code || "GN")} ${draft.senderName.trim()} → ${countryFlag("US")} ${draft.receiverName.trim()}`}</span>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("guinea")} type="button">Change</button>
        </div>
        <div className="pkr-review-row">
          <div>
            <small>What you are sending</small>
            <span data-no-translate>{piecesCountText(pieceCount(draft.lines), lang)}</span>
            {total && <strong data-no-translate>{total}</strong>}
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("items")} type="button">Change</button>
        </div>
      </div>
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      <p className="pkr-hint pkr-trust">Nothing to pay now. You pay the business, not Laawol.</p>
      <div className="pkr-actions">
        <button className="primary-button pkr-big" data-loading={sending} disabled={sending} onClick={() => void send()} type="button">
          {uploading ? "Uploading photos..." : sending ? "Sending request..." : "Send"}
        </button>
      </div>
    </section>
  );
}
