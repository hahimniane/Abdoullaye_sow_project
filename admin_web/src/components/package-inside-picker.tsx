"use client";

import type { ReactNode } from "react";
import { Apple, BadgeCheck, Check, Footprints, Headphones, Laptop, Package, Pill, Repeat2, ShieldAlert, Shirt, Smartphone, Sparkles, Tablet, type LucideIcon } from "lucide-react";
import { PhonePicker } from "@/components/phone-picker";
import { QuantityStepper } from "@/components/quantity-stepper";
import {
  INSIDE_CONDITIONS,
  INSIDE_ELECTRONICS,
  INSIDE_GOODS,
  INSIDE_LABELS,
  INSIDE_LIMIT,
  countOf,
  isCondition,
  numbersOnly,
  readPaidCents,
  modelGiven,
  togglePick,
  type InsideDraft,
  type InsideId,
} from "@/lib/package-inside";

const ICONS: Record<InsideId, LucideIcon> = {
  phone: Smartphone,
  laptop: Laptop,
  tablet: Tablet,
  electronics: Headphones,
  clothes: Shirt,
  shoes: Footprints,
  food: Apple,
  beauty: Sparkles,
  medicine: Pill,
  other: Package,
};

/**
 * Air: "What is inside?" as pictures to tap (docs/PACKAGE_INSIDE.md, canvas
 * boards 18-20). Electronics ask how many and the price paid; the rest is
 * weighed at drop-off, with an optional weight.
 */
