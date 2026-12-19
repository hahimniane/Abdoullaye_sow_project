"use client";

/**
 * Read-only "WhatsApp number: +1 (914) … · Nensona Shipping by Laawol · On"
 * (docs/WHATSAPP_BUSINESS_NUMBERS.md). Shown on the admin Businesses page and
 * on the business's own profile, only when the business has one. It is set
 * by Laawol with a script, never from the console.
 */

import { whatsAppSenderView } from "@/lib/whatsapp-sender";

export function WhatsAppNumberLine({ sender }: { sender: unknown }) {
  const view = whatsAppSenderView(sender);
  if (!view) return null;
  return (
    <p className="whatsapp-number-line" style={{ margin: "12px 0", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
      <span>WhatsApp number:</span>
      {view.phone && <b data-no-translate>{view.phone}</b>}
      {view.name && <span aria-hidden>·</span>}
      {view.name && <span data-no-translate>{view.name}</span>}
      <span aria-hidden>·</span>
      <span>{view.enabled ? "On" : "Switched off"}</span>
    </p>
  );
}
