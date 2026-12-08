"use client";

/**
 * "Logo on package labels" (docs/LABEL_LOGO.md): the business uploads its
 * logo, sees it exactly as the black-only label printer will print it, and
 * saves it. Labels then print with the logo across the top. Shown on the
 * business's own Business profile and, for Laawol admins, on the business's
 * page in the admin console.
 */

import { useEffect, useState, type ChangeEvent } from "react";
import { httpsCallable } from "firebase/functions";
import { ImageUp, RefreshCw, Save, Trash2, X } from "lucide-react";

import { functions } from "@/lib/firebase";
import { makeLabelLogo } from "@/lib/label-logo";
import { cleanLabelLogo } from "@/lib/package-labels";

type Props = {
  businessId: string;
  /** The saved logo (`businesses/{id}.labelLogo`), "" when none. */
  saved: unknown;
  /** Owners, staff with Business, and Laawol admins may change it. */
  canEdit: boolean;
};

export function LabelLogoCard({ businessId, saved, canEdit }: Props) {
  const savedLogo = cleanLabelLogo(saved);
  // What is on file after our own save, until the record catches up.
  const [current, setCurrent] = useState(savedLogo);
  const [pending, setPending] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  useEffect(() => setCurrent(savedLogo), [savedLogo]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage(null);
    setConfirmRemove(false);
    try {
      setPending(await makeLabelLogo(file));
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "This picture could not be opened. Use a PNG or JPG." });
    }
  }

  async function save(logo: string) {
    setBusy(true);
    setMessage(null);
    try {
      await httpsCallable(functions, "businessCards")({ action: "saveLabelLogo", businessId, labelLogo: logo });
      setCurrent(logo);
      setPending("");
      setConfirmRemove(false);
      setMessage({ kind: "success", text: logo ? "Label logo saved. Your next labels print with it." : "Label logo removed." });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error && error.message ? error.message : "Could not save the label logo. Try again." });
    } finally {
      setBusy(false);
    }
  }

  const shown = pending || current;
  return (
    <div className="bp-card" style={{ display: "grid", gap: 12 }}>
      <div className="lst-form-section">Logo on package labels</div>
      <p style={{ margin: 0, color: "var(--muted, #5b6472)" }}>
        The label printer prints in black only. This is how your logo will print at the top of every package label.
      </p>
      <div
        style={{
          background: "#fff",
          border: "1px solid var(--line, #d9dde3)",
          borderRadius: 12,
          padding: 16,
          minHeight: 96,
          display: "grid",
          placeItems: "center",
        }}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="Label logo, as it prints" style={{ maxWidth: "min(100%, 320px)", maxHeight: 140, display: "block" }} />
        ) : (
          <span style={{ color: "#5b6472" }}>No label logo yet. Labels print without one.</span>
        )}
      </div>
      {pending && <strong style={{ fontSize: 13 }}>Preview: not saved yet.</strong>}
      {message && <div className={message.kind === "error" ? "error-box" : "success-box"}>{message.text}</div>}
      {canEdit && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {pending ? (
            <>
              <button className="lst-btn" disabled={busy} type="button" onClick={() => void save(pending)}>
                {busy ? <RefreshCw className="spin" size={14} /> : <Save size={14} />} Save label logo
              </button>
              <button className="lst-btn ghost" disabled={busy} type="button" onClick={() => setPending("")}>
                <X size={14} /> Cancel
              </button>
            </>
          ) : (
            <label className="lst-btn ghost" style={{ cursor: busy ? "default" : "pointer" }}>
              <ImageUp size={14} /> {current ? "Change logo" : "Choose logo"}
              <input accept="image/png,image/jpeg,image/webp" disabled={busy} type="file" hidden onChange={(e) => void choose(e)} />
            </label>
          )}
          {current && !pending && !confirmRemove && (
            <button className="lst-btn ghost" disabled={busy} type="button" onClick={() => setConfirmRemove(true)}>
              <Trash2 size={14} /> Remove
            </button>
          )}
          {confirmRemove && (
            <>
              <span style={{ alignSelf: "center" }}>Remove the logo from your labels?</span>
              <button className="lst-btn" disabled={busy} type="button" onClick={() => void save("")}>
                Yes, remove
              </button>
              <button className="lst-btn ghost" disabled={busy} type="button" onClick={() => setConfirmRemove(false)}>
                Keep it
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
