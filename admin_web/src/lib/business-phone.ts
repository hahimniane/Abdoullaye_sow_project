// Company phone numbers for signed-in customers (docs/BUSINESS_NUMBERS.md): how a business's number reads and
// the Call / WhatsApp links under its name. The server sends `businessPhone` (as saved) and `businessPhoneE164`
// ("" when it is not a full number) only to a signed-in account; a guest gets neither. Pure: no React, no Firebase.

import { packageCallHref, packageWhatsAppHref } from "./package-staff.ts";

export type BusinessPhoneLinks = {
  /** "(914) 677-4969" for a US number, otherwise the number as the business saved it. */
  display: string;
  callHref: string;
  /** Null unless the number is a full +E.164 one: WhatsApp needs the country code. */
  whatsAppHref: string | null;
};

type Lang = "en" | "fr";

/** "(914) 677-4969" for a +1 number; any other number as saved. */
export function businessPhoneDisplay(phone: unknown, phoneE164: unknown): string {
  const e164 = String(phoneE164 ?? "").trim();
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  if (us) return `(${us[1]}) ${us[2]}-${us[3]}`;
  return String(phone ?? "").trim().slice(0, 40) || e164;
}

/** The number and its links, or null when there is nothing to dial. */
export function businessPhoneLinks(phone: unknown, phoneE164: unknown): BusinessPhoneLinks | null {
  const e164 = String(phoneE164 ?? "").trim();
  const callHref = packageCallHref(e164 || phone);
  const display = businessPhoneDisplay(phone, e164);
  if (!callHref || !display) return null;
  return { display, callHref, whatsAppHref: e164 ? packageWhatsAppHref(e164) : null };
}

/** The buttons' words. They carry the business's own name, so they are written per language (data-no-translate). */
export function businessPhoneWords(businessName: string, lang: Lang) {
  const name = String(businessName ?? "").trim();
  return lang === "fr"
    ? {
        call: "Appeler",
        whatsApp: "WhatsApp",
        callLabel: name ? `Appeler ${name}` : "Appeler",
        whatsAppLabel: name ? `Écrire à ${name} sur WhatsApp` : "Écrire sur WhatsApp",
      }
    : {
        call: "Call",
        whatsApp: "WhatsApp",
        callLabel: name ? `Call ${name}` : "Call",
        whatsAppLabel: name ? `Message ${name} on WhatsApp` : "Message on WhatsApp",
      };
}

/**
 * A guest on the prices page: why there is no number, and the button that signs them in on the same page.
 * With calls through Laawol on (`callsOn`, docs/LAAWOL_CALLS.md) the line reads "Sign in to call".
 */
export function phoneSignInWords(lang: Lang, callsOn = false) {
  if (callsOn) {
    return lang === "fr"
      ? { line: "Connectez-vous pour appeler", button: "Se connecter" }
      : { line: "Sign in to call", button: "Sign in" };
  }
  return lang === "fr"
    ? { line: "Connectez-vous pour voir leur numéro", button: "Se connecter" }
    : { line: "Sign in to see their phone number", button: "Sign in" };
}

/**
 * The prices page shows the sign-in line only to someone who is not signed in, while the ask is open and some
 * company is named (a hidden one has no number to show). A signed-in account that does not own the ask sees nothing.
 */
export function showsPhoneSignIn(view: { status: string; phonesForAccount?: boolean; offers: readonly { anonymous?: boolean }[] }, signedIn: boolean): boolean {
  return !signedIn && view.status === "open" && view.phonesForAccount !== true && view.offers.some((offer) => offer.anonymous !== true);
}
