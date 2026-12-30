"use client";

import { LaawolCallButtons } from "@/components/laawol-call-buttons";
import { NeededByPicker } from "@/components/needed-by-picker";
import { PageVideo } from "@/components/page-video";
import { neededByPayload, words as arriveWords } from "@/lib/arrive-by";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  CalendarClock,
  Check,
  ChevronRight,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Package,
  Plane,
  Repeat2,
  Scale,
  Send,
  ShieldAlert,
  Store,
  Tablet,
  UserRound,
} from "lucide-react";
import { SIZE_PRESETS } from "@/lib/package-price-list";

import { ApartmentField } from "@/components/address-autocomplete";
import { CopyValue } from "@/components/copy-value";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import { GetAppBanner } from "@/components/get-app-banner";
import { CatalogItemRows, fieldFlags } from "@/components/package-items";
import { PhonePicker } from "@/components/phone-picker";
import { QuantityStepper } from "@/components/quantity-stepper";
import { ToUsOfficeCard } from "@/components/to-us-office-card";
import { RequestPhotoStrip } from "@/components/request-photo-strip";
import { reportAdRequest } from "@/lib/ad-conversion";
import { countryFlag } from "@/lib/calling-code-catalog";
import { toUsDraftFields, type TypedPhone } from "@/lib/request-draft";
import { useRequestDraft } from "@/lib/use-request-draft";
import { functions } from "@/lib/firebase";
import { currentWebLanguage } from "@/lib/language";
import { buildCatalog, compareRows, totalText, type BasketLine, type CompareRow } from "@/lib/package-compare";
import { LANG_SWITCH_EVENT } from "@/lib/package-draft-store";
import { INSIDE_CONDITIONS, INSIDE_LIMIT, isCondition, modelGiven, numbersOnly, readPaidIn, type InsideCondition, type InsideElectronicId, type PaidCurrency } from "@/lib/package-inside";
import { progressText } from "@/lib/package-progress";
import { REQUEST_ERROR_MESSAGES, REQUEST_LIMITS, countryName, e164, hoursLines, newIdempotencyKey, requestFailure, type PhotoDraft } from "@/lib/package-requests";
import { ensureRequestSession, uploadRequestPhoto } from "@/lib/request-photo";
import {
  APARTMENT_MAX,
  CONTENT_LABELS,
  CONTENT_ROWS,
  TO_US_ERROR_STEP,
  US_COUNTRY_ID,
  arrivalCities,
  arrivesSentence,
  asRequestOption,
  bringItText,
  chooseStarter,
  contentCount,
  contentPieceCount,
  contentsLines,
  contentsProblems,
  dropoffShareText,
  electronicsIn,
  emptyToUsDraft,
  farQuestionText,
  forgetToUsDraft,
  fromOriginText,
  guineaProblems,
  keepToUsDraft,
  livesFar,
  mailingPayerText,
  originName,
  payChoiceOf,
  payerFor,
  placeText,
  pricesProblems,
  receiverAddressLine,
  setContentCount,
  stateCode,
  shownCompany,
  tellSenderText,
  toUsPayload,
  toUsProgress,
  typeZip,
  usaProblems,
  whatsAppShareLink,
  wishCardText,
  wishForState,
  asksWeight,
  setContentWeight,
  toggleWeightUnknown,
  weightLine,
  wishLine,
  type ContentId,
  type Side,
  type ToUsAnswer,
  type ToUsDraft,
  type ToUsOption,
  type ToUsStep,
  wantsInside,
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
  /** A guest: the company and its office stay hidden until it sends a price. */
  hidden: boolean;
  office: string;
  address: string;
  officePhone: string;
  originCity: string;
  hours: string[];
};

function FieldError({ codes, show, id }: { codes: string[]; show: string[]; id?: string }) {
  const code = show.find((c) => codes.includes(c));
  if (!code) return null;
  return <small className="customer-field-error" id={id} role="alert">{REQUEST_ERROR_MESSAGES[code]}</small>;
}

/** A flag as a picture (the system's flag emoji, as everywhere on the site). */
function Flag({ code, size = "md" }: { code: string; size?: "sm" | "md" | "lg" }) {
  return <span aria-hidden="true" className={`tus-flag tus-flag-${size}`}>{countryFlag(code)}</span>;
}

/** What each one-tap weight looks like. */
const WEIGHT_PICTURES: Record<string, string> = { small_bag: "👜", suitcase: "🧳", big_box: "📦" };

/** The pictures of the contents rows: the box drawing the site already has, emoji for the rest, icons where no emoji fits. */
function ContentPicture({ id }: { id: ContentId }) {
  if (id === "box") {
    return (
      <span aria-hidden="true" className="tus-pic tus-pic-drawing">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" height={40} src="/box-sizes/medium.svg" width={40} />
      </span>
    );
  }
  if (id === "tablet") return <span aria-hidden="true" className="tus-pic tus-pic-icon"><Tablet size={28} /></span>;
  if (id === "other") return <span aria-hidden="true" className="tus-pic tus-pic-icon"><MoreHorizontal size={28} /></span>;
  const emoji: Partial<Record<ContentId, string>> = { bag: "👜", clothes: "👕", food: "🥭", documents: "📄", phone: "📱", laptop: "💻", electronics: "🎧" };
  return <span aria-hidden="true" className="tus-pic">{emoji[id]}</span>;
}

/**
 * The row under the site's header on every screen (owner 2026-12-19): back, "Step N of 7", a plane, and one segment
 * per step. The total never changes.
 */
function StepRow({ step, onBack, disabled = false, lang }: { step: ToUsStep | "direction"; onBack?: () => void; disabled?: boolean; lang: "en" | "fr" }) {
  const progress = toUsProgress(step);
  return (
    <div className="tus-top">
      <div className="tus-top-row">
        {onBack ? (
          <button aria-label="Back" className="tus-back" disabled={disabled} onClick={onBack} type="button"><ArrowLeft aria-hidden="true" size={22} /></button>
        ) : (
          <span aria-hidden="true" className="tus-back-space" />
        )}
        <span className="tus-step" data-no-translate>{progressText(progress, lang)}</span>
        <span aria-hidden="true" className="tus-top-plane"><Plane size={22} /></span>
      </div>
      <div aria-label={progressText(progress, lang)} aria-valuemax={progress.total} aria-valuemin={1} aria-valuenow={progress.index} className="tus-bar" data-no-translate role="progressbar">
        {Array.from({ length: progress.total }, (_, i) => <i className={i < progress.index ? "on" : ""} key={i} />)}
      </div>
    </div>
  );
}

