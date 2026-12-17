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
type TitleLike = { firstChild: { nodeType: number; nodeValue: string | null } | null; textContent: string | null };
type HeadDocument = {
  title: string;
  querySelectorAll(selector: string): ArrayLike<MetaLike>;
  querySelector(selector: string): TitleLike | null;
  createElement(tag: string): MetaLike;
  head: { appendChild(node: MetaLike): unknown };
};

/** [selector, attribute that names it, its name, which text it carries]. */
const META_TAGS: { selector: string; key: "name" | "property"; name: string; field: "title" | "description" }[] = [
  { selector: 'meta[name="description"]', key: "name", name: "description", field: "description" },
  { selector: 'meta[property="og:title"]', key: "property", name: "og:title", field: "title" },
  { selector: 'meta[property="og:description"]', key: "property", name: "og:description", field: "description" },
  { selector: 'meta[name="twitter:title"]', key: "name", name: "twitter:title", field: "title" },
  { selector: 'meta[name="twitter:description"]', key: "name", name: "twitter:description", field: "description" },
];

/**
 * Writes the tab title WITHOUT replacing the node React rendered: `document.title = x` swaps the <title>'s
 * text node, and React then fails to remove the one it still holds ("removeChild ... not a child"). Changing
 * the existing text node's value keeps it in place.
 */
export function setTabTitle(doc: Pick<HeadDocument, "title" | "querySelector">, value: string): void {
  if (doc.title === value) return;
  const element = doc.querySelector("title");
  const text = element?.firstChild;
  if (element && text && text.nodeType === 3) text.nodeValue = value;
  else doc.title = value;
}

/**
 * Sets the title and the description / og / twitter tags for the language: `content` on EVERY existing tag
 * in place (a head can hold more than one), and a new tag only when there is none. Nothing is removed or
 * replaced, and a write that changes nothing is skipped (so no observer is re-triggered). Does nothing when the
 * page title is a console's own. Returns whether it handled the title.
 */
export function applyCustomerHead(doc: HeadDocument, lang: SupportedLanguage): boolean {
  if (!isCustomerTitle(doc.title)) return false;
  const head = customerHead(lang);
  setTabTitle(doc, head.title);
  for (const tag of META_TAGS) {
    const value = head[tag.field];
    const found = Array.from(doc.querySelectorAll(tag.selector));
    if (found.length === 0) {
      const created = doc.createElement("meta");
      created.setAttribute(tag.key, tag.name);
      created.setAttribute("content", value);
      doc.head.appendChild(created);
      continue;
    }
    for (const meta of found) {
      if (meta.getAttribute("content") !== value) meta.setAttribute("content", value);
    }
  }
  return true;
}
