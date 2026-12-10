"use client";

// Change a parked car's daily rate from a date (docs/PARKING_RATE_CHANGE.md):
// "Change rate" beside "Give a discount", the car's live rate changes each
// with "Undo rate change", and its rate history. Shown inside the car's
// payment actions, for anyone with the parking permission.

import { useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { RotateCcw, TrendingDown } from "lucide-react";
import { functions } from "@/lib/firebase";
import { confirmImportantAction } from "@/lib/action-confirmation";
import { currentWebLanguage } from "@/lib/language";
import { localDateKey } from "@/lib/local-date";
import { formatDateTime } from "@/lib/format";
import { parkingRateOptionLabel } from "@/lib/parking-rates";
import { discountCentsOf, rateChangesOf } from "@/lib/parking-month-statement";
import {
  dollars,
  rateChangeDayRange,
  rateChangeErrorText,
  rateChangePreview,
  rateChangePreviewText,
  rateChangeableCar,
  rateHistoryText,
  usDayLabel,
} from "@/lib/parking-rate-change";

type Row = Record<string, unknown>;
type RateChoice = { id: string; label: string; dailyRate: number };

const OTHER = "__other__";

export function ParkingRateActions({
  row,
  rateChoices,
  nameOf,
}: {
  row: Row;
  rateChoices: readonly RateChoice[];
  nameOf: (uid: string) => string;
}) {
  const lang = currentWebLanguage() === "fr" ? "fr" : "en";
  const todayKey = localDateKey();
  const range = useMemo(() => rateChangeDayRange(row, todayKey), [row, todayKey]);
  const [open, setOpen] = useState(false);
  // No rate is picked for staff: a hurried Save must never reprice a car.
  const firstPick = rateChoices.length > 0 ? "" : OTHER;
  const [pick, setPick] = useState(firstPick);
  const [typed, setTyped] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const canChange = rateChangeableCar(row);
  const changes = rateChangesOf(row);
  const history = rateHistoryText(row, lang);
  if (!canChange && changes.length === 0) return null;

  const card = pick === OTHER || pick === "" ? null : rateChoices.find((c) => `card:${c.id}` === pick) ?? null;
  const rateCents = card
    ? Math.round(card.dailyRate * 100)
    : pick === "" || typed.trim() === "" ? NaN : Math.round(Number(typed) * 100);
  const day = fromDay || range?.defaultKey || "";
  const preview = open && range ? rateChangePreview(row, day, rateCents, todayKey) : null;

  function start() {
    setFromDay(range?.defaultKey ?? "");
    setOpen(true);
    setFlash("");
  }
  function close() {
    setOpen(false); setTyped(""); setFromDay(""); setPick(firstPick);
  }

  async function save() {
    if (!preview) return;
    if (!preview.ok) { setFlash(preview.message); return; }
    const ok = await confirmImportantAction(
      `Change the daily rate to ${dollars(preview.rateCents)}? ${rateChangePreviewText(preview, "en", todayKey)}`,
      `Changer le tarif journalier à ${dollars(preview.rateCents)} ? ${rateChangePreviewText(preview, "fr", todayKey)}`,
    );
    if (!ok) return;
    setBusy(true); setFlash("");
    try {
      await httpsCallable(functions, "updateBusinessParkingEntry")({
        action: "rate_change",
        entryId: row.id,
        fromDayKey: preview.fromDayKey,
        dailyRateCents: preview.rateCents,
        ...(card && card.id ? { parkingRateId: card.id } : {}),
      });
      setFlash("Rate changed.");
      close();
    } catch (error) {
      setFlash(rateChangeErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function undo(changeId: string, cents: number, fromDayKey: string) {
    const ok = await confirmImportantAction(
      `Undo the ${dollars(cents)} a day rate from ${usDayLabel(fromDayKey)}? The earlier rate applies again. It stays in the history.`,
      `Annuler le tarif de ${dollars(cents)} par jour à partir du ${usDayLabel(fromDayKey)} ? Le tarif précédent s’applique à nouveau. Il reste dans l’historique.`,
    );
    if (!ok) return;
    setBusy(true); setFlash("");
    try {
      await httpsCallable(functions, "updateBusinessParkingEntry")({ action: "rate_change_undo", entryId: row.id, changeId });
      setFlash("Rate change undone.");
    } catch (error) {
      setFlash(rateChangeErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pk-discount pk-ratechange">
      {history && (
        <p className="lst-hint">
          <b>Rate history</b>{": "}<span data-no-translate>{history}</span>
        </p>
      )}
      {changes.length > 0 && (
        <ul className="pk-discount-list">
          {changes.map((c) => (
            <li key={c.id}>
              <span data-no-translate>
                <b>{dollars(c.dailyRateCents)}{lang === "fr" ? " par jour" : " a day"}</b>
                {" · "}{lang === "fr" ? "à partir du" : "from"} {usDayLabel(c.fromDayKey)}
                {c.previousDailyRateCents ? ` · ${lang === "fr" ? "avant" : "was"} ${dollars(c.previousDailyRateCents)}` : ""}
                {c.byUid && nameOf(c.byUid) ? ` · ${nameOf(c.byUid)}` : ""}
                {c.atMs ? ` · ${formatDateTime(new Date(c.atMs))}` : ""}
              </span>
              {canChange && (
                <button className="ghost-button" type="button" disabled={busy} onClick={() => void undo(c.id, c.dailyRateCents, c.fromDayKey)}>
                  <RotateCcw size={13} /><span>Undo rate change</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canChange && range && !open && (
        <div className="pk-partpay-row">
          <button className="ghost-button" type="button" disabled={busy} onClick={start}>
            <TrendingDown size={13} /> Change rate
          </button>
        </div>
      )}
      {canChange && range && open && (
        <div className="pk-partpay">
          <div className="pk-partpay-row">
            {rateChoices.length > 0 && (
              <label className="bar-field"><span>New daily rate</span>
                <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="New daily rate">
                  <option value="" disabled>Pick a rate…</option>
                  {rateChoices.map((c) => (
                    <option key={c.id || "standard"} value={`card:${c.id}`}>{parkingRateOptionLabel(c)}</option>
                  ))}
                  <option value={OTHER}>Other price</option>
                </select>
              </label>
            )}
            {pick === OTHER && (
              <label className="bar-field"><span>Daily rate ($)</span>
                <input type="number" min="0.01" step="0.01" inputMode="decimal" value={typed} placeholder="e.g. 10.00"
                  onChange={(e) => setTyped(e.target.value)} aria-label="Daily rate" />
              </label>
            )}
            <label className="bar-field"><span>Starting</span>
              <input type="date" value={day} min={range.min} max={range.max}
                onChange={(e) => setFromDay(e.target.value)} aria-label="Starting date" />
            </label>
          </div>
          <p className="lst-hint">
            {range.closed
              ? "From the day the car was parked up to the day it left."
              : "From the day the car was parked up to 31 days from today."}
            {" "}The day the car was parked changes the rate for the whole stay.
          </p>
          {discountCentsOf(row) > 0 && (
            <p className="lst-hint pk-ratechange-warn" data-no-translate>
              {lang === "fr"
                ? `Cette voiture a déjà une remise de ${dollars(discountCentsOf(row))}. Si elle était pour ce même prix, annulez d’abord la remise, sinon le client a le prix réduit deux fois.`
                : `This car already has a discount of ${dollars(discountCentsOf(row))}. If it was given for this same price, undo the discount first, or the customer gets the lower price twice.`}
            </p>
          )}
          {preview && preview.ok && (
            <p className="lst-hint" role="status" data-no-translate>{rateChangePreviewText(preview, lang, todayKey)}</p>
          )}
          {preview && !preview.ok && !(Number.isNaN(rateCents) && preview.reason === "rate_bad_amount") && (
            <p className="lst-hint">{preview.message}</p>
          )}
          <div className="pk-partpay-row">
            <button className="primary-button" type="button" disabled={busy || !preview?.ok} onClick={() => void save()}>Save rate</button>
            <button className="ghost-button" type="button" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      {flash && <div className="lst-hint" role="status">{flash}</div>}
    </div>
  );
}