/** A big card to tap: a picture band, two lines, a chevron. */
function ChoiceCard({ art, title, line, onClick, active = false, translateTitle = true }: { art: ReactNode; title: string; line?: string; onClick: () => void; active?: boolean; translateTitle?: boolean }) {
  return (
    <button aria-pressed={active} className={`tus-choice${active ? " active" : ""}`} onClick={onClick} type="button">
      <span aria-hidden="true" className="tus-art">{art}</span>
      <span className="tus-choice-bar">
        <span className="tus-choice-words">
          {translateTitle ? <strong>{title}</strong> : <strong data-no-translate>{title}</strong>}
          {line && <small>{line}</small>}
        </span>
        <span aria-hidden="true" className="tus-chevron">{active ? <Check size={22} strokeWidth={3} /> : <ChevronRight size={22} />}</span>
      </span>
    </button>
  );
}

const DASH = <i aria-hidden="true" className="tus-dash" />;

/**
 * Step 1 of "Send a package" when a business flies from Africa to the USA (docs/GUINEA_TO_USA.md §9.1): two big
 * picture cards. Shown only when the route has businesses.
 */
export function DirectionChoice({ answer, onFromUs, onToUs }: { answer: ToUsAnswer; onFromUs: () => void; onToUs: () => void }) {
  const lang = currentWebLanguage();
  const origin = answer.origins[0] ?? answer.options[0]?.origin ?? null;
  return (
    <section className="tus">
      <StepRow lang={lang} step="direction" />
      <h2 className="tus-title">Send a package</h2>
      <div className="tus-choices">
        <ChoiceCard
          art={<><Flag code="US" size="lg" />{DASH}<span className="tus-emoji">🚢</span>{DASH}<span className="tus-emoji">🌍</span></>}
          line="By sea or plane"
          onClick={onFromUs}
          title="From the USA to Africa"
        />
        <ChoiceCard
          art={<><Flag code={origin?.code || "GN"} size="lg" />{DASH}<span className="tus-emoji">✈️</span>{DASH}<Flag code="US" size="lg" /></>}
          line="By plane only"
          onClick={onToUs}
          title={fromOriginText(origin, lang)}
          translateTitle={false}
        />
      </div>
      <p className="tus-note"><Check aria-hidden="true" size={16} strokeWidth={3} /><span>Nothing to pay now.</span></p>
    </section>
  );
}

