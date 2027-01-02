/**
 * The one-question screens of "Send a package" on the website, as the phone
 * app has them since 1.0.51 / 1.0.52 (my_flutter_app/lib/services/package_form_clarity.dart:
 * `RequestPage`, `itemsScreenProblems`, `requestStepOfPage`): what is sent, how it gets to
 * the company, then - only for a pickup - where they pick it up, on a screen of its own.
 *
 * The rule both share: every screen's Next stops on that screen's own mistakes, so Send
 * at the end never jumps back to an earlier screen for something that screen could have
 * caught. Send stays on the last screen for a name or a number, with a red line on top.
 *
 * Pure: no React, no Firebase.
 */

import { itemsProblems, type BasketLine, type ShipMode } from "./package-compare.ts";
import { singleBusinessCarProblem, singleBusinessPackagesProblem } from "./package-cars.ts";
import type { DraftStep } from "./package-draft-store.ts";
import { LAAWOL_WHATSAPP_DIGITS } from "./package-photo-ask.ts";
import { REQUEST_ERROR_STEP } from "./package-requests.ts";

/** The screens in the order a customer meets them. "pickup" is part of the handoff step ("Step 3 of 6"). */
export type RequestScreen = "where" | "items" | "handoff" | "pickup" | "how" | "priority" | "ready" | "compare" | "when" | "people";

export const REQUEST_SCREENS: readonly RequestScreen[] = ["where", "items", "handoff", "pickup", "how", "priority", "ready", "compare", "when", "people"];

/**
 * The refusals "What are you sending?" shows itself, whoever ships it (the app's
 * `itemsScreenReasons`). Next there stops on them. The website also stops on every other
 * refusal whose field lives on that screen (`REQUEST_ERROR_STEP` = "items").
 */
export const ITEMS_SCREEN_REASONS: ReadonlySet<string> = new Set([
  "pieces_required",
  "too_many_pieces",
  "piece_kind_invalid",
  "piece_description_required",
  "quantity_invalid",
  "category_invalid",
  "weight_invalid",
  "weight_kg_invalid",
  "box_size_invalid",
  "dims_invalid",
  "size_invalid",
  "too_many_photos",
  "car_invalid",
  "car_vin_invalid",
  "car_photo_required",
  "too_many_cars",
  "inside_invalid",
  "inside_empty",
  "inside_quantity_invalid",
  "inside_paid_required",
  "inside_paid_invalid",
  "inside_condition_required",
  "inside_condition_invalid",
  "inside_model_required",
  "inside_other_required",
]);

/** The reasons of `reasons` that keep the customer on the items screen (each once, in order). */
export function itemsScreenProblems(reasons: Iterable<string>): string[] {
  const out: string[] = [];
  for (const reason of reasons) {
    if ((ITEMS_SCREEN_REASONS.has(reason) || REQUEST_ERROR_STEP[reason] === "items") && !out.includes(reason)) out.push(reason);
  }
  return out;
}

/**
 * What Next on "What are you sending?" refuses: the basket's own mistakes (a box with no
 * size, an empty "something else", a car without its details, a phone with no price...),
 * and, when the one business is already known (its own link: there is no comparison to
 * catch it later), a car it does not take or other things beside cars it only ships.
 */
export function itemsStepProblems(input: {
  lines: readonly BasketLine[];
  mode: ShipMode;
  /** The only business the request can go to (its own link), or null when the customer still chooses. */
  soleOption?: { takesCars?: unknown; carsOnly?: unknown } | null;
}): string[] {
  const own = itemsProblems(input.lines, input.mode);
  const sole = input.soleOption ?? null;
  const business = sole ? [singleBusinessCarProblem(sole, input.lines), singleBusinessPackagesProblem(sole, input.lines)].filter(Boolean) : [];
  return itemsScreenProblems([...own, ...business]);
}

/**
 * Where a refused Send shows its problems. A name or a number is fixed on the last screen
 * itself: null, stay (the red line on top, the fields in red). Only what cannot be fixed
 * there goes back, to the earliest such screen; the earlier screens' Next catch those, so
 * in practice Send stays.
 */
