"use client";

import { stayedNoteText } from "@/lib/pieces-stayed";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import { Banknote, Pencil, Plus, Printer, RefreshCw, Tag, X } from "lucide-react";

import { ReceivedByOptions } from "@/components/business/received-by-options";
import { ContactPhone, SenderIsReceiverBox } from "@/components/business/contact-phone";
import { joinPhones } from "@/lib/container-manifest";
import { ContainerLabelsDialog } from "@/components/business/container-labels-dialog";
import { PackagePaymentDialog } from "@/components/business/package-payment-dialog";
import { PiecesEditor } from "@/components/business/pieces-editor";
import { runPanelAction } from "@/components/business/operations-panels";
import { CopyValue } from "@/components/copy-value";
import { confirmImportantAction } from "@/lib/action-confirmation";
import { canonicalMake, canonicalModel, getMakes, getModels, getYears } from "@/lib/car-catalog";
import {
  cleanVin,
  containerLineTitle,
  containerLineTitleIsCopy,
  containerLineWhatsApp,
  containerLineWhatsAppText,
  lineCustomerIsReceiver,
  lineDraftHasPieces,
  phoneCountryForDestination,
  withSenderIsReceiver,
} from "@/lib/container-manifest";
import { lineCounts, linePickupFeeCents, type LineGroupSummary } from "@/lib/line-pieces";
import { newPieceDraft, savePrintLabelsText, storedPiecesTotalCents } from "@/lib/piece-drafts";
import { PRICE_MODE, type PriceMode } from "@/lib/package-price-mode";
import { shippingCopy } from "@/lib/air-only";
import { destinationCountryName } from "@/lib/destination-countries";
import { functions } from "@/lib/firebase";
import { currentLanguage, formatDate, text } from "@/lib/format";
import { INVOICE_PAYMENT_METHODS, INVOICE_PAYMENT_METHOD_LABELS, moneyText, type InvoicePaymentMethod } from "@/lib/invoice-ledger";
import { matchLotCustomers, type LotCustomer } from "@/lib/lot-customers";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { statusPillClass } from "@/lib/status-pill";
import {
  PACKAGE_PAYMENT_LABELS,
  PACKAGE_PAYMENT_TONES,
  addWaitingPackagePayload,
  destinationPlace,
  editPriceRequest,
  emptyWaitingPackageDraft,
  filterWaitingPackages,
  firstInvalidWaitingPackageField,
  groupForLine,
  groupPayment,
  intakeMoneyAvailable,
  nextPackageForSameSender,
  partHintText,
  runPackageCall,
  savedPackageStub,
  sortWaitingNewestFirst,
  switchIntakeMoney,
  updateWaitingPackageRequest,
  validateWaitingPackage,
  volumeCubicFeet,
  parseInches,
  waitingCountText,
  waitingDraftLabelCount,
  waitingPackageDraftFromRow,
  waitingPackageFieldMessage,
  waitingPackageMessage,
  waitingPackageRow,
  type DestinationRef,
  type IntakeMoneyDraft,
  type WaitingPackageDraft,
  type WaitingPackageField,
} from "@/lib/waiting-packages";
import { revealField } from "@/lib/reveal-field";
import {
  VIN_LOOKING_UP,
  VIN_SERVICE_UNREACHABLE,
  decodeVinWithCatalog,
  vinDecodeHint,
} from "@/lib/vin-lookup";
import { RecordPhoneFlags } from "@/components/phone-flags";
import { LineUpdateFailures, SendAgainButton } from "@/components/business/line-update-failures";
import { TextConsentAsk } from "@/components/business/text-consent-ask";
import { withTextAsk, type TextAsk } from "@/lib/package-receipt";
import { counterAlerts, type CounterAlert } from "@/lib/package-staff";
import { ProofFields } from "@/components/business/proof-fields";
import { ProofTicks, SenderProblemBanner } from "@/components/business/proof-ticks";
import {
  PROOF_SETTINGS_OFF,
  emptyProofDraft,
  lineMissingProof,
  packageShipModeOf,
  proofDraftFromLine,
  proofDraftProblems,
  proofPayloadFor,
  proofProblemText,
  proofSectionShown,
  shipsByChoiceShown,
  type PackageShipMode,
  type ProofDraft,
  type ProofSettings,
} from "@/lib/package-proof";
import { AirPackageBadge, ShipsByAirLine, ShipsByChoice } from "@/components/business/ships-by";
import { MessageCustomerButton } from "@/components/support/message-customer";
import { unflaggedLineWarnings } from "@/lib/phone-accounts";
import type { FirestoreRow } from "@/types/admin";

type Row = Record<string, unknown>;

type DestinationOption = { id: string; name: string; label: string };

/**
 * A package's price, paid and balance as a chip and a sub-line; used by the
 * waiting list and the container's lines. With its `group` (a package split
 * across containers) the money is the whole group's: payments live on the
 * root and the balance is shown on every part.
 */
export function PackageMoney({ line, group, lang = "en" }: { line: Row; group?: LineGroupSummary; lang?: "en" | "fr" }) {
  const payment = group ? groupPayment(group) : waitingPackageRow(line).payment;
  const hint = group ? partHintText(group, line, lang) : "";
  // A package nobody priced shows nothing: most containers' lines predate prices.
  if (payment.status === "no_price") return hint ? <small className="wpk-part-hint" data-no-translate>{hint}</small> : null;
  return (
    <>
      <span className={statusPillClass(PACKAGE_PAYMENT_TONES[payment.status])}>{PACKAGE_PAYMENT_LABELS[payment.status]}</span>
      {payment.priceCents !== null && (
        <small data-no-translate>
          {moneyText(payment.paidCents, lang)} / {moneyText(payment.priceCents, lang)}
        </small>
      )}
      {hint && <small className="wpk-part-hint" data-no-translate>{hint}</small>}
    </>
  );
}

