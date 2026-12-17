"use client";

import { useEffect, useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Camera, Check, Copy, MessageCircle, RefreshCw } from "lucide-react";

import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import {
  PHOTO_ASK_NOTE_MAX,
  askPhotoPayload,
  askResultText,
  askedAtLabel,
  customerRequestLink,
  photoAskMessageText,
  photoAskOf,
  photoAskWaitMs,
  photoComing,
  piecesLackingPhoto,
  waMeLink,
  waitingForPhoto,
  type AskPhotoResult,
} from "@/lib/package-photo-ask";
import { requestFailure, requestPieces, requestStatus } from "@/lib/package-requests";

type Row = Record<string, unknown>;

function asRow(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

/** The small amber tag a request card wears while the business waits for a photo. */
export function WaitingForPhotoBadge({ row }: { row: Row }) {
  if (!waitingForPhoto(row)) return null;
  // Sent without a photo, the customer said it is coming: the request is already here.
  const coming = photoComing(row);
  return <small className="pkq-photo-badge"><Camera aria-hidden="true" size={12} /> <span>{coming ? "Photo coming" : "Waiting for photo"}</span></small>;
}

/**
 * "Ask for a photo" on a request that waits for its price: which pieces have
 * none, a short note, one button. Asking again is possible after 30 minutes
 * (the server holds the same rule). The business can still price and send
 * the estimate without the photo. When WhatsApp could not send it, the link
 * and a wa.me button let the business send it themselves.
 */
export function PhotoAskBox({ businessId, row, onFlash }: { businessId: string; row: Row; onFlash: (message: string) => void }) {
  const l = currentLanguage() === "fr" ? "fr" : "en";
  const requestId = String(row.id ?? "");
  const pieces = requestPieces(row);
  const lacking = useMemo(() => piecesLackingPhoto(pieces, l), [pieces, l]);
  const ask = photoAskOf(row);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AskPhotoResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (requestStatus(row) !== "new") return null;
  if (lacking.length === 0 && !ask) return null;

  const waiting = waitingForPhoto(row);
  const waitMs = photoAskWaitMs(row, nowMs);
  const sender = asRow(row.sender);
  const token = String(row.token ?? "");
  const link = token ? customerRequestLink(token) : "";
  const askedTitles = ask ? lacking.filter((piece) => ask.pieceIds.includes(piece.id)).map((piece) => piece.title) : lacking.map((piece) => piece.title);
  const message = link ? photoAskMessageText({
    name: String(sender.name ?? ""),
    business: String(row.businessName ?? ""),
    titles: askedTitles,
    note: (ask?.note ?? note) || "",
    link,
    lang: String(row.language) === "fr" ? "fr" : "en",
  }) : "";
  const wa = message ? waMeLink(String(sender.phoneE164 ?? ""), message) : "";
  // The link is offered when the message did not go, and after a reload (nothing says whether it did).
  const showLink = Boolean(ask) && (!photoComing(row) || result !== null) && link !== "" && (result === null || result.whatsapp === "not_sent");

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const response = await httpsCallable<Record<string, unknown>, AskPhotoResult>(functions, "askPackageRequestPhoto")(
        askPhotoPayload(businessId, requestId, lacking.map((piece) => piece.id), note),
      );
      setResult(response.data);
      setNote("");
      setNowMs(Date.now());
      onFlash(askResultText(response.data));
    } catch (err) {
      setError(requestFailure(err).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      onFlash("Link copied");
    } catch {
      onFlash("Could not copy. Select the link and copy it.");
    }
  }

  const canAsk = lacking.length > 0 && waitMs === 0 && !busy;
  // The customer said they will add it: no "ask again" wording, a first ask is a normal one.
  const coming = photoComing(row);
  const businessAsked = Boolean(ask) && !coming;
  return (
    <div className={`pkq-photo-ask${waiting ? " waiting" : ""}`}>
      <strong>{coming ? "Photo coming" : ask ? "Photo asked for" : "No photo yet"}</strong>
      {coming && <small>The customer said they will add a photo.</small>}
      {lacking.length > 0 && (
        <>
          <small>{ask ? "Still without a photo:" : "These pieces have no photo:"}</small>
          <ul data-no-translate>{lacking.map((piece) => <li key={piece.id}>{piece.title}</li>)}</ul>
        </>
      )}
      {waiting && ask && !coming && <small className="pkq-muted"><span>Waiting for photo</span> <span data-no-translate>{`· ${askedAtLabel(ask.askedAtMs, l, String(row.timeZone || "") || undefined)}`}</span></small>}
      {ask && !waiting && <small className="pkq-muted" data-no-translate>{askedAtLabel(ask.askedAtMs, l, String(row.timeZone || "") || undefined)}</small>}
      {ask && ask.doneAtMs && <small><Check aria-hidden="true" size={13} /> <span>The customer sent the photo.</span></small>}
      {lacking.length > 0 && (
        <label className="lst-field">
          <span>Note for the customer (optional)</span>
          <input maxLength={PHOTO_ASK_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder="Example: show the label" value={note} />
        </label>
      )}
      {lacking.length > 0 && (
        <div className="pkq-photo-ask-actions">
          <button className="secondary-button" disabled={!canAsk} onClick={() => void submit()} type="button">
            {busy ? <RefreshCw aria-hidden="true" className="spin" size={15} /> : <Camera aria-hidden="true" size={15} />}
            <span>{businessAsked ? "Ask again" : "Ask for a photo"}</span>
          </button>
        </div>
      )}
      {businessAsked && waitMs > 0 && lacking.length > 0 && <small className="pkq-muted"><span>You can ask again in</span> <span data-no-translate>{`${Math.ceil(waitMs / 60_000)} min`}</span></small>}
      {result && <small>{askResultText(result)}</small>}
      {showLink && (
        <>
          <small className="pkq-muted">Or send the customer this link yourself:</small>
          <span className="pkq-photo-ask-link" data-no-translate>{link}</span>
          <div className="pkq-photo-ask-actions">
            <button className="secondary-button" onClick={() => void copy()} type="button"><Copy aria-hidden="true" size={15} /> <span>Copy link</span></button>
            {wa && <a className="secondary-button" href={wa} rel="noopener noreferrer" target="_blank"><MessageCircle aria-hidden="true" size={15} /> <span>Open WhatsApp</span></a>}
          </div>
        </>
      )}
      <small className="pkq-muted">You can still send the estimate without the photo.</small>
      {error && <div className="lst-form-error" role="alert">{error}</div>}
    </div>
  );
}
