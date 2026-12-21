"use client";

// The admin dashboard (docs/ADMIN_DASHBOARD.md): the top of Today for super
// admins. Every number comes from the server (getAdminOverview {view:
// "dashboard"}), the request list from requestMessages {action:
// "adminRequests"}, the WhatsApp counts from the live counter. The root is
// data-no-translate: every word comes from admin-dashboard-words.ts.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { httpsCallable } from "firebase/functions";
import {
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  Building2,
  Car,
  CheckCircle2,
  Globe2,
  MessageCircle,
  Package,
  Phone,
  ReceiptText,
  RefreshCw,
  Send,
  TriangleAlert,
  UserPlus,
  XCircle,
} from "lucide-react";

import { Bars, Spark, Split, TrendChart, WeekHeat, type ChartPart } from "@/components/dashboard/charts";
import "@/components/dashboard/admin-dashboard.css";
import {
  busiestBlock,
  columnDays,
  DASH_PERIODS,
  deltaOf,
  flowPath,
  heatBlocks,
  parseDashboard,
  share,
  sparkValues,
  todoList,
  topCountries,
  TREND_METRICS,
  trendColumns,
  type ActivityKind,
  type Compared,
  type Dashboard,
  type DashLang,
  type DashPeriod,
  type Todo,
  type TrendMetric,
} from "@/lib/admin-dashboard";
import {
  activityText,
  busiestText,
  clockText,
  count,
  DASH_WORDS,
  deltaText,
  funnelText,
  greeting,
  longDateText,
  moreWaiting,
  namedText,
  packagesText,
  peopleText,
  wayText,
  periodText,
  remindResult,
  requestsText,
  shortDateText,
  spanText,
  STAGE_TEXT,
  storeCountry,
  throughText,
  todayWord,
  todoText,
  TREND_LABEL,
  waitingTitle,
} from "@/lib/admin-dashboard-words";
import type { AdminTodayMetrics } from "@/lib/admin-overview";
import { parseAdminRequests, telHref, whatText, type AdminRequest, type AdminRequestCompany } from "@/lib/admin-requests";
import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { formatDollars, formatMinutes, formatPercent, reasonLabel } from "@/lib/insights";
import { countryName } from "@/lib/package-requests";
import { useServerTotals } from "@/lib/use-server-totals";
import { formatWait, laawolWaitingRows, type LaawolWaiting } from "@/lib/whatsapp-waiting";

const BLUE = "#2463b4";
const AMBER = "#e08a00";
const HERO_ROWS = 4;
const TABLE_ROWS = 8;
/** The longest a request stays open (30 days), and the most pages read to find them. */
const OPEN_DAYS = 31;
const REQUEST_PAGES = 5;
const ACTIVITY_ROWS = 9;

type Navigate = (tab: string, view?: "whatsapp") => void;

/** Every request that can still be waiting: a company has at most 30 days to answer. */
async function readRequests(): Promise<{ list: AdminRequest[]; cut: boolean }> {
  const list: AdminRequest[] = [];
  const oldest = Date.now() - OPEN_DAYS * 24 * 60 * 60 * 1000;
  let beforeMs = 0;
  for (let page = 0; page < REQUEST_PAGES; page += 1) {
    const answer = parseAdminRequests((await httpsCallable(functions, "requestMessages")({ action: "adminRequests", beforeMs })).data);
    list.push(...answer.requests.filter((row) => !row.test));
    beforeMs = answer.nextBeforeMs;
    if (!beforeMs || beforeMs < oldest) return { list, cut: false };
  }
  return { list, cut: true };
}

type Requests = { list: AdminRequest[] | null; cut: boolean; failed: boolean };

/** The newest requests, with names and numbers. Every path ends. */
function useLatestRequests(reload: number): Requests {
  const [state, setState] = useState<Requests>({ list: null, cut: false, failed: false });
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.race([
      readRequests(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), 60_000);
      }),
    ])
      .then((answer) => {
        if (live) setState({ ...answer, failed: false });
      })
      .catch(() => {
        if (live) setState((old) => ({ ...old, failed: true }));
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [reload]);
  return state;
}

/** Remind a request's companies. One press at a time, and the answer stays on the row. */
function RemindButton({ requestId, lang, light = false }: { requestId: string; lang: DashLang; light?: boolean }) {
  const w = DASH_WORDS[lang];
  const [state, setState] = useState<{ busy: boolean; done: boolean; text: string }>({ busy: false, done: false, text: "" });
  const busy = useRef(false);
  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    setState({ busy: true, done: false, text: "" });
    try {
      const answer = await httpsCallable(functions, "requestMessages", { timeout: 45_000 })({ action: "adminRemind", requestId });
      setState({ busy: false, ...remindResult(answer.data, lang) });
    } catch {
      setState({ busy: false, done: false, text: lang === "fr" ? "Le rappel n’est pas parti. Réessayez." : "The reminder was not sent. Try again." });
    } finally {
      busy.current = false;
    }
  };
  return (
    <span className="dash-remind">
      {!state.done && (
        <button aria-busy={state.busy} className={light ? "dash-button is-light" : "dash-button"} disabled={state.busy} onClick={press} type="button">
          <BellRing aria-hidden="true" size={15} /> {state.busy ? w.reminding : w.remind}
        </button>
      )}
      <small aria-live="polite">{state.text}</small>
    </span>
  );
}

