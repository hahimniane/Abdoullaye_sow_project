"use client";

import { useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Camera, CheckCircle2, RefreshCw } from "lucide-react";

import { functions } from "@/lib/firebase";
import { addPhotoPayload, askedLine, ownPhotoHeading, ownPhotoLine, pieceTitles, publicPhotoAskOf } from "@/lib/package-photo-ask";
import { REQUEST_ERROR_MESSAGES, requestFailure, type Lang, type PublicRequest } from "@/lib/package-requests";
import { compressRequestPhoto } from "@/lib/request-photo";

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("image-unreadable"));
    reader.readAsDataURL(blob);
  });
}

const PHOTO_ERRORS: Record<string, string> = {
  "not-an-image": "Choose a photo (an image file).",
  "image-unreadable": "That photo could not be read. Try another one.",
  "image-too-large": "That photo is too large. Try another one.",
};

/**
 * "<Business> asked for a photo of: ..." at the top of the customer's /e/
 * page (docs/PACKAGE_REQUESTS.md, "Ask for a photo"): the note, and one
 * "Add a photo" control per asked piece. The photo is compressed here and
 * sent to the server, which checks it and files it with the request.
 */
export function PhotoAskBlock({ request, token, lang, onAdded }: { request: PublicRequest; token: string; lang: Lang; onAdded: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewsRef = useRef<Record<string, string>>({});
  previewsRef.current = previews;
  useEffect(() => () => Object.values(previewsRef.current).forEach((url) => URL.revokeObjectURL(url)), []);

  const view = publicPhotoAskOf(request);
  if (!view) return null;
  const titles = pieceTitles(request.pieces, lang);
  const asked = view.pieces.map((piece) => titles.get(piece.id) ?? "");

  async function add(pieceId: string, file: File | undefined) {
    if (!file) return;
    setBusy(pieceId);
    setError("");
    try {
      const blob = await compressRequestPhoto(file);
      const dataUrl = await blobDataUrl(blob);
      await httpsCallable<Record<string, unknown>, unknown>(functions, "addPackageRequestPhotoByToken")(addPhotoPayload(token, pieceId, dataUrl));
      setPreviews((current) => ({ ...current, [pieceId]: URL.createObjectURL(blob) }));
      onAdded();
    } catch (err) {
      const message = err instanceof Error ? PHOTO_ERRORS[err.message] : undefined;
      if (message) setError(message);
      else {
        const failure = requestFailure(err);
        if (failure.reason === "request_closed") onAdded();
        setError(failure.message || REQUEST_ERROR_MESSAGES.request_not_found);
      }
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="pkr-photo-ask" role="region" aria-label="Photo asked for">
      {view.ask.source === "customer" ? (
        <>
          <p className="pkr-photo-ask-title"><Camera aria-hidden="true" size={18} /> <strong data-no-translate>{ownPhotoHeading(lang)}</strong></p>
          <p className="pkr-photo-ask-note" data-no-translate>{ownPhotoLine(request.business.name, lang)}</p>
        </>
      ) : (
        <p className="pkr-photo-ask-title"><Camera aria-hidden="true" size={18} /> <strong data-no-translate>{askedLine(request.business.name, asked, lang)}</strong></p>
      )}
      {view.ask.note && <p className="pkr-photo-ask-note" data-no-translate>{view.ask.note}</p>}
      {view.pieces.map((piece) => {
        const sent = Boolean(previews[piece.id]) || piece.photoCount > 0;
        return (
          <div className="pkr-photo-ask-row" key={piece.id}>
            <span className="pkr-photo-ask-name" data-no-translate>{titles.get(piece.id)}</span>
            {previews[piece.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="Your photo" className="pkr-photo-ask-thumb" height={56} src={previews[piece.id]} width={56} />
            )}
            {sent && <span className="pkr-photo-ask-sent"><CheckCircle2 aria-hidden="true" size={16} /> <span>Sent. The business will send your price.</span></span>}
            <label className={`secondary-button pkr-photo-ask-add${busy === piece.id ? " busy" : ""}`}>
              {busy === piece.id ? <RefreshCw aria-hidden="true" className="spin" size={16} /> : <Camera aria-hidden="true" size={16} />}
              <span>{sent ? "Add another photo" : "Add a photo"}</span>
              <input
                accept="image/*"
                disabled={busy !== ""}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void add(piece.id, file);
                }}
                type="file"
              />
            </label>
          </div>
        );
      })}
      {error && <p className="lst-form-error" role="alert">{error}</p>}
    </div>
  );
}
