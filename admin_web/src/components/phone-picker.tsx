"use client";

import { useState } from "react";
import { INSIDE_LIMIT } from "@/lib/package-inside";
import { OTHER_BRAND, PHONE_BRANDS, phoneWords, readPhone } from "@/lib/phone-catalog";

const UNKNOWN = "?";
const UNLISTED = "+";

/**
 * "Which phone?" as two short lists, the brand then the model, instead of
 * typing. A phone that is not listed is typed. `value` stays the words the
 * business reads ("iPhone 13"). Required: at least the brand (R-XNVZF);
 * `invalid` shows why.
 */
export function PhonePicker({ value, onChange, disabled = false, invalid = false }: { value: string; onChange: (words: string) => void; disabled?: boolean; invalid?: boolean }) {
  const [choice, setChoice] = useState(() => readPhone(value));
  const [unknown, setUnknown] = useState(() => choice.brand !== "" && !choice.model && !choice.typed);
  const brand = PHONE_BRANDS.find((entry) => entry.id === choice.brand) ?? null;

  function pickBrand(id: string) {
    const next = PHONE_BRANDS.find((entry) => entry.id === id);
    setUnknown(false);
    setChoice({ brand: id, model: "", typed: id === OTHER_BRAND });
    onChange(next ? next.name : "");
  }

  function pickModel(model: string) {
    if (!brand) return;
    setUnknown(model === UNKNOWN);
    const typed = model === UNLISTED;
    const listed = model !== "" && model !== UNKNOWN && !typed;
    setChoice({ brand: brand.id, model: listed ? model : "", typed });
    onChange(listed ? phoneWords(brand, model) : brand.name);
  }

  // Not in the list: the box starts empty, and an empty box keeps the brand.
  const typedText = choice.typed && value !== brand?.name ? value : "";
  return (
    <div className="pkr-phone-pick">
      <label className="pkr-field">
        <span>Which phone?</span>
        <select aria-invalid={invalid || undefined} className={invalid ? "pkr-invalid" : undefined} data-check-field="model:phone" disabled={disabled} onChange={(event) => pickBrand(event.target.value)} value={choice.brand}>
          <option value="">Choose the brand</option>
          {PHONE_BRANDS.map((entry) => (
            <option data-no-translate key={entry.id} value={entry.id}>{entry.name}</option>
          ))}
          <option value={OTHER_BRAND}>Another brand</option>
        </select>
        {invalid && <small className="customer-field-error" role="alert">Choose or write the brand and model.</small>}
      </label>
      {brand && (
        <label className="pkr-field">
          <span>Which model?</span>
          <select disabled={disabled} onChange={(event) => pickModel(event.target.value)} value={choice.typed ? UNLISTED : unknown ? UNKNOWN : choice.model}>
            <option value="">Choose the model</option>
            <option value={UNKNOWN}>I don’t know the model</option>
            <option value={UNLISTED}>Not in the list</option>
            {brand.groups.map((group) => {
              const models = group.models.map((model) => (
                <option data-no-translate key={model} value={model}>{model}</option>
              ));
              return group.name ? <optgroup data-no-translate key={group.name} label={group.name}>{models}</optgroup> : models;
            })}
          </select>
        </label>
      )}
      {choice.typed && (
        <label className="pkr-field">
          <span>Write which phone it is</span>
          <input disabled={disabled} maxLength={INSIDE_LIMIT.model} onChange={(event) => onChange(event.target.value || brand?.name || "")} value={typedText} />
        </label>
      )}
    </div>
  );
}
