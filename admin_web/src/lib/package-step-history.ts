/**
 * The browser's Back button on the request form. The form is one page whose
 * address never changes, so Back used to leave the site. Each forward step
 * now adds one history entry carrying a `pkr` marker ({ i, step }; never any
 * personal data, and the address and its query string stay as they are), and
 * Back / popstate moves to the step in that entry exactly like the in-page
 * Back (the answers live in the form's state, so they are kept).
 *
 * This file is the pure part: a small trail of steps and what to do when the
 * form moves to a step or the browser moves to an entry.
 */

export type StepHistory = { steps: string[]; pos: number };

export type StepMove = { action: "none" | "push" | "replace" | "back"; history: StepHistory };

/** What an entry's state carries. */
export type StepMarker = { i: number; step: string };

export function startHistory(step: string): StepHistory {
  return { steps: [step], pos: 0 };
}

/**
 * The form is now on `to`.
 * - already there: nothing (also what a popstate-driven change looks like);
 * - "sent": the entry is replaced (Back from "sent" must not reopen a form that was just sent);
 * - the step just before this one in the trail: "back" - the caller calls history.back(), and the
 *   popstate that follows moves the trail (so Back, in-page or the phone's, is one path);
 * - anything else: "push" a new entry, dropping the entries ahead (as the browser does).
 */
export function moveToStep(h: StepHistory, to: string): StepMove {
  if (h.steps[h.pos] === to) return { action: "none", history: h };
  if (to === "sent") {
    const steps = h.steps.slice(0, h.pos);
    steps.push(to);
    return { action: "replace", history: { steps, pos: h.pos } };
  }
  if (h.pos > 0 && h.steps[h.pos - 1] === to) return { action: "back", history: h };
  const steps = h.steps.slice(0, h.pos + 1);
  steps.push(to);
  return { action: "push", history: { steps, pos: h.pos + 1 } };
}

/** The marker stored in an entry's state for the step at `pos`. */
export function markerFor(h: StepHistory): StepMarker {
  return { i: h.pos, step: h.steps[h.pos] };
}

/** Reads a marker back out of `history.state` (null when the entry has none or it is malformed). */
export function markerOf(state: unknown, validSteps: readonly string[]): StepMarker | null {
  const raw = state && typeof state === "object" ? (state as { pkr?: unknown }).pkr : null;
  if (!raw || typeof raw !== "object") return null;
  const { i, step } = raw as { i?: unknown; step?: unknown };
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || typeof step !== "string" || !validSteps.includes(step)) return null;
  return { i, step };
}

/**
 * The browser moved to an entry. A marker: the trail follows it and the form goes to that entry's step
 * (`step`). No marker: not ours, so nothing changes (the browser leaves the page on its own when there
 * is no earlier entry).
 */
export function popToEntry(h: StepHistory, marker: StepMarker | null): { history: StepHistory; step: string | null } {
  if (!marker) return { history: h, step: null };
  const steps = h.steps.slice();
  steps[marker.i] = marker.step;
  return { history: { steps, pos: marker.i }, step: marker.step };
}
