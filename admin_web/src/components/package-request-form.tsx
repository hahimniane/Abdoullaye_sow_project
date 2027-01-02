"use client";

import { HandledCountdown } from "@/components/handled-countdown";
import { HowQuestion, PriorityQuestion, ReadyQuestionScreen } from "@/components/laawol-handles-choice";
import { LaawolCallButtons } from "@/components/laawol-call-buttons";
import {
  NO_CHOICE,
  NO_GATE,
  handlingPayload,
  lastScreenLine,
  loadChoice,
  offersHandling,
  readHandlesGate,
  readHandlingSent,
  saveChoice,
  words as handledWords,
  type HandledChoice,
  type HandlesGate,
  type HandlingSent,
} from "@/lib/laawol-handles";
import { deviceStorage, loadPackageOptions, type PackageAudience, readCachedPackageOptions, writeCachedPackageOptions } from "@/lib/package-request-options";
import { watchPackageAudience } from "@/lib/request-audience";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { ArrowLeft, ArrowRight, CalendarCheck, Check, CheckCircle2, ChevronRight, CreditCard, Lock, MapPin, Package, Plane, Plus, RefreshCw, Scale, Ship, Store, Trash2, Truck, Tv, X } from "lucide-react";

import { StructuredAddressFields } from "@/components/address-autocomplete";
import { CopyValue } from "@/components/copy-value";
import { GetAppBanner } from "@/components/get-app-banner";
import { EMPTY_STRUCTURED_ADDRESS, composeAddressLine, type StructuredAddress } from "@/lib/address-fields";
import { CarLineCard } from "@/components/car-line-card";
import { CountryWaitlistForm } from "@/components/country-waitlist-form";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import { countryChoices, needsWaitlist } from "@/lib/country-waitlist";
import { cameFromBarrelLink, chosenCountry, handoffTap, linkedStartCountry, quickCountries, startingBarrel } from "@/lib/package-form-start";
import { BoxLineCard } from "@/components/box-designer/box-line-card";
import { PhotoLaterBlock } from "@/components/photo-later-block";
import { PhotoReminderDialog } from "@/components/photo-reminder-dialog";
import { ItemTile, OtherLineCard, WeightCategoriesGroup, fieldFlags } from "@/components/package-items";
import { ListenButton, RequestHelpLine } from "@/components/request-step-help";
import { draftStepOfScreen, handoffScreenFor, itemsStepProblems, refusalScreen, screenOfDraftStep, sendStopScreen, setKindCount } from "@/lib/request-step-screens";
import { DirectionChoice, ToUsRequestForm } from "@/components/to-us-request-form";
import { PageVideo } from "@/components/page-video";
import { packageStepPageId } from "@/lib/page-videos";
import { fromUsStarted, linkedToUs, readToUsAnswer, takeToUsDraft, toUsCacheKey, type ToUsAnswer, type ToUsDraft, type ToUsStep } from "@/lib/to-us-route";
import { reportAdRequest } from "@/lib/ad-conversion";
import { functions } from "@/lib/firebase";
import { phoneCountryForDestination } from "@/lib/container-manifest";
import { currentWebLanguage } from "@/lib/language";
import {
  NO_FILTERS,
  SHIP_MODES,
  SORT_KEYS,
  addBoxLine,
  addCar,
  addOtherLine,
  addWeightLine,
  categoryLabel,
  includedLbText,
  itemQuantity,
  setItemQuantity,
  airOffered,
  seaOffered,
  startMode,
  barrelQuantity,
  buildCatalog,
  acceptingHeading,
  acceptingText,
  catalogWeightUnit,
  chooseCountry,
  chooseHandoff,
  chooseMode,
  compareRows,
  dayChoices,
  pickupLeavesOutBusinesses,
  pickupLeftOutText,
  departureText,
  emptySendDraft,
  handoffProblems,
  hasPhotos,
  limitedRows,
  modeOptions,
  peopleProblems,
  compareTools,
  offerableDays,
  pickupAreasLine,
  pickupFeeLine,
  pickupFeeText,
  pickupQuotePayloads,
  piecesCountText,
  pieceCount,
  pieceSummaryLines,
  ratingText,
  setBarrelQuantity,
  sentView,
  showMoreText,
  submitPayload,
  priceBreakdown,
  totalText,
  visibleRows,
  whenProblems,
  whenText,
  arrangesHandover,
  arrangeHandoverText,
  windowText,
  windowsForDay,
  type BasketLine,
  type CompareRow,
  type PhotoCarryingLine,
  type PickupQuote,
  type RowFilters,
  type SendDraft,
  type ShipMode,
  type SortKey,
} from "@/lib/package-compare";
import {
  ASK_MAX_BUSINESSES,
  allTicked,
  askErrorStep,
  ASK_ALL_PHOTOS,
  anyCompany,
  askAllHeading,
  askAllPayload,
  askAllText,
  askHeading,
  askModeApplies,
  askPayload,
  askSendLabel,
  askedNames,
  askedPlaces,
  soleBusinessId,
  compareButton,
  effectiveTicks,
  namesText,
  readAskSent,
  allSelectedText,
  sentHeading,
  selectableRows,
  sentPricesText,
  skippedNames,
  tickedRows,
  toggleAllTicks,
  toggleTick,
  type AskSent,
  type Ticks,
} from "@/lib/package-ask-form";
import { askingText, deadlinesText } from "@/lib/package-ask";
import {
  clearDraft,
  draftConflictsWithUrl,
  draftStorage,
  LANG_SWITCH_EVENT,
  draftIsOnlyFirstStep,
  loadDraft,
  markLangSwitch,
  restoreDraft,
  saveDraft,
  takeLangSwitch,
  type LoadedDraft,
} from "@/lib/package-draft-store";
import { NeededByPicker } from "@/components/needed-by-picker";
import { neededByPayload, words as arriveWords } from "@/lib/arrive-by";
import { markerFor, markerOf, moveToStep, popToEntry, startHistory, type StepHistory } from "@/lib/package-step-history";
import { DRAFT_STEPS } from "@/lib/package-draft-store";
import { progressOfScreen, progressPath, progressText } from "@/lib/package-progress";
import { modeAfterCountry, modeGap, modeTap, modeIsAsked, nearbyLabel, nearbyNote, otherModeLabel, travelWord } from "@/lib/ship-mode-choice";
import { airOnlyNote, shipModeLine, paymentNote, receiverPhoneHelp, trustLine } from "@/lib/package-form-copy";
import { photoLaterCopy, photoLaterLines, photoLineTitles, photoReminderCopy, photoReminderFor, type PhotoLine } from "@/lib/package-photo-reminder";
import { carsOnly,
  MAX_CARS,
  CAR_PHOTO_LIMIT,
  ONE_DOOR_CARS,
  type CarLine,
  carCount,
  carLineProblems,
  carSummaryLines,
  carsGoOnlyToText,
  carsOffered,
  singleBusinessCarProblem,
  singleBusinessPackagesProblem,
  CARS_ONLY_NOTICE,
} from "@/lib/package-cars";
import { BOX_PHOTO_LIMIT, boxPricesOf, lowestBoxPrices, type BoxLine } from "@/lib/package-box";
import {
  HIDES_BUSINESS_NAMES,
  REQUEST_ERROR_MESSAGES,
  REQUEST_ERROR_STEP,
  REQUEST_GENERIC_ERROR,
  REQUEST_LIMITS,
  areaText,
  countryName,
  hoursLines,
  linkedCountryId,
  newIdempotencyKey,
  requestCountries,
  requestFailure,
  selectedLocation,
  type Handoff,
  type RequestBusinessHeader,
  type RequestFieldStep,
  type RequestOption,
  barrelPriceHidden,
} from "@/lib/package-requests";
import { ensureRequestSession, uploadRequestPhoto } from "@/lib/request-photo";
import { toAfricaDraftFields, type TypedPhone } from "@/lib/request-draft";
import { useRequestDraft } from "@/lib/use-request-draft";
import { CheckingRequest, ElectronicsQuestion, ReadyCheckPanel, ReadyFixLines, RequestCheckPanel } from "@/components/request-check-panel";
import {
  NO_ROUNDS,
  READY_WAIT_MS,
  applyReadyAction,
  destinationDials,
  fixDeclined,
  fixId,
  isPhotoQuestion,
  mergeReadyQuestions,
  moveRequestCountry,
  nextRound,
  photoCheckedField,
  photoPicks,
  readReadyAnswer,
  readyApplies,
  readyRuleQuestions,
  readyBlocked,
  readySignature,
  readReadyFixes,
  receiverFacts,
  receiverKeyFor,
  applyReadyFix,
  autoFixedField,
  undoReadyFix,
  withoutFixedLines,
  type FixRecord,
  type ReadyChoice,
  type ReadyFix,
  type ReadyInput,
  type ReadyPhoto,
  type ReadyQuestion,
  type ReadyRounds,
} from "@/lib/request-ready";
import { shrinkPhotoForCheck } from "@/lib/request-photo-shrink";
import {
  CHECK_WAIT_MS,
  applyCheckAction,
  checkInputFor,
  checkSignature,
  electronicsInput,
  electronicsOpen,
  electronicsQuestion,
  electronicsSettled,
  PRICED_KINDS,
  mustAnswer,
  offeredKinds,
  readCheckResult,
  readElectronics,
  sameWords,
  wordListElectronics,
  wordListQuestions,
  type CheckChoice,
  type CheckFocus,
  type CheckInput,
  type CheckQuestion,
  type ElectronicsVerdict,
} from "@/lib/request-check";

const LOAD_TIMEOUT_MS = 20_000;

/** "pickup": the pickup address, its own screen after "Collect from me" (part of the handoff step, as in the app). */
type Step = RequestFieldStep | "pickup" | "how" | "priority" | "ready" | "compare" | "sent";

type SentRequest = { requestId: string; code: string; token: string; status: string; totalCents: number | null };

/** What an ask's "sent" screen shows (docs/ASK_BUSINESSES.md §8.3). */
type AskSnapshot = { sent: AskSent; asked: string[]; places: { name: string; area: string }[]; notAsked: string[]; cars: string[]; photoLater: boolean; modeLine: string };

type SentSnapshot = {
  result: SentRequest;
  handoff: Handoff;
  businessName: string;
  /** "Bronx, NY" (city and state only), "" when unknown. */
  area: string;
  when: string;
  place: string;
  weighs: boolean;
  /** Part of the price is known, the rest waits for the business. */
  partPriced: boolean;
  /** One line per car sent (name, runs, VIN). */
  cars: string[];
  /** A business with no hours of its own: no day or time, it contacts the customer. */
  arrange: boolean;
  /** Sent with "add the photo later": the sent screen offers the photo upload. */
  photoLater: boolean;
  /** "By air" / "By sea" (only when the customer chose between the two), or "". */
  modeLine: string;
};

type PackageRequestFormProps = {
  /** `/r/<slug>`: the business is chosen already. */
  slug?: string;
  /** A signed-in customer's name and phone fill the sender. */
  senderName?: string;
  senderPhone?: string;
  /** Chosen "pay barrels now by card" at a business that keeps card booking. */
  onPayByCard?: (option: RequestOption) => void;
  /** A guest: opens the sign-in sheet over the form. */
  onSignIn?: () => void;
  /** The old "Car transport" link: opens with one car already added (when a business here takes cars). */
  startWithCar?: boolean;
};

async function call<T>(name: string, data: Record<string, unknown>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      httpsCallable<Record<string, unknown>, T>(functions, name)(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "functions/deadline-exceeded" })), LOAD_TIMEOUT_MS);
      }),
    ]);
    return response.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Shows that a tap is waiting for an answer. */
type Waiting = (on: boolean) => void;

/** The check before Send (docs/AI_REQUEST_CHECK.md); the form waits 3 s at most (12 s with §10), this call a little longer. */
function callCheckDraft(input: CheckInput | ReadyInput, timeout = 10_000) {
  return httpsCallable<CheckInput | ReadyInput, unknown>(functions, "checkPackageRequestDraft", { timeout })(input);
}

/** §10: the call starts when the last look opens, so it may run longer than the 12 s a tap on Send waits. */
const READY_CALL_TIMEOUT_MS = 25_000;

/** One §10 check: its round, what it was asked about, and the photo keys behind its `photoIndex`. */
type ReadyRun = { round: number; sig: string; promise: Promise<{ questions: ReadyQuestion[]; fixes: ReadyFix[]; photoKeys: string[] } | null> };

/** The businesses behind the form (shared with the router's early request). */
function fetchPackageOptions(data: Record<string, unknown>) {
  return call<{ business: unknown; options: unknown[] }>("listPackageRequestOptions", data);
}

function FieldError({ codes, show, id, text }: { codes: string[]; show: string[]; id?: string; text?: string }) {
  const code = show.find((c) => codes.includes(c));
  if (!code) return null;
  return <small className="customer-field-error" id={id} role="alert">{text ?? REQUEST_ERROR_MESSAGES[code]}</small>;
}


/** How long the list of businesses may load before the spinner turns into an error with Retry. */
const OPTIONS_SAFETY_MS = 6000;
const CHOOSE_BUSINESS = "Choose a business.";
const NOBODY_THAT_WAY = "No company takes it that way. Choose the other way, or go back and change the items.";
const NOBODY_PICKS_UP = "No company picks up at that address. Try another address, or bring it in.";
const DAY_ERRORS = ["planned_date_invalid", "planned_day_closed", "pickup_date_invalid"];

const SORT_LABELS: Record<SortKey, string> = {
  best: "Best match",
  price: "Lowest price",
  rating: "Highest rated",
  soonest: "Soonest departure",
};

/**
 * The customer's "Send a package" (docs/PACKAGE_PRICE_LIST.md §6): country and
 * Sea or Air, the items (from the price lists of the businesses that ship
 * there), how the goods reach the business, a comparison with each business's
 * total, the drop-off or pickup time, then who sends and who receives. One
 * language per page, the one the language picker chose.
 *
 * Opened on a business's own link (`slug`) it skips the comparison. No card
 * is asked: the price is shown, paid at drop-off or pickup.
 */
