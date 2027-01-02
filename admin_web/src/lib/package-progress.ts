/**
 * "Step 2 of 6": where the customer is on the request form.
 *
 * The total is fixed for the whole flow and never shrinks (customers saw "Step 1 of 6" and later
 * "Step 4 of 5", 12/2026). It depends only on how the form was opened: a business's own link has no
 * comparison (5 steps), the general form has one (6 steps). A step decided mid-flow to be skipped (no day
 * and time when the business arranges the handover, or the request goes to several businesses) keeps its
 * number: the next screen jumps past it, and the last screen is always "Step N of N".
 */
import type { Lang } from "./package-requests.ts";

export type ProgressStep = "where" | "items" | "handoff" | "how" | "compare" | "when" | "people";

export type ProgressPath = {
  /** The form was opened from one business's own link: no comparison. */
  viaBusiness: boolean;
  /** Company names are hidden (docs/HIDE_BUSINESS_NAMES.md): nothing to compare, and the day comes after a price. */
  namesHidden?: boolean;
  /** "Laawol gets my best price" is offered (docs/LAAWOL_HANDLES.md): its three screens are one step. */
  handled?: boolean;
};

export function progressPath(path: ProgressPath): ProgressStep[] {
  const how = path.handled && !path.viaBusiness ? (["how"] as const) : [];
  if (path.namesHidden && !path.viaBusiness) return ["where", "items", "handoff", ...how, "people"];
  return ["where", "items", "handoff", ...how, ...(path.viaBusiness ? [] : (["compare"] as const)), "when", "people"];
}

export type Progress = { index: number; total: number; fraction: number };

/** The position of a step (1-based) on its flow, or null for a screen that is not a step (the sent screen). */
export function progressOf(step: string, path: ProgressPath): Progress | null {
  const steps = progressPath(path);
  const at = steps.indexOf(step as ProgressStep);
  if (at < 0) return null;
  return { index: at + 1, total: steps.length, fraction: (at + 1) / steps.length };
}

/**
 * The progress of a screen, which may be part of a step: the pickup address ("Where do they pick it up?",
 * its own screen after "Collect from me", as in the app) is still the handoff step, with the bar half a step on.
 */
export function progressOfScreen(screen: string, path: ProgressPath): Progress | null {
  if (screen === "priority" || screen === "ready") {
    const how = progressOf("how", path);
    return how ? { ...how, fraction: (how.index + (screen === "priority" ? 1 : 2) / 3) / how.total } : null;
  }
  if (screen !== "pickup") return progressOf(screen, path);
  const handoff = progressOf("handoff", path);
  return handoff ? { ...handoff, fraction: (handoff.index + 0.5) / handoff.total } : null;
}

export function progressText(progress: Progress, lang: Lang): string {
  return lang === "fr" ? `Étape ${progress.index} sur ${progress.total}` : `Step ${progress.index} of ${progress.total}`;
}
