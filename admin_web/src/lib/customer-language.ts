/**
 * The language a customer writes in, so staff know how to answer (owner
 * 2026-12-19). Only a language we know: a wrong label is worse than none.
 */
export type CustomerLanguage = "fr" | "en" | "";

const known = (value: unknown): CustomerLanguage => (value === "fr" || value === "en" ? value : "");

/**
 * A conversation, on WhatsApp or in our own support. `customerLanguage` is "" when the server does not
 * know. Conversations from before that field only have `whatsappLang`, whose
 * "en" is also the fallback, so only its "fr" counts.
 */
export function conversationLanguage(row: Record<string, unknown>): CustomerLanguage {
  if (row.customerLanguage !== undefined) return known(row.customerLanguage);
  return row.whatsappLang === "fr" ? "fr" : "";
}

/**
 * A package request: what the server worked out when it was sent (French
 * words on an English form count as French), else the language of the form.
 * One made from a card order never had a form.
 */
export function requestLanguage(row: Record<string, unknown>): CustomerLanguage {
  return row.cardOrder ? "" : known(row.customerLanguage) || known(row.language);
}
