"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  ArrowLeft,
  ArrowRightLeft,
  Container,
  FileText,
  PackageCheck,
  History,
  Pencil,
  Phone,
  Plane,
  Plus,
  Printer,
  RefreshCw,
  Ship,
  Tag,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import { runPanelAction } from "@/components/business/operations-panels";
import { confirmImportantAction } from "@/lib/action-confirmation";
import {
  useActiveParkedCars,
  useBusinessCollection,
  useBusinessDestinations,
  useBusinessStaff,
  useLiveDoc,
  useWaitingPackages,
  usePackageRequests,
  usePackageAskClosed,
  usePackageAskStats,
  useBusinessOfficeLocations,
} from "@/lib/business-data";
import { useDocsWhereIn } from "@/lib/use-paged-query";
import { findBusinessVehicleRecord } from "@/lib/vin-records";
import { LoadMoreButton } from "@/components/show-more";
import { canonicalMake, canonicalModel, getMakes, getModels, getYears } from "@/lib/car-catalog";
import { useCarCatalog } from "@/lib/use-car-catalog";
import {
  joinPhones,
  CONTAINER_MESSAGES,
  LINE_STAGE_LABELS,
  LINE_STAGE_TONES,
  buildVinPlacementIndex,
  cleanVin,
  containerCallableFailure,
  containerCarrierNeedsChoice,
  containerDeleteRefusal,
  containerUndoShipRefusal,
  containerDraftFromRow,
  containerIsOpen,
  containerKindWord,
  isAirContainer,
  containerLineContactsDraftFromRow,
  containerLineDraftFromRow,
  containerLineFocus,
  containerLineIsStock,
  lineCustomerIsReceiver,
  lineCustomerName,
  withSenderIsReceiver,
  containerLinePayload,
  containerLineTitle,
  containerLineTitleIsCopy,
  containerLineWhatsApp,
  containerLineWhatsAppText,
  contactPhoneReach,
  containerMessage,
  containerPayload,
  containerRowCounts,
  containerStatus,
  containerTitle,
  containerTransitionRefusal,
  emptyContainerDraft,
  emptyContainerLineDraft,
  filterContainers,
  lineDraftHasPieces,
  filterParkedCarPicks,
  lineDraftFromParkedCar,
  nextContainerStatus,
  openContainerHoldingVin,
  parkedCarPick,
  parkedCarsInLot,
  phoneCountryForBusiness,
  phoneCountryForDestination,
  searchContainerLines,
  updateContainerLineContactsRequest,
  updateContainerLineRequest,
  validateContainerDraft,
  validateContainerLineContactsDraft,
  validateContainerLineDraft,
  vinPlacementText,
  type ContainerDraft,
  type ContainerLineContactsDraft,
  type ContainerLineDraft,
  type ContainerLineInLot,
  type ContainerStatus,
  type LineStage,
  type ParkedCarPick,
  type ShipMode,
} from "@/lib/container-manifest";
import {
  emptyProofDraft,
  loadAnywayText,
  proofDraftFromLine,
  proofDraftProblems,
  proofPayloadFor,
  proofProblemText,
  proofSectionShown,
  proofSettingsOf,
  shipsByAirOf,
  withProblemAcknowledgement,
  type ProofDraft,
} from "@/lib/package-proof";
import { ProofFields } from "@/components/business/proof-fields";
import { ProofTicks, SenderProblemBanner } from "@/components/business/proof-ticks";
import {
  addedHowText,
  filterLabel,
  groupHeaderText,
  lineAddedBy,
  lineAddedMs,
  lineAddedVia,
  linePieceTotal,
  lineScannedPieces,
  loadingFiltersFor,
  loadingView,
  scanProgressText,
  stillGroupHeaderText,
  stillToLoad,
  stillWaitingText,
  takeOffConfirmText,
  type LoadingFilter,
} from "@/lib/container-loading-lists";
import {
  assignLinesRequest,
  assignedText,
  buildLineGroups,
  defaultWaitingDestination,
  groupForLine,
  runPackageCall,
} from "@/lib/waiting-packages";
import { newPieceDraft, storedPiecesTotalCents } from "@/lib/piece-drafts";
import { packagePriceModeOf } from "@/lib/package-price-mode";
import { lineCounts } from "@/lib/line-pieces";
import { shippingCopy } from "@/lib/air-only";
import { PiecesEditor } from "@/components/business/pieces-editor";
import { OCEAN_CARRIERS, isKnownCarrierScac, oceanCarrierLabel } from "@/lib/ocean-carrier-catalog";
import {
  MATTRESS_LABELS,
  MATTRESS_SIZES,
  SHIP_MESSAGES,
  mattressSummaryText,
  normalizeMattresses,
  sailedDayKeyOf,
  shipEarliestKey,
  shipRequest,
  shipTodayKey,
  type MattressSize,
  type ShipRefusal,
} from "@/lib/container-ship";
import {
  DESTINATION_COUNTRIES,
  destinationCountryName,
  destinationCountryOptionForRow,
} from "@/lib/destination-countries";
import {
  destinationPickupDraft,
  destinationPickupPayload,
  emptyDestinationPickupDraft,
  pickupAskErrors,
  pickupAskFor,
  type DestinationPickupDraft,
} from "@/lib/destination-pickup";
import { db, functions } from "@/lib/firebase";
import { currentLanguage, formatDate, formatDateTime, text } from "@/lib/format";
import { plannedDepartureText } from "@/lib/business-price-list";
import { staffNameFrom, staffNameIndex, staffOptionsFrom } from "@/lib/staff-names";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { closePendingTab, openPendingTab, sendPendingTab } from "@/lib/pending-tab";
import { CopyValue } from "@/components/copy-value";
import { ContainerLabelsDialog } from "@/components/business/container-labels-dialog";
import { PiecesStayedDialog } from "@/components/business/pieces-stayed-dialog";
import { canMarkStayed, partlyScannedLines, stayedNoteText } from "@/lib/pieces-stayed";
import { AddWaitingPackagesDialog } from "@/components/business/add-waiting-packages-dialog";
import { ContactPhone, SenderIsReceiverBox } from "@/components/business/contact-phone";
import { LineDeliveredChip, MarkDeliveredDialog, UndoDeliveryButton } from "@/components/business/package-delivery";
import {
  containerDeliveryProgress,
  deliveredOfText,
  deliveryBalanceCents,
  deliveryStage,
  showsDeliveryProgress,
} from "@/lib/container-delivery";
import { PackageMoney, PackageSize, WaitingPackagesPanel } from "@/components/business/waiting-packages-panel";
import { ExpectedRequestsSection, PackageRequestsPanel } from "@/components/business/package-requests-panel";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import {
  lotCustomerFromRow,
  lotCustomerFromStaffRow,
  lotCustomerSources,
  matchLotCustomers,
  type LotCustomer,
} from "@/lib/lot-customers";
import {
  VIN_LOOKING_UP,
  VIN_SERVICE_UNREACHABLE,
  decodeVinWithCatalog,
  findVehicleRecordByVin,
  vinDecodeHint,
} from "@/lib/vin-lookup";
import { statusPillClass } from "@/lib/status-pill";
import { RecordPhoneFlags } from "@/components/phone-flags";
import { TextConsentAsk } from "@/components/business/text-consent-ask";
import { withTextAsk, type TextAsk } from "@/lib/package-receipt";
import { LineUpdateFailures } from "@/components/business/line-update-failures";
import { MessageCustomerButton } from "@/components/support/message-customer";
import { unflaggedLineWarnings } from "@/lib/phone-accounts";
import type { FirestoreRow } from "@/types/admin";

type Row = Record<string, unknown>;

type ContainersPanelProps = {
  businessId: string;
  /**
   * The business flies and never had a sea container (worked out once by the
   * console, docs/SHIPPING_SIMPLE_HOME.md W): these lists then never say
   * "container", and a new shipment starts on Air.
   */
  airOnly?: boolean;
  /** The business record, for the country its customers' phones default to. */
  business?: FirestoreRow | null;
  previewMode?: boolean;
  /** The viewer may refund a Pay now payment: the owner, an admin, or staff who can void. */
  canRefundPayNow?: boolean;
  /** The owner may put a container shipped by mistake back to loading. */
  canUndoShipped?: boolean;
  /**
   * Opened from a link (a package's "Open in business console"): the
   * container to open, and the line on it to mark and scroll to.
   */
  focusContainerId?: string;
  focusLineId?: string;
  /**
   * A package request notification: open the Requests list on that one.
   * "waiting" (from Today's "Packages waiting for a container") opens the
   * waiting list.
   */
  focusView?: string;
  focusRequestId?: string;
  /**
   * Inside the Shipping page the list is one of its steps: the page owns the
   * choice (`view` + `onViewChange`) and draws the step bar, so the panel
   * leaves its own Containers / Waiting / Requests switch out. `onCounts`
   * hands the page what each list holds, for the step bar.
   */
  view?: ListView;
  onViewChange?: (view: ListView) => void;
  onCounts?: (counts: Record<ListView, number>) => void;
};

/** Stands in for a container with no lines, so the loading-list memos below keep a stable input. */
const NO_ROWS: FirestoreRow[] = [];

/**
 * The shipped date and, for a box, the king and queen mattresses packed
 * around the cars (docs/CONTAINER_SHIP_DAY.md). Used by "Mark shipped" and
 * by Edit once it has shipped.
 */
function ShipFields({ draft, setDraft, air, max, min, idPrefix, autoFocus = false }: {
  draft: ShipDraft;
  setDraft: (update: (d: ShipDraft) => ShipDraft) => void;
  air: boolean;
  max: string;
  min: string;
  idPrefix: string;
  autoFocus?: boolean;
}) {
  const setCount = (size: MattressSize, value: string) =>
    setDraft((d) => ({ ...d, [size]: value.replace(/[^0-9]/g, "").slice(0, 3) }));
  return (
    <>
      <label className="lst-field wide" htmlFor={`${idPrefix}-date`}>
        <span>Shipped date</span>
        <input id={`${idPrefix}-date`} type="date" value={draft.shippedOn} max={max} min={min} autoFocus={autoFocus}
          onChange={(e) => setDraft((d) => ({ ...d, shippedOn: e.target.value }))} />
        <small className="lst-hint">{air ? "The day it departed. Today unless it left earlier." : "The day it sailed. Today unless it left earlier."}</small>
      </label>
      {!air && (
        <>
          <p className="lst-field wide ctn-ship-mattress-lede"><span>Mattresses packed around the cars</span></p>
          {MATTRESS_SIZES.map((size) => (
            <label className="lst-field" key={size} htmlFor={`${idPrefix}-${size}`}>
              <span>{MATTRESS_LABELS[size]}</span>
              <input id={`${idPrefix}-${size}`} type="number" inputMode="numeric" min={0} max={999} step={1}
                value={draft[size]} onChange={(e) => setCount(size, e.target.value)}
                onFocus={(e) => e.target.select()} />
            </label>
          ))}
        </>
      )}
    </>
  );
}

type ContainerModal = "" | "container" | "line" | "move" | "history" | "contacts" | "labels" | "assign" | "pickup" | "ship";

/** The "mark shipped" answers, and the same fields when a shipped one is
 * corrected (docs/CONTAINER_SHIP_DAY.md). Counts as typed. */
type ShipDraft = { shippedOn: string; king: string; queen: string };

/** The two lists the panel offers: the containers, and the packages still waiting for one. */
export type ListView = "containers" | "waiting" | "requests";

function StatusBadge({ status }: { status: LineStage }) {
  return <span className={statusPillClass(LINE_STAGE_TONES[status])}>{LINE_STAGE_LABELS[status]}</span>;
}

function EmptyState({ text: message }: { text: string }) {
  return <div className="empty-state">{message}</div>;
}

/** The line's tracking code — what the customer types to follow it — with a copy. */
function LineTrackingCode({ code }: { code: string }) {
  if (!code) return null;
  return (
    <small className="ctn-code-row">
      <code className="ctn-code" data-no-translate>{code}</code>
      <CopyValue value={code} label="Copy tracking code" />
    </small>
  );
}

/** Who hears about this line on WhatsApp, and which number cannot be reached yet. */
function LineWhatsApp({ line }: { line: Row }) {
  const { summary, warnings: lineWarnings } = containerLineWhatsAppText(containerLineWhatsApp(line));
  // A number the server flags shows "Add the country code" next to itself.
  const warnings = unflaggedLineWarnings(line, lineWarnings);
  return (
    <>
      <small className="ctn-wa">{summary}</small>
      {warnings.map((warning) => (
        <small className="ctn-wa-warn" key={warning}>{warning}</small>
      ))}
      <LineUpdateFailures line={line} />
    </>
  );
}

/**
 * The business's own loading lists: which box each car, set of barrels or
 * other cargo went into, when it sailed, and when it landed. Customers never
 * see this; it is the yard's record of what it declared.
 */
