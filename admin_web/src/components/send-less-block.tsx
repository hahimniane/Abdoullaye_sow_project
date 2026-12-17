"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { sendLessChanged, sendLessCount, sendLessTotal, type SendLessOptions } from "@/lib/estimate-display";
import { moneyText, type Lang } from "@/lib/package-requests";

// "I will send less" (docs/DISCOUNT_FOR_EVERYTHING.md, owner 2026-12-16).
// A discount given because the customer sends a lot is for the whole list.
// Most customers do not read well: one short line, big minus and plus
// buttons, and the new price shown before anything is sent.

export type SendLessName = { title: string; detail: string };

export function SendLessBlock({ options, names, lang, busy, onSend }: {
  options: SendLessOptions;
  names: Map<string, SendLessName>;
  lang: Lang;
  busy: boolean;
  onSend: (pieces: { id: string; quantity: number }[], totalCents: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<Record<string, number>>(() => Object.fromEntries(options.rows.map((row) => [row.id, row.max])));
  const total = sendLessTotal(options, kept);
  const count = sendLessCount(options, kept);
  const changed = sendLessChanged(options, kept);
  const step = (id: string, max: number, by: number) => setKept((current) => ({ ...current, [id]: Math.max(0, Math.min(max, (current[id] ?? max) + by)) }));

  if (!open) {
    return (
      <div className="pkr-forall">
        <strong>This price is for everything on your list.</strong>
        <span>Sending less? The price can change.</span>
        <button className="secondary-button pkr-big" disabled={busy} onClick={() => setOpen(true)} type="button">I will send less</button>
      </div>
    );
  }
  return (
    <div className="pkr-forall open">
      <h3>What will you send?</h3>
      <div className="pkr-less-rows">
        {options.rows.map((row) => {
          const name = names.get(row.id);
          const quantity = kept[row.id] ?? row.max;
          return (
            <div className={`pkr-less-row ${quantity < 1 ? "off" : ""}`} key={row.id}>
              <span className="pkr-less-name">
                <strong data-no-translate>{name?.title ?? ""}</strong>
                {name?.detail && <small data-no-translate>{name.detail}</small>}
                {quantity < 1 && <small className="pkr-less-gone">Not sending</small>}
              </span>
              <span className="pkr-less-step">
                <button aria-label="One less" disabled={busy || quantity < 1} onClick={() => step(row.id, row.max, -1)} type="button"><Minus aria-hidden="true" size={22} strokeWidth={3} /></button>
                <strong aria-live="polite" data-no-translate>{quantity}</strong>
                <button aria-label="One more" disabled={busy || quantity >= row.max} onClick={() => step(row.id, row.max, 1)} type="button"><Plus aria-hidden="true" size={22} strokeWidth={3} /></button>
              </span>
            </div>
          );
        })}
      </div>
      {changed && count > 0 && (
        <div className="pkr-less-sum">
          <p><span>New price</span> <strong data-no-translate>{moneyText(total, lang)}</strong></p>
          <small>The discount was for everything on your list.</small>
        </div>
      )}
      {count < 1 && <small className="pkr-less-gone">Keep at least one thing, or tap No thanks below.</small>}
      <div className="pkr-actions">
        <button className="secondary-button" disabled={busy} onClick={() => setOpen(false)} type="button">Back</button>
        <button
          className="primary-button"
          data-loading={busy}
          disabled={busy || !changed || count < 1}
          onClick={() => onSend(options.rows.map((row) => ({ id: row.id, quantity: kept[row.id] ?? row.max })), total)}
          type="button"
        >
          {busy ? "Saving..." : "Send only these"}
        </button>
      </div>
    </div>
  );
}
