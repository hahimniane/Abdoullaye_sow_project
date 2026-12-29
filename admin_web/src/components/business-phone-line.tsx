"use client";

import type { MouseEvent } from "react";
import { MessageCircle, Phone } from "lucide-react";

import { businessPhoneLinks, businessPhoneWords } from "@/lib/business-phone";

/**
 * A company's number with Call and WhatsApp under its name (docs/BUSINESS_NUMBERS.md). Renders nothing without a
 * number, so a guest (who gets none from the server) never sees it. Tapping a button never ticks the row it sits in.
 */
export function BusinessPhoneLine({ phone, phoneE164, businessName, lang, className = "" }: {
  phone: string | undefined;
  phoneE164: string | undefined;
  businessName: string;
  lang: "en" | "fr";
  className?: string;
}) {
  const links = businessPhoneLinks(phone, phoneE164);
  if (!links) return null;
  const words = businessPhoneWords(businessName, lang);
  // The link is the click's own target, so a row's label or button never acts on it; this keeps row handlers out.
  const keep = (event: MouseEvent) => event.stopPropagation();
  return (
    <span className={`pkr-biz-phone ${className}`.trim()} data-no-translate>
      <span className="pkr-biz-phone-number">{links.display}</span>
      <span className="pkr-biz-phone-actions">
        <a aria-label={words.callLabel} className="secondary-button pkr-biz-phone-button" href={links.callHref} onClick={keep}>
          <Phone aria-hidden="true" size={16} /> <span>{words.call}</span>
        </a>
        {links.whatsAppHref && (
          <a aria-label={words.whatsAppLabel} className="secondary-button pkr-biz-phone-button" href={links.whatsAppHref} onClick={keep} rel="noreferrer" target="_blank">
            <MessageCircle aria-hidden="true" size={16} /> <span>{words.whatsApp}</span>
          </a>
        )}
      </span>
    </span>
  );
}
