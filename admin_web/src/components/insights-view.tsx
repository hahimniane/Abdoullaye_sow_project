"use client";

// The Insights page (owner, 2026-12-14): six numbers about what works, worked
// out each night on the server (functions/insights.js) and read here from
// platformInsights/latest. Nothing is computed in the browser. Every visible
// string is static (French lives in lib/french-dom.ts); figures and names are
// marked data-no-translate.

import { useEffect, useState, type ReactNode } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Lightbulb, RefreshCw } from "lucide-react";

import { db, functions } from "@/lib/firebase";
import { currentLanguage, formatDateTime } from "@/lib/format";
import {
  INSIGHTS_DOC,
  carriedOnPct,
  formatDollars,
  formatMinutes,
  formatPercent,
  parseInsights,
  reasonLabel,
  sourceLabel,
  type Insights,
  type InsightsLang,
} from "@/lib/insights";

const STAGE_LABELS: Record<string, string> = {
  created: "Requests created",
  priced: "Priced",
  confirmed: "Confirmed",
  received: "Received",
  deliveredOrPaid: "Delivered or paid",
};

function useInsights(): { insights: Insights | null; loading: boolean; error: boolean } {
  const [state, setState] = useState<{ insights: Insights | null; loading: boolean; error: boolean }>({
    insights: null,
    loading: true,
    error: false,
  });
  useEffect(() => {
    return onSnapshot(
      doc(db, ...INSIGHTS_DOC),
      (snap) => setState({ insights: parseInsights(snap.exists() ? snap.data() : null), loading: false, error: false }),
      () => setState({ insights: null, loading: false, error: true }),
    );
  }, []);
  return state;
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="panel insights-card">
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="insights-body">
        {note && <p className="insights-note">{note}</p>}
        {children}
      </div>
    </section>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong data-no-translate>{value}</strong>
    </div>
  );
}

