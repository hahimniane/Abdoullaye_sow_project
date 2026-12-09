"use client";

/**
 * "Boxes stayed" (docs/PIECES_STAYED.md): on a container still loading or
 * already shipped, tick the boxes of a package that are still at the shop,
 * by the number on their label. They go back to Waiting as a part of the
 * same package (same customer, payments stay on the package), the labels on
 * them keep working, and on a shipped container the sender and receiver
 * get a corrected WhatsApp naming the boxes that left and those that follow.
 */

import { useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { PackageX, RefreshCw, X } from "lucide-react";

import { containerLineTitle } from "@/lib/container-manifest";
import { functions } from "@/lib/firebase";
import { currentLanguage, text } from "@/lib/format";
import { overlayDismiss } from "@/lib/overlay-dismiss";
import { newStayedRequestId, pieceNumbersOf, stayedChoices, stayedDoneText, stayedSelectionProblem } from "@/lib/pieces-stayed";

type Row = Record<string, unknown>;

export type PiecesStayedAnswer = { part?: { trackingCode?: string; pieceCount?: number }; messaged?: boolean };

export function PiecesStayedDialog({
  businessId,
  containerId,
  containerStatus,
  line,
  onClose,
  onDone,
}: {
  businessId: string;
  containerId: string;
  containerStatus: string;
  line: Row;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const lang = currentLanguage();
  const choices = useMemo(() => stayedChoices(line), [line]);
  const of = useMemo(() => pieceNumbersOf(line).of, [line]);
  const [ticked, setTicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One id per opening of the dialog: a retried tap after a lost answer is the same request.
  const [requestId] = useState(() => newStayedRequestId());
  const shipped = containerStatus === "shipped";
  const problem = stayedSelectionProblem(ticked, choices.length);

  function toggle(n: number) {
    setError("");
    setTicked((list) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort((a, b) => a - b)));
  }

  async function save() {
    if (problem) {
      setError(problem === "all" ? "Every box stayed. Take the whole package off the container instead." : "Tick the box numbers that stayed at the shop.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await httpsCallable(functions, "assignContainerLines")({
        businessId,
        containerId,
        action: "pieces_stayed",
        lineId: String(line.id),
        pieceNumbers: ticked,
        requestId,
      });
      const answer = (response.data ?? {}) as PiecesStayedAnswer;
      onDone(stayedDoneText(ticked, text(answer.part?.trackingCode, ""), answer.messaged === true, lang));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lst-modal-overlay" role="dialog" aria-modal="true" {...overlayDismiss(onClose)}>
      <div className="lst-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <header className="lst-modal-head">
          <div>
            <h3>Boxes stayed</h3>
            <p>
              <span data-no-translate>{containerLineTitle(line, lang)}</span> · Tick the boxes that are still at the shop, by the number on their label.
            </p>
          </div>
          <button className="lst-icon-btn" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="lst-modal-body" style={{ display: "grid", gap: 12 }}>
          {error && <div className="lst-form-error" role="alert">{error}</div>}
          <div style={{ display: "grid", gap: 6 }}>
            {choices.map((choice) => (
              <label key={choice.number} className="lst-check" style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 4px" }}>
                <input type="checkbox" checked={ticked.includes(choice.number)} disabled={busy} onChange={() => toggle(choice.number)} />
                <strong data-no-translate>{lang === "fr" ? `${choice.number} sur ${of}` : `${choice.number} of ${of}`}</strong>
                <span data-no-translate>{choice.name}</span>
              </label>
            ))}
          </div>
          <p style={{ margin: 0, color: "var(--muted, #5b6472)" }}>
            They go back to Waiting under the same customer, and the payments stay on this package. The labels already on them still work: scan them on the next container.
          </p>
          {shipped && (
            <p style={{ margin: 0, color: "var(--muted, #5b6472)" }}>
              This container has shipped: the sender and receiver get a WhatsApp naming the boxes that left and the ones that follow.
            </p>
          )}
        </div>
        <footer className="lst-modal-foot">
          <button className="lst-btn ghost" type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="lst-add" type="button" disabled={busy || Boolean(problem)} aria-busy={busy} onClick={() => void save()}>
            {busy ? <RefreshCw className="spin" size={16} /> : <PackageX size={16} />}
            {busy ? "Saving..." : "Save"}
          </button>
        </footer>
      </div>
    </div>
  );
}