/**
 * Guinea -> USA by air (docs/GUINEA_TO_USA.md §9.2, redesigned 2026-12-19 from the owner's ChatGPT design plus his
 * changes): who you are, the person in Guinea, the person in the USA (and, far from the arrival city, how it reaches
 * them), who pays, what is inside (and the price paid for each electronic), the business when there are several, a
 * last look, Send. No day, no place to pick (the business's office in Conakry), no money through Laawol.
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
  const originCity = origin?.city || "Conakry";
  const originLabel = originName(origin, lang) || "Guinea";
  const options = useMemo(() => answer.options.filter((option) => option.origin.id === originId), [answer.options, originId]);
  const requestOptions = useMemo(() => options.map(asRequestOption), [options]);
  const [step, setStep] = useState<ToUsStep | "sent">(initial?.step ?? "who");
  const [draft, setDraft] = useState<ToUsDraft>(() => initial?.draft ?? emptyToUsDraft(originId));
  const [tried, setTried] = useState<ToUsStep | "">("");
  const [refusals, setRefusals] = useState(0);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState<SentSnapshot | null>(null);
  // "Other city" at the end of the city list opens a text box (a city the list does not have, or one kept from before).
  const [typingCity, setTypingCity] = useState(() => Boolean(initial?.draft.receiverCity) && !citiesForState(initial?.draft.receiverState ?? "").includes(initial?.draft.receiverCity ?? ""));
  const idempotencyKey = useRef(newIdempotencyKey());
  const photoFiles = useRef<Record<string, File>>({});
  const uploadedFor = useRef<Record<string, string>>({});
  const cardRef = useRef<HTMLElement | null>(null);

  const arrivals = useMemo(() => arrivalCities(options), [options]);
  // One arrival city for every business: it can be said (and asked about) on the address screen already.
  const oneArrival = arrivals.length === 1 ? arrivals[0] : null;
  const catalog = useMemo(() => buildCatalog(requestOptions, "air", "lb"), [requestOptions]);
  const itemLines = useMemo(() => draft.lines.filter((line) => line.type === "item"), [draft.lines]);
  const rows = useMemo(
    () => compareRows(requestOptions, { countryId: US_COUNTRY_ID, mode: "air", lines: itemLines.length ? itemLines : [], handoff: "bring_in", quotes: [] }),
    [requestOptions, itemLines],
  );
  const soleRow = rows.length === 1 ? rows[0] : null;
  const chosenRow: CompareRow | null = rows.find((row) => row.businessId === (draft.businessId || soleRow?.businessId || "")) ?? null;
  const chosen: ToUsOption | null = options.find((option) => option.businessId === chosenRow?.businessId) ?? null;
  // A total only when every piece is priced by the list (anything inside waits for the business's price).
  const priceOf = (row: CompareRow | null) => (row && contentPieceCount(draft.contents) === 0 && itemLines.length > 0 ? totalText(row, lang) : "");

  const itemErrors = contentsProblems(draft.contents, itemLines);
  const priceErrors = pricesProblems(draft.contents);
  const guineaErrors = guineaProblems(draft);
  const usaErrors = usaProblems(draft, oneArrival);
  const shown = (at: ToUsStep, own: string[]) => (tried === at ? [...own, ...serverErrors] : serverErrors);
  const reader: Side | "" = draft.startedBy;

  // What is typed is kept on our servers as it goes (docs/UNSENT_REQUESTS.md).
  const typedPhones = useRef<{ sender?: TypedPhone; receiver?: TypedPhone }>({});
  const unsent = useRequestDraft({
    form: "to_us",
    lang: lang === "fr" ? "fr" : "en",
    firstStep: "who",
    step,
    fields: toUsDraftFields({
      draft,
      originName: originLabel,
      originCallingCountry: origin?.callingCountry || "GN",
      businessName: draft.businessId ? chosenRow?.businessName ?? "" : "",
      phones: typedPhones.current,
    }),
  });

  useEffect(() => {
    if (refusals === 0) return;
    cardRef.current?.querySelector(".customer-field-error")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [refusals]);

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

  function setCount(id: ContentId, n: number) {
    setServerErrors([]);
    setError("");
    setDraft((d) => ({ ...d, contents: setContentCount(d.contents, id, n) }));
  }

  function setWeight(typed: string) {
    update({ contents: setContentWeight(draft.contents, typed) });
  }

  function setPrice(id: InsideElectronicId, patch: { paid?: string; currency?: PaidCurrency; model?: string; condition?: InsideCondition }) {
    setServerErrors([]);
    setError("");
    setDraft((d) => ({
      ...d,
      contents: {
        ...d.contents,
        ...(patch.paid !== undefined ? { paid: { ...d.contents.paid, [id]: patch.paid } } : {}),
        ...(patch.currency !== undefined ? { currency: { ...d.contents.currency, [id]: patch.currency } } : {}),
        ...(patch.condition !== undefined ? { condition: { ...d.contents.condition, [id]: patch.condition } } : {}),
        ...(patch.model !== undefined ? { model: { ...d.contents.model, [id]: patch.model } } : {}),
      },
    }));
  }

  function go(next: ToUsStep | "sent") {
    setTried("");
    setError("");
    setStep(next);
  }

  const hasElectronics = electronicsIn(draft.contents).length > 0;
  const severalBusinesses = rows.length > 1 && !viaBusiness;

  function back(from: ToUsStep) {
    if (from === "who") return onBack();
    if (from === "review") return go(severalBusinesses ? "business" : hasElectronics ? "prices" : "items");
    if (from === "business") return go(hasElectronics ? "prices" : "items");
    if (from === "prices") return go("items");
    const at = ["who", "guinea", "usa", "pays", "items"].indexOf(from);
    go((["who", "guinea", "usa", "pays", "items"] as ToUsStep[])[Math.max(0, at - 1)]);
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

  /** Continue was refused: the screen moves to the first thing missing (it can be far above or below the button). */
  function refuse(at: ToUsStep, problems: string[]) {
    unsent.refused(at, problems);
    setTried(at);
    setRefusals((n) => n + 1);
  }

  function continueFrom(at: ToUsStep, problems: string[], next: ToUsStep) {
    if (problems.length > 0) {
      refuse(at, problems);
      return;
    }
    go(next);
  }

  function afterPrices() {
    // One business: it is the answer (nothing to choose); the screen keeps its number.
    if (!severalBusinesses) {
      update({ businessId: viaBusiness ? draft.businessId || rows[0]?.businessId || "" : rows[0]?.businessId ?? "" });
      go("review");
      return;
    }
    go("business");
  }

  function continueFromItems() {
    if (itemErrors.length > 0) {
      refuse("items", itemErrors);
      return;
    }
    if (hasElectronics) {
      go("prices");
      return;
    }
    afterPrices();
  }

  function continueFromPrices() {
    if (priceErrors.length > 0) {
      refuse("prices", priceErrors);
      return;
    }
    afterPrices();
  }

  function pickState(code: string) {
    const keepCity = citiesForState(code).includes(draft.receiverCity);
    setTypingCity(false);
    update({ receiverState: code, receiverCity: keepCity ? draft.receiverCity : "", handoverWish: wishForState(draft.handoverWish, code, oneArrival) });
  }

  function pickCity(value: string) {
    if (value === OTHER_CITY) {
      setTypingCity(true);
      update({ receiverCity: "" });
      return;
    }
    update({ receiverCity: value });
  }

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = REQUEST_LIMITS.photosPerPiece - draft.photos.length;
    const added: PhotoDraft[] = Array.from(files).slice(0, Math.max(0, room)).map((file) => {
      const key = `tus-photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      photoFiles.current[key] = file;
      return { key, path: "", previewUrl: URL.createObjectURL(file), status: "ready" as const };
    });
    update({ photos: [...draft.photos, ...added] });
  }

  /** The photos not yet in the chosen business's folder go up first (the same rule as the other direction). */
  async function uploadPhotos(photos: PhotoDraft[], businessId: string): Promise<{ photos: PhotoDraft[]; failed: boolean }> {
    let failed = false;
    const next: PhotoDraft[] = [];
    for (const photo of photos) {
      if (photo.status !== "ready" || (photo.path && uploadedFor.current[photo.key] === businessId)) {
        next.push(photo);
        continue;
      }
      const file = photoFiles.current[photo.key];
      if (!file) {
        failed = true;
        next.push({ ...photo, status: "error" });
        continue;
      }
      try {
        const path = await uploadRequestPhoto(businessId, file);
        uploadedFor.current[photo.key] = businessId;
        next.push({ ...photo, path, status: "ready" });
      } catch {
        failed = true;
        next.push({ ...photo, status: "error" });
      }
    }
    return { photos: next, failed };
  }

  async function send() {
    if (!chosen || sending) return;
    const problems = [...guineaErrors, ...usaErrors, ...itemErrors, ...priceErrors];
    if (problems.length > 0 || !draft.startedBy || !draft.payer) {
      const first: ToUsStep = !draft.startedBy ? "who" : guineaErrors.length ? "guinea" : usaErrors.length ? "usa" : !draft.payer ? "pays" : itemErrors.length ? "items" : "prices";
      unsent.refused(step, !draft.startedBy ? ["started_by_invalid"] : problems.length > 0 ? problems : ["payer_invalid"]);
      setTried(first);
      setStep(first);
      return;
    }
    setSending(true);
    setError("");
    try {
      await ensureRequestSession();
      let photos = draft.photos;
      if (photos.length > 0) {
        setUploading(true);
        const uploaded = await uploadPhotos(photos, chosen.businessId);
        setUploading(false);
        photos = uploaded.photos;
        setDraft((d) => ({ ...d, photos }));
        if (uploaded.failed) {
          unsent.refused(step, ["photo_invalid"]);
          setServerErrors(["photo_invalid"]);
          setError(REQUEST_ERROR_MESSAGES.photo_invalid);
          setStep("items");
          return;
        }
      }
      const result = await call<{ code: string; token: string }>(
        "submitPackageRequest",
        { ...toUsPayload({ ...draft, photos }, chosen, { lang, idempotencyKey: idempotencyKey.current, viaBusiness }), draftId: unsent.draftId() },
      );
      unsent.sent();
      setSent({
        code: String(result.code ?? ""),
        token: String(result.token ?? ""),
        startedBy: draft.startedBy === "receiver" ? "receiver" : "sender",
        senderName: draft.senderName.trim(),
        senderPhone: draft.senderPhone,
        businessName: shownCompany(chosen, lang),
        hidden: chosen.companyHidden,
        office: chosen.dropoff.label,
        address: chosen.dropoff.address,
        officePhone: chosen.dropoff.phoneE164,
        originCity: chosen.origin.city,
        hours: hoursLines(chosen.dropoff.hours, lang),
      });
      forgetToUsDraft(deviceStore());
      reportAdRequest();
      go("sent");
    } catch (err) {
      const failure = requestFailure(err);
      unsent.refused(step, failure.reasons);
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

  const continueButton = (onClick: () => void) => (
    <button className="primary-button tus-continue" onClick={onClick} type="button">
      <span>Continue</span> <ArrowRight aria-hidden="true" size={20} />
    </button>
  );

  if (options.length === 0) {
    return (
      <section className="tus" role="alert">
        <p className="tus-band">{REQUEST_ERROR_MESSAGES.to_us_route_unavailable}</p>
        <button className="secondary-button" onClick={onBack} type="button">Back</button>
      </section>
    );
  }

  // ---- 09 Request sent ------------------------------------------------------
  if (step === "sent" && sent) {
    const share = sent.startedBy === "receiver" && !sent.hidden
      ? whatsAppShareLink(sent.senderPhone, dropoffShareText({ office: sent.office, address: sent.address, originCity: sent.originCity, code: sent.code }, lang))
      : "";
    return (
      <section className="tus tus-sent pkr-sent-one" ref={cardRef}>
        <div className="tus-sent-head">
          <span aria-hidden="true" className="pkr-sent-tick"><Check size={30} strokeWidth={3} /></span>
          <h2>Request sent</h2>
        </div>
        <p className="tus-sent-business" data-no-translate>{sent.businessName}</p>
        <div className="tus-card pkr-sent-code">
          <div>
            <span>Your request code</span>
            <strong data-no-translate>{sent.code}</strong>
          </div>
          <CopyValue label="Copy code" value={sent.code} />
        </div>
        {sent.hidden ? (
          <div className="tus-card tus-next">
            <h3>What happens next</h3>
            <ol>
              <li><Banknote aria-hidden="true" size={22} /><span>The company sends you its price.</span></li>
              <li><Check aria-hidden="true" size={22} strokeWidth={3} /><span>You say yes.</span></li>
              <li><MapPin aria-hidden="true" size={22} /><span>We show you where to bring the package.</span></li>
            </ol>
          </div>
        ) : (
          <ToUsOfficeCard
            address={sent.address}
            hours={sent.hours}
            office={sent.office}
            originCity={sent.originCity}
            phone={sent.officePhone}
            title={sent.startedBy === "receiver" ? tellSenderText(sent.senderName, sent.office, sent.originCity, lang) : bringItText(sent.office, sent.originCity, lang)}
          />
        )}
        {share && (
          <a className="tus-whatsapp" href={share} rel="noopener noreferrer" target="_blank">
            <MessageCircle aria-hidden="true" size={22} /> <span>Send the address on WhatsApp</span>
          </a>
        )}
        <p className="tus-note"><Banknote aria-hidden="true" size={18} /><span>You pay the business, not Laawol.</span></p>
        <GetAppBanner variant="sent" />
        <a className="pkr-sent-see" href={`/e/${sent.token}`}>
          See your request <ArrowRight aria-hidden="true" size={18} />
        </a>
      </section>
    );
  }

  // ---- 02 Where are you now? ------------------------------------------------------
  if (step === "who") {
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("who")} step="who" />
        <PageVideo pageId="to_us" row />
        {/* One plain question, one big flag each: arrows and boxes here looked like the "which way" cards of step 1 (owner 12/21). */}
        <h2 className="tus-title" id="tus-who-q">Where are you now?</h2>
        <div aria-labelledby="tus-who-q" className="tus-choices tus-choices-where" role="group">
          <ChoiceCard
            active={draft.startedBy === "sender"}
            art={<Flag code={origin?.code || "GN"} size="lg" />}
            line="I have the package"
            onClick={() => tapStarter("sender")}
            title={lang === "fr" ? `Je suis en ${originLabel}` : `I am in ${originLabel}`}
            translateTitle={false}
          />
          <ChoiceCard
            active={draft.startedBy === "receiver"}
            art={<Flag code="US" size="lg" />}
            line="Someone is sending it to me"
            onClick={() => tapStarter("receiver")}
            title="I am in the USA"
          />
        </div>
        <FieldError codes={shown("who", [])} show={["started_by_invalid", "origin_invalid"]} />
        <p className="pkr-kept-note">We keep what you type so we can help you if you don't finish.</p>
      </section>
    );
  }

  // ---- 03 The person in Guinea ---------------------------------------------
  if (step === "guinea") {
    const errors = shown("guinea", guineaErrors);
    const me = draft.startedBy === "sender";
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("guinea")} step="guinea" />
        <h2 className="tus-title" data-no-translate>
          {me ? (lang === "fr" ? `Vous envoyez depuis la ${originLabel}` : `You send from ${originLabel}`) : (lang === "fr" ? `La personne en ${originLabel}` : `The person in ${originLabel}`)}
        </h2>
        <div className="tus-band">
          <Flag code={origin?.code || "GN"} size="lg" />
          <div>
            <strong>{me ? "You send" : "This person sends"}</strong>
            <span data-no-translate>{originCity}</span>
          </div>
        </div>
        <label className="pkr-field">
          <span>{me ? "Your name" : "Their name"}</span>
          <input autoComplete={me ? "name" : "off"} maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ senderName: event.target.value })} value={draft.senderName} {...fieldFlags(errors, ["sender_name_required"], "tus-gn-name-error")} />
          <FieldError codes={errors} id="tus-gn-name-error" show={["sender_name_required"]} />
        </label>
        <CustomerPhoneField
          error={errors.includes("sender_phone_invalid") ? REQUEST_ERROR_MESSAGES.sender_phone_invalid : undefined}
          id="tus-gn-phone"
          initialCountryCode={origin?.callingCountry || "GN"}
          key={`gn-phone-${draft.startedBy}`}
          label={me ? "Your WhatsApp number" : "Their WhatsApp number"}
          onChange={(value) => update({ senderPhone: value })}
          onTyped={(typed) => { typedPhones.current.sender = typed; }}
          value={draft.senderPhone}
        />
        <FieldError codes={errors} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {continueButton(() => continueFrom("guinea", guineaErrors, "usa"))}
      </section>
    );
  }

  // ---- 04 The person in the USA --------------------------------------------
  if (step === "usa") {
    const errors = shown("usa", usaErrors);
    const me = draft.startedBy === "receiver";
    const code = stateCode(draft.receiverState);
    const cities = citiesForState(code).filter((city) => city !== OTHER_CITY);
    const cityListed = !typingCity && (!draft.receiverCity || cities.includes(draft.receiverCity));
    const far = oneArrival ? livesFar(code, oneArrival) : false;
    const near = Boolean(oneArrival && code && !far);
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("usa")} step="usa" />
        <h2 className="tus-title">{me ? "You receive in the USA" : "The person in the USA"}</h2>
        {oneArrival && (
          <div className="tus-band">
            <Flag code="US" size="lg" />
            <strong data-no-translate>{arrivesSentence(oneArrival.city, lang)}</strong>
          </div>
        )}
        <label className="pkr-field">
          <span>{me ? "Your name" : "Their name"}</span>
          <input autoComplete={me ? "name" : "off"} maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ receiverName: event.target.value })} value={draft.receiverName} {...fieldFlags(errors, ["receiver_name_required"], "tus-us-name-error")} />
          <FieldError codes={errors} id="tus-us-name-error" show={["receiver_name_required"]} />
        </label>
        <CustomerPhoneField
          error={errors.includes("receiver_phone_invalid") ? REQUEST_ERROR_MESSAGES.receiver_phone_invalid : undefined}
          id="tus-us-phone"
          initialCountryCode="US"
          key={`us-phone-${draft.startedBy}`}
          label={me ? "Your phone" : "Their phone"}
          onChange={(value) => update({ receiverPhone: value })}
          onTyped={(typed) => { typedPhones.current.receiver = typed; }}
          value={draft.receiverPhone}
        />
        <div className="tus-pair">
          <label className="pkr-field">
            <span>State</span>
            <select autoComplete="address-level1" onChange={(event) => pickState(event.target.value)} value={code} {...fieldFlags(errors, ["receiver_state_invalid"], "tus-us-state-error")}>
              <option value="">Choose</option>
              {US_STATE_OPTIONS.map((state) => (
                <option data-no-translate key={state.code} value={state.code}>{state.name}</option>
              ))}
            </select>
          </label>
          <label className="pkr-field">
            <span>City</span>
            {cityListed ? (
              <select disabled={!code} onChange={(event) => pickCity(event.target.value)} value={draft.receiverCity} {...fieldFlags(errors, ["receiver_city_required"], "tus-us-city-error")}>
                <option value="">Choose</option>
                {cities.map((city) => (
                  <option data-no-translate key={city} value={city}>{city}</option>
                ))}
                <option value={OTHER_CITY}>Other city</option>
              </select>
            ) : (
              <select onChange={(event) => pickCity(event.target.value)} value={OTHER_CITY}>
                {cities.map((city) => (
                  <option data-no-translate key={city} value={city}>{city}</option>
                ))}
                <option value={OTHER_CITY}>Other city</option>
              </select>
            )}
          </label>
        </div>
        <FieldError codes={errors} id="tus-us-state-error" show={["receiver_state_invalid"]} />
        {!cityListed && (
          <label className="pkr-field">
            <span>Type the city</span>
            <input autoComplete="address-level2" autoFocus maxLength={80} onChange={(event) => update({ receiverCity: event.target.value })} value={draft.receiverCity} {...fieldFlags(errors, ["receiver_city_required"], "tus-us-city-error")} />
          </label>
        )}
        <FieldError codes={errors} id="tus-us-city-error" show={["receiver_city_required"]} />
        <label className="pkr-field">
          <span>Street (optional)</span>
          <input autoComplete="address-line1" maxLength={200} onChange={(event) => update({ receiverStreet: event.target.value })} value={draft.receiverStreet} />
        </label>
        <ApartmentField id="tus-us-apartment" maxLength={APARTMENT_MAX} onChange={(value) => update({ receiverApartment: value })} value={draft.receiverApartment} />
        <label className="pkr-field tus-zip">
          <span>ZIP code (optional)</span>
          <input autoComplete="postal-code" inputMode="numeric" maxLength={10} onChange={(event) => update({ receiverZip: typeZip(event.target.value) })} value={draft.receiverZip} {...fieldFlags(errors, ["receiver_zip_invalid"], "tus-us-zip-error")} />
          <FieldError codes={errors} id="tus-us-zip-error" show={["receiver_zip_invalid"]} />
        </label>
        {oneArrival && code && (
          <div className="tus-wish" role="group" aria-labelledby="tus-wish-q">
            <h3 data-no-translate id="tus-wish-q">{far ? farQuestionText(oneArrival.city, reader, lang) : arrivesSentence(oneArrival.city, lang)}</h3>
            {(["pickup", "mail"] as const).filter((wish) => far || wish === "pickup").map((wish) => {
              const words = wishCardText(wish, oneArrival.city, reader, lang);
              const active = near ? wish === "pickup" : draft.handoverWish === wish;
              return (
                <button aria-pressed={active} className={`tus-wish-card${active ? " active" : ""}`} disabled={near} key={wish} onClick={() => update({ handoverWish: wish })} type="button">
                  <span aria-hidden="true" className="tus-wish-art">{wish === "pickup" ? <Store size={28} /> : <Mail size={28} />}</span>
                  <span className="tus-choice-words">
                    <strong data-no-translate>{words.title}</strong>
                    <small data-no-translate>{words.line}</small>
                  </span>
                  <span aria-hidden="true" className={`tus-radio${active ? " on" : ""}`}>{active && <Check size={16} strokeWidth={3.5} />}</span>
                </button>
              );
            })}
            <FieldError codes={errors} show={["handover_wish_invalid"]} />
          </div>
        )}
        <FieldError codes={errors} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {continueButton(() => continueFrom("usa", usaErrors, "pays"))}
      </section>
    );
  }

  // ---- 05 Who pays? ---------------------------------------------------------
  if (step === "pays") {
    const picked = payChoiceOf(draft);
    const mine = draft.startedBy === "receiver" ? { code: "US", name: draft.receiverName } : { code: origin?.code || "GN", name: draft.senderName };
    const other = draft.startedBy === "receiver" ? { code: origin?.code || "GN", name: draft.senderName } : { code: "US", name: draft.receiverName };
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("pays")} step="pays" />
        <h2 className="tus-title" id="tus-pays-q">Who pays?</h2>
        <div aria-labelledby="tus-pays-q" className="tus-choices" role="group">
          {(["me", "other"] as const).map((choice) => {
            const who = choice === "me" ? mine : other;
            return (
              <button aria-pressed={picked === choice} className={`tus-row-card${picked === choice ? " active" : ""}`} key={choice} onClick={() => tapPayer(choice)} type="button">
                <Flag code={who.code} size="lg" />
                <span className="tus-choice-words">
                  <strong>{choice === "me" ? "I pay" : "The other person pays"}</strong>
                  <small data-no-translate>{who.name.trim()}</small>
                </span>
                <span aria-hidden="true" className="tus-chevron">{picked === choice ? <Check size={22} strokeWidth={3} /> : <ChevronRight size={22} />}</span>
              </button>
            );
          })}
        </div>
        <div className="tus-band tus-band-line">
          <Banknote aria-hidden="true" size={22} />
          <div>
            <span>You pay the business, not Laawol.</span>
            {draft.handoverWish === "mail" && <span data-no-translate>{mailingPayerText(lang)}</span>}
          </div>
        </div>
        <FieldError codes={shown("pays", [])} show={["payer_invalid"]} />
      </section>
    );
  }

  // ---- 06 What's inside? ----------------------------------------------------
  if (step === "items") {
    const errors = shown("items", itemErrors);
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("items")} step="items" />
        <h2 className="tus-title">What’s inside?</h2>
        <div className="tus-items">
          {CONTENT_ROWS.map((id) => (
            <Fragment key={id}>
              <div className="tus-item">
                <ContentPicture id={id} />
                <span className="tus-item-name" data-no-translate>{CONTENT_LABELS[id][lang === "fr" ? "fr" : "en"]}</span>
                <QuantityStepper label={CONTENT_LABELS[id][lang === "fr" ? "fr" : "en"]} onChange={(n) => setCount(id, n)} value={contentCount(draft.contents, id)} />
              </div>
              {/* Right above the things to tap, before Continue refuses. */}
              {id === "bag" && wantsInside(draft.contents) && (
                <p className={errors.includes("inside_empty") ? "tus-tap-inside customer-field-error" : "tus-tap-inside"} role="status">
                  <ArrowDown aria-hidden="true" size={20} />
                  <span>Now tap what is in it too: clothes, food, a phone…</span>
                </p>
              )}
            </Fragment>
          ))}
        </div>
        {contentCount(draft.contents, "other") > 0 && (
          <label className="pkr-field">
            <span>What is it?</span>
            <input maxLength={INSIDE_LIMIT.otherText - 11} onChange={(event) => update({ contents: { ...draft.contents, otherText: event.target.value } })} value={draft.contents.otherText} {...fieldFlags(errors, ["inside_other_required"], "tus-other-error")} />
            <FieldError codes={errors} id="tus-other-error" show={["inside_other_required"]} />
          </label>
        )}
        {asksWeight(draft.contents) && (
          <div aria-labelledby="tus-weight-q" className={errors.includes("weight_required") ? "tus-card tus-weight invalid" : "tus-card tus-weight"} role="group">
            <h3 id="tus-weight-q"><Scale aria-hidden="true" size={22} /><span>How heavy is it all together?</span></h3>
            <div className="tus-weight-picks">
              {SIZE_PRESETS.map((preset) => {
                const active = !draft.contents.weightUnknown && draft.contents.weightKg.trim() === String(preset.kg);
                return (
                  <button aria-pressed={active} className={active ? "active" : ""} key={preset.id} onClick={() => setWeight(String(preset.kg))} type="button">
                    <span aria-hidden="true" className="tus-weight-picture">{WEIGHT_PICTURES[preset.id]}</span>
                    <span data-no-translate>{lang === "fr" ? preset.fr : preset.en}</span>
                    <strong data-no-translate>{`${preset.kg} kg`}</strong>
                  </button>
                );
              })}
            </div>
            <label className="pkr-field">
              <span>Or type the kilos</span>
              <input inputMode="decimal" maxLength={7} onChange={(event) => setWeight(event.target.value.replace(/[^\d.,]/g, ""))} value={draft.contents.weightKg} {...fieldFlags(errors, ["weight_kg_invalid", "weight_required"], "tus-weight-error")} />
            </label>
            <button aria-pressed={draft.contents.weightUnknown === true} className={draft.contents.weightUnknown ? "tus-weight-unknown active" : "tus-weight-unknown"} onClick={() => update({ contents: toggleWeightUnknown(draft.contents) })} type="button"><span>I don’t know</span></button>
            {draft.contents.weightUnknown && <small>The business will weigh it.</small>}
            <FieldError codes={errors} id="tus-weight-error" show={["weight_kg_invalid", "weight_required"]} />
          </div>
        )}
        {catalog.items.length > 0 && (
          <div className="tus-priced">
            <h3>Items with a set price</h3>
            <CatalogItemRows items={catalog.items} lang={lang} lines={draft.lines} onLines={setLines} weightUnit="lb" />
          </div>
        )}
        <RequestPhotoStrip
          disabled={sending}
          hint="Optional, up to 5 photos. Only the business sees them."
          limit={REQUEST_LIMITS.photosPerPiece}
          onAdd={addPhotos}
          onRemove={(key) => update({ photos: draft.photos.filter((photo) => photo.key !== key) })}
          photos={draft.photos}
        />
        <FieldError codes={errors} show={["pieces_required", "too_many_pieces", "inside_invalid", "inside_quantity_invalid", "quantity_invalid", "too_many_photos", "photo_invalid", "text_too_long", "category_invalid"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        <div className="tus-sticky">{continueButton(continueFromItems)}</div>
      </section>
    );
  }

  // ---- 06b What did you pay for it? ----------------------------------------
  if (step === "prices") {
    const errors = shown("prices", priceErrors);
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("prices")} step="prices" />
        <h2 className="tus-title">What did you pay for it?</h2>
        <p className="tus-hint">The business prices electronics on what they cost.</p>
        {electronicsIn(draft.contents).map((id) => {
          const typed = String(draft.contents.paid[id] ?? "");
          const currency = draft.contents.currency[id] ?? "GNF";
          const missing = errors.includes("inside_paid_required") && !typed.trim();
          const bad = errors.includes("inside_paid_invalid") && Boolean(typed.trim());
          const unsaid = errors.includes("inside_condition_required") && !isCondition(draft.contents.condition[id]);
          const noModel = errors.includes("inside_model_required") && !modelGiven(id, draft.contents.model[id], readPaidIn(typed, draft.contents.currency[id]));
          const label = CONTENT_LABELS[id][lang === "fr" ? "fr" : "en"];
          return (
            <div className="tus-card tus-price" key={id}>
              <div className="tus-band">
                <ContentPicture id={id} />
                <strong data-no-translate>{`${contentCount(draft.contents, id)} × ${label}`}</strong>
              </div>
              <div className="tus-pair tus-pair-price">
                <label className="pkr-field">
                  <span>{contentCount(draft.contents, id) > 1 ? "Price for one" : "Purchase price"}</span>
                  <input aria-invalid={missing || bad || undefined} className={missing || bad ? "pkr-invalid" : undefined} inputMode="decimal" maxLength={16} onChange={(event) => setPrice(id, { paid: currency === "GNF" ? event.target.value.replace(/[^\d.,\s]/g, "") : numbersOnly(event.target.value), ...(draft.contents.currency[id] ? {} : { currency: "GNF" }) })} value={typed} />
                </label>
                <label className="pkr-field">
                  <span>Currency</span>
                  <select onChange={(event) => setPrice(id, { currency: event.target.value === "USD" ? "USD" : "GNF" })} value={currency}>
                    <option data-no-translate value="GNF">GNF</option>
                    <option data-no-translate value="USD">USD ($)</option>
                  </select>
                </label>
              </div>
              {missing && <small className="customer-field-error" role="alert">Write the price you paid.</small>}
              {bad && <small className="customer-field-error" role="alert">Write the price with numbers only.</small>}
              <small>Write the real price you paid. The business can check it.</small>
              <small className="pkr-inside-cover"><ShieldAlert aria-hidden="true" size={18} /><span>If it gets lost, you cannot get back more than this price.</span></small>
              <div aria-labelledby={`tus-state-${id}`} className="pkr-field" role="group">
                <span id={`tus-state-${id}`}>New or second hand?</span>
                <div className={unsaid ? "pkr-state invalid" : "pkr-state"}>
                  {INSIDE_CONDITIONS.map((state) => {
                    const Icon = state === "new" ? BadgeCheck : Repeat2;
                    const active = draft.contents.condition[id] === state;
                    return (
                      <button aria-pressed={active} className={active ? "active" : ""} key={state} onClick={() => setPrice(id, { condition: state })} type="button">
                        <Icon aria-hidden="true" size={22} strokeWidth={1.8} />
                        <span>{state === "new" ? "Brand new" : "Second hand"}</span>
                      </button>
                    );
                  })}
                </div>
                {unsaid && <small className="customer-field-error" role="alert">Tap new or second hand.</small>}
              </div>
              {id === "phone" ? (
                <PhonePicker invalid={noModel} onChange={(words) => setPrice(id, { model: words })} value={draft.contents.model.phone ?? ""} />
              ) : (
                <label className="pkr-field">
                  <span>Which one?</span>
                  <input aria-invalid={noModel || undefined} className={noModel ? "pkr-invalid" : undefined} data-no-translate maxLength={INSIDE_LIMIT.model} onChange={(event) => setPrice(id, { model: event.target.value })} value={draft.contents.model[id] ?? ""} />
                  {noModel && <small className="customer-field-error" role="alert">Choose or write the brand and model.</small>}
                </label>
              )}
            </div>
          );
        })}
        <FieldError codes={errors} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {continueButton(continueFromPrices)}
      </section>
    );
  }

  // ---- 07 Pick a business (only with several) ------------------------------
  if (step === "business") {
    return (
      <section className="tus" ref={cardRef}>
        <StepRow lang={lang} onBack={() => back("business")} step="business" />
        <h2 className="tus-title" id="tus-business-q">Pick a business</h2>
        {rows.length === 0 ? (
          <p className="tus-band" role="status">{REQUEST_ERROR_MESSAGES.to_us_route_unavailable}</p>
        ) : (
          <div aria-labelledby="tus-business-q" className="tus-choices" role="group">
            {rows.map((row) => {
              const option = options.find((o) => o.businessId === row.businessId);
              const total = priceOf(row);
              const active = draft.businessId === row.businessId;
              return (
                // The phone sits under the card, not in it: a link cannot live inside the card's button.
                <div className="tus-row-item" key={row.businessId}>
                  <button aria-pressed={active} className={`tus-row-card${active ? " active" : ""}`} onClick={() => { update({ businessId: row.businessId }); go("review"); }} type="button">
                    <span aria-hidden="true" className="tus-logo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {option?.profileImageUrl ? <img alt="" src={option.profileImageUrl} /> : <span className="tus-emoji">✈️</span>}
                    </span>
                    <span className="tus-choice-words">
                      <strong data-no-translate>{option ? shownCompany(option, lang) : row.businessName}</strong>
                      {total ? <small className="tus-money" data-no-translate>{total}</small> : <small>Price coming</small>}
                      {option && <small data-no-translate>{arrivesSentence(option.arrival.city, lang)}</small>}
                    </span>
                    <span aria-hidden="true" className="tus-chevron">{active ? <Check size={22} strokeWidth={3} /> : <ChevronRight size={22} />}</span>
                  </button>
                  {/* Signed-in accounts only (docs/BUSINESS_NUMBERS.md); a hidden company has none. */}
                  {/* With calls on: "Need an answer now?" + Call free first (docs/LAAWOL_CALLS.md). */}
                  {option && !option.companyHidden && (
                    <LaawolCallButtons
                      businessId={option.businessId}
                      businessName={option.businessName}
                      callsEnabled={answer.callsEnabled}
                      country={countryName(option.country, lang)}
                      // The customer is in the origin country: its number (docs/LAAWOL_CALLS.md "One number per country").
                      countryId={option.origin.id}
                      lang={lang}
                      phone={option.businessPhone}
                      phoneE164={option.businessPhoneE164}
                      source="compare"
                      variant="row"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
        {error && <p className="customer-field-error" role="alert">{error}</p>}
      </section>
    );
  }

  // ---- 08 Last look ----------------------------------------------------------
  if (!chosen || !chosenRow) {
    return (
      <section className="tus" role="alert">
        <p className="tus-band">Pick a business</p>
        <button className="secondary-button" onClick={() => go(severalBusinesses ? "business" : "items")} type="button">Back</button>
      </section>
    );
  }
  const total = priceOf(chosenRow);
  const payerName = draft.payer === "receiver" ? draft.receiverName.trim() : draft.senderName.trim();
  const after = wishLine(draft.handoverWish, chosen.arrival.city, draft.receiverCity.trim(), stateCode(draft.receiverState), lang);
  const edit = (to: ToUsStep) => (
    <button className="tus-edit" disabled={sending} onClick={() => go(to)} type="button">Edit</button>
  );
  const lines = [...contentsLines(draft.contents, lang), ...itemLines.map((line) => (line.type === "item" ? `${line.quantity} × ${line.label}` : ""))].filter(Boolean);
  const neededShown = neededByPayload(draft.neededBy, Date.now());
  return (
    <section className="tus" ref={cardRef}>
      <StepRow disabled={sending} lang={lang} onBack={() => back("review")} step="review" />
      <h2 className="tus-title">Last look</h2>
      <div className="tus-card tus-review">
        <div className="tus-review-row">
          <span aria-hidden="true" className="tus-review-icon"><span className="tus-emoji">✈️</span></span>
          <div><small>By plane</small><strong data-no-translate>{`${chosen.origin.city || originCity} → ${chosen.arrival.city}`}</strong></div>
        </div>
        <div className="tus-review-row">
          <span aria-hidden="true" className="tus-review-icon"><UserRound size={22} /></span>
          <div><small>Your role</small>{draft.startedBy === "receiver" ? <strong>I am in the USA</strong> : <strong data-no-translate>{lang === "fr" ? `Je suis en ${originLabel}` : `I am in ${originLabel}`}</strong>}</div>
          {edit("who")}
        </div>
        <div className="tus-review-row">
          <span className="tus-review-icon"><Flag code={origin?.code || "GN"} /></span>
          <div><small>Sender</small><strong data-no-translate>{draft.senderName.trim()}</strong><span data-no-translate>{e164(draft.senderPhone)}</span></div>
          {edit("guinea")}
        </div>
        <div className="tus-review-row">
          <span className="tus-review-icon"><Flag code="US" /></span>
          <div>
            <small>Receiver</small>
            <strong data-no-translate>{draft.receiverName.trim()}</strong>
            <span data-no-translate>{e164(draft.receiverPhone)}</span>
            <span data-no-translate>{receiverAddressLine(draft) || placeText(draft.receiverCity, stateCode(draft.receiverState))}</span>
            {after && <span className="tus-review-after" data-no-translate>{after}</span>}
          </div>
          {edit("usa")}
        </div>
        <div className="tus-review-row">
          <span aria-hidden="true" className="tus-review-icon"><Banknote size={22} /></span>
          <div>
            <small>Who pays?</small>
            <strong><span>{payChoiceOf(draft) === "me" ? "I pay" : "The other person pays"}</span><span data-no-translate>{payerName ? ` · ${payerName}` : ""}</span></strong>
            {draft.handoverWish === "mail" && <span data-no-translate>{mailingPayerText(lang)}</span>}
          </div>
          {edit("pays")}
        </div>
        <div className="tus-review-row">
          <span aria-hidden="true" className="tus-review-icon"><Package size={22} /></span>
          <div>
            <small>Contents</small>
            {lines.map((line) => <strong data-no-translate key={line}>{line}</strong>)}
            {weightLine(draft.contents, lang) && <span data-no-translate>{weightLine(draft.contents, lang)}</span>}
            {draft.photos.length > 0 && <span data-no-translate>{lang === "fr" ? `${draft.photos.length} photo(s)` : `${draft.photos.length} photo(s)`}</span>}
          </div>
          {edit("items")}
        </div>
        <div className="tus-review-row">
          <span aria-hidden="true" className="tus-review-icon"><Store size={22} /></span>
          <div><strong data-no-translate>{shownCompany(chosen, lang)}</strong>{total ? <span className="tus-money" data-no-translate>{total}</span> : <span>Price coming</span>}</div>
          {severalBusinesses && edit("business")}
        </div>
      </div>
      <NeededByPicker disabled={sending} lang={lang} mode="air" onChange={(next) => update({ neededBy: next })} value={draft.neededBy} />
      {/* Room for one more panel above Send (another branch adds an "AI check" here): the column just grows. */}
      <div className="tus-review-extra" />
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      <p className="tus-note"><Check aria-hidden="true" size={16} strokeWidth={3} /><span>Nothing to pay now. You pay the business, not Laawol.</span></p>
      <button className="primary-button tus-send" data-loading={sending} disabled={sending} onClick={() => void send()} type="button">
        <span>{uploading ? "Uploading photos..." : sending ? "Sending request..." : "Send"}</span> {!sending && <Send aria-hidden="true" size={20} />}
      </button>
    </section>
  );
}
