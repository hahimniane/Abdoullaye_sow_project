"use client";

// "Calls" (super admins, docs/LAAWOL_HANDLES.md §13): every call through Laawol and every number tapped, who
// called whom, how long, and follow-ups. Read through listLaawolCalls {scope: "all"}. Words come from
// lib/admin-calls.ts in both languages (the page is data-no-translate: names, numbers, notes, codes).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Mic, Phone, RefreshCw } from "lucide-react";

import { telHref } from "@/lib/admin-requests";
import {
  callRange,
  rangeTooLong,
  callsWords,
  callTimeText,
  companiesIn,
  filterCalls,
  followedText,
  NO_CALL_FILTERS,
  parseCalls,
  rangText,
  resultText,
  totalsText,
  whoText,
  type CallFilters,
  type CallList,
  type CallRow,
  type RangeKind,
} from "@/lib/admin-calls";
import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import type { Lang } from "@/lib/package-requests";

const TIMEOUT_MS = 30_000;
const NOTE_MAX = 300;

async function callsCall(data: Record<string, unknown>): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      httpsCallable(functions, "listLaawolCalls", { timeout: TIMEOUT_MS })(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
    return result.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function CallCard({ item, lang, onSaved, onOpenRequest }: { item: CallRow; lang: Lang; onSaved: () => void; onOpenRequest: (code: string) => void }) {
  const w = callsWords(lang);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (note.trim().length > NOTE_MAX) {
      setError(w.noteTooLong);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await callsCall({ action: "follow_up", rowId: item.rowId, ...(note.trim() ? { note: note.trim() } : {}) });
      setNoting(false);
      onSaved();
    } catch (err) {
      const reason = (err as { details?: { reason?: string } })?.details?.reason;
      setError(reason === "note_too_long" ? w.noteTooLong : reason === "call_not_found" ? w.notFound : w.loadFailed);
    } finally {
      setBusy(false);
    }
  }

  const missed = item.outcome === "missed" || item.outcome === "busy" || item.outcome === "failed";
  return (
    <li className="lh-admin-card">
      <span className="lh-admin-line">
        <span className="lh-muted">{callTimeText(item.atMs, lang)}</span>
        {item.needsFollowUp && <span className="lh-pill fast">{w.needsFollowUp}</span>}
      </span>
      <strong>{whoText(item)}</strong>
      <span className="lh-admin-line">
        <strong className={missed ? "lh-warn" : ""}>{resultText(item, lang)}</strong>
        {item.kind === "call" && <span className="lh-muted">{rangText(item.ringSeconds, lang)}</span>}
        {item.voiceMessage && <span className="lh-muted"><Mic aria-hidden="true" size={14} /> {w.voice}</span>}
        {item.requestCode && <button className="text-button" onClick={() => onOpenRequest(item.requestCode)} type="button">{item.requestCode}</button>}
      </span>
      <span className="lh-admin-line">
        {item.customerPhone && <span>{item.customerPhone}</span>}
        {telHref(item.customerPhone) && <a className="secondary-button" href={telHref(item.customerPhone)}><Phone aria-hidden="true" size={16} /> {w.call}</a>}
        {!item.followUp && !noting && <button className="secondary-button" onClick={() => setNoting(true)} type="button">{w.markFollowed}</button>}
      </span>
      {item.followUp && (
        <span>
          <span className="lh-muted">{followedText(item.followUp, lang)}</span>
          {item.followUp.note && <span> · {item.followUp.note}</span>}
        </span>
      )}
      {noting && !item.followUp && (
        <span className="stack">
          <label className="pkr-field">
            <span>{w.note}</span>
            <textarea className="calls-note" maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} rows={2} value={note} />
          </label>
          <span className="lh-admin-line">
            <button className="primary-button lh-action" data-loading={busy} disabled={busy} onClick={() => void save()} type="button">{w.save}</button>
            <button className="secondary-button" disabled={busy} onClick={() => { setNoting(false); setError(""); }} type="button">{w.cancel}</button>
          </span>
        </span>
      )}
      {error && <p className="customer-field-error" role="alert">{error}</p>}
    </li>
  );
}

