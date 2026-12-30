"use client";

import { useEffect, useId, useState } from "react";
import { Trash2 } from "lucide-react";

import { canonicalMake, canonicalModel, getMakes, getModels, getYears, loadCarCatalog } from "@/lib/car-catalog";
import { CAR_PHOTO_LIMIT, carDescription, cleanVin, vinProblem, type CarLine, type CarTransport } from "@/lib/package-cars";
import { RequestPhotoStrip } from "@/components/request-photo-strip";
import { useCarCatalog } from "@/lib/use-car-catalog";
import { CAR_TEXT_MAX, OTHER_VALUE, chooseFirstText, cleanOther, emptyCarFields, formMakes, formModels, formYears, showsOther, typingOther } from "@/lib/car-form-lists";
import { currentWebLanguage } from "@/lib/language";

type Props = {
  line: CarLine;
  disabled?: boolean;
  /** The error codes to show now (`car_invalid`, `car_vin_invalid`, `car_photo_required`). */
  errors?: readonly string[];
  onChange: (next: CarLine) => void;
  onRemove: () => void;
  /** The form keeps the chosen files and uploads them at Send, as for any piece. */
  onAddPhotos: (files: FileList | null) => void;
  onRemovePhoto: (photoKey: string) => void;
};

/** How long the car list may take before the card says so instead of waiting for ever. */
const CATALOG_TIMEOUT_MS = 10_000;

/**
 * One car on the Send a package form. Make, model and year are the SAME
 * cascading drop-down lists the old car transport form used (`car-catalog`),
 * with an "Other (type it)" way out on make and model; then at least one photo of the car (needed: it shows the
 * business the car is real), "Does it run and drive?", an optional VIN and an
 * optional open / enclosed choice. A car is always priced on request.
 */
