"use client";

import { TRANSIT_CHOICES, canMeetFor, canMeetWords, keyValid, neededLine, priceFormWords, readTransitValue, startKeyOf, transitLabel, transitValid, transitValue, type NeededBy } from "@/lib/arrive-by";
import { confirmedWaitingAction, confirmedWaitingText } from "@/lib/confirmed-waiting-note";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import {
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  History,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Store,
  Tag,
  Truck,
  Users,
  X,
  XCircle,
} from "lucide-react";

import { BestPriceDialog, BestPriceForm } from "@/components/business/best-price-dialog";
import { bestPriceOpen, bestSentText, childHandlingOf, words as handledWords, type BestPriceAsk } from "@/lib/laawol-handles";
import { BusinessMessagesBlock } from "@/components/request-messages";
import { ToUsCardLines, ToUsHandoverBlock } from "@/components/business/to-us-request";
import { readMessageSummary } from "@/lib/request-messages";
import { RequestPhotos, requestPhotoPaths } from "@/components/business/request-photos";
import { PhotoAskBox, WaitingForPhotoBadge } from "@/components/business/photo-ask-box";
import { pieceDescriptionAddsToBox, requestSummaryText } from "@/lib/package-box";
import { RequestBoxDetail, RequestPayNow } from "@/components/business/request-box-and-pay";
import { CustomerLanguageTag } from "@/components/customer-language-tag";
import { requestLanguage } from "@/lib/customer-language";
import { RequestInsideDetail, pieceInside } from "@/components/business/request-inside-detail";
import { RequestCarDetail } from "@/components/request-car-detail";
import { lineTotalTexts, openRowDrafts, quotedRowQuantity, rowModeWords, rowSumText, type RowMode } from "@/lib/estimate-row-price";
import { carPieceLine } from "@/lib/package-cars";
import {
  BARGAIN_PERCENTS,
  answerPayload as bargainAnswerPayload,
  bargainCardTitle,
  bargainNoticeText,
  bargainSettingsOf,
  counterReading,
  dismissNotice,
  noticeDismissed,
  percentOptionText,
  waitingBargainOf,
  yesButtonText,
} from "@/lib/package-bargain";
import { ReceivedByOptions } from "@/components/business/received-by-options";
import { ContainerLabelsDialog } from "@/components/business/container-labels-dialog";
import { PiecesEditor } from "@/components/business/pieces-editor";
import { ProofFields } from "@/components/business/proof-fields";
import {
  emptyProofDraft,
  proofDraftProblems,
  proofPayloadFor,
  proofProblemText,
  proofSectionShown,
  type PackageShipMode,
  type ProofDraft,
} from "@/lib/package-proof";
import { ShipModeLabel, ShipsByChoice } from "@/components/business/ships-by";
import { CONTAINER_MESSAGES } from "@/lib/container-manifest";
import { readPiecePrice, type PieceDraft } from "@/lib/piece-drafts";
import { PRICE_MODE, PRICE_MODE_HINT, PRICE_MODE_OPTIONS, packagePriceModeOf, type PriceMode } from "@/lib/package-price-mode";
import {
  comingToday,
  piecePriceOf,
  pieceNeedsWeight,
  plannedWindowOf,
  priceBasisText,
  readWeight,
  weighedPriceInput,
  windowText,
} from "@/lib/business-price-list";
import { unitOf } from "@/lib/package-price-list";
import { PerKgCustomerReads, PerKgEditor, PerKgRemember, PerKgScale, SCALE_PHOTO_KEY } from "@/components/business/per-kg-editor";
import {
  OPTION_ERROR_CODES,
  closedLineOf,
  closedLineText,
  closedResultTile,
  groupPieces,
  groupPriceToPieces,
  groupSumText,
  groupTitle,
  groupTypedFromPieces,
  initialSplit,
  moreOptionsOpen,
  progressOf,
  progressWords,
  type GroupInput,
  type GroupMode,
  type PieceGroup,
} from "@/lib/request-groups";
import {
  EXAMPLE_TENTHS,
  costOf,
  draftOfPrice,
  neverHigher,
  openPerKgDraft,
  perKgPayload,
  perKgScope,
  readPerKgDraft,
  readSavedPrice,
  readTenths,
  sharesOf,
  storedPerKg,
  storedPerKgText,
  type PerKgDraft,
} from "@/lib/package-per-kg";
import { CopyValue } from "@/components/copy-value";
import { auth, functions } from "@/lib/firebase";
import { RECEIPT_MODE_OPTIONS, receiptSendMode, type ReceiptSendMode } from "@/lib/package-receipt";
import { currentLanguage } from "@/lib/format";
import { chargeTypeFor, payChip, requestPayNowOf } from "@/lib/pay-now";
import { INVOICE_PAYMENT_METHODS, INVOICE_PAYMENT_METHOD_LABELS, centsToInput as ledgerCentsToInput, type InvoicePaymentMethod } from "@/lib/invoice-ledger";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { MessageCustomerButton } from "@/components/support/message-customer";
import { CallCustomerButton } from "@/components/business/call-customer-button";
import {
  LOCK_HEARTBEAT_MS,
  PICKUP_WINDOW_LABELS,
  PICKUP_WINDOWS,
  DEFAULT_TIME_ZONE,
  estimateScheduleDraft,
  pickableDays,
  pickupWhen,
  pieceKindLabel,
  REQUEST_ERROR_MESSAGES,
  REQUEST_STATUS_LABELS,
  WEEK_DAYS,
  centsToInput,
  countryName,
  draftSavings,
  draftTotalCents,
  estimateDraftExtras,
  estimateDraftPrices,
  requestListPrices,
  isPriceRaise,
  RAISE_REASONS,
  RAISE_REASON_LABELS,
  RAISE_TEXT_MAX,
  type RaiseDraft,
  type RaiseReason,
  type EstimateDraftExtras,
  expectedRequests,
  filterRequests,
  lockView,
  moneyText,
  plannedDayText,
  readDollars,
  receiveDraftsFrom,
  receivePrefillOnePrice,
  receivePrefillCents,
  requestForAllSavedCents,
  requestContactSealed,
  requestListChange,
  receivedLineStubs,
  receiveCarDraftsFrom,
  type ReceiveCarDraft,
  receivePayload,
  receivePrefillPickupFeeCents,
  receiveTakesPickupFee,
  requestEstimate,
  requestFailure,
  requestFilterCounts,
  requestHistory,
  requestLink,
  requestLocationsFor,
  requestPieces,
  requestSettingsDraft,
  requestSettingsPayload,
  requestSettingsProblems,
  lookupRequestCodePayload,
  normalizeRequestCode,
  PROOF_SETTING_COPY,
  PROOF_SETTING_KEYS,
  requestStatus,
  receivedFlash,
  sendEstimatePayload,
  slugEditable,
  todayKeyIn,
  type RequestFilter,
  type RequestSettingsDraft,
  type SettingsLocation,
  type WeekDay,
} from "@/lib/package-requests";
import {
  OUTCOME_LABELS,
  answerByText,
  askCounters,
  askState,
  closedAsks,
  closedAtMs,
  isAutoPriced,
  isChosenAsk,
  isOpenAsk,
  mayAskAbout,
  mayAskQuestion,
  itemQuestionPayload,
  itemQuestionProblem,
  questionIsAnswered,
  questionsAbout,
  QUESTION_ASKS,
  QUESTION_ASK_LABELS,
  type AskQuestionRow,
  type QuestionAsk,
  monthKeyIn,
  notForUsPayload,
  openToText,
  priceNoteProblem,
  priceWasText,
  questionPayload,
  questionProblem,
  questionsOf,
  rankText,
  rateText,
  readUsualRange,
  sentHeldText,
  showCounters,
  usualRangeText,
  ASK_QUESTION_MAX,
  type ClosedState,
} from "@/lib/package-ask-console";
import type { FirestoreRow } from "@/types/admin";

type Row = Record<string, unknown>;

const DAY_LABELS: Record<WeekDay, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