function Nothing() {
  return <p className="insights-note">Nothing in this period yet.</p>;
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="vol-table-scroll">
      <table className="commission-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={i > 0 ? "insights-num" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r}>
              {cells.map((cell, i) => (i === 0 ? (
                <th key={i} scope="row"><span data-no-translate>{cell}</span></th>
              ) : (
                <td key={i} className="insights-num"><span data-no-translate>{cell}</span></td>
              )))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminInsightsView({ previewMode }: { previewMode: boolean }) {
  const lang: InsightsLang = currentLanguage() === "fr" ? "fr" : "en";
  const { insights, loading, error } = useInsights();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function refresh() {
    if (busy || previewMode) return;
    setBusy(true);
    setFailed(false);
    try {
      await httpsCallable(functions, "refreshInsights", { timeout: 310000 })({});
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const n = (value: number) => new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US").format(value);

  return (
    <div className="stack insights-page">
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>Insights</h2>
          <p>What works: how requests move, how fast businesses answer, who comes back, and where requests are lost. Worked out each night.</p>
        </div>
        <div className="totals-status" aria-live="polite">
          {insights && (
            <span>
              <span>Updated</span> <span data-no-translate>{formatDateTime(insights.computedAtMs)}</span>
            </span>
          )}
          {failed && <span className="totals-status-error">Could not refresh. Try again.</span>}
          <button aria-busy={busy} className="ghost-button compact" disabled={busy || previewMode} onClick={refresh} type="button">
            <RefreshCw size={14} /> {busy ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
      </section>

      {loading && <div className="empty-state">Loading insights…</div>}
      {!loading && error && <div className="empty-state">Could not load the insights. Try again in a moment.</div>}
      {!loading && !error && !insights && (
        <div className="empty-state">
          <Lightbulb size={18} /> <span>No insights yet. They are worked out each night, or press Refresh now.</span>
        </div>
      )}

      {insights && (
        <>
          {insights.truncated && (
            <p className="insights-note insights-warning">Some older records were not counted because there were too many. Numbers may be a little low.</p>
          )}

          <Card title="Request funnel" note="Requests created in the last 30 days, and how far they got.">
            {insights.funnel.stages[0].count === 0 ? (
              <Nothing />
            ) : (
              <>
                <div className="metric-grid insights-tiles">
                  {insights.funnel.stages.map((stage, i) => (
                    <div className="metric" key={stage.id}>
                      <span>{STAGE_LABELS[stage.id]}</span>
                      <strong data-no-translate>{n(stage.count)}</strong>
                      <small>
                        <span data-no-translate>{formatPercent(stage.pct, lang)}</span> <span>of all requests</span>
                      </small>
                      {i > 0 && (
                        <small>
                          <span data-no-translate>{formatPercent(carriedOnPct(insights.funnel.stages, i), lang)}</span> <span>of the step before</span>
                        </small>
                      )}
                    </div>
                  ))}
                </div>
                <p className="insights-note">
                  <span>Delivered:</span> <span data-no-translate>{n(insights.funnel.delivered)}</span> · <span>Fully paid:</span>{" "}
                  <span data-no-translate>{n(insights.funnel.paid)}</span>
                </p>
              </>
            )}
          </Card>

          <Card
            title="Business response speed"
            note="Median time from a request to the first estimate, last 30 days. Prices sent automatically are not counted."
          >
            {insights.responseSpeed.length === 0 ? (
              <Nothing />
            ) : (
              <Table
                head={["Business", "Median wait", "Answered", "Automatic", "Still waiting"]}
                rows={insights.responseSpeed.map((r) => [
                  r.businessName,
                  formatMinutes(r.medianMinutes, lang),
                  n(r.answered),
                  n(r.automatic),
                  n(r.waiting),
                ])}
              />
            )}
          </Card>

          <Card title="Repeat customers" note="Customers, by sender phone, with two or more requests or packages in the last 90 days.">
            {insights.repeat.customers === 0 ? (
              <Nothing />
            ) : (
              <div className="metric-grid insights-tiles">
                <Figure label="Repeat customers" value={formatPercent(insights.repeat.sharePct, lang)} />
                <Figure label="Came back" value={n(insights.repeat.repeatCustomers)} />
                <Figure label="All customers" value={n(insights.repeat.customers)} />
              </div>
            )}
          </Card>

          <Card title="Money by business" note="Package prices and what was paid, for packages received in the last 30 days.">
            <div className="metric-grid insights-tiles">
              <Figure label="Priced" value={formatDollars(insights.money.totalPriceCents, lang)} />
              <Figure label="Paid" value={formatDollars(insights.money.totalPaidCents, lang)} />
            </div>
            {insights.money.byBusiness.length === 0 ? (
              <Nothing />
            ) : (
              <Table
                head={["Business", "Packages", "Priced", "Paid"]}
                rows={insights.money.byBusiness.map((r) => [r.name, n(r.packages), formatDollars(r.priceCents, lang), formatDollars(r.paidCents, lang)])}
              />
            )}
          </Card>

          <Card title="Money by route" note="The same packages, by destination country.">
            {insights.money.byRoute.length === 0 ? (
              <Nothing />
            ) : (
              <Table
                head={["Country", "Packages", "Priced", "Paid"]}
                rows={insights.money.byRoute.map((r) => [r.name, n(r.packages), formatDollars(r.priceCents, lang), formatDollars(r.paidCents, lang)])}
              />
            )}
          </Card>

          <Card title="Where customers come from" note="Requests in the last 30 days, by what was recorded when they were sent.">
            {insights.sources.total === 0 ? (
              <Nothing />
            ) : (
              <>
                <h3 className="insights-sub">Sent from</h3>
                <Table
                  head={["Source", "Requests"]}
                  rows={insights.sources.byChannel.map((r) => [sourceLabel(r.id, lang), n(r.count)])}
                />
                <h3 className="insights-sub">How they found the business</h3>
                <Table
                  head={["Source", "Requests"]}
                  rows={insights.sources.byFoundVia.map((r) => [sourceLabel(r.id, lang), n(r.count)])}
                />
              </>
            )}
            {!insights.sources.adTracked && (
              <p className="insights-note">
                <strong>Ads and campaigns:</strong> <span>Not tracked yet</span>
              </p>
            )}
          </Card>

          <Card title="Lost requests" note="Requests closed without a package in the last 30 days.">
            {insights.lost.total === 0 ? (
              <Nothing />
            ) : (
              <>
                <div className="metric-grid insights-tiles">
                  <Figure label="Declined by the business" value={n(insights.lost.byStatus.declined)} />
                  <Figure label="Declined by the customer" value={n(insights.lost.byStatus.customerDeclined)} />
                  <Figure label="Cancelled" value={n(insights.lost.byStatus.cancelled)} />
                  <Figure label="Expired" value={n(insights.lost.byStatus.expired)} />
                </div>
                <h3 className="insights-sub">By reason</h3>
                <Table
                  head={["Reason", "Requests"]}
                  rows={insights.lost.byReason.map((r) => [reasonLabel(r.reason, lang), n(r.count)])}
                />
                <h3 className="insights-sub">By business</h3>
                <Table
                  head={["Business", "Declined by the business", "Declined by the customer", "Cancelled", "Expired", "Total"]}
                  rows={insights.lost.byBusiness.map((r) => [
                    r.businessName,
                    n(r.declined),
                    n(r.customerDeclined),
                    n(r.cancelled),
                    n(r.expired),
                    n(r.total),
                  ])}
                />
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
