"use client";

// Requests page, tab "Didn't send" (docs/UNSENT_REQUESTS.md §4): what people typed in "Send a package" and never
// sent, with the numbers to call them. Read and marked through the super-admin-only requestMessages callable, like
// the requests themselves. Static strings are in lib/french-dom.ts; anything typed is data-no-translate.

import { useState } from "react";
import { MessageCircle, Phone } from "lucide-react";

import {
  draftDevice,
  draftFieldRows,
  draftLanguage,
  draftPhones,
  draftRefusals,
  draftRoute,
  draftStepWords,
  draftWhen,
  tappedText,
  type AdminDraft,
  type DraftShow,
} from "@/lib/admin-drafts";

function DraftRow({ draft, lang, onCalled }: { draft: AdminDraft; lang: "en" | "fr"; onCalled: (draftId: string, change: { note: string } | { undo: true }) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function mark(change: { note: string } | { undo: true }) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onCalled(draft.draftId, change);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const phones = draftPhones(draft);
  const refusals = draftRefusals(draft);
  return (
    <li className="wr-admin-row arq-row">
      <div className="arq-head">
        <strong className="arq-name">
          {draft.names.length > 0 ? <span data-no-translate>{draft.names.join(", ")}</span> : <span>No name</span>}
        </strong>
        {draft.status === "sent" && <span className="arq-stage arq-accepted">Sent</span>}
        {draft.sentLater && <span className="arq-stage arq-accepted">Sent a request later</span>}
        {draft.called && <span className="wr-tag">Called</span>}
      </div>
      <span className="wr-item-meta">
        <span data-no-translate>{draftWhen(draft.createdAtMs, lang)}</span>
        <span data-no-translate>{draftDevice(draft, lang)}</span>
        <span data-no-translate>{draftLanguage(draft, lang)}</span>
      </span>
      {phones.length === 0 && <span className="arq-muted">No number</span>}
      {phones.map((row) => (
        <div className="arq-phone-row" key={row.phone}>
          <span className="arq-number" data-no-translate>{row.phone}</span>
          {row.account && <span className="wr-tag">Account</span>}
          {row.role === "sender" && <span className="wr-tag">{"Sender's number"}</span>}
          {row.role === "receiver" && <span className="wr-tag">{"Receiver's number"}</span>}
          {!row.complete && <span className="arq-muted">No country code</span>}
          {row.tel && <a className="wr-call" href={row.tel}><Phone aria-hidden="true" size={15} /> <span>Call</span></a>}
          {row.whatsapp && <a className="arq-whatsapp" href={row.whatsapp} rel="noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={15} /> <span>WhatsApp</span></a>}
        </div>
      ))}
      <span className="wr-item-main" data-no-translate>{draftRoute(draft, lang)}</span>
      <div className="arq-stopped">
        <span><span className="arq-muted">Stopped at:</span> <strong>{draftStepWords(draft.step)}</strong></span>
        {refusals.map((refusal) => (
          <span key={refusal.key}>
            <span data-no-translate>{tappedText(refusal, lang)}</span>{" "}
            {refusal.messages.map((message) => <span key={message}>{message} </span>)}
            {refusal.step !== draft.step && <span className="arq-muted">({draftStepWords(refusal.step)})</span>}
          </span>
        ))}
      </div>
      <details>
        <summary>Everything they typed</summary>
        <dl className="arq-fields">
          {draftFieldRows(draft.fields, lang).map((field) => (
            <div key={field.key}>
              <dt>{field.label}</dt>
              <dd data-no-translate>{field.value}</dd>
            </div>
          ))}
        </dl>
        {draft.stepsSeen.length > 0 && (
          <>
            <p className="arq-muted">Screens seen</p>
            <ol>
              {draft.stepsSeen.map((seen, index) => (
                <li key={`${seen.step}-${index}`}>
                  <span>{draftStepWords(seen.step)}</span> <span className="arq-muted" data-no-translate>{draftWhen(seen.atMs, lang)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </details>
      {draft.called ? (
        <div className="arq-add">
          <span className="arq-muted" data-no-translate>{draftWhen(draft.called.atMs, lang)}</span>
          {draft.called.note && <span data-no-translate>{draft.called.note}</span>}
          <button aria-busy={busy} className="secondary-button" disabled={busy} onClick={() => void mark({ undo: true })} type="button">Undo</button>
        </div>
      ) : draft.status !== "sent" && (
        <div className="arq-add">
          <label>
            <span>Note (optional)</span>
            <input className="arq-note" maxLength={500} onChange={(event) => setNote(event.target.value)} type="text" value={note} />
          </label>
          <button aria-busy={busy} className="primary-button" disabled={busy} onClick={() => void mark({ note: note.trim() })} type="button">Mark called</button>
        </div>
      )}
      {failed && <p className="customer-field-error" role="alert">Could not save. Try again.</p>}
    </li>
  );
}

export function UnsentList({ drafts, lang, loading, failed, show, includeStaff, onShow, onIncludeStaff, onCalled }: {
  drafts: AdminDraft[] | null;
  lang: "en" | "fr";
  loading: boolean;
  failed: boolean;
  show: DraftShow;
  includeStaff: boolean;
  onShow: (show: DraftShow) => void;
  onIncludeStaff: (value: boolean) => void;
  onCalled: (draftId: string, change: { note: string } | { undo: true }) => Promise<void>;
}) {
  return (
    <section className="panel arq-panel">
      <div className="arq-filters">
        <label>
          <span>Which ones</span>
          <select onChange={(event) => onShow(event.target.value as DraftShow)} value={show}>
            {/* "Open" alone reads "À payer" elsewhere in the console, so this one is worded here. */}
            <option data-no-translate value="open">{lang === "fr" ? "À appeler" : "Open"}</option>
            <option value="called">Called</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="arq-check">
          <input checked={includeStaff} onChange={(event) => onIncludeStaff(event.target.checked)} type="checkbox" />
          <span>Show staff and tests</span>
        </label>
      </div>
      {loading && !drafts && <div className="empty-state">Loading…</div>}
      {failed && <div className="empty-state" role="alert">Could not load the list. Try again in a moment.</div>}
      {drafts && drafts.length === 0 && !failed && (
        <div className="empty-state">
          <span>{show === "open" ? "Nobody left a request unsent in the last 30 days." : "No request matches."}</span>
        </div>
      )}
      {drafts && drafts.length > 0 && (
        <ul className="wr-list">
          {drafts.map((draft) => <DraftRow draft={draft} key={draft.draftId} lang={lang} onCalled={onCalled} />)}
        </ul>
      )}
    </section>
  );
}
