// A business's own WhatsApp number (docs/WHATSAPP_BUSINESS_NUMBERS.md): the
// server writes `businesses/{id}.whatsappSender`; the consoles only show it.

export type WhatsAppSenderView = {
  /** As entered by the owner script, e.g. "+1 (914) 555-0100". */
  phone: string;
  /** What customers see on WhatsApp, e.g. "Nensona Shipping by Laawol". */
  name: string;
  enabled: boolean;
};

/** The sender to show, or null when the business has none. */
export function whatsAppSenderView(value: unknown): WhatsAppSenderView | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = String(raw.phoneNumberId ?? "").trim();
  if (!id) return null;
  return {
    phone: String(raw.displayPhone ?? "").trim(),
    name: String(raw.displayName ?? "").trim(),
    enabled: raw.enabled === true,
  };
}

/** The line as plain text (used for tests and tooltips). */
export function whatsAppSenderLine(view: WhatsAppSenderView): string {
  const rest = [view.phone, view.name, view.enabled ? "On" : "Switched off"].filter(Boolean);
  return `WhatsApp number: ${rest.join(" · ")}`;
}
