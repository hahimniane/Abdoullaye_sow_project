"use client";

// "Laawol handles it" (super admins, docs/LAAWOL_HANDLES.md §6): the asks Laawol prices for customers, the
// calls to make, and Send / Hold / "Customer agreed on the phone". Everything goes through requestMessages
// admin actions; only the settings document is read directly. Words come from lib/laawol-handles-admin.ts in
// both languages (the page is data-no-translate, as names, numbers and codes must be).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { ArrowLeft, Phone, RefreshCw, Settings } from "lucide-react";

import { ShipModeLabel } from "@/components/business/ships-by";
import { confirmImportantAction } from "@/lib/action-confirmation";
import { pieceLines, telHref, whatText } from "@/lib/admin-requests";
import { db, functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { arrivesAbout, dateTimeText, dayText, handledRefusalText, labelled, tagText } from "@/lib/laawol-handles";
import {
  adminWords,
  agreedByText,
  bestAnswerText,
  callCompanyText,
  chooseConfirmText,
  deadlineText,
  destinationText,
  groupByTab,
  HANDLED_TABS,
  heldByText,
  meetText,
  parseHandledDetail,
  parseHandledList,
  priorityText,
  reachedText,
  sentByText,
  settingsDraft,
  validateSettings,
  whyText,
  type HandledDetail,
  type HandledRow,
  type HandledTab,
  type SettingsDraft,
  type SettingsError,
} from "@/lib/laawol-handles-admin";
import { moneyText, requestFailure, type Lang } from "@/lib/package-requests";

const TIMEOUT_MS = 30_000;

/** One requestMessages call that always ends. */
async function adminCall(data: Record<string, unknown>): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      httpsCallable(functions, "requestMessages", { timeout: TIMEOUT_MS })(data),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
    return result.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function PhoneAction({ phone, label }: { phone: string; label: string }) {
  if (!telHref(phone)) return null;
  return (
    <a className="secondary-button" href={telHref(phone)}>
      <Phone aria-hidden="true" size={16} /> {label}
    </a>
  );
}

function Card({ item, lang, onOpen }: { item: HandledRow; lang: Lang; onOpen: () => void }) {
  const w = adminWords(lang);
  return (
    <li className="lh-admin-card">
      <button className="lh-admin-open" onClick={onOpen} type="button">
        <span className="lh-admin-line">
          <ShipModeLabel lang={lang} mode={item.shipMode} />
          <strong>{item.customerName || item.customerPhone}</strong>
          <span className="lh-muted">{item.code}</span>
        </span>
        <span className="lh-muted">{[destinationText(item, lang), priorityText(item.priority, lang), item.ready ? w.readyNow : ""].filter(Boolean).join(" · ")}</span>
        <span className="lh-muted">{item.sentAtMs ? `${item.sentAuto ? sentByText({ sentAuto: true, sentByName: "", sentAtMs: item.sentAtMs }, lang) : `${w.sent}, ${dateTimeText(item.sentAtMs, lang)}`}` : deadlineText(item, lang)}</span>
        {item.result && (
          <span>
            <strong>{item.result.businessName}</strong> {item.result.totalCents !== null && moneyText(item.result.totalCents, lang)} <span className="lh-pill">{tagText(item.result.tag, lang)}</span>
          </span>
        )}
        {item.held && <span className="lh-warn">{w.held}</span>}
        {item.chosen && <span className="lh-pill">{w.chosen}</span>}
        {item.tab === "needs_call" && <span className="lh-warn">{w.noPriceCall}</span>}
        {item.tab === "sent" && !item.chosen && item.reached && <span className={reachedText(item.reached, lang) === w.notReached ? "lh-warn" : "lh-muted"}>{reachedText(item.reached, lang)}</span>}
      </button>
      {(item.tab === "needs_call" || item.companyCalls.length > 0) && (
        <span className="lh-admin-line">
          {item.tab === "needs_call" && <PhoneAction label={w.callCustomer} phone={item.customerPhone} />}
          {item.companyCalls.map((call) => (
            <span className="lh-admin-line" key={call.requestId}>
              <PhoneAction label={callCompanyText(call.businessName, lang)} phone={call.phone} />
              <span className="lh-muted">{call.reason === "best_price" ? w.bestUnanswered : w.noPriceYet}</span>
            </span>
          ))}
        </span>
      )}
    </li>
  );
}

function Detail({ askId, lang, onBack, onChanged }: { askId: string; lang: Lang; onBack: () => void; onChanged: () => void }) {
  const w = adminWords(lang);
  const [detail, setDetail] = useState<HandledDetail | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setFailed("");
    try {
      const parsed = parseHandledDetail(await adminCall({ action: "adminHandledDetail", askId }));
      if (parsed) setDetail(parsed);
      else setFailed(w.loadFailed);
    } catch (err) {
      const failure = requestFailure(err);
      setFailed(failure.reason === "handled_not_found" ? handledRefusalText(failure.reason, lang) : w.loadFailed);
    }
  }, [askId, lang, w.loadFailed]);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(name: string, data: Record<string, unknown>) {
    setBusy(name);
    setError("");
    try {
      await adminCall({ ...data, askId });
      await load();
      onChanged();
    } catch (err) {
      const failure = requestFailure(err);
      // The page is data-no-translate: this feature's refusals carry their own French.
      setError(handledRefusalText(failure.reason, lang) || (failure.reason && lang === "en" ? failure.message : w.actionFailed));
    } finally {
      setBusy("");
    }
  }

  async function send() {
    if (await confirmImportantAction(w.sendConfirm, w.sendConfirm)) await act("send", { action: "adminHandledSend" });
  }

  async function agreed(requestId: string, name: string) {
    const question = chooseConfirmText(name, lang);
    if (await confirmImportantAction(question, question)) await act(`agreed:${requestId}`, { action: "adminHandledAgreed", requestId });
  }

  const ask = detail?.ask;
  const closed = Boolean(ask && (ask.agreed || ask.chosen));
  return (
    <section className="stack">
      <button className="text-button" onClick={onBack} style={{ minHeight: 44 }} type="button"><ArrowLeft aria-hidden="true" size={16} /> {w.back}</button>
      {!detail && !failed && <div className="empty-state">{w.loading}</div>}
      {failed && (
        <div className="empty-state" role="alert">
          {failed} <button className="secondary-button" onClick={() => void load()} type="button"><RefreshCw aria-hidden="true" size={14} /></button>
        </div>
      )}
      {detail && ask && (
        <>
          <div className="lh-admin-card">
            <span className="lh-admin-line">
              <ShipModeLabel lang={lang} mode={ask.shipMode} />
              <strong>{ask.customerName}</strong>
              <span className="lh-muted">{ask.code}</span>
            </span>
            <span>{[destinationText(ask, lang), labelled(w.priority, priorityText(ask.priority, lang), lang), ask.ready ? w.readyNow : ""].filter(Boolean).join(" · ")}</span>
            <span>{whatText(ask, lang)}</span>
            {pieceLines(ask, lang).map((line) => <span className="lh-muted" key={line}>{line}</span>)}
            {ask.neededBy && <span className="lh-muted">{dayText(ask.neededBy, lang)}</span>}
            {ask.pickupAddress && <span className="lh-muted">{labelled(w.pickup, ask.pickupAddress, lang)}</span>}
            <span className="lh-muted">{deadlineText(ask, lang)}</span>
            <span className="lh-admin-line">
              {ask.customerPhone || w.noNumber}
              <PhoneAction label={w.callCustomer} phone={ask.customerPhone} />
            </span>
            {(ask.receiverName || ask.receiverPhone) && (
              <span className="lh-admin-line">
                <span className="lh-muted">{w.receiver}</span> {ask.receiverName} {ask.receiverPhone}
              </span>
            )}
            {ask.sentAtMs > 0 && <span>{sentByText(ask, lang)}</span>}
            {ask.sentAtMs > 0 && <span className={ask.reached && reachedText(ask.reached, lang) === w.notReached ? "lh-warn" : "lh-muted"}>{reachedText(ask.reached, lang)}</span>}
            {ask.held && <span className="lh-warn">{heldByText(ask.heldByName, lang)}</span>}
            {ask.agreedByName && <span>{agreedByText(ask.agreedByName, ask.agreedAtMs, lang)}</span>}
            {!closed && !ask.sentAtMs && (
              <span className="lh-admin-line">
                {detail.result && <button className="primary-button lh-action" data-loading={busy === "send"} disabled={busy !== ""} onClick={() => void send()} type="button">{w.send}</button>}
                <button className="secondary-button lh-action" data-loading={busy === "hold"} disabled={busy !== ""} onClick={() => void act("hold", { action: "adminHandledHold", hold: !ask.held })} type="button">{ask.held ? w.release : w.hold}</button>
              </span>
            )}
            {error && <p className="customer-field-error" role="alert">{error}</p>}
          </div>
          <ul className="lh-admin-list">
            {detail.companies.map((company) => {
              const winner = company.requestId === detail.result?.requestId;
              return (
                <li className={`lh-admin-card ${winner ? "winner" : ""}`} key={company.requestId}>
                  <span className="lh-admin-line">
                    <strong>{company.businessName}</strong>
                    {winner && detail.result && <span className="lh-pill">{tagText(detail.result.tag, lang)}</span>}
                    {company.totalCents !== null && <strong>{moneyText(company.totalCents, lang)}</strong>}
                  </span>
                  {winner && detail.result && <span>{whyText(detail.result.why, detail.result.tag, lang)}</span>}
                  {company.state === "declined" && <span className="lh-muted">{w.declined}</span>}
                  {company.state === "no_answer" && <span className="lh-muted">{w.noAnswer}</span>}
                  {company.state === "waiting" && <span className="lh-warn">{w.noPriceYet}</span>}
                  {company.transit && <span className="lh-muted">{arrivesAbout(company.transit, lang)}</span>}
                  {ask.neededBy && company.canMeet && <span className="lh-muted">{meetText(company.canMeet, ask.neededBy, lang)}</span>}
                  {company.bestPrice && <span className="lh-muted">{bestAnswerText(company.bestPrice, lang)}</span>}
                  <span className="lh-admin-line">
                    <PhoneAction label={callCompanyText(company.businessName, lang)} phone={company.phone} />
                    {!closed && company.final && company.totalCents !== null && (
                      <button className="secondary-button lh-action" data-loading={busy === `agreed:${company.requestId}`} disabled={busy !== ""} onClick={() => void agreed(company.requestId, company.businessName)} type="button">{w.agreed}</button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <span className="lh-muted">{dateTimeText(ask.createdAtMs, lang)}</span>
        </>
      )}
    </section>
  );
}

const NUMBER_FIELDS = ["bothDays", "bothPercent", "windowHours", "fastWindowHours"] as const;

function SettingsCard({ lang }: { lang: Lang }) {
  const w = adminWords(lang);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<SettingsError[]>([]);
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    setFailed(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.race([
      getDoc(doc(db, "platformConfig", "laawolHandles")),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ])
      .then((snapshot) => setDraft(settingsDraft(snapshot.data())))
      .catch(() => setFailed(true))
      .finally(() => clearTimeout(timer));
  }, []);
  useEffect(load, [load]);

  if (failed) return <div className="empty-state" role="alert">{w.loadFailed} <button className="secondary-button" onClick={load} type="button"><RefreshCw aria-hidden="true" size={14} /></button></div>;
  if (!draft) return <div className="empty-state">{w.loading}</div>;
  const set = (patch: Partial<SettingsDraft>) => {
    setMessage("");
    setErrors([]);
    setDraft({ ...draft, ...patch });
  };

  async function save() {
    if (!draft) return;
    const checked = validateSettings(draft);
    setErrors(checked.errors);
    if (!checked.settings) {
      setMessage(w.checkSettings);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await adminCall({ action: "adminHandledSettings", settings: checked.settings });
      setMessage(w.saved);
    } catch (err) {
      const failure = requestFailure(err);
      setMessage(handledRefusalText(failure.reason, lang) || (failure.reason && lang === "en" ? failure.message : w.actionFailed));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (key: "enabled" | "autoSend" | "whatsappOn", label: string) => (
    <label className="lh-switch">
      <input checked={draft[key]} onChange={(event) => set({ [key]: event.target.checked })} role="switch" type="checkbox" />
      <span>{label}</span>
    </label>
  );
  const labels = { bothDays: w.setBothDays, bothPercent: w.setBothPercent, windowHours: w.setWindow, fastWindowHours: w.setFastWindow };
  return (
    <div className="lh-admin-card lh-settings">
      {toggle("enabled", w.setEnabled)}
      {toggle("autoSend", w.setAuto)}
      {NUMBER_FIELDS.map((key) => (
        <label key={key}>
          <span>{labels[key]}</span>
          <input aria-invalid={errors.includes(key)} inputMode="numeric" min={0} onChange={(event) => set({ [key]: event.target.value })} type="number" value={draft[key]} />
        </label>
      ))}
      {toggle("whatsappOn", w.setWhatsApp)}
      <label>
        <span>{w.setPhone}</span>
        <input aria-invalid={errors.includes("callPhoneE164")} onChange={(event) => set({ callPhoneE164: event.target.value })} placeholder="+12125551234" type="tel" value={draft.callPhoneE164} />
      </label>
      <button className="primary-button lh-action" data-loading={busy} disabled={busy} onClick={() => void save()} type="button">{w.save}</button>
      {message && <p className={errors.length ? "customer-field-error" : "lh-muted"} role="status">{message}</p>}
    </div>
  );
}

export function AdminHandlesView({ previewMode, focusAskId = "" }: { previewMode: boolean; focusAskId?: string }) {
  const lang: Lang = currentLanguage() === "fr" ? "fr" : "en";
  const w = adminWords(lang);
  const [list, setList] = useState<HandledRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<HandledTab | null>(null);
  const [openId, setOpenId] = useState(focusAskId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Only the latest load's answer is shown.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const run = ++latest.current;
    setLoading(true);
    setFailed(false);
    try {
      const rows = parseHandledList(await adminCall({ action: "adminHandledList" }));
      if (run === latest.current) setList(rows);
    } catch {
      if (run === latest.current) setFailed(true);
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (previewMode) {
      setLoading(false);
      return;
    }
    void load();
  }, [load, previewMode]);
  useEffect(() => {
    if (focusAskId) setOpenId(focusAskId);
  }, [focusAskId]);

  const grouped = useMemo(() => groupByTab(list ?? []), [list]);
  // Opens on the first tab with something to do.
  const shownTab: HandledTab = tab ?? HANDLED_TABS.find((id) => grouped[id].length > 0) ?? "ready";

  return (
    <div className="stack" data-no-translate>
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>{w.title}</h2>
        </div>
        <div className="totals-status">
          <button aria-pressed={settingsOpen} className="ghost-button compact" onClick={() => setSettingsOpen((open) => !open)} style={{ minHeight: 44 }} type="button"><Settings aria-hidden="true" size={14} /> {w.settings}</button>
          <button aria-busy={loading} className="ghost-button compact" disabled={loading || previewMode} onClick={() => void load()} style={{ minHeight: 44 }} type="button"><RefreshCw aria-hidden="true" size={14} /> {w.refresh}</button>
        </div>
      </section>
      {settingsOpen && !previewMode && <SettingsCard lang={lang} />}
      {openId ? (
        <Detail askId={openId} key={openId} lang={lang} onBack={() => setOpenId("")} onChanged={() => void load()} />
      ) : (
        <>
          <div className="arq-tabs">
            {HANDLED_TABS.map((id) => (
              <button aria-pressed={shownTab === id} key={id} onClick={() => setTab(id)} type="button">{w[id]} ({grouped[id].length})</button>
            ))}
          </div>
          {loading && !list && <div className="empty-state">{w.loading}</div>}
          {failed && <div className="empty-state" role="alert">{w.loadFailed}</div>}
          {list && grouped[shownTab].length === 0 && !failed && <div className="empty-state">{w.empty}</div>}
          <ul className="lh-admin-list">
            {grouped[shownTab].map((item) => <Card item={item} key={item.askId} lang={lang} onOpen={() => setOpenId(item.askId)} />)}
          </ul>
        </>
      )}
    </div>
  );
}
