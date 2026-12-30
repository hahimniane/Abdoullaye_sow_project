"use client";

import { useEffect, useMemo, useState } from "react";
import { BellRing, Clock3, Phone, X } from "lucide-react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isTestRecord } from "@/lib/test-records";
import { useTestRecords } from "@/lib/use-test-records";
import { RING_SILENCE_EVENT } from "@/lib/request-ring";
import { currentLanguage } from "@/lib/format";
import { countryName } from "@/lib/package-requests";
import { AdminConversations } from "@/components/request-messages";
import { ShipModeLabel } from "@/components/business/ships-by";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import {
  itemLabel,
  oldestText,
  parseSnooze,
  popupShouldShow,
  SNOOZE_MS,
  type Snooze,
  someoneAnswered,
  timeLeftText,
  unansweredAsks,
  waitingForText,
  waitingItems,
  waitingTitle,
  waitingTooLong,
} from "@/lib/waiting-requests";

// Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): a pop-up on
// every open or reload of the console, and a red bar on every page, while a
// request waits for this business's price. Counts and names are written per
// language (data-no-translate); fixed words go through french-dom.

const SNOOZE_KEY = "laawol.waitingRequests.snooze";

const lang = (): "en" | "fr" => (currentLanguage() === "fr" ? "fr" : "en");

/** Re-renders once a minute so "Waiting 3 h" and "18 h left" stay true. */
function useMinuteClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

type Props = {
  rows: readonly unknown[];
  /** Opens one request (the estimate window, or the ask's card). */
  onOpen: (requestId: string) => void;
};