/** A package's size under its title: "40 × 30 × 20 in · 13.89 ft³". */
export function PackageSize({ line }: { line: Row }) {
  const { size } = waitingPackageRow(line);
  if (!size) return null;
  return <small data-no-translate>{size.dimensionsText} · {size.volumeText}</small>;
}

type WaitingPackagesPanelProps = {
  businessId: string;
  /** The live waiting lines. */
  rows: FirestoreRow[];
  loading: boolean;
  error: string;
  /** The tab strip the containers panel puts above its two lists. */
  tabs: ReactNode;
  destinationOptions: { own: DestinationOption[]; rest: DestinationOption[]; all: DestinationOption[] };
  /** The main destination, or the first one the business lists; null asks. */
  defaultDestination: DestinationRef | null;
  /** The business's own destination rows, to open a receiver's phone on their country. */
  destinationRows: readonly unknown[];
  customerPhoneCountry: string;
  knownCustomers: readonly LotCustomer[];
  staffName: (id: string) => string;
  /** Who can be named as having taken a payment's money. */
  staffOptions: readonly { id: string; name: string }[];
  /**
   * The split groups among every line the containers panel holds (waiting
   * and on containers), built once there: a part's money is its group's.
   */
  groups: ReadonlyMap<string, LineGroupSummary>;
  /** The business's proof switches (docs/AIR_PACKAGES.md §2): photos required at the counter, sender confirmation. */
  proofSettings?: ProofSettings;
  /**
   * The business ships by air (`businesses/{id}.shipsByAir`): the form offers
   * "Ships by: Sea · Air" and the list an Air/Sea filter (docs/AIR_PACKAGES.md §7).
   */
  shipsByAir?: boolean;
  /**
   * How the business prices a package (`packagePriceSettings.mode`,
   * docs/PACKAGE_ONE_PRICE.md): `piece` (a price on each row, the default) or
   * `package` (one price for the whole package).
   */
  priceMode?: PriceMode;
  /**
   * The business flies and never had a sea container
   * (docs/SHIPPING_SIMPLE_HOME.md W): the list is "Packages here", the form
   * starts on Air with a box, and asks neither "Ships by" nor "A car".
   */
  airOnly?: boolean;
  onFlash: (message: string) => void;
  /** Counters stay off while the business is a preview. */
  enabled: boolean;
  /** Confirmed package requests, shown as Expected above the packages in the shop. */
  expected?: ReactNode;
  /** A line a notification points at: marked and scrolled to once it renders. */
  focusLineId?: string;
};

type Modal = "" | "form" | "payment" | "labels";
type SaveMode = "save" | "print" | "another";

/**
 * The packages that have been dropped off and have no container yet: the
 * counter's list. Register one (or several for the same customer in a row),
 * print its label, take a payment, and leave it for a container to claim -
 * the container's own "Add waiting packages" does the claiming.
 */