export function CarLineCard({ line, disabled = false, errors = [], onChange, onRemove, onAddPhotos, onRemovePhoto }: Props) {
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
  const uid = useId();
  const lang = currentWebLanguage();
  const makes = formMakes(ready ? getMakes() : []);
  // A make or model that is not in the list (typed, or an older request's) shows as "Other" with its text.
  // Decided only once the lists are in (showsOther): a draft restored on a reload mounts this card before
  // the catalog loads, and an empty list must not turn a listed "Toyota" into "Other". The customer's own
  // pick (null until they touch the list) always wins.
  const [pickedOtherMake, setOtherMake] = useState<boolean | null>(null);
  const [pickedOtherModel, setOtherModel] = useState<boolean | null>(null);
  const otherMake = showsOther(line.make, makes, ready, pickedOtherMake);
  const models = formModels(canonicalMake(line.make) || line.make, getModels(line.make));
  const otherModel = showsOther(line.model, models, ready, pickedOtherModel);
  const years = formYears(new Date().getFullYear());
  const hasMake = line.make.trim() !== "" || otherMake;
  const hasModel = line.model.trim() !== "" || otherModel;
  const missing = errors.includes("car_invalid") ? emptyCarFields(line) : { make: false, model: false, year: false };
  // With "Other (type it)" chosen, the empty field is the text box: the message and the outline go there.
  const bad = { make: missing.make && !otherMake, model: missing.model && !otherModel, year: missing.year };
  const badTypedMake = missing.make && otherMake;
  const badTypedModel = missing.model && otherModel;
  const name = carDescription(line);
  const vinBad = vinProblem(line.vin);
  const photoMissing = errors.includes("car_photo_required") && line.photos.length === 0;
  return (
    <article className="pkr-piece pkr-car-line" data-line-key={line.key}>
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
          aria-describedby={bad.make ? `${uid}-make-error` : undefined}
          aria-invalid={bad.make || undefined}
          className={bad.make ? "pkr-invalid" : undefined}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            setOtherMake(value === OTHER_VALUE);
            setOtherModel(value === OTHER_VALUE);
            onChange({ ...line, make: value === OTHER_VALUE ? "" : value, model: "", year: "" });
          }}
          value={otherMake ? OTHER_VALUE : canonicalMake(line.make) || line.make}
        >
          <option value="">Select a make</option>
          {makes.map((make) => (
            <option data-no-translate key={make} value={make}>{make}</option>
          ))}
          <option value={OTHER_VALUE}>Other (type it)</option>
        </select>
        {bad.make && <small className="customer-field-error" id={`${uid}-make-error`} role="alert">Choose the make.</small>}
      </label>
      {otherMake && (
        <label className="pkr-field">
          <span>Type the make</span>
          <input
            aria-describedby={badTypedMake ? `${uid}-make-typed-error` : undefined}
            aria-invalid={badTypedMake || undefined}
            autoComplete="off"
            className={badTypedMake ? "pkr-invalid" : undefined}
            disabled={disabled}
            maxLength={CAR_TEXT_MAX}
            onChange={(event) => onChange({ ...line, make: typingOther(event.target.value), model: line.model, year: line.year })}
            onBlur={() => onChange({ ...line, make: cleanOther(line.make) })}
            value={line.make}
          />
          {badTypedMake && <small className="customer-field-error" id={`${uid}-make-typed-error`} role="alert">Type the make.</small>}
        </label>
      )}
      <label className="pkr-field">
        <span>Car model</span>
        <select
          aria-describedby={bad.model ? `${uid}-model-error` : `${uid}-model-help`}
          aria-invalid={bad.model || undefined}
          className={bad.model ? "pkr-invalid" : undefined}
          disabled={disabled || !hasMake}
          onChange={(event) => {
            const value = event.target.value;
            setOtherModel(value === OTHER_VALUE);
            onChange({ ...line, model: value === OTHER_VALUE ? "" : value, year: "" });
          }}
          value={otherModel ? OTHER_VALUE : canonicalModel(line.make, line.model) || line.model}
        >
          <option value="">Select a model</option>
          {models.map((model) => (
            <option data-no-translate key={model} value={model}>{model}</option>
          ))}
          <option value={OTHER_VALUE}>Other (type it)</option>
        </select>
        {!hasMake && <small className="pkr-hint" data-no-translate id={`${uid}-model-help`}>{chooseFirstText("model", lang)}</small>}
        {bad.model && <small className="customer-field-error" id={`${uid}-model-error`} role="alert">Choose the model.</small>}
      </label>
      {otherModel && (
        <label className="pkr-field">
          <span>Type the model</span>
          <input
            aria-describedby={badTypedModel ? `${uid}-model-typed-error` : undefined}
            aria-invalid={badTypedModel || undefined}
            autoComplete="off"
            className={badTypedModel ? "pkr-invalid" : undefined}
            disabled={disabled}
            maxLength={CAR_TEXT_MAX}
            onChange={(event) => onChange({ ...line, model: typingOther(event.target.value) })}
            onBlur={() => onChange({ ...line, model: cleanOther(line.model) })}
            value={line.model}
          />
          {badTypedModel && <small className="customer-field-error" id={`${uid}-model-typed-error`} role="alert">Type the model.</small>}
        </label>
      )}
      <label className="pkr-field">
        <span>Car year</span>
        <select
          aria-describedby={bad.year ? `${uid}-year-error` : `${uid}-year-help`}
          aria-invalid={bad.year || undefined}
          className={bad.year ? "pkr-invalid" : undefined}
          disabled={disabled || !hasModel}
          onChange={(event) => onChange({ ...line, year: event.target.value })}
          value={line.year}
        >
          <option value="">Select a year</option>
          {years.map((year) => (
            <option data-no-translate key={year} value={year}>{year}</option>
          ))}
        </select>
        {!hasModel && <small className="pkr-hint" data-no-translate id={`${uid}-year-help`}>{chooseFirstText("year", lang)}</small>}
        {bad.year && <small className="customer-field-error" id={`${uid}-year-error`} role="alert">Choose the year.</small>}
      </label>
      <div aria-describedby={photoMissing ? `${uid}-photo-error` : undefined} aria-labelledby={`${uid}-photo-label`} className={`pkr-field pkr-car-photos${photoMissing ? " pkr-invalid-group" : ""}`} role="group">
        <span id={`${uid}-photo-label`}>Photo of the car</span>
        <RequestPhotoStrip
          disabled={disabled}
          hint="One photo is needed, up to 5. A picture from the seller works too. Only the business sees them."
          limit={CAR_PHOTO_LIMIT}
          lineKey={line.key}
          onAdd={onAddPhotos}
          onRemove={onRemovePhoto}
          photos={line.photos}
        />
        {photoMissing && <small className="customer-field-error" id={`${uid}-photo-error`} role="alert">Add a photo of the car.</small>}
      </div>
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
