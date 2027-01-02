"use client";

import { HandledCountdown } from "@/components/handled-countdown";
import { HandledResult } from "@/components/handled-result";
import { words as handledWords } from "@/lib/laawol-handles";
import { OfferArrival } from "@/components/offer-arrival";
import { PageVideo } from "@/components/page-video";
import { AskPhotoUpload } from "@/components/ask-photo-upload";
import { BusinessPhoneLine } from "@/components/business-phone-line";
import { LaawolCallButtons } from "@/components/laawol-call-buttons";
import { showsLaawolCall } from "@/lib/laawol-calls";
import { phoneSignInWords, showsPhoneSignIn } from "@/lib/business-phone";
import { GetAppBanner } from "@/components/get-app-banner";
import { paymentNote } from "@/lib/package-form-copy";
import { LinkNotWorking } from "@/components/link-not-working";
import { linkIsDead } from "@/lib/link-not-working";
import { BargainBlock } from "@/components/bargain-block";
import { TalkButton } from "@/components/request-messages";
import { askFailureOf, askPayload as bargainAskPayload, type AskFailure } from "@/lib/package-bargain";
import { ForAllNote, PriceRaiseNote, SavingNote } from "@/components/price-clarity";
import { PerKgOffer, WeighNote } from "@/components/per-kg";
import { perKgUnknownText } from "@/lib/package-per-kg";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { CheckCircle2, Clock3, MapPin, Phone, RefreshCw, Star, Store } from "lucide-react";

import { functions } from "@/lib/firebase";
import { currentWebLanguage } from "@/lib/language";
import { dayChoices, windowText, windowsForDay } from "@/lib/package-compare";
import { readAskSent } from "@/lib/package-ask-form";
import {
  ANSWER_MAX,
  ASK_POLL_MS,
  EMPTY_WHEN,
  OFFER_BADGE_TEXT,
  OFFER_LABEL_TEXT,
  OFFER_SORTS,
  OFFER_SORT_LABELS,
  answerPayload,
  answeredText,
  askAgainPayload,
  askQueryLink,
  askRefusal,
  askScreen,
  cancelPayload,
  chooseButtonText,
  choosePayload,
  chooseWhenPayload,
  chooseWhenProblems,
  chosenLocation,
  chosenPlanText,
  chosenSteps,
  endedText,
  deadlinesText,
  isoMs,
  loadPayload,
  mayChoose,
  offerBadges,
  offerIsQuiet,
  offerLabel,
  offerMetaText,
  offerPickupText,
  offerPriceText,
  questionFromText,
  readAskView,
  requestLink,
  serverNowMs,
  shouldPoll,
  sortOffers,
  switchNoteText,
  timeLeftText,
  whenHeadingText,
  youChoseText,
  leavesOutText,
  leftOutText,
  offerName,
  questionText,
  questionWantsPhoto,
  questionWantsWords,
  takesText,
  type AskOffer,
  type AskView,
  type ChooseWhen,
  type OfferSort,
} from "@/lib/package-ask";
import { requestSummaryText } from "@/lib/package-box";
import { carName } from "@/lib/package-cars";
import {
  REQUEST_ERROR_MESSAGES,
  countryName,
  hoursLines,
  moneyText,
  plannedDayText,
  requestFailure,
  type Lang,
} from "@/lib/package-requests";
import { piecesCountText } from "@/lib/package-compare";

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

type Busy = "" | "choose" | "ask_again" | "cancel" | `answer:${string}`;

function itemsText(view: AskView, lang: Lang): string {
  const summary = requestSummaryText(view.pieces, lang) || piecesCountText(view.pieces.length, lang);
  // The cars by name ("2015 Toyota Camry"), after the counts.
  const cars = view.pieces.map((piece) => (piece.car ? carName(piece.car) : "")).filter(Boolean);
  return cars.length ? `${summary} (${cars.join(", ")})` : summary;
}

function modeText(view: AskView): string {
  return view.shipMode === "air" ? "By air" : "By sea";
}

/**
 * The page the ask's WhatsApp button opens: customer.laawoldigital.com/a/<token>
 * (docs/ASK_BUSINESSES.md §8.4-8.6). The token is the capability; no sign-in.
 * One card per business with its price, then the day and time of the business
 * the customer chooses, then "You chose ...", or "These prices have ended".
 * Opens on the server's answer and refreshes every 30 s while the ask is open.
 */
