"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import { canonicalMake, canonicalModel, getMakes, getModels, getYears, loadCarCatalog } from "@/lib/car-catalog";
import { carDescription, cleanVin, vinProblem, type CarLine, type CarTransport } from "@/lib/package-cars";
import { useCarCatalog } from "@/lib/use-car-catalog";

type Props = {
  line: CarLine;
  disabled?: boolean;
  /** The error codes to show now (`car_invalid`, `car_vin_invalid`). */
  errors?: readonly string[];
  onChange: (next: CarLine) => void;
  onRemove: () => void;
};

/** How long the car list may take before the card says so instead of waiting for ever. */
const CATALOG_TIMEOUT_MS = 10_000;

/**
 * One car on the Send a package form. Make, model and year are the SAME
 * cascading drop-down lists the old car transport form used (`car-catalog`),
 * never free text; then "Does it run and drive?", an optional VIN and an
 * optional open / enclosed choice. A car is always priced on request.
 */
export function CarLineCard({ line, disabled = false, errors = [], onChange, onRemove }: Props) {
  const ready = useCarCatalog();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (ready) {
      setTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), CATALOG_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  const name = carDescription(line);
  const vinBad = vinProblem(line.vin);
  return (
    <article className="pkr-piece pkr-car-line">
      <header>
        <span className="pkr-item-name">
          <strong>Car</strong>
          {name && <small data-no-translate>{name}</small>}
        </span>
        <button aria-label="Remove this car" className="icon-button" disabled={disabled} onClick={onRemove} type="button">
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </header>
      {!ready && !timedOut && <p className="pkr-hint" role="status">Loading the car list...</p>}
      {!ready && timedOut && (
        <p className="customer-field-error" role="alert">
          The car list could not load.{" "}
          <button className="text-button" onClick={() => { setTimedOut(false); loadCarCatalog().catch(() => undefined); }} type="button">Try again</button>
        </p>
      )}
      <label className="pkr-field">
        <span>Car make</span>
        <select
          disabled={disabled}
          onChange={(event) => onChange({ ...line, make: event.target.value, model: "", year: "" })}
          value={canonicalMake(line.make) || line.make}
        >
          <option value="">Select a make</option>
          {getMakes().map((make) => (
            <option data-no-translate key={make} value={make}>{make}</option>
          ))}
        </select>
      </label>
      <label className="pkr-field">
        <span>Car model</span>
        <select
          disabled={disabled || !line.make}
          onChange={(event) => onChange({ ...line, model: event.target.value, year: "" })}
          value={canonicalModel(line.make, line.model) || line.model}
        >
          <option value="">Select a model</option>
          {getModels(line.make).map((model) => (
            <option data-no-translate key={model} value={model}>{model}</option>
          ))}
        </select>
      </label>
      <label className="pkr-field">
        <span>Car year</span>
        <select disabled={disabled || !line.model} onChange={(event) => onChange({ ...line, year: event.target.value })} value={line.year}>
          <option value="">Select a year</option>
          {getYears(line.make, line.model).map((year) => (
            <option data-no-translate key={year} value={year}>{year}</option>
          ))}
        </select>
      </label>
      {errors.includes("car_invalid") && <small className="customer-field-error" role="alert">Choose the make, model and year of each car.</small>}
      <fieldset className="pkr-segments">
        <legend>Does it run and drive?</legend>
        {([true, false] as const).map((runs) => (
          <label className={line.runs === runs ? "active" : ""} key={String(runs)}>
            <input checked={line.runs === runs} disabled={disabled} name={`pkr-car-runs-${line.key}`} onChange={() => onChange({ ...line, runs })} type="radio" />
            <span>{runs ? "Yes, it drives" : "No, it does not drive"}</span>
          </label>
        ))}
      </fieldset>
      <label className="pkr-field">
        <span>VIN number (optional)</span>
        <input
          autoCapitalize="characters"
          autoComplete="off"
          disabled={disabled}
          maxLength={17}
          onChange={(event) => onChange({ ...line, vin: cleanVin(event.target.value) })}
          value={line.vin}
        />
        {vinBad && (
          <small className="customer-field-error" role="alert">A VIN has 17 letters and numbers (no I, O or Q).</small>
        )}
      </label>
      <label className="pkr-field">
        <span>Transport (optional)</span>
        <select disabled={disabled} onChange={(event) => onChange({ ...line, transport: event.target.value as CarTransport })} value={line.transport}>
          <option value="">No preference</option>
          <option value="open">Open transport</option>
          <option value="enclosed">Enclosed transport</option>
        </select>
      </label>
    </article>
  );
}
