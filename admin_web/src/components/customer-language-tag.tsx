import { Languages } from "lucide-react";

import type { CustomerLanguage } from "@/lib/customer-language";

/** "Writes in French": how to answer this customer. Nothing when we do not know. */
export function CustomerLanguageTag({ language }: { language: CustomerLanguage }) {
  if (!language) return null;
  return (
    <span className="customer-language">
      <Languages aria-hidden="true" size={14} />
      <span>{language === "fr" ? "Writes in French" : "Writes in English"}</span>
    </span>
  );
}
