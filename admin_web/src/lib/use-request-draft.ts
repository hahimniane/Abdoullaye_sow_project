"use client";

// Wires a form to the draft saver (lib/request-draft.ts): saves as the screen and the boxes change, when the page
// is hidden, and when the form goes away. Errors are swallowed: the customer never sees or waits for a save.

import { useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";

import { functions } from "@/lib/firebase";
import { createDraftSaver, SAVE_DRAFT_CALLABLE, type DraftFields, type DraftForm, type DraftSaveRequest, type DraftSaver } from "@/lib/request-draft";
import { ensureRequestSession } from "@/lib/request-photo";

async function sendDraft(request: DraftSaveRequest) {
  await ensureRequestSession();
  await httpsCallable<DraftSaveRequest, unknown>(functions, SAVE_DRAFT_CALLABLE, { timeout: 15_000 })(request);
}

export function useRequestDraft({ form, lang, firstStep, step, fields }: {
  form: DraftForm;
  lang: "en" | "fr";
  firstStep: string;
  /** "sent" is never saved. */
  step: string;
  fields: DraftFields;
}): DraftSaver {
  const [saver] = useState(() => createDraftSaver({ form, lang, firstStep, send: sendDraft }));
  const latest = useRef(fields);
  latest.current = fields;
  const serialized = JSON.stringify(fields);
  useEffect(() => {
    if (step !== "sent") saver.update(step, latest.current);
  }, [saver, step, serialized]);
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") saver.flush();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      saver.flush();
    };
  }, [saver]);
  return saver;
}