function CallLink({ phone, lang, light = false }: { phone: string; lang: DashLang; light?: boolean }) {
  const href = telHref(phone);
  if (!href) return null;
  return (
    <a className={light ? "dash-button is-light" : "dash-button"} href={href}>
      <Phone aria-hidden="true" size={15} /> {DASH_WORDS[lang].call}
    </a>
  );
}

function Card({ title, note, link, onLink, className = "", children }: {
  title: string;
  note?: string;
  link?: string;
  onLink?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`dash-card ${className}`}>
      <header className="dash-card-head">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {link && onLink && (
          <button className="dash-link" onClick={onLink} type="button">{link} <ArrowUpRight aria-hidden="true" size={15} /></button>
        )}
      </header>
      {children}
    </section>
  );
}

function DeltaLine({ pair, days, lang, upIsGood = true }: { pair: Compared; days: number; lang: DashLang; upIsGood?: boolean }) {
  const delta = deltaOf(pair);
  const tone = delta.direction === "same" ? "" : (delta.direction === "up") === upIsGood ? "is-good" : "is-bad";
  return (
    <span className={`dash-delta ${tone}`}>
      {delta.direction === "up" && <ArrowUpRight aria-hidden="true" size={14} />}
      {delta.direction === "down" && <ArrowDownRight aria-hidden="true" size={14} />}
      {deltaText(delta, days, lang)}
    </span>
  );
}

