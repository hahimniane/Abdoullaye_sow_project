"use client";

import { Plane, Ship } from "lucide-react";

import type { PackageShipMode } from "@/lib/package-proof";
import { requestTravelMode, shipModeWords } from "@/lib/ship-mode-label";

/**
 * "Ships by: Sea · Air" at the top of a package form (docs/AIR_PACKAGES.md
 * §7). Shown only when the business ships by air (`shipsByAir`); Sea is the
 * form as it always was, Air adds the proof section. The same segmented
 * radio group as the container form's "How it travels".
 */
export function ShipsByChoice({
  value,
  onChange,
  disabled = false,
  id,
}: {
  value: PackageShipMode;
  onChange: (mode: PackageShipMode) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div className="lst-field wide prf-mode" id={id}>
      <span>Ships by</span>
      <div className="service-segments pcs-kinds" role="radiogroup" aria-label="Ships by">
        {(["sea", "air"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={value === mode}
            className={`segment${value === mode ? " active" : ""}`}
            disabled={disabled}
            onClick={() => onChange(mode)}
          >
            {mode === "sea" ? <Ship size={14} aria-hidden="true" /> : <Plane size={14} aria-hidden="true" />}
            {mode === "sea" ? "Sea" : "Air"}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The small "Air" mark on a waiting package that flies. */
/** For a business that only flies: said on the form, not asked. */
export function ShipsByAirLine() {
  return (
    <p className="prf-air prf-air-line">
      <Plane size={14} aria-hidden="true" /> <span>Ships by air</span>
    </p>
  );
}

export function AirPackageBadge() {
  return (
    <small className="prf-air" title="Ships by air">
      <Plane size={11} aria-hidden="true" /> <span>Air</span>
    </small>
  );
}

/**
 * The big SEA / AIR label on every request a business sees
 * (docs/REQUEST_REMINDERS.md §3): the request list rows, the top of the
 * request window, the waiting pop-up and the Laawol admin Requests page.
 * Give it the request (`row`) or an already-known `mode`. Customers' screens
 * never show it. Pass `lang` on a data-no-translate page (french-dom.ts
 * cannot reach it); elsewhere the English words are translated on the page.
 */
export function ShipModeLabel({ row, mode, lang }: { row?: unknown; mode?: PackageShipMode; lang?: "en" | "fr" }) {
  const travel: PackageShipMode = mode ?? requestTravelMode(row);
  const words = shipModeWords(travel, lang);
  return (
    <span aria-label={words.aria} className={`smode-label smode-${travel}`} role="img" title={words.aria}>
      {travel === "air" ? <Plane aria-hidden="true" size={16} strokeWidth={2.5} /> : <Ship aria-hidden="true" size={16} strokeWidth={2.5} />}
      <span aria-hidden="true">{words.text}</span>
    </span>
  );
}
