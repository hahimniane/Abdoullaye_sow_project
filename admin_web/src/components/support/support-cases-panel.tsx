"use client";

import { CustomerLanguageTag } from "@/components/customer-language-tag";
import { conversationLanguage } from "@/lib/customer-language";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  History,
  ImagePlus,
  LifeBuoy,
  Lock,
  MessageCircle,
  Package,
  Paperclip,
  RotateCcw,
  RefreshCw,
  Send,
  ShieldQuestion,
  UserCheck,
} from "lucide-react";

import { LoadMoreButton } from "@/components/show-more";
import { AttachmentPreview } from "@/components/support/attachment-preview";
import {
  InboxModeSwitch,
  StoppedUpdatesTag,
  WhatsAppBadge,
  WhatsAppStatePill,
  WhatsAppThread,
  type WhatsAppRequest,
} from "@/components/support/whatsapp-thread";
import { UserText } from "@/components/user-text";
import { db, functions } from "@/lib/firebase";
import { asDate, currentLocale, formatDate, formatMoney, text } from "@/lib/format";
import {
  inferSupportMessageType,
  uploadSupportAttachmentFile,
  type SupportAttachmentPayload,
} from "@/lib/support-attachments";
import {
  SUPPORT_CASES_PAGE_SIZE,
  supportCasesQuerySpec,
  type SupportInboxView,
} from "@/lib/support-cases-query";
import { usePagedQuery } from "@/lib/use-paged-query";
import {
  confirmImportantAction,
  type ActionConfirmationOptions,
  type ActionRunner,
} from "@/lib/action-confirmation";
import { executeSupportAction } from "@/lib/support-action";
import {
  WHATSAPP_FILTERS,
  isWhatsAppCase,
  whatsappFilterCounts,
  whatsappFilterMatches,
  whatsappInboxLabel,
  type WhatsAppFilter,
} from "@/lib/whatsapp-conversations";
import {
  previewWhatsAppCall,
  previewWhatsAppMessages,
  previewWhatsAppThreads,
} from "@/lib/whatsapp-preview";
import type { FirestoreRow } from "@/types/admin";

export type SupportCasesPanelProps = {
  scope: "business" | "admin";
  businessId?: string;
  currentUid: string;
  currentName?: string;
  canReply: boolean;
  enabled?: boolean;
  runAction?: ActionRunner;
  /** Open this thread when a notification names it. */
  caseId?: string;
  /**
   * Business staff without the Support permission: they answer WhatsApp
   * (everyone at the business does) and see only those conversations.
   */
  whatsappOnly?: boolean;
  /** Admin: open on the WhatsApp view (a WhatsApp notification). */
  initialView?: SupportInboxView;
  /** Business scope: open on WhatsApp conversations (Today's waiting card). */
  initialChannel?: "all" | "whatsapp";
  /** The signed-in person's name on WhatsApp (chatDisplayName, else first name). */
  chatName?: string;
  /** Local preview: sample conversations, nothing read or sent. */
  previewMode?: boolean;
};

// Business owners/staff escalate to admins when they cannot resolve a
// case themselves. The reasons mirror the backend's urgent-escalation list so
// the admin queue is prioritized correctly.
const escalationReasons: Array<{ id: string; label: string }> = [
  { id: "no_response", label: "Customer unresponsive" },
  { id: "payment_no_service", label: "Payment dispute" },
  { id: "business_unreachable", label: "Need admin decision" },
  { id: "fraud", label: "Suspected fraud" },
  { id: "safety", label: "Safety concern" },
  { id: "unresolved", label: "Other / cannot resolve" },
];

const RESOLVED_STATUSES = new Set(["resolved", "closed"]);

