"use client";

import { useState } from "react";

import { CustomerPhoneField } from "@/components/customer-phone-field";
import { contactPhoneReach } from "@/lib/container-manifest";

/**
 * A contact's phone, the shared calling-code picker, and the WhatsApp switch
 * under it. The switch cannot be on without a number; a number with no
 * country code is saved (older app versions send them) but warned about,
 * because WhatsApp cannot reach it.
 */
export function ContactPhone({
  id,
  label,
  value,
  onChange,
  notify,
  onNotify,
  initialCountryCode,
  disabled = false,
  other,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  notify: boolean;
  onNotify: (value: boolean) => void;
  initialCountryCode: string;
  disabled?: boolean;
  /**
   * Another number for the same person (owner, 2026-12-01): optional, kept
   * for staff to call, never sent a WhatsApp message.
   */
  other?: { id: string; value: string; onChange: (value: string) => void; error?: string };
}) {
  // A half-typed number is "incomplete" on every keystroke; only say so once
  // the person has left the field.
  const [touched, setTouched] = useState(false);
  const reach = contactPhoneReach(value);
  const hasPhone = reach !== "empty";
  return (
    <div className="ctn-phone">
      <CustomerPhoneField
        id={id}
        label={label}
        value={value}
        onChange={(next) => { setTouched(false); onChange(next); }}
        onBlur={() => setTouched(true)}
        initialCountryCode={initialCountryCode}
        disabled={disabled}
      />
      {reach === "local" && (
        <small className="ctn-phone-warn" role="status">Add the country code so WhatsApp updates can reach this number.</small>
      )}
      {reach === "incomplete" && touched && (
        <small className="ctn-phone-warn" role="status">This number is too short to receive WhatsApp updates.</small>
      )}
      <label className="ctn-notify">
        <input
          type="checkbox"
          checked={notify && hasPhone}
          disabled={disabled || !hasPhone}
          onChange={(e) => onNotify(e.target.checked)}
        />
        <span>Send this person WhatsApp updates about this shipment</span>
      </label>
      {other && (
        <>
          <CustomerPhoneField
            id={other.id}
            label="Other number (optional)"
            value={other.value}
            onChange={other.onChange}
            initialCountryCode={initialCountryCode}
            disabled={disabled}
          />
          {other.error && <small className="ctn-phone-warn" role="alert">{other.error}</small>}
        </>
      )}
    </div>
  );
}

/**
 * "Sender is the receiver" (owner, 2026-10-21): off by default; ticked, the
 * form hides the sender's fields and the server stores the receiver as the
 * sender too. Every package form (add/edit line, waiting package, contacts)
 * uses this one box.
 */
export function SenderIsReceiverBox({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="ctn-notify ctn-same-person">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>Sender is the receiver</span>
    </label>
  );
}
