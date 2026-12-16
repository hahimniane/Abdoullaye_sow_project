/**
 * The customer site's title and description in each language. The static HTML carries the English ones (for
 * link previews); a French visit gets the exact French ones, set by code. The translator must not fragment-
 * translate the English title ("Envoyer un baril, boxes ou a car…"), so it leaves these two titles alone.
 */
import type { SupportedLanguage } from "./language.ts";

export const CUSTOMER_HEAD = {
  en: {
    title: "Send a barrel, boxes or a car to West Africa | Laawol",
    description: "Tell us what you’re sending. Shipping businesses send you a price on WhatsApp. Nothing to pay now.",
  },
  fr: {
    title: "Envoyer un baril, des boîtes ou une voiture en Afrique de l’Ouest | Laawol",
    description: "Dites-nous ce que vous envoyez. Les entreprises d’expédition vous envoient un prix sur WhatsApp. Rien à payer maintenant.",
  },
} as const;

/** Whether a document title is the customer title in either language (a console's own title is not). */
export function isCustomerTitle(title: string): boolean {
  return title === CUSTOMER_HEAD.en.title || title === CUSTOMER_HEAD.fr.title;
}

export function customerHead(lang: SupportedLanguage): { title: string; description: string } {
  return CUSTOMER_HEAD[lang === "fr" ? "fr" : "en"];
}

type MetaLike = { getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
type HeadDocument = { title: string; querySelector(selector: string): MetaLike | null };

const META_SELECTORS = ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[name="twitter:title"]', 'meta[name="twitter:description"]'];

/**
 * Sets the title and the description / og / twitter tags for the language, only where they differ (a write that
 * changes nothing is skipped, so nothing re-triggers an observer). Does nothing when the page title is a
 * console's own. Returns whether it handled the title.
 */
export function applyCustomerHead(doc: HeadDocument, lang: SupportedLanguage): boolean {
  if (!isCustomerTitle(doc.title)) return false;
  const head = customerHead(lang);
  if (doc.title !== head.title) doc.title = head.title;
  const values = [head.description, head.title, head.description, head.title, head.description];
  META_SELECTORS.forEach((selector, index) => {
    const meta = doc.querySelector(selector);
    if (meta && meta.getAttribute("content") !== values[index]) meta.setAttribute("content", values[index]);
  });
  return true;
}