/** The cancel question opens at the foot of a long list: bring it on screen, once, when it appears. */
function showWhenMounted(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "center" });
}

/**
 * `signedIn`: a real account (not a guest session). The ask's signed-in owner gets every company's phone; a guest
 * sees "Sign in to see their phone number" and `onSignIn` opens the sign-in sheet on this same page
 * (docs/BUSINESS_NUMBERS.md).
 */
export function PackageAskPage({ token, signedIn = false, onSignIn }: { token: string; signedIn?: boolean; onSignIn?: () => void }) {
  const lang = currentWebLanguage();
  const [view, setView] = useState<AskView | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [sort, setSort] = useState<OfferSort>("price");
  // "Laawol gets my best price": the other prices stay folded under the one sent.
  const [showOthers, setShowOthers] = useState(false);
  const [choosingId, setChoosingId] = useState("");
  const [when, setWhen] = useState<ChooseWhen>(EMPTY_WHEN);
  const [switching, setSwitching] = useState(false);
  const [dead, setDead] = useState(false);
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // A clock tick so "time left" moves between refreshes.
  const [, setTick] = useState(0);
  const inFlight = useRef(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (!quiet) {
        setLoading(true);
        setLoadError("");
      }
      try {
        const result = await call<{ ask?: unknown; callsEnabled?: unknown; callsOn?: unknown }>("getPackageRequestByToken", loadPayload(token));
        const read = readAskView(result?.ask);
        // The call switch may come on the answer itself rather than on the ask (docs/LAAWOL_CALLS.md).
        const next = read && { ...read, callsEnabled: read.callsEnabled || result?.callsEnabled === true, callsOn: read.callsOn || result?.callsOn === true || result?.callsEnabled === true };
        if (!next) {
          if (!quiet) {
            setDead(true);
            setLoadError(REQUEST_ERROR_MESSAGES.ask_not_found);
          }
          return;
        }
        setView(next);
        setFetchedAt(Date.now());
      } catch (err) {
        if (!quiet) {
          const failure = requestFailure(err);
          setDead(linkIsDead(failure.reason, token));
          setLoadError(failure.reason === "ask_not_found" ? REQUEST_ERROR_MESSAGES.ask_not_found : failure.message);
        }
      } finally {
        inFlight.current = false;
        if (!quiet) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Signed in on this page (or the session arrived after the first answer): ask again once, so the owner gets the
  // company phones now rather than at the next refresh.
  const phonesAsked = useRef(false);
  const wantsPhones = signedIn && view !== null && !view.phonesForAccount;
  useEffect(() => {
    if (!wantsPhones || phonesAsked.current) return;
    phonesAsked.current = true;
    void load(true);
  }, [wantsPhones, load]);

  // News while the ask is open: every 30 s, never while the tab is hidden, and at once when it comes back.
  const status = view?.status ?? null;
  useEffect(() => {
    if (status !== "open") return;
    const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (shouldPoll({ status: "open" }, hidden())) void load(true);
    }, ASK_POLL_MS);
    const onVisible = () => {
      if (!hidden()) void load(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, load]);

  const screen = view ? askScreen(view) : "prices";
  const showing = screen === "chosen" && switching ? "prices" : screen;
  const choosing = view?.offers.find((offer) => offer.requestId === choosingId) ?? null;

  // The new screen's heading takes the focus.
  const headingKey = `${showing}|${choosing ? choosing.requestId : ""}`;
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: false });
  }, [headingKey, loading]);

  const nowMs = view ? serverNowMs(view, fetchedAt, Date.now()) : Date.now();
  const sorted = useMemo(() => (view ? sortOffers(view.offers, sort) : []), [view, sort]);
  const badges = useMemo(() => (view ? offerBadges(view.offers) : {}), [view]);
  const perKgOffer = view?.offers.find((offer) => offer.perKg && offer.state === "priced")?.perKg;
  // Server clock minus this device's, fixed per answer (so the countdown's timer is not restarted every render).
  const offsetMs = useMemo(() => (view ? serverNowMs(view, fetchedAt, fetchedAt) - fetchedAt : 0), [view, fetchedAt]);

  async function run(action: Busy, work: () => Promise<void>) {
    setBusy(action);
    setError("");
    try {
      await work();
    } catch (err) {
      const failure = requestFailure(err);
      const refusal = askRefusal(failure.reason);
      if (refusal.changed) setChanged(true);
      setError(refusal.message || failure.message);
      if (refusal.reload) {
        setChoosingId("");
        await load(true);
      }
    } finally {
      setBusy("");
    }
  }

  function startChoosing(offer: AskOffer) {
    setError("");
    setChanged(false);
    setWhen({ ...EMPTY_WHEN, locationId: offer.when.locations.length === 1 ? offer.when.locations[0].id : "" });
    setChoosingId(offer.requestId);
  }

  async function choose() {
    if (!view || !choosing) return;
    const problems = chooseWhenProblems(view.handoff, choosing.when, when);
    if (problems.length > 0) {
      setError(REQUEST_ERROR_MESSAGES[problems[0]] ?? REQUEST_ERROR_MESSAGES.window_invalid);
      return;
    }
    await run("choose", async () => {
      await call("confirmPackageEstimate", choosePayload(token, choosing, chooseWhenPayload(view.handoff, choosing.when, when)));
      setChoosingId("");
      setSwitching(false);
      setChanged(false);
      await load(true);
    });
  }

  async function askAgain() {
    await run("ask_again", async () => {
      const result = readAskSent(await call<unknown>("confirmPackageEstimate", askAgainPayload(token)));
      if (!result) {
        await load(true);
        return;
      }
      window.location.assign(askQueryLink(result.token));
    });
  }

  async function cancelAsk() {
    await run("cancel", async () => {
      await call("confirmPackageEstimate", cancelPayload(token));
      setCancelling(false);
      await load(true);
    });
  }

  /** "Ask for a better price" to one business: "" when sent, else the refusal in words. */
  async function askBetter(offer: AskOffer, cents: number): Promise<AskFailure | null> {
    try {
      await call("askBetterPrice", bargainAskPayload({ requestId: offer.requestId, cents, token, askId: view?.id }));
      await load(true);
      return null;
    } catch (err) {
      const failure = requestFailure(err);
      const refusal = askRefusal(failure.reason);
      if ((failure.reason.startsWith("bargain_") && failure.reason !== "bargain_too_low") || refusal.reload) await load(true);
      return askFailureOf({ ...failure, message: refusal.message || failure.message });
    }
  }

  async function sendAnswer(offer: AskOffer, questionId: string) {
    const text = (answers[questionId] ?? "").trim();
    if (!text) {
      setError(REQUEST_ERROR_MESSAGES.answer_required);
      return;
    }
    await run(`answer:${questionId}`, async () => {
      await call("confirmPackageEstimate", answerPayload(token, offer.requestId, questionId, text));
      setAnswers((all) => ({ ...all, [questionId]: "" }));
      await load(true);
    });
  }

  // ---------------------------------------------------------------------------

  if (loading && !view) {
    return (
      <div className="customer-service-loading" role="status">
        <span className="loading-spinner" />
        Loading your prices...
      </div>
    );
  }
  if (dead || !token.trim()) return <LinkNotWorking />;
  if (loadError || !view) {
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>{loadError || REQUEST_ERROR_MESSAGES.ask_not_found}</p>
        <button className="secondary-button" onClick={() => void load()} type="button"><RefreshCw aria-hidden="true" size={16} /> Retry</button>
      </section>
    );
  }

  const endsMs = isoMs(view.endsAt);
  const left = timeLeftText(endsMs, nowMs, lang);
  const country = countryName(view.destination, lang);
  const errorLine = error && <p className="customer-field-error" role="alert">{error}</p>;

  // ---- Day and time of the business chosen ---------------------------------
  if (choosing && showing === "prices") {
    const zone = choosing.when.timeZone;
    const location = chosenLocation(choosing.when, when);
    const collect = view.handoff === "collect";
    const days = collect ? dayChoices(null, zone, lang, Date.now(), true) : location ? dayChoices(location.hours, zone, lang) : [];
    const dateKey = collect ? when.pickupDate : when.plannedDate;
    const windows = windowsForDay({ handoff: view.handoff, hours: location?.hours, dateKey, zone });
    const windowValue = collect ? when.pickupWindow : when.plannedWindow;
    const switchingNow = Boolean(view.chosen);
    const ready = chooseWhenProblems(view.handoff, choosing.when, when).length === 0;
    return (
      <section className="pkr-card pkr-ask" aria-busy={busy === "choose"}>
        <button className="text-button pkr-back" disabled={busy !== ""} onClick={() => { setChoosingId(""); setError(""); }} type="button">Back to prices</button>
        <h1 className="pkr-ask-title" data-no-translate ref={headingRef} tabIndex={-1}>{whenHeadingText(view.handoff, choosing.businessName, lang)}</h1>
        <p className="pkr-sent-total" data-no-translate>{offerPriceText(choosing, lang)}</p>
        <SavingNote clarity={choosing.clarity} lang={lang} totalCents={choosing.totalCents} />
        <ForAllNote clarity={choosing.clarity} />
        {leftOutText(choosing, lang) && <p className="pkr-banner warn" data-no-translate role="status">{leftOutText(choosing, lang)}</p>}
        {choosing.declined.length > 0 && <p className="pkr-banner warn" data-no-translate role="status">{leavesOutText(choosing, lang)}</p>}
        {choosing.perKg && <WeighNote known={choosing.perKg.tenths !== null} />}
        <PriceRaiseNote lang={lang} perKg={choosing.perKg} raises={choosing.raises} totalCents={choosing.totalCents} />
        {view.photoAskOpen && <AskPhotoUpload askToken={token} lang={lang} onAdded={() => void load(true)} />}
      {changed && <p className="pkr-banner warn" role="status">The price changed. Check it, then choose.</p>}
        {!collect && choosing.when.locations.length > 1 && (
          <label className="pkr-field">
            <span>Drop-off location</span>
            <select onChange={(event) => setWhen({ ...when, locationId: event.target.value, plannedDate: "", plannedWindow: "" })} value={when.locationId}>
              <option value="">Choose a location</option>
              {choosing.when.locations.map((spot) => (
                <option data-no-translate key={spot.id} value={spot.id}>{spot.label}</option>
              ))}
            </select>
          </label>
        )}
        {!collect && location && (
          <div className="pkr-place">
            <MapPin aria-hidden="true" size={18} />
            <div>
              <strong data-no-translate>{location.label}</strong>
              <span data-no-translate>{location.address}</span>
              <span className="pkr-hours" data-no-translate>{hoursLines(location.hours, lang).join(" · ")}</span>
            </div>
          </div>
        )}
        {collect && (
          <div className="pkr-place">
            <MapPin aria-hidden="true" size={18} />
            <div>
              <small>Pickup address</small>
              <span data-no-translate>{view.pickupAddress}</span>
            </div>
          </div>
        )}
        {(collect || location) && (
          <div className="pkr-group">
            <label className="pkr-field">
              <span>Day</span>
              <select
                onChange={(event) => setWhen(collect ? { ...when, pickupDate: event.target.value, pickupWindow: "" } : { ...when, plannedDate: event.target.value, plannedWindow: "" })}
                value={dateKey}
              >
                <option value="">Choose a day</option>
                {days.map((day) => (
                  <option data-no-translate disabled={!day.open} key={day.key} value={day.key}>{day.label}</option>
                ))}
              </select>
            </label>
            {dateKey && (
              <fieldset className="pkr-segments">
                <legend>Time window</legend>
                {windows.map((slot) => (
                  <label className={windowValue === slot.value ? "active" : ""} key={slot.value}>
                    <input
                      checked={windowValue === slot.value}
                      name="pkr-ask-window"
                      onChange={() => setWhen(collect ? { ...when, pickupWindow: slot.value } : { ...when, plannedWindow: slot.value })}
                      type="radio"
                    />
                    <span data-no-translate>{windowText(slot.value, lang)}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {dateKey && windows.length === 0 && <p className="pkr-hint" role="status">No time left that day. Pick another day.</p>}
            {collect && (
              <label className="pkr-field">
                <span>Note for the driver (optional)</span>
                <input maxLength={300} onChange={(event) => setWhen({ ...when, pickupNote: event.target.value })} value={when.pickupNote} />
              </label>
            )}
          </div>
        )}
        <p className="pkr-hint" data-no-translate>{paymentNote(lang)}</p>
        {errorLine}
        <div className="pkr-actions">
          <button className="primary-button" data-loading={busy === "choose"} disabled={busy !== "" || !ready} onClick={() => void choose()} type="button">
            {busy === "choose" ? "Saving..." : <span data-no-translate>{chooseButtonText(choosing.businessName, switchingNow, lang)}</span>}
          </button>
        </div>
      </section>
    );
  }

  // ---- Chosen ---------------------------------------------------------------
  if (showing === "chosen" && view.chosen) {
    const chosen = view.chosen;
    const plan = chosenPlanText(chosen, view, lang);
    const others = view.offers.filter((offer) => offer.requestId !== chosen.requestId && mayChoose(view, offer));
    return (
      <section className="pkr-card pkr-sent pkr-ask">
        <CheckCircle2 aria-hidden="true" className="pkr-sent-icon" size={40} />
        <h1 className="pkr-ask-title" data-no-translate ref={headingRef} tabIndex={-1}>{youChoseText(chosen.businessName, lang)}</h1>
        {plan && <p className="pkr-hint" data-no-translate>{plan}</p>}
        <div className="pkr-ask-facts">
          {chosen.totalCents !== null && (
            <p><span>{chosen.perKg?.tenths === null ? "Price" : "Total"}</span> <strong data-no-translate>{perKgUnknownText(chosen.perKg, lang) || moneyText(chosen.totalCents, lang)}</strong></p>
          )}
          <p><span>Request code</span> <strong data-no-translate>{chosen.code}</strong></p>
          {chosen.perKg && <WeighNote known={chosen.perKg.tenths !== null} />}
          <p className="pkr-hint" data-no-translate>{paymentNote(lang)}</p>
        </div>
        <h2>What happens next</h2>
        <ol className="pkr-steps">
          {chosenSteps(chosen.businessName, lang).map((step) => (
            <li key={step.title}>
              <strong data-no-translate>{step.title}</strong>
              <span data-no-translate>{step.text}</span>
            </li>
          ))}
        </ol>
        {/* Calls through Laawol first when the switch is on (docs/LAAWOL_CALLS.md); else today's number line. */}
        <LaawolCallButtons
          askToken={token}
          businessId={chosen.businessId}
          businessName={chosen.businessName}
          callsEnabled={view.callsEnabled}
          className="pkr-chosen-phone"
          country={countryName(view.destination, lang)}
          lang={lang}
          phone={chosen.businessPhone}
          phoneE164={chosen.businessPhoneE164}
          source="chosen"
          variant="card"
        />
        {errorLine}
        <div className="pkr-actions pkr-ask-actions">
          {chosen.token && <a className="primary-button" href={requestLink(chosen.token)}>See your request</a>}
          {view.canSwitch && others.length > 0 && (
            <button className="secondary-button" onClick={() => { setSwitching(true); setError(""); }} type="button">Choose another business</button>
          )}
        </div>
        {view.canSwitch && <p className="pkr-hint" data-no-translate>{switchNoteText(chosen.businessName, lang)}</p>}
      </section>
    );
  }

  // ---- Ended or cancelled ---------------------------------------------------
  if (showing === "ended" || showing === "cancelled") {
    const cancelled = showing === "cancelled";
    const noPrices = view.endReason === "no_prices";
    return (
      <section className="pkr-card pkr-ask">
        {!cancelled && endsMs > 0 && <small className="pkr-ask-ended" data-no-translate>{endedText(endsMs, lang)}</small>}
        <h1 className="pkr-ask-title" ref={headingRef} tabIndex={-1}>
          {cancelled ? "You cancelled this request" : noPrices ? "No business sent a price" : "These prices have ended"}
        </h1>
        <p className="pkr-lede">
          {cancelled
            ? "The businesses were told. Your package details are saved."
            : noPrices
              ? "Nobody answered in time. Your package details are saved."
              : "You didn't choose a business in time. Your package details are saved."}
        </p>
        <div className="pkr-ask-box column">
          <strong data-no-translate>{itemsText(view, lang)}</strong>
          <span data-no-translate>{country}</span>
          <span>{modeText(view)}</span>
        </div>
        {view.offers.some((offer) => offer.totalCents !== null) && (
          <ul className="pkr-ask-list" aria-label="Prices that ended">
            {sortOffers(view.offers, "price").filter((offer) => offer.totalCents !== null).map((offer) => (
              <li className="pkr-ask-row" key={offer.requestId}>
                <span data-no-translate>{offer.businessName}</span>
                <strong data-no-translate>{offerPriceText(offer, lang)}</strong>
              </li>
            ))}
          </ul>
        )}
        {errorLine}
        <div className="pkr-actions pkr-ask-actions">
          {view.nextAskToken ? (
            <a className="primary-button" href={askQueryLink(view.nextAskToken)}>See your new prices</a>
          ) : (
            view.canAskAgain && (
              <button className="primary-button" data-loading={busy === "ask_again"} disabled={busy !== ""} onClick={() => void askAgain()} type="button">
                {busy === "ask_again" ? "Asking..." : "Ask again"}
              </button>
            )
          )}
          {noPrices && <a className="secondary-button" href="/?service=barrel">Start a new request</a>}
        </div>
        {view.canAskAgain && !view.nextAskToken && (view.namesHidden
          ? <p className="pkr-hint">Sends the same request again. Nothing to retype.</p>
          : <p className="pkr-hint">Sends the same request to the same businesses. Nothing to retype.</p>)}
      </section>
    );
  }

  // ---- Your prices -----------------------------------------------------------
  // Company names are hidden and none sent a price yet: nothing to sort or choose (docs/HIDE_BUSINESS_NAMES.md).
  const stillAsking = view.namesHidden === true && view.pricedCount <= 0;
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.3): a countdown, then one price.
  const handling = view.handling && view.status === "open" && !switching ? view.handling : null;
  const handledWaiting = handling?.phase === "waiting";
  const handledOffer = handling?.phase === "result" && handling.result ? view.offers.find((offer) => offer.requestId === handling.result?.requestId) ?? null : null;
  const listHidden = handledOffer !== null && !showOthers;
  return (
    <section className="pkr-card pkr-ask" aria-busy={loading}>
      {switching && (
        <button className="text-button pkr-back" onClick={() => { setSwitching(false); setError(""); }} type="button">Back</button>
      )}
      {!handling && <PageVideo pageId="prices" row />}
      {handling && (handledWaiting || handledOffer) ? (
        <header className="pkr-ask-head">
          <h1 className="pkr-ask-title" data-no-translate ref={headingRef} tabIndex={-1}>{handledWaiting ? handledWords(lang).waitingTitle : handledWords(lang).yourPrice}</h1>
          <p className="pkr-hint" data-no-translate>{[itemsText(view, lang), country].filter(Boolean).join(" · ")}</p>
        </header>
      ) : (
      <header className="pkr-ask-head">
        <h1 className="pkr-ask-title" ref={headingRef} tabIndex={-1}>Your prices</h1>
        <p className="pkr-lede" data-no-translate>{answeredText(view, lang)}</p>
        <p className="pkr-hint" data-no-translate>{[itemsText(view, lang), country].filter(Boolean).join(" · ")}</p>
        {deadlinesText(view, isoMs(view.answerBy), endsMs, lang) && <p className="pkr-hint" data-no-translate>{deadlinesText(view, isoMs(view.answerBy), endsMs, lang)}</p>}
        {left && !stillAsking && (
          <p className="pkr-ask-left"><Clock3 aria-hidden="true" size={16} /> <span data-no-translate>{left}</span></p>
        )}
      </header>
      )}
      {handledWaiting && handling && (
        <HandledCountdown
          askToken={token}
          callPhoneE164={handling.callPhoneE164}
          callsEnabled={view.callsEnabled}
          code={handling.code}
          deadlineMs={handling.deadlineMs}
          extended={handling.extended}
          lang={lang}
          offsetMs={offsetMs}
          pausedKind={handling.pausedKind}
          whatsappE164={handling.whatsappE164}
        />
      )}
      {handledOffer && handling?.result && (
        <HandledResult
          canAccept={mayChoose(view, handledOffer)}
          disabled={busy !== ""}
          lang={lang}
          neededDate={view.neededBy?.date}
          offer={handledOffer}
          onAccept={() => startChoosing(handledOffer)}
          onToggleOthers={() => setShowOthers((open) => !open)}
          otherCount={handling.result.otherCount}
          showingOthers={showOthers}
          tag={handling.result.tag}
        />
      )}
      {changed && <p className="pkr-banner warn" role="status">The price changed. See the new price below.</p>}
      {/* One price has no order to choose. */}
      {view.pricedCount > 1 && !listHidden && (
        <div aria-label="Sort prices" className="pkr-ask-sort" role="group">
          {OFFER_SORTS.map((key) => (
            <button aria-pressed={sort === key} className={sort === key ? "active" : ""} key={key} onClick={() => setSort(key)} type="button">{OFFER_SORT_LABELS[key]}</button>
          ))}
        </div>
      )}
      {perKgOffer && !listHidden && <WeighNote known={perKgOffer.tenths !== null} />}
      {/* Company phones are for the signed-in owner only (docs/BUSINESS_NUMBERS.md). */}
      {!handling && showsPhoneSignIn(view, signedIn) && (
        <div className="pkr-phone-signin" data-no-translate>
          <Phone aria-hidden="true" size={16} />
          <span>{phoneSignInWords(lang, view.callsOn).line}</span>
          {onSignIn && <button className="secondary-button pkr-biz-phone-button" onClick={onSignIn} type="button">{phoneSignInWords(lang).button}</button>}
        </div>
      )}
      {!listHidden && (
      <ul className="pkr-ask-cards">
        {sorted.map((offer) => {
          // "A company asks": it has no price yet, so no name and nothing else about it.
          const label = offer.anonymous ? "" : offerLabel(offer);
          const badge = badges[offer.requestId] ?? "";
          const meta = offerMetaText(offer, lang, plannedDayText);
          const pickup = offerPickupText(offer, view.handoff, lang);
          return (
            <li className={`pkr-ask-card ${offerIsQuiet(offer, mayChoose(view, offer)) ? "muted" : ""} ${offer.state === "chosen" ? "chosen" : ""}`} key={offer.requestId}>
              <div className="pkr-ask-card-top">
                <span className="pkr-compare-logo" aria-hidden="true">
                  {offer.profileImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt="" src={offer.profileImageUrl} />
                  ) : (
                    <Store size={18} />
                  )}
                </span>
                <span className="pkr-compare-body">
                  <strong data-no-translate>{offerName(offer, lang)}</strong>
                  {!offer.anonymous && !showsLaawolCall(view.callsEnabled, offer.businessPhoneE164) && <BusinessPhoneLine businessName={offer.businessName} lang={lang} phone={offer.businessPhone} phoneE164={offer.businessPhoneE164} />}
                  {meta && (
                    <small data-no-translate>
                      {offer.rating !== null && <Star aria-hidden="true" size={12} />} {meta.replace(/^★ /, "")}
                    </small>
                  )}
                  {offer.auto && offer.totalCents !== null && <small>From its price list</small>}
                </span>
                {offer.perKg && offer.state !== "declined" ? (
                  pickup && <small className="pkr-hint" data-no-translate>{pickup}</small>
                ) : offer.totalCents !== null && offer.state !== "declined" ? (
                  <span className="pkr-compare-total">
                    <strong data-no-translate>{offerPriceText(offer, lang)}</strong>
                    <SavingNote clarity={offer.clarity} lang={lang} totalCents={offer.totalCents} />
                    <ForAllNote clarity={offer.clarity} />
                    {pickup && <small data-no-translate>{pickup}</small>}
                  </span>
                ) : (
                  label && <span className="pkr-ask-label">{label === "waiting" && <Clock3 aria-hidden="true" size={14} />} {OFFER_LABEL_TEXT[label]}</span>
                )}
              </div>
              {/* Calls through Laawol (docs/LAAWOL_CALLS.md): the big Call free under the company, WhatsApp and Their number. */}
              {!offer.anonymous && showsLaawolCall(view.callsEnabled, offer.businessPhoneE164) && (
                <LaawolCallButtons
                  askToken={token}
                  businessId={offer.businessId}
                  businessName={offer.businessName}
                  callsEnabled={view.callsEnabled}
                  country={country}
                  lang={lang}
                  phone={offer.businessPhone}
                  phoneE164={offer.businessPhoneE164}
                  source="offer"
                  variant="card"
                />
              )}
              {offer.perKg && offer.state !== "declined" && <PerKgOffer lang={lang} price={offer.perKg} />}
              {offer.totalCents !== null && offer.state !== "declined" && leftOutText(offer, lang) && (
                <p className="pkr-ask-takes" data-no-translate>{leftOutText(offer, lang)}</p>
              )}
              {offer.totalCents !== null && offer.state !== "declined" && takesText(offer, lang) && (
                <p className="pkr-ask-takes" data-no-translate>{takesText(offer, lang)}</p>
              )}
              {offer.totalCents !== null && offer.state !== "declined" && <PriceRaiseNote lang={lang} perKg={offer.perKg} raises={offer.raises} totalCents={offer.totalCents} />}
              {offer.totalCents !== null && offer.state !== "declined" && <OfferArrival arrival={offer.arrival} canMeet={offer.canMeet} lang={lang} neededDate={view.neededBy?.date} />}
              {offer.note && <p className="pkr-note" data-no-translate>{offer.note}</p>}
              {offer.totalCents !== null && offer.state !== "declined" && offer.state !== "chosen" && view.status === "open" && (
                <BargainBlock disabled={busy !== ""} businessName={offer.businessName} info={offer.bargain} lang={lang} onAsk={(cents) => askBetter(offer, cents)} totalCents={offer.totalCents} />
              )}
              {offer.state !== "declined" && offer.messages && (offer.messages.open || offer.messages.count > 0) && (
                <TalkButton
                  base={{ requestId: offer.requestId, businessId: offer.businessId, token, askId: view.id }}
                  businessName={offerName(offer, lang)}
                  chosenBusiness={offer.messages.closedReason === "chosen_other" ? view.chosen?.businessName ?? "" : ""}
                  hidePhone={!view.chosen}
                  lang={lang}
                  summary={offer.messages}
                />
              )}
              {(badge || offer.state === "chosen" || mayChoose(view, offer)) && (
                <div className={`pkr-ask-card-foot${offer.perKg ? " kg" : ""}`}>
                  {offer.state === "chosen" ? <span className="pkr-tag">Your choice</span> : badge ? <span className="pkr-tag">{OFFER_BADGE_TEXT[badge]}</span> : <span />}
                  {mayChoose(view, offer) && (
                    // The label carries the business's own name, so the whole
                    // button stays out of the French pass (it turned "Company C"
                    // into "Société C") and its one word is written per language.
                    <button
                      aria-label={chooseButtonText(offer.businessName, Boolean(view.chosen), lang)}
                      className="primary-button"
                      data-no-translate
                      disabled={busy !== ""}
                      onClick={() => startChoosing(offer)}
                      type="button"
                    >
                      {offer.perKg ? (lang === "fr" ? "Choisir ce prix" : "Choose this price") : lang === "fr" ? "Choisir" : "Choose"}
                    </button>
                  )}
                </div>
              )}
              {offer.questions.map((q) => (
                <div className="pkr-ask-question" key={q.id}>
                  <small data-no-translate>{questionFromText(offerName(offer, lang), lang)}</small>
                  <p data-no-translate>{questionText(q, lang)}</p>
                  {q.answer && <p className="pkr-hint"><span>Your answer:</span> <span data-no-translate>{q.answer}</span></p>}
                  {q.photo && <p className="pkr-hint">Photo sent. Thank you.</p>}
                  {view.status === "open" && q.pieceId && questionWantsPhoto(q) && (
                    <AskPhotoUpload askToken={token} lang={lang} onAdded={() => void load(true)} target={{ requestId: offer.requestId, pieceId: q.pieceId }} />
                  )}
                  {!questionWantsWords(q) ? null : (
                    view.status === "open" && (
                      <div className="pkr-ask-answer">
                        <label className="pkr-field">
                          <span>Your answer</span>
                          <textarea
                            maxLength={ANSWER_MAX}
                            onChange={(event) => setAnswers((all) => ({ ...all, [q.id]: event.target.value }))}
                            rows={2}
                            value={answers[q.id] ?? ""}
                          />
                        </label>
                        <button className="secondary-button" data-loading={busy === `answer:${q.id}`} disabled={busy !== ""} onClick={() => void sendAnswer(offer, q.id)} type="button">
                          {busy === `answer:${q.id}` ? "Sending..." : "Send answer"}
                        </button>
                      </div>
                    )
                  )}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      )}
      {/* Below the prices, never above them: the prices are why the visitor came. */}
      <GetAppBanner askToken={token} variant="prices" />
      <p className="pkr-hint" data-no-translate>{paymentNote(lang)}</p>
      {!stillAsking && !handling && <p className="pkr-hint">When you choose, the other businesses are told for you.</p>}
      {errorLine}
      {view.canCancel && !cancelling && (
        <div className="pkr-actions">
          <button className="text-button" disabled={busy !== ""} onClick={() => setCancelling(true)} type="button">Cancel this request</button>
        </div>
      )}
      {view.canCancel && cancelling && (
        <div className="pkr-group" ref={showWhenMounted} role="group" aria-label="Cancel this request">
          <p>Cancel this request? The businesses are told and your prices end.</p>
          <div className="pkr-actions">
            <button className="secondary-button" disabled={busy !== ""} onClick={() => setCancelling(false)} type="button">Keep it</button>
            <button className="danger-button" data-loading={busy === "cancel"} disabled={busy !== ""} onClick={() => void cancelAsk()} type="button">
              {busy === "cancel" ? "Cancelling..." : "Cancel request"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