function asRow(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

function str(value: unknown, max = 200): string {
  return String(value ?? "").trim().slice(0, max);
}

type ArriveMode = "air" | "sea";

/** The customer's "needed by" on a request row, or null. */
function neededByOf(row: Row): NeededBy | null {
  const raw = asRow(row.neededBy);
  return keyValid(raw.date) ? { date: raw.date as string, reason: (["new_year", "korite", "tabaski"].includes(str(raw.reason)) ? str(raw.reason) : "date") as NeededBy["reason"] } : null;
}

function transitOf(raw: unknown): { minDays: number; maxDays: number } | null {
  const row = asRow(raw);
  const value = { minDays: Number(row.minDays), maxDays: Number(row.maxDays) };
  return transitValid(value) ? value : null;
}

function canMeetOf(raw: unknown): "yes" | "maybe" | "no" | "" {
  return raw === "yes" || raw === "maybe" || raw === "no" ? raw : "";
}

/** The five choices for the mode, plus the saved range when it is not one of them. */
function transitOptions(mode: ArriveMode, current: string): [number, number][] {
  const list: [number, number][] = TRANSIT_CHOICES[mode].map(([a, b]) => [a, b]);
  const extra = readTransitValue(current);
  if (extra && transitValid(extra) && !list.some(([a, b]) => a === extra.minDays && b === extra.maxDays)) list.push([extra.minDays, extra.maxDays]);
  return list;
}

function lang(): "en" | "fr" {
  return currentLanguage() === "fr" ? "fr" : "en";
}

async function callRequest<T = Row>(name: string, data: Record<string, unknown>): Promise<T> {
  const response = await httpsCallable<Record<string, unknown>, T>(functions, name)(data);
  return response.data;
}

/**
 * "planned Sat, Oct 24" / "Tue morning, 12 Grand Concourse": when the goods
 * come in. A collect request shows the business's own day and window once
 * an estimate set them, and the customer's pickup note, always.
 */
function WhenLine({ row }: { row: Row }) {
  return (
    <>
      <NeededLine row={row} />
      <WhenLineBody row={row} />
    </>
  );
}

/** "Needs it by 12/31 (9 days)" when the customer said when she needs it (docs/ARRIVE_BY.md). */
function NeededLine({ row }: { row: Row }) {
  const neededBy = neededByOf(row);
  if (!neededBy) return null;
  return <small className="pkr-needed-line" data-no-translate>{neededLine(neededBy, Date.now(), lang())}</small>;
}

function WhenLineBody({ row }: { row: Row }) {
  const l = lang();
  const when = pickupWhen(row);
  if (when) {
    return (
      <>
        <small className="pkq-when">
          <Truck aria-hidden="true" size={13} /> <span>{when.scheduled ? "Pickup scheduled" : "Pickup"}</span>{" "}
          {when.date && <span data-no-translate>{plannedDayText(when.date, l)}</span>}{" "}
          {when.window && <span>{PICKUP_WINDOW_LABELS[when.window]}</span>}
          {when.address && <span data-no-translate>{` · ${when.address}`}</span>}
        </small>
        {when.note && (
          <small className="pkq-note"><span>Note:</span> <span data-no-translate>{when.note}</span></small>
        )}
      </>
    );
  }
  const planned = str(row.plannedDate, 10);
  return (
    <small className="pkq-when">
      <Store aria-hidden="true" size={13} /> <span>Bring it in</span>
      {planned && (
        <>
          {" · "}<span>planned</span> <span data-no-translate>{plannedDayText(planned, l)}</span>
          {plannedWindowOf(row.plannedWindow) && <span data-no-translate>{` · ${windowText(plannedWindowOf(row.plannedWindow), l)}`}</span>}
        </>
      )}
      {str(asRow(row.location).label) && <span data-no-translate>{` · ${str(asRow(row.location).label)}`}</span>}
    </small>
  );
}

function WhatsAppLine({ row }: { row: Row }) {
  // No number to call while it is hidden.
  if (row.whatsappUnreachable === true && requestContactSealed(row)) {
    return <small className="pkq-warn"><Phone aria-hidden="true" size={13} /> Customer not reachable on WhatsApp yet.</small>;
  }
  if (row.whatsappUnreachable === true) {
    return <small className="pkq-warn"><Phone aria-hidden="true" size={13} /> Customer not reachable on WhatsApp — call them.</small>;
  }
  const status = str(asRow(row.whatsapp).status);
  // waiting_for_whatsapp: the business has no WhatsApp number connected
  // yet; waiting_for_template: Meta has not approved the template yet.
  if (status === "waiting_for_whatsapp") {
    return <small className="pkq-muted">WhatsApp is not connected yet. The message goes once it is.</small>;
  }
  if (status === "waiting_for_template") {
    return <small className="pkq-muted">Waiting for WhatsApp to approve the message.</small>;
  }
  return null;
}

/** Call customer under the lock line (docs/CALL_CUSTOMER.md): only on an opened request, never inside a card button. */
type CallFrom = { businessId: string; onMessage: (() => void) | null };

function PersonLines({ row, withMessage = false, call }: { row: Row; withMessage?: boolean; call?: CallFrom }) {
  const sender = asRow(row.sender);
  const receiver = asRow(row.receiver);
  const sealed = requestContactSealed(row);
  return (
    <span className="pkq-people">
      <strong data-no-translate>{str(sender.name)}</strong>
      {!sealed && <small data-no-translate>{str(sender.phoneE164)}</small>}
      {str(receiver.name) && <small data-no-translate>→ {str(receiver.name)}{str(receiver.phoneE164) ? ` · ${str(receiver.phoneE164)}` : ""}</small>}
      <CustomerLanguageTag language={requestLanguage(row)} />
      {sealed && <ContactLockLine />}
      {sealed && call && <CallCustomerButton businessId={call.businessId} onMessage={call.onMessage} row={row} />}
      {/* Never inside the clickable request card (a button in a button). */}
      {withMessage && <MessageCustomerButton row={row} />}
    </span>
  );
}

function RequestTitle({ row }: { row: Row }) {
  const l = lang();
  const destination = { id: str(row.destinationCountryId, 60), name: str(row.destinationCountryName, 120) };
  const pieces = requestPieces(row);
  // The big SEA / AIR label leads every request row (docs/REQUEST_REMINDERS.md §3).
  return (
    <span className="smode-row">
    <ShipModeLabel row={row} />
    <span className="pkq-title">
      <strong data-no-translate>{requestSummaryText(pieces, l)}</strong>
      {/* Which car: the business sees it before it opens the request. */}
      {pieces.filter((piece) => piece.kind === "car").map((piece) => (
        <span className="pkq-car-line" data-no-translate key={piece.id}>{carPieceLine(piece, l)}</span>
      ))}
      <small>
        <span data-no-translate>{str(row.code, 20)}</span>
        {destination.id && <span data-no-translate>{` · ${countryName(destination, l)}`}</span>}
      </small>
    </span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// The Requests view.
// ---------------------------------------------------------------------------

type PanelProps = {
  businessId: string;
  business: FirestoreRow | null;
  rows: FirestoreRow[];
  loading: boolean;
  error: string;
  tabs: ReactNode;
  officeLocations: readonly unknown[];
  onFlash: (message: string) => void;
  enabled: boolean;
  focusId?: string;
  /** The viewer may refund a Pay now payment (owner, admin, or staff who can void). */
  canRefund?: boolean;
  /** Asks that ended for this business (docs/ASK_BUSINESSES.md "Closed"), newest first. */
  closedRows?: FirestoreRow[];
  /** `packageAskStats/{businessId}`: the counters. */
  stats?: FirestoreRow | null;
  /** The business's time zone (the month of the counters, the deadlines). */
  timeZone?: string;
  /** Switches the Shipping step to Waiting (the page's own view callback). */
  onSeeWaiting?: () => void;
  noteLang?: "en" | "fr";
};

/**
 * Containers → Requests (docs/PACKAGE_REQUESTS.md §2): what customers asked
 * for, by what it needs - an estimate, or the customer's answer. One person
 * writes an estimate at a time; the others see who.
 */
export function PackageRequestsPanel({ businessId, business, rows, loading, error, tabs, officeLocations, onFlash, enabled, focusId = "", canRefund = false, closedRows = [], stats = null, timeZone = DEFAULT_TIME_ZONE, onSeeWaiting, noteLang = "en" }: PanelProps) {
  const confirmedCount = useMemo(() => expectedRequests(rows).length, [rows]);
  const [filter, setFilter] = useState<RequestFilter>("needs_estimate");
  const [openId, setOpenId] = useState("");
  // Opening a request stops its ringing on every phone (functions/request_ring.js).
  // Best-effort: a request that never rang has nothing to stop.
  useEffect(() => {
    if (!openId || !businessId) return;
    callRequest("stopPackageRequestRing", { businessId, requestId: openId }).catch(() => undefined);
  }, [openId, businessId]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // An ask's "Not for us" and "Ask the customer a question" (docs/ASK_BUSINESSES.md §8).
  const [declining, setDeclining] = useState("");
  const [asking, setAsking] = useState("");
  const closed = useMemo(() => closedAsks(closedRows, Date.now()), [closedRows]);
  const counters = useMemo(() => askCounters(stats, monthKeyIn(timeZone)), [stats, timeZone]);
  const hasAsks = closed.length > 0 || rows.some((row) => isOpenAsk(row));
  const counts = requestFilterCounts(rows);
  const shown = filterRequests(rows, filter);
  const uid = auth.currentUser?.uid ?? "";
  const open = rows.find((row) => str(row.id) === openId) ?? null;
  // "Send your best price" (docs/LAAWOL_HANDLES.md §4.7): open ones whatever the filter, and the sheet right after Send price.
  const [bestFor, setBestFor] = useState<{ requestId: string; ask: BestPriceAsk } | null>(null);
  const bestOpen = useMemo(() => rows.filter((row) => bestPriceOpen(childHandlingOf(row)) && ["new", "estimate_sent"].includes(requestStatus(row))), [rows]);
  const bestRow = bestFor ? rows.find((row) => str(row.id) === bestFor.requestId) ?? null : null;

  // A notification opens its request - once. The rows are a live listener
  // (opening a request writes its ring stop), so without this the dialog
  // reopened every time the business closed it (owner 2026-12-12).
  const focusHandled = useRef("");
  useEffect(() => {
    if (!focusId) {
      focusHandled.current = "";
      return;
    }
    if (focusHandled.current === focusId) return;
    const row = rows.find((r) => str(r.id) === focusId);
    if (!row) return;
    focusHandled.current = focusId;
    const status = requestStatus(row);
    if (status === "estimate_sent") setFilter("waiting_customer");
    // An ask is answered from its own card's buttons, not by opening a dialog.
    if ((status === "new" || status === "estimate_sent") && !isOpenAsk(row)) setOpenId(focusId);
  }, [focusId, rows]);
  // A notification about an ask that ended scrolls to its card in Closed.
  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`pkq-ask-${focusId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusId, closedRows, rows]);

  return (
    <article className="panel">
      <div className="panel-header">
        <div><h2>Requests</h2><span className="panel-count">{counts.needs_estimate + counts.waiting_customer}</span></div>
        <span className="panel-action">
          <button className="lst-btn ghost" disabled={!enabled} onClick={() => setSettingsOpen(true)} type="button"><Settings size={16} aria-hidden="true" /> Request settings</button>
        </span>
      </div>
      {tabs}
      <BargainNotice business={business} onOpenSettings={() => setSettingsOpen(true)} />
      <div className="pkq-chips" role="tablist" aria-label="Request filters">
        {([
          ["needs_estimate", "Needs estimate", counts.needs_estimate],
          ["waiting_customer", "Waiting for customer", counts.waiting_customer],
        ] as [RequestFilter, string, number][]).map(([id, label, count]) => (
          <button aria-selected={filter === id} className={`pkq-chip ${filter === id ? "active" : ""}`} key={id} onClick={() => setFilter(id)} role="tab" type="button">
            <span>{label}</span> <b data-no-translate>· {count}</b>
          </button>
        ))}
      </div>
      {confirmedCount > 0 && (
        <p className="pkq-banner" role="status" data-no-translate>
          {confirmedWaitingText(confirmedCount, noteLang)}
          {onSeeWaiting && (<> <button className="lst-btn ghost" type="button" onClick={onSeeWaiting}>{confirmedWaitingAction(noteLang)}</button></>)}
        </p>
      )}
      <p className="panel-lede">Customers ask on your request link. Send each one an estimate on WhatsApp; confirmed requests wait in the Waiting list as Expected.</p>
      {business && !asRow(business.packageRequestSettings).acceptRequests && (
        (Array.isArray(business.enabledServices) ? business.enabledServices : []).includes("carTransport")
          ? <p className="pkq-banner" role="status">You are not taking package requests. Customers can still send you cars here. Turn package requests on in Request settings; open requests continue either way.</p>
          : <p className="pkq-banner" role="status">You are not taking new requests. Turn them on in Request settings; open requests continue either way.</p>
      )}
      {error && <div className="lst-form-error" role="alert">{error}</div>}
      {bestOpen.length > 0 && (
        <div className="pkq-cards">
          {bestOpen.map((row) => {
            const ask = childHandlingOf(row)?.bestPriceAsk;
            return ask ? (
              <div className="pkq-card bargain" key={`best-${str(row.id)}`}>
                <RequestTitle row={row} />
                <HandlingTags row={row} />
                <BestPriceForm answerByMs={Number(asRow(row.ask).answerByMs) || 0} ask={ask} businessId={businessId} enabled={enabled} onSent={onFlash} requestId={str(row.id)} />
              </div>
            ) : null;
          })}
        </div>
      )}
      {loading && rows.length === 0 ? (
        <div className="empty-state"><RefreshCw className="spin" size={16} aria-hidden="true" /> Loading…</div>
      ) : shown.length === 0 ? (
        <div className="empty-state">{filter === "needs_estimate" ? "No request needs an estimate." : "No estimate is waiting for a customer."}</div>
      ) : (
        <div className="pkq-cards">
          {shown.map((row) => {
            const bargainCard = waitingBargainOf(row) ? <BargainCard businessId={businessId} enabled={enabled} key={`bargain-${str(row.id)}`} onFlash={onFlash} row={row} /> : null;
            if (isOpenAsk(row)) {
              return (
                <Fragment key={str(row.id)}>
                {bargainCard}
                <AskRequestCard
                  enabled={enabled}
                  focus={str(row.id) === focusId}
                  onAsk={() => setAsking(str(row.id))}
                  onDecline={() => setDeclining(str(row.id))}
                  onPrice={() => setOpenId(str(row.id))}
                  row={row}
                  timeZone={timeZone}
                />
                </Fragment>
              );
            }
            const lock = lockView(row, uid);
            const estimate = requestEstimate(row);
            return (
              <Fragment key={str(row.id)}>
              {bargainCard}
              <button className={`pkq-card ${str(row.id) === focusId ? "focus" : ""}`} onClick={() => setOpenId(str(row.id))} type="button">
                <RequestTitle row={row} />
                <HandlingTags row={row} />
                <PersonLines row={row} />
                <WhenLine row={row} />
                <ToUsCardLines row={row} />
                <RequestPhotos linked={false} paths={requestPhotoPaths(requestPieces(row))} />
                <WaitingForPhotoBadge row={row} />
                {estimate && (
                  <small><span>Estimate</span> <span data-no-translate>{`v${estimate.version} · ${storedPerKgText(row, lang()) || moneyText(estimate.totalCents, lang())}`}</span></small>
                )}
                <ListChangeLine row={row} />
                {lock.lockedByOther && (
                  <small className="pkq-lock"><Lock aria-hidden="true" size={13} /> <span data-no-translate>{lock.name}</span> <span>is writing the estimate</span></small>
                )}
                <WhatsAppLine row={row} />
                <NewMessageLine row={row} />
              </button>
              </Fragment>
            );
          })}
        </div>
      )}
      {closed.length > 0 && <ClosedAsksSection rows={closed} focusId={focusId} />}
      {showCounters(counters, hasAsks) && (
        <div className="pkq-counters" aria-label="Prices to several businesses">
          <p><span>Prices sent this month</span> <strong data-no-translate>{counters.sent}</strong></p>
          <p><span>Chosen</span> <strong data-no-translate>{counters.chosen}</strong></p>
          {counters.answerRate !== null && <p><span>Answer rate</span> <strong data-no-translate>{rateText(counters.answerRate)}</strong></p>}
        </div>
      )}
      {open && (
        <EstimateDialog businessId={businessId} canRefund={canRefund} onBestPrice={(ask) => setBestFor({ requestId: str(open.id), ask })} oneTotalByDefault={packagePriceModeOf(business) === PRICE_MODE.PACKAGE} onClose={() => setOpenId("")} onFlash={onFlash} row={open} />
      )}
      {bestFor && (
        <BestPriceDialog
          answerByMs={Number(asRow(bestRow?.ask).answerByMs) || 0}
          ask={childHandlingOf(bestRow)?.bestPriceAsk ?? bestFor.ask}
          businessId={businessId}
          code={str(bestRow?.code)}
          enabled={enabled}
          onClose={() => setBestFor(null)}
          onSent={(message) => { setBestFor(null); onFlash(message); }}
          requestId={bestFor.requestId}
        />
      )}
      {declining && (
        <CloseRequestDialog businessId={businessId} kind="decline" onClose={() => setDeclining("")} onDone={(message) => { onFlash(message); setDeclining(""); }} optionalReason requestId={declining} />
      )}
      {asking && <AskQuestionDialog businessId={businessId} onClose={() => setAsking("")} onFlash={onFlash} requestId={asking} />}
      {settingsOpen && (
        <RequestSettingsDialog business={business} businessId={businessId} officeLocations={officeLocations} onClose={() => setSettingsOpen(false)} onFlash={onFlash} />
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Asks to several businesses (docs/ASK_BUSINESSES.md §8): this business's share.
// ---------------------------------------------------------------------------

/** "Name and number appear when the customer chooses you": the contact is not stored on the request until then. */
/**
 * The customer took items off a list whose discount was for everything
 * (docs/DISCOUNT_FOR_EVERYTHING.md): the price shown is the normal one,
 * until the business sends its own.
 */
// ---------------------------------------------------------------------------
// "Ask for a better price" (docs/ASK_DISCOUNT.md section 6): the customer's ask, answered here.
// ---------------------------------------------------------------------------

/** The card on a request whose customer asked for a better price: yes, my own price, or my best price. */
function BargainCard({ businessId, row, enabled, onFlash }: { businessId: string; row: Row; enabled: boolean; onFlash: (message: string) => void }) {
  const l = lang();
  const bargain = waitingBargainOf(row);
  const [counting, setCounting] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (!bargain) return null;
  const requestId = str(row.id);

  async function answer(kind: "yes" | "counter" | "best", cents?: number) {
    setBusy(kind);
    setError("");
    try {
      await callRequest("answerBetterPrice", bargainAnswerPayload(businessId, requestId, kind, cents));
      onFlash("Answer sent.");
      setCounting(false);
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy("");
    }
  }

  function sendCounter() {
    if (!bargain) return;
    const reading = counterReading(typed, bargain.askedCents, bargain.fromCents);
    if (reading.cents === null) {
      setError(REQUEST_ERROR_MESSAGES[reading.problem] ?? "");
      return;
    }
    void answer("counter", reading.cents);
  }

  return (
    <div className="pkq-card bargain" id={`pkq-bargain-${requestId}`} role="group" aria-label="The customer asks for a better price" style={{ padding: 16 }}>
      <RequestTitle row={row} />
      <strong data-no-translate>{bargainCardTitle(bargain, l)}</strong>
      <span className="pkq-actions">
        <button className="lst-add" data-loading={busy === "yes"} disabled={!enabled || busy !== ""} onClick={() => void answer("yes")} style={{ minHeight: 44 }} type="button"><span data-no-translate>{yesButtonText(bargain.askedCents, l)}</span></button>
        {!counting && <button className="lst-btn ghost" disabled={!enabled || busy !== ""} onClick={() => { setCounting(true); setTyped(""); setError(""); }} style={{ minHeight: 44 }} type="button">I can do...</button>}
        <button className="lst-btn ghost" data-loading={busy === "best"} disabled={!enabled || busy !== ""} onClick={() => void answer("best")} style={{ minHeight: 44 }} type="button">This is my best price</button>
      </span>
      {counting && (
        <div className="pkq-group">
          <label className="lst-field">
            <span>Your price</span>
            <input autoFocus inputMode="decimal" onChange={(event) => setTyped(event.target.value)} style={{ minHeight: 44, fontSize: 16 }} value={typed} />
          </label>
          <small className="lst-hint">Between what the customer asks and your price.</small>
          <button className="lst-add" data-loading={busy === "counter"} disabled={!enabled || busy !== ""} onClick={sendCounter} style={{ minHeight: 44 }} type="button">{busy === "counter" ? "Sending your answer..." : "Send my price"}</button>
        </div>
      )}
      {error && <div className="lst-form-error" role="alert">{error}</div>}
    </div>
  );
}

/** The one-time notice after launch: customers may now ask for up to N% off. Remembered on this device. */
function BargainNotice({ business, onOpenSettings }: { business: FirestoreRow | null; onOpenSettings: () => void }) {
  const [gone, setGone] = useState(true);
  useEffect(() => {
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { storage = null; }
    setGone(noticeDismissed(storage));
  }, []);
  if (gone || !business) return null;
  const settings = bargainSettingsOf(asRow(business.packageRequestSettings));
  if (!settings.on) return null;
  function dismiss() {
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { storage = null; }
    dismissNotice(storage);
    setGone(true);
  }
  return (
    <p className="pkq-banner" role="status" style={{ padding: 16, gap: 12, flexWrap: "wrap" }}>
      <span data-no-translate>{bargainNoticeText(settings.maxPercent, lang())}</span>
      <button className="lst-btn ghost" onClick={() => { dismiss(); onOpenSettings(); }} style={{ minHeight: 44 }} type="button"><span>Open settings</span></button>
      <button aria-label="Dismiss" className="lst-icon-btn" onClick={dismiss} style={{ minHeight: 44, minWidth: 44 }} type="button"><X aria-hidden="true" size={18} /></button>
    </p>
  );
}

/** "New message from the customer" on a request whose customer wrote or spoke (docs/REQUEST_VOICE.md). */
function NewMessageLine({ row }: { row: Row }) {
  if (readMessageSummary(row).unreadForBusiness === 0) return null;
  return <small className="rvm-badge"><MessageCircle aria-hidden="true" size={14} /> <span>New message from the customer</span></small>;
}

function ListChangeLine({ row }: { row: Row }) {
  if (!requestListChange(row)) return null;
  return <small className="pkq-listchange">The customer is sending less. The price is back to normal. You can still send a discount.</small>;
}

/** A request found on Laawol: the numbers come when the customer accepts the price (docs/REQUEST_CONTACT.md). */
function ContactLockLine() {
  return <small className="pkq-lock"><Lock aria-hidden="true" size={13} /> <span>The number appears when the customer accepts the price</span></small>;
}

function AskLockLine() {
  return <small className="pkq-lock"><Lock aria-hidden="true" size={13} /> <span>Name and number appear when the customer chooses you</span></small>;
}

/** The questions this business asked, and what the customer answered. */
/** One question and what came back: words, the photo it asked for, or nothing yet. */
function QuestionLine({ q }: { q: AskQuestionRow }) {
  return (
    <p>
      <span>You asked:</span> <span data-no-translate>{q.text}</span>
      <br />
      {q.answer && <small><span>The customer answered:</span> <span data-no-translate>{q.answer}</span></small>}
      {q.answer && q.photoAtMs > 0 && <br />}
      {q.photoAtMs > 0 && <small>The customer sent the photo</small>}
      {!questionIsAnswered(q) && <small className="pkq-muted">No answer yet</small>}
    </p>
  );
}

function AskQuestions({ row, pieceId }: { row: Row; pieceId?: string }) {
  const questions = pieceId === undefined ? questionsOf(row) : questionsAbout(row, pieceId);
  if (questions.length === 0) return null;
  return (
    <div className="pkq-ask-questions">
      {questions.map((q) => <QuestionLine key={q.id} q={q} />)}
    </div>
  );
}

/** The list price sent for the business: each line, the pickup fee and the total. */
function AutoPriceBreakdown({ row, timeZone }: { row: Row; timeZone: string }) {
  const l = lang();
  const estimate = requestEstimate(row);
  if (!estimate) return null;
  const collect = str(row.handoff) === "collect";
  return (
    <div className="pkq-breakdown">
      {requestPieces(row).map((piece) => (
        <p key={piece.id}>
          <span data-no-translate>{piece.description || pieceKindLabel(piece.kind, l)}</span>
          <strong data-no-translate>{moneyText(estimate.pieces.get(piece.id) ?? 0, l)}</strong>
        </p>
      ))}
      {collect && estimate.pickupFeeCents >= 0 && (
        <p>
          <span><span>Pickup fee</span>{str(asRow(row.pickup).address) && <span data-no-translate>{` · ${str(asRow(row.pickup).address)}`}</span>}</span>
          <strong data-no-translate>{moneyText(estimate.pickupFeeCents, l)}</strong>
        </p>
      )}
      <p className="total"><span>Total sent</span> <strong data-no-translate>{moneyText(estimate.totalCents, l)}</strong></p>
      <small className="pkq-muted" data-no-translate>{sentHeldText(row, timeZone, l)}</small>
    </div>
  );
}

function AskRequestCard({ row, timeZone, enabled, focus, onPrice, onDecline, onAsk }: {
  row: Row;
  timeZone: string;
  enabled: boolean;
  focus: boolean;
  onPrice: () => void;
  onDecline: () => void;
  onAsk: () => void;
}) {
  const l = lang();
  const status = requestStatus(row);
  const waiting = status === "estimate_sent";
  const auto = isAutoPriced(row);
  const by = answerByText(row, timeZone, l);
  return (
    <div className={`pkq-card ask ${focus ? "focus" : ""}`} id={`pkq-ask-${str(row.id)}`}>
      <span className="pkq-ask-head">
        <RequestTitle row={row} />
        <span className="status-pill muted" data-no-translate>{openToText(row, l)}</span>
      </span>
      <HandlingTags row={row} />
      <WhenLine row={row} />
      <RequestPhotos paths={requestPhotoPaths(requestPieces(row))} />
      {auto ? (
        <>
          <small className="pkq-note"><span>Your list price was sent for you</span></small>
          <AutoPriceBreakdown row={row} timeZone={timeZone} />
          <p className="lst-hint">Nothing to do. If you want this customer, you can send a lower price.</p>
        </>
      ) : waiting ? (
        <>
          <ProgressSteps row={row} />
          <small data-no-translate>{sentHeldText(row, timeZone, l)}</small>
        </>
      ) : (
        by && <small className="pkq-note" data-no-translate>{by}</small>
      )}
      <CustomerLanguageTag language={requestLanguage(row)} />
      <AskLockLine />
      <AskQuestions row={row} />
      <span className="pkq-actions">
        {!childHandlingOf(row)?.final && <button className="lst-add" disabled={!enabled} onClick={onPrice} type="button">{waiting ? "Change my price" : "Send price"}</button>}
        {!waiting && <button className="lst-btn ghost" disabled={!enabled} onClick={onDecline} type="button">Not for us</button>}
      </span>
      {mayAskQuestion(row) && (
        <>
          <button className="lst-btn ghost" disabled={!enabled} onClick={onAsk} type="button">Ask the customer a question</button>
          <small className="pkq-muted">Goes through Laawol&apos;s WhatsApp. Your number stays private too.</small>
        </>
      )}
    </div>
  );
}

/** "Ready to send now", "Customer needs it fast", and what became of the best price (docs/LAAWOL_HANDLES.md §6). */
function HandlingTags({ row }: { row: Row }) {
  const handling = childHandlingOf(row);
  if (!handling) return null;
  const l = lang();
  const w = handledWords(l);
  const ask = handling.bestPriceAsk;
  const sent = ask && ask.answer !== "" && ask.priceCents !== null ? bestSentText(ask.priceCents, l) : "";
  if (!handling.ready && !handling.fast && !sent && !handling.final) return null;
  return (
    <span className="lh-tags" data-no-translate>
      {handling.ready && <span className="lh-pill">{w.readyToSend}</span>}
      {handling.fast && <span className="lh-pill fast">{w.needsFast}</span>}
      {sent && <small className="lh-muted">{sent}</small>}
      {handling.final && <small className="lh-muted">{w.bestFinal}</small>}
    </span>
  );
}

/** "Ask the customer a question": through Laawol, never with a phone number or link. */
function AskQuestionDialog({ businessId, requestId, onClose, onFlash }: { businessId: string; requestId: string; onClose: () => void; onFlash: (message: string) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    const problem = questionProblem(text);
    if (problem) {
      setError(REQUEST_ERROR_MESSAGES[problem] ?? REQUEST_ERROR_MESSAGES.text_too_long);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callRequest("sendPackageEstimate", questionPayload(businessId, requestId, text));
      onFlash("Question sent. The customer answers on the page we sent.");
      onClose();
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 480 }}>
        <header className="lst-modal-head">
          <div>
            <h3>Ask the customer a question</h3>
            <p>Goes through Laawol&apos;s WhatsApp. Do not write a phone number, link or email.</p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          <label className="lst-field wide">
            <span>Your question</span>
            <textarea autoFocus maxLength={ASK_QUESTION_MAX} onChange={(event) => setText(event.target.value)} rows={3} value={text} />
          </label>
          {error && <div className="lst-form-error" role="alert">{error}</div>}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" disabled={busy} onClick={onClose} type="button">Back</button>
          <button className="lst-add" data-loading={busy} disabled={busy || !text.trim()} onClick={() => void submit()} type="button">{busy ? "Sending..." : "Send question"}</button>
        </footer>
      </div>
    </div>
  );
}

/**
 * "Ask about this item" (docs/REQUEST_FIXES.md §1): ready questions to tap,
 * own words optional. The customer's message names the item, in their language.
 */
function ItemQuestionDialog({ businessId, requestId, pieceId, title, onClose, onFlash }: { businessId: string; requestId: string; pieceId: string; title: string; onClose: () => void; onFlash: (message: string) => void }) {
  const [asks, setAsks] = useState<QuestionAsk[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    const problem = itemQuestionProblem(asks, text);
    if (problem) {
      setError(REQUEST_ERROR_MESSAGES[problem] ?? REQUEST_ERROR_MESSAGES.text_too_long);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callRequest("sendPackageEstimate", itemQuestionPayload(businessId, requestId, pieceId, asks, text));
      onFlash("Question sent. The answer shows on this item.");
      onClose();
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 480 }}>
        <header className="lst-modal-head">
          <div>
            <h3>Ask about this item</h3>
            <p data-no-translate>{title}</p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          <div aria-label="What do you need to know?" className="pkq-question-asks" role="group">
            {QUESTION_ASKS.map((ask) => (
              <button
                aria-pressed={asks.includes(ask)}
                className={asks.includes(ask) ? "active" : ""}
                key={ask}
                onClick={() => setAsks((all) => (all.includes(ask) ? all.filter((a) => a !== ask) : [...all, ask]))}
                type="button"
              >
                {QUESTION_ASK_LABELS[ask]}
              </button>
            ))}
          </div>
          <label className="lst-field wide">
            <span>Your own words (optional)</span>
            <textarea maxLength={ASK_QUESTION_MAX} onChange={(event) => setText(event.target.value)} rows={2} value={text} />
          </label>
          <small className="pkq-muted">Goes through Laawol&apos;s WhatsApp, in the customer&apos;s language. Do not write a phone number, link or email.</small>
          {error && <div className="lst-form-error" role="alert">{error}</div>}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" disabled={busy} onClick={onClose} type="button">Back</button>
          <button className="lst-add" data-loading={busy} disabled={busy || (asks.length === 0 && !text.trim())} onClick={() => void submit()} type="button">{busy ? "Sending..." : "Send question"}</button>
        </footer>
      </div>
    </div>
  );
}

/** The asks that ended for this business in the last 14 days (docs/ASK_BUSINESSES.md §8 "Closed"). */
function ClosedAsksSection({ rows, focusId }: { rows: FirestoreRow[]; focusId: string }) {
  const l = lang();
  // docs/BUSINESS_REQUEST_SIMPLE.md §3: a closed ask opens read only.
  const [openId, setOpenId] = useState("");
  const shown = rows.find((row) => str(row.id) === openId) ?? null;
  return (
    <section aria-label="Closed" className="pkq-closed">
      <h3><span>Closed</span> <b data-no-translate>· {rows.length}</b></h3>
      <div className="pkq-cards">
        {rows.map((row) => {
          const state = askState(row) as ClosedState;
          return (
            <div className={`pkq-card closed ${str(row.id) === focusId ? "focus" : ""}`} id={`pkq-ask-${str(row.id)}`} key={str(row.id)}>
              <span className="pkq-ask-head">
                <RequestTitle row={row} />
                <span className="status-pill muted">{OUTCOME_LABELS[state]}</span>
              </span>
              {priceWasText(row, l) && <small data-no-translate>{priceWasText(row, l)}</small>}
              {rankText(row, l) && <small data-no-translate>{rankText(row, l)}</small>}
              <span className="pkq-actions">
                <button className="lst-btn ghost" onClick={() => setOpenId(str(row.id))} type="button">Details</button>
              </span>
            </div>
          );
        })}
      </div>
      {shown && <ClosedSummaryDialog onClose={() => setOpenId("")} row={shown} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// The estimate editor, with its lock.
// ---------------------------------------------------------------------------

function HistoryList({ row }: { row: Row }) {
  const entries = requestHistory(row);
  const l = lang();
  if (entries.length === 0) return null;
  return (
    <details className="pkq-history">
      <summary><History size={14} aria-hidden="true" /> <span>History</span> <span data-no-translate>{`(${entries.length})`}</span></summary>
      <ul>
        {entries.map((entry, index) => (
          <li key={index}>
            <span>{entry.label}</span>
            {entry.version !== null && <span data-no-translate>{` v${entry.version}`}</span>}
            {entry.totalCents !== null && <span data-no-translate>{` · ${moneyText(entry.totalCents, l)}`}</span>}
            {entry.change && <span data-no-translate>{` ${entry.change}`}</span>}
            {entry.byName && <small data-no-translate>{entry.byName}</small>}
            {entry.reason && <small data-no-translate>{entry.reason}</small>}
            {entry.atMs > 0 && (
              <small data-no-translate>
                {new Intl.DateTimeFormat(l === "fr" ? "fr-FR" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(entry.atMs))}
              </small>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The refusals that mean the request is over for this business: the dialog shows the closed summary. */
const CLOSED_REASONS = new Set(["ask_closed", "ask_answer_late", "request_closed"]);

/** "Suitcase" or the customer's own words for one item. */
function pieceTitleOf(piece: { kind: string; description: string }, l: "en" | "fr"): string {
  return piece.description || pieceKindLabel(piece.kind as Parameters<typeof pieceKindLabel>[0], l);
}

/**
 * A group's picture (docs/BUSINESS_REQUEST_SIMPLE.md §1.4): the first photo
 * with a count badge; tap shows every photo of the group. No photo: the
 * kind's icon.
 */
function GroupThumb({ paths, kind, count }: { paths: string[]; kind: string; count: number }) {
  const [all, setAll] = useState(false);
  if (paths.length === 0) {
    return (
      <span aria-hidden="true" className="pkq-gthumb icon">
        {kind === "car" ? <Car size={28} /> : <Package size={28} />}
        {count > 1 && <b className="pkq-gthumb-count" data-no-translate>{`×${count}`}</b>}
      </span>
    );
  }
  return (
    <span className="pkq-gthumb-wrap">
      <button aria-expanded={all} aria-label="See all photos" className="pkq-gthumb" onClick={() => setAll((open) => !open)} type="button">
        <RequestPhotos linked={false} paths={paths.slice(0, 1)} />
        {(count > 1 || paths.length > 1) && <b className="pkq-gthumb-count" data-no-translate>{`×${count > 1 ? count : paths.length}`}</b>}
      </button>
      {all && <RequestPhotos paths={paths} />}
    </span>
  );
}

/** Price sent -> They choose -> They pay (docs/BUSINESS_REQUEST_SIMPLE.md §2.1). */
function ProgressSteps({ row }: { row: Row }) {
  const step = progressOf(row);
  if (step === 0) return null;
  const words = progressWords(lang());
  return (
    <ol aria-label="Where this price stands" className="pkq-progress">
      {words.map((word, index) => {
        const done = index < step;
        const current = index === step;
        return (
          <li aria-current={current ? "step" : undefined} className={done ? "done" : current ? "current" : ""} key={word}>
            <span aria-hidden="true" className="pkq-progress-dot" data-no-translate>{done ? <Check size={14} strokeWidth={3} /> : index + 1}</span>
            <span data-no-translate>{word}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The items with the price that was sent, one line per group of identical items. */
function SentItems({ row }: { row: Row }) {
  const l = lang();
  const estimate = requestEstimate(row);
  const pieces = requestPieces(row);
  const raw: unknown[] = Array.isArray(row.pieces) ? row.pieces : [];
  const lines = asRow(row.estimate).pieces;
  const sentRows = new Map((Array.isArray(lines) ? lines : []).map((line) => [str(asRow(line).id, 10), asRow(line)]));
  const prices: Record<string, string> = {};
  for (const piece of pieces) prices[piece.id] = estimate?.pieces.has(piece.id) ? String(estimate.pieces.get(piece.id)) : "";
  const inputs: GroupInput[] = pieces.map((piece, index) => ({
    id: piece.id,
    raw: raw[index],
    listCents: null,
    quantity: 1,
    declined: estimate?.declined.has(piece.id) === true,
    free: sentRows.get(piece.id)?.free === true,
    normal: Number.isInteger(sentRows.get(piece.id)?.normalCents),
    byKg: false,
  }));
  const grouped = groupPieces(inputs);
  const groups = groupPieces(inputs, initialSplit(grouped, prices));
  if (groups.length === 0) return null;
  const oneTotal = asRow(row.estimate).oneTotal === true;
  return (
    <ul className="pkq-sent-items">
      {groups.map((group) => {
        const piece = pieces.find((p) => p.id === group.id);
        if (!piece) return null;
        const count = group.pieceIds.length;
        const cents = estimate?.pieces.get(piece.id);
        const out = estimate?.declined.has(piece.id) === true;
        const free = sentRows.get(piece.id)?.free === true;
        return (
          <li key={group.id}>
            <span data-no-translate>{groupTitle(pieceTitleOf(piece, l), count)}</span>
            {out ? (
              <span className="pkq-tag declined">Not taken</span>
            ) : free ? (
              <span>Free</span>
            ) : oneTotal || cents === undefined ? null : (
              <strong data-no-translate>{count > 1 ? `${count} × ${moneyText(cents, l)} = ${moneyText(cents * count, l)}` : moneyText(cents, l)}</strong>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A closed request, read only (docs/BUSINESS_REQUEST_SIMPLE.md §3): lock +
 * "Closed" + one line, "Your price" and the result, the items with the price
 * sent, the date and the change history. No inputs.
 */
function ClosedSummary({ row }: { row: Row }) {
  const l = lang();
  const estimate = requestEstimate(row);
  const result = closedResultTile(row, l);
  const at = closedAtMs(row);
  return (
    <section aria-label="Closed" className="pkq-closed-summary">
      <p className="pkq-closed-head">
        <Lock aria-hidden="true" size={18} /> <strong>Closed</strong>
      </p>
      <p className="pkq-closed-line" data-no-translate>{closedLineText(closedLineOf(row), l)}</p>
      {(estimate || result) && (
        <div className="pkq-tiles">
          {estimate && (
            <div className="pkq-tile">
              <small>Your price</small>
              <strong data-no-translate>{storedPerKgText(row, l) || moneyText(estimate.totalCents, l)}</strong>
            </div>
          )}
          {result && (
            <div className={`pkq-tile${result.good ? " good" : ""}`}>
              <small>Result</small>
              <strong data-no-translate>{result.text}</strong>
            </div>
          )}
        </div>
      )}
      {estimate && <SentItems row={row} />}
      {at > 0 && (
        <small className="pkq-muted" data-no-translate>
          {new Intl.DateTimeFormat(l === "fr" ? "fr-FR" : "en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at))}
        </small>
      )}
      <HistoryList row={row} />
    </section>
  );
}

/** A closed ask, opened from the Closed list: the read-only summary in a dialog. */
function ClosedSummaryDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal pkq-modal" onClick={(event) => event.stopPropagation()}>
        <header className="lst-modal-head">
          <div>
            <ShipModeLabel row={row} />
            <h3>Closed</h3>
            <p><span data-no-translate>{str(row.code)}</span></p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body"><ClosedSummary row={row} /></div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" onClick={onClose} type="button">Close</button>
        </footer>
      </div>
    </div>
  );
}

function EstimateDialog({ businessId, row, canRefund, oneTotalByDefault, onClose, onFlash, onBestPrice }: { businessId: string; row: Row; canRefund: boolean; oneTotalByDefault: boolean; onClose: () => void; onFlash: (m: string) => void; onBestPrice?: (ask: BestPriceAsk) => void }) {
  const l = lang();
  const requestId = str(row.id);
  // A quoted line of several ("3 × Large box") is typed per box or for the
  // whole line (estimate-row-price.ts): the saved totals open divided when
  // they divide evenly.
  const [opened] = useState(() => {
    const start = estimateDraftExtras(row, oneTotalByDefault, l);
    const rows = openRowDrafts(Array.isArray(row.pieces) ? row.pieces : [], requestListPrices(row), estimateDraftPrices(row, l), start.normals, l);
    return { prices: rows.prices, modes: rows.modes, start: { ...start, normals: rows.normals } };
  });
  const [prices, setPrices] = useState<Record<string, string>>(opened.prices);
  const [rowModes, setRowModes] = useState<Record<string, RowMode>>(opened.modes);
  // docs/PRICE_CLARITY.md: one price for everything, Free lines, the normal
  // price of quoted lines.
  const [draft, setDraft] = useState<EstimateDraftExtras>(() =>
    // One item: "one price for everything" is just its price.
    requestPieces(row).length > 1 ? opened.start : { ...opened.start, oneTotal: false });
  const listPrices = useMemo(() => requestListPrices(row), [row]);
  const [pickupFee, setPickupFee] = useState(() => centsToInput(requestEstimate(row)?.pickupFeeCents || null, l));
  const [note, setNote] = useState(() => requestEstimate(row)?.note ?? "");
  // The real pickup day and time (spec §2, §8.6 sendPackageEstimate
  // pickupSchedule): prefilled from the last estimate, else the customer's ask.
  const [schedule, setSchedule] = useState(() => estimateScheduleDraft(row));
  // "Arrives in about" and "Can it arrive by ...?" (docs/ARRIVE_BY.md): prefilled from the last price, else the saved default.
  const arriveMode: ArriveMode = str(row.shipMode) === "air" ? "air" : "sea";
  const neededBy = neededByOf(row);
  const [transit, setTransit] = useState(() => transitValue(transitOf(asRow(row.estimate).transit)));
  const [canMeet, setCanMeet] = useState<"yes" | "maybe" | "no" | "">(() => canMeetOf(asRow(row.estimate).canMeet));
  const meetTouched = useRef(canMeet !== "");
  const [lockState, setLockState] = useState<"taking" | "mine" | "other" | "closed">("taking");
  const [lockedBy, setLockedBy] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "phone" | "lock">("");
  const [error, setError] = useState("");
  // The refusal sits under a long form: on a short screen it appeared below
  // the fold and Send looked like it did nothing. Bring it into view once.
  const errorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const [closing, setClosing] = useState(false);
  // docs/REQUEST_FIXES.md: the item a question is being written about, and
  // why a price went up.
  const [askingAbout, setAskingAbout] = useState("");
  const [asking, setAsking] = useState(false);
  const [raise, setRaise] = useState<RaiseDraft>({ reason: "", text: "" });
  // An ask to several businesses (docs/ASK_BUSINESSES.md §8): a price, not an estimate.
  const isAsk = isOpenAsk(row);
  const [usualRange, setUsualRange] = useState<{ lowCents: number; highCents: number } | null>(null);
  const held = useRef(false);
  // docs/PRICE_PER_KG.md: by air, what goes on the scale is priced per kg.
  const [kg, setKg] = useState<PerKgDraft>(() => openPerKgDraft(row, l));
  // docs/BUSINESS_REQUEST_SIMPLE.md: a price already sent opens on its
  // summary ("Change my price" opens the form); an ask's card already is that
  // summary, so an ask opens on the form. The request ended: read only.
  const [view, setView] = useState<"sent" | "form">(() => {
    const status = requestStatus(row);
    return !isOpenAsk(row) && requestEstimate(row) && (status === "estimate_sent" || status === "confirmed") ? "sent" : "form";
  });
  const [closedNow, setClosedNow] = useState(false);
  // Identical items share a row; "Price separately" splits one back
  // (request-groups.ts). The group's box text is kept per group, with the
  // members it was typed for.
  const [split, setSplit] = useState<Set<string>>(() => {
    const raw: unknown[] = Array.isArray(row.pieces) ? row.pieces : [];
    const lists = requestListPrices(row);
    const inputs: GroupInput[] = requestPieces(row).map((piece, index) => ({
      id: piece.id,
      raw: raw[index],
      listCents: lists.get(piece.id) ?? null,
      quantity: quotedRowQuantity(raw[index], lists.get(piece.id) ?? null, l),
      declined: opened.start.declined?.[piece.id] === true,
      free: opened.start.free[piece.id] === true,
      normal: (opened.start.normals[piece.id] ?? "").trim() !== "",
      byKg: false,
    }));
    return initialSplit(groupPieces(inputs), opened.prices);
  });
  const [groupText, setGroupText] = useState<Record<string, { ids: string; text: string }>>({});
  const [groupModes, setGroupModes] = useState<Record<string, GroupMode>>({});
  // "More options" (§1.6): the business's own choice, else it opens by itself.
  const [moreChoice, setMoreChoice] = useState<boolean | null>(null);
  const [optionError, setOptionError] = useState(false);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const pieces = requestPieces(row);
  const rawPieces: unknown[] = Array.isArray(row.pieces) ? row.pieces : [];
  const estimate = requestEstimate(row);
  // What is typed, as whole-line totals: the total, the discount and the
  // payload all read these.
  const linePrices = lineTotalTexts(rawPieces, listPrices, prices, rowModes, l);
  const lineDraft: EstimateDraftExtras = { ...draft, normals: lineTotalTexts(rawPieces, listPrices, draft.normals, rowModes, l) };
  const kgScope = perKgScope(row, draft.declined ?? {});
  const kgOffered = kgScope.weighedIds.length > 0;
  const kgOn = kgOffered && kg.on;
  const inKg = new Set(kgOn ? [...kgScope.weighedIds, ...kgScope.deviceIds] : []);
  // The other pieces keep a price of their own beside the kilos.
  const restRow: Row = kgOn ? { ...row, pieces: rawPieces.filter((piece) => !inKg.has(str(asRow(piece).id, 10))) } : row;
  const restDraft: EstimateDraftExtras = kgOn ? { ...lineDraft, oneTotal: false, forAll: false } : lineDraft;
  const kgRead = kgOn ? readPerKgDraft(kg, kgScope) : null;
  const restTotal = draftTotalCents(restRow, linePrices, pickupFee, restDraft);
  const total = !kgOn ? restTotal : kgRead?.perKg && restTotal !== null ? restTotal + kgRead.perKg.devicesCents + costOf(kgRead.perKg, kgScope.tenths ?? EXAMPLE_TENTHS).cents : null;
  const savings = kgOn ? null : draftSavings(row, linePrices, lineDraft);
  const collect = str(row.handoff) === "collect";
  const status = requestStatus(row);
  const declined = draft.declined ?? {};
  const takenCount = pieces.filter((piece) => !declined[piece.id]).length;
  // A line can be refused while the customer has not agreed, and never the only one.
  const mayDecline = pieces.length > 1 && status !== "confirmed";
  // Above the last price sent: it cannot go without a reason.
  const lastKg = storedPerKg(row);
  const raising = kgOn
    ? Boolean(estimate && lastKg && kgRead?.perKg && total !== null && !neverHigher({ perKg: lastKg, totalCents: estimate.totalCents }, { perKg: kgRead.perKg, totalCents: total }))
    : isPriceRaise(row, total, declined);
  const oneTotal = draft.oneTotal && !kgOn;

  const transitRead = readTransitValue(transit);
  const meetStart = startKeyOf(str(row.plannedDate, 10), Date.now());
  useEffect(() => {
    if (!neededBy || !transitRead || meetTouched.current) return;
    setCanMeet(canMeetFor(meetStart, transitRead, neededBy.date) ?? "");
  }, [neededBy, transitRead?.minDays, transitRead?.maxDays, meetStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // The rows of "What they send" (§1.4), worked out once per render.
  const pieceIndex = new Map(pieces.map((piece, index) => [piece.id, index]));
  const groups = groupPieces(pieces.map((piece, index) => ({
    id: piece.id,
    raw: rawPieces[index],
    listCents: listPrices.get(piece.id) ?? null,
    quantity: quotedRowQuantity(rawPieces[index], listPrices.get(piece.id) ?? null, l),
    declined: declined[piece.id] === true,
    free: !oneTotal && draft.free[piece.id] === true,
    normal: (draft.normals[piece.id] ?? "").trim() !== "",
    byKg: inKg.has(piece.id),
  })), split);
  const editable = lockState === "mine";
  // "Arrives in about" / "Can you make it by" are required, so they sit on the main form, not under More options.
  const moreAuto = moreOptionsOpen({
    oneTotal: pieces.length > 1 && oneTotal,
    free: oneTotal ? {} : draft.free,
    normals: draft.normals,
    pickupFee: collect ? pickupFee : "",
    note,
    transitMissing: false,
    canMeetMissing: false,
    optionError,
  });
  // Once open (by itself or by hand) it stays open, so it never closes while someone types in it.
  useEffect(() => { if (moreAuto && moreChoice === null) setMoreChoice(true); }, [moreAuto, moreChoice]);
  const moreShown = moreChoice ?? moreAuto;

  const takeLock = useCallback(async () => {
    setBusy("lock");
    setError("");
    try {
      const started = await callRequest<{ usualRange?: unknown; perKgPrice?: unknown; transitDefault?: unknown }>("startPackageEstimate", { businessId, requestId });
      held.current = true;
      // The price remembered for this route, unless one was sent or typed.
      const saved = readSavedPrice(started?.perKgPrice);
      if (saved) setKg((current) => (current.price.trim() ? current : { ...current, ...draftOfPrice(saved, lang()) }));
      setUsualRange(readUsualRange(started?.usualRange));
      // The business's saved range for this country and mode, unless one was sent or picked.
      const savedTransit = transitOf((started as { transitDefault?: unknown } | null)?.transitDefault);
      if (savedTransit) setTransit((current) => current || transitValue(savedTransit));
      setLockState("mine");
    } catch (err) {
      const failure = requestFailure(err);
      if (failure.reason === "estimate_locked") {
        setLockedBy(str(failure.details.lockedByName));
        setLockState("other");
      } else {
        setLockState("closed");
        if (CLOSED_REASONS.has(failure.reason)) setClosedNow(true);
        else setError(failure.message);
      }
    } finally {
      setBusy("");
    }
  }, [businessId, requestId]);

  useEffect(() => {
    void takeLock();
  }, [takeLock]);

  // Keep the lock while the editor is open; give it back when it closes.
  useEffect(() => {
    if (lockState !== "mine") return undefined;
    const timer = window.setInterval(() => {
      void callRequest("startPackageEstimate", { businessId, requestId }).catch(() => undefined);
    }, LOCK_HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [lockState, businessId, requestId]);
  useEffect(() => () => {
    if (held.current) void callRequest("releasePackageEstimate", { businessId, requestId }).catch(() => undefined);
  }, [businessId, requestId]);

  /** A refusal that belongs under More options opens it. */
  function refuse(message: string, inOptions: boolean) {
    setError(message);
    setOptionError(inOptions);
    if (inOptions) setMoreChoice(null);
  }

  async function send() {
    setOptionError(false);
    if (kgRead?.error) {
      refuse(REQUEST_ERROR_MESSAGES[kgRead.error], false);
      return;
    }
    if (!transitRead) {
      refuse(priceFormWords(lang()).required, true);
      return;
    }
    if (neededBy && !canMeet) {
      refuse(priceFormWords(lang()).canMeetRequired, true);
      return;
    }
    const { payload, error: problem } = sendEstimatePayload(businessId, restRow, linePrices, { pickupFee, note, schedule, draft: restDraft, ...(raising ? { raise } : {}), transit: transitRead, canMeet: neededBy ? canMeet : "", ...(kgRead?.perKg ? { perKg: perKgPayload(kgRead.perKg, kg.remember) } : {}) });
    if (!payload) {
      refuse(REQUEST_ERROR_MESSAGES[problem] ?? REQUEST_ERROR_MESSAGES.amount_invalid, OPTION_ERROR_CODES.has(problem));
      return;
    }
    if (isAsk) {
      // No contact details in the note or the reason (the server refuses them too).
      const notePoint = priceNoteProblem(note);
      const contact = notePoint || (raising ? priceNoteProblem(raise.text) : "");
      if (contact) {
        refuse(REQUEST_ERROR_MESSAGES[contact], Boolean(notePoint));
        return;
      }
    }
    setBusy("send");
    setError("");
    try {
      const result = await callRequest<{ version: number; status: string; reconfirmRequired: boolean; priceDropped: boolean; bestPriceAsk?: unknown }>("sendPackageEstimate", payload);
      held.current = false;
      // Laawol's request: the best-price sheet opens at once.
      const asked = childHandlingOf({ handling: { by: "laawol", bestPriceAsk: result.bestPriceAsk } })?.bestPriceAsk;
      if (asked && asked.answer === "") onBestPrice?.(asked);
      onFlash(isAsk ? "Price sent. We tell you as soon as the customer chooses." : result.reconfirmRequired ? "Estimate sent. The price went up, so the customer confirms again." : result.priceDropped ? "Estimate sent. The customer is told the price went down." : "Estimate sent on WhatsApp.");
      onClose();
    } catch (err) {
      const failure = requestFailure(err);
      setError(failure.message);
      if (failure.reason === "estimate_locked") {
        setLockedBy(str(failure.details.lockedByName));
        setLockState("other");
      } else if (failure.reason === "ask_closed" || failure.reason === "ask_answer_late") {
        // The ask ended or the 24 hours passed: nothing more can be sent here.
        setLockState("closed");
        setClosedNow(true);
      }
    } finally {
      setBusy("");
    }
  }

  async function agreedByPhone() {
    if (!estimate) return;
    setBusy("phone");
    setError("");
    try {
      await callRequest("confirmPackageRequestByPhone", { businessId, requestId, version: estimate.version });
      onFlash("Marked as agreed by phone. It is now Expected in the Waiting list.");
      onClose();
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy("");
    }
  }

  /** What a group's box shows: what was typed in it (for these same items), else the items' own price. */
  function groupValue(group: PieceGroup): string {
    const kept = groupText[group.id];
    if (kept && kept.ids === group.pieceIds.join(",")) return kept.text;
    return groupTypedFromPieces(group.pieceIds.map((id) => prices[id] ?? ""), groupModes[group.id] ?? "each", l);
  }

  /** Typing a group's price writes the per-item price into every item (the same payload as typing each). */
  function typeGroup(group: PieceGroup, typed: string, mode: GroupMode) {
    setGroupText((current) => ({ ...current, [group.id]: { ids: group.pieceIds.join(","), text: typed } }));
    const each = groupPriceToPieces(typed, mode, group.pieceIds.length, l);
    setPrices((current) => {
      const next = { ...current };
      group.pieceIds.forEach((id, index) => { next[id] = each[index] ?? ""; });
      return next;
    });
  }

  function renderGroup(group: PieceGroup) {
    const index = pieceIndex.get(group.id) ?? 0;
    const piece = pieces[index];
    const raw = rawPieces[index];
    const count = group.pieceIds.length;
    const members = group.pieceIds.map((id) => pieces[pieceIndex.get(id) ?? 0]);
    const listCents = listPrices.get(piece.id) ?? null;
    const out = declined[piece.id] === true;
    const byKg = inKg.has(piece.id);
    const free = !oneTotal && draft.free[piece.id] === true;
    const several = group.grouped ? 1 : quotedRowQuantity(raw, listCents, l);
    const rowMode: RowMode = rowModes[piece.id] ?? "each";
    const gMode: GroupMode = groupModes[group.id] ?? "each";
    const value = group.grouped ? groupValue(group) : free ? "" : (prices[piece.id] ?? "");
    const typed = readDollars(value);
    const needs = !out && !byKg && listCents === null && !oneTotal && !free && !(typed !== null && typed > 0);
    const choiceCount = group.grouped ? count : several;
    const words = rowModeWords(choiceCount, l);
    const mode = group.grouped ? gMode : rowMode;
    const sum = group.grouped ? groupSumText(value, gMode, count, l) : several > 1 && !free ? rowSumText(value, rowMode, several, l) : null;
    const photos = [...new Set(members.flatMap((member) => member.photoPaths))];
    const askId = isAsk ? group.pieceIds.find((id) => mayAskAbout(row, id)) ?? "" : "";
    const priceLabel = choiceCount > 1 ? <span data-no-translate>{mode === "each" ? words.priceEach : words.priceAll}</span> : <span>Price ($)</span>;
    return (
      <div className={`pkq-piece pkq-grow${needs ? " needs" : ""}${out ? " declined" : ""}`} key={group.id}>
        <GroupThumb count={count} kind={piece.kind} paths={photos} />
        <span className="pkq-grow-main">
          <strong data-no-translate>{groupTitle(pieceKindLabel(piece.kind, l), count)}</strong>
          {piece.description && !pieceInside(raw) && pieceDescriptionAddsToBox(raw, piece.description, l) && <small data-no-translate>{piece.description}</small>}
          {out ? (
            <small className="pkq-tag declined">You do not take this item</small>
          ) : byKg ? (
            <small className="pkq-tag list">{kgScope.weighedIds.includes(piece.id) ? "Priced by weight" : "Priced below"}</small>
          ) : free ? (
            <small className="pkq-tag list">Free</small>
          ) : listCents !== null ? (
            <small className="pkq-tag list"><span>From your price list</span><span data-no-translate>{` · ${moneyText(listCents, l)}`}</span></small>
          ) : needs ? (
            <small className="pkq-tag quote">Needs your price</small>
          ) : null}
          <RequestCarDetail lang={l} piece={raw} />
          <RequestBoxDetail lang={l} piece={raw} />
          <RequestInsideDetail lang={l} piece={raw} />
          {piece.said && <small className="pkq-said"><span>The customer says:</span> <span data-no-translate>{piece.said}</span></small>}
          {group.pieceIds.map((id) => <AskQuestions key={id} pieceId={id} row={row} />)}
          {(mayDecline || askId) && (
            <span className="pkq-line-actions">
              {askId && !out && (
                <button className="pkq-pill-btn" disabled={!editable} onClick={() => setAskingAbout(askId)} type="button"><MessageCircle aria-hidden="true" size={14} /> <span>Ask about it</span></button>
              )}
              {mayDecline && (
                <button
                  className="pkq-pill-btn"
                  disabled={!editable}
                  onClick={() => setDraft((d) => {
                    const next = { ...(d.declined ?? {}) };
                    for (const id of group.pieceIds) next[id] = !out;
                    return { ...d, declined: next };
                  })}
                  type="button"
                >
                  {out ? <><RefreshCw aria-hidden="true" size={14} /> <span>Undo</span></> : <><XCircle aria-hidden="true" size={14} /> <span>We can&apos;t take it</span></>}
                </button>
              )}
            </span>
          )}
          {group.grouped && (
            <button className="pkq-link" disabled={!editable} onClick={() => setSplit((current) => new Set([...current, group.id]))} type="button">Price separately</button>
          )}
        </span>
        {!out && !byKg && !oneTotal && (
          <span className="pkq-price-col">
            <label className={`lst-field pkq-price${needs ? " needs" : ""}`}>
              {priceLabel}
              <input
                disabled={!editable || free}
                inputMode="decimal"
                onChange={(event) => (group.grouped ? typeGroup(group, event.target.value, gMode) : setPrices((p) => ({ ...p, [piece.id]: event.target.value })))}
                placeholder={l === "fr" ? "0,00" : "0.00"}
                value={value}
              />
            </label>
            {choiceCount > 1 && (
              <div aria-label="Price for one or for all" className="service-segments pkq-row-mode" role="radiogroup">
                {(["each", "all"] as const).map((choice) => (
                  <button
                    aria-checked={mode === choice}
                    className={`segment${mode === choice ? " active" : ""}`}
                    data-no-translate
                    disabled={!editable || free}
                    key={choice}
                    onClick={() => {
                      if (group.grouped) {
                        setGroupModes((current) => ({ ...current, [group.id]: choice }));
                        typeGroup(group, value, choice);
                      } else {
                        setRowModes((current) => ({ ...current, [piece.id]: choice }));
                      }
                    }}
                    role="radio"
                    type="button"
                  >
                    {choice === "each" ? words.each : words.all}
                  </button>
                ))}
              </div>
            )}
            {sum && <small className="pkq-row-sum" data-no-translate>{sum}</small>}
          </span>
        )}
      </div>
    );
  }

  const takeable = pieces.filter((piece) => !declined[piece.id] && !inKg.has(piece.id));
  const quoted = takeable.filter((piece) => (listPrices.get(piece.id) ?? null) === null);
  const by = answerByText(row, str(row.timeZone, 60) || DEFAULT_TIME_ZONE, l);
  const destination = { id: str(row.destinationCountryId, 60), name: str(row.destinationCountryName, 120) };
  const closedView = closedNow;
  const sentView = !closedView && view === "sent" && Boolean(estimate);
  const declineLabel = isAsk ? "Not for us" : status === "confirmed" ? "Cancel request" : "Decline request";
  const totalLabel = kgOn && kgScope.tenths === null ? "Total if it is 10 kg" : isAsk ? "Total the customer sees" : "Estimated total";
  const showTotal = !(kgOn && kgScope.tenths === null && restTotal === 0);
  const confirmedHint = estimate && status === "confirmed" ? (
    <p className="lst-hint">The customer confirmed <span data-no-translate>{storedPerKgText(row, l) || moneyText(Number(row.confirmedTotalCents) || 0, l)}</span>. A higher total asks them to confirm again; a lower one is only told.</p>
  ) : null;
  const messages = <div ref={messagesRef}><BusinessMessagesBlock businessId={businessId} lang={l} requestId={str(row.id)} /></div>;
  const showMessages = () => messagesRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal pkq-modal pkq-simple" onClick={(event) => event.stopPropagation()}>
        <header className="lst-modal-head">
          <div>
            <ShipModeLabel row={row} />
            <h3>{closedView ? "Closed" : sentView ? "Your price" : "Send your price"}</h3>
            <p>
              <span data-no-translate>{str(row.code)}</span>
              {!isAsk && <> · <span>{REQUEST_STATUS_LABELS[status]}</span></>}
              {by && !closedView && <span className="pkq-deadline" data-no-translate><Clock aria-hidden="true" size={13} /> {by}</span>}
            </p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          {!closedView && lockState === "other" && (
            <div className="pkq-banner warn" role="status">
              <Lock aria-hidden="true" size={16} /> <span data-no-translate>{lockedBy}</span> <span>is writing the estimate</span>
              <button className="ghost-button" disabled={busy === "lock"} onClick={() => void takeLock()} type="button">Retry</button>
            </div>
          )}
          {lockState === "taking" && <div className="pkq-banner" role="status"><RefreshCw className="spin" size={14} aria-hidden="true" /> Opening…</div>}
          {closedView ? (
            <ClosedSummary row={row} />
          ) : (
            <>
              <div className="pkq-info">
                <span className="pkq-info-chips">
                  {destination.id && <span className="pkq-chip-info"><MapPin aria-hidden="true" size={14} /> <span data-no-translate>{countryName(destination, l)}</span></span>}
                  {isAsk && <span className="pkq-chip-info"><Users aria-hidden="true" size={14} /> <span data-no-translate>{openToText(row, l)}</span></span>}
                  {isAsk && <CustomerLanguageTag language={requestLanguage(row)} />}
                </span>
                {isAsk ? (
                  // An open ask: the customer has not picked anyone yet, so no call (same as the app).
                  <AskLockLine />
                ) : <PersonLines call={{ businessId, onMessage: showMessages }} row={row} withMessage />}
                <WhenLine row={row} />
                <ToUsCardLines row={row} />
                {!isAsk && <WhatsAppLine row={row} />}
                <AskQuestions row={row} />
              </div>
              <ToUsHandoverBlock businessId={businessId} enabled onFlash={onFlash} row={row} />
            </>
          )}
          {sentView && estimate && (
            <>
              <ProgressSteps row={row} />
              <div className="pkq-price-big">
                <small>Your price</small>
                <strong data-no-translate>{storedPerKgText(row, l) || moneyText(estimate.totalCents, l)}</strong>
                <small data-no-translate>{`v${estimate.version}`}</small>
              </div>
              {waitingBargainOf(row) && <BargainCard businessId={businessId} enabled onFlash={onFlash} row={row} />}
              <div className="pkq-big-actions">
                <PhotoAskBox businessId={businessId} onFlash={onFlash} row={row} />
                <button className="lst-btn ghost pkq-big-btn" onClick={showMessages} type="button"><MessageCircle aria-hidden="true" size={18} /> <span>Message</span></button>
                {status === "estimate_sent" && estimate && !isAsk && !requestContactSealed(row) && (
                  <button className="lst-btn ghost pkq-big-btn" data-loading={busy === "phone"} disabled={Boolean(busy)} onClick={() => void agreedByPhone()} type="button"><Phone size={18} aria-hidden="true" /> <span>Customer agreed by phone</span></button>
                )}
              </div>
              <RequestPayNow businessId={businessId} canRefund={canRefund} lang={l} onFlash={onFlash} row={row} />
              {confirmedHint}
              <SentItems row={row} />
              {messages}
              <HistoryList row={row} />
            </>
          )}
          {!closedView && !sentView && (
            <>
              {!isAsk && <PhotoAskBox businessId={businessId} onFlash={onFlash} row={row} />}
              <section aria-label="What they send" className="pkq-send-list">
                <h4 className="pkq-section-title">What they send</h4>
                {kgOffered && (
                  <div aria-label="How do you price it?" className="pkg-mode" role="radiogroup">
                    <button aria-checked={kg.on} className={kg.on ? "active" : ""} disabled={!editable} onClick={() => setKg((d) => ({ ...d, on: true }))} role="radio" type="button">Price per kg</button>
                    <button aria-checked={!kg.on} className={kg.on ? "" : "active"} disabled={!editable} onClick={() => setKg((d) => ({ ...d, on: false }))} role="radio" type="button">One price</button>
                  </div>
                )}
                {typeof row.fixNote === "string" && row.fixNote.trim() !== "" && <p className="pkq-said"><strong>Laawol says:</strong> <span data-no-translate>{row.fixNote}</span></p>}
                <div className="pkq-pieces">
                  {groups.map((group) => renderGroup(group))}
                </div>
                {kgOn && <PerKgEditor disabled={!editable} draft={kg} lang={l} onChange={setKg} scope={kgScope} />}
              </section>
              {raising && estimate && (
                <div className="pkq-raise">
                  <strong><span>This price is higher than the one you sent</span> <span data-no-translate>{`(${storedPerKgText(row, l) || moneyText(estimate.totalCents, l)})`}</span></strong>
                  <small>The customer sees the old price, the new price and your reason.</small>
                  <label className="lst-field wide">
                    <span>Why is it higher?</span>
                    <select disabled={!editable} onChange={(event) => setRaise((r) => ({ ...r, reason: event.target.value as RaiseReason | "" }))} value={raise.reason}>
                      <option value="">Choose a reason</option>
                      {RAISE_REASONS.map((reason) => (
                        <option key={reason} value={reason}>{RAISE_REASON_LABELS[reason]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="lst-field wide">
                    <span>{raise.reason === "other" ? "Say why" : "More details (optional)"}</span>
                    <input disabled={!editable} maxLength={RAISE_TEXT_MAX} onChange={(event) => setRaise((r) => ({ ...r, text: event.target.value }))} value={raise.text} />
                  </label>
                </div>
              )}
              <section className="pkq-more">
                <button aria-expanded={moreShown} className="pkq-more-toggle" onClick={() => setMoreChoice(!moreShown)} type="button">
                  <SlidersHorizontal aria-hidden="true" size={18} /> <span>More options</span>
                  <ChevronDown aria-hidden="true" className={moreShown ? "open" : ""} size={18} />
                </button>
                {moreShown && (
                  <div className="pkq-more-body">
                    {pieces.length > 1 && !kgOn && (
                      <label className="pkq-one-total">
                        <input checked={draft.oneTotal} disabled={!editable} onChange={(event) => setDraft((d) => ({ ...d, oneTotal: event.target.checked }))} type="checkbox" />
                        <span>
                          <strong>One price for everything</strong>
                          <small>The customer sees one total instead of a price per item.</small>
                        </span>
                      </label>
                    )}
                    {oneTotal && (
                      <div className="pkq-piece">
                        <span><strong>{takenCount < pieces.length ? "Price for the items you take" : "Price for everything"}</strong><small>Shared equally between the items on the receipt.</small></span>
                        <label className="lst-field pkq-price">
                          <span>Price ($)</span>
                          <input disabled={!editable} inputMode="decimal" onChange={(event) => setDraft((d) => ({ ...d, totalText: event.target.value }))} placeholder={l === "fr" ? "0,00" : "0.00"} value={draft.totalText} />
                        </label>
                      </div>
                    )}
                    {!oneTotal && takeable.length > 0 && (
                      <fieldset className="pkq-more-group">
                        <legend>An item is free</legend>
                        {takeable.map((piece) => (
                          <label className="pkq-free" key={piece.id}>
                            <input checked={draft.free[piece.id] === true} disabled={!editable} onChange={(event) => setDraft((d) => ({ ...d, free: { ...d.free, [piece.id]: event.target.checked } }))} type="checkbox" />
                            <span data-no-translate>{`${(pieceIndex.get(piece.id) ?? 0) + 1}. ${pieceTitleOf(piece, l)}`}</span>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    {quoted.length > 0 && (
                      <fieldset className="pkq-more-group">
                        <legend>Show my normal price</legend>
                        {quoted.map((piece) => {
                          const index = pieceIndex.get(piece.id) ?? 0;
                          const several = quotedRowQuantity(rawPieces[index], null, l);
                          const words = rowModeWords(several, l);
                          const mode: RowMode = rowModes[piece.id] ?? "each";
                          return (
                            <label className="lst-field pkq-price" key={piece.id}>
                              <span><span data-no-translate>{`${index + 1}. ${pieceTitleOf(piece, l)} · `}</span>{several > 1 ? <span data-no-translate>{mode === "each" ? words.normalEach : words.normalAll}</span> : <span>Normal price ($, optional)</span>}</span>
                              <input disabled={!editable} inputMode="decimal" onChange={(event) => setDraft((d) => ({ ...d, normals: { ...d.normals, [piece.id]: event.target.value } }))} placeholder={l === "fr" ? "0,00" : "0.00"} value={draft.normals[piece.id] ?? ""} />
                            </label>
                          );
                        })}
                      </fieldset>
                    )}
                    {savings && savings.savedCents > 0 && savings.normalItemsCents !== null && (
                      <p className="pkq-saving">
                        <span>The customer sees a discount:</span>{" "}
                        <s data-no-translate>{moneyText(savings.normalItemsCents, l)}</s>{" "}
                        <strong data-no-translate>{moneyText(savings.itemsCents, l)}</strong>{" "}
                        <span data-no-translate>{l === "fr" ? `(économie ${moneyText(savings.savedCents, l)})` : `(saves ${moneyText(savings.savedCents, l)})`}</span>
                      </p>
                    )}
                    {savings && savings.savedCents > 0 && (
                      <label className="pkq-forall">
                        <input checked={draft.forAll === true} disabled={!editable} onChange={(event) => setDraft((d) => ({ ...d, forAll: event.target.checked }))} type="checkbox" />
                        <span>
                          <strong>Only if they send everything</strong>
                          <small>If they bring less, the price goes back to normal. You can still keep the discount.</small>
                        </span>
                      </label>
                    )}
                    {collect && (
                      <div className="pkq-piece">
                        <span><strong>Pickup fee</strong></span>
                        <label className="lst-field pkq-price">
                          <span>Price ($)</span>
                          <input disabled={!editable} inputMode="decimal" onChange={(event) => setPickupFee(event.target.value)} placeholder={l === "fr" ? "0,00" : "0.00"} value={pickupFee} />
                        </label>
                      </div>
                    )}
                    {collect && !isAsk && (
                      <div className="pkq-schedule">
                        <label className="lst-field">
                          <span>Pickup day</span>
                          <input
                            disabled={!editable}
                            max={pickableDays(str(row.timeZone, 60) || DEFAULT_TIME_ZONE).max}
                            min={pickableDays(str(row.timeZone, 60) || DEFAULT_TIME_ZONE).min}
                            onChange={(event) => setSchedule((current) => ({ ...current, date: event.target.value }))}
                            type="date"
                            value={schedule.date}
                          />
                        </label>
                        <div aria-label="Pickup time" className="service-segments pkq-windows" role="radiogroup">
                          {PICKUP_WINDOWS.map((window) => (
                            <button
                              aria-checked={schedule.window === window}
                              className={`segment${schedule.window === window ? " active" : ""}`}
                              disabled={!editable}
                              key={window}
                              onClick={() => setSchedule((current) => ({ ...current, window }))}
                              role="radio"
                              type="button"
                            >
                              {PICKUP_WINDOW_LABELS[window]}
                            </button>
                          ))}
                        </div>
                        <small className="lst-hint">The customer sees this day and time on their estimate.</small>
                      </div>
                    )}
                    <label className="lst-field wide">
                      <span>Note for the customer (optional)</span>
                      <input disabled={!editable} maxLength={300} onChange={(event) => setNote(event.target.value)} value={note} />
                    </label>
                    {kgOn && <PerKgCustomerReads draft={kg} lang={l} scope={kgScope} />}
                    {kgOn && <PerKgRemember disabled={!editable} draft={kg} onChange={setKg} />}
                    {isAsk && usualRange && (
                      <div className="pkq-usual">
                        <strong>Usual price on Laawol</strong>
                        <span data-no-translate>{usualRangeText(usualRange, countryName(destination, l), l)}</span>
                        <small>From prices customers chose in the last 90 days. Not from this request.</small>
                      </div>
                    )}
                    {isAsk && (
                      <ul className="pkq-ask-notes">
                        <li>The customer also sees your rating and your next container.</li>
                        <li>Other businesses never see your price.</li>
                        <li>Your price is held for 48 hours.</li>
                        <li>You can correct your price until the customer chooses. A higher price needs a reason.</li>
                      </ul>
                    )}
                    <HistoryList row={row} />
                  </div>
                )}
              </section>
                <div className="lst-field wide pkr-transit-form">
                  <label className="lst-field wide">
                    <span>Arrives in about</span>
                    <select aria-label="Arrives in about" disabled={!editable} onChange={(event) => setTransit(event.target.value)} value={transit}>
                      <option value="">{priceFormWords(l).choose}</option>
                      {transitOptions(arriveMode, transit).map(([min, max]) => (
                        <option key={`${min}-${max}`} value={`${min}-${max}`}>{transitLabel({ minDays: min, maxDays: max }, l)}</option>
                      ))}
                    </select>
                    <small>Counting from drop-off</small>
                  </label>
                  {neededBy && (
                    <div role="group" aria-label={canMeetWords(neededBy.date, l).question}>
                      <span data-no-translate>{canMeetWords(neededBy.date, l).question}</span>
                      <div className="pkr-transit-meet">
                        {(["yes", "maybe", "no"] as const).map((answer) => (
                          <button aria-pressed={canMeet === answer} data-no-translate disabled={!editable} key={answer} onClick={() => { meetTouched.current = true; setCanMeet(answer); }} type="button">{canMeetWords(neededBy.date, l).answers[answer]}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              {isAsk && mayAskQuestion(row) && (
                <button className="lst-btn ghost pkq-big-btn" disabled={!editable} onClick={() => setAsking(true)} type="button"><MessageCircle aria-hidden="true" size={18} /> <span>Ask the customer a question</span></button>
              )}
              <RequestPayNow businessId={businessId} canRefund={canRefund} lang={l} onFlash={onFlash} row={row} />
              {confirmedHint}
              {messages}
            </>
          )}
          {error && <div className="lst-form-error" ref={errorRef} role="alert">{error}</div>}
        </div>
        {closedView ? (
          <footer className="lst-modal-foot">
            <button className="lst-btn ghost" onClick={onClose} type="button">Close</button>
          </footer>
        ) : sentView ? (
          <footer className="lst-modal-foot">
            <button className="lst-btn ghost danger" disabled={Boolean(busy)} onClick={() => setClosing(true)} type="button"><XCircle size={16} aria-hidden="true" /> {declineLabel}</button>
            <button className="lst-add" disabled={Boolean(busy)} onClick={() => setView("form")} type="button"><Pencil aria-hidden="true" size={16} /> <span>Change my price</span></button>
          </footer>
        ) : (
          <footer className="lst-modal-foot pkq-sendbar">
            {takenCount === 0 && <p className="pkq-taken none" role="status">You cannot take any item. Use Not for us instead.</p>}
            {takenCount > 0 && takenCount < pieces.length && (
              <p className="pkq-taken" role="status">
                <span data-no-translate>{l === "fr" ? `Pour ${takenCount} article${takenCount > 1 ? "s" : ""} sur ${pieces.length}.` : `For ${takenCount} of ${pieces.length} items.`}</span>{" "}
                <span>The customer is told which items you do not take.</span>
              </p>
            )}
            <div className="pkq-sendbar-main">
              {showTotal ? (
                <p className="pkq-sendbar-total"><span>{totalLabel}</span> <strong data-no-translate>{total === null || takenCount === 0 ? "—" : moneyText(total, l)}</strong></p>
              ) : <span />}
              <button className="lst-add pkq-send" data-loading={busy === "send"} disabled={!editable || Boolean(busy)} onClick={() => void send()} type="button">
                <Send aria-hidden="true" size={18} /> <span>{busy === "send" ? "Sending..." : isAsk ? (estimate ? "Change my price" : "Send price") : "Send estimate on WhatsApp"}</span>
              </button>
            </div>
            <div className="pkq-sendbar-quiet">
              {estimate && !isAsk && (status === "estimate_sent" || status === "confirmed") && (
                <button className="pkq-quiet" disabled={Boolean(busy)} onClick={() => { setError(""); setView("sent"); }} type="button">Back</button>
              )}
              <button className="pkq-quiet danger" disabled={Boolean(busy)} onClick={() => setClosing(true)} type="button"><XCircle size={16} aria-hidden="true" /> <span>{declineLabel}</span></button>
            </div>
          </footer>
        )}
      </div>
      {closing && (
        <CloseRequestDialog businessId={businessId} kind={status === "confirmed" ? "cancel" : "decline"} onClose={() => setClosing(false)} onDone={(message) => { onFlash(message); onClose(); }} optionalReason={isAsk} requestId={requestId} />
      )}
      {asking && <AskQuestionDialog businessId={businessId} onClose={() => setAsking(false)} onFlash={onFlash} requestId={requestId} />}
      {askingAbout && (
        <ItemQuestionDialog
          businessId={businessId}
          onClose={() => setAskingAbout("")}
          onFlash={onFlash}
          pieceId={askingAbout}
          requestId={requestId}
          title={(() => {
            const piece = pieces.find((p) => p.id === askingAbout);
            return piece ? pieceTitleOf(piece, l) : "";
          })()}
        />
      )}
    </div>
  );
}

function CloseRequestDialog({ businessId, requestId, kind, onClose, onDone, optionalReason = false }: { businessId: string; requestId: string; kind: "decline" | "cancel"; onClose: () => void; onDone: (message: string) => void; optionalReason?: boolean }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (!reason.trim() && !optionalReason) {
      setError(REQUEST_ERROR_MESSAGES.reason_required);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callRequest(kind === "decline" ? "declinePackageRequest" : "cancelPackageRequest", optionalReason ? notForUsPayload(businessId, requestId, reason) : { businessId, requestId, reason: reason.trim() });
      onDone(optionalReason ? "Marked as not for you." : kind === "decline" ? "Request declined." : "Request cancelled.");
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 480 }}>
        <header className="lst-modal-head">
          <div>
            <h3>{optionalReason ? "Not for us" : kind === "decline" ? "Decline request" : "Cancel request"}</h3>
            <p>{optionalReason ? "You can add a reason. It is optional." : "The customer sees the reason on their estimate page. No WhatsApp is sent."}</p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          <label className="lst-field wide">
            <span>{optionalReason ? "Reason (optional)" : "Reason"}</span>
            <input autoFocus maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="e.g. We no longer ship there" value={reason} />
          </label>
          {error && <div className="lst-form-error" role="alert">{error}</div>}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" disabled={busy} onClick={onClose} type="button">Back</button>
          <button className="lst-add danger" data-loading={busy} disabled={busy} onClick={() => void submit()} type="button">{busy ? "Saving..." : optionalReason ? "Not for us" : kind === "decline" ? "Decline request" : "Cancel request"}</button>
        </footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expected, in the Waiting list.
// ---------------------------------------------------------------------------

type ExpectedProps = {
  businessId: string;
  rows: FirestoreRow[];
  staffOptions: readonly { id: string; name: string }[];
  onFlash: (message: string) => void;
  enabled: boolean;
  /** The business ships by air: Received offers "Ships by: Sea · Air". */
  shipsByAir?: boolean;
  /** How the business prices a package (docs/PACKAGE_ONE_PRICE.md): Received opens on one price or a price per row. */
  priceMode?: PriceMode;
  /** The business's time zone: "Coming today" is today there. */
  timeZone?: string;
  /** The viewer may refund a Pay now payment (owner, admin, or staff who can void). */
  canRefund?: boolean;
};

/**
 * The confirmed requests, above "In the shop": what customers said they will
 * bring (or the business will collect). "Received" turns one into a line.
 */
export function ExpectedRequestsSection({ businessId, rows, staffOptions, onFlash, enabled, shipsByAir = false, priceMode = PRICE_MODE.PIECE, timeZone = DEFAULT_TIME_ZONE, canRefund = false }: ExpectedProps) {
  const expected = useMemo(() => expectedRequests(rows), [rows]);
  // "Coming today" (docs/PACKAGE_PRICE_LIST.md decision 6): the open
  // requests already loaded, narrowed to today in the business's zone. The
  // day is re-read every few minutes so the list turns over at midnight.
  const [dayTick, setDayTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setDayTick((n) => n + 1), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayKey = useMemo(() => todayKeyIn(timeZone), [timeZone, dayTick]);
  const coming = useMemo(() => comingToday(expected, todayKey), [expected, todayKey]);
  const [receiving, setReceiving] = useState<Row | null>(null);
  const [cancelling, setCancelling] = useState("");
  const [labels, setLabels] = useState<Row[] | null>(null);
  const [detailId, setDetailId] = useState("");
  const detail = expected.find((row) => str(row.id) === detailId) ?? null;
  // The counter's lookup by the customer's code (docs/AIR_PACKAGES.md §4.10):
  // R-XXXXX typed or scanned, with or without the dash. A found request opens
  // the same receive sheet as an Expected row, whatever its status.
  const [codeTyped, setCodeTyped] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState("");

  async function lookupCode(event: FormEvent) {
    event.preventDefault();
    const code = normalizeRequestCode(codeTyped);
    if (!code) {
      setCodeError("That is not a request code. Codes look like R-K7M4P.");
      return;
    }
    setCodeError("");
    setCodeBusy(true);
    try {
      const result = await callRequest<{ success: boolean; request: Row }>("receivePackageRequest", lookupRequestCodePayload(businessId, code));
      const request = asRow(result.request);
      if (!str(request.id)) throw new Error("request-missing");
      setCodeTyped("");
      setReceiving(request);
    } catch (err) {
      setCodeError(requestFailure(err).message);
    } finally {
      setCodeBusy(false);
    }
  }

  const codeForm = enabled ? (
    <form className="pkq-code-lookup" onSubmit={(event) => void lookupCode(event)}>
      <label className="lst-field">
        <span>Enter the customer&apos;s code</span>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          data-no-translate
          disabled={codeBusy}
          onChange={(event) => setCodeTyped(event.target.value)}
          placeholder="R-K7M4P"
          spellCheck={false}
          value={codeTyped}
        />
      </label>
      <button className="lst-btn ghost" data-loading={codeBusy} disabled={codeBusy || !codeTyped.trim()} type="submit">
        {codeBusy ? <RefreshCw className="spin" size={14} aria-hidden="true" /> : <Search size={14} aria-hidden="true" />} {codeBusy ? "Looking up…" : "Open request"}
      </button>
      {codeError && <span className="lst-form-error" role="alert">{codeError}</span>}
    </form>
  ) : null;
  const dialogs = (
    <>
      {receiving && (
        <ReceiveDialog
          businessId={businessId}
          onClose={() => setReceiving(null)}
          onReceived={(line) => {
            setReceiving(null);
            setLabels(line);
          }}
          onFlash={onFlash}
          row={receiving}
          staffOptions={staffOptions}
          shipsByAir={shipsByAir}
          priceMode={priceMode}
          canRefund={canRefund}
        />
      )}
      {detail && <RequestDetailDialog businessId={businessId} canRefund={canRefund} onClose={() => setDetailId("")} onFlash={onFlash} row={detail} />}
      {/* The labels dialog outlives the list: receiving the last expected
          request empties it, and the labels for that package must still print. */}
      {labels && <ContainerLabelsDialog businessId={businessId} line={labels[0]} lines={labels} onClose={() => setLabels(null)} />}
    </>
  );
  if (expected.length === 0) {
    return codeForm || receiving || labels ? (
      <section className="pkq-expected">
        {codeForm}
        {dialogs}
      </section>
    ) : null;
  }
  return (
    <section className="pkq-expected">
      {coming.length > 0 && (
        <section aria-label="Coming today" className="pkq-today">
          <h3><Clock aria-hidden="true" size={15} /> <span>Coming today</span> <b data-no-translate>· {coming.length}</b></h3>
          <div className="pkq-cards">
            {coming.map((row) => {
              const window = plannedWindowOf(row.plannedWindow);
              return (
                <div className="pkq-card today" key={str(row.id)}>
                  {window ? <strong className="pkq-window" data-no-translate>{windowText(window, lang())}</strong> : <strong className="pkq-window">Any time today</strong>}
                  <RequestTitle row={row} />
                  <PersonLines row={row} />
                  <ToUsCardLines row={row} />
                  <span className="pkq-actions">
                    <button className="lst-add" disabled={!enabled} onClick={() => setReceiving(row)} type="button">
                      <CheckCircle2 size={14} aria-hidden="true" /> <span data-no-translate>{lang() === "fr" ? "Reçu" : "Received"}</span>
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {codeForm}
      <h3><span>Expected</span> <b data-no-translate>· {expected.length}</b></h3>
      <div className="pkq-cards">
        {expected.map((row) => {
          const estimate = requestEstimate(row);
          const card = asRow(row.payment).timing === "card";
          const collect = str(row.handoff) === "collect";
          return (
            <div className="pkq-card expected" key={str(row.id)}>
              <RequestTitle row={row} />
              <PersonLines row={row} withMessage />
              <WhenLine row={row} />
              <ToUsCardLines row={row} />
              <ListChangeLine row={row} />
              <span className="pkq-badges">
                {isChosenAsk(row) && <span className="status-pill ok">The customer chose you</span>}
                {card && <span className="status-pill ok"><CreditCard aria-hidden="true" size={12} /> Paid online</span>}
                {str(row.confirmedVia) === "staff_phone" && <span className="status-pill muted">Customer agreed by phone</span>}
                {estimate && <span className="status-pill muted" data-no-translate>{storedPerKgText(row, lang()) || moneyText(estimate.totalCents, lang())}</span>}
                {payChip(requestPayNowOf(row), lang()) && (
                  <span className={`status-pill ${payChip(requestPayNowOf(row), lang())?.tone === "paid" ? "ok" : "muted"}`} data-no-translate>{payChip(requestPayNowOf(row), lang())?.text}</span>
                )}
              </span>
              <span className="pkq-actions">
                <button className="lst-btn ghost" onClick={() => setDetailId(str(row.id))} type="button">Details</button>
                <button className="lst-add" disabled={!enabled} onClick={() => setReceiving(row)} type="button">
                  <CheckCircle2 size={14} aria-hidden="true" />{" "}
                  {/* "Received" alone is a date label in the dictionary ("Reçu le"). */}
                  {collect ? "Picked up · Received" : <span data-no-translate>{lang() === "fr" ? "Reçu" : "Received"}</span>}
                </button>
                {!card && (
                  <button className="lst-btn ghost" disabled={!enabled} onClick={() => setCancelling(str(row.id))} type="button">Cancel</button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <h3 className="pkq-in-shop">In the shop</h3>
      {dialogs}
      {cancelling && (
        <CloseRequestDialog businessId={businessId} kind="cancel" onClose={() => setCancelling("")} onDone={(message) => { onFlash(message); setCancelling(""); }} requestId={cancelling} />
      )}
    </section>
  );
}

/** What staff see for a confirmed request: who, when, every piece (box size, inches, the 3D box, photos), the total, and Pay now. */
function RequestDetailDialog({ businessId, row, canRefund, onClose, onFlash }: { businessId: string; row: Row; canRefund: boolean; onClose: () => void; onFlash: (message: string) => void }) {
  const l = lang();
  const pieces = requestPieces(row);
  const raw: unknown[] = Array.isArray(row.pieces) ? row.pieces : [];
  const estimate = requestEstimate(row);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const showMessages = () => messagesRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal pkq-modal" onClick={(event) => event.stopPropagation()}>
        <header className="lst-modal-head">
          <div>
            <ShipModeLabel row={row} />
            <h3>Request</h3>
            <p><span data-no-translate>{str(row.code)}</span></p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          {/* docs/BUSINESS_REQUEST_SIMPLE.md §2: where it stands, and the price, big. */}
          <ProgressSteps row={row} />
          {estimate && (
            <div className="pkq-price-big">
              <small>Your price</small>
              <strong data-no-translate>{storedPerKgText(row, l) || moneyText(estimate.totalCents, l)}</strong>
            </div>
          )}
          <div className="pkq-detail"><PersonLines call={{ businessId, onMessage: showMessages }} row={row} withMessage /><WhenLine row={row} /><ToUsCardLines row={row} /></div>
          <ToUsHandoverBlock businessId={businessId} enabled onFlash={onFlash} row={row} />
          <div className="pkq-pieces">
            {pieces.map((piece, index) => (
              <div className="pkq-piece" key={piece.id}>
                <span>
                  <strong><span data-no-translate>{`${index + 1}. `}</span><span data-no-translate>{pieceKindLabel(piece.kind, l)}</span></strong>
                  {piece.description && !pieceInside(raw[index]) && pieceDescriptionAddsToBox(raw[index], piece.description, l) && <small data-no-translate>{piece.description}</small>}
                  <RequestCarDetail lang={l} piece={raw[index]} />
                  <RequestBoxDetail lang={l} piece={raw[index]} />
                  <RequestInsideDetail lang={l} piece={raw[index]} />
                  <RequestPhotos paths={piece.photoPaths} />
                </span>
                {piece.estimateCents !== null && <span data-no-translate>{moneyText(piece.estimateCents, l)}</span>}
              </div>
            ))}
          </div>
          <RequestPayNow businessId={businessId} canRefund={canRefund} lang={l} onFlash={onFlash} row={row} />
          <div ref={messagesRef}><BusinessMessagesBlock businessId={businessId} lang={l} requestId={str(row.id)} /></div>
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" onClick={onClose} type="button">Close</button>
        </footer>
      </div>
    </div>
  );
}

function ReceiveDialog({ businessId, row, staffOptions, onClose, onReceived, onFlash, shipsByAir = false, priceMode = PRICE_MODE.PIECE, canRefund = false }: {
  businessId: string;
  row: Row;
  staffOptions: readonly { id: string; name: string }[];
  onClose: () => void;
  onReceived: (lines: Row[]) => void;
  onFlash: (message: string) => void;
  shipsByAir?: boolean;
  priceMode?: PriceMode;
  canRefund?: boolean;
}) {
  const l = lang();
  const card = asRow(row.payment).timing === "card";
  // The load as it arrived: the request's pieces in phase 1's pieces editor
  // (the counter's), plus or minus what the customer actually brought.
  const [pieces, setPieces] = useState<PieceDraft[]>(() => receiveDraftsFrom(row));
  // Each car of the request becomes a car line of its own: its VIN and price are typed here.
  const [cars, setCars] = useState<ReceiveCarDraft[]>(() => receiveCarDraftsFrom(row));
  const carsOnlyRequest = cars.length > 0 && pieces.length === 0;
  // One price for the whole package: opens on the estimate's total (pickup fee
  // left out) when every piece has an estimate (docs/PACKAGE_ONE_PRICE.md).
  const onePriceMode = priceMode === PRICE_MODE.PACKAGE;
  const [onePrice, setOnePrice] = useState(() => (onePriceMode ? receivePrefillOnePrice(row) : ""));
  const pricing = onePriceMode ? { onePrice, stored: null } : undefined;
  const [showErrors, setShowErrors] = useState(false);
  const [payOnArrival, setPayOnArrival] = useState(false);
  const [takeMoney, setTakeMoney] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<InvoicePaymentMethod>("cash");
  const [receivedBy, setReceivedBy] = useState(auth.currentUser?.uid ?? "");
  // The proof staff add at the counter (docs/AIR_PACKAGES.md §4.2): photos,
  // what is inside, weight and declared value. The server copies the
  // request's own photos ahead of these; a received request never needs one.
  const [proof, setProof] = useState<ProofDraft>(() => emptyProofDraft());
  // "Ships by" (docs/AIR_PACKAGES.md §7): sea unless air is chosen; only
  // an air package carries the proof section.
  // The customer's choice (the request's `shipMode`) is where it starts.
  const requestMode: PackageShipMode = str(row.shipMode, 10) === "air" ? "air" : "sea";
  const [shipMode, setShipMode] = useState<PackageShipMode>(requestMode);
  // The counter scale (docs/PACKAGE_PRICE_LIST.md decision 2): pieces priced
  // by the pound, or "up to X lb" each, get a weight box; the price follows.
  const weighable = useMemo(() => {
    const names = new Map(requestPieces(row).map((piece) => [piece.id, piece.description]));
    const raw = Array.isArray(row.pieces) ? (row.pieces as unknown[]) : [];
    return raw
      .map((piece) => ({ id: str(asRow(piece).id, 40), price: piecePriceOf(piece) }))
      .filter((entry) => entry.id && pieceNeedsWeight(entry.price))
      .map((entry) => ({ ...entry, description: names.get(entry.id) ?? "" }));
  }, [row]);
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [noRate, setNoRate] = useState<Record<string, boolean>>({});
  function weigh(id: string, price: ReturnType<typeof piecePriceOf>, typed: string) {
    setWeights((current) => ({ ...current, [id]: typed }));
    const next = weighedPriceInput(price, typed, l);
    // Typed in the price's own unit (kilos for a kilo snapshot).
    const missingRate = next === null && typed.trim() !== "" && readWeight(typed, unitOf(price)) !== null;
    setNoRate((current) => ({ ...current, [id]: missingRate }));
    // No rate for this weight: empty the price so an older weight's price is
    // never received by mistake; staff type it.
    const newPrice = next ?? (missingRate ? "" : null);
    if (newPrice !== null) {
      const nextPieces = pieces.map((piece) => (piece.id === id ? { ...piece, price: newPrice } : piece));
      setPieces(nextPieces);
      // One price: the weighed pieces' prices come to the package's price once every piece has one.
      if (onePriceMode) {
        const cents = nextPieces.map((piece) => readPiecePrice(piece.price));
        if (cents.every((value) => value !== null && !Number.isNaN(value))) {
          setOnePrice(ledgerCentsToInput((cents as number[]).reduce((sum, value) => sum + value, 0)));
        }
      }
    }
  }
  // Priced per kg (docs/PRICE_PER_KG.md): one weight, what the scale says,
  // fills the prices of the pieces that came. Staff can still change them.
  const perKg = useMemo(() => storedPerKg(row), [row]);
  const [scale, setScale] = useState("");
  const scalePhoto = proof.photos.find((photo) => photo.key === SCALE_PHOTO_KEY) ?? null;
  const here = new Set(pieces.map((piece) => piece.id));
  const kgHere = perKg && {
    ...perKg,
    weighedIds: perKg.weighedIds.filter((id) => here.has(id)),
    deviceIds: perKg.deviceIds.filter((id) => here.has(id)),
    devices: perKg.devices.filter((device) => here.has(device.pieceId)),
  };
  const kgCame = kgHere && kgHere.weighedIds.length > 0 ? {
    ...kgHere,
    devicesCents: kgHere.devices.length > 0 ? kgHere.devices.reduce((sum, device) => sum + device.cents, 0) : kgHere.deviceIds.length > 0 ? kgHere.devicesCents : 0,
  } : null;
  function typeScale(typed: string) {
    setScale(typed);
    const tenths = readTenths(typed);
    // The weight box of the proof follows, so the label and the scale agree.
    setProof((current) => ({ ...current, weightLb: typed, weightUnit: "kg" }));
    if (!kgCame) return;
    const shares = tenths === null ? null : sharesOf(kgCame, tenths);
    const nextPieces = pieces.map((piece) => {
      if (!kgCame.weighedIds.includes(piece.id) && !kgCame.deviceIds.includes(piece.id)) return piece;
      return { ...piece, price: shares ? ledgerCentsToInput(shares.get(piece.id) ?? 0) : "" };
    });
    setPieces(nextPieces);
    if (onePriceMode) {
      const cents = nextPieces.map((piece) => readPiecePrice(piece.price));
      setOnePrice(cents.every((value) => value !== null && !Number.isNaN(value)) ? ledgerCentsToInput((cents as number[]).reduce((sum, value) => sum + value, 0)) : "");
    }
  }
  // A discount "only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md):
  // once a piece of the request is taken off, what came opens at the normal
  // price. Staff may keep the discount; a price they typed is never touched.
  const forAllSaved = useMemo(() => requestForAllSavedCents(row), [row]);
  const [keepDiscount, setKeepDiscount] = useState(false);
  const someMissing = forAllSaved > 0 && requestPieces(row).some((piece) => piece.kind !== "car" && !pieces.some((draft) => draft.id === piece.id));
  const priceBasis: "estimate" | "normal" = someMissing && !keepDiscount ? "normal" : "estimate";
  const basisApplied = useRef<"estimate" | "normal">("estimate");
  useEffect(() => {
    if (forAllSaved <= 0 || basisApplied.current === priceBasis) return;
    const from = receivePrefillCents(row, { partial: basisApplied.current === "normal" });
    const to = receivePrefillCents(row, { partial: priceBasis === "normal" });
    basisApplied.current = priceBasis;
    const sumOf = (prices: Map<string, number | null>, list: PieceDraft[]) => list.reduce((sum, draft) => sum + (prices.get(draft.id) ?? 0), 0);
    // The one price is replaced only while it is still a number this window wrote (never one staff typed).
    setOnePrice((current) => (onePriceMode && (current === receivePrefillOnePrice(row) || readDollars(current) === sumOf(from, pieces)) ? ledgerCentsToInput(sumOf(to, pieces)) : current));
    setPieces((current) => {
      let changed = false;
      const next = current.map((draft) => {
        const before = from.get(draft.id);
        const after = to.get(draft.id);
        if (before == null || after == null || before === after || readPiecePrice(draft.price) !== before) return draft;
        changed = true;
        return { ...draft, price: ledgerCentsToInput(after) };
      });
      return changed ? next : current;
    });
  }, [forAllSaved, priceBasis, row, onePriceMode, pieces]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A long Received window (pieces above the cars): bring the error into view.
  const errorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const collect = str(row.handoff) === "collect";
  // A collected request's pickup fee: its own field beside the pieces,
  // prefilled from the estimate, inside the total (never in the prices).
  const [pickupFee, setPickupFee] = useState(() => (receiveTakesPickupFee(row) ? ledgerCentsToInput(receivePrefillPickupFeeCents(row)) : ""));

  async function receive() {
    const scaleTenths = kgCame ? readTenths(scale) : null;
    if (kgCame && scaleTenths === null) {
      setShowErrors(true);
      setError(REQUEST_ERROR_MESSAGES.scale_required);
      return;
    }
    const { pieces: payloadPieces, pickupFeeCents, error: problem } = receivePayload(pieces, receiveTakesPickupFee(row) ? pickupFee : null, pricing, cars);
    if (problem) {
      setShowErrors(true);
      setError(REQUEST_ERROR_MESSAGES[problem] ?? CONTAINER_MESSAGES[problem as keyof typeof CONTAINER_MESSAGES] ?? REQUEST_ERROR_MESSAGES.price_invalid);
      return;
    }
    const proofProblems = proofSectionShown(shipMode) ? proofDraftProblems(proof) : [];
    if (proofProblems.length) {
      setShowErrors(true);
      setError(proofProblemText(proofProblems[0]));
      return;
    }
    let payment: Record<string, unknown> | undefined;
    if (takeMoney && !card) {
      const cents = readDollars(amount);
      if (cents === null || cents <= 0) {
        setError(REQUEST_ERROR_MESSAGES.amount_required);
        return;
      }
      if (!receivedBy) {
        setError(REQUEST_ERROR_MESSAGES.received_by_required);
        return;
      }
      payment = { amountCents: cents, method, receivedByStaffId: receivedBy };
    }
    setBusy(true);
    setError("");
    try {
      const result = await callRequest<{ lineId: string; trackingCode: string; alreadyReceived: boolean; lines?: { lineId: string; trackingCode: string; kind: string; label: string; pieceIds?: string[] }[] }>("receivePackageRequest", {
        businessId,
        requestId: str(row.id),
        pieces: payloadPieces,
        ...(pickupFeeCents !== undefined ? { pickupFeeCents } : {}),
        payOnArrival,
        ...(scaleTenths !== null ? { scaleTenths, ...(scalePhoto?.path ? { scalePhotoPath: scalePhoto.path } : {}) } : {}),
        ...(payment ? { payment } : {}),
        ...proofPayloadFor(shipMode, proof),
        shipMode,
      });
      onFlash(receivedFlash(result.trackingCode, result.alreadyReceived, l, (result.lines ?? []).map((line) => line.trackingCode)));
      onReceived(receivedLineStubs(result, payloadPieces, pickupFeeCents ?? null) as Row[]);
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal pkq-modal" onClick={(event) => event.stopPropagation()}>
        <header className="lst-modal-head">
          <div>
            <ShipModeLabel mode={shipMode} />
            <h3>{kgCame ? "Weigh the package" : collect ? "Picked up · Received" : <span data-no-translate>{l === "fr" ? "Reçu" : "Received"}</span>}</h3>
            {onePriceMode
              ? <p>Confirm the final price. This registers the package and sends the received message on WhatsApp.</p>
              : <p>Confirm the final price of each piece. This registers the package and sends the received message on WhatsApp.</p>}
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          {(shipsByAir || requestMode === "air") && <ShipsByChoice id="pkq-receive-ships-by" value={shipMode} onChange={setShipMode} disabled={busy} />}
          <div className="pkq-detail"><PersonLines row={row} /><WhenLine row={row} /></div>
          {perKg && <p className="pkg-agreed"><span>Agreed price:</span> <strong data-no-translate>{storedPerKgText(row, l)}</strong></p>}
          {kgCame && <PerKgScale businessId={businessId} disabled={busy} invalid={showErrors && readTenths(scale) === null} lang={l} onType={typeScale} perKg={kgCame} photo={scalePhoto} setProof={setProof} typed={scale} />}
          {weighable.length > 0 && (
            <section className="pkq-weigh">
              <h4>Weigh at the counter</h4>
              <small className="lst-hint">Type what the scale says (all the pieces of a line together). The price below follows the price list, and you can still change it.</small>
              {weighable.map((entry) => (
                <div className="pkq-weigh-row" key={entry.id}>
                  <span>
                    <strong data-no-translate>{entry.description}</strong>
                    <small data-no-translate>{priceBasisText(entry.price, l)}</small>
                  </span>
                  <label className="lst-field">
                    <span className="sr-only">{unitOf(entry.price) === "kg" ? "Weight (kg)" : "Weight (lb)"}</span>
                    <input
                      disabled={busy}
                      inputMode="decimal"
                      onChange={(event) => weigh(entry.id, entry.price, event.target.value)}
                      placeholder={unitOf(entry.price) === "kg" ? "Weight (kg)" : "Weight (lb)"}
                      value={weights[entry.id] ?? ""}
                    />
                  </label>
                  {noRate[entry.id] && <small className="pkq-warn">{unitOf(entry.price) === "kg" ? "No price per kilo for the extra weight. Type the price." : "No price per pound for the extra weight. Type the price."}</small>}
                </div>
              ))}
            </section>
          )}
          {cars.length > 0 && (
            <section className="pkq-weigh" aria-label="Cars">
              <h4>Cars</h4>
              <small className="lst-hint">Each car becomes its own line with its own tracking code. Type the VIN (at least 6 characters) and the price.</small>
              {cars.map((car, index) => (
                <div className="pkq-weigh-row" key={car.id}>
                  <span><strong data-no-translate>{car.name}</strong></span>
                  <label className="lst-field">
                    <span>VIN</span>
                    <input
                      autoCapitalize="characters"
                      disabled={busy}
                      maxLength={17}
                      onChange={(event) => setCars((current) => current.map((entry, i) => (i === index ? { ...entry, vin: event.target.value.toUpperCase() } : entry)))}
                      value={car.vin}
                    />
                  </label>
                  <label className="lst-field">
                    <span>Price ($)</span>
                    <input
                      disabled={busy}
                      inputMode="decimal"
                      onChange={(event) => setCars((current) => current.map((entry, i) => (i === index ? { ...entry, price: event.target.value } : entry)))}
                      value={car.price}
                    />
                  </label>
                </div>
              ))}
            </section>
          )}
          {someMissing && (
            <div className="pkq-forall-note" role="status">
              <strong>The discount was only for everything on the list.</strong>
              <span>{keepDiscount ? "Some items did not come. You kept the discount." : "Some items did not come, so the price is back to normal."}</span>
              <button className="secondary-button" disabled={busy} onClick={() => setKeepDiscount((value) => !value)} type="button">{keepDiscount ? "Use the normal price" : "Keep the discount"}</button>
            </div>
          )}
          {!carsOnlyRequest && <PiecesEditor
            disabled={busy}
            id="pkq-receive-pieces"
            lang={l}
            onChange={setPieces}
            pieces={pieces}
            priceRequired
            priceMode={priceMode}
            onePrice={onePrice}
            onOnePriceChange={setOnePrice}
            showErrors={showErrors}
            {...(collect ? { pickupFee, onPickupFeeChange: setPickupFee } : {})}
          />}
          {proofSectionShown(shipMode) && (
            <ProofFields
              id="pkq-receive-proof"
              businessId={businessId}
              draft={proof}
              onChange={setProof}
              showErrors={showErrors}
              disabled={busy}
              lang={l}
            />
          )}
          <RequestPayNow businessId={businessId} canRefund={canRefund} lang={l} onFlash={onFlash} row={row} />
          {card ? (
            <p className="lst-hint"><CreditCard size={14} aria-hidden="true" /> <span>Paid online by card</span> <span data-no-translate>{moneyText(Number(asRow(row.payment).paidCents) || 0, l)}</span></p>
          ) : (
            <>
              <label className="ctn-notify">
                <input checked={payOnArrival} onChange={(event) => setPayOnArrival(event.target.checked)} type="checkbox" />
                <span>Pay on arrival</span>
              </label>
              <label className="ctn-notify">
                <input checked={takeMoney} onChange={(event) => setTakeMoney(event.target.checked)} role="switch" type="checkbox" />
                <span>Money received now?</span>
              </label>
              {takeMoney && (
                <div className="lst-form-grid">
                  <label className="lst-field"><span>Amount ($)</span><input inputMode="decimal" onChange={(event) => setAmount(event.target.value)} placeholder={l === "fr" ? "0,00" : "0.00"} value={amount} /></label>
                  <label className="lst-field"><span>How it arrived</span>
                    <select onChange={(event) => setMethod(event.target.value as InvoicePaymentMethod)} value={method}>
                      {INVOICE_PAYMENT_METHODS.map((m) => (<option key={m} value={m}>{INVOICE_PAYMENT_METHOD_LABELS[m]}</option>))}
                    </select>
                  </label>
                  <label className="lst-field"><span>Received by</span>
                    <select onChange={(event) => setReceivedBy(event.target.value)} value={receivedBy}>
                      <ReceivedByOptions staffOptions={staffOptions} placeholder="Choose staff" />
                    </select>
                  </label>
                </div>
              )}
            </>
          )}
          {error && <div className="lst-form-error" ref={errorRef} role="alert">{error}</div>}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" disabled={busy} onClick={onClose} type="button">Cancel</button>
          <button className="lst-add" data-loading={busy} disabled={busy} onClick={() => void receive()} type="button">
            {busy ? "Saving..." : <><Tag size={16} aria-hidden="true" /> Received &amp; print labels</>}
          </button>
        </footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Request settings (owner).
// ---------------------------------------------------------------------------

/**
 * "Package receipts": does the receipt go with the confirmation, or do staff
 * press Send receipt (docs/PACKAGE_RECEIPT_SEND.md). Saves on its own through
 * setPackageReceiptMode; the server allows only the owner or a business admin.
 */
function PackageReceiptsSetting({ businessId, business }: { businessId: string; business: FirestoreRow | null }) {
  const [mode, setMode] = useState<ReceiptSendMode>(() => receiptSendMode(business));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function choose(next: ReceiptSendMode) {
    if (busy || next === mode) return;
    const before = mode;
    setMode(next);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await callRequest<{ success?: boolean; sendMode?: string }>("setPackageReceiptMode", { businessId, sendMode: next });
      setMode(result.sendMode === "auto" ? "auto" : "button");
      setMessage("Saved.");
    } catch {
      setMode(before);
      setFailed(true);
      setMessage("Could not save. Only the business owner or an admin can change this. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pkq-settings-block">
      <h4>Package receipts</h4>
      {RECEIPT_MODE_OPTIONS.map((option) => (
        <div className="pkq-proof-switch" key={option.value}>
          <label className="ctn-notify">
            <input checked={mode === option.value} disabled={busy} name="package-receipt-mode" onChange={() => void choose(option.value)} type="radio" />
            <span>{option.label}</span>
          </label>
          <small className="lst-hint">{option.hint}</small>
        </div>
      ))}
      {message && <small className={failed ? "ctn-wa-fail" : "lst-hint"} role="status">{message}</small>}
    </section>
  );
}

/**
 * "Package price": a price on each item, or one price for the whole package
 * (docs/PACKAGE_ONE_PRICE.md). Saves on its own through setPackagePriceMode;
 * the server allows only the owner or a business admin.
 */
function PackagePriceSetting({ businessId, business }: { businessId: string; business: FirestoreRow | null }) {
  const [mode, setMode] = useState<PriceMode>(() => packagePriceModeOf(business));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function choose(next: PriceMode) {
    if (busy || next === mode) return;
    const before = mode;
    setMode(next);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await callRequest<{ success?: boolean; mode?: string }>("setPackagePriceMode", { businessId, mode: next });
      setMode(result.mode === PRICE_MODE.PACKAGE ? PRICE_MODE.PACKAGE : PRICE_MODE.PIECE);
      setMessage("Saved.");
    } catch {
      setMode(before);
      setFailed(true);
      setMessage("Could not save. Only the business owner or an admin can change this. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pkq-settings-block">
      <h4>Package price</h4>
      {PRICE_MODE_OPTIONS.map((option) => (
        <div className="pkq-proof-switch" key={option.value}>
          <label className="ctn-notify">
            <input checked={mode === option.value} disabled={busy} name="package-price-mode" onChange={() => void choose(option.value)} type="radio" />
            <span>{option.label}</span>
          </label>
        </div>
      ))}
      <small className="lst-hint">{PRICE_MODE_HINT}</small>
      {message && <small className={failed ? "ctn-wa-fail" : "lst-hint"} role="status">{message}</small>}
    </section>
  );
}

function RequestSettingsDialog({ businessId, business, officeLocations, onClose, onFlash }: {
  businessId: string;
  business: FirestoreRow | null;
  officeLocations: readonly unknown[];
  onClose: () => void;
  onFlash: (message: string) => void;
}) {
  const biz = asRow(business);
  const locations: SettingsLocation[] = useMemo(
    () => requestLocationsFor(officeLocations, business),
    [officeLocations, business],
  );
  const [draft, setDraft] = useState<RequestSettingsDraft>(() => requestSettingsDraft(business, locations));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [qr, setQr] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const uid = auth.currentUser?.uid ?? "";
  // The server is the judge (owner or admin); a business with no ownerUid
  // stamped lets the save go and shows the server's refusal.
  const isOwner = Boolean(uid) && (!str(biz.ownerUid) || str(biz.ownerUid) === uid);
  const currentSlug = str(biz.requestSlug, 40);
  const canEditSlug = slugEditable(business);

  function setDay(locationId: string, day: WeekDay, patch: Partial<{ open: boolean; from: string; to: string }>) {
    setDraft((d) => ({
      ...d,
      hours: { ...d.hours, [locationId]: { ...d.hours[locationId], [day]: { ...d.hours[locationId][day], ...patch } } },
    }));
  }

  async function save() {
    const problems = requestSettingsProblems(draft);
    if (problems.length > 0) {
      setError(REQUEST_ERROR_MESSAGES[problems[0]]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callRequest("setPackageRequestSettings", requestSettingsPayload(businessId, draft, currentSlug));
      onFlash("Request settings saved.");
      onClose();
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadQr() {
    setQrBusy(true);
    setError("");
    try {
      const result = await callRequest<{ url: string; pngDataUrl: string }>("getPackageRequestLinkQr", { businessId });
      setQr(result.pngDataUrl);
      const link = document.createElement("a");
      link.href = result.pngDataUrl;
      link.download = `laawol-request-${currentSlug || "link"}.png`;
      link.click();
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setQrBusy(false);
    }
  }

  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal pkq-modal" onClick={(event) => event.stopPropagation()} style={{ maxWidth: 760 }}>
        <header className="lst-modal-head">
          <div>
            <h3>Request settings</h3>
            <p>How customers ask you to take a package.</p>
          </div>
          <button aria-label="Close" className="lst-icon-btn" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        <div className="lst-modal-body">
          {!isOwner && <p className="pkq-banner" role="status">Only the business owner can change these settings.</p>}
          <label className="ctn-notify">
            <input checked={draft.acceptRequests} disabled={!isOwner} onChange={(event) => setDraft((d) => ({ ...d, acceptRequests: event.target.checked }))} role="switch" type="checkbox" />
            <span>Accept package requests</span>
          </label>
          <small className="lst-hint">Turning this off stops new requests. Open requests continue.</small>

          <section className="pkq-settings-block">
            <h4>Request link</h4>
            {currentSlug ? (
              <p className="pkq-link">
                <code data-no-translate>{requestLink(currentSlug)}</code>
                <CopyValue label="Copy" value={requestLink(currentSlug)} />
                <button className="lst-btn ghost" data-loading={qrBusy} disabled={qrBusy} onClick={() => void downloadQr()} type="button"><Download size={14} aria-hidden="true" /> QR code</button>
              </p>
            ) : (
              <p className="lst-hint">Your link is made from your business name when you first save.</p>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img alt="QR code of the request link" className="pkq-qr" src={qr} />}
            {isOwner && canEditSlug && (
              <label className="lst-field">
                <span>{currentSlug ? "Change the link (once)" : "Link name (optional)"}</span>
                <input data-no-translate maxLength={40} onChange={(event) => setDraft((d) => ({ ...d, slug: event.target.value.toLowerCase() }))} placeholder="your-business" value={draft.slug} />
              </label>
            )}
          </section>

          <section className="pkq-settings-block">
            <h4>Opening hours</h4>
            <small className="lst-hint">Customers who bring goods in plan a day you are open. A location without hours is not offered.</small>
            {locations.length === 0 && <p className="lst-hint">Add your business address or an office location first.</p>}
            {locations.map((location) => (
              <div className="pkq-hours" key={location.id}>
                <p><MapPin size={14} aria-hidden="true" /> <strong data-no-translate>{location.label}</strong> <small data-no-translate>{location.address}</small></p>
                {WEEK_DAYS.map((day) => {
                  const value = draft.hours[location.id]?.[day] ?? { open: false, from: "09:00", to: "18:00" };
                  return (
                    <div className="pkq-hours-row" key={day}>
                      <label className="ctn-notify">
                        <input checked={value.open} disabled={!isOwner} onChange={(event) => setDay(location.id, day, { open: event.target.checked })} type="checkbox" />
                        <span>{DAY_LABELS[day]}</span>
                      </label>
                      {value.open ? (
                        <>
                          <input aria-label="Opens" disabled={!isOwner} onChange={(event) => setDay(location.id, day, { from: event.target.value })} type="time" value={value.from} />
                          <span aria-hidden="true">–</span>
                          <input aria-label="Closes" disabled={!isOwner} onChange={(event) => setDay(location.id, day, { to: event.target.value })} type="time" value={value.to} />
                        </>
                      ) : (
                        <small className="pkq-muted">Closed</small>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </section>

          <section className="pkq-settings-block">
            <h4>Collect from me</h4>
            <label className="ctn-notify">
              <input checked={draft.pickupEnabled} disabled={!isOwner} onChange={(event) => setDraft((d) => ({ ...d, pickupEnabled: event.target.checked }))} role="switch" type="checkbox" />
              <span>We pick up</span>
            </label>
            {draft.pickupEnabled && (
              <label className="lst-field wide">
                <span>Areas you cover</span>
                <input disabled={!isOwner} maxLength={300} onChange={(event) => setDraft((d) => ({ ...d, pickupAreas: event.target.value }))} placeholder="e.g. Bronx, Harlem, Newark" value={draft.pickupAreas} />
              </label>
            )}
          </section>

          <section className="pkq-settings-block">
            <h4>Pay now</h4>
            <label className="ctn-notify">
              <input checked={draft.payNow} disabled={!isOwner} onChange={(event) => setDraft((d) => ({ ...d, payNow: event.target.checked }))} role="switch" type="checkbox" />
              <span>Let customers pay online by card (optional)</span>
            </label>
            <small className="lst-hint">Customers get an optional link to pay by card once the price is final. You pay the card fee (2.9% + 30¢). Without Stripe, Laawol collects and pays you every Monday.</small>
            <small className="lst-hint">
              {chargeTypeFor(business) === "direct"
                ? "Stripe is connected: card payments go straight to your account."
                : "Stripe is not connected: Laawol collects the card payments and pays you every Monday. See Laawol owes you under This month."}
            </small>
          </section>

          <section className="pkq-settings-block">
            <h4>Bargaining</h4>
            <label className="ctn-notify">
              <input checked={draft.bargain.on} disabled={!isOwner} onChange={(event) => setDraft((d) => ({ ...d, bargain: { ...d.bargain, on: event.target.checked } }))} role="switch" type="checkbox" />
              <span>Let customers ask for a better price</span>
            </label>
            {draft.bargain.on && (
              <label className="lst-field">
                <span>Customers may ask for up to this much off</span>
                <select disabled={!isOwner} onChange={(event) => setDraft((d) => ({ ...d, bargain: { ...d.bargain, maxPercent: Number(event.target.value) } }))} style={{ minHeight: 44 }} value={draft.bargain.maxPercent}>
                  {BARGAIN_PERCENTS.map((percent) => (
                    <option data-no-translate key={percent} value={percent}>{percentOptionText(percent)}</option>
                  ))}
                </select>
              </label>
            )}
          </section>

          {isOwner && <PackageReceiptsSetting business={business} businessId={businessId} />}
          {isOwner && <PackagePriceSetting business={business} businessId={businessId} />}

          {/* Proof on every package (docs/AIR_PACKAGES.md §1 decision 3):
              three switches, all off until the owner turns them on. */}
          <section className="pkq-settings-block">
            <h4>Proof</h4>
            {PROOF_SETTING_KEYS.map((key) => (
              <div className="pkq-proof-switch" key={key}>
                <label className="ctn-notify">
                  <input
                    checked={draft.proof[key]}
                    disabled={!isOwner}
                    onChange={(event) => setDraft((d) => ({ ...d, proof: { ...d.proof, [key]: event.target.checked } }))}
                    role="switch"
                    type="checkbox"
                  />
                  <span>{PROOF_SETTING_COPY[key].label}</span>
                </label>
                <small className="lst-hint">{PROOF_SETTING_COPY[key].hint}</small>
              </div>
            ))}
          </section>
          {error && <div className="lst-form-error" role="alert">{error}</div>}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" disabled={busy} onClick={onClose} type="button">Close</button>
          {isOwner && (
            <button className="lst-add" data-loading={busy} disabled={busy} onClick={() => void save()} type="button">{busy ? "Saving..." : "Save settings"}</button>
          )}
        </footer>
      </div>
    </div>
  );
}