export function WaitingPackagesPanel({
  businessId,
  rows,
  loading,
  error,
  tabs,
  destinationOptions,
  defaultDestination,
  destinationRows,
  customerPhoneCountry,
  knownCustomers,
  staffName,
  staffOptions,
  groups,
  proofSettings = PROOF_SETTINGS_OFF,
  shipsByAir = false,
  priceMode = PRICE_MODE.PIECE,
  airOnly = false,
  onFlash,
  enabled,
  expected = null,
  focusLineId = "",
}: WaitingPackagesPanelProps) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const copy = shippingCopy(airOnly);
  // A decimal comma in French; readMoneyInput reads "45,50" and "45.50" alike.
  const moneyPlaceholder = lang === "fr" ? "0,00" : "0.00";
  const [filter, setFilter] = useState("");
  // "Missing proof": the packages without a drop-off photo, or whose sender
  // has not said OK when the business asks for it.
  const [proofFilter, setProofFilter] = useState<"all" | "missing">("all");
  // Air or sea packages only, when the business ships by air.
  const [modeFilter, setModeFilter] = useState<"all" | PackageShipMode>("all");
  // "Ships by" of the package in the form: sea unless air is chosen.
  const [shipMode, setShipMode] = useState<PackageShipMode>("sea");
  const [modal, setModal] = useState<Modal>("");
  const [busy, setBusy] = useState(false);
  const [formDraft, setFormDraft] = useState<WaitingPackageDraft>(() => emptyWaitingPackageDraft(defaultDestination));
  // The draft always carries the business's price mode, so every pure helper
  // (validate, payload, total, the money switch) reads one price or many the same way.
  const draft = useMemo(() => ({ ...formDraft, priceMode }), [formDraft, priceMode]);
  const setDraft = useCallback(
    (update: WaitingPackageDraft | ((d: WaitingPackageDraft) => WaitingPackageDraft)) =>
      setFormDraft((d) => ({ ...(typeof update === "function" ? update({ ...d, priceMode }) : update), priceMode })),
    [priceMode],
  );
  const [editingId, setEditingId] = useState("");
  // The package's proof: photos, what is inside, weight and declared value.
  const [proof, setProof] = useState<ProofDraft>(() => emptyProofDraft());
  const [draftError, setDraftError] = useState("");
  // After a refused save, each field shows its own problem, live, until fixed.
  const [triedSave, setTriedSave] = useState(false);
  const [addedThisSitting, setAddedThisSitting] = useState<string[]>([]);
  const [vinHint, setVinHint] = useState("");
  const lastVinRef = useRef("");
  const [customerPick, setCustomerPick] = useState<LotCustomer | null>(null);
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [paymentLineId, setPaymentLineId] = useState("");
  // The packages the labels dialog prints: one from a row, or the one just saved.
  const [labelLines, setLabelLines] = useState<Row[]>([]);

  const sorted = useMemo(() => sortWaitingNewestFirst(rows), [rows]);
  // The packages saved at the counter in this sitting: a message WhatsApp
  // could not deliver to one of them is shown right away, while the
  // customer is still there to check their number (docs/WHATSAPP_RESEND.md).
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(() => new Set());
  // Senders of those packages who have not said yes or no to texts yet.
  const [textAsks, setTextAsks] = useState<readonly TextAsk[]>([]);
  const alerts = useMemo(() => counterAlerts(sorted, savedIds), [sorted, savedIds]);
  const rememberSaved = (lineId: string) => {
    if (lineId) setSavedIds((ids) => new Set([...ids, lineId]));
  };
  // A notification's line: scrolled into view once, as soon as it renders.
  const focusScrolled = useRef("");
  useEffect(() => {
    if (!focusLineId || focusScrolled.current === focusLineId) return;
    const row = document.getElementById(`wpk-line-${focusLineId}`);
    if (!row) return;
    focusScrolled.current = focusLineId;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusLineId, rows]);
  const searched = useMemo(() => filterWaitingPackages(sorted, filter), [sorted, filter]);
  const airCount = useMemo(() => sorted.filter((row) => packageShipModeOf(row.shipMode) === "air").length, [sorted]);
  // The Air / Sea filter: for a business that flies. An air-only one sees it
  // only while an old sea package is still here to tell apart.
  const modeFilterShown = shipsByAir && (!airOnly || airCount < sorted.length);
  // Both computed once per change of the rows, never per row render.
  const shown = useMemo(() => {
    const proofed = proofFilter === "missing" ? searched.filter((row) => lineMissingProof(row, proofSettings)) : searched;
    return modeFilterShown && modeFilter !== "all"
      ? proofed.filter((row) => packageShipModeOf(row.shipMode) === modeFilter)
      : proofed;
  }, [searched, proofFilter, proofSettings, modeFilterShown, modeFilter]);
  const missingCount = useMemo(() => sorted.filter((row) => lineMissingProof(row, proofSettings)).length, [sorted, proofSettings]);
  const searching = text(filter, "").length >= 2;
  const paymentLine = paymentLineId ? sorted.find((row) => text(row.id, "") === paymentLineId) : undefined;
  const paymentGroup = paymentLine ? groupForLine(groups, paymentLine) : undefined;

  const customerMatches = useMemo(() => {
    if (!customerMenuOpen || customerPick) return [];
    const typed = draft.customerName.trim();
    if (typed.length < 2) return knownCustomers.slice(0, 6);
    return matchLotCustomers([...knownCustomers], typed);
  }, [knownCustomers, draft.customerName, customerMenuOpen, customerPick]);

  const receiverPhoneCountry = phoneCountryForDestination(
    { destinationCountryId: draft.destinationCountryId, destinationCountryName: draft.destinationCountryName },
    customerPhoneCountry,
    [...destinationRows],
  );
  const volume = volumeCubicFeet(parseInches(draft.lengthIn), parseInches(draft.widthIn), parseInches(draft.heightIn));
  // "Money received now?" opens once a price is entered; who took it is one of these people.
  const moneyAvailable = intakeMoneyAvailable(draft);
  const staffIds = useMemo(() => staffOptions.map((s) => s.id), [staffOptions]);
  const setMoney = (patch: Partial<IntakeMoneyDraft>) => setDraft((d) => ({ ...d, money: { ...d.money, ...patch } }));
  // The package being edited, if any: an old one with no receiver is only
  // asked for one when its people change (the server's rule).
  const editingRow = editingId ? sorted.find((row) => text(row.id, "") === editingId) : undefined;
  const fieldErrors = triedSave ? validateWaitingPackage(draft, staffIds, editingRow) : [];
  const fieldError = (field: WaitingPackageField) => waitingPackageFieldMessage(fieldErrors, field);
  // aria-invalid + aria-describedby for a field that shows its own message.
  const invalidProps = (field: WaitingPackageField) => {
    const message = fieldError(field);
    return message ? { "aria-invalid": true, "aria-describedby": `${field}-error` } : {};
  };
  const fieldErrorNote = (field: WaitingPackageField) => {
    const message = fieldError(field);
    return message ? <small className="lst-field-error" id={`${field}-error`}>{message}</small> : null;
  };

  function closeModal() {
    setModal("");
    setDraftError("");
    setEditingId("");
    setPaymentLineId("");
    setLabelLines([]);
  }

  function resetFormState() {
    setDraftError("");
    setTriedSave(false);
    setVinHint("");
    lastVinRef.current = "";
    setCustomerPick(null);
    setCustomerMenuOpen(false);
  }

  // An air-only business never ships a barrel by default: its first piece is a box.
  const startDraft = (next: WaitingPackageDraft): WaitingPackageDraft =>
    airOnly ? { ...next, pieces: [newPieceDraft("box")] } : next;

  function openRegister() {
    setDraft(startDraft(emptyWaitingPackageDraft(defaultDestination)));
    setProof(emptyProofDraft());
    setShipMode(airOnly ? "air" : "sea");
    setEditingId("");
    setAddedThisSitting([]);
    resetFormState();
    setModal("form");
  }

  function openEdit(row: Row) {
    const next = waitingPackageDraftFromRow(row, priceMode);
    setDraft(next);
    setProof(proofDraftFromLine(row));
    setShipMode(packageShipModeOf(row.shipMode));
    setEditingId(text(row.id, ""));
    setAddedThisSitting([]);
    resetFormState();
    // The VIN is the package's own, so the decoder must not fire on render.
    lastVinRef.current = next.vinNumber;
    setModal("form");
  }

  function setKind(kind: WaitingPackageDraft["kind"]) {
    setVinHint("");
    lastVinRef.current = "";
    setDraft((d) => ({
      ...d,
      kind,
      vinNumber: "",
      carMake: "",
      carModel: "",
      carYear: "",
      // A car has no pieces of its own; switching back starts on one barrel.
      pieces: d.pieces.length ? d.pieces : [newPieceDraft(airOnly ? "box" : "barrel")],
      lengthIn: "",
      widthIn: "",
      heightIn: "",
      price: "",
      money: switchIntakeMoney(d, false).money,
    }));
  }

  function pickDestination(id: string) {
    const option = destinationOptions.all.find((o) => o.id === id);
    setDraft((d) => ({ ...d, destinationCountryId: id, destinationCountryName: option ? option.name : "" }));
  }

  function pickCustomer(c: LotCustomer) {
    setCustomerPick(c);
    setCustomerMenuOpen(false);
    setDraft((d) => ({ ...d, customerName: c.name || d.customerName, customerPhone: c.phone || d.customerPhone }));
  }

  // A full VIN is decoded once for the car's make, model and year; what is
  // typed in the selects afterwards is the person's.
  function applyVin(rawVin: string) {
    const clean = cleanVin(rawVin);
    setDraft((d) => ({ ...d, vinNumber: clean }));
    if (clean.length < 17) {
      setVinHint("");
      lastVinRef.current = "";
      return;
    }
    if (clean === lastVinRef.current) return;
    lastVinRef.current = clean;
    void decodeVin(clean);
  }

  async function decodeVin(vin: string) {
    setVinHint(VIN_LOOKING_UP);
    try {
      const result = await decodeVinWithCatalog(vin);
      if (lastVinRef.current !== vin) return;
      if (result.make) {
        setDraft((d) => ({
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

  async function save(mode: SaveMode) {
    const errors = validateWaitingPackage(draft, staffIds, editingRow);
    if (errors.length) {
      setDraftError(waitingPackageMessage(errors));
      setTriedSave(true);
      // The modal scrolls: take the person to the first field to fix.
      const field = firstInvalidWaitingPackageField(errors);
      if (field) window.requestAnimationFrame(() => revealField(document.getElementById(field)));
      return;
    }
    // The proof fields, checked as the server will: a photo is required at
    // the counter when the business says so (never on a received request).
    // A sea package has no proof section: nothing to check, nothing sent.
    const proofProblems = proofSectionShown(shipMode) ? proofDraftProblems(proof, {
      photosRequired: proofSettings.photosRequired && text(editingRow?.source, "counter") === "counter",
    }) : [];
    if (proofProblems.length) {
      setDraftError(proofProblemText(proofProblems[0]));
      setTriedSave(true);
      window.requestAnimationFrame(() => revealField(document.getElementById("wpk-proof")));
      return;
    }
    // "Ships by" rides with the package (sea when the choice is not offered).
    const proofFields = { ...proofPayloadFor(shipMode, proof), shipMode };
    const fail = (failure: { message: string }) => setDraftError(failure.message);

    if (editingId) {
      const line = sorted.find((row) => text(row.id, "") === editingId);
      await runPackageCall(setBusy, async () => {
        // Piece prices travel with the pieces; setContainerLinePrice only
        // for a car's price or the pay-on-arrival switch.
        const request = updateWaitingPackageRequest(businessId, editingId, draft, line);
        await httpsCallable(functions, "updateContainerLine")({ ...request, line: { ...request.line, ...proofFields } });
        const priceRequest = line ? editPriceRequest(businessId, editingId, line, draft) : null;
        if (priceRequest) await httpsCallable(functions, "setContainerLinePrice")(priceRequest);
        onFlash("Package updated.");
        closeModal();
      }, fail);
      return;
    }

    await runPackageCall(setBusy, async () => {
      const response = await httpsCallable(functions, "addWaitingPackage")({ ...addWaitingPackagePayload(businessId, draft), ...proofFields });
      const stub = savedPackageStub(response.data, draft);
      rememberSaved(text(stub.id, ""));
      setTextAsks((asks) => withTextAsk(asks, response.data, stub));
      const code = text(stub.trackingCode, "");
      if (mode === "print") {
        onFlash(code ? `Package saved: ${code}` : "Package saved.");
        setModal("labels");
        setLabelLines([stub]);
        return;
      }
      if (mode === "save") {
        onFlash(code ? `Package saved: ${code}` : "Package saved.");
        closeModal();
        return;
      }
      // The same sender again, for another receiver or country: only the
      // sender's name, phone and WhatsApp switch stay.
      const whom = draft.receiverName || draft.customerName || "—";
      setAddedThisSitting((list) => [...list, `${containerLineTitle(stub, lang)} → ${whom}${code ? ` (${code})` : ""}`]);
      setDraft(startDraft(nextPackageForSameSender(draft, defaultDestination)));
      // The next package has its own photos and contents (and ships the
      // same way as the one before).
      setProof(emptyProofDraft());
      resetFormState();
    }, fail);
  }

  async function remove(row: Row) {
    const ok = await confirmImportantAction(
      `Remove ${containerLineTitle(row, "en")} from the waiting list? Its label stops working.`,
      `Retirer ${containerLineTitle(row, "fr")} de la liste d’attente ? Son étiquette ne fonctionnera plus.`,
    );
    if (!ok) return;
    await runPanelAction(setBusy, onFlash, "Package removed.", async () => {
      await httpsCallable(functions, "removeContainerLine")({ businessId, containerId: "", lineId: text(row.id, "") });
    });
  }

  const carFieldsVisible = draft.kind === "car";
  const piecesMode = lineDraftHasPieces(draft);
  const labelCount = waitingDraftLabelCount(draft);

  return (
    <article className="panel">
      <div className="panel-header">
        <div><h2>{copy.waitingTitle}</h2><span className="panel-count">{shown.length}</span></div>
        <span className="panel-action">
          <button className="lst-add" type="button" disabled={busy || !enabled} onClick={openRegister}><Plus size={16} /> Register a package</button>
        </span>
      </div>
      {tabs}
      <CounterAlerts alerts={alerts} businessId={businessId} onFix={(lineId) => {
        const row = sorted.find((item) => text(item.id, "") === lineId);
        if (row) openEdit(row);
      }} />
      <TextConsentAsk asks={textAsks} businessId={businessId} onChange={setTextAsks} onFlash={onFlash} />
      <div className="panel-tools">
        <input type="search" placeholder={copy.waitingSearch} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search waiting packages" />
        <div className="service-segments wpk-proof-chips" role="group" aria-label="Filter packages">
          {([["all", "All", rows.length], ["missing", "Missing proof", missingCount]] as const).map(([id, label, count]) => (
            <span
              key={id}
              role="button"
              tabIndex={0}
              className={`segment ${proofFilter === id ? "active" : ""}`}
              aria-pressed={proofFilter === id}
              onClick={() => setProofFilter(id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setProofFilter(id); } }}
            >
              {label}<b>{count}</b>
            </span>
          ))}
        </div>
        {modeFilterShown && (
          <div className="service-segments wpk-proof-chips" role="group" aria-label="Filter by how packages ship">
            {([["all", "All", rows.length], ["air", "Air", airCount], ["sea", "Sea", rows.length - airCount]] as const).map(([id, label, count]) => (
              <span
                key={id}
                role="button"
                tabIndex={0}
                className={`segment ${modeFilter === id ? "active" : ""}`}
                aria-pressed={modeFilter === id}
                onClick={() => setModeFilter(id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setModeFilter(id); } }}
              >
                {label}<b>{count}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <p className="panel-lede">{copy.waitingLede}</p>
      {error && <div className="lst-form-error" role="alert">{error}</div>}
      {expected}

      {loading && rows.length === 0 ? (
        <div className="empty-state"><RefreshCw className="spin" size={16} /> Loading…</div>
      ) : rows.length === 0 ? (
        <div className="empty-state">No packages are waiting. Register one when a customer drops it off.</div>
      ) : shown.length === 0 ? (
        <div className="empty-state">{proofFilter === "missing" && !searching ? "Every waiting package has its proof." : searching ? "No waiting package matches that search." : modeFilter !== "all" ? "No waiting package ships that way." : "No packages are waiting."}</div>
      ) : (
        <div className="mini-table">
          <div className="ctn-table wpk-table">
            <div className="mini-table-head"><span>Package</span><span>Whose</span><span>Destination</span><span>Payment</span><span aria-hidden="true"></span></div>
            {shown.map((row) => {
              const { line, vin } = waitingPackageRow(row);
              // The group's money: a part shows what the whole package owes.
              const group = groupForLine(groups, row);
              const payment = groupPayment(group);
              const partHint = partHintText(group, row, lang);
              const pickupFee = linePickupFeeCents(row);
              const id = text(row.id, "");
              const title = containerLineTitle(row, lang);
              const { summary, warnings: lineWarnings } = containerLineWhatsAppText(containerLineWhatsApp(row));
              // A number the server flags shows "Add the country code" next to itself.
              const warnings = unflaggedLineWarnings(row, lineWarnings);
              return (
                <div className={`mini-table-row${focusLineId && id === focusLineId ? " ctn-line-focus" : ""}`} id={`wpk-line-${id}`} key={id}>
                  <span>
                    {/* "2 barrels" is copy and reads in French; a make, VIN or description is typed. */}
                    <strong data-no-translate={containerLineTitleIsCopy(row) ? undefined : true}>{title}</strong>
                    {vin && vin !== title && <small data-no-translate>{vin}</small>}
                    <PackageSize line={row} />
                    {packageShipModeOf(row.shipMode) === "air" && <AirPackageBadge />}
                    {line.trackingCode && (
                      <small className="ctn-code-row">
                        <code className="ctn-code" data-no-translate>{line.trackingCode}</code>
                        <CopyValue value={line.trackingCode} label="Copy tracking code" />
                      </small>
                    )}
                    {/* Boxes that stayed behind: which boxes, by their label numbers (docs/PIECES_STAYED.md). */}
                    {stayedNoteText(row, lang) && <small data-no-translate>{stayedNoteText(row, lang)}</small>}
                  </span>
                  <span>
                    {/* No sender of its own: the receiver is the customer. */}
                    {lineCustomerIsReceiver(row) ? (
                      <>
                        <strong data-no-translate>{line.receiverName}</strong>
                        <small data-no-translate>{joinPhones(line.receiverPhone, line.receiverPhone2)}</small>
                      </>
                    ) : (
                      <>
                        <strong data-no-translate>{line.customerName}</strong>
                        <small data-no-translate>{joinPhones(line.customerPhone, line.customerPhone2)}</small>
                        <RecordPhoneFlags row={row} field="customerPhone" />
                        {line.receiverName && <small data-no-translate>→ {line.receiverName}{line.receiverPhone || line.receiverPhone2 ? ` · ${joinPhones(line.receiverPhone, line.receiverPhone2)}` : ""}</small>}
                      </>
                    )}
                    <RecordPhoneFlags row={row} field="receiverPhone" />
                    <small className="ctn-wa">{summary}</small>
                    {warnings.map((warning) => (<small className="ctn-wa-warn" key={warning}>{warning}</small>))}
                    <LineUpdateFailures line={row} />
                    <ProofTicks line={row} />
                    <SenderProblemBanner line={row} compact />
                    <MessageCustomerButton row={row} />
                  </span>
                  <span>
                    <strong>{destinationPlace(line.destinationCountryId, line.destinationCountryName, lang) || "—"}</strong>
                    <small>{formatDate(row.createdAt)}</small>
                    {staffName(text(row.addedByStaffId, "")) && <small data-no-translate>{staffName(text(row.addedByStaffId, ""))}</small>}
                  </span>
                  <span>
                    <span className={statusPillClass(PACKAGE_PAYMENT_TONES[payment.status])}>{PACKAGE_PAYMENT_LABELS[payment.status]}</span>
                    {payment.priceCents !== null && (
                      <small data-no-translate>{moneyText(payment.paidCents, lang)} / {moneyText(payment.priceCents, lang)}</small>
                    )}
                    {payment.balanceCents !== null && payment.balanceCents > 0 && (
                      <small><span data-no-translate>{moneyText(payment.balanceCents, lang)}</span> <span>still owed</span></small>
                    )}
                    {pickupFee > 0 && (
                      <small className="wpk-fee-line"><span>Pickup fee</span> <span data-no-translate>{moneyText(pickupFee, lang)}</span></small>
                    )}
                    {partHint && <small className="wpk-part-hint" data-no-translate>{partHint}</small>}
                  </span>
                  <span className="ctn-row-actions">
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => { setLabelLines([row]); setModal("labels"); }} title="Print labels" aria-label="Print labels"><Tag size={14} /></button>
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => openEdit(row)} title="Edit package" aria-label="Edit package"><Pencil size={14} /></button>
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => { setPaymentLineId(id); setModal("payment"); }} title="Record a payment" aria-label="Record a payment"><Banknote size={14} /></button>
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => void remove(row)} title="Remove package" aria-label="Remove package"><X size={14} /></button>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {rows.length > 0 && <p className="lst-hint wpk-total" data-no-translate>{waitingCountText(rows.length, lang)}</p>}

      {modal === "form" && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(closeModal)}>
          <div className="lst-modal" style={{ maxWidth: 700 }} onClick={(e) => e.stopPropagation()}>
            <header className="lst-modal-head">
              <div>
                <h3>{editingId ? "Edit package" : "Register a package"}</h3>
                <p>{editingId ? "Correct what was written on it." : copy.registerSubtitle}</p>
              </div>
              <button className="lst-icon-btn" type="button" onClick={closeModal} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              {shipsByChoiceShown(shipsByAir, editingRow, airOnly) ? (
                <ShipsByChoice id="wpk-ships-by" value={shipMode} onChange={setShipMode} disabled={busy} />
              ) : (
                // Not asked of an air-only business, but still said.
                airOnly && shipMode === "air" && <ShipsByAirLine />
              )}
              {/* A car never flies: an air-only business is not asked, unless it is correcting an old car. */}
              {(!airOnly || draft.kind === "car") && (
                <fieldset className="lst-fieldset">
                  <label className="lst-radio"><input type="radio" name="wpkkind" checked={piecesMode} onChange={() => setKind("barrels")} /><span>Barrels, boxes or other things</span></label>
                  <label className="lst-radio"><input type="radio" name="wpkkind" checked={draft.kind === "car"} onChange={() => setKind("car")} /><span>A car</span></label>
                </fieldset>
              )}
              {piecesMode && (
                <PiecesEditor
                  id="wpk-pieces"
                  pieces={draft.pieces}
                  onChange={(pieces) => setDraft((d) => ({ ...d, pieces }))}
                  // Editing a saved package: a changed count means new labels.
                  storedCount={editingRow ? lineCounts(editingRow).pieceCount : undefined}
                  storedPriceCents={editingRow ? storedPiecesTotalCents(draft.storedPieces) : undefined}
                  showErrors={triedSave}
                  disabled={busy}
                  lang={lang}
                  priceRequired
                  priceMode={priceMode}
                  onePrice={draft.onePrice ?? ""}
                  onOnePriceChange={(onePrice) => setDraft((d) => ({ ...d, onePrice }))}
                  pickupFee={draft.pickupFee ?? undefined}
                  onPickupFeeChange={(pickupFee) => setDraft((d) => ({ ...d, pickupFee }))}
                />
              )}
              <div className="lst-form-grid">
                {carFieldsVisible && (
                  <>
                    <label className="lst-field wide"><span>VIN</span><input id="wpk-vin" {...invalidProps("wpk-vin")} value={draft.vinNumber} onChange={(e) => applyVin(e.target.value)} placeholder="17 characters" autoFocus />{vinHint && <small className="lst-hint" style={{ color: "var(--money)" }}>{vinHint}</small>}{fieldErrorNote("wpk-vin")}</label>
                    <label className="lst-field"><span>Car make</span>
                      <select value={canonicalMake(draft.carMake) || draft.carMake} onChange={(e) => setDraft((d) => ({ ...d, carMake: e.target.value, carModel: "", carYear: "" }))}>
                        <option value="">Select a make</option>
                        {getMakes().map((m) => (<option key={m} value={m}>{m}</option>))}
                      </select>
                    </label>
                    <label className="lst-field"><span>Car model</span>
                      <select disabled={!draft.carMake} value={canonicalModel(draft.carMake, draft.carModel) || draft.carModel} onChange={(e) => setDraft((d) => ({ ...d, carModel: e.target.value, carYear: "" }))}>
                        <option value="">Select a model</option>
                        {getModels(draft.carMake).map((m) => (<option key={m} value={m}>{m}</option>))}
                      </select>
                    </label>
                    <label className="lst-field"><span>Car year</span>
                      <select disabled={!draft.carModel} value={draft.carYear} onChange={(e) => setDraft((d) => ({ ...d, carYear: e.target.value }))}>
                        <option value="">Select a year</option>
                        {getYears(draft.carMake, draft.carModel).map((y) => (<option key={y} value={y}>{y}</option>))}
                      </select>
                    </label>
                  </>
                )}
              </div>

              {carFieldsVisible && (
              <div className="lst-form-grid wpk-size-grid">
                <label className="lst-field"><span>Length (in)</span><input id="wpk-length" {...invalidProps("wpk-length")} inputMode="decimal" value={draft.lengthIn} onChange={(e) => setDraft((d) => ({ ...d, lengthIn: e.target.value }))} placeholder="0" /></label>
                <label className="lst-field"><span>Width (in)</span><input inputMode="decimal" value={draft.widthIn} onChange={(e) => setDraft((d) => ({ ...d, widthIn: e.target.value }))} placeholder="0" /></label>
                <label className="lst-field"><span>Height (in)</span><input inputMode="decimal" value={draft.heightIn} onChange={(e) => setDraft((d) => ({ ...d, heightIn: e.target.value }))} placeholder="0" /></label>
                <p className="lst-hint wpk-volume" data-no-translate>{volume === null ? "" : `${volume} ft³`}</p>
                {fieldErrorNote("wpk-length")}
              </div>
              )}

              {/* Sea is the form as it always was; only a package that flies
                  carries photos, what is inside, weight and declared value. */}
              {proofSectionShown(shipMode) && (
                <ProofFields
                  id="wpk-proof"
                  businessId={businessId}
                  draft={proof}
                  onChange={setProof}
                  showErrors={triedSave}
                  disabled={busy}
                  lang={lang}
                  photosRequired={proofSettings.photosRequired && text(editingRow?.source, "counter") === "counter"}
                />
              )}

              <div className="lst-form-grid">
                <label className="lst-field"><span>Destination</span>
                  <select id="wpk-destination" {...invalidProps("wpk-destination")} value={draft.destinationCountryId} onChange={(e) => pickDestination(e.target.value)}>
                    <option value="">Not chosen yet</option>
                    {draft.destinationCountryId && !destinationOptions.all.some((o) => o.id === draft.destinationCountryId) && (
                      <option value={draft.destinationCountryId}>{draft.destinationCountryName ? destinationCountryName(draft.destinationCountryId, lang) : draft.destinationCountryId}</option>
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
                  {fieldErrorNote("wpk-destination")}
                </label>
                <div className="wpk-price-cell">
                  {/* A car has one price; pieces are priced one by one above, and add up. */}
                  {carFieldsVisible && (
                    <label className="lst-field"><span>Price ($)</span><input id="wpk-price" {...invalidProps("wpk-price")} inputMode="decimal" value={draft.price} onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))} placeholder={moneyPlaceholder} />{fieldErrorNote("wpk-price")}</label>
                  )}
                  <label className="ctn-notify wpk-pay-arrival">
                    <input type="checkbox" checked={draft.payOnArrival} onChange={(e) => setDraft((d) => ({ ...d, payOnArrival: e.target.checked }))} />
                    <span>Pay on arrival</span>
                  </label>
                </div>
              </div>

              {!editingId && (
                <div className="wpk-intake-money">
                  <label className="ctn-notify wpk-pay-arrival">
                    <input
                      type="checkbox"
                      role="switch"
                      aria-checked={draft.money.received}
                      checked={draft.money.received}
                      disabled={busy || (!draft.money.received && !moneyAvailable)}
                      onChange={(e) => setDraft((d) => switchIntakeMoney(d, e.target.checked))}
                    />
                    <span>Money received now?</span>
                  </label>
                  {!draft.money.received && !moneyAvailable && <small className="lst-hint">Enter a price first to record money received now.</small>}
                  {draft.money.received && (
                    <div className="lst-form-grid wpk-payment-form">
                      <label className="lst-field"><span>Amount ($)</span>
                        <input id="wpk-money-amount" {...invalidProps("wpk-money-amount")} inputMode="decimal" value={draft.money.amount} onChange={(e) => setMoney({ amount: e.target.value })} placeholder={moneyPlaceholder} disabled={busy} />
                        {fieldErrorNote("wpk-money-amount")}
                      </label>
                      <label className="lst-field"><span>How it arrived</span>
                        <select id="wpk-money-method" {...invalidProps("wpk-money-method")} value={draft.money.method} disabled={busy} onChange={(e) => setMoney({ method: e.target.value as InvoicePaymentMethod })}>
                          {INVOICE_PAYMENT_METHODS.map((m) => (<option key={m} value={m}>{INVOICE_PAYMENT_METHOD_LABELS[m]}</option>))}
                        </select>
                        {fieldErrorNote("wpk-money-method")}
                      </label>
                      <label className="lst-field"><span>Received by</span>
                        <select id="wpk-received-by" {...invalidProps("wpk-received-by")} value={draft.money.receivedByStaffId} disabled={busy} onChange={(e) => setMoney({ receivedByStaffId: e.target.value })}>
                          <ReceivedByOptions staffOptions={staffOptions} placeholder="Choose staff" />
                        </select>
                        {fieldErrorNote("wpk-received-by")}
                      </label>
                      <label className="lst-field wide"><span>Note</span>
                        <input value={draft.money.note} onChange={(e) => setMoney({ note: e.target.value })} placeholder="optional" disabled={busy} />
                      </label>
                    </div>
                  )}
                </div>
              )}

              <SenderIsReceiverBox checked={draft.senderIsReceiver} disabled={busy} onChange={(on) => { setCustomerPick(null); setCustomerMenuOpen(false); setDraft((d) => withSenderIsReceiver(d, on)); }} />
              {!draft.senderIsReceiver && (
              <div className="lst-form-grid">
                <label className="lst-field" style={{ position: "relative" }}><span>Customer</span>
                  <input id="wpk-customer-name" {...invalidProps("wpk-customer-name")} value={draft.customerName} placeholder="optional" autoComplete="off" onFocus={() => setCustomerMenuOpen(true)} onBlur={() => window.setTimeout(() => setCustomerMenuOpen(false), 150)} onChange={(e) => { setCustomerPick(null); setCustomerMenuOpen(true); setDraft((d) => ({ ...d, customerName: e.target.value })); }} />
                  {customerMatches.length > 0 && (
                    <ul className="lst-suggest" role="listbox" aria-label="Saved customers">
                      {customerMatches.map((c) => (
                        <li key={c.id} role="option" aria-selected={false}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickCustomer(c)}><strong>{c.name}</strong><small>{c.phone}</small></button></li>
                      ))}
                    </ul>
                  )}
                  {fieldErrorNote("wpk-customer-name")}
                </label>
                <ContactPhone
                  id="wpk-customer-phone"
                  label="Phone"
                  value={draft.customerPhone}
                  onChange={(value) => setDraft((d) => ({ ...d, customerPhone: value }))}
                  notify={draft.notifyCustomer}
                  onNotify={(value) => setDraft((d) => ({ ...d, notifyCustomer: value }))}
                  initialCountryCode={customerPhoneCountry}
                  other={{ id: "wpk-customer-phone2", value: draft.customerPhone2, onChange: (value) => setDraft((d) => ({ ...d, customerPhone2: value })), error: fieldError("wpk-customer-phone2") || undefined }}
                />
              </div>
              )}
              <div className="lst-form-grid">
                <label className="lst-field"><span>Receiver at destination</span><input id="wpk-receiver-name" {...invalidProps("wpk-receiver-name")} value={draft.receiverName} placeholder="The name written on it" onChange={(e) => setDraft((d) => ({ ...d, receiverName: e.target.value }))} />{fieldErrorNote("wpk-receiver-name")}</label>
                <ContactPhone
                  id="wpk-receiver-phone"
                  label="Receiver's phone"
                  value={draft.receiverPhone}
                  onChange={(value) => setDraft((d) => ({ ...d, receiverPhone: value }))}
                  notify={draft.notifyReceiver}
                  onNotify={(value) => setDraft((d) => ({ ...d, notifyReceiver: value }))}
                  initialCountryCode={receiverPhoneCountry}
                  other={{ id: "wpk-receiver-phone2", value: draft.receiverPhone2, onChange: (value) => setDraft((d) => ({ ...d, receiverPhone2: value })), error: fieldError("wpk-receiver-phone2") || undefined }}
                />
              </div>
              {!editingId && <p className="lst-hint">{copy.registerHint}</p>}
              {!editingId && <p className="lst-hint">All the pieces for one receiver are one package. Save &amp; add another keeps the sender, for a different receiver or country.</p>}
            </div>
            <footer className="lst-modal-foot wpk-foot">
              {/* Beside the buttons, not at the top of a scrolled body: a refusal or a confirmation is always in view. */}
              {draftError && <div className="lst-form-error wpk-foot-note" role="alert">{draftError}</div>}
              <CounterAlerts alerts={alerts} businessId={businessId} />
              <TextConsentAsk asks={textAsks} businessId={businessId} onChange={setTextAsks} onFlash={onFlash} />
              {addedThisSitting.length > 0 && (
                <p className="lst-hint wpk-foot-note" role="status" aria-live="polite">Added so far: <span data-no-translate>{addedThisSitting.join("; ")}</span>.</p>
              )}
              <button className="lst-btn ghost" type="button" disabled={busy} onClick={closeModal}>Cancel</button>
              {editingId ? (
                <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void save("save")}>
                  {busy ? <RefreshCw className="spin" size={16} /> : null}
                  {busy ? "Saving..." : "Save changes"}
                </button>
              ) : (
                <>
                  <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => void save("another")}>Save &amp; add another</button>
                  <button className="lst-btn ghost" type="button" disabled={busy} onClick={() => void save("save")}>Save without printing</button>
                  {/* The primary action: one label per piece. */}
                  <button className="lst-add" type="button" disabled={busy} aria-busy={busy} onClick={() => void save("print")}>
                    {busy ? <RefreshCw className="spin" size={16} /> : <Printer size={16} />}
                    {busy ? "Saving..." : <span data-no-translate>{savePrintLabelsText(labelCount, lang)}</span>}
                  </button>
                </>
              )}
            </footer>
          </div>
        </div>
      )}

      {modal === "payment" && paymentLine && (
        <PackagePaymentDialog
          businessId={businessId}
          line={paymentLine}
          group={paymentGroup}
          staffName={staffName}
          staffOptions={staffOptions}
          onClose={closeModal}
          onFlash={onFlash}
        />
      )}

      {modal === "labels" && labelLines.length > 0 && (
        <ContainerLabelsDialog
          businessId={businessId}
          lines={labelLines}
          line={labelLines.length === 1 ? labelLines[0] : undefined}
          onClose={closeModal}
        />
      )}
    </article>
  );
}

/**
 * The counter warning: WhatsApp could not deliver a just-saved package's
 * message. Staff check the number with the customer and fix it on the
 * package (the corrected number is sent the message by itself), or send it
 * again as it is.
 */
function CounterAlerts({ alerts, businessId, onFix }: {
  alerts: readonly CounterAlert[];
  businessId: string;
  onFix?: (lineId: string) => void;
}) {
  if (alerts.length === 0) return null;
  return (
    <div className="wpk-counter-alert" role="alert">
      <strong>WhatsApp could not reach this number</strong>
      <p>Check the number with the customer while they are here. A corrected number gets the message by itself.</p>
      <ul>
        {alerts.map((alert) => (
          <li key={`${alert.lineId}-${alert.who}`}>
            <span className="wpk-counter-who">{alert.who}</span>
            <span data-no-translate>{alert.phone || "—"}</span>
            {alert.trackingCode && <code data-no-translate>{alert.trackingCode}</code>}
            {alert.failure && <small data-no-translate>{alert.failure}</small>}
            <span className="wpk-counter-actions">
              {onFix && (
                <button type="button" className="ctn-wa-again-button" onClick={() => onFix(alert.lineId)}>
                  <Pencil size={11} aria-hidden="true" /> <span>Fix the number</span>
                </button>
              )}
              <SendAgainButton businessId={businessId} lineId={alert.lineId} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
