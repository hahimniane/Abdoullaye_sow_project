"use client";

import { MessageCircle } from "lucide-react";

import {
  LINK_NOT_WORKING_SEND_HREF,
  LINK_NOT_WORKING_TRACK_HREF,
  linkNotWorkingCopy,
  linkNotWorkingWhatsAppHref,
} from "@/lib/link-not-working";
import { currentWebLanguage } from "@/lib/language";

/** "This link doesn't work anymore.", in the visitor's language, with the two ways on and the WhatsApp contact. */
export function LinkNotWorking() {
  const lang = currentWebLanguage() === "fr" ? "fr" : "en";
  const copy = linkNotWorkingCopy(lang);
  return (
    <section className="pkr-card pkr-notice pkr-link-dead" data-no-translate role="alert">
      <h2>{copy.title}</h2>
      <div className="pkr-actions">
        <a className="primary-button" href={LINK_NOT_WORKING_SEND_HREF}>{copy.send}</a>
        <a className="secondary-button" href={LINK_NOT_WORKING_TRACK_HREF}>{copy.track}</a>
      </div>
      <a className="text-button" href={linkNotWorkingWhatsAppHref()} rel="noreferrer" target="_blank">
        <MessageCircle aria-hidden="true" size={16} /> {copy.whatsapp}
      </a>
    </section>
  );
}
