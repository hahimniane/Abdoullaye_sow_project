"use client";

import { useCallback, useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Camera, MessageCircle } from "lucide-react";

import { AskPhotoUpload } from "@/components/ask-photo-upload";
import { PhotoAskBlock } from "@/components/photo-ask-block";
import { functions } from "@/lib/firebase";
import { photoWhatsAppLink, publicPhotoAskOf } from "@/lib/package-photo-ask";
import { photoLaterCopy } from "@/lib/package-photo-reminder";
import type { Lang, PublicRequest } from "@/lib/package-requests";
import { TO_US_DIRECTIONS } from "@/lib/to-us-route";

/** A page that cannot load must still answer: the link takes over after this long. */
const LOAD_TIMEOUT_MS = 8_000;

/**
 * "Add the photo when you have it" on the sent screen, after "Send now, add
 * the photo later". A single request has its token: the same upload control
 * as the /e/ page (PhotoAskBlock), else a link to that page. An ask has no
 * request token to show (each business has its own), so it offers WhatsApp,
 * whose reply the server hands to every business of the ask. Both get the
 * "Send the photo on WhatsApp" button (Laawol's number, the request's code).
 */
export function PhotoLaterBlock({ token, code, lang, askToken, handled = false }: { token: string | null; code: string; lang: Lang; askToken?: string; handled?: boolean }) {
  const copy = photoLaterCopy(lang);
  const [request, setRequest] = useState<PublicRequest | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const timer = setTimeout(() => setFailed(true), LOAD_TIMEOUT_MS);
    try {
      const response = await httpsCallable<Record<string, unknown>, { request: PublicRequest }>(functions, "getPackageRequestByToken")({ token, directions: [...TO_US_DIRECTIONS] });
      setRequest(response.data.request);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      clearTimeout(timer);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const link = photoWhatsAppLink(code, lang);
  const upload = request && token && publicPhotoAskOf(request) ? <PhotoAskBlock lang={lang} onAdded={() => void load()} request={request} token={token} /> : null;
  return (
    <section aria-labelledby="pkr-photo-later-title" className="pkr-photo-later" role="region">
      <h3 data-no-translate id="pkr-photo-later-title"><Camera aria-hidden="true" size={18} /> {copy.heading}</h3>
      {upload}
      {!token && askToken && <AskPhotoUpload askToken={askToken} lang={lang} />}
      {token && !upload && (failed || (request && !publicPhotoAskOf(request))) && (
        <a className="text-button" data-no-translate href={`/e/${token}`}>{copy.requestPage}</a>
      )}
      {link && (
        <a className="secondary-button" data-no-translate href={link} rel="noopener noreferrer" target="_blank">
          <MessageCircle aria-hidden="true" size={16} /> {copy.whatsapp}
        </a>
      )}
      {/* "Laawol gets my best price": the customer is not told who the photo reaches. */}
      {!token && !handled && <small className="pkr-hint" data-no-translate>{copy.askHint}</small>}
    </section>
  );
}
