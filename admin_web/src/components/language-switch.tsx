"use client";

import { currentWebLanguage } from "@/lib/language";
import { switchLanguage } from "@/lib/language-switch";

/**
 * The FR / EN button, in the page header on every customer page (it used to
 * float over the bottom-right corner and cover the primary button on a phone).
 * Its mere presence hides the floating one (globals.css, `data-lang-header`).
 * At least 44px high.
 */
export function LanguageSwitch() {
  const next = currentWebLanguage() === "en" ? "fr" : "en";
  const label = next === "fr" ? "Switch language to French" : "Passer la langue en anglais";
  return (
    <button
      aria-label={label}
      className="secondary-button compact customer-lang-switch"
      data-lang-header="true"
      data-no-translate
      onClick={() => switchLanguage(next)}
      title={label}
      type="button"
    >
      {next.toUpperCase()}
    </button>
  );
}