function formatDateTime(value: unknown): string {
  const date = asDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(currentLocale(), {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function activityMs(row: FirestoreRow): number {
  const date =
    asDate(row.lastMessageAt) ?? asDate(row.updatedAt) ?? asDate(row.createdAt);
  return date ? date.getTime() : 0;
}

function statusLabel(value: unknown): string {
  return text(value, "open")
    .split(/[_-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function roleLabel(role: string): string {
  if (role === "admin") return "Admin";
  if (role === "business") return "Business";
  if (role === "customer") return "Customer";
  return role || "System";
}

function rowFromSnapshot(item: QueryDocumentSnapshot<DocumentData>): FirestoreRow {
  return { id: item.id, _path: item.ref.path, ...item.data() };
}

function useSupportCases(
  scope: "business" | "admin",
  businessId: string,
  enabled: boolean,
  caseId: string,
  view: SupportInboxView,
  previewMode: boolean,
): {
  rows: FirestoreRow[];
  loading: boolean;
  /** The deep-linked case is not in the loaded pages and is still being read. */
  resolvingLink: boolean;
  loadingMore: boolean;
  error: string;
  hasMore: boolean;
  loadMore: () => void;
} {
  const active = enabled && !previewMode && !(scope === "business" && !businessId);
  const spec = supportCasesQuerySpec(scope, businessId, view);
  const paged = usePagedQuery({
    source: active ? { path: ["supportCases"] } : null,
    filters: spec.filters,
    orderBy: spec.orderBy,
    pageSize: SUPPORT_CASES_PAGE_SIZE,
    enabled: active,
  });
  // A notification can name a case older than the loaded pages; listen to
  // that one case so the deep link always opens it.
  const linkedMissing = Boolean(
    active && caseId && !paged.loading && !paged.rows.some((row) => row.id === caseId),
  );
  const [linked, setLinked] = useState<{ id: string; row: FirestoreRow | null }>(
    { id: "", row: null },
  );
  useEffect(() => {
    if (!linkedMissing) return undefined;
    return onSnapshot(
      doc(db, "supportCases", caseId),
      (snapshot) => setLinked({
        id: caseId,
        row: snapshot.exists()
          ? { id: snapshot.id, _path: snapshot.ref.path, ...snapshot.data() }
          : null,
      }),
      () => setLinked({ id: caseId, row: null }),
    );
  }, [caseId, linkedMissing]);
  const linkedRow = linkedMissing && linked.id === caseId ? linked.row : null;
  const resolvingLink = linkedMissing && linked.id !== caseId;

  const rows = useMemo(() => {
    const base = previewMode
      ? (previewWhatsAppThreads(scope, view) as FirestoreRow[])
      : linkedRow ? [...paged.rows, linkedRow] : paged.rows;
    return base.slice().sort((a, b) => activityMs(b) - activityMs(a));
  }, [paged.rows, linkedRow, previewMode, scope, view]);

  return {
    rows,
    loading: active && paged.loading,
    resolvingLink,
    loadingMore: paged.loadingMore,
    error: paged.error,
    hasMore: paged.hasMore,
    loadMore: paged.loadMore,
  };
}

function useSupportMessages(
  caseId: string,
  uid: string,
  previewMode = false,
): { rows: FirestoreRow[]; loading: boolean; error: string } {
  const [rows, setRows] = useState<FirestoreRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (previewMode) {
      setRows(previewWhatsAppMessages(caseId) as FirestoreRow[]);
      setLoading(false);
      setError("");
      return;
    }
    if (!caseId) {
      setRows([]);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    const unsubscribe = onSnapshot(
      query(
        collection(db, "supportCases", caseId, "messages"),
        // Oldest-first for reading, but the window is the NEWEST 200: with
        // limit() a long thread froze at its first 200 messages and every
        // new reply was invisible to whoever opened it.
        orderBy("createdAt", "asc"),
        limitToLast(200),
      ),
      (snapshot) => {
        const next = snapshot.docs.map(rowFromSnapshot).filter((row) => {
          const deleted = row.deletedForUsers;
          if (deleted && typeof deleted === "object") {
            return (deleted as Record<string, unknown>)[uid] !== true;
          }
          return true;
        });
        setRows(next);
        setLoading(false);
        setError("");
      },
      (snapshotError) => {
        setRows([]);
        setError(snapshotError.message);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [caseId, uid, previewMode]);

  return { rows, loading, error };
}

function useSupportInternalNotes(caseId: string, enabled: boolean): FirestoreRow[] {
  const [rows, setRows] = useState<FirestoreRow[]>([]);
  useEffect(() => {
    if (!caseId || !enabled) {
      setRows([]);
      return;
    }
    const unsubscribe = onSnapshot(
      query(
        collection(db, "supportCases", caseId, "internalNotes"),
        orderBy("createdAt", "desc"),
        limit(80),
      ),
      (snapshot) => setRows(snapshot.docs.map(rowFromSnapshot)),
      () => setRows([]),
    );
    return unsubscribe;
  }, [caseId, enabled]);
  return rows;
}

function useSupportTimeline(caseId: string): FirestoreRow[] {
  const [rows, setRows] = useState<FirestoreRow[]>([]);
  useEffect(() => {
    if (!caseId) {
      setRows([]);
      return;
    }
    const unsubscribe = onSnapshot(
      query(
        collection(db, "supportCases", caseId, "timeline"),
        orderBy("createdAt", "desc"),
        limit(60),
      ),
      (snapshot) => setRows(snapshot.docs.map(rowFromSnapshot)),
      () => setRows([]),
    );
    return unsubscribe;
  }, [caseId]);
  return rows;
}

// One-shot fetch of the linked transaction so an admin can see the order context
// behind an escalated case. Read access is already granted to the responsible
// business and admins by the per-collection Firestore rules.
function useRelatedRecord(collectionName: string, relatedId: string): {
  record: FirestoreRow | null;
  loading: boolean;
  error: string;
} {
  const [record, setRecord] = useState<FirestoreRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!collectionName || !relatedId) {
      setRecord(null);
      setError("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    getDoc(doc(db, collectionName, relatedId))
      .then((snap) => {
        if (cancelled) return;
        setRecord(snap.exists() ? { id: snap.id, ...snap.data() } : null);
        setError(snap.exists() ? "" : "Linked order not found.");
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [collectionName, relatedId]);
  return { record, loading, error };
}

// Display name for a message/event actor, respecting who's viewing. Customers
// are handled in the Flutter app; here a business must not see an individual
// admin's name (they see "Laawol support"), while admins see real names for
// accountability.
function actorDisplayName(
  role: string,
  name: string,
  scope: "business" | "admin",
): string {
  if (role === "admin" && scope === "business") return "Laawol support";
  return text(name, role === "admin" ? "Laawol support" : "User");
}

// Curated fields shown in the order-context panel across the supported
// transaction types. Only those present on the record are rendered.
const CONTEXT_FIELDS: Array<{ key: string; label: string; money?: boolean; date?: boolean; status?: boolean }> = [
  { key: "trackingCode", label: "Tracking" },
  { key: "status", label: "Status", status: true },
  { key: "paymentStatus", label: "Payment", status: true },
  { key: "price", label: "Amount", money: true },
  { key: "amount", label: "Amount", money: true },
  { key: "depositAmount", label: "Deposit", money: true },
  { key: "quantity", label: "Quantity" },
  { key: "senderName", label: "Sender" },
  { key: "receiverName", label: "Receiver" },
  { key: "buyerName", label: "Buyer" },
  { key: "destinationCountryName", label: "Destination" },
  { key: "pickupAddress", label: "Pickup" },
  { key: "createdAt", label: "Created", date: true },
];

// Human-readable verb phrase for a timeline event, written to read after the
// actor's name ("Alice replied"). Add a matching french-dom entry for each.
function eventLabel(type: string): string {
  switch (type) {
    case "created": return "opened the case";
    case "reopened": return "reopened the case";
    case "message_sent": return "replied";
    case "attachment_uploaded": return "shared an attachment";
    case "assigned": return "claimed the case";
    case "escalated": return "escalated to admin";
    case "evidence_requested": return "requested more info";
    case "resolved": return "resolved the case";
    case "internal_note_added": return "added an internal note";
    default: return type.replace(/_/g, " ");
  }
}

export function SupportCasesPanel({
  scope,
  businessId = "",
  currentUid,
  currentName,
  canReply,
  enabled: enabledOverride,
  runAction,
  caseId = "",
  whatsappOnly = false,
  initialView = "cases",
  initialChannel = "all",
  chatName = "",
  previewMode = false,
}: SupportCasesPanelProps) {
  const enabled =
    enabledOverride ?? (scope === "admin" ? true : Boolean(businessId));
  // Admin: the escalated cases or every WhatsApp conversation (a query
  // each). Business: everything, or only WhatsApp for staff without the
  // Support permission (the only query the rules allow them).
  const [adminView, setAdminView] = useState<SupportInboxView>(initialView);
  const view: SupportInboxView = scope === "admin"
    ? adminView
    : whatsappOnly ? "whatsapp" : "cases";
  const {
    rows,
    loading,
    resolvingLink,
    loadingMore,
    error,
    hasMore,
    loadMore,
  } = useSupportCases(scope, businessId, enabled || previewMode, caseId, view, previewMode);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  // Business with the Support permission: every case, or just WhatsApp.
  const [channel, setChannel] = useState<"all" | "whatsapp">(initialChannel);
  const [waFilter, setWaFilter] = useState<WhatsAppFilter>("needs_reply");
  const [showPlatformRequest, setShowPlatformRequest] = useState(false);
  const [platformDraft, setPlatformDraft] = useState({
    priority: "normal",
    subject: "",
    message: "",
  });
  const [busyAction, setBusyAction] = useState("");
  const [localError, setLocalError] = useState("");
  const platformErrorRef = useRef<HTMLDivElement>(null);
  // The list shows WhatsApp conversations only, with their state filter.
  const whatsappList = view === "whatsapp" || channel === "whatsapp";

  const waCounts = useMemo(
    () => (whatsappList ? whatsappFilterCounts(rows) : null),
    [rows, whatsappList],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (whatsappList) {
        if (!isWhatsAppCase(row)) return false;
        if (!whatsappFilterMatches(row, waFilter)) return false;
      } else {
        const status = text(row.status, "open").toLowerCase();
        if (!showResolved && RESOLVED_STATUSES.has(status)) return false;
      }
      if (!term) return true;
      const haystack = [
        row.subject,
        row.relatedLabel,
        row.customerName,
        row.customerEmail,
        row.businessName,
        row.lastMessage,
        row.whatsappPhone,
        row.suggestedBusinessName,
      ]
        .map((value) => text(value, "").toLowerCase())
        .join(" ");
      return haystack.includes(term);
    });
  }, [rows, search, showResolved, whatsappList, waFilter]);

  useEffect(() => {
    if (!selectedId) return;
    if (rows.some((row) => row.id === selectedId)) return;
    // A notification can name a case before the list snapshot arrives.
    // Keep that selection until we know the list does not contain it.
    if (caseId && selectedId === caseId && (loading || resolvingLink || rows.length === 0)) {
      return;
    }
    setSelectedId("");
  }, [rows, selectedId, caseId, loading, resolvingLink]);

  useEffect(() => {
    if (!caseId) return;
    setSelectedId(caseId);
    setShowResolved(true);
    setWaFilter("all");
    setSearch("");
    if (scope === "admin") setAdminView(initialView);
  }, [caseId, initialView, scope]);

  const selectedCase = rows.find((row) => row.id === selectedId) ?? null;

  useEffect(() => {
    if (showPlatformRequest && localError) {
      platformErrorRef.current?.focus();
    }
  }, [localError, showPlatformRequest]);

  async function call(
    label: string,
    name: string,
    payload: Record<string, unknown>,
    options?: ActionConfirmationOptions,
    onResult?: (data: unknown) => void,
  ): Promise<boolean> {
    if (busyAction) return false;
    // A confirmation is asked here when no console runner asks it.
    if (options?.confirm && (!runAction || previewMode)) {
      if (!(await confirmImportantAction(options.confirm, options.confirmFr))) return false;
    }
    const action = async () => {
      const result = previewMode
        ? { data: await previewWhatsAppCall(name, payload) }
        : await httpsCallable(functions, name)(payload);
      onResult?.(result.data);
    };
    // The preview never reaches the console's runner (it would not run the
    // action), so the panel shows the sample answer itself.
    const runner = previewMode ? undefined : runAction;
    setLocalError("");
    setBusyAction(label);
    try {
      const result = options && runner
        ? await executeSupportAction(
            label,
            action,
            async (actionLabel, trackedAction) => {
              await runner(actionLabel, trackedAction, options);
            },
          )
        : await executeSupportAction(label, action, runner);
      if (!result.completed && result.error) {
        setLocalError(result.error);
      }
      return result.completed;
    } finally {
      setBusyAction("");
    }
  }

  // A read for a header (the customer's packages, the inbox mode): no busy
  // state, no toast.
  const request = useCallback<WhatsAppRequest>(
    async (name, payload) => previewMode
      ? previewWhatsAppCall(name, payload)
      : (await httpsCallable(functions, name)(payload)).data,
    [previewMode],
  );

  const uploadFile = useCallback(
    async (file: File): Promise<SupportAttachmentPayload> => {
      if (!previewMode) {
        return uploadSupportAttachmentFile({ caseId: selectedId, uploaderUid: currentUid, file });
      }
      const mimeType = file.type || "application/octet-stream";
      return {
        caseId: selectedId,
        fileUrl: "",
        filePath: `support_cases/${selectedId}/${currentUid}/preview`,
        fileName: file.name,
        mimeType,
        fileSize: file.size,
        messageType: inferSupportMessageType(mimeType),
      };
    },
    [currentUid, previewMode, selectedId],
  );


  async function createPlatformRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subject = platformDraft.subject.trim();
    const message = platformDraft.message.trim();
    if (!subject || !message || !businessId) return;
    const completed = await call("Admin support case opened", "createBusinessPlatformSupportCase", {
      businessId,
      subject,
      message,
      priority: platformDraft.priority,
    });
    if (!completed) return;
    setPlatformDraft({ priority: "normal", subject: "", message: "" });
    setShowPlatformRequest(false);
  }

  function closePlatformRequest() {
    if (busyAction === "Admin support case opened") return;
    setShowPlatformRequest(false);
    setLocalError("");
  }

  const title = scope === "admin"
    ? view === "whatsapp" ? "WhatsApp conversations" : "Escalated support"
    : "Support";
  const subtitle = scope === "admin"
    ? view === "whatsapp"
      ? "Every conversation on Laawol's WhatsApp number, for every business."
      : "Cases customers or businesses escalated to the admin team."
    : whatsappOnly
      ? "Answer customers who write to you on WhatsApp."
      : "Manage customer order conversations and reach the admin team from one support inbox.";

  return (
    <section className="lst">
      <header className="lst-head">
        <div className="lst-head-text">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="lst-head-actions">
          {scope === "business" && canReply && !whatsappOnly && (
            <button className="lst-add" type="button" disabled={Boolean(busyAction)} onClick={() => {
              setLocalError("");
              setShowPlatformRequest(true);
            }}>
              <Send size={15} /> New admin request
            </button>
          )}
          {!whatsappList && (
            <label className="sup-toggle">
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(event) => setShowResolved(event.target.checked)}
              />
              Show resolved
            </label>
          )}
        </div>
      </header>

      {(scope === "admin" || (!whatsappOnly && scope === "business")) && (
        <div className="wa-views" role="tablist" aria-label="Support lists">
          {scope === "admin" ? (
            <>
              <button type="button" role="tab" aria-selected={adminView === "cases"} className={adminView === "cases" ? "active" : ""} onClick={() => { setAdminView("cases"); setSelectedId(""); }}>
                <LifeBuoy size={13} /> Escalated
              </button>
              <button type="button" role="tab" aria-selected={adminView === "whatsapp"} className={adminView === "whatsapp" ? "active" : ""} onClick={() => { setAdminView("whatsapp"); setSelectedId(""); }}>
                <MessageCircle size={13} /> WhatsApp
              </button>
            </>
          ) : (
            <>
              <button type="button" role="tab" aria-selected={channel === "all"} className={channel === "all" ? "active" : ""} onClick={() => setChannel("all")}>
                <LifeBuoy size={13} /> All cases
              </button>
              <button type="button" role="tab" aria-selected={channel === "whatsapp"} className={channel === "whatsapp" ? "active" : ""} onClick={() => setChannel("whatsapp")}>
                <MessageCircle size={13} /> WhatsApp
              </button>
            </>
          )}
        </div>
      )}

      {scope === "admin" && view === "whatsapp" && (
        <InboxModeSwitch request={request} onCall={call} busyAction={busyAction} canChange={canReply} />
      )}

      {previewMode && <div className="info-band">Preview: sample conversations. Nothing is sent.</div>}
      {(error || localError) && <div className="error-box">{error || localError}</div>}

      <div className="sup-layout">
        <aside className="sup-inbox">
          <input
            className="sup-search"
            placeholder="Search cases…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {whatsappList && waCounts && (
            <div className="wa-filters" role="group" aria-label="Conversation state">
              {WHATSAPP_FILTERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={waFilter === option.id}
                  className={waFilter === option.id ? "active" : ""}
                  onClick={() => setWaFilter(option.id)}
                >
                  <span>{option.label}</span>
                  <span className="wa-filter-count" data-no-translate>{waCounts[option.id]}</span>
                </button>
              ))}
            </div>
          )}
          {loading && <div className="empty-state">Loading…</div>}
          {!loading && filtered.length === 0 && (
            <div className="lst-empty">
              <div className="lst-empty-icon">{whatsappList ? <MessageCircle size={26} /> : <LifeBuoy size={26} />}</div>
              <h3>{whatsappList ? "No WhatsApp conversations" : "No support cases"}</h3>
              <p>
                {whatsappList
                  ? "Conversations appear here when customers write to the WhatsApp number."
                  : scope === "admin"
                    ? "Escalated cases will appear here."
                    : "Customer order cases and admin help requests will appear here."}
              </p>
            </div>
          )}
          <div className="sup-inbox-list">
            {filtered.map((row) => {
              const whatsapp = isWhatsAppCase(row);
              const status = text(row.status, "open").toLowerCase();
              const unresolved = !RESOLVED_STATUSES.has(status);
              const unread = Number(row.unreadCount) || 0;
              const inbox = whatsapp ? whatsappInboxLabel(row) : null;
              return (
                <button
                  key={row.id}
                  type="button"
                  className={`sup-inbox-item ${row.id === selectedId ? "active" : ""} ${whatsapp ? "wa-item" : ""}`}
                  onClick={() => setSelectedId(row.id)}
                >
                  <div className="sup-inbox-top">
                    <strong>
                      {whatsapp
                        ? <UserText value={row.customerName} fallback="Customer" />
                        : text(row.subject, "") ? <UserText value={row.subject} /> : text(row.relatedLabel, "Support case")}
                    </strong>
                    {whatsapp ? (
                      <WhatsAppStatePill row={row} />
                    ) : (
                      <span className={`status-pill compact ${unresolved ? "warning" : ""}`}>
                        {statusLabel(row.status)}
                      </span>
                    )}
                  </div>
                  <span className="sup-inbox-sub">
                    {whatsapp ? (
                      <>
                        <WhatsAppBadge /> <span data-no-translate>{text(row.whatsappPhone, "")}</span>
                        {scope === "admin" && inbox && (
                          <>
                            {" · "}
                            {inbox.isLaawol ? <>Laawol</> : <UserText value={inbox.owner} fallback="Business" />}
                            {inbox.suggested && <> · <span>Belongs to</span> <UserText value={inbox.suggested} /></>}
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <CaseAudience row={row} />
                        {scope === "admin" ? <> · <UserText value={row.businessName} fallback="Business" /></> : ""}
                      </>
                    )}
                  </span>
                  <span className="sup-inbox-preview"><UserText value={row.lastMessage} fallback="No messages yet" /></span>
                  <span className="sup-inbox-foot">
                    <span className="sup-inbox-time">{formatDateTime(row.lastMessageAt ?? row.updatedAt)}</span>
                    <CustomerLanguageTag language={conversationLanguage(row)} />
                    {whatsapp && row.updatesStopped === true && <StoppedUpdatesTag />}
                    {whatsapp && unread > 0 && whatsappFilterMatches(row, "needs_reply") && (
                      <span className="wa-unread" title="Unread messages" data-no-translate>{unread}</span>
                    )}
                    {!whatsapp && scope === "admin" && text(row.assignedAdminUid, "") && (
                      <span className="sup-inbox-claim">
                        <UserCheck size={11} />
                        {text(row.assignedAdminUid, "") === currentUid ? "You" : "Claimed"}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {!previewMode && <LoadMoreButton hasMore={hasMore} loading={loadingMore} onLoadMore={loadMore} />}
        </aside>

        <div className="sup-thread-wrap">
          {selectedCase && isWhatsAppCase(selectedCase) ? (
            <WhatsAppThreadContainer
              key={selectedCase.id}
              scope={scope}
              supportCase={selectedCase}
              currentUid={currentUid}
              canAnswer={scope === "business" ? true : canReply}
              onCall={call}
              request={request}
              busyAction={busyAction}
              chatName={chatName}
              uploadFile={uploadFile}
              previewMode={previewMode}
              onHandedOver={(nextId) => {
                // Laawol sees every conversation: follow it. A business
                // keeps its own (now done) thread.
                if (scope === "admin") {
                  setAdminView("whatsapp");
                  setWaFilter("all");
                  setSelectedId(nextId);
                }
              }}
            />
          ) : selectedCase ? (
            <SupportThread
              key={selectedCase.id}
              scope={scope}
              supportCase={selectedCase}
              currentUid={currentUid}
              currentName={text(currentName, "Support")}
              canReply={canReply}
              onCall={call}
              busyAction={busyAction}
            />
          ) : (
            <div className="sup-thread-empty">
              <MessageCircle size={30} />
              <p>{whatsappList ? "Select a conversation to read it and reply." : "Select a case to read the conversation and reply."}</p>
            </div>
          )}
        </div>
      </div>
      {showPlatformRequest && scope === "business" && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="new-admin-request-title" onClick={closePlatformRequest}>
          <div className="lst-modal" style={{ maxWidth: 560 }} onClick={(event) => event.stopPropagation()}>
            <header className="lst-modal-head">
              <h3 id="new-admin-request-title">New admin request</h3>
              <button className="lst-icon-btn" type="button" disabled={busyAction === "Admin support case opened"} onClick={closePlatformRequest} aria-label="Close">x</button>
            </header>
            <form onSubmit={createPlatformRequest}>
              <div className="lst-modal-body">
                {localError && (
                  <div
                    ref={platformErrorRef}
                    className="error-box"
                    role="alert"
                    tabIndex={-1}
                  >
                    {localError}
                  </div>
                )}
                <div className="lst-form-grid">
                  <label className="lst-field">
                    <span>Priority</span>
                    <select
                      value={platformDraft.priority}
                      onChange={(event) => setPlatformDraft((current) => ({ ...current, priority: event.target.value }))}
                    >
                      <option value="normal">Normal</option>
                      <option value="urgent">Urgent</option>
                      <option value="blocked">Blocked</option>
                    </select>
                  </label>
                  <label className="lst-field wide">
                    <span>Subject</span>
                    <input
                      required
                      value={platformDraft.subject}
                      onChange={(event) => setPlatformDraft((current) => ({ ...current, subject: event.target.value }))}
                      placeholder="What do you need from the admin team?"
                    />
                  </label>
                  <label className="lst-field wide">
                    <span>Message</span>
                    <textarea
                      required
                      rows={4}
                      value={platformDraft.message}
                      onChange={(event) => setPlatformDraft((current) => ({ ...current, message: event.target.value }))}
                      placeholder="Add the details, order reference, payout issue, or policy question."
                    />
                  </label>
                </div>
              </div>
              <footer className="lst-modal-foot">
                <button className="lst-btn ghost" type="button" disabled={busyAction === "Admin support case opened"} onClick={closePlatformRequest}>Cancel</button>
                <button className="lst-add" type="submit" disabled={Boolean(busyAction) || !businessId || !platformDraft.subject.trim() || !platformDraft.message.trim()}>
                  {busyAction === "Admin support case opened" ? <RefreshCw className="spin" size={15} /> : <Send size={15} />}
                  {busyAction === "Admin support case opened" ? "Sending..." : "Send request"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Reads a WhatsApp conversation's messages (newest 200, live) and marks it
 * read, then hands them to the WhatsApp thread view.
 */
function WhatsAppThreadContainer({
  currentUid,
  previewMode,
  supportCase,
  ...rest
}: Omit<Parameters<typeof WhatsAppThread>[0], "messages" | "loading" | "error"> & {
  currentUid: string;
  previewMode: boolean;
}) {
  const caseId = supportCase.id;
  const { rows: messages, loading, error } = useSupportMessages(caseId, currentUid, previewMode);
  useEffect(() => {
    if (previewMode || !caseId || messages.length === 0) return;
    httpsCallable(functions, "markSupportCaseRead")({ caseId }).catch(() => {});
  }, [caseId, messages.length, previewMode]);
  return <WhatsAppThread {...rest} supportCase={supportCase} messages={messages} loading={loading} error={error} />;
}

function isBusinessPlatformCase(row: FirestoreRow): boolean {
  return text(row.caseType, "") === "business_platform";
}

/** Who the case is with; a customer's own name is kept as typed. */
function CaseAudience({ row }: { row: FirestoreRow }) {
  if (isBusinessPlatformCase(row)) return <>Admin help</>;
  return <UserText value={row.customerName ?? row.customerEmail} fallback="Customer" />;
}

function SupportThread({
  scope,
  supportCase,
  currentUid,
  currentName,
  canReply,
  onCall,
  busyAction,
}: {
  scope: "business" | "admin";
  supportCase: FirestoreRow;
  currentUid: string;
  currentName: string;
  canReply: boolean;
  onCall: (
    label: string,
    name: string,
    payload: Record<string, unknown>,
    options?: ActionConfirmationOptions,
  ) => Promise<boolean>;
  busyAction: string;
}) {
  const caseId = supportCase.id;
  const { rows: messages, loading, error } = useSupportMessages(caseId, currentUid);
  const internalNotes = useSupportInternalNotes(caseId, scope === "admin");
  const timeline = useSupportTimeline(caseId);
  const [reply, setReply] = useState("");
  const [escalateReason, setEscalateReason] = useState(escalationReasons[0].id);
  const [showEscalate, setShowEscalate] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [internalNote, setInternalNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const status = text(supportCase.status, "open").toLowerCase();
  const isResolved = RESOLVED_STATUSES.has(status);
  const isEscalated = text(supportCase.escalationStatus, "") === "escalated";

  // Soft ownership: the case records who claimed it (assignedAdminUid). We make
  // that visible to every admin and warn (not block) before a different admin
  // replies. The claimer's name comes from the most recent "assigned" timeline
  // event — written whenever someone claims/takes over — so this stays
  // frontend-only with no backend change.
  const assignedUid = text(supportCase.assignedAdminUid, "");
  const claimedByMe = Boolean(assignedUid) && assignedUid === currentUid;
  const claimedByOther = Boolean(assignedUid) && !claimedByMe;
  const claimerName = (() => {
    const ev = timeline.find(
      (row) => text(row.type, "") === "assigned" &&
        (text(row.actorUid, "") === assignedUid || !assignedUid),
    );
    return text(ev?.actorName, "another admin");
  })();

  // Mark the case read for this participant whenever a new message arrives.
  useEffect(() => {
    if (!caseId || messages.length === 0) return;
    httpsCallable(functions, "markSupportCaseRead")({ caseId }).catch(() => {});
  }, [caseId, messages.length]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length, caseId]);

  async function send() {
    const content = reply.trim();
    if (!content) return;
    await onCall("Reply sent", "sendSupportMessage", { caseId, content, messageType: "text" });
    setReply("");
  }

  async function requestInfo() {
    const note = reply.trim();
    await onCall(
      "More information requested",
      "requestSupportEvidence",
      {
        caseId,
        ...(note ? { note } : {}),
      },
      {
        confirm:
          "Request more information on this support case?",
        confirmFr:
          "Demander plus d’informations sur ce dossier de support ?",
      },
    );
    setReply("");
  }

  async function resolve() {
    const note = reply.trim();
    await onCall(
      "Case resolved",
      "resolveSupportCase",
      {
        caseId,
        outcome: "resolved",
        ...(note ? { note } : {}),
      },
      {
        confirm:
          "Resolve this support case?",
        confirmFr:
          "Résoudre ce dossier de support ?",
      },
    );
    setReply("");
  }

  async function reopen() {
    await onCall(
      "Case reopened",
      "reopenSupportCase",
      { caseId },
      {
        confirm:
          "Reopen this support case?",
        confirmFr:
          "Rouvrir ce dossier de support ?",
      },
    );
  }

  async function escalate() {
    const note = reply.trim();
    await onCall(
      "Escalated to admin",
      "escalateSupportCase",
      {
        caseId,
        reason: escalateReason,
        ...(note ? { note } : {}),
      },
      {
        confirm:
          "Escalate this case to the admin team?",
        confirmFr:
          "Transférer ce dossier à l’équipe admin ?",
      },
    );
    setReply("");
    setShowEscalate(false);
  }

  async function claim() {
    await onCall(
      "Case claimed",
      "assignSupportCase",
      { caseId },
      {
        confirm:
          claimedByOther
            ? `Take over this case from ${claimerName}?`
            : "Claim this support case?",
        confirmFr:
          claimedByOther
            ? `Reprendre ce dossier à ${claimerName} ?`
            : "Prendre en charge ce dossier de support ?",
      },
    );
  }

  async function addNote() {
    const note = internalNote.trim();
    if (!note) return;
    await onCall("Internal note added", "addSupportInternalNote", { caseId, note });
    setInternalNote("");
  }

  async function uploadAttachment(rawFile: File | null | undefined) {
    if (!rawFile || uploading) return;
    setUploadError("");
    setUploading(true);
    try {
      const payload = await uploadSupportAttachmentFile({
        caseId,
        uploaderUid: currentUid,
        file: rawFile,
      });
      await onCall("Attachment sent", "uploadSupportAttachmentMetadata", {
        ...payload,
        ...(reply.trim() ? { caption: reply.trim() } : {}),
      });
      setReply("");
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="sup-thread">
      <header className="sup-thread-head">
        <div>
          <strong>{text(supportCase.subject, "") ? <UserText value={supportCase.subject} /> : text(supportCase.relatedLabel, "Support case")}</strong>
          <span className="sup-thread-meta">
            <CaseAudience row={supportCase} />
            {" · "}
            {isBusinessPlatformCase(supportCase)
              ? "Admin help"
              : text(supportCase.relatedLabel, text(supportCase.caseType, "Order"))}
            {scope === "admin" ? <> · <UserText value={supportCase.businessName} fallback="Business" /></> : ""}
          </span>
        </div>
        <div className="sup-thread-tags">
          <span className={`status-pill compact ${isResolved ? "" : "warning"}`}>
            {statusLabel(supportCase.status)}
          </span>
          <CustomerLanguageTag language={conversationLanguage(supportCase)} />
          {isEscalated && (
            <span className="status-pill compact warning">
              <AlertTriangle size={12} /> Escalated
            </span>
          )}
          {scope === "admin" && assignedUid && (
            <span className={`status-pill compact ${claimedByMe ? "claimed-me" : "claimed-other"}`}>
              <UserCheck size={12} /> {claimedByMe ? "Claimed by you" : `Claimed by ${claimerName}`}
            </span>
          )}
        </div>
      </header>

      {error && <div className="error-box">{error}</div>}

      <OrderContext supportCase={supportCase} scope={scope} />

      <div className="sup-messages" ref={scrollRef}>
        {loading && <div className="empty-state">Loading conversation…</div>}
        {!loading && messages.length === 0 && (
          <div className="empty-state">No messages in this case yet.</div>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} currentUid={currentUid} scope={scope} />
        ))}
      </div>

      <div className="sup-activity">
        <button
          className="sup-activity-toggle"
          type="button"
          onClick={() => setShowActivity((value) => !value)}
        >
          {showActivity ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <History size={14} /> Activity
          <span className="sup-activity-count">{timeline.length}</span>
        </button>
        {showActivity && (
          <ul className="sup-activity-list">
            {timeline.length === 0 && (
              <li className="sup-activity-empty">No recorded activity yet.</li>
            )}
            {timeline.map((event) => (
              <li className="sup-activity-row" key={event.id}>
                <span className="sup-activity-dot" />
                <span className="sup-activity-text">
                  <strong>
                    {scope === "business" && text(event.actorRole, "") === "admin"
                      ? "Laawol support"
                      : text(event.actorName, "Someone")}
                  </strong>{" "}
                  <span className="sup-activity-verb">{eventLabel(text(event.type, ""))}</span>
                  {text(event.reason, "") && (
                    <span className="sup-activity-reason"> · {statusLabel(event.reason)}</span>
                  )}
                </span>
                <span className="sup-activity-time">{formatDateTime(event.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {claimedByOther && (
        <div className="sup-claim-banner">
          <span className="sup-claim-banner-text">
            <UserCheck size={14} />
            <span>{`Claimed by ${claimerName}`}</span>
            <span className="sup-claim-banner-note">You can still reply.</span>
          </span>
          <button className="lst-btn ghost" type="button" onClick={claim}>
            <UserCheck size={14} /> Take over
          </button>
        </div>
      )}

      {scope === "admin" && (
        <div className="sup-notes">
          <div className="sup-notes-head">
            <Lock size={13} /> Internal notes (admin only)
          </div>
          {internalNotes.length === 0 && (
            <span className="sup-notes-empty">No internal notes yet.</span>
          )}
          {internalNotes.map((note) => (
            <div className="sup-note" key={note.id}>
              <span>{text(note.note, "")}</span>
              <small>{text(note.actorName, "Admin")} · {formatDateTime(note.createdAt)}</small>
            </div>
          ))}
          {canReply && (
            <div className="sup-note-form">
              <textarea
                rows={2}
                placeholder="Add a private note for the admin team..."
                value={internalNote}
                onChange={(event) => setInternalNote(event.target.value)}
              />
              <button className="lst-btn" type="button" disabled={Boolean(busyAction) || !internalNote.trim()} onClick={addNote}>
                {busyAction === "Internal note added" ? <RefreshCw className="spin" size={14} /> : <FileText size={14} />}
                {busyAction === "Internal note added" ? "Adding..." : "Add note"}
              </button>
            </div>
          )}
        </div>
      )}

      {canReply ? (
        <div className="sup-composer">
          <textarea
            rows={3}
            placeholder={isBusinessPlatformCase(supportCase) ? "Write a reply…" : "Write a reply to the customer..."}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
          />
          {uploadError && <div className="error-box">{uploadError}</div>}
          <div className="sup-composer-actions">
            <button className="lst-add" type="button" disabled={Boolean(busyAction) || !reply.trim() || uploading} onClick={send}>
              {busyAction === "Reply sent" ? <RefreshCw className="spin" size={15} /> : <Send size={15} />}
              {busyAction === "Reply sent" ? "Sending..." : "Send reply"}
            </button>
            <label className={`lst-btn ghost sup-attach ${uploading ? "is-busy" : ""}`}>
              <ImagePlus size={14} /> {uploading ? "Sending…" : "Photo"}
              <input
                type="file"
                accept="image/*,.heic,.heif"
                hidden
                disabled={uploading}
                onChange={(event) => {
                  void uploadAttachment(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <label className={`lst-btn ghost sup-attach ${uploading ? "is-busy" : ""}`}>
              <Paperclip size={14} /> File
              <input
                type="file"
                accept="image/*,.heic,.heif,video/*,audio/*,application/pdf,text/plain,.doc,.docx"
                hidden
                disabled={uploading}
                onChange={(event) => {
                  void uploadAttachment(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <button className="lst-btn ghost" type="button" disabled={Boolean(busyAction)} onClick={requestInfo}>
              {busyAction === "More information requested" ? <RefreshCw className="spin" size={14} /> : <ShieldQuestion size={14} />}
              {busyAction === "More information requested" ? "Requesting..." : "Request more info"}
            </button>
            {!isResolved ? (
              <button className="lst-btn ghost" type="button" disabled={Boolean(busyAction)} onClick={resolve}>
                {busyAction === "Case resolved" ? <RefreshCw className="spin" size={14} /> : <CheckCircle2 size={14} />}
                {busyAction === "Case resolved" ? "Resolving..." : "Mark resolved"}
              </button>
            ) : (
              <button className="lst-btn ghost" type="button" disabled={Boolean(busyAction)} onClick={reopen}>
                {busyAction === "Case reopened" ? <RefreshCw className="spin" size={14} /> : <RotateCcw size={14} />}
                {busyAction === "Case reopened" ? "Reopening..." : "Reopen"}
              </button>
            )}
            {scope === "admin" ? (
              !assignedUid && (
                <button className="lst-btn ghost" type="button" disabled={Boolean(busyAction)} onClick={claim}>
                  {busyAction === "Case claimed" ? <RefreshCw className="spin" size={14} /> : <UserCheck size={14} />}
                  {busyAction === "Case claimed" ? "Claiming..." : "Claim case"}
                </button>
              )
            ) : (
              !isEscalated && (
                <button
                  className="lst-btn ghost"
                  type="button"
                  onClick={() => setShowEscalate((value) => !value)}
                >
                  <AlertTriangle size={14} /> Escalate to admin
                </button>
              )
            )}
          </div>
          {showEscalate && scope === "business" && (
            <div className="sup-escalate">
              <label className="bar-field">
                <span>Reason</span>
                <select value={escalateReason} onChange={(event) => setEscalateReason(event.target.value)}>
                  {escalationReasons.map((reason) => (
                    <option key={reason.id} value={reason.id}>{reason.label}</option>
                  ))}
                </select>
              </label>
              <button className="lst-btn" type="button" disabled={Boolean(busyAction)} onClick={escalate}>
                {busyAction === "Escalated to admin" ? <RefreshCw className="spin" size={14} /> : <AlertTriangle size={14} />}
                {busyAction === "Escalated to admin" ? "Escalating..." : "Confirm escalation"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="info-band">You have read-only access to support cases.</div>
      )}
    </div>
  );
}

function OrderContext({
  supportCase,
  scope,
}: {
  supportCase: FirestoreRow;
  scope: "business" | "admin";
}) {
  if (isBusinessPlatformCase(supportCase)) {
    return (
      <div className="sup-order">
        <button className="sup-order-toggle" type="button">
          <Package size={14} /> Business context
          <span className="sup-order-label">
            <UserText value={supportCase.businessName ?? supportCase.relatedLabel} fallback="Business" />
          </span>
        </button>
        <div className="sup-order-body">
          <div className="sup-order-grid">
            <div className="sup-order-field">
              <span>Case type</span>
              <strong>Admin help</strong>
            </div>
            <div className="sup-order-field">
              <span>Business</span>
              <strong><UserText value={supportCase.businessName} fallback="Business" /></strong>
            </div>
          </div>
          <span className="sup-order-ref">business admin support</span>
        </div>
      </div>
    );
  }
  const collectionName = text(supportCase.relatedCollection, "");
  const relatedId = text(supportCase.relatedId, "");
  const { record, loading, error } = useRelatedRecord(collectionName, relatedId);
  const [open, setOpen] = useState(scope === "admin");

  const vehicle = record
    ? [record.vehicleYear, record.vehicleMake, record.vehicleModel]
        .map((v) => text(v, ""))
        .filter(Boolean)
        .join(" ")
    : "";
  const carTitle = text(record?.carTitle ?? record?.vehicleTitle, "");
  const fields = record
    ? CONTEXT_FIELDS.filter((f) => {
        const v = record[f.key];
        return v !== undefined && v !== null && String(v).trim() !== "";
      })
    : [];

  return (
    <div className="sup-order">
      <button className="sup-order-toggle" type="button" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Package size={14} /> Order context
        <span className="sup-order-label">
          {text(supportCase.relatedLabel, text(supportCase.caseType, "Order"))}
        </span>
      </button>
      {open && (
        <div className="sup-order-body">
          {loading && <span className="sup-order-empty">Loading order…</span>}
          {error && <span className="sup-order-empty">{error}</span>}
          {record && (
            <>
              <div className="sup-order-grid">
                {(carTitle || vehicle) && (
                  <div className="sup-order-field">
                    <span>Vehicle</span>
                    <strong>{carTitle || vehicle}</strong>
                  </div>
                )}
                {fields.map((f) => (
                  <div className="sup-order-field" key={f.key}>
                    <span>{f.label}</span>
                    <strong>
                      {f.money
                        ? formatMoney(record[f.key])
                        : f.date
                          ? formatDate(record[f.key])
                          : f.status
                            ? statusLabel(record[f.key])
                            : text(record[f.key], "—")}
                    </strong>
                  </div>
                ))}
              </div>
              <span className="sup-order-ref">
                {text(supportCase.caseType, "order").replace(/_/g, " ")} · {relatedId}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MessageBubble({
  message,
  currentUid,
  scope,
}: {
  message: FirestoreRow;
  currentUid: string;
  scope: "business" | "admin";
}) {
  const mine = text(message.senderId, "") === currentUid;
  const role = text(message.senderRole, "");
  const type = text(message.messageType, "text");
  const metadata = (message.metadata && typeof message.metadata === "object"
    ? message.metadata
    : {}) as Record<string, unknown>;
  const fileUrl = text(metadata.fileUrl, "");
  const fileName = text(metadata.fileName, "Attachment");
  const caption = text(metadata.caption, "");
  const isImage = type === "image" && Boolean(fileUrl);
  const senderDisplay = actorDisplayName(role, text(message.senderName, ""), scope);

  if (type === "system") {
    // Attribute system events (e.g. "more info requested") to the actor.
    return (
      <div className="bubble-system">
        <strong>{senderDisplay}</strong> · {text(message.content, "")}
      </div>
    );
  }

  return (
    <div className={`bubble ${mine ? "mine" : ""}`}>
      <div className="bubble-meta">
        <span>{text(message.senderName, "") && !(role === "admin" && scope === "business") ? <UserText value={senderDisplay} /> : senderDisplay}</span>
        <span className={`role-tag role-${role}`}>{roleLabel(role)}</span>
      </div>
      <AttachmentPreview fileName={fileName} fileUrl={fileUrl} isImage={isImage} />
      {Boolean(text(message.content, "")) && type !== "image" && (
        <span className="bubble-text" data-no-translate>{text(message.content, "")}</span>
      )}
      {isImage && Boolean(caption) && <span className="bubble-text" data-no-translate>{caption}</span>}
      <span className="bubble-time">
        {formatDateTime(message.createdAt)}
        {message.editedAt ? " · edited" : ""}
      </span>
    </div>
  );
}