export function AdminCallsView({ previewMode, onOpenRequest }: { previewMode: boolean; onOpenRequest: (code: string) => void }) {
  const lang: Lang = currentLanguage() === "fr" ? "fr" : "en";
  const w = callsWords(lang);
  const [data, setData] = useState<CallList | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState<RangeKind>("7");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [needsOnly, setNeedsOnly] = useState(false);
  const [showTests, setShowTests] = useState(false);
  const [filters, setFilters] = useState<CallFilters>(NO_CALL_FILTERS);
  const latest = useRef(0);

  const load = useCallback(async (cursor: number | null = null) => {
    // "Needs follow-up" looks at the last 14 days whatever the dates.
    const dates = needsOnly ? {} : range === "custom" && rangeTooLong(from, to) ? null : callRange(range, Date.now(), from, to);
    if (!dates) {
      setLoading(false);
      return;
    }
    const run = ++latest.current;
    setLoading(true);
    setFailed(false);
    try {
      const page = parseCalls(await callsCall({ scope: "all", ...dates, ...(needsOnly ? { needsFollowUp: true } : {}), ...(showTests ? { showTests: true } : {}), ...(cursor !== null ? { cursor } : {}) }));
      if (run !== latest.current) return;
      setData((current) => (cursor !== null && current ? { ...page, totals: current.totals, rows: [...current.rows, ...page.rows] } : page));
    } catch {
      if (run === latest.current) setFailed(true);
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, [range, from, to, needsOnly, showTests]);
  useEffect(() => {
    if (previewMode) {
      setLoading(false);
      return;
    }
    void load();
  }, [load, previewMode]);

  const companies = useMemo(() => companiesIn(data?.rows ?? []), [data]);
  const shown = useMemo(() => filterCalls(data?.rows ?? [], filters), [data, filters]);

  return (
    <div className="stack" data-no-translate>
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>{w.title}</h2>
        </div>
        <div className="totals-status">
          <button aria-busy={loading} className="ghost-button compact" disabled={loading || previewMode} onClick={() => void load()} style={{ minHeight: 44 }} type="button"><RefreshCw aria-hidden="true" size={14} /> {w.refresh}</button>
        </div>
      </section>
      {data && <div className="lh-totals">{totalsText(data.totals, lang).map((line) => <span key={line}>{line}</span>)}</div>}
      <section className="panel arq-panel">
        <div className="arq-filters">
          <label>
            <span>{w.company}</span>
            <select onChange={(event) => setFilters((f) => ({ ...f, businessId: event.target.value }))} value={filters.businessId}>
              <option value="">{w.all}</option>
              {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
          </label>
          <label>
            <span>{w.direction}</span>
            <select onChange={(event) => setFilters((f) => ({ ...f, direction: event.target.value as CallFilters["direction"] }))} value={filters.direction}>
              <option value="">{w.all}</option>
              <option value="to_business">{w.customerCalled}</option>
              <option value="to_customer">{w.companyCalled}</option>
            </select>
          </label>
          <label>
            <span>{w.outcome}</span>
            <select onChange={(event) => setFilters((f) => ({ ...f, outcome: event.target.value as CallFilters["outcome"] }))} value={filters.outcome}>
              <option value="">{w.all}</option>
              <option value="answered">{w.answered}</option>
              <option value="missed">{w.missed}</option>
            </select>
          </label>
          <label>
            <span>{w.dates}</span>
            <select disabled={needsOnly} onChange={(event) => setRange(event.target.value as RangeKind)} value={range}>
              <option value="today">{w.today}</option>
              <option value="7">{w.days7}</option>
              <option value="30">{w.days30}</option>
              <option value="custom">{w.custom}</option>
            </select>
          </label>
          {range === "custom" && !needsOnly && (
            <>
              <label><span>{w.fromDate}</span><input onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
              <label><span>{w.toDate}</span><input onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
              {rangeTooLong(from, to) && <p className="customer-field-error" role="alert">{w.rangeTooLong}</p>}
            </>
          )}
          <label className="arq-check">
            <input checked={needsOnly} onChange={(event) => setNeedsOnly(event.target.checked)} role="switch" type="checkbox" />
            <span>{w.needsFollowUp}</span>
          </label>
          <label className="arq-check">
            <input checked={showTests} onChange={(event) => setShowTests(event.target.checked)} type="checkbox" />
            <span>{w.tests}</span>
          </label>
        </div>
        {loading && !data && <div className="empty-state">{w.loading}</div>}
        {failed && (
          <div className="empty-state" role="alert">
            {w.loadFailed} <button className="secondary-button" onClick={() => void load()} type="button">{w.retry}</button>
          </div>
        )}
        {data && shown.length === 0 && !failed && !loading && <div className="empty-state">{w.empty}</div>}
        <ul className="lh-admin-list">
          {shown.map((item) => <CallCard item={item} key={item.rowId} lang={lang} onOpenRequest={onOpenRequest} onSaved={() => void load()} />)}
        </ul>
        {data && data.nextCursor !== null && (
          <button className="secondary-button arq-more" disabled={loading} onClick={() => void load(data.nextCursor)} type="button">{loading ? w.loading : w.older}</button>
        )}
      </section>
    </div>
  );
}
