/**
 * "Step 2 of 6": where the customer is on the request form, counted on the path this request really takes.
 * A step the request skips (no comparison on a business's own link, no day and time when the business
 * arranges the handover or the request goes to several businesses) is not counted.
 */
import type { Lang } from "./package-requests.ts";

export type ProgressStep = "where" | "items" | "handoff" | "compare" | "when" | "people";

export type ProgressPath = {
  /** The form was opened from one business's own link: no comparison. */
  viaBusiness: boolean;
  /** The business arranges the handover itself, or the request is asked of several: no day and time. */
  skipsWhen: boolean;
};

export function progressPath(path: ProgressPath): ProgressStep[] {
  return ["where", "items", "handoff", ...(path.viaBusiness ? [] : (["compare"] as const)), ...(path.skipsWhen ? [] : (["when"] as const)), "people"];
}

export type Progress = { index: number; total: number; fraction: number };

/** The position of a step (1-based) on its path, or null for a step that is not on it (the sent screen). */
export function progressOf(step: string, path: ProgressPath): Progress | null {
  const steps = progressPath(path);
  const at = steps.indexOf(step as ProgressStep);
  if (at < 0) return null;
  return { index: at + 1, total: steps.length, fraction: (at + 1) / steps.length };
}

export function progressText(progress: Progress, lang: Lang): string {
  return lang === "fr" ? `Étape ${progress.index} sur ${progress.total}` : `Step ${progress.index} of ${progress.total}`;
}
