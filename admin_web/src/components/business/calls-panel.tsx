"use client";

// Overview -> Calls (docs/LAAWOL_CALLS.md): customers who called the business free through Laawol, newest first,
// with Call back, WhatsApp and their voice message. Open to everyone at the business (the server checks it).

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Phone, PhoneCall, PhoneMissed, RefreshCw } from "lucide-react";

import { Panel } from "@/components/panel";
import { currentLanguage } from "@/lib/format";
import { callMinutesText, callTimeText, callerLinks, callerPhoneText, type LaawolCallRow } from "@/lib/laawol-calls";
import { listLaawolCalls } from "@/lib/laawol-calls-client";

/** A page that takes longer than this shows Try again instead of a spinner. */
const LOAD_SAFETY_MS = 25_000;

export function CallsPanel({ businessId, previewMode = false }: { businessId: string; previewMode?: boolean }) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const [calls, setCalls] = useState<LaawolCallRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState<"" | "first" | "more">(previewMode || !businessId ? "" : "first");
  const [error, setError] = useState(false);
  const run = useRef(0);

  const load = useCallback(async (more: boolean, from: string | null) => {
    if (previewMode || !businessId) return;
    const mine = ++run.current;
    setLoading(more ? "more" : "first");
    setError(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const page = await Promise.race([
        listLaawolCalls(businessId, more ? from : null),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), LOAD_SAFETY_MS); }),
      ]);
      if (mine !== run.current) return;
      setCalls((before) => {
        if (!more) return page.calls;
        const seen = new Set(before.map((c) => c.callId));
        return [...before, ...page.calls.filter((c) => !seen.has(c.callId))];
      });
      setCursor(page.cursor);
    } catch {
      if (mine === run.current) setError(true);
    } finally {
      if (timer) clearTimeout(timer);
      if (mine === run.current) setLoading("");
    }
  }, [businessId, previewMode]);

  useEffect(() => {
    void load(false, null);
  }, [load]);

  const refresh = (
    <button aria-label="Refresh calls" className="secondary-button" disabled={loading !== ""} onClick={() => void load(false, null)} type="button">
      <RefreshCw aria-hidden="true" size={16} />
    </button>
  );

  return (
    <Panel action={refresh} className="calls-panel" icon={<PhoneCall size={18} />} title="Calls">
      <div className="calls-body">
        {loading === "first" && calls.length === 0 && <p className="calls-muted" role="status">Loading calls...</p>}
        {error && (
          <p className="calls-error" role="alert">
            <span>Could not load calls.</span>
            <button className="secondary-button" onClick={() => void load(calls.length > 0, cursor)} type="button">Try again</button>
          </p>
        )}
        {!loading && !error && calls.length === 0 && (
          <div className="empty-state">No calls yet. Customers can call you free through Laawol.</div>
        )}
        {calls.length > 0 && (
          <ul className="calls-list">
            {calls.map((call) => <CallRow call={call} key={call.callId} lang={lang} />)}
          </ul>
        )}
        {cursor && calls.length > 0 && (
          <div className="show-more-row">
            <button className="secondary-button" disabled={loading !== ""} onClick={() => void load(true, cursor)} type="button">
              {loading === "more" ? "Loading..." : "Load more"}
            </button>
          </div>
        )}
      </div>
    </Panel>
  );
}

function CallRow({ call, lang }: { call: LaawolCallRow; lang: "en" | "fr" }) {
  const links = callerLinks(call);
  const phone = callerPhoneText(call);
  const missed = call.status === "missed";
  return (
    <li className={`calls-row${missed ? " missed" : ""}`}>
      <div className="calls-row-top">
        <strong className="calls-name" data-no-translate>{call.customerName || phone}</strong>
        {missed ? (
          <span className="calls-pill missed"><PhoneMissed aria-hidden="true" size={14} /> Missed</span>
        ) : call.status === "answered" ? (
          <span className="calls-pill answered" data-no-translate><PhoneCall aria-hidden="true" size={14} /> {callMinutesText(call.seconds)}</span>
        ) : null}
      </div>
      <p className="calls-meta">
        {phone && <span data-no-translate>{phone}</span>}
        {call.customerCountry && <span data-no-translate>{call.customerCountry}</span>}
        {call.createdAtMs > 0 && <span data-no-translate>{callTimeText(call.createdAtMs, lang)}</span>}
      </p>
      <p className="calls-found">Found you on Laawol</p>
      {call.voiceMessageUrl && (
        <div className="calls-voice">
          <span>Voice message</span>
          <audio controls preload="none" src={call.voiceMessageUrl} />
        </div>
      )}
      <div className="calls-actions">
        {links.tel && (
          <a className="primary-button calls-button" href={links.tel}>
            <Phone aria-hidden="true" size={16} /> <span>Call back</span>
          </a>
        )}
        {links.whatsApp && (
          <a className="secondary-button calls-button" href={links.whatsApp} rel="noreferrer" target="_blank">
            <MessageCircle aria-hidden="true" size={16} /> <span>WhatsApp</span>
          </a>
        )}
      </div>
    </li>
  );
}