export function sendStopScreen(problems: { items: readonly string[]; when: readonly string[] }): "items" | "when" | null {
  if (problems.items.length > 0) return "items";
  if (problems.when.length > 0) return "when";
  return null;
}

/**
 * The screen a refusal from the server belongs to: the earliest one among its reasons
 * that is not the last screen, or null to stay there. A pickup address refusal is on the
 * pickup screen once the customer chose to be collected.
 */
export function refusalScreen(reasons: readonly string[], handoff: string, stepOf: (reason: string) => string | undefined = (r) => REQUEST_ERROR_STEP[r]): RequestScreen | null {
  let earliest: RequestScreen | null = null;
  for (const reason of reasons) {
    const step = stepOf(reason);
    if (!step || step === "people" || !(REQUEST_SCREENS as readonly string[]).includes(step)) continue;
    const screen: RequestScreen = step === "handoff" && handoff === "collect" && reason !== "handoff_invalid" ? "pickup" : (step as RequestScreen);
    if (earliest === null || REQUEST_SCREENS.indexOf(screen) < REQUEST_SCREENS.indexOf(earliest)) earliest = screen;
  }
  return earliest;
}

/**
 * A picture tile's "− count +" on "What are you sending?" for a kind kept one line each (boxes, cars, weighed
 * goods, "something else"): more adds lines with `add`, fewer takes the last ones of that kind off.
 */
export function setKindCount(lines: readonly BasketLine[], isKind: (line: BasketLine) => boolean, next: number, add: (lines: BasketLine[]) => BasketLine[]): BasketLine[] {
  const target = Math.max(0, Math.floor(Number(next) || 0));
  let out = [...lines];
  let have = out.filter(isKind).length;
  // Never more than the server's piece limit of lines in one go (a bad number cannot loop for long).
  for (let guard = 0; have < target && guard < 100; guard += 1) {
    out = add(out);
    have += 1;
  }
  for (let at = out.length - 1; at >= 0 && have > target; at -= 1) {
    if (isKind(out[at])) {
      out.splice(at, 1);
      have -= 1;
    }
  }
  return out;
}

/** The screen of the hand-off answer: the pickup address for "Collect from me", else the photo buttons. */
export function handoffScreenFor(handoff: string): "handoff" | "pickup" {
  return handoff === "collect" ? "pickup" : "handoff";
}

/** The step a kept draft remembers for a screen (the pickup address is kept as the handoff step). */
export function draftStepOfScreen<S extends string>(screen: S): Exclude<S, "pickup" | "how" | "priority" | "ready"> | "handoff" {
  // "How do you want your price?" and its two follow-ups are asked again from the hand-off.
  const own = screen === "pickup" || screen === "how" || screen === "priority" || screen === "ready";
  return (own ? "handoff" : screen) as Exclude<S, "pickup" | "how" | "priority" | "ready"> | "handoff";
}

/** The screen a kept draft opens on: its handoff step with "Collect from me" opens the pickup address. */
export function screenOfDraftStep(step: DraftStep, handoff: string): RequestScreen {
  return step === "handoff" ? handoffScreenFor(handoff) : step;
}

/** What Listen reads: the question and its choices, as on the screen, in one breath each (a line of its own is a sentence). */
export function speechText(parts: readonly (string | null | undefined)[]): string {
  return parts
    .flatMap((part) => String(part ?? "").split(/\n+/))
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((part) => (/[.!?:…]$/.test(part) ? part : `${part}.`))
    .join(" ");
}

/** The speech voice language for the page's language. */
export function speechLang(lang: string): "fr-FR" | "en-US" {
  return lang === "fr" ? "fr-FR" : "en-US";
}

/**
 * How long a reading may take before the Listen button gives up waiting for the browser's
 * "ended" (some browsers never send it): about 0.6 s a word, never under 6 s.
 */
export function speechSafetyMs(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(6000, Math.round(words * 600) + 2000);
}

/** "Need help? Message us on WhatsApp": Laawol's own chat, the number only (no text, nothing about the visitor). */
export const REQUEST_HELP_WHATSAPP_URL = `https://wa.me/${LAAWOL_WHATSAPP_DIGITS}`;