export function PackageInsidePicker({
  value,
  onChange,
  lang,
  lineKey,
  showErrors,
  disabled = false,
  onOtherDone,
  otherQuestion = null,
}: {
  value: InsideDraft;
  onChange: (next: InsideDraft) => void;
  lang: "en" | "fr";
  lineKey: string;
  showErrors: boolean;
  disabled?: boolean;
  /** The customer left "What is the other thing?". */
  onOtherDone?: () => void;
  /** "Is this a phone?", under that field. */
  otherQuestion?: ReactNode;
}) {
  const label = (id: InsideId) => INSIDE_LABELS[id][lang];
  const tile = (id: InsideId) => {
    const Icon = ICONS[id];
    const on = value.picks.includes(id);
    return (
      <button aria-pressed={on} className={on ? "pkr-inside-tile active" : "pkr-inside-tile"} disabled={disabled} key={id} onClick={() => onChange(togglePick(value, id))} type="button">
        <Icon aria-hidden="true" size={30} strokeWidth={1.8} />
        <span data-no-translate>{label(id)}</span>
        {on && (
          <span aria-hidden="true" className="pkr-inside-tick">
            <Check size={14} strokeWidth={3} />
          </span>
        )}
      </button>
    );
  };
  const pickedElectronics = INSIDE_ELECTRONICS.filter((id) => value.picks.includes(id));
  const anyGoods = INSIDE_GOODS.some((id) => value.picks.includes(id));
  const nothing = showErrors && value.picks.length === 0;
  return (
    <div className="pkr-inside" role="group" aria-labelledby={`pkr-inside-${lineKey}`}>
      <div className="pkr-inside-head">
        <strong id={`pkr-inside-${lineKey}`}>What is inside?</strong>
        <small>Tap every picture that fits.</small>
      </div>

      <div className="pkr-inside-head">
        <strong>Phones and electronics</strong>
        <small>Priced on the price you bought it for.</small>
      </div>
      <div className="pkr-inside-grid">{INSIDE_ELECTRONICS.map(tile)}</div>

      {pickedElectronics.map((id) => {
        const typed = value.paid[id] ?? "";
        const missing = showErrors && !typed.trim();
        const bad = showErrors && Boolean(typed.trim()) && readPaidCents(typed) === null;
        const errorId = `pkr-paid-${lineKey}-${id}-error`;
        const condition = value.condition?.[id];
        const unsaid = showErrors && !isCondition(condition);
        const noModel = showErrors && !modelGiven(id, value.model?.[id], readPaidCents(typed));
        return (
          <div className="pkr-inside-item" key={id}>
            <strong data-no-translate>{label(id)}</strong>
            <div className="pkr-inside-row">
              <span>How many?</span>
              <QuantityStepper
                label={label(id)}
                min={1}
                onChange={(n) => onChange({ ...value, counts: { ...value.counts, [id]: Math.max(1, Math.min(INSIDE_LIMIT.quantity, n)) } })}
                value={countOf(value, id)}
              />
            </div>
            <label className="pkr-field">
              <span>{countOf(value, id) > 1 ? "What price did you buy one for?" : "What price did you buy it for?"}</span>
              <span className="pkr-money">
                <span aria-hidden="true">$</span>
                <input
                  aria-describedby={missing || bad ? errorId : undefined}
                  data-check-field={`paid:${id}`}
                  aria-invalid={missing || bad ? true : undefined}
                  disabled={disabled}
                  inputMode="decimal"
                  maxLength={12}
                  onChange={(event) => onChange({ ...value, paid: { ...value.paid, [id]: numbersOnly(event.target.value) } })}
                  value={typed}
                />
              </span>
              {missing && <small className="customer-field-error" id={errorId} role="alert">Write the price you paid.</small>}
              {bad && <small className="customer-field-error" id={errorId} role="alert">Write the price you paid, in dollars.</small>}
              <small>Write the real price you paid. The business can check it.</small>
              <small className="pkr-inside-cover"><ShieldAlert aria-hidden="true" size={18} /><span>If it gets lost, you cannot get back more than this price.</span></small>
            </label>
            <div className="pkr-field" role="group" aria-labelledby={`pkr-state-${lineKey}-${id}`}>
              <span id={`pkr-state-${lineKey}-${id}`}>New or second hand?</span>
              <div className={unsaid ? "pkr-state invalid" : "pkr-state"}>
                {INSIDE_CONDITIONS.map((state) => {
                  const Icon = state === "new" ? BadgeCheck : Repeat2;
                  return (
                    <button
                      aria-pressed={condition === state}
                      className={condition === state ? "active" : ""}
                      data-check-field={state === "new" ? `condition:${id}` : undefined}
                      disabled={disabled}
                      key={state}
                      onClick={() => onChange({ ...value, condition: { ...(value.condition ?? {}), [id]: state } })}
                      type="button"
                    >
                      <Icon aria-hidden="true" size={22} strokeWidth={1.8} />
                      <span>{state === "new" ? "Brand new" : "Second hand"}</span>
                    </button>
                  );
                })}
              </div>
              {unsaid && <small className="customer-field-error" role="alert">Tap new or second hand.</small>}
            </div>
            {id === "phone" ? (
              <PhonePicker disabled={disabled} invalid={noModel} onChange={(words) => onChange({ ...value, model: { ...(value.model ?? {}), phone: words } })} value={value.model?.phone ?? ""} />
            ) : (
              <label className="pkr-field">
                <span>Which one?</span>
                <input
                  aria-invalid={noModel || undefined}
                  className={noModel ? "pkr-invalid" : undefined}
                  data-check-field={`model:${id}`}
                  disabled={disabled}
                  maxLength={INSIDE_LIMIT.model}
                  onChange={(event) => onChange({ ...value, model: { ...(value.model ?? {}), [id]: event.target.value } })}
                  placeholder={id === "laptop" ? "e.g. HP 15" : id === "tablet" ? "e.g. iPad 9" : "e.g. PlayStation 5"}
                  value={value.model?.[id] ?? ""}
                />
                {noModel && <small className="customer-field-error" role="alert">Choose or write the brand and model.</small>}
              </label>
            )}
          </div>
        );
      })}

      <div className="pkr-inside-head">
        <strong>Everything else</strong>
        <small>Weighed when you bring it.</small>
      </div>
      <div className="pkr-inside-grid">{INSIDE_GOODS.map(tile)}</div>

      {value.picks.includes("other") && (<>
        <label className="pkr-field">
          <span>What is the other thing?</span>
          <input
            aria-invalid={showErrors && !value.otherText.trim() ? true : undefined}
            data-check-field="description"
            disabled={disabled}
            maxLength={INSIDE_LIMIT.otherText}
            onBlur={onOtherDone}
            onChange={(event) => onChange({ ...value, otherText: event.target.value })}
            placeholder="e.g. a rice cooker"
            value={value.otherText}
          />
          {showErrors && !value.otherText.trim() && <small className="customer-field-error" role="alert">Say what the other thing is.</small>}
        </label>
        {otherQuestion}
      </>)}

      {anyGoods && (
        <div className="pkr-inside-weight">
          <label className="pkr-field">
            <span>
              Do you know the weight? <small>(optional)</small>
            </span>
            <input
              disabled={disabled}
              inputMode="decimal"
              maxLength={7}
              onChange={(event) => onChange({ ...value, weight: numbersOnly(event.target.value) })}
              value={value.weight}
            />
          </label>
          <div className="pkr-segments" role="radiogroup" aria-label="Weight unit">
            {(["lb", "kg"] as const).map((unit) => (
              <label className={value.weightUnit === unit ? "active" : ""} key={unit}>
                <input checked={value.weightUnit === unit} disabled={disabled} name={`pkr-inside-unit-${lineKey}`} onChange={() => onChange({ ...value, weightUnit: unit })} type="radio" />
                <span data-no-translate>{unit}</span>
              </label>
            ))}
          </div>
          <small className="pkr-hint">If you write it, the business can tell you the price before you come.</small>
        </div>
      )}

      {nothing && <small className="customer-field-error" role="alert">Tap what is inside.</small>}
    </div>
  );
}
