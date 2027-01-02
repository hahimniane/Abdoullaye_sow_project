"use client";

// "Requests" (owner, 2026-12-20: "the Laawol admin should have full access, no
// restrictions"): every request customers sent, with their name and number,
// including a number the companies cannot see yet. Read through the
// super-admin-only requestMessages {action: "adminRequests"}, never straight
// from Firestore. The only change it makes: "Send to another company". Strings are static (French in lib/french-dom.ts);
// names, numbers and dates are marked data-no-translate.

import { perKgUnknownText } from "@/lib/package-per-kg";
import { useCallback, useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { MessageCircle, Package, Pencil, Phone, Plus, RefreshCw, Send } from "lucide-react";

import { RequestPhotos } from "@/components/business/request-photos";
import { ShipModeLabel } from "@/components/business/ships-by";
import { AdminFixRequest } from "@/components/admin-fix-request";
import { CustomerLanguageTag } from "@/components/customer-language-tag";
import { UnsentList } from "@/components/admin-unsent-view";
import { AdminConversations } from "@/components/request-messages";
import {
  addCompanyError,
  canAddCompany,
  canFixRequest,
  companyStatusText,
  joinPages,
  parseAdminRequests,
  pieceLines,
  readAddable,
  requestPhotoPaths,
  REQUEST_STAGE_LABELS,
  REQUEST_STAGES,
  shownRequests,
  telHref,
  whatsappHref,
  whatText,
  type AddableCompany,
  type AdminRequest,
  type RequestListFilter,
} from "@/lib/admin-requests";
import { DRAFT_DAYS, parseDrafts, shownDrafts, type AdminDraft, type DraftShow } from "@/lib/admin-drafts";
import { functions } from "@/lib/firebase";
import { currentLanguage, formatDateTime } from "@/lib/format";
import { countryName, moneyText } from "@/lib/package-requests";

function PhoneLine({ phone }: { phone: string }) {
  if (!phone) return <span className="arq-muted">No number</span>;
  return (
    <span className="arq-phone">
      <a className="wr-call" data-no-translate href={telHref(phone)}>
        <Phone aria-hidden="true" size={15} /> {phone}
      </a>
      {whatsappHref(phone) && (
        <a className="arq-whatsapp" href={whatsappHref(phone)} rel="noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={15} /> <span>WhatsApp</span>
        </a>
      )}
    </span>
  );
}

/** One more company gets a request customers already sent (owner 2026-12-21). It rings that company, so it is chosen, then sent. */
function AddCompany({ requestId, onAdded }: { requestId: string; onAdded: () => void }) {
  const [companies, setCompanies] = useState<AddableCompany[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  async function ask(businessId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await httpsCallable(functions, "requestMessages", { timeout: 60_000 })({ action: "adminAddCompany", requestId, ...(businessId ? { businessId } : {}) });
      if (!businessId) {
        setCompanies(readAddable(data));
        return;
      }
      setSentTo(companies?.find((row) => row.businessId === businessId)?.businessName || businessId);
      setCompanies(null);
      setChosen("");
      onAdded();
    } catch (failure) {
      setError(addCompanyError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="arq-add" aria-live="polite">
      {sentTo && <p className="arq-added"><span>Sent to</span> <strong data-no-translate>{sentTo}</strong></p>}
      {companies === null ? (
        <button aria-busy={busy} className="secondary-button" disabled={busy} onClick={() => void ask("")} type="button">
          <Plus aria-hidden="true" size={16} /> <span>{busy ? "Loading…" : "Send to another company"}</span>
        </button>
      ) : companies.length === 0 ? (
        <p className="arq-muted">No other company takes this kind of request there.</p>
      ) : (
        <>
          <label>
            <span>Which company?</span>
            <select disabled={busy} onChange={(event) => setChosen(event.target.value)} value={chosen}>
              <option value="">Choose a business</option>
              {companies.map((row) => <option data-no-translate key={row.businessId} value={row.businessId}>{row.businessName}</option>)}
            </select>
          </label>
          <button aria-busy={busy} className="primary-button" disabled={busy || !chosen} onClick={() => void ask(chosen)} type="button">
            <Send aria-hidden="true" size={16} /> <span>{busy ? "Sending…" : "Send request"}</span>
          </button>
          <button className="secondary-button" disabled={busy} onClick={() => { setCompanies(null); setError(""); }} type="button">Cancel</button>
        </>
      )}
      {error && <p className="arq-add-error" role="alert">{error}</p>}
    </div>
  );
}

/** "Fix this request": opens the panel (docs/FIX_REQUEST.md) when the admin asks for it. */
function FixThisRequest({ request, lang, onFixed }: { request: AdminRequest; lang: "en" | "fr"; onFixed: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div className="arq-add">
        <button className="secondary-button" onClick={() => setOpen(true)} type="button">
          <Pencil aria-hidden="true" size={16} /> <span>Fix this request</span>
        </button>
      </div>
    );
  }
  return <AdminFixRequest askId={request.askId} code={request.companies[0]?.code || ""} customerName={request.name} lang={lang} onClose={() => setOpen(false)} onFixed={onFixed} sentText={whatText(request, lang)} />;
}

function RequestCard({ request, lang, onChanged }: { request: AdminRequest; lang: "en" | "fr"; onChanged: () => void }) {
  const photos = requestPhotoPaths(request);
  return (
    <li className="wr-admin-row arq-row">
      <div className="arq-head">
        {/* The big SEA / AIR label, left of the customer's name (docs/REQUEST_REMINDERS.md §3). */}
        <ShipModeLabel mode={request.shipMode} />
        <strong className="arq-name">
          {request.name ? <span data-no-translate>{request.name}</span> : <span>No name</span>}
        </strong>
        <span className={`arq-stage arq-${request.stage}`}>{REQUEST_STAGE_LABELS[request.stage]}</span>
        {request.test && <span className="wr-tag">Test</span>}
        {request.handled && <span className="wr-tag">Laawol handles it</span>}
      </div>
      <PhoneLine phone={request.phone} />
      <span className="wr-item-main" data-no-translate>{whatText(request, lang)}</span>
      {pieceLines(request, lang).map((line) => <span className="arq-piece" data-no-translate key={line}>{line}</span>)}
      <RequestPhotos paths={photos} />
      <span className="wr-item-meta">
        <span data-no-translate>{countryName({ id: request.countryId, name: request.countryName }, lang)}</span>
        <span data-no-translate>{formatDateTime(request.createdAtMs)}</span>
        <CustomerLanguageTag language={request.language} />
      </span>
      {(request.receiverName || request.receiverPhone) && (
        <div className="arq-receiver">
          <span className="arq-muted">Person receiving it</span>
          {request.receiverName && <span data-no-translate>{request.receiverName}</span>}
          <PhoneLine phone={request.receiverPhone} />
        </div>
      )}
      <ul className="arq-companies">
        {request.companies.map((company) => (
          <li key={company.requestId || company.code}>
            <strong data-no-translate>{company.businessName || company.businessId}</strong>
            <span>{companyStatusText(company.status)}</span>
            {company.totalCents !== null && <span data-no-translate>{perKgUnknownText(company.perKg, lang) || moneyText(company.totalCents, lang)}</span>}
            {company.reason && <span className="arq-muted" data-no-translate>{company.reason}</span>}
            <span className="arq-muted" data-no-translate>{company.code}</span>
          </li>
        ))}
      </ul>
      {canAddCompany(request) && <AddCompany onAdded={onChanged} requestId={request.requestId} />}
      {canFixRequest(request) && <FixThisRequest lang={lang} onFixed={onChanged} request={request} />}
      <AdminConversations askId={request.askId} lang={lang} requestId={request.requestId} />
    </li>
  );
}

export function AdminRequestsView({ previewMode, initialSearch = "" }: { previewMode: boolean; initialSearch?: string }) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const [list, setList] = useState<AdminRequest[] | null>(null);
  const [nextBeforeMs, setNextBeforeMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState<RequestListFilter>("all");
  const [withTests, setWithTests] = useState(false);
  const [search, setSearch] = useState(initialSearch);

  const load = useCallback(async (beforeMs: number) => {
    setLoading(true);
    setFailed(false);
    // The wait always ends: a call that never answers is a failure.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        httpsCallable(functions, "requestMessages")({ action: "adminRequests", beforeMs }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), 30_000);
        }),
      ]);
      const page = parseAdminRequests(result.data);
      setList((current) => (beforeMs && current ? joinPages(current, page.requests) : page.requests));
      setNextBeforeMs(page.nextBeforeMs);
    } catch {
      setFailed(true);
    } finally {
      if (timer) clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (previewMode) {
      setLoading(false);
      return;
    }
    void load(0);
  }, [load, previewMode]);

  const shown = list ? shownRequests(list, { stage, withTests, search }) : [];

  // "Didn't send" (docs/UNSENT_REQUESTS.md §4).
  const [tab, setTab] = useState<"requests" | "unsent">("requests");
  const [drafts, setDrafts] = useState<AdminDraft[] | null>(null);
  const [draftShow, setDraftShow] = useState<DraftShow>("open");
  const [includeStaff, setIncludeStaff] = useState(false);
  const [openCount, setOpenCount] = useState<number | null>(null);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftsFailed, setDraftsFailed] = useState(false);
  // Only the latest load's answer is shown (the filter may change while one is out).
  const draftsAsk = useRef(0);

  const loadDrafts = useCallback(async () => {
    const ask = ++draftsAsk.current;
    setDraftsLoading(true);
    setDraftsFailed(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        httpsCallable(functions, "requestMessages")({ action: "listDrafts", days: DRAFT_DAYS, show: draftShow, includeStaff }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), 30_000);
        }),
      ]);
      if (ask !== draftsAsk.current) return;
      const rows = parseDrafts(result.data);
      setDrafts(shownDrafts(rows, draftShow));
      if (draftShow !== "called") setOpenCount(shownDrafts(rows, "open").length);
    } catch {
      if (ask === draftsAsk.current) setDraftsFailed(true);
    } finally {
      if (timer) clearTimeout(timer);
      if (ask === draftsAsk.current) setDraftsLoading(false);
    }
  }, [draftShow, includeStaff]);

  useEffect(() => {
    if (!previewMode) void loadDrafts();
  }, [loadDrafts, previewMode]);

  async function markCalled(draftId: string, change: { note: string } | { undo: true }) {
    await httpsCallable(functions, "requestMessages", { timeout: 30_000 })({ action: "markDraftCalled", draftId, ...change });
    await loadDrafts();
  }

  const busy = tab === "requests" ? loading : draftsLoading;

  return (
    <div className="stack arq-page">
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>Requests</h2>
          <p>Every request customers sent, newest first, with their name and number. Call them to ask what happened.</p>
        </div>
        <div className="totals-status" aria-live="polite">
          {(tab === "requests" ? list : drafts) && (
            <span>
              <span>Shown:</span> <span data-no-translate>{tab === "requests" ? shown.length : drafts?.length}</span>
            </span>
          )}
          <button aria-busy={busy} className="ghost-button compact" disabled={busy || previewMode} onClick={() => void (tab === "requests" ? load(0) : loadDrafts())} type="button">
            <RefreshCw size={14} /> {busy ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
      </section>

      <div className="arq-tabs">
        <button aria-pressed={tab === "requests"} onClick={() => setTab("requests")} type="button">Sent requests</button>
        <button aria-pressed={tab === "unsent"} onClick={() => setTab("unsent")} type="button">
          <span>{"Didn't send"}</span>
          {openCount !== null && <span data-no-translate> ({openCount})</span>}
        </button>
      </div>

      {tab === "unsent" ? (
        <UnsentList drafts={drafts} failed={draftsFailed} includeStaff={includeStaff} lang={lang} loading={draftsLoading} onCalled={markCalled} onIncludeStaff={setIncludeStaff} onShow={(value) => { setDrafts(null); setDraftShow(value); }} show={draftShow} />
      ) : (
      <section className="panel arq-panel">
        <div className="arq-filters">
          <label>
            <span>What happened</span>
            <select onChange={(event) => setStage(event.target.value as RequestListFilter)} value={stage}>
              <option value="all">All requests</option>
              {REQUEST_STAGES.map((value) => (
                <option key={value} value={value}>{REQUEST_STAGE_LABELS[value]}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Search</span>
            <input onChange={(event) => setSearch(event.target.value)} placeholder="Name, number, code or company" type="search" value={search} />
          </label>
          <label className="arq-check">
            <input checked={withTests} onChange={(event) => setWithTests(event.target.checked)} type="checkbox" />
            <span>Show our tests</span>
          </label>
        </div>

        {loading && !list && <div className="empty-state">Loading…</div>}
        {failed && <div className="empty-state" role="alert">Could not load the list. Try again in a moment.</div>}
        {list && shown.length === 0 && !failed && (
          <div className="empty-state">
            <Package size={18} /> <span>No request matches.</span>
          </div>
        )}
        {shown.length > 0 && (
          <ul className="wr-list">
            {shown.map((request) => <RequestCard key={request.id} lang={lang} onChanged={() => void load(0)} request={request} />)}
          </ul>
        )}
        {list && nextBeforeMs > 0 && (
          <button className="secondary-button arq-more" disabled={loading} onClick={() => void load(nextBeforeMs)} type="button">
            {loading ? "Loading…" : "Show older requests"}
          </button>
        )}
      </section>
      )}
    </div>
  );
}