function Hero({ data, waiting, cut, lang, navigate }: { data: Dashboard; waiting: AdminRequest[] | null; cut: boolean; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  const { funnel } = data;
  const steps = [
    { label: w.funnelSent, value: funnel.sent, of: 0 },
    { label: w.funnelPriced, value: funnel.priced, of: funnel.sent },
    { label: w.funnelAccepted, value: funnel.accepted, of: funnel.priced },
    { label: w.funnelReceived, value: funnel.received, of: funnel.accepted },
  ];
  return (
    <section className="dash-hero">
      <div className="dash-hero-wait">
        {waiting && (
          <>
            <h2>{waitingTitle(waiting.length, lang)}</h2>
            {waiting.length === 0 && !cut && <p className="dash-hero-calm"><CheckCircle2 aria-hidden="true" size={20} /> {w.nobodyWaitsNote}</p>}
            <ul>
              {waiting.slice(0, HERO_ROWS).map((request) => (
                <li key={request.id}>
                  <div>
                    <strong>{request.name || w.noName}</strong>
                    <span>{whatText(request, lang)}, {(request.shipMode === "air" ? w.byAir : w.bySea).toLowerCase()}</span>
                    <span>{request.companies.filter((c) => c.status === "new").map((c) => c.businessName).join(", ")}, {w.waitingSince} {formatWait(request.createdAtMs, Date.now(), lang)}</span>
                  </div>
                  <div className="dash-hero-actions">
                    <RemindButton lang={lang} light requestId={request.requestId} />
                    <CallLink lang={lang} light phone={request.phone} />
                  </div>
                </li>
              ))}
            </ul>
            {waiting.length > HERO_ROWS && (
              <button className="dash-button is-light" onClick={() => navigate("requests")} type="button">{moreWaiting(waiting.length - HERO_ROWS, lang)}</button>
            )}
          </>
        )}
      </div>
      <div className="dash-hero-flow">
        <h2>{w.fromAskToDeal}</h2>
        <ol>
          {steps.map((step, i) => (
            <li key={step.label}>
              <strong>{count(step.value, lang)}</strong>
              <span>{step.label}</span>
              <small>{i > 0 && step.of > 0 ? formatPercent(share(step.value, step.of), lang) : "\u00a0"}</small>
            </li>
          ))}
        </ol>
        <svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 400 96"><path d={flowPath(steps.map((step) => step.value), 400, 96)} /></svg>
        <p>{funnelText(funnel, lang)}</p>
      </div>
    </section>
  );
}

const TODAY_SHOWN = ["requests", "accounts", "accountsAdded", "askedPackages", "savedPackages", "billedCents"] as const;

function TodayStrip({ data, lang }: { data: Dashboard; lang: DashLang }) {
  const w = DASH_WORDS[lang];
  const items = TODAY_SHOWN.map((key) => ({
    key,
    show: (n: number) => (key === "billedCents" ? formatDollars(n, lang) : count(n, lang)),
    label: key === "billedCents" ? w.todayBilled : todayWord(key, data.today[key].value, lang),
  }));
  return (
    <section aria-label={w.today} className="dash-today">
      <h2>{w.today}</h2>
      <ul>
        {items.map(({ key, label, show }) => (
          <li key={key}>
            <span><b>{show(data.today[key].value)}</b> {label}</span>
            <small>{show(data.today[key].prev)} {w.yesterday}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Kpis({ data, lang, navigate }: { data: Dashboard; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  const { kpis, days, series, speed } = data;
  const fr = lang === "fr";
  const tiles: Array<{ id: string; label: string; value: string; note: string; pair?: Compared; spark?: number[]; meter?: number; to: string }> = [
    { id: "requests", label: w.requests, value: count(kpis.requests.value, lang), pair: kpis.requests, spark: sparkValues(series, (d) => d.requests), to: "requests",
      note: fr ? `de ${peopleText(kpis.people.value, lang)}` : `from ${peopleText(kpis.people.value, lang)}` },
    { id: "deals", label: w.deals, value: formatDollars(kpis.dealsCents.value, lang), pair: kpis.dealsCents, spark: sparkValues(series, (d) => d.accepted), to: "requests",
      note: fr ? `${count(kpis.accepted.value, lang)} sur ${count(kpis.priced.value, lang)} qui avaient un prix` : `${count(kpis.accepted.value, lang)} of ${count(kpis.priced.value, lang)} who had a price` },
    { id: "speed", label: w.speed, value: speed.medianMinutes === null ? "–" : formatMinutes(speed.medianMinutes, lang), meter: speed.medianMinutes === null ? undefined : speed.withinHourPct, to: "insights",
      note: speed.medianMinutes === null ? w.nobodyAnswered : fr ? `${formatPercent(speed.withinHourPct, lang)} en moins d’une heure` : `${formatPercent(speed.withinHourPct, lang)} within an hour` },
    { id: "downloads", label: w.downloads, value: count(kpis.downloads.value, lang), pair: kpis.downloads, spark: sparkValues(series, (d) => (d.apple === null || d.google === null ? null : d.apple + d.google)), to: "",
      note: `${count(data.downloads.apple, lang)} iPhone, ${count(data.downloads.google, lang)} Android` },
  ];
  return (
    <section aria-label={fr ? "Chiffres clés" : "Key numbers"} className="dash-kpis">
      {tiles.map((tile) => {
        const inside = (
          <>
            <span className="dash-kpi-label">{tile.label}</span>
            <strong>{tile.value}</strong>
            <span className="dash-kpi-note">{tile.note}</span>
            {tile.spark && <Spark values={tile.spark} />}
            {tile.meter !== undefined && <span aria-hidden="true" className="dash-track"><span style={{ width: `${Math.min(100, tile.meter)}%` }} /></span>}
            {tile.pair && <DeltaLine days={days} lang={lang} pair={tile.pair} />}
          </>
        );
        return tile.to
          ? <button className="dash-kpi" key={tile.id} onClick={() => navigate(tile.to)} type="button">{inside}</button>
          : <div className="dash-kpi" key={tile.id}>{inside}</div>;
      })}
    </section>
  );
}

/** Laawol's own side by side with what companies typed in: never one number for both. */
function Sources({ data, lang, navigate }: { data: Dashboard; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  const { kpis } = data;
  const n = (value: number) => count(value, lang);
  const money = (value: number) => formatDollars(value, lang);
  const rows = [
    { id: "packages", label: w.sourcePackages, ours: kpis.askedPackages, theirs: kpis.savedPackages, show: n, compare: true, to: "volume" },
    { id: "billed", label: w.sourceBilled, ours: kpis.askedBilledCents, theirs: kpis.savedBilledCents, show: money, compare: true, to: "volume" },
    // No comparison: older packages have had longer to be paid, so it would always look like a fall.
    { id: "paid", label: w.sourcePaid, ours: kpis.askedPaidCents, theirs: kpis.savedPaidCents, show: money, compare: false, to: "volume" },
    { id: "accounts", label: w.sourceAccounts, ours: kpis.accounts, theirs: kpis.accountsAdded, show: n, compare: true, to: "people" },
  ];
  const cell = (pair: Compared, show: (value: number) => string, compare: boolean) => (
    <td><b>{show(pair.value)}</b>{compare && <DeltaLine days={data.days} lang={lang} pair={pair} />}</td>
  );
  return (
    <Card note={w.sourceNote} title={w.sourceTitle}>
      <table className="dash-source">
        <thead>
          <tr>
            <td />
            <th scope="col"><i aria-hidden="true" style={{ background: BLUE }} />{w.throughLaawol}<small>{w.throughLaawolNote}</small></th>
            <th scope="col"><i aria-hidden="true" style={{ background: AMBER }} />{w.byCompanies}<small>{w.byCompaniesNote}</small></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const total = row.ours.value + row.theirs.value;
            return (
              <tr key={row.id}>
                <th scope="row">
                  <button className="dash-link" onClick={() => navigate(row.to)} type="button">{row.label}</button>
                  <span aria-hidden="true" className="dash-source-bar">
                    {row.ours.value > 0 && <span style={{ background: BLUE, flexGrow: row.ours.value }} />}
                    {row.theirs.value > 0 && <span style={{ background: AMBER, flexGrow: row.theirs.value }} />}
                  </span>
                  {total > 0 && <small>{throughText(share(row.ours.value, total), row.show(total), lang)}</small>}
                </th>
                {cell(row.ours, row.show, row.compare)}
                {cell(row.theirs, row.show, row.compare)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {kpis.accountsNamed.value > 0 && <p className="dash-empty">{namedText(kpis.accountsNamed.value, lang)}</p>}
    </Card>
  );
}

function DownloadCountries({ data, lang }: { data: Dashboard; lang: DashLang }) {
  const w = DASH_WORDS[lang];
  const [allTime, setAllTime] = useState(true);
  const { rows, others, unknown, total } = topCountries(data.downloads, allTime);
  const line = (id: string, label: string, value: number, note = "") =>
    ({ id, label, value, text: `${count(value, lang)} (${formatPercent(share(value, total), lang)})`, note });
  return (
    <Card title={w.downloadsFrom}>
      {data.downloads.countries === null ? <p className="dash-empty">{w.downloadsFromWait}</p> : (
        <>
          <div aria-label={w.period} className="dash-tabs" role="group">
            <button aria-pressed={allTime} onClick={() => setAllTime(true)} type="button">{w.allTime}</button>
            <button aria-pressed={!allTime} onClick={() => setAllTime(false)} type="button">{periodText(data.days, lang)}</button>
          </div>
          {total === 0 ? <p className="dash-empty">{w.downloadsNone}</p> : (
            <Bars rows={[
              ...rows.map((row) => line(row.code, storeCountry(row.code, lang), row.value, allTime ? "" : `${count(row.apple, lang)} iPhone, ${count(row.google, lang)} Android`)),
              ...(others > 0 ? [line("others", w.otherCountries, others)] : []),
              ...(unknown > 0 ? [line("unknown", w.noCountry, unknown)] : []),
            ]} />
          )}
        </>
      )}
    </Card>
  );
}

function Trends({ data, lang }: { data: Dashboard; lang: DashLang }) {
  const w = DASH_WORDS[lang];
  const [metric, setMetric] = useState<TrendMetric>("requests");
  const [table, setTable] = useState(false);
  const size = columnDays(data.days);
  const columns = useMemo(() => trendColumns(data.series, metric, size), [data.series, metric, size]);
  const parts: ChartPart[] =
    metric === "downloads" ? [{ label: w.iphone, color: BLUE }, { label: w.android, color: AMBER }] :
    metric === "money" ? [{ label: w.paidPart, color: BLUE }, { label: w.owedPart, color: AMBER }] :
    metric === "packages" || metric === "source" ? [{ label: w.requestPart, color: BLUE }, { label: w.companyPart, color: AMBER }] :
    metric === "accounts" ? [{ label: w.selfPart, color: BLUE }, { label: w.addedPart, color: AMBER }] :
    [{ label: w[TREND_LABEL[metric]], color: BLUE }];
  const money = metric === "money" || metric === "source";
  const format = (value: number) => (money ? formatDollars(value, lang) : count(value, lang));
  const axisFormat = (value: number) =>
    money ? new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value / 100) : count(value, lang);
  return (
    <section className="dash-card">
      <header className="dash-card-head">
        <div><h2>{size === 1 ? w.trends : w.trendsWeek}</h2></div>
        <button className="dash-link" onClick={() => setTable((old) => !old)} type="button">{table ? w.showChart : w.showTable}</button>
      </header>
      <div aria-label={w.trends} className="dash-tabs" role="group">
        {TREND_METRICS.map((id) => (
          <button aria-pressed={metric === id} key={id} onClick={() => setMetric(id)} type="button">{w[TREND_LABEL[id]]}</button>
        ))}
      </div>
      {parts.length > 1 && (
        <ul className="dash-legend">{parts.map((part) => <li key={part.label}><i aria-hidden="true" style={{ background: part.color }} />{part.label}</li>)}</ul>
      )}
      {table ? (
        <div className="dash-table-scroll is-short">
          <table className="dash-table">
            <thead>
              <tr>
                <th scope="col">{size === 1 ? w.day : w.week}</th>
                {parts.map((part) => <th className="is-number" key={part.label} scope="col">{part.label}</th>)}
                {parts.length > 1 && <th className="is-number" scope="col">{w.total}</th>}
              </tr>
            </thead>
            <tbody>
              {[...columns].reverse().map((column) => (
                <tr key={column.from}>
                  <th scope="row">{spanText(column.from, column.to, lang)}</th>
                  {column.parts.map((part, i) => <td className="is-number" key={parts[i].label}>{part === null ? w.notKnown : format(part)}</td>)}
                  {parts.length > 1 && <td className="is-number">{column.known ? format(column.total) : w.notKnown}{column.known && column.partial && <small>{w.soFar}</small>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <TrendChart
          axisFormat={axisFormat}
          columns={columns}
          format={format}
          label={`${w[TREND_LABEL[metric]]}, ${periodText(data.days, lang)}`}
          lang={lang}
          parts={parts}
          soFar={w.soFar}
          totalLabel={w.total}
          unknown={w.notKnown}
          whole={!money}
        />
      )}
    </section>
  );
}

function companyAnswer(company: AdminRequestCompany, lang: DashLang): string {
  const w = DASH_WORDS[lang];
  if (company.status === "declined") return w.saidNo;
  if (company.totalCents !== null) return formatDollars(company.totalCents, lang);
  return company.status === "new" ? w.noPriceYet : w.noAnswer;
}

function Latest({ list, failed, lang, navigate }: { list: AdminRequest[] | null; failed: boolean; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  return (
    <Card className="is-wide" link={w.seeAll} note={w.latestNote} onLink={() => navigate("requests")} title={w.latest}>
      {!list && <p className="dash-empty">{failed ? w.listFailed : w.loading}</p>}
      {list && list.length === 0 && <p className="dash-empty">{w.noRequests}</p>}
      {list && list.length > 0 && (
        <div className="dash-table-scroll">
          <table className="dash-table dash-requests">
            <thead>
              <tr>{[w.customer, w.sends, w.answers, w.stands, w.next].map((head) => <th key={head} scope="col">{head}</th>)}</tr>
            </thead>
            <tbody>
              {list.slice(0, TABLE_ROWS).map((request) => (
                <tr key={request.id}>
                  <th scope="row">{request.name || w.noName}<small>{shortDateText(request.createdAtMs, lang)}</small></th>
                  <td>{whatText(request, lang)}<small>{request.shipMode === "air" ? w.byAir : w.bySea}, {countryName({ id: request.countryId, name: request.countryName }, lang)}</small></td>
                  <td>
                    <ul>{request.companies.map((company) => (
                      <li key={company.requestId || company.code}>{company.businessName} <b>{companyAnswer(company, lang)}</b></li>
                    ))}</ul>
                  </td>
                  <td><span className={`dash-stage is-${request.stage}`}>{STAGE_TEXT[lang][request.stage]}</span></td>
                  <td>
                    <div className="dash-actions">
                      {request.stage === "waiting" && <RemindButton lang={lang} requestId={request.requestId} />}
                      <CallLink lang={lang} phone={request.phone} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const TODO_ICON: Record<Todo["kind"], ReactNode> = {
  whatsapp: <MessageCircle size={18} />,
  price: <TriangleAlert size={18} />,
  undecided: <Phone size={18} />,
  approvals: <Building2 size={18} />,
  purchases: <Car size={18} />,
  shipments: <Package size={18} />,
  bills: <ReceiptText size={18} />,
  countries: <Globe2 size={18} />,
  profiles: <Building2 size={18} />,
};
const TODO_TAB: Record<Todo["kind"], string> = {
  whatsapp: "support", price: "requests", undecided: "requests", approvals: "businesses", purchases: "operations",
  shipments: "operations", bills: "bills", countries: "waiting", profiles: "businesses",
};

function TodoCard({ todos, lang, navigate }: { todos: Todo[]; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  return (
    <Card note={w.todoNote} title={w.todo}>
      {todos.length === 0 && <p className="dash-empty">{w.todoNothing}</p>}
      <ul className="dash-todo">
        {todos.map((todo) => {
          const words = todoText(todo, Date.now(), lang);
          return (
            <li key={`${todo.kind}-${"id" in todo ? `${todo.id}-${todo.businessName}` : ""}`}>
              <span aria-hidden="true" className={todo.kind === "whatsapp" || todo.kind === "price" || todo.kind === "undecided" ? "dash-icon is-hot" : "dash-icon"}>{TODO_ICON[todo.kind]}</span>
              <div><strong>{words.title}</strong><span>{words.note}</span></div>
              <button className="dash-button" onClick={() => navigate(TODO_TAB[todo.kind], todo.kind === "whatsapp" ? "whatsapp" : undefined)} type="button">{words.button}</button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Companies({ data, lang, navigate }: { data: Dashboard; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  return (
    <Card link={w.openVolume} note={w.companiesNote} onLink={() => navigate("volume")} title={w.companies}>
      {data.companies.length === 0 ? <p className="dash-empty">{w.noCompanies}</p> : (
        <div className="dash-table-scroll">
          <table className="dash-table dash-companies">
            <thead>
              <tr>
                <th scope="col">{w.company}</th>
                {[w.gotRequests, w.answered, w.answerTime, w.accepted, w.packages, w.billed].map((head) => <th className="is-number" key={head} scope="col">{head}</th>)}
                <th scope="col">{w.paidShare}</th>
                <th className="is-number" scope="col">{w.owesLaawol}</th>
              </tr>
            </thead>
            <tbody>
              {data.companies.map((company) => {
                const paid = share(company.paidCents, company.billedCents);
                return (
                  <tr key={company.businessId}>
                    <th scope="row">{company.name}{company.waiting > 0 && <small className="dash-late">{count(company.waiting, lang)} {w.waitingNow}</small>}</th>
                    <td className="is-number" data-label={w.gotRequests}>{count(company.asked, lang)}</td>
                    <td className="is-number" data-label={w.answered}>{company.asked > 0 ? formatPercent(share(company.replied, company.asked), lang) : "–"}{company.automatic > 0 && <small>{count(company.automatic, lang)} {w.automatic}</small>}</td>
                    <td className="is-number" data-label={w.answerTime}>{company.medianMinutes === null ? "–" : formatMinutes(company.medianMinutes, lang)}</td>
                    <td className="is-number" data-label={w.accepted}>{count(company.accepted, lang)}</td>
                    <td className="is-number" data-label={w.packages}>{count(company.packages, lang)}{company.askedPackages > 0 && <small>{count(company.askedPackages, lang)} {w.fromRequests}</small>}</td>
                    <td className="is-number" data-label={w.billed}>{formatDollars(company.billedCents, lang)}</td>
                    <td data-label={w.paidShare}>
                      {company.billedCents > 0 ? (
                        <span className="dash-meter"><span aria-hidden="true" className="dash-track"><span style={{ width: `${Math.min(100, paid)}%` }} /></span><b>{formatPercent(paid, lang)}</b></span>
                      ) : "–"}
                    </td>
                    <td className="is-number" data-label={w.owesLaawol}>{company.unpaidCents === null ? "–" : formatDollars(company.unpaidCents, lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const ACTIVITY_ICON: Record<ActivityKind, ReactNode> = {
  request_sent: <Send size={16} />,
  price_sent: <ReceiptText size={16} />,
  accepted: <CheckCircle2 size={16} />,
  refused: <XCircle size={16} />,
  customer_refused: <XCircle size={16} />,
  account: <UserPlus size={16} />,
  packages: <Package size={16} />,
  received: <Package size={16} />,
  application: <Building2 size={16} />,
  waitlist: <Globe2 size={16} />,
};

function Activity({ data, lang }: { data: Dashboard; lang: DashLang }) {
  const w = DASH_WORDS[lang];
  const [all, setAll] = useState(false);
  const shown = all ? data.activity : data.activity.slice(0, ACTIVITY_ROWS);
  return (
    <Card title={w.activity}>
      {shown.length === 0 && <p className="dash-empty">{w.activityNothing}</p>}
      <ol className="dash-activity">
        {shown.map((row) => (
          <li key={row.id}>
            <span aria-hidden="true" className={`dash-icon is-${row.kind}`}>{ACTIVITY_ICON[row.kind]}</span>
            <div>
              <span>{activityText(row, {
                lang,
                what: row.what.length ? whatText({ pieces: row.what }, lang) : "",
                country: row.countryId || row.countryName ? countryName({ id: row.countryId, name: row.countryName }, lang) : "",
              })}</span>
              <small>{shortDateText(row.atMs, lang)}, {clockText(row.atMs, lang)}</small>
            </div>
          </li>
        ))}
      </ol>
      {data.activity.length > ACTIVITY_ROWS && (
        <button className="dash-button" onClick={() => setAll((old) => !old)} type="button">{all ? w.less : w.more}</button>
      )}
    </Card>
  );
}

function Countries({ data, lang, navigate }: { data: Dashboard; lang: DashLang; navigate: Navigate }) {
  const w = DASH_WORDS[lang];
  const name = (row: { countryId: string; countryName: string }) => countryName({ id: row.countryId, name: row.countryName }, lang);
  return (
    <Card link={w.openWaitlist} note={w.countriesNote} onLink={() => navigate("waiting")} title={w.countries}>
      <Bars rows={data.routes.slice(0, 6).map((row) => ({
        id: row.countryId || row.countryName,
        label: name(row),
        value: row.packages + row.requests,
        text: packagesText(row.packages, lang),
        note: [requestsText(row.requests, lang), row.askedPackages > 0 ? `${packagesText(row.askedPackages, lang)} ${w.fromRequests}` : "", row.billedCents > 0 ? formatDollars(row.billedCents, lang) : ""].filter(Boolean).join(", "),
      }))} />
      <h3>{w.wanted}</h3>
      {data.waitlist.length === 0 ? <p className="dash-empty">{w.wantedNothing}</p> : (
        <ul className="dash-lines">{data.waitlist.map((row) => <li key={`${row.countryId || row.countryName}_${row.shipMode}`}><span>{name(row)}{wayText(row.shipMode, lang)}</span><b>{peopleText(row.count, lang)}</b></li>)}</ul>
      )}
    </Card>
  );
}

export function AdminDashboard({ firstName, metrics, waiting, businessNames, navigate }: {
  firstName: string;
  metrics: AdminTodayMetrics;
  waiting: LaawolWaiting;
  businessNames: Record<string, string>;
  navigate: Navigate;
}) {
  const lang: DashLang = currentLanguage() === "fr" ? "fr" : "en";
  const w = DASH_WORDS[lang];
  const [days, setDays] = useState<DashPeriod>(30);
  const [reload, setReload] = useState(0);
  const totals = useServerTotals<unknown>("getAdminOverview", { view: "dashboard", days });
  const data = useMemo(() => parseDashboard(totals.data), [totals.data]);
  const requests = useLatestRequests(reload);
  const { refresh } = totals;
  const refreshAll = useCallback(() => {
    refresh(true);
    setReload((old) => old + 1);
  }, [refresh]);

  const waitingRequests = useMemo(
    () => requests.list?.filter((row) => row.stage === "waiting").sort((a, b) => a.createdAtMs - b.createdAtMs) ?? null,
    [requests.list],
  );
  const [moveAll, setMoveAll] = useState<{ busy: boolean; error: boolean; moved: number | null }>({ busy: false, error: false, moved: null });
  async function moveAllToCompanies() {
    if (moveAll.busy || !window.confirm(w.handoverMoveAllConfirm)) return;
    setMoveAll({ busy: true, error: false, moved: null });
    try {
      const result = await httpsCallable(functions, "whatsappConversation", { timeout: 300_000 })({ action: "handOverBelonging" });
      const data = (result.data ?? {}) as { moved?: unknown };
      setMoveAll({ busy: false, error: false, moved: Number(data.moved) || 0 });
    } catch {
      setMoveAll({ busy: false, error: true, moved: null });
    }
  }
  const handover = useMemo(
    () => laawolWaitingRows(waiting.byBusiness, {
      ...Object.fromEntries((data?.companies ?? []).map((company) => [company.businessId, company.name])), ...waiting.names, ...businessNames,
    }).filter((row) => row.id !== "unassigned"),
    [businessNames, data, waiting.byBusiness, waiting.names],
  );
  const todos = useMemo(() => todoList({
    requests: requests.list ?? [],
    nowMs: Date.now(),
    whatsapp: { count: waiting.laawolWaiting, oldestMs: waiting.oldestLaawolWaitingAtMs },
    approvals: metrics.needsReview,
    purchases: metrics.pendingPurchases,
    shipments: metrics.pendingShipments + metrics.pendingFreight,
    profiles: metrics.missingProfiles,
    bills: { unpaidCents: data?.bills.unpaidCents ?? 0, companies: data?.bills.byBusiness.length ?? 0 },
    waitlist: data?.waitlist ?? [],
  }), [data, metrics, requests.list, waiting.laawolWaiting, waiting.oldestLaawolWaitingAtMs]);

  const handoverCard = (
    <Card link={w.openSupport} note={w.handoverNote} onLink={() => navigate("support", "whatsapp")} title={w.handover}>
      {handover.length === 0 ? (
        <>
          <p className="dash-empty">{w.handoverNothing}</p>
          {moveAll.moved !== null && <p className="dash-note" role="status">{w.handoverMoved} {count(moveAll.moved, lang)}</p>}
        </>
      ) : (
        <>
          <p className="dash-figure"><b>{count(waiting.belongingWaiting, lang)}</b></p>
          <Bars rows={handover.map((row) => ({ id: row.id, label: row.name, value: row.count, text: count(row.count, lang) }))} />
          {/* Owner 2026-12-20: hand the old ones over in one go, with no alert to anyone. */}
          <div className="dash-handover-move">
            <button aria-busy={moveAll.busy} className="dash-button" disabled={moveAll.busy} onClick={moveAllToCompanies} type="button">
              {moveAll.busy ? w.handoverMoving : w.handoverMoveAll}
            </button>
            <p className="dash-note">{moveAll.error ? w.handoverFailed : w.handoverMoveAllNote}</p>
          </div>
        </>
      )}
    </Card>
  );
  // A period that could not be read leaves the old numbers: show whose they are.
  const shownDays = totals.error && data ? data.days : days;
  const now = Date.now();
  const best = data ? busiestText(busiestBlock(data.whenSent.cells), lang) : "";
  return (
    <div className="dash" data-no-translate lang={lang}>
      <header className="dash-top">
        <div>
          <h1>{greeting(now, lang)}{firstName && `, ${firstName}`}</h1>
          <p>{longDateText(now, lang)}{data && `. ${lang === "fr" ? "Mis à jour à" : "Updated"} ${clockText(data.computedAtMs, lang)}`}</p>
        </div>
        <div className="dash-top-tools">
          <div aria-label={w.period} className="dash-periods" role="group">
            {DASH_PERIODS.map((value) => (
              <button aria-pressed={shownDays === value} key={value} onClick={() => setDays(value)} type="button">{periodText(value, lang)}</button>
            ))}
          </div>
          <button aria-busy={totals.loading} className="dash-button" disabled={totals.loading} onClick={refreshAll} type="button">
            <RefreshCw aria-hidden="true" size={15} /> {totals.loading ? w.refreshing : w.refresh}
          </button>
        </div>
      </header>

      {totals.error && data && <p className="dash-notice" role="alert">{w.stale}</p>}
      {data && !data.complete && <p className="dash-notice">{w.partial}</p>}
      {!data && (
        <section aria-busy={totals.loading} className="dash-card dash-first">
          <p>{totals.error ? w.failed : w.loading}</p>
          {totals.error && <button className="dash-button" onClick={refreshAll} type="button">{w.tryAgain}</button>}
        </section>
      )}
      {/* What waits does not depend on the numbers: it stays when they cannot be read. */}
      {!data && (
        <>
          <div className="dash-row">
            <TodoCard lang={lang} navigate={navigate} todos={todos} />
            {handoverCard}
          </div>
          <Latest failed={requests.failed} lang={lang} list={requests.list} navigate={navigate} />
        </>
      )}

      {data && (
        <div className={totals.loading ? "dash-body is-loading" : "dash-body"}>
          <Hero cut={requests.cut} data={data} lang={lang} navigate={navigate} waiting={waitingRequests} />
          <TodayStrip data={data} lang={lang} />
          <Kpis data={data} lang={lang} navigate={navigate} />
          <div className="dash-row is-main">
            <Sources data={data} lang={lang} navigate={navigate} />
            <DownloadCountries data={data} lang={lang} />
          </div>
          <div className="dash-row is-main">
            <Trends data={data} lang={lang} />
            <TodoCard lang={lang} navigate={navigate} todos={todos} />
          </div>
          <Latest failed={requests.failed} lang={lang} list={requests.list} navigate={navigate} />
          <Companies data={data} lang={lang} navigate={navigate} />
          <div className="dash-row is-main">
            <Card note={w.whenNote} title={w.whenTitle}>
              {data.whenSent.total === 0 ? <p className="dash-empty">{w.whenNothing}</p> : (
                <>
                  {best && <p className="dash-say">{best}</p>}
                  <WeekHeat blocks={heatBlocks(data.whenSent.cells)} lang={lang} title={w.whenTitle} />
                </>
              )}
            </Card>
            <Card title={w.mixTitle}>
              {data.kpis.requests.value === 0 && <p className="dash-empty">{w.activityNothing}</p>}
              <Split lang={lang} parts={[{ id: "sea", label: w.sea, value: data.mix.ship.sea }, { id: "air", label: w.air, value: data.mix.ship.air }]} title={w.mixShip} />
              <Split lang={lang} parts={[{ id: "barrel", label: w.barrel, value: data.mix.kinds.barrel }, { id: "box", label: w.box, value: data.mix.kinds.box }, { id: "car", label: w.car, value: data.mix.kinds.car }, { id: "other", label: w.other, value: data.mix.kinds.other }]} title={w.mixKinds} />
              <Split lang={lang} parts={[{ id: "fr", label: w.french, value: data.mix.language.fr }, { id: "en", label: w.english, value: data.mix.language.en }, { id: "unknown", label: w.unknown, value: data.mix.language.unknown }]} title={w.mixLanguage} />
              <Split lang={lang} parts={[{ id: "web", label: w.web, value: data.mix.channel.web }, { id: "app", label: w.app, value: data.mix.channel.app }, { id: "whatsapp", label: w.whatsapp, value: data.mix.channel.whatsapp }, { id: "other", label: w.other, value: data.mix.channel.other }]} title={w.mixChannel} />
              <Split lang={lang} parts={[{ id: "laawol", label: w.foundLaawol, value: data.mix.found.laawol }, { id: "business", label: w.foundBusiness, value: data.mix.found.business }, { id: "unknown", label: w.unknown, value: data.mix.found.unknown }]} title={w.mixFound} />
            </Card>
          </div>
          <div className="dash-row">
            <Activity data={data} lang={lang} />
            <div className="dash-stack">
              <Countries data={data} lang={lang} navigate={navigate} />
              <Card note={lang === "fr" ? `${data.repeat.windowDays} derniers jours` : `Last ${data.repeat.windowDays} days`} title={w.repeat}>
                {data.repeat.customers === 0 ? <p className="dash-empty">{w.repeatNothing}</p> : (
                  <>
                    <p className="dash-figure"><b>{formatPercent(data.repeat.sharePct, lang)}</b> {lang === "fr" ? `${count(data.repeat.repeatCustomers, lang)} clients sur ${count(data.repeat.customers, lang)}` : `${count(data.repeat.repeatCustomers, lang)} of ${count(data.repeat.customers, lang)} customers`}</p>
                    <span aria-hidden="true" className="dash-track"><span style={{ width: `${Math.min(100, data.repeat.sharePct)}%` }} /></span>
                  </>
                )}
              </Card>
            </div>
          </div>
          <div className="dash-row is-three">
            <Card link={w.openInsights} onLink={() => navigate("insights")} title={w.lost}>
              {data.lost.total === 0 ? <p className="dash-empty">{w.lostNothing}</p> : (
                <>
                  <Bars rows={[
                    { id: "expired", label: w.lostExpired, value: data.lost.byStatus.expired, text: count(data.lost.byStatus.expired, lang) },
                    { id: "declined", label: w.lostDeclined, value: data.lost.byStatus.declined, text: count(data.lost.byStatus.declined, lang) },
                    { id: "customer", label: w.lostCustomer, value: data.lost.byStatus.customerDeclined, text: count(data.lost.byStatus.customerDeclined, lang) },
                    { id: "cancelled", label: w.lostCancelled, value: data.lost.byStatus.cancelled, text: count(data.lost.byStatus.cancelled, lang) },
                  ].filter((row) => row.value > 0).sort((a, b) => b.value - a.value)} />
                  {data.lost.byReason.length > 0 && (
                    <>
                      <h3>{w.lostReasons}</h3>
                      <ul className="dash-lines">{data.lost.byReason.slice(0, 5).map((row) => <li key={row.reason}><span>{reasonLabel(row.reason, lang)}</span><b>{count(row.count, lang)}</b></li>)}</ul>
                    </>
                  )}
                </>
              )}
            </Card>
            {handoverCard}
            <Card link={w.openBills} note={w.billsNote} onLink={() => navigate("bills")} title={w.bills}>
              {data.bills.unpaidCents === null ? <p className="dash-empty">{w.notRead}</p> : data.bills.unpaidCents === 0 ? <p className="dash-empty">{w.billsNothing}</p> : (
                <>
                  <p className="dash-figure"><b>{formatDollars(data.bills.unpaidCents, lang)}</b></p>
                  <Bars rows={data.bills.byBusiness.map((row) => ({ id: row.businessId, label: row.name, value: row.unpaidCents, text: formatDollars(row.unpaidCents, lang) }))} />
                </>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
