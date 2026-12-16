"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Camera } from "lucide-react";

import type { PhotoReminderCopy } from "@/lib/package-photo-reminder";

type Props = {
  copy: PhotoReminderCopy;
  /** "Add a photo": the dialog closes and the form takes the customer to the first piece. */
  onAddPhoto: () => void;
  /** "Send without a photo": the request goes as it is. */
  onSendWithout: () => void;
  /** Escape or a tap outside: close with nothing sent (the same as going back to the form). */
  onDismiss: () => void;
  /**
   * EXTENSION POINT, not rendered yet: a third, tertiary action for a future
   * "Save and add it later" (its behaviour is being decided with the owner).
   * Pass a button here and it sits under the two actions; nothing passes one
   * today, so nothing shows.
   */
  tertiary?: ReactNode;
};

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * "Add a photo first?" before a request is sent while a box or "something
 * else" has no photo and a business has no listed price for it. In-page
 * dialog on the confirmation dialog's look: focus moves in and is trapped,
 * Escape closes, `aria-modal`, the page behind does not scroll, and focus
 * returns to the button that opened it. The words come ready-made in both
 * languages (`photoReminderCopy`), so they are `data-no-translate`.
 */
export function PhotoReminderDialog({ copy, onAddPhoto, onSendWithout, onDismiss, tertiary }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const primary = useRef<HTMLButtonElement | null>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  // Focus in, page scroll locked, focus handed back afterwards.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    primary.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  // Escape closes; Tab and Shift+Tab stay inside.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss.current();
        return;
      }
      if (event.key !== "Tab" || !box.current) return;
      const items = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!box.current.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <div
      className="action-confirm-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div aria-describedby="pkr-photo-reminder-body" aria-labelledby="pkr-photo-reminder-title" aria-modal="true" className="action-confirm pkr-photo-dialog" ref={box} role="dialog">
        <div className="action-confirm-mark" aria-hidden="true">
          <Camera size={20} />
        </div>
        <div className="action-confirm-copy">
          <h2 data-no-translate id="pkr-photo-reminder-title">{copy.title}</h2>
          <p data-no-translate id="pkr-photo-reminder-body">{copy.body}</p>
        </div>
        <div className="action-confirm-actions pkr-photo-dialog-actions">
          <button className="secondary-button" data-no-translate onClick={onSendWithout} type="button">{copy.sendWithout}</button>
          <button className="primary-button" data-no-translate onClick={onAddPhoto} ref={primary} type="button">{copy.addPhoto}</button>
        </div>
        {tertiary && <div className="pkr-photo-dialog-tertiary">{tertiary}</div>}
      </div>
    </div>
  );
}
