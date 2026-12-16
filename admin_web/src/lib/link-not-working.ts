/** The screen for a customer link that no longer works (a bad /e/ or /a/ token, or an unknown customer address). */
import { LAAWOL_WHATSAPP_DIGITS } from "./package-photo-ask.ts";
import type { Lang } from "./package-requests.ts";

export function linkNotWorkingCopy(lang: Lang): { title: string; send: string; track: string; whatsapp: string } {
  return lang === "fr"
    ? { title: "Ce lien ne fonctionne plus.", send: "Envoyer un colis", track: "Suivre un envoi", whatsapp: "Écrire à Laawol sur WhatsApp" }
    : { title: "This link doesn’t work anymore.", send: "Send a package", track: "Track a shipment", whatsapp: "Message Laawol on WhatsApp" };
}

export const LINK_NOT_WORKING_SEND_HREF = "/?service=barrel";
export const LINK_NOT_WORKING_TRACK_HREF = "/?service=tracking";

/** Only the number is in the link: no message text, nothing about the visitor. */
export function linkNotWorkingWhatsAppHref(): string {
  return `https://wa.me/${LAAWOL_WHATSAPP_DIGITS}`;
}

/** Whether a failure is "that token is not a request" (the link is dead) rather than a hiccup worth a Retry. */
export function linkIsDead(reason: string | undefined, token: string): boolean {
  return !token.trim() || reason === "request_not_found" || reason === "ask_not_found";
}
