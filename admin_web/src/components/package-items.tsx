"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { PackageInsidePicker } from "@/components/package-inside-picker";
import { QuantityStepper } from "@/components/quantity-stepper";
import { RequestPhotoStrip } from "@/components/request-photo-strip";
import {
  addWeightLine,
  applySizePreset,
  categoryLabel,
  includedLbText,
  itemQuantity,
  setItemQuantity,
  setWeightUnit,
  typeWeight,
  type BasketLine,
  type ItemEntry,
} from "@/lib/package-compare";
import { whatIsItError } from "@/lib/package-form-copy";
import { emptyInside } from "@/lib/package-inside";
import { SIZE_PRESETS, type WeightUnit } from "@/lib/package-price-list";
import { REQUEST_LIMITS, type Lang } from "@/lib/package-requests";

/**
 * The pieces of "What are you sending?" that both directions of "Send a package" show (the USA -> Africa form and
 * Guinea -> USA, docs/GUINEA_TO_USA.md §9.2 step 6): the listed items with a stepper, the goods priced by weight,
 * and one "Package" (air: what is inside, as pictures) or "Something else" (sea: say what it is). One copy of each,
 * so the two forms never drift.
 */

type WeightLine = Extract<BasketLine, { type: "weight" }>;
type OtherLine = Extract<BasketLine, { type: "other" }>;

/** Whether a field has one of these errors: it gets the red outline, aria-invalid and aria-describedby. */
export function fieldFlags(codes: string[], show: string[], id: string): { "aria-invalid"?: true; "aria-describedby"?: string; className?: string } {
  return show.some((c) => codes.includes(c)) ? { "aria-invalid": true, "aria-describedby": id, className: "pkr-invalid" } : {};
}

/**
 * One kind of thing on "What are you sending?", as in the app (RequestItemTile): a big picture with its name; a
 * tap adds one. Once picked it shows "− count +" (minus to 0 takes it off). Pictures first, few words.
 */