export function ContainersPanel({
  businessId,
  airOnly: airOnlyBusiness = false,
  business = null,
  previewMode = false,
  canRefundPayNow = false,
  canUndoShipped = false,
  focusContainerId = "",
  focusLineId = "",
  focusView = "",
  focusRequestId = "",
  view: controlledView,
  onViewChange,
  onCounts,
}: ContainersPanelProps) {
  // Loads the make/model/year catalog on demand; re-renders when it is in.
  useCarCatalog();
  const enabled = Boolean(businessId && !previewMode);
  // Every container still loading or at sea, whole and live; the arrived
  // ones - history that only grows - newest arrival first, a page at a time.
  const openContainers = useBusinessCollection("containers", businessId, enabled, {
    pageSize: null,
    where: [["status", "in", ["loading", "shipped"]]],
  });
  const arrivedContainers = useBusinessCollection("containers", businessId, enabled, {
    pageSize: 25,
    orderBy: "arrivedAt",
    where: [["status", "==", "arrived"]],
    sort: "query",
  });
  // A container opened from a link may be an arrival older than the page
  // loaded above: read that one document so it opens all the same. Only this
  // business's own; another business's id opens nothing.
  // A line named by id alone (a "this number isn't mine" notification):
  // read it to learn where it is - on a container, or still waiting.
  const lineOnlyFocus = Boolean(focusLineId) && !focusContainerId;
  const focusedLineRow = useLiveDoc("containerLines", lineOnlyFocus ? focusLineId : "", enabled && lineOnlyFocus);
  const lineFocus = lineOnlyFocus ? containerLineFocus(focusedLineRow, businessId) : null;
  const targetContainerId = focusContainerId || (lineFocus?.view === "container" ? lineFocus.containerId : "");
  const linkedContainer = useLiveDoc("containers", targetContainerId, enabled && Boolean(targetContainerId));
  const linkedRow = linkedContainer && text(linkedContainer.businessId, "") === businessId ? linkedContainer : null;
  const containerRows = useMemo(() => {
    const rows = [...openContainers.rows, ...arrivedContainers.rows];
    if (linkedRow && !rows.some((row) => String(row.id) === String(linkedRow.id))) rows.push(linkedRow);
    return rows;
  }, [openContainers.rows, arrivedContainers.rows, linkedRow]);
  const containers = {
    rows: containerRows,
    loading: openContainers.loading || arrivedContainers.loading,
    error: openContainers.error || arrivedContainers.error,
  };
  // The lines of the containers on screen - never the business's whole
  // loading history.
  const containerIds = useMemo(() => containerRows.map((row) => String(row.id)), [containerRows]);
  const lines = useDocsWhereIn({
    collection: "containerLines",
    field: "containerId",
    values: containerIds,
    filters: [["businessId", "==", businessId]],
    enabled,
  });
  // Packages dropped off and not on a container yet: their own list, and
  // searchable beside the loaded lines.
  const waiting = useWaitingPackages(businessId, enabled);
  // Customers' package requests: the Requests list, and Expected in Waiting.
  const requests = usePackageRequests(businessId, enabled);
  const officeLocations = useBusinessOfficeLocations(businessId, enabled);
  const openRequestCount = requests.rows.filter((row) => row.status === "new" || row.status === "estimate_sent").length;
  // What each list holds, for the Shipping page's step bar: open requests,
  // packages waiting, and containers still loading or at sea. Reported only
  // once loaded and only when a number changes (plain numbers as deps).
  const onCountsRef = useRef(onCounts);
  useEffect(() => {
    onCountsRef.current = onCounts;
  }, [onCounts]);
  const countsReady = !openContainers.loading && !waiting.loading && !requests.loading;
  const openContainerCount = openContainers.rows.length;
  const waitingCount = waiting.rows.length;
  useEffect(() => {
    if (!countsReady) return;
    onCountsRef.current?.({ requests: openRequestCount, waiting: waitingCount, containers: openContainerCount });
  }, [countsReady, openRequestCount, waitingCount, openContainerCount]);
  const destinations = useBusinessDestinations(businessId, enabled);
  const staff = useBusinessStaff(businessId, enabled);
  // The cars in the lot right now (the line form offers them), whole and
  // live: the stays that have not ended.
  const parkedCars = useActiveParkedCars(businessId, enabled);
  // The lot's customer memory, offered back as staff type a name: the people
  // seen most recently first.
  const lotCustomers = useBusinessCollection("lotCustomers", businessId, enabled, {
    pageSize: 300,
    orderBy: "lastSeenAt",
    sort: "query",
  });

  const [statusFilter, setStatusFilter] = useState<"" | ContainerStatus>("");
  const [destinationFilter, setDestinationFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [ownView, setOwnView] = useState<ListView>(
    focusView === "requests" || focusView === "waiting" ? focusView : "containers",
  );
  // Controlled inside the Shipping page; its own state when used alone.
  const embedded = controlledView !== undefined;
  const view = controlledView ?? ownView;
  // Asks that ended for this business and its counters (docs/ASK_BUSINESSES.md): only read on the Requests list.
  const askClosed = usePackageAskClosed(businessId, enabled && view === "requests");
  const askStats = usePackageAskStats(businessId, enabled && view === "requests");
  // Read through a ref so setView never changes identity: the focus effects
  // below depend on it, and a new callback from the page on every render
  // must not re-run them (they clear the open container).
  const onViewChangeRef = useRef(onViewChange);
  useEffect(() => {
    onViewChangeRef.current = onViewChange;
  }, [onViewChange]);
  const setView = useCallback((next: ListView) => {
    if (onViewChangeRef.current) onViewChangeRef.current(next);
    else setOwnView(next);
  }, []);
  // A request notification opened while the panel is already on screen.
  useEffect(() => {
    if (focusView === "requests" || focusView === "waiting") {
      setSelectedId("");
      setView(focusView);
    }
  }, [focusView, focusRequestId, setView]);

  const [modal, setModal] = useState<ContainerModal>("");
  const [shipDraft, setShipDraft] = useState<ShipDraft>({ shippedOn: "", king: "0", queen: "0" });
  const [shipContainerId, setShipContainerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  // "Boxes stayed" (docs/PIECES_STAYED.md): the package and its container.
  const [stayedAsk, setStayedAsk] = useState<{ lineId: string; containerId: string } | null>(null);
  // Senders of packages just added who have not said yes or no to texts yet.
  const [textAsks, setTextAsks] = useState<readonly TextAsk[]>([]);
  const [draftError, setDraftError] = useState("");
  // Set alongside a `vin_already_loaded` refusal so the form can open the
  // container that already has the car instead of leaving the person to
  // hunt for it.
  const [conflictId, setConflictId] = useState("");
  // Asked when a container is marked ready for pickup and its destination
  // has no pickup address or phone yet (docs/WHATSAPP_CONTAINER_UPDATES.md,
  // "Pickup details per destination").
  const [pickupContainerId, setPickupContainerId] = useState("");
  const [pickupDraft, setPickupDraft] = useState<DestinationPickupDraft>(emptyDestinationPickupDraft);
  const [pickupTouched, setPickupTouched] = useState(false);

  const [containerDraft, setContainerDraft] = useState<ContainerDraft>(emptyContainerDraft);
  const [editingContainerId, setEditingContainerId] = useState("");
  // How the business prices a package: a price on each row, or one price
  // (docs/PACKAGE_ONE_PRICE.md). The draft always carries it, so every pure
  // helper (validate, payload, edit request) reads the same way.
  const priceMode = packagePriceModeOf(business);
  const [formLineDraft, setFormLineDraft] = useState<ContainerLineDraft>(emptyContainerLineDraft);
  const lineDraft = useMemo(() => ({ ...formLineDraft, priceMode }), [formLineDraft, priceMode]);
  const setLineDraft = useCallback(
    (update: ContainerLineDraft | ((d: ContainerLineDraft) => ContainerLineDraft)) =>
      setFormLineDraft((d) => ({ ...(typeof update === "function" ? update({ ...d, priceMode }) : update), priceMode })),
    [priceMode],
  );
  // The line the form is editing; "" when it is adding a new one. The same
  // form and draft serve both.
  const [editingLineId, setEditingLineId] = useState("");
  // The proof on the line being added or edited: photos, what is inside,
  // weight and declared value (docs/AIR_PACKAGES.md). Its own draft beside
  // the line's, merged into the request on save.
  const [lineProof, setLineProof] = useState<ProofDraft>(() => emptyProofDraft());
  // Lines saved from this one opening of the form. Five barrels for three
  // customers are three lines, entered back to back without closing it.
  const [addedThisSitting, setAddedThisSitting] = useState<string[]>([]);
  const [vinHint, setVinHint] = useState("");
  const lastVinRef = useRef("");
  // After a refused save, each piece shows its own problem until fixed.
  const [lineTried, setLineTried] = useState(false);
  const [customerPick, setCustomerPick] = useState<LotCustomer | null>(null);
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [parkedFilter, setParkedFilter] = useState("");
  const [moveLineId, setMoveLineId] = useState("");
  const [moveTargetId, setMoveTargetId] = useState("");
  const [historyRows, setHistoryRows] = useState<FirestoreRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [documentLink, setDocumentLink] = useState("");
  // The line whose contacts are being corrected, and the form for it.
  const [contactsLineId, setContactsLineId] = useState("");
  const [contactsDraft, setContactsDraft] = useState<ContainerLineContactsDraft>(() => containerLineContactsDraftFromRow({}));
  // Package labels: the container they print for, and the one line when it
  // is a reprint for one shipment. The dialog holds the format, the count and
  // the fallback link.
  const [labelsContainerId, setLabelsContainerId] = useState("");
  const [labelsLineId, setLabelsLineId] = useState("");
  // The package being marked delivered (its own dialog, over the list).
  const [deliverLineId, setDeliverLineId] = useState("");
  // The opened container's package list: which chip, what is typed in its
  // search, and the waiting package being added from "Still to load".
  const [loadFilter, setLoadFilter] = useState<LoadingFilter>("all");
  const [loadSearch, setLoadSearch] = useState("");
  const [addingLineId, setAddingLineId] = useState("");

  const lang = currentLanguage() === "fr" ? "fr" : "en";
  // The business's proof switches (photos required at drop-off, sender
  // confirmation, pickup code), read from the business document.
  const proofSettings = useMemo(() => proofSettingsOf(business), [business]);
  // The business ships by air once it has started a flight (set by the
  // server): its package forms then offer "Ships by: Sea · Air".
  const shipsByAir = shipsByAirOf(business);
  // Air-only holds only while every container this panel holds flies: one
  // started by sea turns the usual words back on at once, before the console
  // counts again.
  const airOnly = useMemo(
    () => airOnlyBusiness && !containerRows.some((row) => !isAirContainer(row)),
    [airOnlyBusiness, containerRows],
  );
  const copy = shippingCopy(airOnly);

  const containerById = useMemo(() => {
    const map = new Map<string, FirestoreRow>();
    containers.rows.forEach((row) => map.set(String(row.id), row));
    return map;
  }, [containers.rows]);

  const linesByContainer = useMemo(() => {
    const map = new Map<string, FirestoreRow[]>();
    lines.rows.forEach((row) => {
      const key = text(row.containerId, "");
      if (!key) return;
      const bucket = map.get(key);
      if (bucket) bucket.push(row);
      else map.set(key, [row]);
    });
    return map;
  }, [lines.rows]);

  // Split groups among every line on screen, waiting ones included: a part's
  // money is its group's (payments live on the root). Built once per change
  // of the lines, read per row.
  const lineGroups = useMemo(() => buildLineGroups([...lines.rows, ...waiting.rows]), [lines.rows, waiting.rows]);

  // Built once per staff list, read per row (never a find() per row).
  const staffNames = useMemo(() => staffNameIndex(staff.rows), [staff.rows]);
  const staffName = (id: string) => staffNameFrom(staffNames, id);
  const staffOptions = useMemo(() => staffOptionsFrom(staffNames), [staffNames]);

  // The business's own destination list, labelled in the reader's language,
  // offered first; then every other country. A container goes wherever the
  // business sends it - cars bought here and sold in Conakry need no barrel
  // service to Guinea - so the picker is never limited to what Services &
  // coverage lists, and a business that has listed nothing still has the
  // whole world to choose from.
  const destinationOptions = useMemo(() => {
    const own = destinations.rows.map((row) => {
      const option = destinationCountryOptionForRow(row);
      return {
        id: String(row.id),
        name: option.name,
        label: option.id ? destinationCountryName(option.id, lang) : option.name,
      };
    });
    own.sort((a, b) => a.label.localeCompare(b.label));
    const ownIds = new Set(own.map((o) => o.id));
    const rest = DESTINATION_COUNTRIES
      .filter((c) => !ownIds.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, label: destinationCountryName(c.id, lang) }));
    rest.sort((a, b) => a.label.localeCompare(b.label));
    return { own, rest, all: [...own, ...rest] };
  }, [destinations.rows, lang]);

  // The filter lists only destinations a container actually has, so it stays
  // a handful of choices rather than every country.
  const destinationFilterOptions = useMemo(() => {
    const used = new Set(containers.rows.map((row) => text(row.destinationCountryId, "")).filter(Boolean));
    return destinationOptions.all.filter((o) => used.has(o.id));
  }, [containers.rows, destinationOptions]);

  const destinationLabels = useMemo(
    () => new Map(destinationOptions.all.map((option) => [option.id, option.label])),
    [destinationOptions],
  );
  function destinationLabel(row: Row) {
    const id = text(row.destinationCountryId, "");
    if (!id) return "";
    const known = destinationLabels.get(id);
    if (known !== undefined) return known;
    const option = destinationCountryOptionForRow({ id, name: row.destinationCountryName });
    return option.id ? destinationCountryName(option.id, lang) : text(row.destinationCountryName, id);
  }

  const visibleContainers = useMemo(
    () => filterContainers(containers.rows, { status: statusFilter, destinationCountryId: destinationFilter }),
    [containers.rows, statusFilter, destinationFilter],
  );

  const searchHits = useMemo(
    () => searchContainerLines([...lines.rows, ...waiting.rows], containers.rows, search),
    [lines.rows, waiting.rows, containers.rows, search],
  );
  const searching = search.trim().length >= 2;

  const selected = selectedId ? containerById.get(selectedId) : undefined;
  const selectedLines = selected ? linesByContainer.get(selectedId) ?? NO_ROWS : NO_ROWS;
  const selectedOpen = selected ? containerIsOpen(selected) : false;
  // A flight: "Shipment" everywhere the panel would say "Container".
  const selectedAir = selected ? isAirContainer(selected) : false;
  const selectedStatus = selected ? containerStatus(selected) : "loading";
  const selectedCounts = selected ? containerRowCounts(selected, selectedLines) : null;
  // "X of Y delivered" once the container is ready for pickup.
  const selectedDelivery = selected ? containerDeliveryProgress(selected, selectedLines) : null;
  // The loading lists: the chip and search over this container's lines, and
  // the waiting packages that could still go on it. Built once per change of
  // the inputs, read per row.
  const loadChips = loadingFiltersFor(selectedStatus === "loading");
  const activeFilter: LoadingFilter = loadChips.some((chip) => chip.id === loadFilter) ? loadFilter : "all";
  const loadView = useMemo(
    () => loadingView(selectedLines, activeFilter, loadSearch),
    [selectedLines, activeFilter, loadSearch],
  );
  const still = useMemo(
    () => (selected && selectedOpen ? stillToLoad(waiting.rows, selected) : null),
    [selected, selectedOpen, waiting.rows],
  );
  // A different container starts on "All" with an empty search.
  useEffect(() => {
    setLoadFilter("all");
    setLoadSearch("");
  }, [selectedId]);
  const deliverLine = deliverLineId ? selectedLines.find((row) => String(row.id) === deliverLineId) ?? null : null;

  // New packages open on the main destination (or the first one listed).
  const waitingDestination = useMemo(() => defaultWaitingDestination(destinations.rows), [destinations.rows]);

  // Where the phone pickers open: the business's own country for the
  // customer handing the goods in, the container's destination for whoever
  // collects them there.
  const customerPhoneCountry = useMemo(() => phoneCountryForBusiness(business), [business]);
  const receiverPhoneCountry = selected
    ? phoneCountryForDestination(selected, customerPhoneCountry, destinations.rows)
    : customerPhoneCountry;

  // A link opens its container once, as soon as the container is known; a
  // container that never turns up leaves the list as it is. A new target
  // (another notification while the panel is open) opens again.
  const focusOpened = useRef(false);
  const focusScrolled = useRef(false);
  const waitingOpened = useRef(false);
  useEffect(() => {
    focusOpened.current = false;
    focusScrolled.current = false;
    waitingOpened.current = false;
  }, [focusLineId, focusContainerId]);
  useEffect(() => {
    if (focusOpened.current || !targetContainerId || !containerById.has(targetContainerId)) return;
    focusOpened.current = true;
    setView("containers");
    setSelectedId(targetContainerId);
  }, [targetContainerId, containerById, setView]);
  // Then its line is scrolled into view once it has rendered.
  useEffect(() => {
    if (focusScrolled.current || !focusLineId || !targetContainerId || selectedId !== targetContainerId) return;
    const row = document.getElementById(`ctn-line-${focusLineId}`);
    if (!row) return;
    focusScrolled.current = true;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusLineId, targetContainerId, selectedId, lines.rows]);
  // A waiting line opens the waiting list, which marks and scrolls to it.
  const lineFocusView = lineFocus?.view ?? "";
  useEffect(() => {
    if (waitingOpened.current || lineFocusView !== "waiting") return;
    waitingOpened.current = true;
    setSelectedId("");
    setView("waiting");
  }, [lineFocusView, setView]);

  // A container deleted or lost from the list closes its detail view.
  useEffect(() => {
    if (selectedId && !containers.loading && !containerById.has(selectedId)) {
      setSelectedId("");
    }
  }, [selectedId, containers.loading, containerById]);

  const loadingContainers = useMemo(
    () => containers.rows.filter((row) => containerIsOpen(row)),
    [containers.rows],
  );

  // Every VIN on a container that has not arrived — the same index the
  // parking list and the ledger use for their cross-links. Here it marks a
  // parked car as already taken before it can be picked.
  const vinPlacements = useMemo(
    () => buildVinPlacementIndex(lines.rows, containers.rows),
    [lines.rows, containers.rows],
  );
  // The cars in the lot right now, as the line form offers them. Built from
  // the parkedCars rows the VIN prefill already subscribes to — one list per
  // panel, not one per modal.
  const parkedPicks = useMemo(
    () => parkedCarsInLot(parkedCars.rows).map((row) => parkedCarPick(row, vinPlacements)),
    [parkedCars.rows, vinPlacements],
  );
  const visibleParkedPicks = useMemo(
    () => filterParkedCarPicks(parkedPicks, parkedFilter),
    [parkedPicks, parkedFilter],
  );

  const knownCustomers = useMemo(
    () =>
      lotCustomerSources(
        lotCustomers.rows.map((row) => lotCustomerFromRow(row)),
        staff.rows.map((row) => lotCustomerFromStaffRow(row)).filter((c): c is LotCustomer => c !== null),
      ),
    [lotCustomers.rows, staff.rows],
  );
  const customerMatches = useMemo(() => {
    if (!customerMenuOpen || customerPick) return [];
    const typed = lineDraft.customerName.trim();
    if (typed.length < 2) return knownCustomers.slice(0, 6);
    return matchLotCustomers(knownCustomers, typed);
  }, [knownCustomers, lineDraft.customerName, customerMenuOpen, customerPick]);

  function closeModal() {
    setModal("");
    setDraftError("");
    setConflictId("");
    setEditingContainerId("");
    setEditingLineId("");
    setMoveLineId("");
    setMoveTargetId("");
    setContactsLineId("");
    setPickupContainerId("");
    setPickupTouched(false);
    setShipContainerId("");
    setLabelsContainerId("");
    setLabelsLineId("");
  }

  function failInModal(error: unknown) {
    const failure = containerCallableFailure(error);
    setDraftError(failure.message);
    setConflictId(failure.conflictContainerId);
  }

  // -------------------------------------------------------------------------
  // The container.
  // -------------------------------------------------------------------------

  function openCreate() {
    // An air-only business starts on Air; "How it travels" stays in the form.
    setContainerDraft(airOnly ? {...emptyContainerDraft, shipMode: "air"} : emptyContainerDraft);
    setEditingContainerId("");
    setDraftError("");
    setModal("container");
  }

  function openEdit(row: FirestoreRow) {
    setContainerDraft(containerDraftFromRow(row));
    // A shipped one: its sailing day and mattresses stay correctable.
    const m = normalizeMattresses(row.mattresses);
    setShipDraft({ shippedOn: sailedDayKeyOf(row), king: String(m.king), queen: String(m.queen) });
    setEditingContainerId(String(row.id));
    setDraftError("");
    setModal("container");
  }

  function pickDestination(id: string) {
    const option = destinationOptions.all.find((o) => o.id === id);
    setContainerDraft((d) => ({
      ...d,
      destinationCountryId: id,
      destinationCountryName: option ? option.name : id ? d.destinationCountryName : "",
    }));
  }

  async function saveContainer() {
    const errors = validateContainerDraft(containerDraft);
    if (errors.length) {
      setDraftError(containerMessage(errors));
      return;
    }
    const payload = containerPayload(containerDraft);
    const editing = editingContainerId;
    const wasOpen = editing ? containerIsOpen(containerById.get(editing)) : true;
    const air = isAirContainer(containerDraft);
    const saved = editing ? (air ? "Shipment updated." : "Container updated.") : (air ? "Shipment started." : "Container started.");
    await runPanelAction(setBusy, setFlash, saved, async () => {
      if (editing) {
        // A shipped container only takes a note; sending its identity back
        // unchanged is harmless, but sending only what may change keeps the
        // audit line honest.
        // The shipping line stays choosable after sailing: that is when
        // carrier tracking needs it. A flight has none: its waybill and
        // airline are locked with the rest once it has departed.
        const shipped = wasOpen ? null : shipChangesFor(containerById.get(editing));
        if (shipped && "reason" in shipped) throw new Error(SHIP_MESSAGES[shipped.reason]);
        const fixed = shipped ? shipped.changes : {};
        const changes = wasOpen ? payload : air ? { notes: payload.notes, ...fixed } : { notes: payload.notes, carrierScac: payload.carrierScac, ...fixed };
        await httpsCallable(functions, "updateContainer")({ businessId, containerId: editing, changes });
      } else {
        const response = await httpsCallable(functions, "createContainer")({ businessId, ...payload });
        const data = (response.data ?? {}) as { containerId?: string };
        const id = text(data.containerId, "");
        if (id) setSelectedId(id);
      }
      closeModal();
    }, failInModal);
  }

  async function deleteContainer(row: FirestoreRow) {
    const refusal = containerDeleteRefusal(row, (linesByContainer.get(String(row.id)) ?? []).length);
    if (refusal) {
      setFlash(CONTAINER_MESSAGES[refusal]);
      return;
    }
    const ok = await confirmImportantAction(
      `Delete ${containerTitle(row)}? It has nothing on it, so nothing else changes.`,
      `Supprimer ${containerTitle(row)} ? Il est vide, rien d’autre ne change.`,
    );
    if (!ok) return;
    await runPanelAction(setBusy, setFlash, isAirContainer(row) ? "Shipment deleted." : "Container deleted.", async () => {
      await httpsCallable(functions, "deleteContainer")({ businessId, containerId: String(row.id) });
      setSelectedId("");
    });
  }

  // Shipped by mistake (a test, a wrong tap): back to loading, so its
  // packages can go back to waiting. Nobody is messaged.
  async function undoShipped(row: FirestoreRow) {
    const refusal = containerUndoShipRefusal(row, linesByContainer.get(String(row.id)) ?? []);
    if (refusal) {
      setFlash(CONTAINER_MESSAGES[refusal]);
      return;
    }
    const title = containerTitle(row);
    const ok = await confirmImportantAction(
      `Put ${title} back to loading? Use this only when it was marked shipped by mistake. Customers who were already told on WhatsApp are not told again.`,
      `Remettre ${title} en chargement ? À utiliser seulement s’il a été marqué expédié par erreur. Les clients déjà prévenus sur WhatsApp ne sont pas prévenus à nouveau.`,
    );
    if (!ok) return;
    await runPanelAction(setBusy, setFlash, "Back to loading.", async () => {
      await httpsCallable(functions, "undoContainerShipped")({ businessId, containerId: String(row.id) });
    });
  }

  async function advance(row: FirestoreRow) {
    const next = nextContainerStatus(row);
    if (!next) return;
    const refusal = containerTransitionRefusal(row, next, (linesByContainer.get(String(row.id)) ?? []).length);
    if (refusal) {
      setFlash(CONTAINER_MESSAGES[refusal]);
      return;
    }
    // A destination with no pickup place: ask for it first, so the message
    // customers are about to get says where to collect and whom to call.
    const pickupDestination = next === "arrived" ? pickupAskFor(row, destinations.rows) : null;
    if (pickupDestination) {
      setPickupDraft(destinationPickupDraft(pickupDestination));
      setPickupTouched(false);
      setDraftError("");
      setPickupContainerId(String(row.id));
      setModal("pickup");
      return;
    }
    // Shipping asks the day it sailed and, for a box, the mattresses packed
    // around the cars (docs/CONTAINER_SHIP_DAY.md).
    if (next === "shipped") {
      setShipDraft({ shippedOn: shipTodayKey(), king: "0", queen: "0" });
      setDraftError("");
      setShipContainerId(String(row.id));
      setModal("ship");
      return;
    }
    const title = containerTitle(row);
    const air = isAirContainer(row);
    const ok = await confirmImportantAction(
      `Mark ${title} ready for pickup? Customers are told on WhatsApp where to collect, and the ${air ? "shipment" : "container"} closes.`,
      `Marquer ${title} prêt à récupérer ? Les clients sont prévenus sur WhatsApp de l’endroit où récupérer, et ${air ? "l’envoi" : "le conteneur"} est clôturé.`,
    );
    if (!ok) return;
    await runPanelAction(setBusy, setFlash, "Marked ready for pickup.", async () => {
      await httpsCallable(functions, "setContainerStatus")({ businessId, containerId: String(row.id), status: next });
    });
  }

  // The answers to "mark shipped": the day and the mattresses go with the
  // status change, checked here as the server will.
  async function markShipped() {
    const row = shipContainerId ? containerById.get(shipContainerId) : undefined;
    if (!row) return;
    const checked = shipRequest(
      { shippedOn: shipDraft.shippedOn, mattresses: { king: shipDraft.king, queen: shipDraft.queen } },
      { todayKey: shipTodayKey(), air: isAirContainer(row) },
    );
    if (!checked.ok) {
      setDraftError(SHIP_MESSAGES[checked.reason]);
      return;
    }
    setDraftError("");
    await runPanelAction(setBusy, setFlash, "Marked as shipped.", async () => {
      await httpsCallable(functions, "setContainerStatus")({
        businessId,
        containerId: String(row.id),
        status: "shipped",
        shippedOn: checked.dayKey,
        mattresses: checked.mattresses,
      });
      closeModal();
    }, failInModal);
  }

  // A shipped container's corrections: only what changed is sent.
  function shipChangesFor(row: FirestoreRow | undefined): { changes: Record<string, unknown> } | { reason: ShipRefusal } {
    if (!row) return { changes: {} };
    const checked = shipRequest(
      { shippedOn: shipDraft.shippedOn, mattresses: { king: shipDraft.king, queen: shipDraft.queen } },
      { todayKey: shipTodayKey(), air: isAirContainer(row) },
    );
    if (!checked.ok) return { reason: checked.reason };
    const changes: Record<string, unknown> = {};
    if (checked.dayKey !== sailedDayKeyOf(row)) changes.shippedOn = checked.dayKey;
    const before = normalizeMattresses(row.mattresses);
    if (!isAirContainer(row) && (before.king !== checked.mattresses.king || before.queen !== checked.mattresses.queen)) {
      changes.mattresses = checked.mattresses;
    }
    return { changes };
  }

  // The answer to the pickup question: save the place (unless skipped),
  // then mark the container ready. The message is queued by the status
  // change and reads the destination when it is sent, so the place saved
  // here is the one customers get.
  async function markReadyForPickup(savePlace: boolean) {
    const row = pickupContainer;
    if (!row) return;
    if (savePlace) {
      setPickupTouched(true);
      if (Object.keys(pickupAskErrors(pickupDraft)).length > 0) return;
    }
    setDraftError("");
    await runPanelAction(setBusy, setFlash, "Marked ready for pickup.", async () => {
      if (savePlace) {
        await httpsCallable(functions, "setDestinationPickup")({
          businessId,
          countryId: text(row.destinationCountryId, ""),
          ...destinationPickupPayload(pickupDraft),
        });
      }
      await httpsCallable(functions, "setContainerStatus")({ businessId, containerId: String(row.id), status: "arrived" });
      closeModal();
    }, failInModal);
  }

  async function openLoadingList(row: FirestoreRow) {
    setDocumentLink("");
    // Opened inside the click, before the await, so a popup blocker lets it
    // through; it is pointed at the list once the server answers.
    const tab = openPendingTab(window);
    await runPanelAction(setBusy, setFlash, "", async () => {
      const response = await httpsCallable(functions, "getContainerDocumentUrl")({ businessId, containerId: String(row.id) });
      const data = (response.data ?? {}) as { url?: string };
      const url = text(data.url, "");
      if (!url) throw new Error("The loading list is not ready yet. Try again in a moment.");
      // Blocked even so: leave the link on screen rather than a button that did nothing.
      if (!sendPendingTab(tab, url)) setDocumentLink(url);
    }, () => closePendingTab(tab));
  }

  // The customs list (docs/AIR_PACKAGES.md §4.9): one table per container
  // with each package's contents, serials, weight and declared value. Money
  // is on it, so the server asks for the containers permission - the one
  // that opens this panel.
  async function openCustomsList(row: FirestoreRow) {
    setDocumentLink("");
    const tab = openPendingTab(window);
    await runPanelAction(setBusy, setFlash, "", async () => {
      const response = await httpsCallable(functions, "getContainerDocumentUrl")({ businessId, containerId: String(row.id), view: "customs" });
      const data = (response.data ?? {}) as { url?: string };
      const url = text(data.url, "");
      if (!url) throw new Error("The customs list is not ready yet. Try again in a moment.");
      if (!sendPendingTab(tab, url)) setDocumentLink(url);
    }, () => closePendingTab(tab));
  }

  // Labels print in every state: a torn label needs replacing most once the
  // box has sailed. `line` scopes the sheet to that line's packages.
  function openLabels(containerId: string, line?: Row) {
    if (!containerId) return;
    setLabelsContainerId(containerId);
    setLabelsLineId(line ? String(line.id) : "");
    setDraftError("");
    setConflictId("");
    setModal("labels");
  }

  async function openHistory(containerId: string) {
    setHistoryRows([]);
    setHistoryLoading(true);
    setModal("history");
    try {
      // Filter by businessId too: the security rule authorizes by business,
      // and Firestore rejects a query it can't prove stays inside that scope.
      const snap = await getDocs(query(
        collection(db, "lotLedgerAudit"),
        where("businessId", "==", businessId),
        where("entityId", "==", containerId),
        orderBy("at", "desc"),
        limit(50),
      ));
      setHistoryRows(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FirestoreRow)));
    } catch {
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  // -------------------------------------------------------------------------
  // Lines.
  // -------------------------------------------------------------------------

  function openAddLine() {
    setLineDraft(emptyContainerLineDraft);
    setLineProof(emptyProofDraft());
    setLineTried(false);
    setEditingLineId("");
    setAddedThisSitting([]);
    setVinHint("");
    lastVinRef.current = "";
    setParkedFilter("");
    setCustomerPick(null);
    setCustomerMenuOpen(false);
    setDraftError("");
    setConflictId("");
    setModal("line");
  }

  // The add-line form, pre-filled with a line already on the list. Only
  // while the container loads: after that the list is the record of what
  // went, and only the contacts change (Edit contacts).
  function openEditLine(row: FirestoreRow) {
    const draft = containerLineDraftFromRow(row, priceMode);
    setLineDraft(draft);
    setLineProof(proofDraftFromLine(row));
    setEditingLineId(String(row.id));
    setLineTried(false);
    setAddedThisSitting([]);
    setVinHint("");
    // The VIN is the line's own, so the decoder must not fire on render.
    lastVinRef.current = draft.vinNumber;
    setParkedFilter("");
    setCustomerPick(null);
    setCustomerMenuOpen(false);
    setDraftError("");
    setConflictId("");
    setModal("line");
  }

  // Changing what the line is starts the car over: the in-the-lot question
  // is asked again and nothing filled for a car survives into barrels.
  function setLineKind(kind: ContainerLineDraft["kind"]) {
    setVinHint("");
    lastVinRef.current = "";
    setConflictId("");
    setParkedFilter("");
    setLineDraft((d) => ({
      ...d,
      kind,
      inLot: "",
      parkedCarId: "",
      vinNumber: "",
      carMake: "",
      carModel: "",
      carYear: "",
      pieces: d.pieces.length ? d.pieces : [newPieceDraft()],
    }));
  }

  // "Is this car parked in your lot?" — the first thing the car form asks.
  // Either answer clears whatever the other answer had filled: a picked car
  // must not leak its VIN into the typed flow, and a typed VIN must not sit
  // behind the pick list. The owner a pick filled goes with it.
  function answerInLot(inLot: ContainerLineInLot) {
    setVinHint("");
    lastVinRef.current = "";
    setConflictId("");
    setParkedFilter("");
    setCustomerPick(null);
    setCustomerMenuOpen(false);
    setLineDraft((d) => ({
      ...d,
      inLot,
      parkedCarId: "",
      vinNumber: "",
      carMake: "",
      carModel: "",
      carYear: "",
      customerName: d.parkedCarId ? "" : d.customerName,
      customerPhone: d.parkedCarId ? "" : d.customerPhone,
    }));
  }

  function pickParkedCar(pick: ParkedCarPick) {
    if (pick.takenBy) return;
    setCustomerPick(null);
    setCustomerMenuOpen(false);
    setConflictId("");
    // The VIN is known, so the decoder must not fire when the field renders.
    lastVinRef.current = pick.vin;
    setLineDraft((d) => lineDraftFromParkedCar(d, pick));
    setVinHint(recordHint(pick.car === "Car" ? "" : pick.car, pick.owner));
  }

  function pickCustomer(c: LotCustomer) {
    setCustomerPick(c);
    setCustomerMenuOpen(false);
    setLineDraft((d) => ({
      ...d,
      customerName: c.name || d.customerName,
      customerPhone: c.phone || d.customerPhone,
    }));
  }

  // Typing a VIN pulls the car and customer from an existing record for this
  // business (a parked car or a past activity), so staff don't re-key what
  // the lot already knows. Everything prefilled stays editable.
  function applyVin(rawVin: string) {
    const clean = cleanVin(rawVin);
    setLineDraft((d) => ({ ...d, vinNumber: clean }));
    setConflictId("");
    if (clean.length < 6) {
      setVinHint("");
      lastVinRef.current = "";
      return;
    }
    const match = findVehicleRecordByVin(parkedCars.rows, clean);
    if (match) {
      lastVinRef.current = clean;
      fillFromRecord(match);
      return;
    }
    // Not a car in the lot now: a full VIN asks the lot's records (one
    // lookup each), then the decoder - once per distinct VIN.
    setVinHint("");
    if (clean.length === 17 && clean !== lastVinRef.current) {
      lastVinRef.current = clean;
      void lookupLineVin(clean);
    }
  }

  async function lookupLineVin(vin: string) {
    setVinHint(VIN_LOOKING_UP);
    const match = await findBusinessVehicleRecord(businessId, vin);
    if (lastVinRef.current !== vin) return;
    if (match) {
      fillFromRecord(match);
      return;
    }
    await decodeLineVin(vin);
  }

  function fillFromRecord(match: Record<string, unknown>) {
    setLineDraft((d) => ({
      ...d,
      carMake: text(match.carMake, d.carMake),
      carModel: text(match.carModel, d.carModel),
      carYear: text(match.carYear, d.carYear),
      customerName: d.customerName || text(match.customerName ?? match.ownerName, ""),
      customerPhone: d.customerPhone || text(match.customerPhone, ""),
    }));
    const car = [text(match.carYear, ""), text(match.carMake, ""), text(match.carModel, "")].filter(Boolean).join(" ");
    const who = text(match.customerName ?? match.ownerName, "");
    setVinHint(recordHint(car, who));
  }

  async function decodeLineVin(vin: string) {
    setVinHint(VIN_LOOKING_UP);
    try {
      const result = await decodeVinWithCatalog(vin);
      // Ignore a stale response if the field has since changed.
      if (lastVinRef.current !== vin) return;
      if (result.make) {
        setLineDraft((d) => ({
          ...d,
          carMake: result.make,
          carModel: result.model || d.carModel,
          carYear: result.year || d.carYear,
        }));
      }
      setVinHint(vinDecodeHint(result));
    } catch {
      if (lastVinRef.current === vin) setVinHint(VIN_SERVICE_UNREACHABLE);
    }
  }

  // `andAnother` keeps the form open after the save with the same kind of
  // cargo selected and the customer cleared, for the next customer's share.
  async function saveLine(andAnother = false) {
    if (!selected) return;
    const editing = editingLineId ? lines.rows.find((row) => String(row.id) === editingLineId) : undefined;
    // An edited line saved before the receiver's name was required is only
    // asked for it when its people change (the server's rule).
    const errors = validateContainerLineDraft(lineDraft, editing);
    if (errors.length) {
      setDraftError(containerMessage(errors));
      setLineTried(true);
      return;
    }
    // The proof fields, checked as the server will: a photo is required at
    // the counter when the business says so (a received request never is).
    // A line on a sea container has no proof section: nothing to check.
    const proofProblems = proofSectionShown(selected.shipMode) ? proofDraftProblems(lineProof, {
      photosRequired: proofSettings.photosRequired && text(editing?.source, "counter") === "counter",
    }) : [];
    if (proofProblems.length) {
      setDraftError(proofProblemText(proofProblems[0]));
      setLineTried(true);
      return;
    }
    // A line added onto a container goes the way the container goes (the
    // server sets its mode); only a flight's line sends the proof fields, so
    // an edit on a sea container keeps whatever is stored.
    const proof = proofPayloadFor(selected.shipMode, lineProof);
    const line = { ...containerLinePayload(lineDraft), ...proof };
    // The same refusal the server gives, without the round trip: the rows are
    // already here, so a car on another open container is caught as typed.
    // An edited line never conflicts with itself.
    if (line.kind === "car") {
      const sameVin = lines.rows.filter((row) =>
        cleanVin(row.vinNumber) === line.vinNumber && String(row.id) !== editingLineId);
      const conflict = editingLineId ? openContainerHoldingVin(sameVin) : openContainerHoldingVin(sameVin, selectedId);
      if (conflict) {
        setDraftError(CONTAINER_MESSAGES.vin_already_loaded);
        setConflictId(conflict);
        return;
      }
    }
    if (editingLineId) {
      if (!editing) {
        setDraftError(CONTAINER_MESSAGES.line_not_found);
        return;
      }
      await runPanelAction(setBusy, setFlash, "Line updated.", async () => {
        const request = updateContainerLineRequest(businessId, editing, lineDraft);
        await httpsCallable(functions, "updateContainerLine")({ ...request, line: { ...request.line, ...proof } });
        closeModal();
      }, failInModal);
      return;
    }
    await runPanelAction(setBusy, setFlash, andAnother ? "" : "Line added.", async () => {
      const added = await httpsCallable(functions, "addContainerLine")({ businessId, containerId: selectedId, line });
      setTextAsks((asks) => withTextAsk(asks, added.data, line));
      if (!andAnother) {
        closeModal();
        return;
      }
      // "1 barrel" / "2 barrels, 1 box": the list's own wording.
      const what = containerLineTitle(line, lang);
      const whose = line.ownerKind === "stock" ? "Business stock" : lineCustomerName(line);
      setAddedThisSitting((list) => [...list, `${what} — ${whose}${line.receiverName ? ` → ${line.receiverName}` : ""}`]);
      setCustomerPick(null);
      setCustomerMenuOpen(false);
      setDraftError("");
      setLineTried(false);
      // The next customer's share: the same kind of cargo, a fresh first piece.
      setLineDraft((d) => ({ ...emptyContainerLineDraft, kind: d.kind, ownerKind: d.ownerKind, pieces: [newPieceDraft(d.pieces[0]?.kind ?? "barrel")] }));
      // The next customer's package has its own photos and contents.
      setLineProof(emptyProofDraft());
    }, failInModal);
  }

  async function removeLine(row: FirestoreRow) {
    if (!selected) return;
    const ok = await confirmImportantAction(
      `Remove ${containerLineTitle(row, "en")} from ${containerTitle(selected)}?`,
      `Retirer ${containerLineTitle(row, "fr")} de ${containerTitle(selected)} ?`,
    );
    if (!ok) return;
    await runPanelAction(setBusy, setFlash, "Line removed.", async () => {
      await httpsCallable(functions, "removeContainerLine")({ businessId, containerId: selectedId, lineId: String(row.id) });
    });
  }

  // While the container loads, a package can leave it again ("Take off"):
  // back to the waiting list, same label, same code. Offered on every row of
  // a loading container, the ones put on before the loading lists included.
  async function sendBackToWaiting(row: FirestoreRow) {
    if (!selected) return;
    const ok = await confirmImportantAction(
      takeOffConfirmText(row, containerTitle(selected), "en"),
      takeOffConfirmText(row, containerTitle(selected), "fr"),
    );
    if (!ok) return;
    await runPanelAction(setBusy, setFlash, "Package sent back to waiting.", async () => {
      await httpsCallable(functions, "unassignContainerLine")({ businessId, lineId: String(row.id) });
    });
  }

  // "Still to load": put one waiting package, whole, on this container - the
  // same callable the "Add waiting packages" dialog uses.
  async function addWaitingPackage(row: FirestoreRow) {
    if (!selected) return;
    const id = String(row.id);
    setFlash("");
    setAddingLineId(id);
    const request = assignLinesRequest(businessId, selectedId, [id], {}, waiting.rows);
    await runPackageCall(setBusy, async () => {
      // A sender who reported a problem: the server warns and refuses until
      // staff confirm; the package is never refused for it (docs/AIR_PACKAGES.md §4.8).
      const done = await withProblemAcknowledgement(
        (acknowledgeProblems) => httpsCallable(functions, "assignContainerLines")(acknowledgeProblems ? { ...request, acknowledgeProblems: true } : request),
        async (lineIds) => {
          const codes = lineIds.map((lineId) => text(waiting.rows.find((w) => String(w.id) === lineId)?.trackingCode, lineId));
          const ok = await confirmImportantAction(loadAnywayText(codes, "en"), loadAnywayText(codes, "fr"));
          return ok;
        },
      );
      if (done) setFlash(assignedText(1, containerTitle(selected), lang));
    }, (failure) => setFlash(failure.message));
    setAddingLineId("");
  }

  // Contacts stay correctable in every state: a wrong number matters most
  // once the box has sailed.
  function openContacts(row: FirestoreRow) {
    setContactsLineId(String(row.id));
    setContactsDraft(containerLineContactsDraftFromRow(row));
    setDraftError("");
    setConflictId("");
    setModal("contacts");
  }

  async function saveContacts() {
    const line = contactsLineId ? lines.rows.find((row) => String(row.id) === contactsLineId) : undefined;
    if (!line) return;
    const errors = validateContainerLineContactsDraft(contactsDraft, line);
    if (errors.length) {
      setDraftError(containerMessage(errors));
      return;
    }
    await runPanelAction(setBusy, setFlash, "Contacts updated.", async () => {
      await httpsCallable(functions, "updateContainerLineContacts")(updateContainerLineContactsRequest(businessId, line, contactsDraft));
      closeModal();
    }, failInModal);
  }

  function openMove(row: FirestoreRow) {
    setMoveLineId(String(row.id));
    setMoveTargetId("");
    setDraftError("");
    setModal("move");
  }

  async function moveLine() {
    if (!moveTargetId) {
      setDraftError(CONTAINER_MESSAGES.move_target_not_loading);
      return;
    }
    await runPanelAction(setBusy, setFlash, "Line moved.", async () => {
      await httpsCallable(functions, "moveContainerLine")({ businessId, lineId: moveLineId, toContainerId: moveTargetId });
      closeModal();
    }, failInModal);
  }

  // A car's fields wait behind the in-the-lot question: "no" shows the VIN
  // flow, "yes" shows them once a car is picked. Barrels and other cargo have
  // no such step.
  const carFieldsVisible = lineDraft.inLot === "no" || Boolean(lineDraft.parkedCarId);
  const ownerVisible = lineDraft.kind !== "car" || carFieldsVisible;
  const moveTargets = loadingContainers.filter((row) => String(row.id) !== selectedId);
  const movingLine = moveLineId ? selectedLines.find((row) => String(row.id) === moveLineId) : undefined;
  const editingLineRow = editingLineId ? lines.rows.find((row) => String(row.id) === editingLineId) : undefined;
  const draftAir = containerDraft.shipMode === "air";
  const contactsLine = contactsLineId ? lines.rows.find((row) => String(row.id) === contactsLineId) : undefined;
  const contactsLineContainer = contactsLine ? containerById.get(text(contactsLine.containerId, "")) : undefined;
  const labelsContainer = labelsContainerId ? containerById.get(labelsContainerId) : undefined;
  const pickupContainer = pickupContainerId ? containerById.get(pickupContainerId) : undefined;
  const shipContainer = shipContainerId ? containerById.get(shipContainerId) : undefined;
  const shipPartlyScanned = shipContainerId ? partlyScannedLines(linesByContainer.get(shipContainerId) ?? NO_ROWS) : NO_ROWS;
  const stayedLine = stayedAsk ? lines.rows.find((row) => String(row.id) === stayedAsk.lineId) : undefined;
  const stayedContainer = stayedAsk ? containerById.get(stayedAsk.containerId) : undefined;
  const shipTodayValue = shipTodayKey();
  const shipEarliestValue = shipEarliestKey(shipTodayValue);
  const selectedMattresses = selected && !selectedAir ? mattressSummaryText(selected.mattresses) : "";
  const pickupErrors = pickupTouched ? pickupAskErrors(pickupDraft) : {};
  const labelsLine = labelsLineId ? lines.rows.find((row) => String(row.id) === labelsLineId) : undefined;
  const conflictContainer = conflictId ? containerById.get(conflictId) : undefined;

  function jumpToConflict() {
    if (!conflictId) return;
    closeModal();
    setSearch("");
    setSelectedId(conflictId);
  }

  // -------------------------------------------------------------------------
  // Render.
  // -------------------------------------------------------------------------

  const loading = containers.loading || lines.loading;
  const loadError = containers.error || lines.error;

  // The two lists the panel offers, with how many each holds.
  const viewTabs = embedded ? null : (
    <div className="service-segments" role="tablist" aria-label="Container lists">
      {([["containers", copy.listTitle, containers.rows.length], ["waiting", copy.waitingTitle, waiting.rows.length], ["requests", "Requests", openRequestCount]] as [ListView, string, number][]).map(([id, label, count]) => (
        <span
          key={id}
          role="button"
          tabIndex={0}
          className={`segment ${view === id ? "active" : ""}`}
          aria-pressed={view === id}
          onClick={() => setView(id)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setView(id); } }}
        >
          {label}<b>{count}</b>
        </span>
      ))}
    </div>
  );

  return (
    <div className="ctn-panel">
      <TextConsentAsk asks={textAsks} businessId={businessId} onChange={setTextAsks} onFlash={setFlash} />
      {flash && (
        <div className="lst-form-error" role="status" style={{ background: "var(--mist)", color: "var(--brand-strong)" }}>
          {flash} <button className="ghost-button" type="button" onClick={() => setFlash("")}>Dismiss</button>
        </div>
      )}
      {documentLink && (
        <div className="lst-form-error" role="status" style={{ background: "var(--mist)", color: "var(--brand-strong)" }}>
          <a href={documentLink} target="_blank" rel="noopener noreferrer">Open the loading list</a>
        </div>
      )}
      {loadError && <div className="lst-form-error" role="alert">{loadError}</div>}

      {selected ? (
        <article className="panel">
          <div className="panel-header">
            <div>
              <button className="ghost-button" type="button" onClick={() => setSelectedId("")}><ArrowLeft size={14} /> {selectedAir ? "All shipments" : "All containers"}</button>
            </div>
            <span className="panel-action"><StatusBadge status={selectedStatus} /></span>
          </div>
          <div className="ctn-detail">
            <div className="ctn-detail-head">
              <div>
                <h2 data-no-translate>{containerTitle(selected)}</h2>
                {(text(selected.containerNumber, "") || text(selected.airWaybill, "")) && text(selected.label, "") && <p className="panel-lede" data-no-translate>{text(selected.label, "")}</p>}
                {selectedAir && <p className="panel-lede prf-air"><Plane size={12} aria-hidden="true" /> <span>By air</span>{text(selected.airline, "") && <span data-no-translate> · {text(selected.airline, "")}</span>}</p>}
              </div>
              <div className="ctn-detail-actions">
                <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => openEdit(selected)}>
                  <Pencil size={14} /> Edit
                </button>
                <button className="lst-btn ghost" type="button" disabled={busy} aria-busy={busy} onClick={() => void openLoadingList(selected)}>
                  {busy ? <RefreshCw className="spin" size={14} /> : <Printer size={14} />} Loading list
                </button>
                <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => openLabels(selectedId)}>
                  <Tag size={14} /> Print labels
                </button>
                <button className="lst-btn ghost" type="button" disabled={busy} aria-busy={busy} onClick={() => void openCustomsList(selected)}>
                  <FileText size={14} /> Customs list
                </button>
                <button className="lst-btn ghost" type="button" onClick={() => void openHistory(selectedId)}><History size={14} /> History</button>
                {selectedStatus === "loading" && (
                  <button className="lst-btn" type="button" disabled={busy} onClick={() => void advance(selected)}><Ship size={14} /> Mark shipped</button>
                )}
                {selectedStatus === "shipped" && (
                  <button className="lst-btn" type="button" disabled={busy} onClick={() => void advance(selected)}><Container size={14} /> Mark ready for pickup</button>
                )}
                {canUndoShipped && !selectedOpen && (
                  <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => void undoShipped(selected)}><Undo2 size={14} /> Undo shipped</button>
                )}
                {selectedOpen && selectedLines.length === 0 && (
                  <button className="lst-btn ghost danger" type="button" disabled={busy} onClick={() => void deleteContainer(selected)}><Trash2 size={14} /> Delete</button>
                )}
              </div>
            </div>
            <div className="pur-info ctn-info">
              {selectedAir ? (
                <div><span>Air waybill</span><b data-no-translate>{text(selected.airWaybill, "—")}</b></div>
              ) : (
                <div><span>Container number</span><b data-no-translate>{text(selected.containerNumber, "—")}</b></div>
              )}
              <div><span>Booking / BL reference</span><b data-no-translate>{text(selected.bookingReference, "—")}</b></div>
              <div><span>Destination</span><b>{destinationLabel(selected) || "—"}</b></div>
              {selectedAir ? (
                <div><span>Airline</span>{text(selected.airline, "") ? <b data-no-translate>{text(selected.airline, "")}</b> : <b>Not given</b>}</div>
              ) : (
                <div><span>Shipping line</span>{oceanCarrierLabel(selected.carrierScac) ? <b data-no-translate>{oceanCarrierLabel(selected.carrierScac)}</b> : <b>Not chosen yet</b>}</div>
              )}
              <div><span>Started</span><b>{formatDate(selected.createdAt) || "—"}</b></div>
              {selectedStatus === "loading" && plannedDepartureText(selected.plannedDepartureDate, lang) && (
                <div><span>Planned departure</span><b data-no-translate>{plannedDepartureText(selected.plannedDepartureDate, lang)}</b></div>
              )}
              {Boolean(selected.sailedAt) && <div><span>{selectedAir ? "Departed" : "Sailed"}</span><b>{formatDate(selected.sailedAt)}</b></div>}
              {Boolean(selected.arrivedAt) && <div><span>Ready for pickup</span><b>{formatDate(selected.arrivedAt)}</b></div>}
              {selectedCounts && (
                <div><span>On board</span><b>{selectedCounts.carCount} · {selectedCounts.barrelCount} · {selectedCounts.otherCount}</b><small>cars · barrels · other</small></div>
              )}
              {selectedMattresses && (
                <div><span>Mattresses</span><b data-no-translate>{selectedMattresses}</b><small>Packing around the cars</small></div>
              )}
              {selectedDelivery && showsDeliveryProgress(selected, selectedDelivery) && (
                <div><span>Delivered</span><b data-no-translate>{deliveredOfText(selectedDelivery, lang)}</b></div>
              )}
            </div>
            {containerCarrierNeedsChoice(selected) && (
              <p className="ctn-carrier-notice" role="status">
                Tracking couldn&apos;t find the shipping line — choose it to start tracking.{" "}
                <button type="button" disabled={busy} onClick={() => openEdit(selected)}>Choose shipping line</button>
              </p>
            )}
            {text(selected.notes, "") && <p className="ctn-notes" data-no-translate>{text(selected.notes, "")}</p>}
          </div>

          <div className="panel-header">
            <div><h3>Lines</h3><span className="panel-count">{selectedLines.length}</span></div>
            {selectedOpen && (
              <span className="panel-action">
                <button className="lst-btn ghost" type="button" disabled={busy || waiting.rows.length === 0} onClick={() => setModal("assign")}><Plus size={16} /> Add waiting packages</button>
                <button className="lst-add" type="button" disabled={busy} onClick={openAddLine}><Plus size={16} /> Add line</button>
              </span>
            )}
          </div>
          {still && still.hasDestination && (
            <p className="ctn-still-line" role="status" data-no-translate>{stillWaitingText(still.total, destinationLabel(selected), lang)}</p>
          )}
          {selectedLines.length > 0 && (
            <div className="ctn-load-tools">
              <div className="service-segments" role="group" aria-label="Filter packages">
                {loadChips.map((chip) => (
                  <span
                    key={chip.id}
                    role="button"
                    tabIndex={0}
                    className={`segment ${activeFilter === chip.id ? "active" : ""}`}
                    aria-pressed={activeFilter === chip.id}
                    data-no-translate
                    onClick={() => setLoadFilter(chip.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLoadFilter(chip.id); } }}
                  >
                    {filterLabel(chip.id, lang)}
                  </span>
                ))}
              </div>
              <input type="search" placeholder="Search code, name or phone" value={loadSearch} onChange={(e) => setLoadSearch(e.target.value)} aria-label="Search code, name or phone" />
            </div>
          )}
          {selectedLines.length === 0 ? (
            <EmptyState text={selectedOpen ? "Nothing loaded yet. Add the first line." : selectedAir ? "This shipment has no lines." : "This container has no lines."} />
          ) : loadView.count === 0 ? (
            <EmptyState text={activeFilter === "unscanned" && loadSearch.trim().length < 2 ? "Every package has been scanned." : "Nothing matches that search."} />
          ) : (
            <div className="mini-table">
              <div className="ctn-table">
                <div className="mini-table-head"><span>Cargo</span><span>Whose</span>{selectedStatus === "arrived" ? <span>Delivery</span> : <span>Added</span>}<span aria-hidden="true"></span></div>
                {/* The mattresses packed around the cars come first, then the
                    cars (docs/CONTAINER_SHIP_DAY.md). */}
                {selectedMattresses && activeFilter === "all" && loadSearch.trim().length < 2 && MATTRESS_SIZES.filter((size) => normalizeMattresses(selected.mattresses)[size] > 0).map((size) => (
                  <div className="mini-table-row ctn-packing-row" key={`mattress-${size}`}>
                    <span><strong>{MATTRESS_LABELS[size]}</strong><small data-no-translate>× {normalizeMattresses(selected.mattresses)[size]}</small></span>
                    <span><strong>Packing</strong><small>Around the cars</small></span>
                    <span></span>
                    <span aria-hidden="true"></span>
                  </div>
                ))}
                {loadView.groups.map((section) => (
                <Fragment key={section.key}>
                {section.group && (
                  <div className="ctn-group-head" data-no-translate>
                    {groupHeaderText(section.group.name, section.group.packages, section.group.scanned, section.group.pieces, lang)}
                  </div>
                )}
                {section.lines.map((row) => {
                  const vin = cleanVin(row.vinNumber);
                  const title = containerLineTitle(row, lang);
                  const stock = containerLineIsStock(row);
                  const by = staffName(text(row.addedByStaffId, ""));
                  // Ready for pickup: each package is handed over, or not yet.
                  const stage = selectedStatus === "arrived" || row.deliveredAt ? deliveryStage(row, selected) : "";
                  return (
                    <div
                      className={`mini-table-row${focusLineId && String(row.id) === focusLineId ? " ctn-line-focus" : ""}`}
                      id={`ctn-line-${String(row.id)}`}
                      key={String(row.id)}
                    >
                      <span><strong data-no-translate={containerLineTitleIsCopy(row) ? undefined : true}>{title}</strong>{vin && vin !== title && <small data-no-translate>{vin}</small>}{vin && <CopyValue value={vin} label="Copy VIN" />}<LineTrackingCode code={text(row.trackingCode, "")} /><PackageSize line={row} /><PackageMoney line={row} group={groupForLine(lineGroups, row)} lang={lang} />
                        {stayedNoteText(row, lang) && <small data-no-translate>{stayedNoteText(row, lang)}</small>}
                        {/* A loading container: every package can come off again, however it got on. Never on a shipped or arrived one. */}
                        {selectedOpen && (
                          <button className="lst-btn ghost ctn-takeoff" type="button" disabled={busy} onClick={() => void sendBackToWaiting(row)}>Take off</button>
                        )}
                        {/* Some boxes did not fit: loading or already shipped. */}
                        {canMarkStayed(row, selectedStatus) && (
                          <button className="lst-btn ghost ctn-takeoff" type="button" disabled={busy} onClick={() => setStayedAsk({ lineId: String(row.id), containerId: selectedId })}>Boxes stayed</button>
                        )}
                      </span>
                      <span>
                        {/* No sender of its own: the receiver is the customer. */}
                        {stock ? <strong>Business stock</strong> : <strong data-no-translate>{lineCustomerName(row)}</strong>}
                        {!stock && <small data-no-translate>{lineCustomerIsReceiver(row) ? joinPhones(row.receiverPhone, row.receiverPhone2) : joinPhones(row.customerPhone, row.customerPhone2)}</small>}
                        {!stock && !lineCustomerIsReceiver(row) && <RecordPhoneFlags row={row} field="customerPhone" />}
                        {text(row.receiverName, "") && !lineCustomerIsReceiver(row) && <small data-no-translate>→ {text(row.receiverName, "")}{joinPhones(row.receiverPhone, row.receiverPhone2) ? ` · ${joinPhones(row.receiverPhone, row.receiverPhone2)}` : ""}</small>}
                        <RecordPhoneFlags row={row} field="receiverPhone" />
                        <LineWhatsApp line={row} />
                        <ProofTicks line={row} />
                        <SenderProblemBanner line={row} compact />
                        <MessageCustomerButton row={row} />
                      </span>
                      {stage === "delivered" ? (
                        <span><LineDeliveredChip line={row} /></span>
                      ) : stage === "ready" ? (
                        <span>
                          <button className="lst-btn ghost ctn-deliver-btn" type="button" disabled={busy} onClick={() => setDeliverLineId(String(row.id))}>
                            <PackageCheck size={14} /> Mark delivered
                          </button>
                        </span>
                      ) : (
                        <span>
                          {activeFilter === "recent" && selectedOpen ? (
                            <>
                              {/* When it went on, by whom and how; a line put on before this was recorded is "added earlier". */}
                              <strong data-no-translate>{lineAddedMs(row) ? formatDateTime(row.containerAssignedAt) : addedHowText("", lang)}</strong>
                              {lineAddedMs(row) > 0 && (
                                <small data-no-translate>{[addedHowText(lineAddedVia(row), lang), staffName(lineAddedBy(row))].filter(Boolean).join(" · ")}</small>
                              )}
                            </>
                          ) : (
                            <>
                              <strong>{formatDate(row.createdAt)}</strong>
                              {by && <small data-no-translate>{by}</small>}
                            </>
                          )}
                          {selectedStatus === "loading" && (
                            <small data-no-translate>{scanProgressText(lineScannedPieces(row), linePieceTotal(row), lang)}</small>
                          )}
                        </span>
                      )}
                      <span className="ctn-row-actions">
                        {stage === "delivered" && (
                          <UndoDeliveryButton businessId={businessId} line={row} onDone={setFlash} variant="icon" />
                        )}
                        <button className="ghost-button" type="button" disabled={busy} onClick={() => openLabels(selectedId, row)} title="Print labels" aria-label="Print labels"><Tag size={14} /></button>
                        <button className="ghost-button" type="button" disabled={busy} onClick={() => openContacts(row)} title="Edit contacts" aria-label="Edit contacts"><Phone size={14} /></button>
                        {selectedOpen && (
                          <>
                            <button className="ghost-button" type="button" disabled={busy} onClick={() => openEditLine(row)} title="Edit line" aria-label="Edit line"><Pencil size={14} /></button>
                            <button className="ghost-button" type="button" disabled={busy} onClick={() => openMove(row)} title="Move to another container"><ArrowRightLeft size={14} /></button>
                            <button className="ghost-button" type="button" disabled={busy} onClick={() => void removeLine(row)} title="Remove line"><X size={14} /></button>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
                </Fragment>
                ))}
              </div>
            </div>
          )}
          {still && (
            <section className="ctn-still" aria-label="Still to load">
              <div className="panel-header">
                <div><h3>Still to load</h3><span className="panel-count">{still.total}</span></div>
              </div>
              <p className="panel-lede">
                {selectedAir
                  ? "Packages waiting for this shipment's destination. Add puts the whole package on the shipment."
                  : "Packages waiting for this container's destination. Add puts the whole package on the container."}
              </p>
              {!still.hasDestination ? (
                <EmptyState
                  text={selectedAir
                    ? "Set this shipment's destination to see what's still waiting."
                    : "Set this container's destination to see what's still waiting."}
                />
              ) : still.total === 0 ? (
                <EmptyState text="Nothing is waiting for this destination." />
              ) : (
                still.groups.map((group) => (
                  <div className="ctn-still-group" key={group.key}>
                    <div className="ctn-group-head" data-no-translate>{stillGroupHeaderText(group.name, group.packages, lang)}</div>
                    {group.lines.map((row) => (
                      <div className="ctn-still-row" key={String(row.id)}>
                        <span>
                          <strong data-no-translate={containerLineTitleIsCopy(row) ? undefined : true}>{containerLineTitle(row, lang)}</strong>
                          <LineTrackingCode code={text((row as Row).trackingCode, "")} />
                        </span>
                        <button className="lst-btn ghost" type="button" disabled={busy} aria-busy={addingLineId === String(row.id)} onClick={() => void addWaitingPackage(row)}>
                          {addingLineId === String(row.id) ? <RefreshCw className="spin" size={14} /> : <Plus size={14} />} Add
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </section>
          )}
        </article>
      ) : view === "requests" ? (
        <PackageRequestsPanel
          businessId={businessId}
          business={business}
          rows={requests.rows}
          loading={requests.loading}
          error={requests.error}
          tabs={viewTabs}
          officeLocations={officeLocations.rows}
          onFlash={setFlash}
          enabled={enabled}
          focusId={focusRequestId}
          canRefund={canRefundPayNow}
          closedRows={askClosed.rows}
          stats={askStats}
          noteLang={lang}
          onSeeWaiting={() => { setSelectedId(""); setView("waiting"); }}
          timeZone={text((business as Row | null)?.packageRequestSettings && ((business as Row).packageRequestSettings as Row).timeZone, "") || undefined}
        />
      ) : view === "waiting" ? (
        <WaitingPackagesPanel
          expected={
            <ExpectedRequestsSection
              businessId={businessId}
              rows={requests.rows}
              staffOptions={staffOptions}
              onFlash={setFlash}
              enabled={enabled}
              priceMode={priceMode}
              shipsByAir={shipsByAir}
              canRefund={canRefundPayNow}
              timeZone={text((business as Row | null)?.packageRequestSettings && ((business as Row).packageRequestSettings as Row).timeZone, "") || undefined}
            />
          }
          businessId={businessId}
          rows={waiting.rows}
          loading={waiting.loading}
          error={waiting.error}
          tabs={viewTabs}
          destinationOptions={destinationOptions}
          defaultDestination={waitingDestination}
          destinationRows={destinations.rows}
          customerPhoneCountry={customerPhoneCountry}
          knownCustomers={knownCustomers}
          staffName={staffName}
          staffOptions={staffOptions}
          groups={lineGroups}
          proofSettings={proofSettings}
          priceMode={priceMode}
          shipsByAir={shipsByAir}
          onFlash={setFlash}
          enabled={enabled}
          airOnly={airOnly}
          focusLineId={lineFocusView === "waiting" ? focusLineId : ""}
        />
      ) : (
        <article className="panel">
          <div className="panel-header">
            <div><Container size={18} /><h2>{copy.listTitle}</h2><span className="panel-count">{visibleContainers.length}</span></div>
            <span className="panel-action">
              <button className="lst-add" type="button" disabled={busy || !enabled} onClick={openCreate}><Plus size={16} /> {copy.newButton}</button>
            </span>
          </div>
          {viewTabs}
          <div className="panel-tools">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "" | ContainerStatus)} aria-label="Filter by state">
              <option value="">Every state</option>
              <option value="loading">Loading</option>
              <option value="shipped">Shipped</option>
              <option value="arrived">Ready for pickup</option>
            </select>
            <select value={destinationFilter} onChange={(e) => setDestinationFilter(e.target.value)} aria-label="Filter by destination">
              <option value="">Every destination</option>
              {destinationFilterOptions.map((option) => (<option key={option.id} value={option.id}>{option.label}</option>))}
            </select>
            <input type="search" placeholder="VIN, customer, phone" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search loaded cargo" />
          </div>
          <p className="panel-lede">{copy.listLede}</p>

          {searching ? (
            searchHits.length === 0 ? (
              <EmptyState text="Nothing loaded matches that search." />
            ) : (
              <div className="mini-table">
                <div className="ctn-table ctn-search-table">
                  <div className="mini-table-head"><span>Cargo</span><span>Whose</span><span>{copy.column}</span><span>State</span></div>
                  {searchHits.map((hit) => {
                    const vin = cleanVin(hit.line.vinNumber);
                    const title = containerLineTitle(hit.line, lang);
                    const stock = containerLineIsStock(hit.line);
                    const containerId = text(hit.container?.id, "");
                    // A container opens its detail; a waiting package opens the waiting list.
                    const open = () => {
                      if (containerId) setSelectedId(containerId);
                      else if (hit.waiting) { setSearch(""); setView("waiting"); }
                    };
                    return (
                      <div
                        className="mini-table-row ctn-clickable"
                        key={String(hit.line.id)}
                        role="button"
                        tabIndex={0}
                        onClick={open}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
                      >
                        <span><strong data-no-translate={containerLineTitleIsCopy(hit.line) ? undefined : true}>{title}</strong>{vin && vin !== title && <small data-no-translate>{vin}</small>}{vin && <CopyValue value={vin} label="Copy VIN" />}<LineTrackingCode code={text(hit.line.trackingCode, "")} /></span>
                        <span>
                          {stock ? <strong>Business stock</strong> : <strong data-no-translate>{lineCustomerName(hit.line)}</strong>}
                          {!stock && <small data-no-translate>{lineCustomerIsReceiver(hit.line) ? text(hit.line.receiverPhone, "") : text(hit.line.customerPhone, "")}</small>}
                          {!stock && !lineCustomerIsReceiver(hit.line) && <RecordPhoneFlags row={hit.line} field="customerPhone" />}
                          <RecordPhoneFlags row={hit.line} field="receiverPhone" />
                          <LineWhatsApp line={hit.line} />
                          <ProofTicks line={hit.line} />
                        </span>
                        <span>
                          {hit.container ? <strong data-no-translate>{containerTitle(hit.container)}</strong> : hit.waiting ? <strong>{copy.notLoaded}</strong> : <strong>—</strong>}
                          {hit.container && <small>{destinationLabel(hit.container)}</small>}
                          {hit.waiting && Boolean(text(hit.line.destinationCountryName, "")) && <small>{destinationLabel(hit.line)}</small>}
                        </span>
                        <span className="ctn-hit-state">
                          <span><StatusBadge status={hit.status} />{Boolean(hit.sailedAt) && <small>{formatDate(hit.sailedAt)}</small>}<LineDeliveredChip line={hit.line} /></span>
                          {containerId && (
                            <button
                              className="ghost-button"
                              type="button"
                              disabled={busy}
                              title="Print labels"
                              aria-label="Print labels"
                              // The row opens the container; this button must not.
                              onClick={(e) => { e.stopPropagation(); openLabels(containerId, hit.line); }}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <Tag size={14} />
                            </button>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : loading && containers.rows.length === 0 ? (
            <div className="empty-state"><RefreshCw className="spin" size={16} /> Loading…</div>
          ) : containers.rows.length === 0 ? (
            <EmptyState text={copy.listEmpty} />
          ) : visibleContainers.length === 0 ? (
            <EmptyState text={copy.listNoMatch} />
          ) : (
            <div className="mini-table">
              <div className="ctn-table ctn-list-table">
                <div className="mini-table-head"><span>{copy.column}</span><span>Destination</span><span>On board</span><span>State</span></div>
                {visibleContainers.map((row) => {
                  const status = containerStatus(row);
                  const rowLines = linesByContainer.get(String(row.id)) ?? [];
                  const counts = containerRowCounts(row, rowLines);
                  const delivery = containerDeliveryProgress(row, rowLines);
                  const number = text(row.containerNumber, "") || text(row.airWaybill, "");
                  const air = isAirContainer(row);
                  const id = String(row.id);
                  return (
                    <div
                      className="mini-table-row ctn-clickable"
                      key={id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedId(id); } }}
                    >
                      <span><strong data-no-translate>{containerTitle(row)}</strong>{number && <small data-no-translate>{text(row.label, "")}</small>}{air && <small className="prf-air"><Plane size={11} aria-hidden="true" /> <span>By air</span></small>}{status === "loading" && plannedDepartureText(row.plannedDepartureDate, lang) && <small data-no-translate>{plannedDepartureText(row.plannedDepartureDate, lang)}</small>}</span>
                      <span><strong>{destinationLabel(row) || "—"}</strong>{text(row.bookingReference, "") && <small data-no-translate>{text(row.bookingReference, "")}</small>}</span>
                      <span><strong>{counts.carCount} · {counts.barrelCount} · {counts.otherCount}</strong><small>cars · barrels · other</small></span>
                      <span>
                        <StatusBadge status={status} />
                        {status === "shipped" && Boolean(row.sailedAt) && <small>{formatDate(row.sailedAt)}</small>}
                        {status === "arrived" && Boolean(row.arrivedAt) && <small>{formatDate(row.arrivedAt)}</small>}
                        {showsDeliveryProgress(row, delivery) && <small data-no-translate>{deliveredOfText(delivery, lang)}</small>}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {!searching && (statusFilter === "" || statusFilter === "arrived") && (
            <LoadMoreButton
              hasMore={arrivedContainers.hasMore}
              loading={arrivedContainers.loadingMore}
              onLoadMore={arrivedContainers.loadMore}
            />
          )}
        </article>
      )}

      {modal === "container" && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div>
                <h3>{!editingContainerId ? (draftAir ? "New shipment" : "New container") : draftAir ? "Edit shipment" : "Edit container"}</h3>
                <p>{!editingContainerId
                  ? (draftAir ? "Give it a working name now; the air waybill can come later." : "Give it a working name now; the container number can come later.")
                  : selectedOpen
                    ? (draftAir ? "Name, waybill, airline, reference and destination stay editable until it departs." : "Name, number, reference and destination stay editable until it ships.")
                    : "The list is the record of what went and stays locked. The shipped date, the mattresses and the notes can still be corrected."}</p>
              </div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && <div className="lst-form-error" role="alert">{draftError}</div>}
              <div className="lst-form-grid">
                {(!editingContainerId || selectedOpen) && (
                  <>
                    {/* Sea or air (docs/AIR_PACKAGES.md §1): a flight is a container
                        named by its air waybill, with no container number and no
                        shipping line. Sea is what every container was before. */}
                    <div className="lst-field wide prf-mode">
                      <span>How it travels</span>
                      <div className="service-segments pcs-kinds" role="radiogroup" aria-label="How it travels">
                        {(["sea", "air"] as ShipMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            role="radio"
                            aria-checked={containerDraft.shipMode === mode}
                            className={`segment${containerDraft.shipMode === mode ? " active" : ""}`}
                            disabled={busy}
                            onClick={() => setContainerDraft((d) => ({ ...d, shipMode: mode }))}
                          >
                            {mode === "sea" ? <Ship size={14} aria-hidden="true" /> : <Plane size={14} aria-hidden="true" />}
                            {mode === "sea" ? "Sea" : "Air"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="lst-field wide"><span>Working name</span><input value={containerDraft.label} onChange={(e) => setContainerDraft((d) => ({ ...d, label: e.target.value }))} placeholder={draftAir ? "Flight Friday 7 Nov" : "Sailing 3 Oct, box 2"} /><small className="lst-hint">{draftAir ? "Optional once there is an air waybill or booking number." : "Optional once there is a container or booking number."}</small></label>
                    {draftAir ? (
                      <>
                        <label className="lst-field"><span>Air waybill</span><input value={containerDraft.airWaybill} onChange={(e) => setContainerDraft((d) => ({ ...d, airWaybill: e.target.value.toUpperCase() }))} placeholder="e.g. 176-12345678" /><small className="lst-hint">Letters, digits and dashes, 6 to 20 of them, from the airline&apos;s waybill.</small></label>
                        <label className="lst-field"><span>Airline</span><input value={containerDraft.airline} maxLength={60} onChange={(e) => setContainerDraft((d) => ({ ...d, airline: e.target.value }))} placeholder="optional" /></label>
                      </>
                    ) : (
                      <label className="lst-field"><span>Container number</span><input value={containerDraft.containerNumber} onChange={(e) => setContainerDraft((d) => ({ ...d, containerNumber: e.target.value.toUpperCase() }))} placeholder="e.g. MSKU1234567" /><small className="lst-hint">Four letters and seven digits, when the shipping line sends it.</small></label>
                    )}
                    <label className="lst-field"><span>Booking / BL reference</span><input value={containerDraft.bookingReference} onChange={(e) => setContainerDraft((d) => ({ ...d, bookingReference: e.target.value }))} /></label>
                    <label className="lst-field"><span>Planned departure</span><input type="date" value={containerDraft.plannedDepartureDate} onChange={(e) => setContainerDraft((d) => ({ ...d, plannedDepartureDate: e.target.value }))} /><small className="lst-hint">Optional. Customers comparing businesses see it as the next departure.</small></label>
                    <label className="lst-field wide"><span>Destination</span>
                      <select value={containerDraft.destinationCountryId} onChange={(e) => pickDestination(e.target.value)}>
                        <option value="">Not chosen yet</option>
                        {containerDraft.destinationCountryId && !destinationOptions.all.some((o) => o.id === containerDraft.destinationCountryId) && (
                          <option value={containerDraft.destinationCountryId}>{containerDraft.destinationCountryName || containerDraft.destinationCountryId}</option>
                        )}
                        {destinationOptions.own.length > 0 ? (
                          <>
                            <optgroup label="Your destinations">
                              {destinationOptions.own.map((option) => (<option key={option.id} value={option.id}>{option.label}</option>))}
                            </optgroup>
                            <optgroup label="Every other country">
                              {destinationOptions.rest.map((option) => (<option key={option.id} value={option.id}>{option.label}</option>))}
                            </optgroup>
                          </>
                        ) : (
                          destinationOptions.rest.map((option) => (<option key={option.id} value={option.id}>{option.label}</option>))
                        )}
                      </select>
                    </label>
                  </>
                )}
                {/* The shipping line: optional, and still choosable after
                    sailing, since carrier tracking needs it most then. Empty
                    lets tracking guess it from the container number, which
                    fails for leasing prefixes such as TCKU. */}
                {!draftAir && editingContainerId && containerCarrierNeedsChoice(containerById.get(editingContainerId)) && !containerDraft.carrierScac && (
                  <p className="ctn-carrier-notice" role="status">Tracking couldn&apos;t find the shipping line — choose it to start tracking.</p>
                )}
                {/* A flight has no shipping line and is never on the ocean feed. */}
                {!draftAir && (
                <label className="lst-field wide"><span>Shipping line</span>
                  <select value={containerDraft.carrierScac} onChange={(e) => setContainerDraft((d) => ({ ...d, carrierScac: e.target.value }))}>
                    <option value="">Not sure — guess from the container number</option>
                    {containerDraft.carrierScac && !isKnownCarrierScac(containerDraft.carrierScac) && (
                      <option value={containerDraft.carrierScac} data-no-translate>{containerDraft.carrierScac}</option>
                    )}
                    {OCEAN_CARRIERS.map((carrier) => (<option key={carrier.scac} value={carrier.scac} data-no-translate>{`${carrier.name} · ${carrier.scac}`}</option>))}
                  </select>
                </label>
                )}
                {editingContainerId && !selectedOpen && (
                  <ShipFields draft={shipDraft} setDraft={setShipDraft} air={draftAir} max={shipTodayValue} min={shipEarliestValue} idPrefix="ctn-edit" />
                )}
                <label className="lst-field wide"><span>Notes</span><textarea rows={3} value={containerDraft.notes} onChange={(e) => setContainerDraft((d) => ({ ...d, notes: e.target.value }))} /></label>
              </div>
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void saveContainer()}>
                {busy ? <RefreshCw className="spin" size={16} /> : null}
                {busy ? "Saving..." : editingContainerId ? "Save" : draftAir ? "Start shipment" : "Start container"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "line" && selected && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div><h3>{editingLineId ? "Edit line" : "Add a line"}</h3><p><span data-no-translate>{containerTitle(selected)}</span> — what went in, and whose it is.</p></div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && (
                <div className="lst-form-error" role="alert">
                  {draftError}
                  {conflictContainer && (
                    <> <button className="ghost-button" type="button" onClick={jumpToConflict}>Go to that container</button></>
                  )}
                </div>
              )}
              <fieldset className="lst-fieldset">
                <label className="lst-radio"><input type="radio" name="ctnkind" checked={lineDraft.kind === "car"} onChange={() => setLineKind("car")} /><span>A car</span></label>
                <label className="lst-radio"><input type="radio" name="ctnkind" checked={lineDraftHasPieces(lineDraft)} onChange={() => setLineKind("barrels")} /><span>Barrels, boxes or other things</span></label>
              </fieldset>
              {lineDraftHasPieces(lineDraft) && (
                <PiecesEditor
                  id="ctn-pieces"
                  pieces={lineDraft.pieces}
                  onChange={(pieces) => setLineDraft((d) => ({ ...d, pieces }))}
                  // Editing a saved line: a changed count means new labels.
                  storedCount={editingLineRow ? lineCounts(editingLineRow).pieceCount : undefined}
                  storedPriceCents={editingLineRow ? storedPiecesTotalCents(lineDraft.storedPieces) : undefined}
                  showErrors={lineTried}
                  disabled={busy}
                  lang={lang}
                  priceRequired={lineDraft.ownerKind === "customer"}
                  priceMode={priceMode}
                  onePrice={lineDraft.onePrice ?? ""}
                  onOnePriceChange={(onePrice) => setLineDraft((d) => ({ ...d, onePrice }))}
                  pickupFee={lineDraft.pickupFee ?? undefined}
                  onPickupFeeChange={(pickupFee) => setLineDraft((d) => ({ ...d, pickupFee }))}
                />
              )}
              {lineDraft.kind === "car" && (
                <fieldset className="lst-fieldset ctn-inlot">
                  <legend>Is this car parked in your lot?</legend>
                  <label className="lst-radio"><input type="radio" name="ctninlot" checked={lineDraft.inLot === "yes"} onChange={() => answerInLot("yes")} /><span>Yes</span></label>
                  <label className="lst-radio"><input type="radio" name="ctninlot" checked={lineDraft.inLot === "no"} onChange={() => answerInLot("no")} /><span>No</span></label>
                  {lineDraft.parkedCarId && (
                    <button className="ghost-button ctn-pick-again" type="button" onClick={() => answerInLot("yes")}>Pick another car</button>
                  )}
                </fieldset>
              )}
              {lineDraft.kind === "car" && lineDraft.inLot === "yes" && !lineDraft.parkedCarId && (
                <div className="ctn-pick">
                  {parkedPicks.length === 0 ? (
                    <div className="empty-state">
                      No cars are parked in your lot right now.
                      <button className="ghost-button" type="button" onClick={() => answerInLot("no")}>Enter the VIN instead</button>
                    </div>
                  ) : (
                    <>
                      <p className="lst-hint">Pick the car from your lot. It fills the VIN and the owner.</p>
                      <input type="search" placeholder="VIN, owner, make" aria-label="Filter parked cars" value={parkedFilter} onChange={(e) => setParkedFilter(e.target.value)} autoFocus />
                      {visibleParkedPicks.length === 0 ? (
                        <EmptyState text="No parked car matches that filter." />
                      ) : (
                        <div className="mini-table">
                          <div className="ctn-table ctn-pick-table">
                            <div className="mini-table-head"><span>Car</span><span>VIN</span><span>Owner</span></div>
                            {visibleParkedPicks.map((pick) => {
                              const taken = Boolean(pick.takenBy);
                              return (
                                <div
                                  className={`mini-table-row ${taken ? "ctn-pick-taken" : "ctn-clickable"}`}
                                  key={pick.id}
                                  role="button"
                                  tabIndex={taken ? -1 : 0}
                                  aria-disabled={taken}
                                  onClick={() => pickParkedCar(pick)}
                                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickParkedCar(pick); } }}
                                >
                                  <span><strong>{pick.car}</strong>{taken && <small className="ctn-placement">{vinPlacementText(pick.takenBy, lang)}</small>}</span>
                                  <span><strong>{pick.vin || "—"}</strong></span>
                                  <span><strong>{pick.owner || "—"}</strong>{pick.phone && <small>{pick.phone}</small>}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
              <div className="lst-form-grid">
                {lineDraft.kind === "car" && carFieldsVisible && (
                  <>
                    <label className="lst-field wide"><span>VIN</span><input value={lineDraft.vinNumber} onChange={(e) => applyVin(e.target.value)} placeholder="17 characters" autoFocus />{vinHint && <small className="lst-hint" style={{ color: "var(--money)" }}>{vinHint}</small>}</label>
                    <label className="lst-field"><span>Car make</span>
                      <select value={canonicalMake(lineDraft.carMake) || lineDraft.carMake} onChange={(e) => setLineDraft((d) => ({ ...d, carMake: e.target.value, carModel: "", carYear: "" }))}>
                        <option value="">Select a make</option>
                        {getMakes().map((m) => (<option key={m} value={m}>{m}</option>))}
                      </select>
                    </label>
                    <label className="lst-field"><span>Car model</span>
                      <select disabled={!lineDraft.carMake} value={canonicalModel(lineDraft.carMake, lineDraft.carModel) || lineDraft.carModel} onChange={(e) => setLineDraft((d) => ({ ...d, carModel: e.target.value, carYear: "" }))}>
                        <option value="">Select a model</option>
                        {getModels(lineDraft.carMake).map((m) => (<option key={m} value={m}>{m}</option>))}
                      </select>
                    </label>
                    <label className="lst-field"><span>Car year</span>
                      <select disabled={!lineDraft.carModel} value={lineDraft.carYear} onChange={(e) => setLineDraft((d) => ({ ...d, carYear: e.target.value }))}>
                        <option value="">Select a year</option>
                        {getYears(lineDraft.carMake, lineDraft.carModel).map((y) => (<option key={y} value={y}>{y}</option>))}
                      </select>
                    </label>
                  </>
                )}
              </div>
              {ownerVisible && (
              <fieldset className="lst-fieldset">
                <label className="lst-radio"><input type="radio" name="ctnowner" checked={lineDraft.ownerKind === "customer"} onChange={() => setLineDraft((d) => ({ ...d, ownerKind: "customer" }))} /><span>A customer's — say who</span></label>
                <label className="lst-radio"><input type="radio" name="ctnowner" checked={lineDraft.ownerKind === "stock"} onChange={() => { setCustomerMenuOpen(false); setLineDraft((d) => ({ ...d, ownerKind: "stock", customerName: "", customerPhone: "", senderIsReceiver: false })); }} /><span>Business stock — your own goods, nobody to name</span></label>
              </fieldset>
              )}
              {addedThisSitting.length > 0 && (
                <p className="lst-hint" role="status">Added so far: <span data-no-translate>{addedThisSitting.join("; ")}</span>.</p>
              )}
              {ownerVisible && lineDraft.ownerKind === "customer" && (
                <SenderIsReceiverBox checked={lineDraft.senderIsReceiver} disabled={busy} onChange={(on) => { setCustomerPick(null); setCustomerMenuOpen(false); setLineDraft((d) => withSenderIsReceiver(d, on)); }} />
              )}
              {ownerVisible && lineDraft.ownerKind === "customer" && !lineDraft.senderIsReceiver && (
                <div className="lst-form-grid">
                  <label className="lst-field" style={{ position: "relative" }}><span>Customer</span>
                    <input value={lineDraft.customerName} placeholder="optional" autoComplete="off" onFocus={() => setCustomerMenuOpen(true)} onBlur={() => window.setTimeout(() => setCustomerMenuOpen(false), 150)} onChange={(e) => { setCustomerPick(null); setCustomerMenuOpen(true); setLineDraft((d) => ({ ...d, customerName: e.target.value })); }} />
                    {customerMatches.length > 0 && (
                      <ul className="lst-suggest" role="listbox" aria-label="Saved customers">
                        {customerMatches.map((c) => (
                          <li key={c.id} role="option" aria-selected={false}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickCustomer(c)}><strong>{c.name}</strong><small>{c.phone}</small></button></li>
                        ))}
                      </ul>
                    )}
                  </label>
                  <ContactPhone
                    id="ctn-customer-phone"
                    label="Phone"
                    value={lineDraft.customerPhone}
                    onChange={(value) => setLineDraft((d) => ({ ...d, customerPhone: value }))}
                    notify={lineDraft.notifyCustomer}
                    onNotify={(value) => setLineDraft((d) => ({ ...d, notifyCustomer: value }))}
                    initialCountryCode={customerPhoneCountry}
                    other={{ id: "ctn-customer-phone2", value: lineDraft.customerPhone2 ?? "", onChange: (value) => setLineDraft((d) => ({ ...d, customerPhone2: value })) }}
                  />
                </div>
              )}
              {ownerVisible && (
                <div className="lst-form-grid">
                  <label className="lst-field"><span>Receiver at destination</span><input value={lineDraft.receiverName} placeholder="The name written on it" onChange={(e) => setLineDraft((d) => ({ ...d, receiverName: e.target.value }))} /></label>
                  <ContactPhone
                    id="ctn-receiver-phone"
                    label="Receiver's phone"
                    value={lineDraft.receiverPhone}
                    onChange={(value) => setLineDraft((d) => ({ ...d, receiverPhone: value }))}
                    notify={lineDraft.notifyReceiver}
                    onNotify={(value) => setLineDraft((d) => ({ ...d, notifyReceiver: value }))}
                    initialCountryCode={receiverPhoneCountry}
                    other={{ id: "ctn-receiver-phone2", value: lineDraft.receiverPhone2 ?? "", onChange: (value) => setLineDraft((d) => ({ ...d, receiverPhone2: value })) }}
                  />
                </div>
              )}
              {ownerVisible && selectedAir && (
                <ProofFields
                  id="ctn-proof"
                  businessId={businessId}
                  draft={lineProof}
                  onChange={setLineProof}
                  showErrors={lineTried}
                  disabled={busy}
                  lang={lang}
                  photosRequired={proofSettings.photosRequired && text(editingLineRow?.source, "counter") === "counter"}
                />
              )}
              {ownerVisible && lineDraft.kind !== "car" && !editingLineId && (
                <p className="lst-hint">Several customers&apos; pieces in one go? Save each customer&apos;s share and add the next.</p>
              )}
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              {ownerVisible && lineDraft.kind !== "car" && !editingLineId && (
                <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => void saveLine(true)}>Save & add another</button>
              )}
              <button className="lst-add" type="button" disabled={busy || !ownerVisible} aria-busy={busy} onClick={() => void saveLine()}>
                {busy ? <RefreshCw className="spin" size={16} /> : editingLineId ? null : <Plus size={16} />}
                {busy ? "Saving..." : editingLineId ? "Save line" : (addedThisSitting.length > 0 ? "Add & close" : "Add line")}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "move" && movingLine && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div><h3>Move line</h3><p><span data-no-translate>{containerLineTitle(movingLine, lang)}</span> goes to another container that is still loading.</p></div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && <div className="lst-form-error" role="alert">{draftError}</div>}
              {moveTargets.length === 0 ? (
                <EmptyState text="No other container is loading right now. Start one first." />
              ) : (
                <label className="lst-field wide"><span>Move to</span>
                  <select value={moveTargetId} onChange={(e) => setMoveTargetId(e.target.value)}>
                    <option value="">Choose a container</option>
                    {moveTargets.map((row) => (<option key={String(row.id)} value={String(row.id)}>{containerTitle(row)}{destinationLabel(row) ? ` — ${destinationLabel(row)}` : ""}</option>))}
                  </select>
                </label>
              )}
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              <button className="lst-add" type="button" disabled={busy || moveTargets.length === 0} aria-busy={busy} onClick={() => void moveLine()}>
                {busy ? <RefreshCw className="spin" size={16} /> : <ArrowRightLeft size={16} />}
                {busy ? "Moving..." : "Move line"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "ship" && shipContainer && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div>
                <h3>Mark as shipped</h3>
                <p><strong data-no-translate>{containerTitle(shipContainer)}</strong>{" "}
                  <span>{isAirContainer(shipContainer)
                    ? "The list is locked once it departs. Customers are told on WhatsApp."
                    : "The list is locked once it sails. Customers are told on WhatsApp."}</span></p>
              </div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && <div className="lst-form-error" role="alert">{draftError}</div>}
              <div className="lst-form-grid">
                <ShipFields draft={shipDraft} setDraft={setShipDraft} air={isAirContainer(shipContainer)} max={shipTodayValue} min={shipEarliestValue} idPrefix="ctn-ship" autoFocus />
              </div>
              <p className="lst-hint">The shipped date and the mattresses can be corrected later with Edit.</p>
              {shipPartlyScanned.length > 0 && (
                <div className="ctn-ship-unscanned" role="status" style={{ display: "grid", gap: 8, marginTop: 12 }}>
                  <strong>Not every box of these packages was scanned. Did some stay at the shop?</strong>
                  {shipPartlyScanned.map((row) => (
                    <div key={String(row.id)} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                      <span data-no-translate>{`${lineCustomerName(row)} · ${containerLineTitle(row, lang)} · ${scanProgressText(lineScannedPieces(row), linePieceTotal(row), lang)}`}</span>
                      <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => setStayedAsk({ lineId: String(row.id), containerId: shipContainerId })}>Boxes stayed</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void markShipped()}>
                {busy ? <RefreshCw className="spin" size={16} /> : <Ship size={16} />}
                {busy ? "Saving..." : "Mark shipped"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "pickup" && pickupContainer && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div>
                <h3>Where do customers pick up?</h3>
                <p>The WhatsApp message tells customers where to collect and which number to call. This destination has no pickup place yet:{" "}
                  <strong data-no-translate>{destinationLabel(pickupContainer)}</strong></p>
              </div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && <div className="lst-form-error" role="alert">{draftError}</div>}
              <div className="lst-form-grid">
                <label className="lst-field wide"><span>Pickup address</span>
                  <input
                    maxLength={200}
                    value={pickupDraft.pickupAddress}
                    onChange={(e) => setPickupDraft((value) => ({ ...value, pickupAddress: e.target.value }))}
                    placeholder="e.g. Madina, near the market"
                    autoFocus
                  />
                  {pickupErrors.pickupAddress && <small className="field-error">{pickupErrors.pickupAddress}</small>}
                </label>
                <div className="lst-field wide ctn-phone">
                  <CustomerPhoneField
                    id="container-pickup-phone"
                    label="Pickup phone"
                    value={pickupDraft.pickupPhone}
                    onChange={(next) => setPickupDraft((value) => ({ ...value, pickupPhone: next }))}
                    initialCountryCode={phoneCountryForDestination(pickupContainer, customerPhoneCountry, destinations.rows)}
                    error={pickupErrors.pickupPhone}
                  />
                </div>
                <label className="lst-field wide"><span>Pickup city (optional)</span>
                  <input
                    maxLength={80}
                    value={pickupDraft.pickupCity}
                    onChange={(e) => setPickupDraft((value) => ({ ...value, pickupCity: e.target.value }))}
                    placeholder="e.g. Conakry"
                  />
                  {pickupErrors.pickupCity && <small className="field-error">{pickupErrors.pickupCity}</small>}
                </label>
              </div>
              <p className="lst-hint">Saved for every package going to this destination. You can change it in Destinations.</p>
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              <button className="lst-btn ghost" type="button" disabled={busy} title="Customers are told to ask at your business phone number." onClick={() => void markReadyForPickup(false)}>Send without it</button>
              <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void markReadyForPickup(true)}>
                {busy ? <RefreshCw className="spin" size={16} /> : <Container size={16} />}
                {busy ? "Saving..." : "Save and mark ready"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "contacts" && contactsLine && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div><h3>Edit contacts</h3><p><span data-no-translate>{containerLineTitle(contactsLine, lang)}</span> — who it belongs to, who collects it, and who hears about it.</p></div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {draftError && <div className="lst-form-error" role="alert">{draftError}</div>}
              <p className="lst-hint">Names and phone numbers can be corrected at any time, even after the container has sailed.</p>
              {!containerLineIsStock(contactsLine) && (
                <SenderIsReceiverBox checked={contactsDraft.senderIsReceiver} disabled={busy} onChange={(on) => setContactsDraft((d) => withSenderIsReceiver(d, on))} />
              )}
              {!containerLineIsStock(contactsLine) && !contactsDraft.senderIsReceiver && (
                <div className="lst-form-grid">
                  <label className="lst-field"><span>Customer</span>
                    <input value={contactsDraft.customerName} placeholder="optional" autoComplete="off" onChange={(e) => setContactsDraft((d) => ({ ...d, customerName: e.target.value }))} />
                  </label>
                  <ContactPhone
                    id="ctn-contacts-customer-phone"
                    label="Phone"
                    value={contactsDraft.customerPhone}
                    onChange={(value) => setContactsDraft((d) => ({ ...d, customerPhone: value }))}
                    notify={contactsDraft.notifyCustomer}
                    onNotify={(value) => setContactsDraft((d) => ({ ...d, notifyCustomer: value }))}
                    initialCountryCode={customerPhoneCountry}
                    disabled={busy}
                    other={{ id: "ctn-contacts-customer-phone2", value: contactsDraft.customerPhone2 ?? "", onChange: (value) => setContactsDraft((d) => ({ ...d, customerPhone2: value })) }}
                  />
                </div>
              )}
              <div className="lst-form-grid">
                <label className="lst-field"><span>Receiver at destination</span>
                  <input value={contactsDraft.receiverName} placeholder="The name written on it" onChange={(e) => setContactsDraft((d) => ({ ...d, receiverName: e.target.value }))} />
                </label>
                <ContactPhone
                  id="ctn-contacts-receiver-phone"
                  label="Receiver's phone"
                  value={contactsDraft.receiverPhone}
                  onChange={(value) => setContactsDraft((d) => ({ ...d, receiverPhone: value }))}
                  notify={contactsDraft.notifyReceiver}
                  onNotify={(value) => setContactsDraft((d) => ({ ...d, notifyReceiver: value }))}
                  initialCountryCode={contactsLineContainer ? phoneCountryForDestination(contactsLineContainer, customerPhoneCountry, destinations.rows) : customerPhoneCountry}
                  disabled={busy}
                  other={{ id: "ctn-contacts-receiver-phone2", value: contactsDraft.receiverPhone2 ?? "", onChange: (value) => setContactsDraft((d) => ({ ...d, receiverPhone2: value })) }}
                />
              </div>
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void saveContacts()}>
                {busy ? <RefreshCw className="spin" size={16} /> : null}
                {busy ? "Saving..." : "Save contacts"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {modal === "assign" && selected && (
        <AddWaitingPackagesDialog
          businessId={businessId}
          container={selected}
          packages={waiting.rows}
          onClose={closeModal}
          onAssigned={setFlash}
        />
      )}

      {modal === "labels" && labelsContainer && (
        <ContainerLabelsDialog
          businessId={businessId}
          container={labelsContainer}
          line={labelsLine}
          onClose={closeModal}
        />
      )}

      {deliverLine && selected && (
        <MarkDeliveredDialog
          balanceCents={deliveryBalanceCents(groupForLine(lineGroups, deliverLine))}
          businessId={businessId}
          // Only people with Containers reach this panel: they see money.
          canSeeMoney
          line={deliverLine}
          onClose={() => setDeliverLineId("")}
          onDone={setFlash}
        />
      )}

      {stayedAsk && stayedLine && stayedContainer && (
        <PiecesStayedDialog
          businessId={businessId}
          containerId={stayedAsk.containerId}
          containerStatus={containerStatus(stayedContainer)}
          line={stayedLine}
          onClose={() => setStayedAsk(null)}
          onDone={(message) => {
            setStayedAsk(null);
            setFlash(message);
          }}
        />
      )}

      {modal === "history" && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head"><div><h3>Change history</h3><p>Every change on this container, most recent first.</p></div><button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button></header>
            <div className="lst-modal-body">
              {historyLoading ? <p className="panel-lede">Loading…</p> : historyRows.length === 0 ? <EmptyState text="No changes recorded yet." /> : historyRows.map((h) => {
                const who = staffName(text(h.byStaffId, "")) || (text(h.byStaffId, "") ? "someone not on your team" : "an unknown user");
                return (
                  <div key={String(h.id)} style={{ padding: "10px 0", borderBottom: "1px solid var(--rule)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                      <span><strong>{auditActionLabel(text(h.action, ""))}</strong> · {who}</span>
                      <small style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>{formatDate(h.at)}</small>
                    </div>
                    {text(h.summary, "") && <div style={{ marginTop: 2 }}><small data-audit-summary>{text(h.summary, "")}</small></div>}
                  </div>
                );
              })}
            </div>
            <footer className="lst-modal-foot"><button className="lst-btn ghost" type="button" onClick={closeModal}>Done</button></footer>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Filled from an existing record: 2019 Toyota Camry for Aissatou. You can change anything below." */
function recordHint(car: string, who: string) {
  return `Filled from an existing record${car ? `: ${car}` : ""}${who ? ` for ${who}` : ""}. You can change anything below.`;
}

/** The audit actions the server writes for a container, as a word. */
function auditActionLabel(action: string) {
  const labels: Record<string, string> = {
    created: "Started",
    edited: "Edited",
    line_added: "Line added",
    line_removed: "Line removed",
    line_moved: "Line moved",
    line_contacts_edited: "Contacts edited",
    line_edited: "Line changed",
    // assignContainerLines with pieceCounts: some pieces went, the rest stay as a part.
    line_split: "Split",
    // Handed over at the destination (container_delivery.js), and undone.
    line_delivered: "Delivered",
    line_delivery_undone: "Delivery undone",
    shipped: "Shipped",
    arrived: "Ready for pickup",
    deleted: "Deleted",
  };
  return labels[action] ?? "Changed";
}