export function PackageRequestForm({ slug = "", senderName = "", senderPhone = "", onPayByCard, onSignIn, startWithCar = false }: PackageRequestFormProps) {
  const lang = currentWebLanguage();
  const [options, setOptions] = useState<RequestOption[]>([]);
  const [business, setBusiness] = useState<RequestBusinessHeader | null>(null);
  const [loading, setLoading] = useState(true);
  // Signed in to an account or not: an account sees the companies (docs/HIDE_BUSINESS_NAMES.md rule 9).
  const [audience, setAudience] = useState<PackageAudience | null>(null);
  useEffect(() => watchPackageAudience(setAudience), []);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [step, setStep] = useState<Step>("where");
  const [draft, setDraft] = useState<SendDraft>(() => emptySendDraft({ name: senderName, phone: senderPhone }));
  // Signed in while the form was open: the account's name and phone fill what is still empty.
  useEffect(() => {
    if (!senderName && !senderPhone) return;
    setDraft((d) => (d.senderName && d.senderPhone ? d : { ...d, senderName: d.senderName || senderName, senderPhone: d.senderPhone || senderPhone }));
  }, [senderName, senderPhone]);
  // The pickup address as named fields; the draft keeps the composed line.
  const [pickupParts, setPickupParts] = useState<StructuredAddress>(() => ({ ...EMPTY_STRUCTURED_ADDRESS, streetLine: draft.pickupAddress }));
  useEffect(() => {
    // A restored or cleared draft changes the line from outside this field.
    setPickupParts((current) => (composeAddressLine(current) === draft.pickupAddress ? current : { ...EMPTY_STRUCTURED_ADDRESS, streetLine: draft.pickupAddress }));
  }, [draft.pickupAddress]);
  const [quotes, setQuotes] = useState<PickupQuote[]>([]);
  const [quotedKey, setQuotedKey] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [sort, setSort] = useState<SortKey>("best");
  const [filters, setFilters] = useState<RowFilters>(NO_FILTERS);
  const [tried, setTried] = useState<Step | "">("");
  // The customer's own answer to "Sea or Air?" (docs/SHIP_MODE_CHOICE.md): never assumed, and kept when it is not offered
  // to the chosen country so the form can say so and offer a way out.
  const [wanted, setWanted] = useState<ShipMode | "">("");
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  // The server's refusal, shown on the step it sent the customer back to.
  const errorFor = (where: string) => (error && serverErrors.some((r) => REQUEST_ERROR_STEP[r] === where) ? error : "");
  const [sending, setSending] = useState(false);
  // A car is added for the customer once, when they reach the items step.
  const [wantCar, setWantCar] = useState(startWithCar);
  // The barrel link (`?service=barrel`): one barrel is in the basket when the items step first opens on Sea.
  const [wantBarrel, setWantBarrel] = useState(() => typeof window !== "undefined" && cameFromBarrelLink(window.location.search));
  // After a country button or "Collect from me": the next question is scrolled into view once it has rendered.
  const revealNext = useRef<"" | "travel">("");
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [sent, setSent] = useState<SentSnapshot | null>(null);
  // Asking several businesses (docs/ASK_BUSINESSES.md): the gate, the ticks
  // on the compare step, the businesses of the ask being filled in, its result.
  const [askEnabled, setAskEnabled] = useState(false);
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): the server's gate, the three answers, and the sent ask.
  const [gate, setGate] = useState<HandlesGate>(NO_GATE);
  const [choice, setChoice] = useState<HandledChoice>(NO_CHOICE);
  const [handlingSent, setHandlingSent] = useState<HandlingSent | null>(null);
  // The check before Send (docs/AI_REQUEST_CHECK.md): its switch (from the options answer), the one run per
  // filled-in form, the questions on screen and which send waits behind them, and the field an answer opens.
  const [aiCheck, setAiCheck] = useState(false);
  // Calls through Laawol for this signed-in viewer (docs/LAAWOL_CALLS.md); off: rows keep the phone line.
  const [callsEnabled, setCallsEnabled] = useState(false);
  // Company names are hidden (docs/HIDE_BUSINESS_NAMES.md): the options name nobody and the server chooses who is asked.
  const [namesHidden, setNamesHidden] = useState(false);
  const checkDraftId = useRef(newIdempotencyKey());
  const checkRun = useRef<{ sig: string; promise: Promise<CheckQuestion[] | null> } | null>(null);
  const checkAsked = useRef(false);
  const [checkShown, setCheckShown] = useState<{ kind: "single" | "ask"; questions: CheckQuestion[] } | null>(null);
  const [checkFocus, setCheckFocus] = useState<CheckFocus | null>(null);
  const checkPanel = useRef<HTMLElement | null>(null);
  // "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10), only with the server's `aiReady: true`: every
  // request is checked with its photos, up to 3 rounds; the questions on screen and the photos they are about;
  // the photos the customer said are right; a "No" to the receiver's country; Send waiting with "Checking...".
  const [aiReady, setAiReady] = useState(false);
  const readyRounds = useRef<ReadyRounds>(NO_ROUNDS);
  const readyRun = useRef<ReadyRun | null>(null);
  const readySkip = useRef(false);
  const readyAnswered = useRef(new Set<string>());
  const readyPhotoKeys = useRef<string[]>([]);
  const keptPhotos = useRef(new Set<string>());
  const receiverAnswered = useRef("");
  const shrunkPhotos = useRef(new Map<string, Promise<string | null>>());
  const [readyShown, setReadyShown] = useState<{ kind: "single" | "ask"; questions: ReadyQuestion[] } | null>(null);
  const [checking, setChecking] = useState(false);
  // §10.8: lines the check moved to the right picture by itself (shown with Undo), the moves undone (never offered
  // again), the moves already made, and the last answer's moves waiting to be made on this screen.
  const [fixRecords, setFixRecords] = useState<FixRecord[]>([]);
  const undoneFixes = useRef(new Set<string>());
  const appliedFixes = useRef(new Set<string>());
  const [readyFixes, setReadyFixes] = useState<{ run: ReadyRun; fixes: ReadyFix[] } | null>(null);
  // "Is it electronic?" (§9): what is known per package line, the same in the ref for code that runs after a wait.
  const [verdicts, setVerdicts] = useState<Record<string, ElectronicsVerdict>>({});
  const verdictsNow = useRef<Record<string, ElectronicsVerdict>>({});
  const electronicsRuns = useRef(new Map<string, Promise<void>>());
  const [checkingItems, setCheckingItems] = useState(false);
  const [electronicsMust, setElectronicsMust] = useState("");
  const [ticks, setTicks] = useState<Ticks | null>(null);
  const [askSend, setAskSend] = useState<string[]>([]);
  const [askSent, setAskSent] = useState<AskSnapshot | null>(null);
  // "Show more" on a long list of businesses (never says how many are hidden).
  const [expanded, setExpanded] = useState(false);
  // "Add a photo first?" (docs/PACKAGE_REQUESTS.md "Photo reminder"): which send is waiting, which pieces, and
  // whether the customer already chose "Send without a photo" (then it never blocks this request again).
  const [photoReminder, setPhotoReminder] = useState<{ kind: "single" | "ask"; keys: string[]; titles: string[] } | null>(null);
  const skipPhotoReminder = useRef(false);
  // "Send now, add the photo later": chosen in the dialog; the request goes with `photoLater: true`.
  const photoLater = useRef(false);
  // After "Add a photo": the piece to scroll to and focus (the picker itself opens from the dialog's own tap).
  const [photoFocus, setPhotoFocus] = useState<{ key: string } | null>(null);
  // The one file input behind "Add a photo" in the dialog. It lives at the form's root, never inside the dialog
  // or an effect: iOS Safari only opens a picker from the tap itself.
  const dialogPhotoInput = useRef<HTMLInputElement | null>(null);
  const dialogPhotoKey = useRef("");
  // The form on this device (lib/package-draft-store.ts): a kept draft waiting for "Continue" or "Start over",
  // the screen it was kept at (to tell the customer's own new work from the form as it was offered), and the
  // "Add your photos again" note after a restore.
  const [resume, setResume] = useState<LoadedDraft | null>(null);
  const resumeBase = useRef<{ draft: SendDraft; step: Step } | null>(null);
  const resumeChecked = useRef(false);
  const [photosAgain, setPhotosAgain] = useState(false);
  // One key per filled-in form: a double tap or a retry after a timeout is
  // the same request (the server answers the first one again).
  const idempotencyKey = useRef(newIdempotencyKey());
  // A chosen photo stays on the device until Send: its folder is the chosen
  // business's, which is not known while the items are being added.
  const photoFiles = useRef<Record<string, File>>({});
  const uploadedFor = useRef<Record<string, string>>({});
  const cardRef = useRef<HTMLElement | null>(null);

  const viaBusiness = business !== null;
  // Laawol collects the prices: offered with both switches on, never on a company's own link.
  const handled = offersHandling({ gate, askEnabled, viaBusiness });
  const laawol = handled && choice.how === "laawol";

  function answerChoice(patch: Partial<HandledChoice>): HandledChoice {
    const next = { ...choice, ...patch };
    setChoice(next);
    saveChoice(draftStorage(), next);
    return next;
  }

  // Guinea -> USA by air (docs/GUINEA_TO_USA.md §9.1): asked first, only when a business offers the route. The
  // route's own answer is kept on the device like the other one; an older server answers with today's rows, which
  // readToUsAnswer drops (so the choice never shows there).
  const [toUs, setToUs] = useState<ToUsAnswer | null>(() => {
    // Before we know who is here: only what a guest may see.
    const kept = readCachedPackageOptions(deviceStorage(), toUsCacheKey(slug), Date.now(), "guest");
    return kept ? readToUsAnswer(kept) : null;
  });
  // "" until the customer answers (a country tapped or a kept form answers "From the USA"); "choose" after Back.
  const [direction, setDirection] = useState<"" | "choose" | "from_us" | "to_us">("");
  // A business's own link with one country fills it in by itself: that is not the customer's answer.
  const [filledCountry, setFilledCountry] = useState("");
  const [toUsFailed, setToUsFailed] = useState(false);
  const [toUsKept, setToUsKept] = useState<{ draft: ToUsDraft; step: ToUsStep } | null>(null);
  useEffect(() => {
    // A language switch reloaded the page in the middle of a Guinea -> USA form: it comes back where it was.
    const kept = takeToUsDraft(deviceStorage(), Date.now());
    if (kept) {
      setToUsKept(kept);
      setDirection("to_us");
    } else if (linkedToUs(window.location.search)) {
      // The homepage's "From: Guinea" already answered it.
      setDirection("to_us");
    }
  }, []);
  useEffect(() => {
    if (!audience) return;
    let active = true;
    fetchPackageOptions({ direction: "to_us", ...HIDES_BUSINESS_NAMES, ...(slug ? { slug } : {}) })
      .then((raw) => {
        if (!active) return;
        const answer = readToUsAnswer(raw);
        setToUs(answer);
        if (answer.options.length > 0) writeCachedPackageOptions(deviceStorage(), toUsCacheKey(slug), raw, Date.now(), audience);
      })
      .catch(() => {
        // The other direction still works; the choice just is not offered.
        if (active) setToUsFailed(true);
      });
    return () => {
      active = false;
    };
  }, [slug, audience]);
  const toUsOffered = (toUs?.options.length ?? 0) > 0;

  useEffect(() => {
    // Asked once the saved sign-in is known, and again when someone signs in or out.
    if (!audience) return undefined;
    let active = true;
    setLoadError("");
    type Answer = { business: RequestBusinessHeader | null; options: RequestOption[]; askEnabled?: boolean; aiCheck?: boolean; aiReady?: boolean; callsEnabled?: boolean };
    const apply = (result: Answer) => {
      const list = Array.isArray(result.options) ? result.options : [];
      setLoadError("");
      setOptions(list);
      setAskEnabled((result as { askEnabled?: unknown }).askEnabled === true);
      setGate(readHandlesGate(result));
      setAiCheck((result as { aiCheck?: unknown }).aiCheck === true);
      setAiReady(readyApplies(result));
      setCallsEnabled((result as { callsEnabled?: unknown }).callsEnabled === true);
      setBusiness(result.business ?? null);
      setNamesHidden(!result.business && (result as { namesHidden?: unknown }).namesHidden === true);
      if (result.business) {
        const countries = [...new Set(list.map((o) => o.country.id))];
        const only = countries.length === 1 ? countries[0] : "";
        setFilledCountry(only);
        setDraft((d) => ({ ...d, businessId: result.business?.businessId ?? "", countryId: only || d.countryId }));
      }
      // The homepage's "Compare available providers" (?to=GN) opens on that
      // destination; the customer can still change it. A link to a country
      // nobody ships to yet opens its waiting-list form.
      const linked = typeof window === "undefined" || linkedToUs(window.location.search) ? "" : linkedStartCountry(window.location.search, list, Boolean(result.business));
      if (linked) setDraft((d) => (d.countryId ? d : { ...d, countryId: linked }));
    };
    // The last answer on this device shows at once; the fresh one replaces it
    // (lib/package-request-options.ts). Without one the spinner shows as before.
    const kept = readCachedPackageOptions(deviceStorage(), slug ?? "", Date.now(), audience) as Answer | null;
    if (kept) {
      apply(kept);
      setLoading(false);
    } else {
      setLoading(true);
    }
    loadPackageOptions(slug ?? "", fetchPackageOptions, audience)
      .then((result) => {
        if (active) apply(result as Answer);
      })
      .catch((err) => {
        // With a kept answer on screen, a failed refresh changes nothing.
        if (!active || kept) return;
        const failure = requestFailure(err);
        setLoadError(failure.reason === "business_not_found" ? REQUEST_ERROR_MESSAGES.business_not_found : "We could not load the businesses. Check your connection and try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, reload, audience]);

  // Safety: the businesses list never loads forever. After 6 s with nothing on screen the spinner becomes an
  // error with Retry (the Continue button only exists once the options (and the ?to= country) are applied).
  useEffect(() => {
    if (!loading) return undefined;
    const timer = window.setTimeout(() => {
      setLoading(false);
      setLoadError((current) => current || "We could not load the businesses. Check your connection and try again.");
    }, OPTIONS_SAFETY_MS);
    return () => window.clearTimeout(timer);
  }, [loading, reload]);

  // A new screen opens at its top (the card is taller than a phone), and its
  // heading takes the focus so a screen reader starts reading there.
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

  const onlyBusinessId = business?.businessId ?? "";
  const countries = useMemo(() => requestCountries(options, lang), [options, lang]);
  // Every country is offered: where businesses ship first, then the rest.
  const choices = useMemo(() => countryChoices(options, lang, countries), [options, lang, countries]);
  // The big buttons: the countries businesses ship to now. The list below them keeps every other country.
  const quick = useMemo(() => quickCountries(choices.served), [choices.served]);
  const quickIds = useMemo(() => new Set(quick.map((country) => country.id)), [quick]);
  const listServed = useMemo(() => choices.served.filter((country) => !quickIds.has(country.id)), [choices.served, quickIds]);
  // Once a country is chosen it stands alone with "Change"; the other buttons and the list fold away.
  const [changingCountry, setChangingCountry] = useState(false);
  const pickedCountry = useMemo(() => chosenCountry(draft.countryId, choices.served, choices.others), [draft.countryId, choices.served, choices.others]);
  const countryFolded = pickedCountry !== null && !changingCountry;
  const waiting = !viaBusiness && needsWaitlist(options, draft.countryId);
  const airOk = useMemo(() => airOffered(options, draft.countryId), [options, draft.countryId]);
  const seaOk = useMemo(() => seaOffered(options, draft.countryId), [options, draft.countryId]);
  // A country whose businesses only fly (set before the customer picks, e.g. a link): leave Sea.
  useEffect(() => {
    if (draft.countryId && draft.shipMode === "sea" && !seaOk && airOk) setDraft((d) => (d.shipMode === "sea" ? { ...d, shipMode: "air" } : d));
  }, [draft.countryId, draft.shipMode, seaOk, airOk]);
  const modeOpts = useMemo(() => modeOptions(options, draft.countryId, draft.shipMode), [options, draft.countryId, draft.shipMode]);
  const modeAsked = modeIsAsked({ countryId: draft.countryId, waiting, viaBusiness, airOffered: airOk, seaOffered: seaOk });
  const gap = useMemo(() => (modeAsked ? modeGap(options, draft.countryId, wanted, lang) : null), [modeAsked, options, draft.countryId, wanted, lang]);
  // The unit the weights are asked in: the business's own on its own link, pounds when comparing
  // (each business then prices the customer's number in its own unit).
  const weightUnit = useMemo(() => catalogWeightUnit(modeOpts, viaBusiness ? onlyBusinessId : ""), [modeOpts, viaBusiness, onlyBusinessId]);
  const catalog = useMemo(() => buildCatalog(modeOpts, draft.shipMode, weightUnit), [modeOpts, draft.shipMode, weightUnit]);
  // The Car choice exists only where a business takes cars (never a dead end).
  const carsOk = useMemo(() => carsOffered(modeOpts, draft.shipMode), [modeOpts, draft.shipMode]);
  const carsAnywhere = useMemo(() => carsOffered(options), [options]);
  const canBring = modeOpts.some((o) => o.bringIn.available);
  const canCollect = modeOpts.some((o) => o.collect.available);
  const rows = useMemo(
    () => (draft.handoff ? compareRows(options, { countryId: draft.countryId, mode: draft.shipMode, lines: draft.lines, handoff: draft.handoff, quotes }) : []),
    [options, draft.countryId, draft.shipMode, draft.lines, draft.handoff, quotes],
  );
  // The tick boxes (contract §8.1): only with the gate on, not on a business's own link, and with two
  // businesses or more to choose from. Otherwise the radio list is today's.
  const askMode = !namesHidden && askModeApplies({ askEnabled, viaBusiness, rows });
  const tools = useMemo(() => compareTools(rows, draft.handoff), [rows, draft.handoff]);
  // A sort or filter that is not offered (too few rows, or no row has the data) is never applied.
  const activeSort: SortKey = tools.sorts.includes(sort) ? sort : "best";
  const activeFilters: RowFilters = useMemo(
    () => ({ picksUp: tools.filters.includes("picksUp") && filters.picksUp, coversLoss: tools.filters.includes("coversLoss") && filters.coversLoss, rated: tools.filters.includes("rated") && filters.rated }),
    [tools, filters],
  );
  const shown = useMemo(() => visibleRows(rows, activeSort, askMode ? NO_FILTERS : activeFilters), [rows, activeSort, activeFilters, askMode]);
  // Exactly one business takes it: it is the answer (nothing to sort, select or compare).
  const soleRowId = askMode || namesHidden ? "" : soleBusinessId(rows);
  // A long list shows its first rows until "Show more"; a business already chosen or ticked stays in view.
  const limited = useMemo(
    () => limitedRows(shown, expanded, askMode ? (ticks?.ids ?? []) : draft.businessId ? [draft.businessId] : []),
    [shown, expanded, askMode, ticks, draft.businessId],
  );
  // "Select all" ticks only what is on screen until the list is expanded.
  const tickScope = askMode && limited.hasMore ? limited.visibleIds : null;
  const pickable = useMemo(() => selectableRows(rows), [rows]);
  const tickedIds = useMemo(() => (askMode ? effectiveTicks(rows, ticks, tickScope) : []), [askMode, rows, ticks, tickScope]);
  const tickedSet = useMemo(() => new Set(tickedIds), [tickedIds]);
  const ticked = useMemo(() => tickedRows(shown.shown, tickedIds), [shown, tickedIds]);
  const askRows = useMemo(() => tickedRows(shown.shown, askSend), [shown, askSend]);
  const asking = step === "people" && (laawol || namesHidden || (askMode && askRows.length >= 2));
  // Who the request could go to, for the photo reminder: with names hidden, the nameless rows read as one.
  const anyOption = useMemo(() => (namesHidden || laawol ? anyCompany(modeOpts, draft.shipMode) : null), [namesHidden, laawol, modeOpts, draft.shipMode]);
  const button = useMemo(() => compareButton(ticked, pickable.length, lang), [ticked, pickable.length, lang]);
  // One business about to get the whole basket while a car is in it: it must take the car (never dropped silently).
  const soleRow: CompareRow | null = askMode ? (ticked.length === 1 ? ticked[0] : null) : (rows.find((row) => row.businessId === (draft.businessId || (viaBusiness ? onlyBusinessId : "") || soleRowId)) ?? null);
  const soleLacksCars = soleRow !== null && singleBusinessCarProblem(soleRow.option, draft.lines) !== "";
  // One business that ships cars only about to get a basket with other things in it: never dropped silently.
  const soleCarsOnlyBlocked = soleRow !== null && singleBusinessPackagesProblem(soleRow.option, draft.lines) !== "";
  // On a business's own link the business is the only one in the list.
  const chosenId = draft.businessId || (viaBusiness ? onlyBusinessId : "") || soleRowId;
  const chosen: CompareRow | null = namesHidden ? null : rows.find((row) => row.businessId === chosenId && !row.blocked) ?? null;
  const option = chosen?.option ?? null;
  const location = selectedLocation(option, draft);
  const zone = option?.timeZone || "America/New_York";
  const bringDays = useMemo(() => dayChoices(location?.hours, zone, lang), [location, zone, lang]);
  const pickupDays = useMemo(() => dayChoices(null, zone, lang, Date.now(), true), [zone, lang]);
  const handoff = draft.handoff;
  const dateKey = handoff === "collect" ? draft.pickupDate : draft.plannedDate;
  const windows = useMemo(
    () => (handoff ? windowsForDay({ handoff, hours: location?.hours, dateKey, zone }) : []),
    [handoff, location, dateKey, zone],
  );
  // Everything "What are you sending?" can fix, so its Continue stops there and Send never comes back to it
  // (lib/request-step-screens.ts). On a business's own link its car / cars-only rules are known already.
  const soleLinkOption = viaBusiness ? (modeOpts.find((o) => o.businessId === onlyBusinessId) ?? null) : null;
  const itemErrors = itemsStepProblems({ lines: draft.lines, mode: draft.shipMode, soleOption: soleLinkOption });
  const handoffErrors = handoffProblems(draft);
  const whenErrors = whenProblems(draft, option);
  const peopleErrors = peopleProblems(draft);
  const receiverCountry = phoneCountryForDestination(
    { destinationCountryId: draft.countryId, destinationCountryName: option?.country.name ?? modeOpts[0]?.country.name ?? "" },
    "US",
  );
  // Barrel prices are hidden: the Barrel button stays and says who sends the price (docs/HIDE_BARREL_PRICES.md).
  const barrelHidden = draft.shipMode === "sea" && modeOpts.some(barrelPriceHidden);
  const allBarrels = draft.lines.length > 0 && draft.lines.every((line) => line.type === "barrel");
  const shownItems = tried === "items" ? [...itemErrors, ...serverErrors] : serverErrors;
  const shownHandoff = tried === "handoff" ? [...handoffErrors, ...serverErrors] : serverErrors;
  const shownWhen = tried === "when" ? [...whenErrors, ...serverErrors] : serverErrors;
  const shownPeople = tried === "people" ? [...peopleErrors, ...serverErrors] : serverErrors;

  // What is typed is kept on our servers as it goes (docs/UNSENT_REQUESTS.md).
  const typedPhones = useRef<{ sender?: TypedPhone; receiver?: TypedPhone }>({});
  const unsent = useRequestDraft({
    form: "to_africa",
    lang: lang === "fr" ? "fr" : "en",
    firstStep: "where",
    step,
    fields: toAfricaDraftFields({
      draft,
      countryName: draft.countryId ? [...choices.served, ...choices.others].find((c) => c.id === draft.countryId)?.name ?? "" : "",
      businessName: asking ? askRows.map((row) => row.businessName).join(", ") : draft.businessId && !namesHidden ? chosen?.businessName ?? "" : "",
      shipMode: wanted || (draft.lines.length > 0 ? draft.shipMode : ""),
      receiverCountry,
      phones: typedPhones.current,
    }),
  });

  // "Weekend: your price by Monday 6:00 PM.", worked out as the last screen opens (and again on coming back to it).
  const weekendLine = useMemo(() => (step === "people" && laawol ? lastScreenLine(gate, choice.priority, Date.now(), lang) : ""), [step, laawol, gate, choice.priority, lang]);

  // The check before Send (docs/AI_REQUEST_CHECK.md): the basket as item facts only.
  const checkInput: CheckInput = useMemo(
    () => checkInputFor(draft.lines, { lang, mode: draft.shipMode, countryId: draft.countryId, draftId: checkDraftId.current, kinds: offeredKinds(draft.shipMode, { barrel: catalog.barrel, cars: carsOk }) }),
    [draft.lines, draft.shipMode, draft.countryId, lang, catalog.barrel, carsOk],
  );
  const checkSig = checkSignature(checkInput);

  /** The check for this basket, started once (the same basket reuses the same answer); null when it failed. */
  function startCheck(input: CheckInput): Promise<CheckQuestion[] | null> {
    const sig = checkSignature(input);
    if (checkRun.current?.sig === sig) return checkRun.current.promise;
    const promise = ensureRequestSession()
      .then(() => callCheckDraft(input))
      .then((response) => readCheckResult(response.data, input))
      .catch(() => null);
    checkRun.current = { sig, promise };
    return promise;
  }

  function saveVerdicts(next: Record<string, ElectronicsVerdict>) {
    verdictsNow.current = next;
    setVerdicts(next);
  }

  /**
   * "Is it electronic?" for the words under Other: asked once per line and words, when the customer leaves the field
   * (or on Continue). Never fails: after 3 s, or on an error, the word list on this device answers.
   */
  function askElectronics(): Promise<void> {
    const all = aiCheck ? electronicsInput(checkInput) : null;
    if (!all) return Promise.resolve();
    const waiting: Promise<void>[] = [];
    const fresh = all.items.filter((item) => {
      const words = sameWords(item.inside?.otherText);
      const running = electronicsRuns.current.get(`${item.id}|${words}`);
      if (running) waiting.push(running);
      return !running;
    });
    if (fresh.length > 0) {
      const input = { ...all, items: fresh };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const run = Promise.race([
        callCheckDraft(input).then((response) => readElectronics(response.data, input)).catch(() => null),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), CHECK_WAIT_MS); }),
      ]).then((result) => {
        clearTimeout(timer);
        const { checked, kinds } = result ?? wordListElectronics(input);
        const next = { ...verdictsNow.current };
        for (const item of fresh) next[item.id] = { words: sameWords(item.inside?.otherText), kind: kinds[item.id] ?? null, checked, answered: false };
        saveVerdicts(next);
      });
      for (const item of fresh) electronicsRuns.current.set(`${item.id}|${sameWords(item.inside?.otherText)}`, run);
      waiting.push(run);
    }
    return Promise.all(waiting).then(() => undefined);
  }

  /** The open "Is this a phone?" of one package, or null. */
  function electronicsQuestionFor(line: BasketLine, known: Record<string, ElectronicsVerdict> = verdicts): CheckQuestion | null {
    if (!aiCheck || draft.shipMode !== "air" || line.type !== "other" || !line.inside?.picks.includes("other")) return null;
    const verdict = known[line.key];
    return electronicsOpen(verdict, line.inside.otherText) ? electronicsQuestion(line.key, verdict.kind ?? "", line.inside.picks, lang) : null;
  }

  /** Waits for the answer, then true when a package still has an open question (the screen goes to it). */
  async function electronicsStops(wait: Waiting): Promise<boolean> {
    wait(true);
    try {
      await askElectronics();
    } finally {
      wait(false);
    }
    const open = draft.lines.find((line) => electronicsQuestionFor(line, verdictsNow.current) !== null);
    if (!open) return false;
    unsent.refused(step, ["electronics_question"]);
    setTried("items");
    setStep("items");
    setElectronicsMust(open.key);
    return true;
  }

  function answerElectronics(question: CheckQuestion, choice: CheckChoice) {
    const key = question.itemId ?? "";
    const verdict = verdictsNow.current[key];
    if (verdict) saveVerdicts({ ...verdictsNow.current, [key]: { ...verdict, answered: true } });
    setElectronicsMust("");
    if (choice.action.type === "keep") return;
    const outcome = applyCheckAction(draft.lines, question.itemId, choice.action, draft.shipMode);
    setTried("");
    setLines(() => outcome.lines);
    if (outcome.focus) setCheckFocus(outcome.focus);
  }

  // Continue was tapped with the question open: it comes into view.
  useEffect(() => {
    if (!electronicsMust || step !== "items") return;
    const all = cardRef.current?.querySelectorAll<HTMLElement>("[data-electronics-question]") ?? [];
    const section = [...all].find((node) => node.dataset.electronicsQuestion === electronicsMust);
    section?.scrollIntoView({ block: "center", behavior: "smooth" });
    section?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [electronicsMust, step]);

  // The items cannot change on the last look: the check starts as it opens, so Send rarely waits for it.
  useEffect(() => {
    if (step !== "people" || !aiCheck || aiReady || checkAsked.current || checkInput.items.length === 0) return;
    void startCheck(checkInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, aiCheck, aiReady, checkSig]);

  // ---- "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10), only with `aiReady` ----
  const destinations = useMemo(() => destinationDials(choices.served), [choices.served]);
  const checkPhotos = useMemo(() => photoPicks(draft.lines), [draft.lines]);
  const readySig = readySignature(checkSig, checkPhotos.map((p) => p.key));
  const checkKinds = offeredKinds(draft.shipMode, { barrel: catalog.barrel, cars: carsOk });

  /** The check's signature for another basket (after a move the check made itself, or its Undo). */
  function readySigFor(lines: BasketLine[]): string {
    const input = checkInputFor(lines, { lang, mode: draft.shipMode, countryId: draft.countryId, draftId: checkDraftId.current, kinds: checkKinds });
    return readySignature(checkSignature(input), photoPicks(lines).map((p) => p.key));
  }

  /** One photo, shrunk once in the background; null when it cannot go. */
  function shrunkPhoto(key: string): Promise<string | null> {
    const kept = shrunkPhotos.current.get(key);
    if (kept) return kept;
    const file = photoFiles.current[key];
    const promise = file ? shrinkPhotoForCheck(file) : Promise.resolve(null);
    shrunkPhotos.current.set(key, promise);
    return promise;
  }

  /** The next round when one is due (the first, or after a change). After round 3 a changed request is not checked. */
  function startReadyRound() {
    if (readySkip.current || checkInput.items.length === 0) return;
    const decision = nextRound(readyRounds.current, readySig);
    if (decision.action === "reuse") return;
    if (decision.action === "skip") {
      readySkip.current = true;
      return;
    }
    const round = decision.round;
    readyRounds.current = { round, due: false, sig: readySig };
    readyAnswered.current = new Set();
    const base = checkInput;
    const picks = checkPhotos.filter((p) => photoFiles.current[p.key]);
    // After "No, Guinea" for this number the server is not told it again (it would ask again).
    const typedReceiver = receiverFacts(draft.receiverPhone, receiverCountry);
    const receiver = typedReceiver && receiverKeyFor(typedReceiver, draft.countryId) !== receiverAnswered.current ? typedReceiver : undefined;
    const context = { destinations, countryId: draft.countryId };
    // The destinations this form offers: a "Yes, Sierra Leone" answers one of these ids.
    const countries = choices.served.map((country) => country.id).slice(0, 60);
    const undone = new Set(undoneFixes.current);
    const promise = (async () => {
      const shrunk = await Promise.all(picks.map((p) => shrunkPhoto(p.key)));
      const photos: ReadyPhoto[] = [];
      const photoKeys: string[] = [];
      picks.forEach((p, i) => {
        const data = shrunk[i];
        if (!data) return;
        photos.push({ itemId: p.itemId, data });
        photoKeys.push(p.key);
      });
      const input: ReadyInput = { ...base, round, photos, countries, ...(receiver ? { receiver } : {}) };
      await ensureRequestSession();
      const response = await callCheckDraft(input, READY_CALL_TIMEOUT_MS);
      const answer = readReadyAnswer(response.data, input, context);
      return answer ? { questions: answer.questions, fixes: readReadyFixes(response.data, input, undone, declinedDeviceLines()), photoKeys } : null;
    })().catch(() => null);
    const run: ReadyRun = { round, sig: readySig, promise };
    readyRun.current = run;
    // A line under the wrong picture is moved as soon as the answer comes (§10.8).
    void promise.then((answer) => {
      if (answer && answer.fixes.length > 0 && readyRun.current === run) setReadyFixes({ run, fixes: answer.fixes });
    });
  }

  /** Lines whose "Is this a phone?" the customer answered, for the words still typed: the check never moves them to a device. */
  function declinedDeviceLines(): Set<string> {
    const out = new Set<string>();
    for (const line of draft.lines) {
      const verdict = verdictsNow.current[line.key];
      if (line.type === "other" && verdict?.answered && verdict.words === sameWords(line.inside?.otherText)) out.add(line.key);
    }
    return out;
  }

  /** The moves of an answer not made yet (none undone, none made twice, none the customer already said No to). */
  function pendingFixes(fixes: readonly ReadyFix[]): ReadyFix[] {
    const declined = declinedDeviceLines();
    return fixes.filter((fix) => !appliedFixes.current.has(fixId(fix.itemId, fix.kind)) && !undoneFixes.current.has(fixId(fix.itemId, fix.kind)) && !fixDeclined(fix, declined));
  }

  // §10: the check starts as the last look opens (photos shrunk in the background), and again on coming back after a change.
  useEffect(() => {
    if (step !== "people" || !aiReady) return;
    startReadyRound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, aiReady, readySig]);

  // §10.8: the moves are made at once, keeping the line's words, count and photos. A picture that needs more (a
  // phone's price paid and model) opens that field right away; the items step's Continue waits for it.
  useEffect(() => {
    if (!readyFixes || readyRun.current !== readyFixes.run) return;
    const fixes = pendingFixes(readyFixes.fixes);
    setReadyFixes(null);
    if (fixes.length === 0 || step !== "people") return;
    let lines = draft.lines;
    const made: FixRecord[] = [];
    let open: { step: "items"; focus: CheckFocus | null } | null = null;
    for (const fix of fixes) {
      appliedFixes.current.add(fixId(fix.itemId, fix.kind));
      const out = applyReadyFix(lines, fix, draft.shipMode);
      if (!out) continue;
      lines = out.lines;
      made.push(out.record);
      if (out.step && !open) open = { step: out.step, focus: out.focus };
    }
    if (made.length === 0) return;
    // The move is the check's own, not the customer's: it does not use up a round.
    readyRounds.current = { ...readyRounds.current, sig: readySigFor(lines) };
    setServerErrors([]);
    setError("");
    // The chosen business stays: the last look shows its new total.
    setDraft((d) => ({ ...d, lines }));
    setFixRecords((current) => [...current, ...made]);
    const fixed = new Set(made.map((r) => r.itemId));
    setReadyShown((shown) => (shown ? { ...shown, questions: withoutFixedLines(shown.questions, fixed) } : shown));
    if (open) {
      setReadyShown(null);
      if (open.focus) setCheckFocus(open.focus);
      go(open.step);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyFixes]);

  /** Undo: the line goes back as it was, and that move is not offered again for this form. */
  function undoFix(record: FixRecord) {
    undoneFixes.current.add(record.id);
    const lines = undoReadyFix(draft.lines, record);
    readyRounds.current = { ...readyRounds.current, sig: readySigFor(lines) };
    setServerErrors([]);
    setError("");
    setDraft((d) => ({ ...d, lines }));
    setFixRecords((current) => current.filter((r) => r.id !== record.id));
  }

  /**
   * §10 on Send: waits for this round (12 s at most from the tap, with "Checking your request..."). Questions show
   * above Send (true: this send stops); a failed or slow check shows only this device's rule questions.
   */
  async function readyStops(kind: "single" | "ask"): Promise<boolean> {
    if (checkInput.items.length === 0) return false;
    startReadyRound();
    const run = readyRun.current;
    if (readySkip.current || !run) return false;
    setChecking(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let answer: Awaited<ReadyRun["promise"]> = null;
    try {
      answer = await Promise.race([
        run.promise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), READY_WAIT_MS);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      setChecking(false);
    }
    // Moves still to make: they are made on this screen first, and Send is tapped again.
    if (answer && pendingFixes(answer.fixes).length > 0) {
      setReadyFixes({ run, fixes: answer.fixes });
      return true;
    }
    readyPhotoKeys.current = answer?.photoKeys ?? [];
    const receiver = receiverFacts(draft.receiverPhone, receiverCountry);
    const receiverDone = Boolean(receiver) && receiverKeyFor(receiver, draft.countryId) === receiverAnswered.current;
    const rules = readyRuleQuestions({ ...checkInput, ...(receiver ? { receiver } : {}) }, { destinations, countryId: draft.countryId }, { receiverAnswered: receiverAnswered.current });
    const fixed = new Set(fixRecords.map((r) => r.itemId));
    const shown = withoutFixedLines(mergeReadyQuestions(rules, answer?.questions ?? [], { receiverAnswered: receiverDone }), fixed).filter((q) => {
      if (readyAnswered.current.has(q.id)) return false;
      const photoKey = q.photoIndex !== undefined ? readyPhotoKeys.current[q.photoIndex] : undefined;
      if (photoKey && keptPhotos.current.has(photoKey)) return false;
      // A device the customer already answered about (or the AI read as not one) is not asked again.
      const line = draft.lines.find((row) => row.key === q.itemId);
      const device = q.choices.some((c) => c.action.type === "set_kind" && PRICED_KINDS.includes(c.action.kind));
      return !(device && line?.type === "other" && electronicsSettled(verdictsNow.current[line.key], line.inside?.otherText));
    });
    if (shown.length === 0) return false;
    setReadyShown({ kind, questions: shown });
    return true;
  }

  /** The request moves to another destination ("Yes, Sierra Leone"); back to Sea or Air when that choice changes there. */
  function moveToCountry(countryId: string) {
    const air = airOffered(options, countryId);
    const sea = seaOffered(options, countryId);
    const modeThere = modeOptions(options, countryId, draft.shipMode).length > 0;
    setServerErrors([]);
    setError("");
    setQuotes([]);
    setQuotedKey("");
    setDraft((d) => moveRequestCountry(d, countryId, { onlyBusinessId, keepBusiness: viaBusiness }));
    if (air !== airOk || sea !== seaOk || !modeThere) {
      go("where");
      return;
    }
    // A pickup is priced for the new place again; comparing, the businesses there are shown.
    if (laawol) return;
    if (draft.handoff === "collect" && !namesHidden) go("pickup");
    else if (!viaBusiness && !namesHidden) go("compare");
  }

  function focusReceiverPhone() {
    window.setTimeout(() => {
      const field = cardRef.current?.querySelector<HTMLElement>("#pkr-receiver-phone");
      try {
        field?.scrollIntoView({ block: "center", behavior: "smooth" });
        field?.focus({ preventScroll: true });
      } catch {
        // The customer taps the field.
      }
    }, 60);
  }

  /** One tap on a §10 answer. A change uses up a round: coming back to the last look checks again. */
  function answerReady(question: ReadyQuestion, choice: ReadyChoice) {
    if (!readyShown) return;
    readyAnswered.current.add(question.id);
    const rest = readyShown.questions.filter((q) => q.id !== question.id);
    const keepRest = () => setReadyShown(rest.length > 0 ? { ...readyShown, questions: rest } : null);
    if (choice.action.type === "keep") {
      // "This photo is right": the request goes with photoChecked so the business sees the customer confirmed it.
      if (isPhotoQuestion(question)) {
        const key = question.photoIndex !== undefined ? readyPhotoKeys.current[question.photoIndex] : undefined;
        keptPhotos.current.add(key ?? `line:${question.itemId ?? ""}`);
      }
      keepRest();
      return;
    }
    readyRounds.current = { ...readyRounds.current, due: true };
    if (question.rule === "receiver" && choice.action.type === "focus_field") receiverAnswered.current = question.receiverKey ?? "";
    const outcome = applyReadyAction(draft.lines, question, choice.action, draft.shipMode);
    if (outcome.country) {
      setReadyShown(null);
      moveToCountry(outcome.country);
      return;
    }
    if (outcome.receiver) {
      keepRest();
      focusReceiverPhone();
      return;
    }
    const changed = outcome.lines.length !== draft.lines.length || outcome.lines.some((line, i) => line !== draft.lines[i]);
    if (changed) setLines(() => outcome.lines);
    if (outcome.photoLine) {
      setReadyShown(null);
      setPhotoFocus({ key: outcome.photoLine });
      go("items");
      return;
    }
    if (outcome.step) {
      setReadyShown(null);
      if (outcome.focus) setCheckFocus(outcome.focus);
      go(outcome.step);
      return;
    }
    keepRest();
    // A new picture can change the price: comparing, the businesses are shown again.
    if (changed && !viaBusiness && !namesHidden && !laawol) {
      setReadyShown(null);
      go("compare");
    }
  }

  /** "Send anyway" (only when nothing blocks): the request goes as it is. */
  function sendReadyAnyway() {
    if (!readyShown || readyBlocked(readyShown.questions)) return;
    for (const q of readyShown.questions) readyAnswered.current.add(q.id);
    const kind = readyShown.kind;
    setReadyShown(null);
    void (kind === "ask" ? sendAsk() : send());
  }

  /** The photo a question is about, small beside it. */
  function readyPhotoUrl(question: ReadyQuestion): string | undefined {
    const key = question.photoIndex !== undefined ? readyPhotoKeys.current[question.photoIndex] : undefined;
    if (!key) return undefined;
    for (const line of draft.lines) {
      if (!hasPhotos(line)) continue;
      const photo = line.photos.find((p) => p.key === key);
      if (photo) return photo.previewUrl || undefined;
    }
    return undefined;
  }

  /** What §10 adds to the submitted request: the photos the customer said are right, the moves not undone. */
  function readyPayload() {
    return aiReady ? { ...photoCheckedField(keptPhotos.current.size), ...autoFixedField(fixRecords) } : {};
  }

  // The §10 questions come into view with their title focused.
  useEffect(() => {
    if (!readyShown) return;
    try {
      checkPanel.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      checkPanel.current?.querySelector<HTMLElement>("#pkr-check-title")?.focus({ preventScroll: true });
    } catch {
      // The customer scrolls.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyShown === null]);

  // The pickup address belongs to "Collect from me" only (a browser Back / Forward can land here after a change).
  useEffect(() => {
    if (step === "pickup" && draft.handoff !== "collect") setStep("handoff");
  }, [step, draft.handoff]);

  // The switch changed while the form was open: the steps that compare and pick a day are not part of it any more.
  useEffect(() => {
    if (namesHidden && (step === "compare" || step === "when")) setStep("people");
  }, [namesHidden, step]);

  // Signed in on the last look: the customer now chooses the companies (a pickup asks for their fees first).
  const wasHidden = useRef(false);
  useEffect(() => {
    if (loading) return;
    if (wasHidden.current && !namesHidden && !viaBusiness && !laawol && step === "people") setStep(draft.handoff === "collect" ? "pickup" : "compare");
    wasHidden.current = namesHidden;
  }, [namesHidden, loading, viaBusiness, step, draft.handoff, laawol]);

  // The three questions exist only while the choice is offered; offered and not answered yet (a restored form),
  // "How do you want your price?" comes before the comparison and the last screen.
  useEffect(() => {
    if (loading) return;
    if (!handled && (step === "how" || step === "priority" || step === "ready")) setStep("handoff");
    else if (handled && choice.how === "" && (step === "people" || step === "compare" || step === "when")) setStep("how");
  }, [loading, handled, choice.how, step]);

  // The old car transport link: one car is added when the items step opens.
  useEffect(() => {
    if (!wantCar || step !== "items" || modeOpts.length === 0) return;
    setWantCar(false);
    if (carsOk && carCount(draft.lines) === 0) setDraft((d) => ({ ...d, lines: addCar(d.lines), businessId: viaBusiness ? d.businessId : "" }));
  }, [wantCar, step, carsOk, modeOpts.length, draft.lines, viaBusiness]);

  // The barrel link: one barrel is already in an empty basket (the customer can remove it). Asked once; by Air
  // (no barrels) it waits for a Sea basket.
  useEffect(() => {
    if (!wantBarrel || step !== "items" || modeOpts.length === 0) return;
    const start = startingBarrel({ fromBarrelLink: true, barrelOffered: catalog.barrel, lines: draft.lines });
    if (start === "wait") return;
    setWantBarrel(false);
    if (start === "add") setDraft((d) => (d.lines.length === 0 ? { ...d, lines: setBarrelQuantity(d.lines, 1), businessId: viaBusiness ? d.businessId : "" } : d));
  }, [wantBarrel, step, modeOpts.length, catalog.barrel, draft.lines, viaBusiness]);

  // The question a tap just revealed comes into view: Sea / Air after a country button (the pickup address is a screen of its own).
  useEffect(() => {
    const target = revealNext.current;
    if (!target) return;
    if (target === "travel" && step !== "where") return;
    revealNext.current = "";
    try {
      cardRef.current?.querySelector(".pkr-travel")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } catch {
      // The customer scrolls.
    }
  }, [step, draft.countryId, draft.handoff]);

  // The form on this device. A kept draft is offered once, after the businesses have loaded (never restored
  // silently); the customer's own new work replaces it; it is cleared when the request is sent.
  const draftScope = business?.businessId || "all";
  useEffect(() => {
    if (loading || loadError || resumeChecked.current || options.length === 0) return;
    resumeChecked.current = true;
    // A language switch just reloaded the page: take the flag even when there is no draft, so it never lingers.
    const switched = takeLangSwitch(draftStorage(), draftScope, Date.now());
    const saved = loadDraft(draftStorage(), draftScope, Date.now());
    if (!saved) return;
    const linked = typeof window === "undefined" ? "" : linkedCountryId(window.location.search, options);
    if (!switched && draftConflictsWithUrl(saved, { linkedCountryId: linked, startWithCar })) return;
    // Silent after a language switch (no banner): the form comes back exactly where the customer was.
    if (switched || draftIsOnlyFirstStep(saved)) {
      applyDraft(saved, switched);
      return;
    }
    resumeBase.current = { draft, step };
    setResume(saved);
  }, [loading, loadError, options, draftScope, startWithCar, draft, step]);

  // Saves ~500 ms after the last change, and at once when the tab is hidden. Only writes to the device: no state, no loop.
  const autosave = useRef({ off: true, draft, step, scope: draftScope });
  useEffect(() => {
    // "Untouched": still the form as it was offered (a refreshed answer from the server re-sets the draft object, not its content).
    const base = resumeBase.current;
    const untouched = resume !== null && base !== null && step === base.step && draft.countryId === base.draft.countryId && draft.shipMode === base.draft.shipMode
      && draft.handoff === base.draft.handoff && draft.businessId === base.draft.businessId && draft.lines.length === base.draft.lines.length;
    autosave.current = { off: loading || step === "sent" || untouched, draft, step: draftStepOfScreen(step), scope: draftScope };
    if (loading || step === "sent" || untouched) return undefined;
    // The customer started something new while the offer was showing: it replaces the kept draft.
    if (resume) setResume(null);
    const timer = setTimeout(() => saveDraft(draftStorage(), draft, draftStepOfScreen(step), draftScope, Date.now()), 500);
    return () => clearTimeout(timer);
  }, [draft, step, draftScope, loading, resume]);
  useEffect(() => {
    function flush() {
      const kept = autosave.current;
      if (!kept.off && document.visibilityState === "hidden") saveDraft(draftStorage(), kept.draft, kept.step, kept.scope, Date.now());
    }
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  // The language button reloads the page: keep the form first (saved now, flagged), and the reload brings it back.
  useEffect(() => {
    function keepForSwitch() {
      const kept = autosave.current;
      if (kept.off) return;
      if (saveDraft(draftStorage(), kept.draft, kept.step, kept.scope, Date.now())) markLangSwitch(draftStorage(), kept.scope, Date.now());
    }
    window.addEventListener(LANG_SWITCH_EVENT, keepForSwitch);
    return () => window.removeEventListener(LANG_SWITCH_EVENT, keepForSwitch);
  }, []);

  function continueDraft() {
    if (resume) applyDraft(resume);
  }

  function applyDraft(saved: LoadedDraft, languageSwitch = false) {
    const restored = restoreDraft(saved, { options, onlyBusinessId, sender: { name: senderName, phone: senderPhone }, nowMs: Date.now(), keepUncovered: languageSwitch, namesHidden });
    setQuotes([]);
    setQuotedKey("");
    setServerErrors([]);
    setError("");
    setTried("");
    setDraft(restored.draft);
    setChoice(loadChoice(draftStorage()));
    // A form saved past the first screen already answered "Sea or Air?".
    setWanted(restored.step === "where" ? "" : restored.draft.shipMode);
    setStep(screenOfDraftStep(restored.step, restored.draft.handoff));
    setPhotosAgain(saved.hadPhotos);
    setResume(null);
  }

  function startOver() {
    clearDraft(draftStorage(), draftScope);
    saveChoice(draftStorage(), NO_CHOICE);
    setChoice(NO_CHOICE);
    skipPhotoReminder.current = false;
    checkAsked.current = false;
    checkRun.current = null;
    readyRounds.current = NO_ROUNDS;
    readyRun.current = null;
    readySkip.current = false;
    readyAnswered.current = new Set();
    keptPhotos.current = new Set();
    receiverAnswered.current = "";
    undoneFixes.current = new Set();
    appliedFixes.current = new Set();
    setFixRecords([]);
    setReadyShown(null);
    photoLater.current = false;
    setPhotosAgain(false);
    setResume(null);
  }

  /**
   * The check before Send, once per form: waits at most 3 s from the tap. With questions they show above
   * Send (true: this send stops here); with none, a failure or a slow answer the send goes on. A failed or
   * slow call falls back to the word list on this device (docs/AI_REQUEST_CHECK.md §8).
   */
  async function checkStops(kind: "single" | "ask"): Promise<boolean> {
    if (!aiCheck || checkAsked.current || checkInput.items.length === 0) return false;
    checkAsked.current = true;
    const input = checkInput;
    setSending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let questions: CheckQuestion[] | null = null;
    try {
      questions = await Promise.race([
        startCheck(input),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), CHECK_WAIT_MS);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      setSending(false);
    }
    // A device the customer already answered about (or the AI read as not one) is not asked again.
    const shown = (questions ?? wordListQuestions(input)).filter((q) => {
      const line = draft.lines.find((row) => row.key === q.itemId);
      return !(mustAnswer([q]) && line?.type === "other" && electronicsSettled(verdictsNow.current[line.key], line.inside?.otherText));
    });
    if (shown.length === 0) return false;
    setCheckShown({ kind, questions: shown });
    return true;
  }

  /** One tap fixes it: the basket changes, then the last look, or the field that still needs typing. */
  function answerCheck(question: CheckQuestion, choice: CheckChoice) {
    if (!checkShown) return;
    const outcome = applyCheckAction(draft.lines, question.itemId, choice.action, draft.shipMode);
    const changed = outcome.lines.length !== draft.lines.length || outcome.lines.some((line, i) => line !== draft.lines[i]);
    if (changed) setLines(() => outcome.lines);
    const rest = checkShown.questions.filter((q) => q.id !== question.id);
    if (outcome.step) {
      setCheckShown(null);
      if (outcome.focus) setCheckFocus(outcome.focus);
      go(outcome.step);
      return;
    }
    setCheckShown(rest.length > 0 ? { ...checkShown, questions: rest } : null);
    // A new picture can change the price: comparing, the businesses are shown again (on a business's own
    // link the business stays chosen and the last look shows the new total).
    if (changed && !viaBusiness && !namesHidden && !laawol) {
      setCheckShown(null);
      go("compare");
    }
  }

  /** "Send anyway": the request goes as it is. */
  function sendAnyway() {
    if (!checkShown) return;
    const kind = checkShown.kind;
    setCheckShown(null);
    void (kind === "ask" ? sendAsk() : send());
  }

  // The questions come into view with their title focused (they replace the Send button).
  useEffect(() => {
    if (!checkShown) return;
    try {
      checkPanel.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      checkPanel.current?.querySelector<HTMLElement>("#pkr-check-title")?.focus({ preventScroll: true });
    } catch {
      // The customer scrolls.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkShown === null]);

  // After an answer that still needs typing: that line on the items step, its field focused.
  useEffect(() => {
    if (!checkFocus || step !== "items") return;
    const focus = checkFocus;
    setCheckFocus(null);
    const root = cardRef.current;
    const esc = (value: string) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value);
    const line = root?.querySelector<HTMLElement>(`[data-line-key="${esc(focus.lineKey)}"]`) ?? null;
    const name = focus.insideId ? `${focus.field}:${focus.insideId}` : focus.field;
    const field = line?.querySelector<HTMLElement>(`[data-check-field="${esc(name)}"]`) ?? line?.querySelector<HTMLElement>("input:not([type=file]), select") ?? null;
    try {
      (field ?? line)?.scrollIntoView({ block: "center", behavior: "smooth" });
      field?.focus({ preventScroll: true });
    } catch {
      // The customer scrolls.
    }
  }, [checkFocus, step]);

  /** "Add a photo first?": the pieces and their names, then the dialog. */
  function remindPhoto(kind: "single" | "ask", lacking: PhotoLine[]) {
    const named = photoLineTitles(lacking, lang);
    setPhotoReminder({ kind, keys: named.map((n) => n.key), titles: named.map((n) => n.title) });
  }

  /** "Add a photo": with one piece, this very tap opens the picker (camera chooser on a phone); with several, back to the items. */
  function addPhotoFirst() {
    if (!photoReminder) return;
    const key = photoReminder.keys[0];
    if (photoReminder.keys.length === 1) {
      dialogPhotoKey.current = key;
      dialogPhotoInput.current?.click();
    }
    setPhotoFocus({ key });
    setPhotoReminder(null);
    go("items");
  }

  /** The file chosen in the picker above goes to the piece the dialog named. */
  function dialogPhotoChosen(files: FileList | null) {
    const line = draft.lines.find((row) => row.key === dialogPhotoKey.current);
    dialogPhotoKey.current = "";
    if (line && hasPhotos(line)) addPhotos(line, files);
  }

  function sendWithoutPhoto() {
    if (!photoReminder) return;
    const kind = photoReminder.kind;
    skipPhotoReminder.current = true;
    photoLater.current = false;
    setPhotoReminder(null);
    void (kind === "ask" ? sendAsk() : send());
  }

  /** "Send now, add the photo later": the request goes at once, marked "Photo coming" for the business. */
  function sendPhotoLater() {
    if (!photoReminder) return;
    const kind = photoReminder.kind;
    skipPhotoReminder.current = true;
    photoLater.current = true;
    setPhotoReminder(null);
    void (kind === "ask" ? sendAsk() : send());
  }

  // On the items step after "Add a photo": the first such piece scrolls into view with its photo button focused.
  useEffect(() => {
    if (!photoFocus || step !== "items") return;
    const focus = photoFocus;
    setPhotoFocus(null);
    const root = cardRef.current;
    const lineKey = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(focus.key) : focus.key;
    const button = root?.querySelector<HTMLElement>(`[data-photo-add="${lineKey}"]`) ?? null;
    try {
      (button ?? root?.querySelector<HTMLElement>(`[data-photo-strip="${lineKey}"]`))?.scrollIntoView({ block: "center", behavior: "smooth" });
      button?.focus({ preventScroll: true });
    } catch {
      // The customer taps the button.
    }
  }, [photoFocus, step]);

  function update(patch: Partial<SendDraft>) {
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

  function pickCountry(countryId: string) {
    setServerErrors([]);
    setError("");
    setQuotes([]);
    setQuotedKey("");
    setDraft((d) => {
      const fresh = chooseCountry(d, countryId, onlyBusinessId);
      // Nobody ships by sea there: start on Air, as Sea is not offered.
      // The customer's own Sea / Air answer stays when the new country has it.
      const mode = modeAfterCountry(options, countryId, wanted, startMode(options, countryId));
      return mode === fresh.shipMode ? fresh : { ...fresh, shipMode: mode };
    });
  }

  /** "Sea or Air?": an answer that is offered there becomes the request's mode; one that is not shows the way out. */
  function chooseWanted(mode: ShipMode) {
    setWanted(mode);
    setTried("");
    if (modeOptions(options, draft.countryId, mode).length > 0) pickMode(mode);
  }

  /** A tap on the Sea or Air photo button: the answer, and straight on when a business offers it there. */
  function tapMode(mode: ShipMode) {
    chooseWanted(mode);
    if (modeTap(options, draft.countryId, mode) === "go") go("items");
  }

  /**
   * A big country button: one tap picks the country and shows "How should it travel?" (scrolled into view).
   * Where that question is not asked (a business's own link with one mode) the tap moves straight on.
   * The country already chosen keeps its basket: the tap only shows the next question, or moves on.
   */
  function tapCountry(countryId: string) {
    setChangingCountry(false);
    const same = countryId === draft.countryId;
    if (!same) pickCountry(countryId);
    const mode = same ? draft.shipMode : modeAfterCountry(options, countryId, wanted, startMode(options, countryId));
    const asked = modeIsAsked({ countryId, waiting: !viaBusiness && needsWaitlist(options, countryId), viaBusiness, airOffered: airOffered(options, countryId), seaOffered: seaOffered(options, countryId) });
    if (!asked && modeOptions(options, countryId, mode).length > 0) {
      go("items");
      return;
    }
    revealNext.current = "travel";
    // The same country: nothing re-renders, so the question is brought into view now.
    if (same) {
      try {
        cardRef.current?.querySelector(".pkr-travel")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } catch {
        // The customer scrolls.
      }
      revealNext.current = "";
    }
  }

  /** The way out "send it to a nearby country": the country changes, the answer stays, and the form moves on. */
  function tapNearby(countryId: string) {
    pickCountry(countryId);
    if (wanted && modeTap(options, countryId, wanted) === "go") go("items");
  }

  function pickMode(mode: ShipMode) {
    setServerErrors([]);
    setError("");
    setQuotes([]);
    setQuotedKey("");
    setDraft((d) => chooseMode(d, mode, onlyBusinessId));
  }

  // "Switch to Air" under the too-soon warning (docs/ARRIVE_BY.md): the date stays, the basket starts again in air.
  function switchToAir() {
    pickMode("air");
    setWanted("air");
    go("items");
  }
  const neededWords = arriveWords(lang);
  const neededShown = neededByPayload(draft.neededBy, Date.now());

  // The browser's Back moves between the form's steps (lib/package-step-history.ts): one history entry per forward
  // step, no personal data in it, the address untouched. A change of step the browser itself caused finds the trail
  // already there and adds nothing, so nothing loops.
  const stepTrail = useRef<StepHistory>(startHistory("where"));
  useEffect(() => {
    const valid = [...DRAFT_STEPS, "pickup", "how", "priority", "ready", "sent"];
    window.history.replaceState({ ...(window.history.state ?? {}), pkr: markerFor(stepTrail.current) }, "");
    function onPop(event: PopStateEvent) {
      const popped = popToEntry(stepTrail.current, markerOf(event.state, valid));
      if (popped.step === null) return;
      stepTrail.current = popped.history;
      setTried("");
      setError("");
      setStep(popped.step as Step);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const move = moveToStep(stepTrail.current, step);
    if (move.action === "none") return;
    stepTrail.current = move.history;
    const state = { ...(window.history.state ?? {}), pkr: markerFor(move.history) };
    if (move.action === "push") window.history.pushState(state, "");
    else if (move.action === "replace") window.history.replaceState(state, "");
    else window.history.back();
  }, [step]);

  function go(next: Step) {
    setTried("");
    setError("");
    setStep(next);
  }

  function continueFromWhere() {
    if (!draft.countryId || modeOpts.length === 0 || (modeAsked && (!wanted || gap !== null))) {
      unsent.refused("where", [!draft.countryId ? "country_required" : !wanted && modeAsked ? "ship_mode_invalid" : "destination_unavailable"]);
      setTried("where");
      return;
    }
    go("items");
  }

  /** What is missing can be far above the button: the first field in red comes into view (after the red is drawn). */
  function showFirstProblem() {
    window.setTimeout(() => {
      const missing = cardRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], .pkr-state.invalid button, .customer-field-error');
      missing?.scrollIntoView({ block: "center", behavior: "smooth" });
      if (missing && missing.matches("input, select, textarea, button")) missing.focus({ preventScroll: true });
    }, 60);
  }

  /**
   * Send refused on the page. Names and numbers are fixed here: the screen stays, with the red line on top and the
   * fields in red. Only what cannot be fixed here goes back to its screen (whose own Continue normally caught it).
   */
  function refuseSend(back: "items" | "when" | null) {
    unsent.refused(step, back === "items" ? itemErrors : back === "when" ? whenErrors : peopleErrors);
    if (back) {
      setTried(back);
      setStep(back);
      return;
    }
    setTried("people");
    showFirstProblem();
  }

  async function continueFromItems() {
    if (itemErrors.length > 0) {
      unsent.refused("items", itemErrors);
      setTried("items");
      showFirstProblem();
      return;
    }
    if (checkingItems) return;
    if (await electronicsStops(setCheckingItems)) return;
    // Only one way in: answer the question for them.
    const only: Handoff | "" = canBring && !canCollect ? "bring_in" : canCollect && !canBring ? "collect" : "";
    if (only && draft.handoff !== only) setDraft((d) => chooseHandoff(d, only, onlyBusinessId));
    go("handoff");
  }

  /** Moves on from "How will the business get it?" with these answers (a tap passes the draft it just made). */
  async function continueFromHandoff(current: SendDraft = draft, chosenSelf = false) {
    if (handoffProblems(current).length > 0) {
      unsent.refused(step, handoffProblems(current));
      setTried("handoff");
      return;
    }
    setError("");
    if (handled && !chosenSelf) {
      const taken = compareRows(options, { countryId: current.countryId, mode: current.shipMode, lines: current.lines, handoff: current.handoff as Handoff, quotes: [] }).length > 0;
      if (taken) go("how");
      else {
        unsent.refused(step, ["ask_nobody"]);
        setQuoteError(NOBODY_THAT_WAY);
      }
      return;
    }
    if (namesHidden) {
      // No fee to show and nobody to compare: a company gives its fee with its price (docs/HIDE_BUSINESS_NAMES.md).
      const taken = compareRows(options, { countryId: current.countryId, mode: current.shipMode, lines: current.lines, handoff: current.handoff as Handoff, quotes: [] }).length > 0;
      if (taken) go("people");
      else {
        unsent.refused(step, ["ask_nobody"]);
        setQuoteError(NOBODY_THAT_WAY);
      }
      return;
    }
    const key = `${current.countryId}|${current.shipMode}|${current.pickupAddress.trim()}`;
    if (current.handoff === "collect" && quotedKey !== key) {
      setQuoting(true);
      setQuoteError("");
      try {
        const results = await Promise.all(pickupQuotePayloads(current.pickupAddress, options, current.countryId, current.shipMode)
          .map(function quote(payload) { return call<{ quotes: PickupQuote[] }>("listPackageRequestOptions", payload); }));
        setQuotes(results.flatMap((result) => (Array.isArray(result.quotes) ? result.quotes : [])));
        setQuotedKey(key);
      } catch (err) {
        unsent.refused(step, requestFailure(err).reasons);
        setQuoteError(requestFailure(err).message);
        return;
      } finally {
        setQuoting(false);
      }
    }
    // Rows follow the answer, so right after a tap the business's row may not exist yet: its own option decides.
    const target = option ?? modeOpts.find((o) => o.businessId === onlyBusinessId) ?? null;
    go(viaBusiness ? whenStepFor(target, current.handoff) : "compare");
  }

  /**
   * A tap on "Bring it in" or "Collect from me" answers and moves on at once, like the Sea / Air photo buttons.
   * "Collect from me" moves on to its own screen, "Where do they pick it up?" (as in the app), whose Continue
   * gets the pickup prices.
   */
  function tapHandoff(next: Handoff) {
    if (quoting) return;
    setQuoteError("");
    setServerErrors([]);
    setError("");
    const fresh = chooseHandoff(draft, next, onlyBusinessId);
    setDraft(fresh);
    if (next === "collect") {
      go("pickup");
      return;
    }
    if (handoffTap(next, fresh.pickupAddress) === "go") void continueFromHandoff(fresh);
  }

  /** "How do you want your price?": Laawol goes on to what matters; comparing carries on as today. */
  function pickHow(how: "laawol" | "self") {
    if (quoting) return;
    setQuoteError("");
    setServerErrors([]);
    // A different way of asking is a new ask: never replay the other one's key.
    if (how !== choice.how) idempotencyKey.current = newIdempotencyKey();
    answerChoice({ how });
    if (how === "laawol") {
      setAskSend([]);
      update({ businessId: "" });
      go("priority");
    } else void continueFromHandoff(draft, true);
  }

  function changeTicks(next: Ticks) {
    setError("");
    setServerErrors([]);
    // A new set of businesses is a new ask: never replay an older one's key.
    idempotencyKey.current = newIdempotencyKey();
    setTicks(next);
  }

  /** Takes every car out of the basket (the customer chose a business that does not ship cars). */
  function removeCars() {
    const left = draft.lines.filter((line) => line.type !== "car");
    setLines(() => left);
    if (left.length === 0) {
      setError("");
      go("items");
    }
  }

  /** The day and time step, unless the business has no hours of its own (it contacts the customer: nothing to pick). */
  function whenStepFor(target: RequestOption | null | undefined, handoffAnswer: string = draft.handoff): Step {
    return arrangesHandover(target, handoffAnswer) ? "people" : "when";
  }

  /** Takes everything but the cars out of the basket (the customer chose a business that ships cars only). */
  function removePackages() {
    setLines((current) => current.filter((line) => line.type === "car"));
    setError("");
  }

  function continueFromCompare() {
    if (handled && choice.how !== "self") answerChoice({ how: "self" });
    if (soleCarsOnlyBlocked && (!askMode || ticked.length === 1)) {
      // The notice with "Remove the other items" is already on screen; no second copy of it.
      unsent.refused("compare", ["packages_not_offered"]);
      setError("");
      return;
    }
    if (soleLacksCars && (!askMode || ticked.length === 1)) {
      // The notice with "Remove the car" is already on screen; no second copy of it.
      unsent.refused("compare", ["car_not_offered"]);
      setError("");
      return;
    }
    if (askMode) {
      if (ticked.length === 0) {
        unsent.refused("compare", ["business_required"]);
        setError(CHOOSE_BUSINESS);
        return;
      }
      if (ticked.length > ASK_MAX_BUSINESSES) {
        unsent.refused("compare", ["ask_too_many"]);
        setError(REQUEST_ERROR_MESSAGES.ask_too_many);
        return;
      }
      if (ticked.length === 1) {
        // One business is today's single request (price in full: confirmed in the form).
        setAskSend([]);
        update({ businessId: ticked[0].businessId, locationId: "", plannedDate: "", plannedWindow: "" });
        go(whenStepFor(ticked[0].option));
        return;
      }
      setAskSend(ticked.map((row) => row.businessId));
      update({ businessId: "" });
      go("people");
      return;
    }
    if (!chosen) {
      unsent.refused("compare", ["business_required"]);
      setError(CHOOSE_BUSINESS);
      return;
    }
    go(whenStepFor(chosen.option));
  }

  function continueFromWhen() {
    if (whenErrors.length > 0) {
      unsent.refused("when", whenErrors);
      setTried("when");
      return;
    }
    go("people");
  }

  function addPhotos(line: PhotoCarryingLine, files: FileList | null) {
    if (!files) return;
    const room = (line.type === "box" ? BOX_PHOTO_LIMIT : line.type === "car" ? CAR_PHOTO_LIMIT : REQUEST_LIMITS.photosPerPiece) - line.photos.length;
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

  /** Uploads the photos not yet in the chosen business's folder; the lines, with their paths. */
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
        next = next.map((row) =>
          row.key === line.key && hasPhotos(row)
            ? { ...row, photos: row.photos.map((p) => (p.key === photo.key ? { ...p, ...outcome } : p)) }
            : row,
        );
      }
    }
    return { lines: next, failed };
  }

  /** The ask (docs/ASK_BUSINESSES.md §5.2): photos once, a basket per business, no day or time. */
  async function sendAsk() {
    if (!laawol && !namesHidden && askRows.length < 2) return;
    if (peopleErrors.length > 0 || itemErrors.length > 0) {
      // An ask has no day to pick: only the items can send it back.
      refuseSend(sendStopScreen({ items: itemErrors, when: [] }));
      return;
    }
    if ((await electronicsStops(setSending)) || (await (aiReady ? readyStops("ask") : checkStops("ask")))) return;
    const serverChooses = namesHidden || laawol;
    const askOptions = serverChooses ? (anyOption ? [anyOption] : []) : askRows.map((row) => row.option);
    // At least one ticked business has no listed price for a piece with no photo: remind once.
    const lacking = photoReminderFor(draft.lines, askOptions, draft.shipMode, skipPhotoReminder.current);
    if (lacking.length > 0) {
      remindPhoto("ask", lacking);
      return;
    }
    // "Send now, add the photo later" only counts while a piece still has no photo.
    const later = photoLaterLines(draft.lines, askOptions, draft.shipMode, photoLater.current).length > 0;
    setSending(true);
    setError("");
    try {
      await ensureRequestSession();
      let lines = draft.lines;
      // One folder for every photo: the first business's. The server copies them to the others.
      const photoBusinessId = serverChooses ? ASK_ALL_PHOTOS : askRows[0].businessId;
      if (lines.some((line) => hasPhotos(line) && line.photos.length > 0)) {
        setUploadingPhotos(true);
        const uploaded = await uploadPhotos(lines, photoBusinessId);
        setUploadingPhotos(false);
        lines = uploaded.lines;
        setDraft((d) => ({ ...d, lines }));
        if (uploaded.failed) {
          unsent.refused(step, ["photo_invalid"]);
          setServerErrors(["photo_invalid"]);
          setError(REQUEST_ERROR_MESSAGES.photo_invalid);
          setStep("items");
          return;
        }
      }
      const extra = { lang, idempotencyKey: idempotencyKey.current, photoLater: later };
      const filled = { ...draft, lines };
      const payload = laawol ? handlingPayload(filled, modeOpts, choice, extra) : namesHidden ? askAllPayload(filled, modeOpts, extra) : askPayload(filled, askRows, { ...extra, photoBusinessId });
      const answer = await call<unknown>("submitPackageRequest", { ...payload, ...readyPayload(), draftId: unsent.draftId() });
      const result = readAskSent(answer);
      if (!result) {
        setError(REQUEST_ERROR_MESSAGES.ask_unavailable);
        return;
      }
      unsent.sent();
      setSent(null);
      setHandlingSent(laawol ? readHandlingSent(answer) : null);
      saveChoice(draftStorage(), NO_CHOICE);
      setAskSent({ sent: result, asked: askedNames(askRows, result), places: askedPlaces(askRows, result), notAsked: skippedNames(askRows, result), cars: carSummaryLines(draft.lines, lang), photoLater: later, modeLine: shipModeLine(draft.shipMode, airOk && seaOk, lang) });
      clearDraft(draftStorage(), draftScope);
      setPhotosAgain(false);
      reportAdRequest();
      setStep("sent");
    } catch (err) {
      const failure = requestFailure(err);
      unsent.refused(step, failure.reasons);
      setServerErrors(failure.reasons);
      setError(serverChooses && failure.reasons.includes("pickup_out_of_area") ? NOBODY_PICKS_UP : failure.message);
      // The choice was switched off meanwhile: the options are loaded again and the form goes on as it does without it.
      if (failure.reasons.includes("handling_off")) {
        idempotencyKey.current = newIdempotencyKey();
        answerChoice({ how: "self" });
        setGate(NO_GATE);
        setReload((n) => n + 1);
        setStep("handoff");
        return;
      }
      if (failure.reasons.includes("handling_invalid")) {
        idempotencyKey.current = newIdempotencyKey();
        setStep("how");
        return;
      }
      if (serverChooses && failure.reasons.some((reason) => reason === "ask_nobody" || reason === "ask_unavailable")) {
        // What companies take has changed: load it again (a country nobody ships to any more shows its own screen).
        if (failure.reason === "ask_unavailable") setError(REQUEST_GENERIC_ERROR);
        idempotencyKey.current = newIdempotencyKey();
        setReload((n) => n + 1);
        setStep("where");
        return;
      }
      const back = askErrorStep(failure.reasons, (reason) => REQUEST_ERROR_STEP[reason]);
      // Stays on this screen unless the refused field lives on an earlier one.
      const screen = refusalScreen(failure.reasons, draft.handoff, (reason) => askErrorStep([reason], (r) => REQUEST_ERROR_STEP[r]));
      if (screen) setStep(screen);
      else showFirstProblem();
      // A new key after a refusal: the next try is a new ask, not a replay.
      if (back) idempotencyKey.current = newIdempotencyKey();
    } finally {
      setUploadingPhotos(false);
      setSending(false);
    }
  }

  async function send() {
    if (!option || !chosen) return;
    if (singleBusinessCarProblem(option, draft.lines)) {
      unsent.refused(step, ["car_not_offered"]);
      setError(REQUEST_ERROR_MESSAGES.car_not_offered);
      setServerErrors(["car_not_offered"]);
      setStep(viaBusiness ? "items" : "compare");
      return;
    }
    if (singleBusinessPackagesProblem(option, draft.lines)) {
      unsent.refused(step, ["packages_not_offered"]);
      setError(REQUEST_ERROR_MESSAGES.packages_not_offered);
      setServerErrors(["packages_not_offered"]);
      setStep(viaBusiness ? "items" : "compare");
      return;
    }
    if (peopleErrors.length > 0 || whenErrors.length > 0 || itemErrors.length > 0) {
      refuseSend(sendStopScreen({ items: itemErrors, when: whenErrors }));
      return;
    }
    if ((await electronicsStops(setSending)) || (await (aiReady ? readyStops("single") : checkStops("single")))) return;
    // A box or "something else" with no photo, for a price this business has not listed: remind once.
    const lacking = photoReminderFor(draft.lines, [option], draft.shipMode, skipPhotoReminder.current);
    if (lacking.length > 0) {
      remindPhoto("single", lacking);
      return;
    }
    const later = photoLaterLines(draft.lines, [option], draft.shipMode, photoLater.current).length > 0;
    setSending(true);
    setError("");
    try {
      await ensureRequestSession();
      let lines = draft.lines;
      if (lines.some((line) => hasPhotos(line) && line.photos.length > 0)) {
        setUploadingPhotos(true);
        const uploaded = await uploadPhotos(lines, option.businessId);
        setUploadingPhotos(false);
        lines = uploaded.lines;
        setDraft((d) => ({ ...d, lines }));
        if (uploaded.failed) {
          unsent.refused(step, ["photo_invalid"]);
          setServerErrors(["photo_invalid"]);
          setError(REQUEST_ERROR_MESSAGES.photo_invalid);
          setStep("items");
          return;
        }
      }
      const result = await call<SentRequest>(
        "submitPackageRequest",
        { ...submitPayload({ ...draft, lines }, option, { lang, idempotencyKey: idempotencyKey.current, viaBusiness, photoLater: later }), ...readyPayload(), draftId: unsent.draftId() },
      );
      unsent.sent();
      setAskSent(null);
      setSent({
        result,
        handoff: draft.handoff === "collect" ? "collect" : "bring_in",
        businessName: option.businessName,
        area: areaText(option),
        when: draft.handoff === "collect" ? whenText(draft.pickupDate, draft.pickupWindow, lang) : whenText(draft.plannedDate, draft.plannedWindow, lang),
        place: draft.handoff === "collect" ? draft.pickupAddress.trim() : location?.address ?? "",
        weighs: chosen.weighsAtCounter,
        partPriced: !chosen.allPriced && chosen.pricedCents > 0,
        cars: carSummaryLines(draft.lines, lang),
        arrange: arrangesHandover(option, draft.handoff),
        photoLater: later,
        modeLine: shipModeLine(draft.shipMode, airOk && seaOk, lang),
      });
      clearDraft(draftStorage(), draftScope);
      setPhotosAgain(false);
      reportAdRequest();
      setStep("sent");
    } catch (err) {
      const failure = requestFailure(err);
      unsent.refused(step, failure.reasons);
      setServerErrors(failure.reasons);
      setError(failure.message);
      // Stays on this screen unless the refused field lives on an earlier one.
      const back = refusalScreen(failure.reasons, draft.handoff);
      if (back) setStep(back);
      else showFirstProblem();
    } finally {
      setUploadingPhotos(false);
      setSending(false);
    }
  }

  // -------------------------------------------------------------------------

  // The screens below return early; the offer to continue a kept draft, its photo note and the photo
  // reminder dialog sit around whichever one shows (the body is left at its old indent to keep the diff small).
  const screen = (): ReactNode => {
  if (loading) {
    return (
      <div className="customer-service-loading" role="status">
        <span className="loading-spinner" />
        Loading businesses...
      </div>
    );
  }

  if (loadError) {
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>{loadError}</p>
        <button className="secondary-button" onClick={() => setReload((n) => n + 1)} type="button">
          <RefreshCw size={16} aria-hidden="true" /> Retry
        </button>
      </section>
    );
  }

  const headerOption = option ?? (business ? (options.find((o) => o.businessId === business.businessId) ?? null) : null);
  const headerArea = areaText(headerOption);
  // One total for the whole flow (lib/package-progress.ts): a skipped day-and-time screen keeps its number.
  // The pickup address is part of the handoff step, its bar half a step on (lib/package-progress.ts).
  const progress = (waiting || gap) && step === "where" ? null : progressOfScreen(step, { viaBusiness, namesHidden, handled });
  // "Step N of M" with Listen beside it, as in the app: the question can be heard.
  const progressBar = progress ? (
    <div className="pkr-step-top">
      <div className="pkr-progress" data-no-translate>
        <span>{progressText(progress, lang)}</span>
        <div aria-valuemax={progress.total} aria-valuemin={1} aria-valuenow={progress.index} aria-label={progressText(progress, lang)} className="pkr-progress-bar" role="progressbar">
          <i style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
        </div>
      </div>
      <PageVideo key={step} pageId={packageStepPageId(step)} />
      <ListenButton lang={lang} scope={cardRef} screen={step} />
    </div>
  ) : null;
  // The business card belongs to a business's own link, or to the steps after the customer chose one. A draft
  // restored at the first steps keeps its business id: the card must not appear there.
  const showHeader = Boolean(business) || (Boolean(option) && (step === "when" || step === "people" || step === "sent"));
  const header = showHeader ? (
    <header className="pkr-business">
      <span className="pkr-business-badge" aria-hidden="true"><Store size={20} /></span>
      <div>
        <strong data-no-translate>{option?.businessName ?? business?.name}</strong>
        {headerArea && <small data-no-translate>{headerArea}</small>}
        {draft.countryId && modeOpts[0] && <small data-no-translate>{countryName(modeOpts[0].country, lang)}</small>}
      </div>
    </header>
  ) : null;

  if (step === "sent" && askSent && handlingSent) {
    return (
      <section className="pkr-card pkr-sent lh-sent" ref={cardRef}>
        <CheckCircle2 aria-hidden="true" className="pkr-sent-icon" size={40} />
        <h2 data-no-translate>{handledWords(lang).waitingTitle}</h2>
        <HandledCountdown
          askToken={askSent.sent.token}
          callPhoneE164={gate.callPhoneE164}
          callsEnabled={callsEnabled}
          code={handlingSent.code}
          deadlineMs={handlingSent.deadlineMs}
          lang={lang}
          pausedKind={handlingSent.pausedKind}
          whatsappE164={gate.whatsappE164}
        />
        {askSent.photoLater && <PhotoLaterBlock askToken={askSent.sent.token} code="" handled lang={lang} token={null} />}
        <a className="secondary-button" data-no-translate href={`/a/${askSent.sent.token}`}>{handledWords(lang).link}</a>
        <GetAppBanner variant="sent" />
      </section>
    );
  }

  if (step === "sent" && askSent) {
    const { sent: ask, places, notAsked, cars: sentCars, photoLater: laterSent } = askSent;
    return (
      <section className="pkr-card pkr-sent" ref={cardRef}>
        <CheckCircle2 aria-hidden="true" className="pkr-sent-icon" size={40} />
        <h2 data-no-translate>{sentHeading(lang)}</h2>
        {askSent.modeLine && <p className="pkr-hint" data-no-translate>{askSent.modeLine}</p>}
        {sentCars.length > 0 && <CarsList lines={sentCars} />}
        {ask.namesHidden && ask.pricedCount <= 0
          ? <p className="pkr-hint" data-no-translate>{askingText(lang)}</p>
          : <p className="pkr-hint">We message you on WhatsApp when a new price arrives.</p>}
        <div className="pkr-ask-list">
          <div className="pkr-ask-list-head">
            <h3>Prices so far</h3>
            <span data-no-translate>{sentPricesText(ask, lang)}</span>
          </div>
          {places.length > 0 && (
            <ul className="pkr-ask-places" data-no-translate>
              {places.map((place) => (
                <li key={place.name}>
                  <strong>{place.name}</strong>
                  {place.area && <small>{place.area}</small>}
                </li>
              ))}
            </ul>
          )}
          {notAsked.length > 0 && (
            <p className="pkr-notice" role="status">
              <span>These could not take your request, so they were not asked:</span>{" "}
              <span data-no-translate>{namesText(notAsked, lang)}</span>
            </p>
          )}
          {deadlinesText(ask, ask.answerByMs, ask.endsAtMs, lang) && (
            <p className="pkr-hint" data-no-translate>{deadlinesText(ask, ask.answerByMs, ask.endsAtMs, lang)}</p>
          )}
        </div>
        {laterSent && <PhotoLaterBlock askToken={ask.token} code="" lang={lang} token={null} />}
        <a className="primary-button" href={`/a/${ask.token}`}>See your prices</a>
        <p className="pkr-hint">You can close this page. The link is in your WhatsApp.</p>
        {/* After Send only: nothing about the app is added to the form's steps (lib/app-promo.ts). */}
        <GetAppBanner variant="sent" />
      </section>
    );
  }

  if (step === "sent" && sent) {
    const view = sentView(
      {
        status: sent.result.status,
        handoff: sent.handoff,
        businessName: sent.businessName,
        when: sent.when,
        place: sent.place,
        totalCents: sent.result.totalCents,
        weighs: sent.weighs,
        partPriced: sent.partPriced,
      },
      lang,
    );
    const confirmed = sent.result.status === "confirmed";
    // The price came back with Send: the customer opens the request and accepts it.
    const toAccept = sent.result.status === "estimate_sent" && sent.result.totalCents !== null;
    const handoverWhen = sent.arrange ? arrangeHandoverText(lang) : sent.when;
    return (
      <section className="pkr-card pkr-sent pkr-sent-one" ref={cardRef}>
        <span aria-hidden="true" className="pkr-sent-tick"><Check size={30} strokeWidth={3} /></span>
        <h2>Request sent</h2>
        {/* Owner 12/19 (design picked from his designer): the code in its own box with Copy, then two short
            rows with pictures - where and when. Everything the old screen said stays below. */}
        <div className="pkr-sent-summary">
          <div className="pkr-sent-code">
            <div>
              <span>Your request code</span>
              <strong data-no-translate>{sent.result.code}</strong>
            </div>
            <CopyValue label="Copy code" value={sent.result.code} />
          </div>
          <ul className="pkr-sent-rows">
            <li>
              <MapPin aria-hidden="true" size={22} />
              <div>
                {sent.area ? (
                  <>
                    <small data-no-translate>{sent.businessName}</small>
                    <strong data-no-translate>{sent.area}</strong>
                  </>
                ) : (
                  <strong data-no-translate>{sent.businessName}</strong>
                )}
              </div>
            </li>
            {handoverWhen && (
              <li>
                <CalendarCheck aria-hidden="true" size={22} />
                <div>
                  <small>{sent.handoff === "collect" ? "Pick-up" : "Drop-off"}</small>
                  <strong data-no-translate>{handoverWhen}</strong>
                  {sent.place && !sent.arrange && <small data-no-translate>{sent.place}</small>}
                </div>
              </li>
            )}
          </ul>
        </div>
        {sent.modeLine && <p className="pkr-hint" data-no-translate>{sent.modeLine}</p>}
        {sent.cars.length > 0 && <CarsList lines={sent.cars} />}
        {view.totalLine && <p className="pkr-sent-total" data-no-translate>{view.totalLine}</p>}
        {!confirmed && <p className="pkr-hint" data-no-translate>{view.title}</p>}
        <p className="pkr-hint" data-no-translate>{view.payNote}</p>
        <h3>What happens next</h3>
        <ol className="pkr-steps">
          {toAccept && (
            <li>
              <strong>You accept the price</strong>
              <span>Open your request and say yes. Nothing is agreed before that.</span>
            </li>
          )}
          {!confirmed && !toAccept && (
            <li>
              <strong>The business sends you the price</strong>
              <span>You get it on WhatsApp, with a link to confirm it.</span>
            </li>
          )}
          <li>
            <strong>{sent.handoff === "collect" ? "The business picks it up" : "You bring it in"}</strong>
            <span>You get a tracking code once the business has your goods.</span>
          </li>
        </ol>
        {sent.photoLater && <PhotoLaterBlock code={sent.result.code} lang={lang} token={sent.result.token} />}
        <GetAppBanner variant="sent" />
        <a className="pkr-sent-see" href={`/e/${sent.result.token}`}>
          {toAccept ? "See your price" : "See your request"} <ArrowRight aria-hidden="true" size={18} />
        </a>
      </section>
    );
  }

  if (step === "where") {
    const showWhereError = tried === "where" && (!draft.countryId || modeOpts.length === 0);
    const whereName = choices.served.find((c) => c.id === draft.countryId)?.name ?? "";
    const notTaking = business && (!business.acceptRequests || options.length === 0);
    // Nobody ships there yet: one screen of its own, not a form squeezed under the country list.
    if (waiting) {
      return (
        <section className="pkr-card pkr-card-soon" ref={cardRef}>
          <CountryWaitlistForm
            countryFlag={pickedCountry?.flag}
            countryId={draft.countryId}
            countryLabel={choices.others.find((c) => c.id === draft.countryId)?.name ?? ""}
            key={draft.countryId}
            lang={lang}
            onChooseOther={() => pickCountry("")}
            onServed={() => setReload((r) => r + 1)}
            seedName={draft.senderName}
            seedPhone={draft.senderPhone}
          />
        </section>
      );
    }
    // Open the other way only (Air picked, only boats go there): the same screen, with the ways to send it today.
    if (gap) {
      return (
        <section className="pkr-card pkr-card-soon" ref={cardRef}>
          <CountryWaitlistForm
            countryFlag={pickedCountry?.flag}
            countryId={gap.catalogId}
            countryLabel={whereName}
            key={`${draft.countryId}-${gap.mode}`}
            lang={lang}
            onChooseOther={() => { setWanted(""); pickCountry(""); }}
            onServed={() => setReload((r) => r + 1)}
            otherWays={(gap.otherMode || gap.nearby.length > 0) && (
              <div className="pkr-soon-ways">
                <p>You can send it another way today:</p>
                {gap.otherMode && (
                  <button className="pkr-soon-way" onClick={() => tapMode(gap.otherMode as ShipMode)} type="button">
                    <span aria-hidden="true" className="pkr-soon-way-art">{gap.otherMode === "air" ? "✈️" : "🚢"}</span>
                    <span className="pkr-soon-way-words"><strong data-no-translate>{otherModeLabel(gap.otherMode, whereName, lang)}</strong></span>
                    <ChevronRight aria-hidden="true" size={22} />
                  </button>
                )}
                {gap.nearby.map((near) => (
                  <button className="pkr-soon-way" key={near.id} onClick={() => tapNearby(near.id)} type="button">
                    <span aria-hidden="true" className="pkr-soon-way-art">{gap.mode === "air" ? "✈️" : "🚢"}</span>
                    <span className="pkr-soon-way-words">
                      <strong data-no-translate>{nearbyLabel(gap.mode, near.name, lang)}</strong>
                      <small data-no-translate>{nearbyNote(near.name, lang)}</small>
                    </span>
                    <ChevronRight aria-hidden="true" size={22} />
                  </button>
                ))}
              </div>
            )}
            seedName={draft.senderName}
            seedPhone={draft.senderPhone}
            way={gap.mode}
          />
        </section>
      );
    }
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        {toUsOffered && <button className="text-button pkr-back" onClick={() => setDirection("choose")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>}
        <h2>{ONE_DOOR_CARS && carsAnywhere ? "Send a package or a car" : "Send a package"}</h2>
        {/* Short, so the country buttons sit above the fold on a phone; the full payment sentence comes later. */}
        <p className="pkr-nothing-now"><Check aria-hidden="true" size={16} strokeWidth={3} /><span>Nothing to pay now.</span></p>
        {header}
        {notTaking ? (
          <p className="pkr-notice" role="status">This business is not taking requests right now.</p>
        ) : options.length === 0 && viaBusiness ? (
          <p className="pkr-notice" role="status">No business is taking requests right now. Please check again soon.</p>
        ) : (
          <>
            {countryFolded && pickedCountry && (
              <div className="pkr-field">
                <span data-speak="" id="pkr-where-q">Where is it going?</span>
                <div className="pkr-country-chosen">
                  <span aria-hidden="true" className="pkr-country-flag">{pickedCountry.flag || <MapPin size={24} />}</span>
                  <strong data-no-translate>{pickedCountry.name}</strong>
                  <span aria-hidden="true" className="pkr-country-chosen-tick"><Check size={16} strokeWidth={3.5} /></span>
                  <button aria-label="Change the country" className="pkr-country-change" onClick={() => setChangingCountry(true)} type="button">Change</button>
                </div>
              </div>
            )}
            {!countryFolded && quick.length > 0 && (
              <div className="pkr-field">
                <span data-speak="" id="pkr-where-q">Where is it going?</span>
                <div aria-labelledby="pkr-where-q" className="pkr-countries" role="group">
                  {quick.map((country) => {
                    const picked = draft.countryId === country.id;
                    return (
                      <button aria-pressed={picked} className={`pkr-country-btn ${picked ? "active" : ""}`} key={country.id} onClick={() => tapCountry(country.id)} type="button">
                        <span aria-hidden="true" className="pkr-country-flag">{country.flag || <MapPin size={24} />}</span>
                        <strong data-no-translate>{country.name}</strong>
                        {picked && <span aria-hidden="true" className="pkr-country-tick"><Check size={16} strokeWidth={3.5} /></span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Every other country (the complete catalog), smaller, below the buttons. */}
            {!countryFolded && (listServed.length > 0 || (!viaBusiness && choices.others.length > 0)) && (
              <label className={`pkr-field ${quick.length > 0 ? "pkr-other-country" : ""}`}>
                <span>{quick.length > 0 ? "Another country" : "Where is it going?"}</span>
                <select onChange={(event) => { setChangingCountry(false); pickCountry(event.target.value); }} value={quickIds.has(draft.countryId) ? "" : draft.countryId}>
                  <option value="">Choose a country</option>
                  {listServed.map((country) => (
                    <option key={country.id} value={country.id}>{country.name}</option>
                  ))}
                  {!viaBusiness && choices.others.length > 0 && (
                    <optgroup label="Other countries">
                      {choices.others.map((country) => (
                        <option key={country.id} value={country.id}>{country.name}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            )}
            {modeAsked && (
              <div aria-labelledby="pkr-travel-q" className="pkr-travel" role="group">
                <p className="pkr-travel-q" data-speak="" id="pkr-travel-q">How should it travel?</p>
                {SHIP_MODES.map((mode) => (
                  <button aria-pressed={wanted === mode} className={`pkr-travel-btn ${wanted === mode ? "active" : ""}`} key={mode} onClick={() => tapMode(mode)} type="button">
                    <img alt="" height={400} src={mode === "air" ? "/card-art/travel-air.jpg" : "/card-art/travel-sea.jpg"} width={1000} />
                    {wanted === mode && <span aria-hidden="true" className="pkr-travel-tick"><Check size={22} strokeWidth={3.5} /></span>}
                    <span className="pkr-travel-bar">
                      <span className="pkr-travel-words" data-speak="">
                        {/* French says the thing in the picture: "Bateau", "Avion" (design-agent.md: never "Air" in French). */}
                        <strong data-no-translate>{travelWord(mode, lang)}</strong>
                        <small>{mode === "air" ? "Phones, laptops and small boxes" : "Barrels, big boxes and cars"}</small>
                      </span>
                      <span aria-hidden="true" className="pkr-travel-go"><ChevronRight size={22} strokeWidth={3} /></span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {!waiting && showWhereError && <p className="customer-field-error" role="alert">Choose a country.</p>}
            {!waiting && errorFor("where") && <p className="customer-field-error" role="alert">{errorFor("where")}</p>}
            {/* The country and photo buttons move the customer on themselves; Continue stays for the screens without them
                (a dark Continue before any country is picked only invites a tap that ends in an error). */}
            {!waiting && !modeAsked && (draft.countryId !== "" || quick.length === 0) && (
              <div className="pkr-actions">
                <button className="primary-button" onClick={continueFromWhere} type="button">Continue</button>
              </div>
            )}
          </>
        )}
        <p className="pkr-kept-note">We keep what you type so we can help you if you don't finish.</p>
      </section>
    );
  }

  if (modeOpts.length === 0) {
    // The business stopped offering this destination while the form was open.
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>{REQUEST_ERROR_MESSAGES.destination_unavailable}</p>
        <button className="secondary-button" onClick={() => go("where")} type="button">Back</button>
      </section>
    );
  }

  if (step === "items") {
    const count = pieceCount(draft.lines);
    const otherLines = draft.lines.filter((line): line is Extract<BasketLine, { type: "other" }> => line.type === "other");
    const boxLines = draft.lines.filter((line): line is BoxLine => line.type === "box");
    const carLines = draft.lines.filter((line): line is CarLine => line.type === "car");
    const sea = draft.shipMode === "sea";
    // One business (its own link): its prices. Several: the lowest per size, "from $X".
    const boxComparing = modeOpts.length > 1;
    // Names hidden: no price is shown before Send, so no "Quoted" under every size either.
    const boxPrices = sea && !namesHidden ? (boxComparing ? lowestBoxPrices(modeOpts.map((o) => o.routes?.sea)) : boxPricesOf(modeOpts[0]?.routes?.sea)) : null;
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" onClick={() => go("where")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {header}
        <h2>What are you sending?</h2>
        <p className="pkr-lede">Tap a picture. Tap + for one more.</p>
        {!sea && !catalog.barrel && catalog.items.length === 0 && <p className="pkr-hint" data-no-translate>{airOnlyNote(lang)}</p>}

        {/* As in the app (RequestItemGrid): a big picture per kind of thing; a tap adds one, then "− count +". */}
        <div className="pkr-item-grid">
          {catalog.barrel && (
            <ItemTile
              count={barrelQuantity(draft.lines)}
              disabled={sending}
              label="Barrel"
              max={REQUEST_LIMITS.pieces}
              note={barrelHidden || namesHidden ? "You see the price after you send" : "At each business's barrel price"}
              onChange={(n) => setLines((lines) => setBarrelQuantity(lines, n))}
              picture={<ItemPicture src="/box-sizes/barrel.svg" />}
            />
          )}
          {sea && (
            <ItemTile
              count={boxLines.length}
              disabled={sending}
              label={lang === "fr" ? "Boîtes" : "Boxes"}
              max={REQUEST_LIMITS.pieces}
              noTranslate
              onChange={(n) => setLines((lines) => setKindCount(lines, (line) => line.type === "box", n, addBoxLine))}
              picture={<ItemPicture src="/box-sizes/medium.svg" />}
            />
          )}
          {carsOk && (
            <ItemTile
              count={carLines.length}
              disabled={sending}
              label="Car"
              max={MAX_CARS}
              onChange={(n) => setLines((lines) => setKindCount(lines, (line) => line.type === "car", n, addCar))}
              picture={<ItemPicture fit="car" src="/card-art/car.png" />}
            />
          )}
          {catalog.items.map((entry) => (
            <ItemTile
              count={itemQuantity(draft.lines, entry.key)}
              disabled={sending}
              key={entry.key}
              label={entry.label}
              noTranslate
              note={<span data-no-translate>{[categoryLabel(entry.categoryId, lang), includedLbText(entry, lang, weightUnit)].filter(Boolean).join(" · ")}</span>}
              onChange={(n) => setLines((lines) => setItemQuantity(lines, entry, n))}
              picture={<span aria-hidden="true" className="pkr-pic pkr-pic-icon"><Package size={30} strokeWidth={1.75} /></span>}
            />
          ))}
          {catalog.categories.map((categoryId) => (
            <ItemTile
              count={draft.lines.filter((line) => line.type === "weight" && line.categoryId === categoryId).length}
              disabled={sending}
              key={categoryId}
              label={categoryLabel(categoryId, lang)}
              noTranslate
              note="Weighed at drop-off"
              onChange={(n) => setLines((lines) => setKindCount(lines, (line) => line.type === "weight" && line.categoryId === categoryId, n, (current) => addWeightLine(current, categoryId, weightUnit)))}
              picture={<span aria-hidden="true" className="pkr-pic pkr-pic-icon"><Scale size={30} strokeWidth={1.75} /></span>}
            />
          ))}
          <ItemTile
            count={otherLines.length}
            disabled={sending}
            label={sea ? "Something else" : "Packages"}
            onChange={(n) => setLines((lines) => setKindCount(lines, (line) => line.type === "other", n, (current) => addOtherLine(current, sea ? "other" : "box")))}
            picture={sea ? <span aria-hidden="true" className="pkr-pic pkr-pic-icon"><Tv size={30} strokeWidth={1.75} /></span> : <ItemPicture src="/box-sizes/medium.svg" />}
          />
        </div>
        {namesHidden
          ? <p className="pkr-hint">Add each thing you will hand over. You see the prices after you send.</p>
          : barrelHidden
          ? <p className="pkr-hint">Add each thing you will hand over. If a price is not shown, you get it after you send.</p>
          : <p className="pkr-hint">Add each thing you will hand over. You see every business&apos;s price for them next.</p>}

        {/* The details each picked kind needs, under the pictures: a box's size, a weight, a car, what is inside. */}
        {sea && boxLines.length > 0 && (
          <div className="pkr-group">
            <h3 className="pkr-group-title"><ItemPicture src="/box-sizes/medium.svg" /><span data-no-translate>{lang === "fr" ? "Boîtes" : "Boxes"}</span></h3>
            <p className="pkr-hint">Priced by size, not weight. Staff confirm the size when you drop it off.</p>
            {boxLines.map((line) => (
              <BoxLineCard
                comparing={boxComparing}
                disabled={sending}
                key={line.key}
                lang={lang}
                line={line}
                onAddPhotos={(files) => addPhotos(line, files)}
                onChange={(next) => updateLine(line.key, () => next)}
                onRemove={() => setLines((lines) => lines.filter((row) => row.key !== line.key))}
                onRemovePhoto={(photoKey) => removePhoto(line.key, photoKey)}
                prices={boxPrices}
              />
            ))}
          </div>
        )}

        {catalog.categories.length > 0 && (
          <WeightCategoriesGroup categories={catalog.categories} lang={lang} lines={draft.lines} onLines={setLines} onUpdateLine={updateLine} weightUnit={weightUnit} withCategories={false} />
        )}

        {carsOk && (carLines.length > 0 || shownItems.includes("too_many_cars")) && (
          <div className="pkr-group">
            <h3 className="pkr-group-title"><ItemPicture fit="car" src="/card-art/car.png" /><span>Car</span></h3>
            <p className="pkr-hint">Price on request. The business sends you its price on WhatsApp. You can add up to 3 cars, with your barrels and boxes.</p>
            {carLines.map((line) => (
              <CarLineCard
                disabled={sending}
                errors={tried === "items" ? carLineProblems(line) : []}
                key={line.key}
                line={line}
                onAddPhotos={(files) => addPhotos(line, files)}
                onChange={(next) => updateLine(line.key, () => next)}
                onRemove={() => setLines((lines) => lines.filter((row) => row.key !== line.key))}
                onRemovePhoto={(photoKey) => removePhoto(line.key, photoKey)}
              />
            ))}
          </div>
        )}

        {otherLines.length > 0 && (
          <div className="pkr-group">
            {/* Air: what is inside, as pictures; Sea: say what it is (docs/PACKAGE_INSIDE.md). */}
            <h3 className="pkr-group-title">
              {sea ? <span aria-hidden="true" className="pkr-pic pkr-pic-icon"><Tv size={30} strokeWidth={1.75} /></span> : <ItemPicture src="/box-sizes/medium.svg" />}
              <span>{sea ? "Something else" : "Packages"}</span>
            </h3>
            <p className="pkr-hint">{sea ? "By sea, for a thing that is not a barrel, a box or a car. The business sends you its price on WhatsApp." : "Tap what is inside each package. The business sends you its price on WhatsApp."}</p>
            {otherLines.map((line) => {
              const question = electronicsQuestionFor(line);
              return (
              <OtherLineCard
                key={line.key}
                lang={lang}
                line={line}
                onAddPhotos={(files) => addPhotos(line, files)}
                onRemove={() => setLines((lines) => lines.filter((row) => row.key !== line.key))}
                onOtherDone={() => void askElectronics()}
                onRemovePhoto={(photoKey) => removePhoto(line.key, photoKey)}
                onUpdateLine={updateLine}
                otherQuestion={question && <ElectronicsQuestion disabled={sending} must={electronicsMust === line.key} onAnswer={answerElectronics} question={question} />}
                sea={sea}
                sending={sending}
                showErrors={tried === "items"}
                shownItems={shownItems}
                weightUnit={weightUnit}
              />
              );
            })}
          </div>
        )}

        <FieldError codes={shownItems} show={["pieces_required", "too_many_pieces", "inside_empty", "inside_invalid", "inside_quantity_invalid", "inside_paid_required", "inside_paid_invalid", "inside_condition_required", "inside_condition_invalid", "inside_model_required", "inside_other_required", "weight_invalid", "weight_kg_invalid", "unit_invalid", "quantity_invalid", "too_many_photos", "photo_invalid", "text_too_long", "category_invalid", "box_size_invalid", "dims_invalid", "too_many_cars", "car_not_offered"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {/* Kept on screen at the bottom of the phone while the list scrolls, with the piece count beside it. */}
        <div className="pkr-actions pkr-actions-sticky">
          {count > 0 && <span className="pkr-hint pkr-actions-count" data-no-translate>{piecesCountText(count, lang)}</span>}
          <button className="primary-button" data-loading={checkingItems} disabled={checkingItems} onClick={() => void continueFromItems()} type="button">Continue</button>
        </div>
      </section>
    );
  }

  if (step === "handoff") {
    // As in the app (RequestHandoffQuestion): a photo button for each way somebody here offers; a way nobody offers
    // is not shown at all. One tap answers and moves on, like the Sea / Air photo buttons (docs/SHIP_MODE_CHOICE.md).
    const anyWay = canBring || canCollect;
    // The day comes later on this path (not while company names are hidden).
    // With the Laawol choice the day is picked at Accept: no promise here.
    const dayLater = anyWay && !handled && progressPath({ viaBusiness, namesHidden }).includes("when");
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" disabled={quoting} onClick={() => go("items")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {header}
        <h2 id="pkr-handoff-q">How does it get to the company?</h2>
        {anyWay && <p className="pkr-lede">{canBring && canCollect ? "Tap one picture." : "Tap the picture."}</p>}
        {anyWay && (
          <div aria-labelledby="pkr-handoff-q" className="pkr-travel pkr-handoff-photos" role="group">
            {canBring && (
              <button aria-pressed={draft.handoff === "bring_in"} className={`pkr-travel-btn ${draft.handoff === "bring_in" ? "active" : ""}`} disabled={quoting} onClick={() => tapHandoff("bring_in")} type="button">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" className="pkr-handoff-photo-dropoff" height={449} src="/card-art/handoff-dropoff.jpg" width={800} />
                {draft.handoff === "bring_in" && <span aria-hidden="true" className="pkr-travel-tick"><Check size={22} strokeWidth={3.5} /></span>}
                <span className="pkr-travel-bar">
                  <span className="pkr-travel-words" data-speak="">
                    {/* French: the app's own words (sqsDropOffTitle), never "Je l’apporte" twice with its line. */}
                    <strong data-no-translate>{lang === "fr" ? "Je le dépose" : "Bring it in"}</strong>
                    <small>I bring it to the company&apos;s office</small>
                  </span>
                  <span aria-hidden="true" className="pkr-travel-go"><ChevronRight size={22} strokeWidth={3} /></span>
                </span>
              </button>
            )}
            {canCollect && (
              <button aria-pressed={draft.handoff === "collect"} className={`pkr-travel-btn ${draft.handoff === "collect" ? "active" : ""}`} disabled={quoting} onClick={() => tapHandoff("collect")} type="button">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" className="pkr-handoff-photo-pickup" height={449} src="/card-art/handoff-pickup.jpg" width={800} />
                {draft.handoff === "collect" && <span aria-hidden="true" className="pkr-travel-tick"><Check size={22} strokeWidth={3.5} /></span>}
                <span className="pkr-travel-bar">
                  <span className="pkr-travel-words" data-speak="">
                    <strong data-no-translate>{lang === "fr" ? "Ils viennent le chercher" : "Collect from me"}</strong>
                    <small>The company comes to my home</small>
                  </span>
                  <span aria-hidden="true" className="pkr-travel-go"><ChevronRight size={22} strokeWidth={3} /></span>
                </span>
              </button>
            )}
          </div>
        )}
        {canBring && !canCollect && <p className="pkr-notice pkr-handoff-note" data-speak="">Here, no company picks up yet.</p>}
        {!anyWay && <p className="pkr-notice" data-speak="">Not offered by this business</p>}
        {dayLater && <p className="pkr-hint pkr-handoff-later">You pick the day after this.</p>}
        <FieldError codes={shownHandoff} show={["handoff_invalid"]} />
        {quoteError && <p className="customer-field-error" role="alert">{quoteError}</p>}
        {!quoteError && errorFor("handoff") && <p className="customer-field-error" role="alert">{errorFor("handoff")}</p>}
      </section>
    );
  }

  if (step === "pickup") {
    // "Where do they pick it up?": its own screen after "Collect from me", as in the app; Continue gets the
    // pickup prices for this address (continueFromHandoff) and moves on.
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" disabled={quoting} onClick={() => go("handoff")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {header}
        <h2>Where do they pick it up?</h2>
        <p className="pkr-lede">Use where you are now, or type your address.</p>
        <div className="pkr-group pkr-pickup">
          {viaBusiness && modeOpts[0]?.collect.areas && (
            <p className="pkr-hint"><span>Areas covered:</span> <span data-no-translate>{modeOpts[0].collect.areas}</span></p>
          )}
          <div className="pkr-field">
            <StructuredAddressFields
              disabled={quoting}
              idPrefix="pkr-pickup"
              locateEnabled
              onChange={(parts) => {
                setQuoteError("");
                setPickupParts(parts);
                update({ pickupAddress: composeAddressLine(parts) });
              }}
              streetLabel="Pickup address"
              suggestionsEnabled
              value={pickupParts}
            />
            <FieldError codes={shownHandoff} id="pkr-address-error" show={["pickup_address_required", "text_too_long"]} text={shownHandoff.includes("pickup_address_required") ? (lang === "fr" ? "Indiquez l’adresse de collecte : rue, ville, État et code postal." : "Enter the pickup address: street, city, state and ZIP.") : undefined} />
          </div>
          {namesHidden || handled
            ? <p className="pkr-hint">The pickup fee depends on the address. You see it with your price.</p>
            : <p className="pkr-hint">The pickup fee depends on the address. You see each business&apos;s fee next.</p>}
        </div>
        <FieldError codes={shownHandoff} show={["handoff_invalid"]} />
        {quoteError && <p className="customer-field-error" role="alert">{quoteError}</p>}
        {!quoteError && errorFor("handoff") && <p className="customer-field-error" role="alert">{errorFor("handoff")}</p>}
        <div className="pkr-actions">
          <button className="primary-button" data-loading={quoting} disabled={quoting} onClick={() => void continueFromHandoff()} type="button">
            {quoting ? "Getting pickup prices..." : "Continue"}
          </button>
        </div>
      </section>
    );
  }

  if (step === "how" || step === "priority" || step === "ready") {
    const back = step === "how" ? () => go(handoffScreenFor(draft.handoff)) : step === "priority" ? () => go("how") : () => go("priority");
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" disabled={quoting} onClick={back} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {step === "how" && <HowQuestion how={choice.how} lang={lang} onPick={pickHow} />}
        {step === "priority" && <PriorityQuestion lang={lang} onPick={(priority) => { if (priority !== choice.priority) idempotencyKey.current = newIdempotencyKey(); answerChoice({ priority }); go("ready"); }} priority={choice.priority} />}
        {step === "ready" && <ReadyQuestionScreen lang={lang} onPick={(ready) => { if (ready !== choice.ready) idempotencyKey.current = newIdempotencyKey(); answerChoice({ ready }); go("people"); }} ready={choice.ready} />}
        {quoting && <p className="pkr-hint" role="status">Getting pickup prices...</p>}
        {step === "how" && quoteError && <p className="customer-field-error" role="alert">{quoteError}</p>}
      </section>
    );
  }

  if (step === "compare") {
    const none = rows.length === 0;
    // Exactly one business: "Accepting requests for <Country>", nothing to sort or select.
    const single = rows.length === 1;
    const compareCountry = modeOpts[0] ? countryName(modeOpts[0].country, lang) : "";
    const filtered = shown.shown.length === 0 && shown.blocked.length === 0;
    const filtering = activeFilters.picksUp || activeFilters.coversLoss || activeFilters.rated;
    const filterDefs: { key: keyof RowFilters; label: string; hidden?: boolean }[] = [
      { key: "picksUp", label: "Offers pickup", hidden: draft.handoff === "collect" },
      { key: "coversLoss", label: "Pays back if lost" },
      { key: "rated", label: "Has a rating" },
    ];
    // "Pay barrels now by card" belongs to the one business that is chosen or ticked alone, and never to a
    // barrel whose price is hidden: the business answers first (docs/HIDE_BARREL_PRICES.md).
    const payRow = askMode ? (ticked.length === 1 ? ticked[0] : null) : chosen;
    const renderRow = (row: CompareRow) => {
      const rating = ratingText(row.rating, row.reviewCount);
      const departure = departureText(row.departure, draft.shipMode, lang);
      const selected = askMode ? tickedSet.has(row.businessId) : chosenId === row.businessId;
      const area = areaText(row.option);
      return (
        <label className={`pkr-compare-row ${askMode ? "ask" : ""} ${selected ? "active" : ""} ${row.blocked ? "blocked" : ""}`} key={row.businessId}>
          {askMode ? (
            <input checked={selected} disabled={row.blocked} onChange={() => changeTicks(toggleTick(rows, ticks, row.businessId, tickScope))} type="checkbox" />
          ) : (
            <input checked={selected} disabled={row.blocked} name="pkr-business" onChange={() => update({ businessId: row.businessId, locationId: "", plannedDate: "", plannedWindow: "" })} type="radio" />
          )}
          <span className="pkr-compare-logo" aria-hidden="true">
            {row.option.profileImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="" src={row.option.profileImageUrl} />
            ) : (
              <Store size={18} />
            )}
          </span>
          <span className="pkr-compare-body">
            <strong data-no-translate>{row.businessName}</strong>
            {/* Signed-in accounts only: a guest's rows carry no phone (docs/BUSINESS_NUMBERS.md). With calls on, a
                compact "Need an answer now?" row; the request stays the main way (docs/LAAWOL_CALLS.md). */}
            <LaawolCallButtons
              businessId={row.businessId}
              businessName={row.businessName}
              callsEnabled={callsEnabled}
              country={compareCountry}
              countryId={row.option.country?.id}
              lang={lang}
              phone={row.option.businessPhone}
              phoneE164={row.option.businessPhoneE164}
              source="compare"
              variant="row"
            />
            {draft.handoff === "collect" ? (
              (pickupAreasLine(row.option.collect.areas, lang) || area) && <small data-no-translate>{pickupAreasLine(row.option.collect.areas, lang) || area}</small>
            ) : (
              area && <small data-no-translate>{area}</small>
            )}
            {rating && <small data-no-translate>{rating}</small>}
            {departure && <small data-no-translate>{departure}</small>}
            <span className="pkr-tags">
              {row.coversLoss && <span className="pkr-tag">Pays back if lost</span>}
              {askMode && row.slow && <span className="pkr-tag pkr-tag-slow">Often slow to answer</span>}
            </span>
            {row.carsLeftOut > 0 && <small>Doesn&apos;t ship cars — packages only</small>}
            {row.packagesLeftOut > 0 && <small>Ships cars only</small>}
          </span>
          <span className="pkr-compare-total">
            {row.blocked ? (
              <small>Doesn&apos;t pick up there</small>
            ) : (
              <>
                {!row.allPriced && row.pricedCents > 0 && <small>Price so far</small>}
                {totalText(row, lang) && <strong data-no-translate>{totalText(row, lang)}</strong>}
                {!totalText(row, lang) && row.hasCar && <strong>Price on request</strong>}
                {!row.allPriced && <PriceBreakdown lang={lang} row={row} />}
                {draft.handoff === "collect" && (
                  pickupFeeLine(row, lang) && <small data-no-translate>{pickupFeeLine(row, lang)}</small>
                )}
              </>
            )}
          </span>
        </label>
      );
    };
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" onClick={() => go(handled ? "how" : handoffScreenFor(draft.handoff))} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {single ? <h2 data-no-translate>{acceptingHeading(compareCountry, lang)}</h2> : <h2>{askMode ? "Choose the companies" : "Compare businesses"}</h2>}
        {none ? (
          <p className="pkr-notice" role="status">No business takes it that way. Go back and change how it gets there.</p>
        ) : (
          <>
            <p className="pkr-lede" data-no-translate>{acceptingText(rows, compareCountry, lang)}</p>
            {!single && tools.show && (
            <div className="pkr-compare-tools">
              <label className="pkr-field">
                <span>Sort by</span>
                <select onChange={(event) => setSort(event.target.value as SortKey)} value={tools.sorts.includes(sort) ? sort : "best"}>
                  {tools.sorts.map((key) => (
                    <option key={key} value={key}>{SORT_LABELS[key]}</option>
                  ))}
                </select>
              </label>
              {!askMode && tools.filters.length > 0 && (
              <fieldset className="pkr-segments">
                <legend>Show only</legend>
                {filterDefs.filter((def) => !def.hidden && tools.filters.includes(def.key)).map((def) => (
                  <label className={filters[def.key] ? "active" : ""} key={def.key}>
                    <input checked={filters[def.key]} onChange={(event) => setFilters((f) => ({ ...f, [def.key]: event.target.checked }))} type="checkbox" />
                    <span>{def.label}</span>
                  </label>
                ))}
              </fieldset>
              )}
            </div>
            )}
            {askMode && !single && (
              <div className="pkr-select-all">
                <label className="pkr-select-all-box">
                  <input checked={allTicked(rows, ticks, tickScope)} onChange={() => changeTicks(toggleAllTicks(rows, ticks, tickScope))} type="checkbox" />
                  <span>Select all</span>
                </label>
                {rows.length > 0 && allTicked(rows, ticks, tickScope) && <span aria-live="polite" data-no-translate>{allSelectedText(lang)}</span>}
              </div>
            )}
            <div className="pkr-compare" role={askMode ? "group" : "radiogroup"} aria-label="Businesses">
              {limited.shown.map(renderRow)}
              {limited.blocked.map(renderRow)}
            </div>
            {limited.hasMore && (
              <button aria-expanded="false" className="secondary-button pkr-show-more" data-no-translate onClick={() => setExpanded(true)} type="button">{showMoreText(lang)}</button>
            )}
            {filtered && filtering && (
              <p className="pkr-notice" role="status">
                No business matches these filters.{" "}
                <button className="text-button" onClick={() => setFilters(NO_FILTERS)} type="button">Clear filters</button>
              </p>
            )}
            {draft.handoff === "collect" && pickupLeavesOutBusinesses(options, { countryId: draft.countryId, mode: draft.shipMode, lines: draft.lines, handoff: "collect" }) && (
              <p className="pkr-hint" data-no-translate>
                {pickupLeftOutText(lang).line}
                <button className="text-button pkr-inline-link" onClick={() => go("handoff")} type="button">{pickupLeftOutText(lang).action}</button>
              </p>
            )}
            {rows.some((row) => row.pricedCents > 0) && <p className="pkr-hint">These are today&apos;s prices. Items that are weighed get their final price at the counter.</p>}
            {askMode && <p className="pkr-hint" data-no-translate>{button.helper}</p>}
            {soleCarsOnlyBlocked && (
              <div className="pkr-notice" role="alert">
                <p>{CARS_ONLY_NOTICE}</p>
                <button className="secondary-button" onClick={removePackages} type="button"><Trash2 size={16} aria-hidden="true" /> Remove the other items</button>
              </div>
            )}
            {soleLacksCars && (
              <div className="pkr-notice" role="alert">
                <p>This business does not ship cars. Remove the car or choose another business.</p>
                <button className="secondary-button" onClick={removeCars} type="button"><Trash2 size={16} aria-hidden="true" /> Remove the car</button>
              </div>
            )}
            {payRow?.option.cardBarrelBooking && !barrelPriceHidden(payRow.option) && onPayByCard && allBarrels && (
              <button className="text-button pkr-card-pay" onClick={() => onPayByCard(payRow.option)} type="button">
                <CreditCard aria-hidden="true" size={16} /> Pay barrels now by card
              </button>
            )}
          </>
        )}
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {!none && (
          <div className="pkr-actions">
            {askMode ? (
              <button className="primary-button" data-no-translate disabled={button.action === "none"} onClick={continueFromCompare} type="button">{button.label}</button>
            ) : (
              <button className="primary-button" onClick={continueFromCompare} type="button">Continue</button>
            )}
            <p className="pkr-hint" data-no-translate>{paymentNote(lang)}</p>
          </div>
        )}
      </section>
    );
  }

  // Send refused for a name or a number: the screen stays, this red line above the fields in red (as in the app).
  const peopleBanner = tried === "people" && peopleErrors.length > 0 ? (
    <p className="customer-field-error pkr-fix-banner" role="alert">Check the highlighted fields.</p>
  ) : null;

  const peopleFields = (
    <>
    <div className="pkr-group">
      <h3>Who is sending it?</h3>
      <label className="pkr-field">
        <span>Your name</span>
        <input autoComplete="name" maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ senderName: event.target.value })} value={draft.senderName} {...fieldFlags(shownPeople, ["sender_name_required"], "pkr-sender-name-error")} />
        <FieldError codes={shownPeople} id="pkr-sender-name-error" show={["sender_name_required"]} />
      </label>
      <CustomerPhoneField
        error={shownPeople.includes("sender_phone_invalid") ? REQUEST_ERROR_MESSAGES.sender_phone_invalid : undefined}
        id="pkr-sender-phone"
        initialCountryCode="US"
        label="Your WhatsApp number"
        onChange={(value) => update({ senderPhone: value })}
        onTyped={(typed) => { typedPhones.current.sender = typed; }}
        value={draft.senderPhone}
      />
    </div>
    <div className="pkr-group">
      <h3>Who receives it?</h3>
      <label className="pkr-field">
        <span>Receiver&apos;s name</span>
        <input maxLength={REQUEST_LIMITS.name} onChange={(event) => update({ receiverName: event.target.value })} value={draft.receiverName} {...fieldFlags(shownPeople, ["receiver_name_required"], "pkr-receiver-name-error")} />
        <FieldError codes={shownPeople} id="pkr-receiver-name-error" show={["receiver_name_required"]} />
      </label>
      <CustomerPhoneField
        error={shownPeople.includes("receiver_phone_invalid") ? REQUEST_ERROR_MESSAGES.receiver_phone_invalid : undefined}
        id="pkr-receiver-phone"
        initialCountryCode={receiverCountry}
        key={receiverCountry}
        hint={receiverPhoneHelp(lang)}
        label="Receiver's phone"
        onChange={(value) => update({ receiverPhone: value })}
        onTyped={(typed) => { typedPhones.current.receiver = typed; }}
        value={draft.receiverPhone}
      />
    </div>
    </>
  );

  if (step === "people" && asking) {
    const names = askRows.map((row) => row.businessName);
    const countryLabel = modeOpts[0] ? countryName(modeOpts[0].country, lang) : "";
    return (
      <section className="pkr-card pkr-ask-people" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" disabled={sending} onClick={() => go(laawol ? "ready" : namesHidden ? (handled ? "how" : handoffScreenFor(draft.handoff)) : "compare")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        <h2 data-no-translate>{laawol ? handledWords(lang).getPrice : namesHidden ? askAllHeading(lang) : askHeading(lang)}</h2>
        {laawol ? null : namesHidden ? (
          <>
            <p className="pkr-lede" data-no-translate>{askAllText(lang)}</p>
            {onSignIn && (
              <div className="pkr-ask-box">
                <span>Have an account? Sign in to choose the companies.</span>
                <button className="text-button" disabled={sending} onClick={onSignIn} type="button">Sign in</button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="pkr-lede">One request. Each business sends you its price. You pick one.</p>
            <div className="pkr-ask-box">
              <div>
                <small>Sending to</small>
                <strong data-no-translate>{namesText(names, lang)}</strong>
              </div>
              <button className="text-button" disabled={sending} onClick={() => go("compare")} type="button">Change</button>
            </div>
          </>
        )}
        <div className="pkr-ask-box">
          <div>
            <small>Travels</small>
            <strong className="pkr-review-mode">
              {draft.shipMode === "air" ? <Plane aria-hidden="true" size={18} /> : <Ship aria-hidden="true" size={18} />}
              <span>{draft.shipMode === "air" ? "By air" : "By sea"}</span>
              <span data-no-translate>· {countryLabel}</span>
            </strong>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("where")} type="button">Change</button>
        </div>
        <div className="pkr-ask-box column">
          {laawol ? <small>What you are sending</small> : <small>What they will see</small>}
          <strong data-no-translate>{piecesCountText(pieceCount(draft.lines), lang)}</strong>
          {!namesHidden && !laawol && <span data-no-translate>{countryLabel}</span>}
          {pieceSummaryLines(draft.lines, lang).map((line, index) => (
            <span data-no-translate key={`piece-${index}`}>{line}</span>
          ))}
          {carSummaryLines(draft.lines, lang).map((line) => (
            <span data-no-translate key={line}>{line}</span>
          ))}
          {!laawol && carCount(draft.lines) > 0 && askRows.some((row) => row.carsLeftOut > 0) && (
            <span data-no-translate>{carsGoOnlyToText(carCount(draft.lines), askRows.filter((row) => row.takesCars).map((row) => row.businessName), lang)}</span>
          )}
          {!namesHidden && !laawol && <span>{draft.shipMode === "air" ? "By air" : "By sea"}</span>}
          {!laawol && <span>{handoff === "collect" ? "Pickup: they see the area only, never your street" : "You drop it off at the business"}</span>}
        </div>
        <NeededByPicker
          disabled={sending}
          lang={lang}
          mode={draft.shipMode}
          onChange={(next) => setDraft((d) => ({ ...d, neededBy: next }))}
          {...(airOk && draft.shipMode !== "air" ? { onSwitchToAir: switchToAir } : {})}
          value={draft.neededBy}
        />
        {peopleBanner}
        {peopleFields}
        <FieldError codes={shownPeople} show={["text_too_long"]} />
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        {/* Laawol gets the price: nothing about how the companies answer (owner, 2027-01-02). */}
        {!laawol && <p className="pkr-hint pkr-trust" data-no-translate><Lock aria-hidden="true" size={16} /> {trustLine(true, lang)}</p>}
        {aiReady && <ReadyFixLines disabled={sending} fixes={fixRecords} onUndo={undoFix} />}
        {laawol && weekendLine && <p className="lh-weekend" data-no-translate role="status">{weekendLine}</p>}
        {readyShown ? (
          <ReadyCheckPanel onAnswer={answerReady} onSendAnyway={sendReadyAnyway} photoUrlOf={readyPhotoUrl} questions={readyShown.questions} ref={checkPanel} sendLabel={<span data-no-translate>{askSendLabel(lang)}</span>} sending={sending} />
        ) : checkShown ? (
          <RequestCheckPanel onAnswer={answerCheck} onSendAnyway={sendAnyway} questions={checkShown.questions} ref={checkPanel} sending={sending} />
        ) : (
          <div className="pkr-actions">
            {checking && <CheckingRequest />}
            <button className="primary-button" data-loading={sending} disabled={sending || checking} onClick={() => void sendAsk()} type="button">
              {uploadingPhotos ? "Uploading photos..." : sending ? "Sending request..." : <span data-no-translate>{askSendLabel(lang)}</span>}
            </button>
          </div>
        )}
      </section>
    );
  }

  if (!option || !chosen) {
    // The chosen business no longer fits (its prices or hours changed).
    return (
      <section className="pkr-card pkr-notice" role="alert">
        <p>{CHOOSE_BUSINESS}</p>
        <button className="secondary-button" onClick={() => go(viaBusiness ? handoffScreenFor(draft.handoff) : "compare")} type="button">Back</button>
      </section>
    );
  }

  const summary = (
    <div className="pkr-summary">
      {carCount(draft.lines) > 0 && <CarsList lines={carSummaryLines(draft.lines, lang)} />}
      {totalText(chosen, lang) && <p><span>{!chosen.allPriced && chosen.pricedCents > 0 ? "Price so far" : "Total"}</span> <strong data-no-translate>{totalText(chosen, lang)}</strong></p>}
      {!chosen.allPriced && <PriceBreakdown lang={lang} row={chosen} />}
      {handoff === "collect" && chosen.pickupFeeCents !== null && (
        <p className="pkr-hint"><span>Includes a pickup fee of</span> <span data-no-translate>{pickupFeeText(chosen, lang)}</span></p>
      )}
      {chosen.piecesToQuote > 0 && <p className="pkr-hint">This is not the full price yet. The business will price the rest and send you the full price on WhatsApp before you bring anything.</p>}
    </div>
  );

  if (step === "when") {
    const spots = option.bringIn.locations;
    const days = offerableDays(handoff === "collect" ? pickupDays : bringDays, { handoff: handoff || "bring_in", hours: location?.hours, zone });
    const dayClosed = Boolean(dateKey) && !days.some((day) => day.key === dateKey && day.open);
    // One message for a day with nothing to pick: the closed-day error, else "No time left that day".
    const emptyToday = Boolean(dateKey) && windows.length === 0 && !dayClosed && !DAY_ERRORS.some((code) => shownWhen.includes(code));
    return (
      <section className="pkr-card" ref={cardRef}>
        {progressBar}
        <button className="text-button pkr-back" onClick={() => go(viaBusiness ? handoffScreenFor(draft.handoff) : "compare")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
        {header}
        {summary}
        <h2>{handoff === "collect" ? "When should they come?" : "When will you bring it?"}</h2>
        {handoff === "bring_in" && (
          <div className="pkr-group">
            {spots.length > 1 && (
              <label className="pkr-field">
                <span>Drop-off location</span>
                <select onChange={(event) => update({ locationId: event.target.value, plannedDate: "", plannedWindow: "" })} value={draft.locationId} {...fieldFlags(shownWhen, ["location_invalid"], "pkr-location-error")}>
                  <option value="">Choose a location</option>
                  {spots.map((spot) => (
                    <option data-no-translate key={spot.id} value={spot.id}>{spot.label}</option>
                  ))}
                </select>
                <FieldError codes={shownWhen} id="pkr-location-error" show={["location_invalid"]} />
              </label>
            )}
            {location && (
              <div className="pkr-place">
                <MapPin aria-hidden="true" size={18} />
                <div>
                  <strong data-no-translate>{location.label}</strong>
                  <span data-no-translate>{location.address}</span>
                  <span className="pkr-hours" data-no-translate>{hoursLines(location.hours, lang).join(" · ")}</span>
                </div>
              </div>
            )}
          </div>
        )}
        {handoff === "collect" && (
          <div className="pkr-place">
            <Truck aria-hidden="true" size={18} />
            <div>
              <small>Pickup address</small>
              <span data-no-translate>{draft.pickupAddress.trim()}</span>
            </div>
          </div>
        )}
        {(handoff === "collect" || location) && (
          <div className="pkr-group">
            <label className="pkr-field">
              <span>Day</span>
              <select
                onChange={(event) => {
                  // A closed day can be neither picked nor kept: the list still names it ("closed"), the choice does not take it.
                  const picked = days.find((day) => day.key === event.target.value);
                  if (picked && !picked.open) return;
                  update(handoff === "collect" ? { pickupDate: event.target.value, pickupWindow: "" } : { plannedDate: event.target.value, plannedWindow: "" });
                }}
                value={dayClosed ? "" : dateKey}
                {...fieldFlags(shownWhen, DAY_ERRORS, "pkr-day-error")}
              >
                <option value="">Choose a day</option>
                {days.map((day) => (
                  <option data-no-translate disabled={!day.open} key={day.key} value={day.key}>{day.label}</option>
                ))}
              </select>
              <FieldError codes={shownWhen} id="pkr-day-error" show={DAY_ERRORS} />
            </label>
            {dateKey && (
              <fieldset className="pkr-segments" {...fieldFlags(shownWhen, ["window_invalid", "pickup_window_invalid"], "pkr-window-error")}>
                <legend>Time window</legend>
                {windows.map((slot) => {
                  const value = handoff === "collect" ? draft.pickupWindow : draft.plannedWindow;
                  return (
                    <label className={value === slot.value ? "active" : ""} key={slot.value}>
                      <input
                        checked={value === slot.value}
                        name="pkr-window"
                        onChange={() => update(handoff === "collect" ? { pickupWindow: slot.value } : { plannedWindow: slot.value })}
                        type="radio"
                      />
                      <span data-no-translate>{windowText(slot.value, lang)}</span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {dateKey && windows.length > 0 && whenErrors.some((code) => code === "window_invalid" || code === "pickup_window_invalid") && (
              <p className="pkr-hint" data-no-translate>{lang === "fr" ? "Choisissez un créneau de 2 heures pendant les heures d’ouverture." : "Pick a 2-hour window during opening hours."}</p>
            )}
            {emptyToday && <p className="pkr-hint" role="status">No time left that day. Pick another day.</p>}
            {/* The error only after "Continue" with no valid window, and gone the moment one is chosen. */}
            <FieldError codes={shownWhen.filter((code) => whenErrors.includes(code))} id="pkr-window-error" show={["window_invalid", "pickup_window_invalid"]} />
            {handoff === "collect" && (
              <label className="pkr-field">
                <span>Note for the driver (optional)</span>
                <input maxLength={REQUEST_LIMITS.note} onChange={(event) => update({ pickupNote: event.target.value })} value={draft.pickupNote} />
              </label>
            )}
            <p className="pkr-hint" data-no-translate>{paymentNote(lang)}</p>
          </div>
        )}
        {error && <p className="customer-field-error" role="alert">{error}</p>}
        <div className="pkr-actions">
          <button className="primary-button" onClick={continueFromWhen} type="button">Continue</button>
        </div>
      </section>
    );
  }

  // step === "people"
  return (
    <section className="pkr-card" ref={cardRef}>
      {progressBar}
      <button className="text-button pkr-back" disabled={sending} onClick={() => go(arrangesHandover(option, handoff) ? (viaBusiness ? handoffScreenFor(handoff) : "compare") : "when")} type="button"><ArrowLeft size={16} aria-hidden="true" /> Back</button>
      {header}
      {summary}
      {/* The last look before sending (docs/SHIP_MODE_CHOICE.md §3): each answer with its own way back. */}
      <div className="pkr-review">
        <strong className="pkr-review-title">Check your request</strong>
        <div className="pkr-review-row">
          <div>
            <small>Travels</small>
            <span className="pkr-review-mode">
              {draft.shipMode === "air" ? <Plane aria-hidden="true" size={18} /> : <Ship aria-hidden="true" size={18} />}
              <span>{draft.shipMode === "air" ? "By air" : "By sea"}</span>
            </span>
          </div>
          {modeAsked && <button className="text-button" disabled={sending} onClick={() => go("where")} type="button">Change</button>}
        </div>
        <div className="pkr-review-row">
          <div>
            <small>Going to</small>
            <span data-no-translate>{countryName(option.country, lang)}</span>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("where")} type="button">Change</button>
        </div>
        <div className="pkr-review-row">
          <div>
            <small>What you are sending</small>
            <span data-no-translate>{piecesCountText(pieceCount(draft.lines), lang)}</span>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go("items")} type="button">Change</button>
        </div>
        <div className="pkr-review-row">
          <div>
            <small>{handoff === "collect" ? "The business picks it up" : "You bring it in"}</small>
            <span data-no-translate>
              {arrangesHandover(option, handoff)
                ? arrangeHandoverText(lang)
                : handoff === "collect"
                  ? whenText(draft.pickupDate, draft.pickupWindow, lang)
                  : whenText(draft.plannedDate, draft.plannedWindow, lang)}
            </span>
          </div>
          <button className="text-button" disabled={sending} onClick={() => go(arrangesHandover(option, handoff) ? "handoff" : "when")} type="button">Change</button>
        </div>
        {neededShown && (
          <div className="pkr-review-row">
            <div>
              <small data-no-translate>{neededWords.reviewTitle}</small>
              <span data-no-translate>{neededWords.needed(neededShown.date)}</span>
            </div>
          </div>
        )}
      </div>
      <NeededByPicker
        disabled={sending}
        lang={lang}
        mode={draft.shipMode}
        onChange={(next) => setDraft((d) => ({ ...d, neededBy: next }))}
        {...(airOk && draft.shipMode !== "air" ? { onSwitchToAir: switchToAir } : {})}
        value={draft.neededBy}
      />
      {peopleBanner}
      {peopleFields}
      <FieldError codes={shownPeople} show={["text_too_long"]} />
      {error && <p className="customer-field-error" role="alert">{error}</p>}
      <p className="pkr-hint pkr-trust" data-no-translate>{trustLine(false, lang)}</p>
      {aiReady && <ReadyFixLines disabled={sending} fixes={fixRecords} onUndo={undoFix} />}
      {readyShown ? (
        <ReadyCheckPanel onAnswer={answerReady} onSendAnyway={sendReadyAnyway} photoUrlOf={readyPhotoUrl} questions={readyShown.questions} ref={checkPanel} sendLabel={<span data-no-translate>{lang === "fr" ? "Envoyer ma demande" : "Send my request"}</span>} sending={sending} />
      ) : checkShown ? (
        <RequestCheckPanel onAnswer={answerCheck} onSendAnyway={sendAnyway} questions={checkShown.questions} ref={checkPanel} sending={sending} />
      ) : (
        <div className="pkr-actions">
          {checking && <CheckingRequest />}
          <button className="primary-button" data-loading={sending} disabled={sending || checking} onClick={() => void send()} type="button">
            {uploadingPhotos ? "Uploading photos..." : sending ? "Sending request..." : <span data-no-translate>{lang === "fr" ? "Envoyer ma demande" : "Send my request"}</span>}
          </button>
        </div>
      )}
    </section>
  );
  };

  const photoCopy = photoReminder ? photoReminderCopy(photoReminder.titles, lang, laawol) : null;
  const anyPhoto = draft.lines.some((line) => hasPhotos(line) && line.photos.length > 0);
  // Which way the package goes: asked first when the route exists, until the customer started the other form.
  const startedFromUs = fromUsStarted({ countryId: draft.countryId, filledCountry, step, resuming: resume !== null });
  const way = !toUsOffered ? "from_us" : direction === "" ? (startedFromUs ? "from_us" : "choose") : direction;
  if (direction === "to_us" && toUs === null && !toUsFailed) {
    // Opened from "From: Guinea" and the route is still loading: never flash the other form.
    return (
      <div className="customer-service-loading" role="status">
        <span className="loading-spinner" />
        Loading businesses...
      </div>
    );
  }
  if (way === "to_us" && toUs && toUsOffered) {
    return (
      <ToUsRequestForm
        answer={toUs}
        initial={toUsKept}
        onBack={() => {
          setToUsKept(null);
          setDirection("choose");
        }}
        senderName={senderName}
        senderPhone={senderPhone}
        viaBusiness={viaBusiness}
      />
    );
  }
  if (way === "choose" && toUs) {
    return <DirectionChoice answer={toUs} onFromUs={() => setDirection("from_us")} onToUs={() => setDirection("to_us")} />;
  }
  return (
    <>
      {resume && step !== "sent" && (
        <section aria-labelledby="pkr-resume-title" className="pkr-resume" role="region">
          <p className="pkr-resume-title" id="pkr-resume-title"><strong>Continue where you left off?</strong></p>
          <div className="pkr-resume-actions">
            <button className="primary-button" onClick={continueDraft} type="button">Continue</button>
            <button className="secondary-button" onClick={startOver} type="button">Start over</button>
          </div>
        </section>
      )}
      {photosAgain && !anyPhoto && step !== "sent" && !resume && (
        <p className="pkr-resume pkr-resume-note" role="status">
          <span>Add your photos again.</span>
          <button aria-label="Close" className="icon-button" onClick={() => setPhotosAgain(false)} type="button"><X size={16} aria-hidden="true" /></button>
        </p>
      )}
      {screen()}
      {/* "Need help?" under every question screen, as in the app (never on the sent screen). */}
      {step !== "sent" && !loading && <RequestHelpLine />}
      {photoReminder && photoCopy && (
        <PhotoReminderDialog
          copy={photoCopy}
          onAddPhoto={addPhotoFirst}
          onDismiss={() => setPhotoReminder(null)}
          onSendWithout={sendWithoutPhoto}
          tertiary={<button className="pkr-photo-dialog-later" data-no-translate onClick={sendPhotoLater} type="button">{photoLaterCopy(lang).sendLater}</button>}
        />
      )}
      <input
        accept="image/*"
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          dialogPhotoChosen(event.target.files);
          event.target.value = "";
        }}
        ref={dialogPhotoInput}
        tabIndex={-1}
        type="file"
      />
    </>
  );
}

/** Which pieces are priced and which still wait for the business's price (never "$0"). */
type WebLang = ReturnType<typeof currentWebLanguage>;
function PriceBreakdown({ row, lang }: { row: CompareRow; lang: WebLang }) {
  const { priced, waiting } = priceBreakdown(row, lang);
  return (
    <>
      {priced && <small data-no-translate>{priced}</small>}
      {waiting && <small data-no-translate>{waiting}</small>}
    </>
  );
}

/** A picture beside a thing the customer can send (most customers read little: the picture says what it is). */
function ItemPicture({ src, fit = "drawing" }: { src: string; fit?: "drawing" | "car" }) {
  return (
    <span aria-hidden="true" className={`pkr-pic pkr-pic-${fit}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" height={56} src={src} width={56} />
    </span>
  );
}

/** The cars of a request, one line each ("2015 Toyota Camry · Runs: Yes"), priced on request. */
function CarsList({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="pkr-cars-list" aria-label="Cars">
      {lines.map((line) => (
        <li data-no-translate key={line}>{line}</li>
      ))}
    </ul>
  );
}
