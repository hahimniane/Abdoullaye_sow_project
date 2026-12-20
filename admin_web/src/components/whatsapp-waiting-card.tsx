"use client";

// WhatsApp customers waiting for a reply (docs/WHATSAPP_WAITING.md): the live
// counter hooks, and the Today cards of the business console and the admin
// console. The server keeps the numbers; this only reads and lays them out.

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { ChevronRight, MessageCircle } from "lucide-react";

import { Panel } from "@/components/panel";
import { db } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import {
  formatWait,
  laawolWaitingRows,
  readBusinessWaiting,
  readLaawolWaiting,
  waitingCardLabel,
  type BusinessWaiting,
  type LaawolWaiting,
} from "@/lib/whatsapp-waiting";

const NOBODY_BUSINESS: BusinessWaiting = { waiting: 0, oldestWaitingAtMs: 0 };
const NOBODY_LAAWOL: LaawolWaiting = {
  laawolWaiting: 0,
  oldestLaawolWaitingAtMs: 0,
  byBusiness: {},
  belongingWaiting: 0,
  names: {},
};

function useCounterDoc<T>(path: string[], enabled: boolean, read: (data: unknown) => T, empty: T): T {
  const [value, setValue] = useState<T>(empty);
  const key = path.join("/");
  useEffect(() => {
    if (!enabled || !key) {
      setValue(empty);
      return undefined;
    }
    // A counter that cannot be read (rules, offline) shows no badge, never an error.
    return onSnapshot(
      doc(db, key),
      (snap) => setValue(snap.exists() ? read(snap.data()) : empty),
      () => setValue(empty),
    );
    // `read` and `empty` are module constants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return value;
}

/** How many WhatsApp customers wait for this business's reply (live). */
export function useBusinessWaiting(businessId: string, enabled: boolean): BusinessWaiting {
  return useCounterDoc(
    businessId ? ["businesses", businessId, "supportCounters", "whatsapp"] : [],
    enabled && Boolean(businessId),
    readBusinessWaiting,
    NOBODY_BUSINESS,
  );
}

/** How many wait for Laawol's reply, and for which business (live). */
export function useLaawolWaiting(enabled: boolean): LaawolWaiting {
  return useCounterDoc(["appConfig", "whatsappWaiting"], enabled, readLaawolWaiting, NOBODY_LAAWOL);
}

/** Today (business): "N customers waiting for your reply" -> Support, WhatsApp, Needs reply. */
export function BusinessWaitingCard({ waiting, onOpen }: { waiting: BusinessWaiting; onOpen: () => void }) {
  const language = currentLanguage() === "fr" ? "fr" : "en";
  const wait = useMemo(
    () => (waiting.waiting > 0 ? formatWait(waiting.oldestWaitingAtMs, Date.now(), language) : ""),
    [language, waiting.oldestWaitingAtMs, waiting.waiting],
  );
  if (waiting.waiting <= 0) {
    return (
      <div className="wa-waiting-card is-calm">
        <MessageCircle aria-hidden="true" size={20} />
        <span className="wa-waiting-text">No one is waiting for your reply</span>
      </div>
    );
  }
  return (
    <button className="wa-waiting-card is-waiting" onClick={onOpen} type="button">
      <MessageCircle aria-hidden="true" size={20} />
      <span className="wa-waiting-text">
        <b className="wa-waiting-figure" data-no-translate>
          {waiting.waiting}
        </b>{" "}
        <span>{waitingCardLabel(waiting.waiting)}</span>
        {wait && (
          <small>
            <span>Oldest wait</span>{" "}
            <span data-no-translate>{wait}</span>
          </small>
        )}
      </span>
      <span className="wa-waiting-open">
        <span>Open Needs reply</span>
        <ChevronRight aria-hidden="true" size={16} />
      </span>
    </button>
  );
}

/** Today (admin): WhatsApp waiting for Laawol, per business, with the oldest wait. */
export function LaawolWaitingCard({
  waiting,
  businessNames,
  onOpen,
}: {
  waiting: LaawolWaiting;
  /** business id -> name, from the businesses the console already loaded. */
  businessNames: Record<string, string>;
  onOpen: () => void;
}) {
  const language = currentLanguage() === "fr" ? "fr" : "en";
  // Unassigned = Laawol's own; the others still sit in Laawol's inbox but are
  // a business's customers (to hand over), so they never alert Laawol.
  const rows = useMemo(
    () => laawolWaitingRows(waiting.byBusiness, { ...waiting.names, ...businessNames }),
    [businessNames, waiting.byBusiness, waiting.names],
  );
  const own = rows.filter((row) => row.id === "unassigned");
  const belonging = rows.filter((row) => row.id !== "unassigned");
  const wait = useMemo(
    () => (waiting.laawolWaiting > 0 ? formatWait(waiting.oldestLaawolWaitingAtMs, Date.now(), language) : ""),
    [language, waiting.laawolWaiting, waiting.oldestLaawolWaitingAtMs],
  );
  return (
    <Panel
      action={
        <span className="panel-count" data-no-translate>
          {waiting.laawolWaiting}
        </span>
      }
      icon={<MessageCircle size={18} />}
      title="WhatsApp waiting for Laawol"
    >
      {waiting.laawolWaiting <= 0 && waiting.belongingWaiting <= 0 ? (
        <div className="empty-state">Nobody is waiting for Laawol</div>
      ) : (
        <div className="wa-waiting-list">
          {wait && waiting.laawolWaiting > 0 && (
            <p className="wa-waiting-oldest">
              <span>Oldest wait</span>{" "}
              <b data-no-translate>{wait}</b>
            </p>
          )}
          {own.map((row) => (
            <button className="today-attention-row" key={row.id} onClick={onOpen} type="button">
              <span className="today-attention-label">
                <span>New people, no business yet</span>
              </span>
              <span className="today-attention-figures">
                <b className="today-attention-count" data-no-translate>
                  {row.count}
                </b>
              </span>
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          ))}
          {belonging.length > 0 && (
            <p className="wa-waiting-oldest">
              <span>Customers of a business, still in Laawol&apos;s inbox. Hand them over:</span>
            </p>
          )}
          {belonging.map((row) => (
            <button className="today-attention-row" key={row.id} onClick={onOpen} type="button">
              <span className="today-attention-label">
                <span data-no-translate>{row.name}</span>
              </span>
              <span className="today-attention-figures">
                <b className="today-attention-count" data-no-translate>
                  {row.count}
                </b>
              </span>
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          ))}
          <button className="ghost-button compact" onClick={onOpen} type="button">
            Open Support
          </button>
        </div>
      )}
    </Panel>
  );
}