export function WaitingRequestsReminder({ rows, onOpen }: Props) {
  const l = lang();
  const items = useMemo(() => waitingItems(rows, l), [rows, l]);
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  // "Remind me in 10 min" (owner 2026-12-12): the pop-up stays away 10
  // minutes, or until a new request arrives; the red bar stays. Kept for the
  // tab (sessionStorage) so a reload inside the 10 minutes does not undo it.
  const [snooze, setSnooze] = useState<Snooze | null>(() =>
    typeof window === "undefined" ? null : parseSnooze(window.sessionStorage.getItem(SNOOZE_KEY)),
  );
  const now = useMinuteClock(items.length > 0);
  if (items.length === 0) return null;
  const showPopup = popupShouldShow(ids, snooze, now);
  // Either button also quiets a request ringing in this console
  // (request-ring-web.tsx listens).
  const quiet = () => window.dispatchEvent(new Event(RING_SILENCE_EVENT));
  const remindLater = () => {
    const next = { ids: [...ids], untilMs: Date.now() + SNOOZE_MS };
    setSnooze(next);
    try {
      window.sessionStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the snooze still holds until the page reloads.
    }
    quiet();
  };
  const open = (id: string) => {
    remindLater();
    onOpen(id);
  };
  const oldest = items[0];
  return (
    <>
      <div className="wr-bar" role="status">
        <BellRing aria-hidden="true" size={18} />
        <span className="wr-bar-text">
          <strong data-no-translate>{waitingTitle(items.length, l)}</strong>{" "}
          <span data-no-translate>{oldestText(items, now, l)}</span>
        </span>
        <button className="wr-bar-btn" onClick={() => open(oldest.id)} type="button">Answer now</button>
      </div>
      {showPopup && (
        <div className="lst-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="wr-title" {...overlayDismiss(remindLater)}>
          <div className="lst-modal wr-modal" onClick={(event) => event.stopPropagation()}>
            <header className="lst-modal-head">
              <div>
                <h3 data-no-translate id="wr-title">{waitingTitle(items.length, l)}</h3>
                <p data-no-translate>{oldestText(items, now, l)}</p>
              </div>
              <button aria-label="Remind me in 10 min" className="lst-icon-btn" onClick={remindLater} type="button"><X size={18} /></button>
            </header>
            <div className="lst-modal-body">
              <ul className="wr-list">
                {items.slice(0, 6).map((item) => {
                  const left = timeLeftText(item, now, l);
                  return (
                    <li key={item.id}>
                      <button className="wr-item" onClick={() => open(item.id)} type="button">
                        <span className="smode-row">
                          <ShipModeLabel mode={item.shipMode} />
                          <span className="wr-item-main" data-no-translate>{itemLabel(item, l)}</span>
                        </span>
                        <span className="wr-item-meta">
                          {item.isAsk && <span className="wr-tag">Comparing prices</span>}
                          {item.hasMessage && <span className="wr-tag">New message from the customer</span>}
                          <span data-no-translate>{waitingForText(item, now, l)}</span>
                          {left && (
                            <span className="wr-left" data-no-translate><Clock3 aria-hidden="true" size={13} /> {left}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {items.length > 6 && (
                <p className="wr-more" data-no-translate>{l === "fr" ? `et ${items.length - 6} autres` : `and ${items.length - 6} more`}</p>
              )}
              <p className="wr-why">Customers see &quot;Often slow to answer&quot; when requests go unanswered.</p>
            </div>
            <footer className="lst-modal-foot">
              <button className="lst-btn ghost" onClick={remindLater} type="button">Remind me in 10 min</button>
              <button autoFocus className="lst-add" onClick={() => open(oldest.id)} type="button">Answer now</button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}

/** The phones of these businesses, each read once, so Laawol can call them. */
function useBusinessPhones(businessIds: readonly string[]): Record<string, string> {
  const idsKey = [...new Set(businessIds.filter(Boolean))].sort().join(",");
  const [phones, setPhones] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    const missing = idsKey ? idsKey.split(",").filter((id) => !(id in phones)) : [];
    if (missing.length === 0) return undefined;
    Promise.all(
      missing.map(async (id) => {
        try {
          const snap = await getDoc(doc(db, "businesses", id));
          const phone = snap.get("phone");
          return [id, typeof phone === "string" ? phone.trim() : ""] as const;
        } catch {
          return [id, ""] as const;
        }
      }),
    ).then((pairs) => {
      if (live) setPhones((old) => ({ ...old, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
    // phones is read only to skip ones already fetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);
  return phones;
}

/**
 * Requests nobody answered after an hour, while company names are hidden (docs/HIDE_BUSINESS_NAMES.md rule 7).
 * Laawol was pushed once for each. It sits at the top of Today, since each line is a customer still waiting,
 * and nothing shows when there are none.
 */
export function NobodyAnswered({ rows }: { rows: readonly unknown[] }) {
  const l = lang();
  const now = useMinuteClock(true);
  const tests = useTestRecords();
  const asks = useMemo(
    () => unansweredAsks(rows.filter((row) => !isTestRecord(tests, "business", (row as { businessId?: string })?.businessId)), now, l),
    [rows, tests, now, l],
  );
  const idsKey = asks.map((ask) => ask.askId).join(",");
  // The rows here are only those with no price: one that answered is looked up before a request is called unanswered.
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let live = true;
    const ids = idsKey ? idsKey.split(",") : [];
    if (ids.length === 0) return undefined;
    Promise.all(
      ids.map(async (id) => {
        try {
          const snap = await getDocs(query(collection(db, "packageRequests"), where("askId", "==", id)));
          return [id, someoneAnswered(snap.docs.map((d) => d.data()))] as const;
        } catch {
          // Better one line too many than a customer nobody calls back.
          return [id, false] as const;
        }
      }),
    ).then((pairs) => {
      if (live) setAnswered(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [idsKey]);
  const shown = asks.filter((ask) => answered[ask.askId] === false);
  const phones = useBusinessPhones(shown.flatMap((ask) => ask.businesses.map((business) => business.id)));
  if (shown.length === 0) return null;
  return (
    <section className="panel wr-admin wr-nobody">
      <div className="wr-admin-head">
        <h3>Nobody answered</h3>
        <p>No company sent a price after 1 hour. Call them.</p>
      </div>
      <ul className="wr-list">
        {shown.map((ask) => (
          <li className="wr-admin-row" key={ask.askId}>
            <div className="wr-admin-business">
              <strong data-no-translate>{ask.code}</strong>
              <span data-no-translate>{countryName(ask.country, l)}</span>
              <span className="wr-tag">{ask.air ? "By air" : "By sea"}</span>
            </div>
            <span className="wr-item-main" data-no-translate>{ask.what}</span>
            <span className="wr-item-meta">
              <span className="wr-late" data-no-translate>{waitingForText(ask, now, l)}</span>
            </span>
            <ul className="wr-calls">
              {ask.businesses.map((business) => (
                <li key={business.id || business.name}>
                  <span data-no-translate>{business.name}</span>
                  {phones[business.id] && (
                    <a className="wr-call" data-no-translate href={`tel:${phones[business.id].replace(/[^+\d]/g, "")}`}>
                      <Phone aria-hidden="true" size={15} /> {phones[business.id]}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Laawol's admin list (docs/WAITING_REQUESTS.md): every request still waiting
 * for a business's price after 4 hours, across businesses, oldest first, with
 * the business's phone so Laawol can call.
 */
export function WaitingTooLong({ rows, error }: { rows: readonly unknown[]; error?: string }) {
  const l = lang();
  const now = useMinuteClock(true);
  const items = useMemo(() => waitingTooLong(rows, now, l), [rows, now, l]);
  const phones = useBusinessPhones(items.map((item) => item.businessId));
  return (
    <section className="panel wr-admin">
      <div className="wr-admin-head">
        <h3>Waiting too long</h3>
        <p>Requests with no price after 4 hours, oldest first.</p>
      </div>
      {error && <div className="error-box">{error}</div>}
      {items.length === 0 ? (
        <p className="empty">No request is waiting more than 4 hours.</p>
      ) : (
        <ul className="wr-list">
          {items.map((item) => {
            const left = timeLeftText(item, now, l);
            const phone = phones[item.businessId] ?? "";
            return (
              <li className="wr-admin-row" key={item.id}>
                <div className="wr-admin-business">
                  <strong data-no-translate>{item.businessName || item.businessId}</strong>
                  {phone && <span className="wr-admin-phone" data-no-translate>{phone}</span>}
                </div>
                <span className="wr-item-main" data-no-translate>{itemLabel(item, l)}</span>
                <span className="wr-item-meta">
                  {item.isAsk && <span className="wr-tag">Comparing prices</span>}
                          {item.hasMessage && <span className="wr-tag">New message from the customer</span>}
                  <span className="wr-late" data-no-translate>{waitingForText(item, now, l)}</span>
                  {left && <span className="wr-left" data-no-translate><Clock3 aria-hidden="true" size={13} /> {left}</span>}
                </span>
                <AdminConversations lang={l} requestId={item.id} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
