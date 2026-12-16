/**
 * Sentences the customer's request form says in more than one place, in both
 * languages, so each is written once. They are shown `data-no-translate`.
 */
import type { Lang } from "./package-requests.ts";

/** The one payment message of the form (hero, compare, hand-off, send). */
export function paymentNote(lang: Lang): string {
  return lang === "fr"
    ? "Rien à payer maintenant. Vous payez l’entreprise à la remise de vos articles ; le prix final est fixé à la pesée."
    : "Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.";
}

/**
 * Directly above the final Send button: who sees the number, where the answer comes, nothing paid. When the
 * payment sentence is already on the screen, the last sentence is dropped so "nothing is paid" is said once.
 */
export function trustLine(ask: boolean, lang: Lang, paymentShown = false): string {
  const fr = lang === "fr";
  const full = fr
    ? ask
      ? "Les entreprises voient ce que vous envoyez, pas votre nom ni votre numéro, tant que vous n’en avez pas choisi une. Elles répondent sur WhatsApp. Rien n’est payé maintenant."
      : "Seule l’entreprise choisie voit votre numéro. Elle répond sur WhatsApp. Rien n’est payé maintenant."
    : ask
      ? "Businesses see what you’re sending, not your name or number, until you choose one. They answer on WhatsApp. Nothing is paid now."
      : "Only the business you chose sees your number. It answers on WhatsApp. Nothing is paid now.";
  if (!paymentShown) return full;
  return full.slice(0, full.lastIndexOf(fr ? " Rien n’est payé maintenant." : " Nothing is paid now."));
}

export function receiverPhoneHelp(lang: Lang): string {
  return lang === "fr"
    ? "L’entreprise peut appeler ou écrire à ce numéro à la livraison."
    : "The business may call or message this number at delivery.";
}

/** Why only "Something else" is offered by air, in one line. */
export function airOnlyNote(lang: Lang): string {
  return lang === "fr"
    ? "Par avion, les entreprises prennent les cartons et les petits articles. Les barils et les voitures partent par mer."
    : "By air, businesses take boxes and small items. Barrels and cars go by sea.";
}

/** The error under "What is it?" of a something-else piece. */
export function whatIsItError(lang: Lang): string {
  return lang === "fr" ? "Dites-nous ce que c’est." : "Tell us what it is.";
}

/**
 * "By air" / "Par avion" on the sent screen. Air is always said; "By sea" / "Par bateau" only when the customer
 * had both to choose from (a sea-only country needs no line).
 */
export function shipModeLine(mode: "sea" | "air", chose: boolean, lang: Lang): string {
  if (mode === "air") return lang === "fr" ? "Par avion" : "By air";
  return chose ? (lang === "fr" ? "Par bateau" : "By sea") : "";
}
