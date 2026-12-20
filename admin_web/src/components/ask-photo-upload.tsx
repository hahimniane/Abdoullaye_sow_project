"use client";

import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Camera, CheckCircle2, RefreshCw } from "lucide-react";

import { functions } from "@/lib/firebase";
import { questionPhotoPayload } from "@/lib/package-ask";
import { base64Of } from "@/lib/package-photo-ask";
import { askPhotoCopy } from "@/lib/package-photo-reminder";
import { requestFailure, type Lang } from "@/lib/package-requests";
import { compressRequestPhoto } from "@/lib/request-photo";

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("image-unreadable"));
    reader.readAsDataURL(blob);
  });
}

/**
 * The photo upload of an ask to several businesses, on the ask's sent screen and its /a/ page. The customer
 * adds the photo once; the server files it on the open request and hands it to every business of the ask.
 */
export function AskPhotoUpload({ askToken, lang, onAdded, target }: {
  askToken: string;
  lang: Lang;
  onAdded?: () => void;
  /** The item a business asked a photo of (docs/REQUEST_FIXES.md §1): the photo lands on that item. */
  target?: { requestId: string; pieceId: string };
}) {
  const copy = askPhotoCopy(lang);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const [error, setError] = useState("");

  async function add(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const blob = await compressRequestPhoto(file);
      const dataUrl = await blobDataUrl(blob);
      const image = base64Of(dataUrl);
      const payload = target ? questionPhotoPayload(askToken, target.requestId, target.pieceId, image) : { askToken, imageBase64: image };
      await httpsCallable<Record<string, unknown>, unknown>(functions, "addPackageRequestPhotoByToken")(payload);
      setAdded((n) => n + 1);
      onAdded?.();
    } catch (err) {
      const failure = requestFailure(err);
      setError(failure.reason === "photo_not_asked" ? copy.nothingMore : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pkr-photo-ask" data-no-translate>
      {added > 0 && <p className="pkr-photo-ask-sent"><CheckCircle2 aria-hidden="true" size={16} /> <span>{copy.sent}</span></p>}
      <label className={`secondary-button pkr-photo-ask-add${busy ? " busy" : ""}`}>
        {busy ? <RefreshCw aria-hidden="true" className="spin" size={16} /> : <Camera aria-hidden="true" size={16} />}
        <span>{added > 0 ? copy.another : copy.add}</span>
        <input
          accept="image/*"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void add(file);
          }}
          type="file"
        />
      </label>
      {error && <p className="lst-form-error" role="alert">{error}</p>}
    </div>
  );
}
