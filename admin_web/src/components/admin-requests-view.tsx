"use client";

// "Requests" (owner, 2026-12-20: "the Laawol admin should have full access, no
// restrictions"): every request customers sent, with their name and number,
// including a number the companies cannot see yet. Read through the
// super-admin-only requestMessages {action: "adminRequests"}, never straight
// from Firestore. Look only. Strings are static (French in lib/french-dom.ts);
// names, numbers and dates are marked data-no-translate.

import { perKgUnknownText } from "@/lib/package-per-kg";
import { useCallback, useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { MessageCircle, Package, Phone, RefreshCw } from "lucide-react";

import { RequestPhotos } from "@/components/business/request-photos";
import { CustomerLanguageTag } from "@/components/customer-language-tag";
import { AdminConversations } from "@/components/request-messages";
import {
  companyStatusText,
  joinPages,
  parseAdminRequests,
  pieceLines,
  requestPhotoPaths,
  REQUEST_STAGE_LABELS,
  REQUEST_STAGES,
  shownRequests,
  telHref,
  whatsappHref,
  whatText,
  type AdminRequest,
  type RequestListFilter,
} from "@/lib/admin-requests";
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

function RequestCard({ request, lang }: { request: AdminRequest; lang: "en" | "fr" }) {
  const photos = requestPhotoPaths(request);
  return (
    <li className="wr-admin-row arq-row">
      <div className="arq-head">
        <strong className="arq-name">
          {request.name ? <span data-no-translate>{request.name}</span> : <span>No name</span>}
        </strong>
        <span className={`arq-stage arq-${request.stage}`}>{REQUEST_STAGE_LABELS[request.stage]}</span>
        {request.test && <span className="wr-tag">Test</span>}
      </div>
      <PhoneLine phone={request.phone} />
      <span className="wr-item-main" data-no-translate>{whatText(request, lang)}</span>
      {pieceLines(request, lang).map((line) => <span className="arq-piece" data-no-translate key={line}>{line}</span>)}
      <RequestPhotos paths={photos} />
      <span className="wr-item-meta">
        <span data-no-translate>{countryName({ id: request.countryId, name: request.countryName }, lang)}</span>
        <span className="wr-tag">{request.shipMode === "air" ? "By air" : "By sea"}</span>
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
      <AdminConversations askId={request.askId} lang={lang} requestId={request.requestId} />
    </li>
  );
}

export function AdminRequestsView({ previewMode }: { previewMode: boolean }) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const [list, setList] = useState<AdminRequest[] | null>(null);
  const [nextBeforeMs, setNextBeforeMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState<RequestListFilter>("all");
  const [withTests, setWithTests] = useState(false);
  const [search, setSearch] = useState("");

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

  return (
    <div className="stack arq-page">
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>Requests</h2>
          <p>Every request customers sent, newest first, with their name and number. Call them to ask what happened.</p>
        </div>
        <div className="totals-status" aria-live="polite">
          {list && (
            <span>
              <span>Shown:</span> <span data-no-translate>{shown.length}</span>
            </span>
          )}
          <button aria-busy={loading} className="ghost-button compact" disabled={loading || previewMode} onClick={() => void load(0)} type="button">
            <RefreshCw size={14} /> {loading ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
      </section>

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
            {shown.map((request) => <RequestCard key={request.id} lang={lang} request={request} />)}
          </ul>
        )}
        {list && nextBeforeMs > 0 && (
          <button className="secondary-button arq-more" disabled={loading} onClick={() => void load(nextBeforeMs)} type="button">
            {loading ? "Loading…" : "Show older requests"}
          </button>
        )}
      </section>
    </div>
  );
}