export function ItemTile({ label, note, picture, count, max = Infinity, disabled = false, noTranslate = false, onChange }: {
  label: string;
  /** The label is already in the page's language (from data, or chosen per language): french-dom leaves it. */
  noTranslate?: boolean;
  note?: ReactNode;
  picture: ReactNode;
  count: number;
  max?: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const picked = count > 0;
  return (
    <div className={`pkr-item-tile ${picked ? "active" : ""}`}>
      <button className="pkr-item-tile-add" disabled={disabled || count >= max} onClick={() => onChange(count + 1)} type="button">
        {picture}
        <strong data-no-translate={noTranslate || undefined} data-speak="">{label}</strong>
        {note && <small>{note}</small>}
      </button>
      {picked && <QuantityStepper label={label} max={max} onChange={onChange} value={count} />}
    </div>
  );
}

/** The items the businesses list a price for, each with its stepper. */
export function CatalogItemRows({ items, lines, lang, weightUnit, onLines }: {
  items: readonly ItemEntry[];
  lines: readonly BasketLine[];
  lang: Lang;
  weightUnit: WeightUnit;
  onLines: (next: (lines: BasketLine[]) => BasketLine[]) => void;
}) {
  return (
    <>
      {items.map((entry) => {
        const limit = includedLbText(entry, lang, weightUnit);
        return (
          <div className="pkr-item" key={entry.key}>
            <span className="pkr-item-name">
              <strong data-no-translate>{entry.label}</strong>
              <small data-no-translate>{[categoryLabel(entry.categoryId, lang), limit].filter(Boolean).join(" · ")}</small>
            </span>
            <QuantityStepper
              label={entry.label}
              onChange={(n) => onLines((current) => setItemQuantity(current, entry, n))}
              value={itemQuantity(lines, entry.key)}
            />
          </div>
        );
      })}
    </>
  );
}

/**
 * "Priced by the pound": the categories some business prices by weight, and each weight line added. With
 * `withCategories` false the categories are picture tiles elsewhere (ItemTile) and only the lines show here.
 */
export function WeightCategoriesGroup({ categories, lines, lang, weightUnit, onLines, onUpdateLine, withCategories = true }: {
  categories: readonly string[];
  lines: readonly BasketLine[];
  lang: Lang;
  weightUnit: WeightUnit;
  onLines: (next: (lines: BasketLine[]) => BasketLine[]) => void;
  onUpdateLine: (key: string, patch: (line: BasketLine) => BasketLine) => void;
  withCategories?: boolean;
}) {
  const weightLines = lines.filter((line): line is WeightLine => line.type === "weight");
  if (!withCategories && weightLines.length === 0) return null;
  return (
    <div className="pkr-group">
      <h3>{weightUnit === "kg" ? "Priced by the kilo" : "Priced by the pound"}</h3>
      {withCategories && <div className="pkr-catalog">
        {categories.map((categoryId) => (
          <div className="pkr-item" key={categoryId}>
            <span className="pkr-item-name">
              <strong data-no-translate>{categoryLabel(categoryId, lang)}</strong>
              <small>Weighed at drop-off</small>
            </span>
            <button className="secondary-button" onClick={() => onLines((current) => addWeightLine(current, categoryId, weightUnit))} type="button">
              <Plus size={16} aria-hidden="true" /> Add
            </button>
          </div>
        ))}
      </div>}
      {weightLines.map((line) => (
        <article className="pkr-piece" key={line.key}>
          <header>
            <span className="pkr-item-name">
              <strong data-no-translate>{categoryLabel(line.categoryId, lang)}</strong>
              <small>{weightUnit === "kg" ? "Priced by the kilo" : "Priced by the pound"}</small>
            </span>
            <button aria-label="Remove this piece" className="icon-button" onClick={() => onLines((current) => current.filter((row) => row.key !== line.key))} type="button">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </header>
          <fieldset className="pkr-segments">
            <legend>Size</legend>
            {SIZE_PRESETS.map((preset) => (
              <label className={line.sizePreset === preset.id ? "active" : ""} key={preset.id}>
                <input checked={line.sizePreset === preset.id} name={`pkr-size-${line.key}`} onChange={() => onUpdateLine(line.key, (row) => (row.type === "weight" ? applySizePreset(row, preset.id) : row))} type="radio" />
                <span data-no-translate>{lang === "fr" ? preset.fr : preset.en} · {lang === "fr" ? String(preset[line.weightUnit]).replace(".", ",") : preset[line.weightUnit]} {line.weightUnit}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="pkr-segments">
            <legend>Weight unit</legend>
            {(["lb", "kg"] as const).map((unit) => (
              <label className={line.weightUnit === unit ? "active" : ""} key={unit}>
                <input checked={line.weightUnit === unit} name={`pkr-unit-${line.key}`} onChange={() => onUpdateLine(line.key, (row) => (row.type === "weight" ? setWeightUnit(row, unit) : row))} type="radio" />
                <span>{unit === "kg" ? "Kilos (kg)" : "Pounds (lb)"}</span>
              </label>
            ))}
          </fieldset>
          <label className="pkr-field">
            <span>{line.weightUnit === "kg" ? "Weight in kilos" : "Weight in pounds"}</span>
            <input inputMode="decimal" maxLength={7} onChange={(event) => onUpdateLine(line.key, (row) => (row.type === "weight" ? typeWeight(row, event.target.value) : row))} value={line.weightLb} />
          </label>
        </article>
      ))}
    </div>
  );
}

/** One "Package" (air: tap what is inside) or "Something else" (sea: say what it is), with its photos. */
export function OtherLineCard({ line, sea, lang, sending, weightUnit, showErrors, shownItems, onRemove, onUpdateLine, onAddPhotos, onRemovePhoto, onOtherDone, otherQuestion }: {
  line: OtherLine;
  sea: boolean;
  lang: Lang;
  sending: boolean;
  weightUnit: WeightUnit;
  /** "Continue" was tapped on the items step: the inside picker shows its errors. */
  showErrors: boolean;
  /** The items step's error codes on screen (the description field's own). */
  shownItems: string[];
  onRemove: () => void;
  onUpdateLine: (key: string, patch: (line: BasketLine) => BasketLine) => void;
  onAddPhotos: (files: FileList | null) => void;
  onRemovePhoto: (photoKey: string) => void;
  /** The customer left "Something else": time to ask whether it is electronics (docs/AI_REQUEST_CHECK.md). */
  onOtherDone?: () => void;
  /** That question, shown inside the picker. */
  otherQuestion?: ReactNode;
}) {
  return (
    <article className="pkr-piece" data-line-key={line.key}>
      <header>
        <strong>{sea ? "Something else" : "Package"}</strong>
        <button aria-label="Remove this piece" className="icon-button" disabled={sending} onClick={onRemove} type="button">
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </header>
      {sea ? (
        <label className="pkr-field">
          <span>What is it?</span>
          <input
            data-check-field="description"
            maxLength={REQUEST_LIMITS.description}
            onChange={(event) => onUpdateLine(line.key, (row) => (row.type === "other" ? { ...row, description: event.target.value } : row))}
            placeholder="e.g. a TV, a generator, a mattress"
            value={line.description}
            {...fieldFlags(line.description.trim() === "" ? shownItems : [], ["piece_description_required"], `pkr-what-${line.key}-error`)}
          />
          <small>Write the name of the thing.</small>
          {line.description.trim() === "" && shownItems.includes("piece_description_required") && (
            <small className="customer-field-error" data-no-translate id={`pkr-what-${line.key}-error`} role="alert">{whatIsItError(lang)}</small>
          )}
        </label>
      ) : (
        <PackageInsidePicker
          disabled={sending}
          lang={lang}
          lineKey={line.key}
          onChange={(inside) => onUpdateLine(line.key, (row) => (row.type === "other" ? { ...row, inside } : row))}
          onOtherDone={onOtherDone}
          otherQuestion={otherQuestion}
          showErrors={showErrors}
          value={line.inside ?? emptyInside(weightUnit)}
        />
      )}
      <RequestPhotoStrip
        disabled={sending}
        hint={sea ? "A photo, if you can. With a photo the business can give its price faster." : "Optional, up to 5 photos. Only the business sees them."}
        limit={REQUEST_LIMITS.photosPerPiece}
        lineKey={line.key}
        remind
        onAdd={onAddPhotos}
        onRemove={onRemovePhoto}
        photos={line.photos}
      />
    </article>
  );
}
