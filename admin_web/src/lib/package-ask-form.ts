/**
 * The compare step's tick boxes and the ask payload (docs/ASK_BUSINESSES.md
 * §2, §5.2, §8.1), as pure rules: which businesses are ticked, what the
 * button says, what is sent, and what the "sent" screen reports.
 *
 * Pure: no Firebase, no React, no clock. Sentences built from data (names,
 * counts, dates) are produced here in both languages and rendered
 * `data-no-translate`; fixed strings live in the components and french-dom.ts.
 */

import type { NeededBy } from "./arrive-by.ts";
import {
  neededByField,
  piecesFor,
  type CompareRow,
  type SendDraft,
  type SendPiece,
  type ShipMode,
} from "./package-compare.ts";
import { carsOffered } from "./package-cars.ts";
import { areaText, e164, moneyText, type Lang, type RequestOption } from "./package-requests.ts";

/** An ask is for 2 to 20 businesses (the server's MIN/MAX_BUSINESSES). */
export const ASK_MIN_BUSINESSES = 2;
export const ASK_MAX_BUSINESSES = 20;

/** Rows a customer may tick: every business that can take the goods (never one blocked by the address). */
export function selectableRows<R extends Pick<CompareRow, "blocked">>(rows: readonly R[]): R[] {
  return rows.filter((row) => !row.blocked);
}

/**
 * The one business that can take the request, when exactly one of the rows is
 * not blocked (others may be shown blocked): it is the answer, so Continue
 * works at once without a tap on its card. "" when there are none or several.
 * (With two or more open, the ask's own ticks decide.)
 */
export function soleBusinessId(rows: readonly Pick<CompareRow, "blocked" | "businessId">[]): string {
  const open = selectableRows(rows);
  return open.length === 1 ? open[0].businessId : "";
}

/**
 * Whether the compare step shows tick boxes: the gate is on, the page is not
 * a business's own link, and at least two businesses can take it. Otherwise
 * the step is today's radio list.
 */
export function askModeApplies(input: { askEnabled: boolean; viaBusiness: boolean; rows: readonly Pick<CompareRow, "blocked">[] }): boolean {
  return input.askEnabled === true && !input.viaBusiness && selectableRows(input.rows).length >= ASK_MIN_BUSINESSES;
}

/**
 * The ids "Select all" ticks: every non-blocked, non-slow business (on screen). When every
 * business is slow it ticks them all (a button that does nothing is worse
 * than asking slow businesses).
 */
export function selectAllIds(rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[], scope: readonly string[] | null = null): string[] {
  // `scope`: the ids on screen (a long list shows its first rows until "Show more"); "Select all" never ticks what is out of sight.
  const inScope = scope ? new Set(scope) : null;
  const open = selectableRows(rows).filter((row) => !inScope || inScope.has(row.businessId));
  const quick = open.filter((row) => !row.slow);
  return (quick.length > 0 ? quick : open).map((row) => row.businessId);
}

/** A stable key of the businesses on offer: the ticks start over when the list changes. */
export function rowsKey(rows: readonly Pick<CompareRow, "businessId">[]): string {
  return rows.map((row) => row.businessId).sort().join("|");
}

export type Ticks = { key: string; ids: string[] };

/** The ticks that count: the customer's own while the list is the same one, else the "Select all" default. */
export function effectiveTicks(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
  scope: readonly string[] | null = null,
): string[] {
  const open = new Set(selectableRows(rows).map((row) => row.businessId));
  const ids = ticks && ticks.key === rowsKey(rows) ? ticks.ids : selectAllIds(rows, scope);
  return ids.filter((id) => open.has(id));
}

/** One more or one fewer tick. */
export function toggleTick(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
  businessId: string,
  scope: readonly string[] | null = null,
): Ticks {
  const current = effectiveTicks(rows, ticks, scope);
  const ids = current.includes(businessId) ? current.filter((id) => id !== businessId) : [...current, businessId];
  return { key: rowsKey(rows), ids };
}

/** "Select all" is on when every business it would tick is ticked; clicking it again clears every tick. */
export function toggleAllTicks(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
  scope: readonly string[] | null = null,
): Ticks {
  const current = effectiveTicks(rows, ticks, scope);
  const all = selectAllIds(rows, scope);
  const everything = all.length > 0 && all.every((id) => current.includes(id));
  return { key: rowsKey(rows), ids: everything ? [] : all };
}

export function allTicked(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
  scope: readonly string[] | null = null,
): boolean {
  const current = effectiveTicks(rows, ticks, scope);
  const all = selectAllIds(rows, scope);
  return all.length > 0 && all.every((id) => current.includes(id));
}

/** The ticked rows, in the order they are shown. */
export function tickedRows<R extends Pick<CompareRow, "blocked" | "businessId">>(rows: readonly R[], ids: readonly string[]): R[] {
  const set = new Set(ids);
  return rows.filter((row) => !row.blocked && set.has(row.businessId));
}

/** "All selected" / "Toutes sélectionnées": a state line with no number (nobody learns how many businesses there are). */
export function allSelectedText(lang: Lang): string {
  return lang === "fr" ? "Toutes sélectionnées" : "All selected";
}

/** "Answers 80% of asks" / "Répond à 80 % des demandes", "" without history. */
export function answerRateText(rate: number | null, lang: Lang): string {
  if (rate === null || !Number.isFinite(rate)) return "";
  const pct = Math.round(Math.max(0, Math.min(1, rate)) * 100);
  return lang === "fr" ? `${pct} % de réponses` : `${pct}% answered`;
}

export type CompareAction = "none" | "single" | "ask";

export type CompareButton = {
  /** What the button does: nothing yet, today's single flow, or the ask flow. */
  action: CompareAction;
  label: string;
  helper: string;
};

/**
 * The button and the line above it (contract §8.1). `rows` are the ticked
 * rows; `total` the number of businesses that can be ticked.
 */
export function compareButton(ticked: readonly Pick<CompareRow, "businessName" | "allPriced" | "totalCents" | "pricedCents" | "piecesToQuote" | "pickupToQuote" | "weighsAtCounter">[], total: number, lang: Lang): CompareButton {
  const fr = lang === "fr";
  const n = ticked.length;
  if (n === 0) {
    return {
      action: "none",
      label: fr ? "Choisissez d’abord une entreprise" : "Select a business first",
      helper: fr ? "Cochez les entreprises dont vous voulez le prix, ou tout sélectionner." : "Tick the businesses you want a price from, or select all.",
    };
  }
  if (n === 1) {
    const only = ticked[0];
    if (only.allPriced && only.totalCents !== null) {
      const price = moneyText(only.totalCents, lang);
      return {
        action: "single",
        label: fr ? `Continuer avec ${only.businessName}` : `Continue with ${only.businessName}`,
        helper: fr ? `${only.businessName} a déjà un prix : ${price}. Vous pouvez réserver maintenant.` : `${only.businessName} already has a price for this: ${price}. You can book it now.`,
      };
    }
    return {
      action: "single",
      label: fr ? `Demander son prix à ${only.businessName}` : `Ask ${only.businessName} for its price`,
      helper: fr ? `Seule ${only.businessName} reçoit votre demande.` : `Only ${only.businessName} gets your request.`,
    };
  }
  // No number of businesses anywhere in these words (owner, 2026-12-15).
  if (n === total) {
    return {
      action: "ask",
      label: fr ? "Demander leur prix à ces entreprises" : "Ask these businesses for their price",
      helper: fr
        ? "Chaque entreprise choisie reçoit votre demande et vous envoie son prix. Vous choisissez celle que vous voulez."
        : "Each business you select gets your request and sends you its price. You pick the one you like.",
    };
  }
  return {
    action: "ask",
    label: fr ? "Demander leur prix aux entreprises choisies" : "Ask the selected businesses for their price",
    helper: fr ? "Seules les entreprises choisies reçoivent votre demande." : "Only the businesses you selected get your request.",
  };
}

/** The sent screen's heading: "Request sent" (never "Sent to 4 businesses"). */
export function sentHeading(lang: Lang): string {
  return lang === "fr" ? "Demande envoyée" : "Request sent";
}

/** The ask's send button: "Send my request". */
export function askSendLabel(lang: Lang): string {
  return lang === "fr" ? "Envoyer ma demande" : "Send my request";
}

/** The people step's heading: "Ask these businesses". */
export function askHeading(lang: Lang): string {
  return lang === "fr" ? "Demander à ces entreprises" : "Ask these businesses";
}

/** "Company A, B and C": the names, with the last one after "and". */
export function namesText(names: readonly string[], lang: Lang): string {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] ?? "";
  const joiner = lang === "fr" ? " et " : " and ";
  return `${list.slice(0, -1).join(", ")}${joiner}${list[list.length - 1]}`;
}

// ---------------------------------------------------------------------------
// What is sent.
// ---------------------------------------------------------------------------

type AskCommon = {
  ask: true;
  destinationCountryId: string;
  handoff: string;
  shipMode: string;
  channel: "web";
  pickup?: { address: string };
  sender: { name: string; phoneE164: string };
  receiver: { name: string; phoneE164: string };
  photoLater?: true;
  neededBy?: NeededBy;
  language: Lang;
  idempotencyKey: string;
};

export type AskPayload = AskCommon & {
  businessIds: string[];
  piecesByBusiness: Record<string, SendPiece[]>;
  photoBusinessId: string;
};

export type AskAllPayload = AskCommon & { askAll: true; pieces: SendPiece[]; photoBusinessId: string };

/**
 * The `submitPackageRequest {ask: true}` payload (contract §5.2): the basket
 * as each ticked business's own pieces (the same `piecesFor` a single request
 * uses), the photos already in one business's folder, the address for a
 * pickup and no day or time (those come after the customer chooses).
 */
export function askPayload(
  draft: SendDraft,
  ticked: readonly Pick<CompareRow, "businessId" | "option">[],
  extra: { lang: Lang; idempotencyKey: string; photoBusinessId?: string; photoLater?: boolean },
): AskPayload {
  const businessIds = ticked.map((row) => row.businessId);
  const piecesByBusiness: Record<string, SendPiece[]> = {};
  for (const row of ticked) piecesByBusiness[row.businessId] = piecesFor(draft.lines, row.option, draft.shipMode);
  return {
    ...askCommon(draft, extra),
    businessIds,
    piecesByBusiness,
    photoBusinessId: extra.photoBusinessId || businessIds[0] || "",
  };
}

/** What every ask says, whoever it goes to. */
function askCommon(draft: SendDraft, extra: { lang: Lang; idempotencyKey: string; photoLater?: boolean }): AskCommon {
  return {
    ask: true,
    destinationCountryId: draft.countryId,
    handoff: draft.handoff,
    shipMode: draft.shipMode,
    channel: "web",
    ...(draft.handoff === "collect" ? { pickup: { address: draft.pickupAddress.trim() } } : {}),
    sender: { name: draft.senderName.trim(), phoneE164: e164(draft.senderPhone) },
    receiver: { name: draft.receiverName.trim(), phoneE164: e164(draft.receiverPhone) },
    ...(extra.photoLater ? { photoLater: true as const } : {}),
    ...neededByField(draft.neededBy),
    language: extra.lang,
    idempotencyKey: extra.idempotencyKey,
  };
}

/**
 * The ask when company names are hidden (docs/HIDE_BUSINESS_NAMES.md): one basket and no company, because the
 * server chooses who is asked. `options` are the rows of the chosen country and mode, which name nobody.
 */
export function askAllPayload(
  draft: SendDraft,
  options: readonly RequestOption[],
  extra: { lang: Lang; idempotencyKey: string; photoLater?: boolean },
): AskAllPayload {
  const any = anyCompany(options, draft.shipMode);
  return {
    ...askCommon(draft, extra),
    askAll: true,
    pieces: any ? piecesFor(draft.lines, any, draft.shipMode) : [],
    photoBusinessId: ASK_ALL_PHOTOS,
  };
}

/** The folder of an ask-all's photos: the server copies them to the companies it asks. */
export const ASK_ALL_PHOTOS = "all";

/** The nameless rows of one country and mode read as one: everything some company there takes. Null without any. */
export function anyCompany(options: readonly RequestOption[], mode: ShipMode): RequestOption | null {
  if (options.length === 0) return null;
  const base = options.find((option) => option.carsOnly !== true) ?? options[0];
  const routes = options.map((option) => option.routes?.[mode]).filter((route) => route !== null && route !== undefined);
  const items = new Map(routes.flatMap((route) => route.items).map((item) => [item.id, item]));
  const route = { items: [...items.values()], perLbCents: {}, boxPricesCents: {}, weightCategories: [...new Set(routes.flatMap((r) => r.weightCategories ?? []))] };
  return {
    ...base,
    takesCars: carsOffered(options, mode),
    carsOnly: options.every((option) => option.carsOnly === true),
    routes: { sea: mode === "sea" ? route : null, air: mode === "air" ? route : null },
  };
}

/** The last step's words when company names are hidden: who gets it, and when the customer learns their name. */
export function askAllText(lang: Lang): string {
  return lang === "fr"
    ? "Laawol envoie votre demande à des entreprises d’envoi approuvées. Elles répondent avec un prix. Vous voyez leur nom avec leur prix."
    : "Laawol sends your request to approved shipping companies. They answer with a price. You see their name with their price.";
}

/** The last step's heading when company names are hidden. */
export function askAllHeading(lang: Lang): string {
  return lang === "fr" ? "Recevez vos prix" : "Get your prices";
}

/** The server's answer to an ask (contract §5.2). */
export type AskSent = {
  success?: boolean;
  ask: true;
  askId: string;
  token: string;
  /** The server chose who to ask and does not say whom or how many: `count` is 0, `skipped` empty. */
  namesHidden?: boolean;
  count: number;
  pricedCount: number;
  lowestCents: number | null;
  answerByMs: number;
  endsAtMs: number;
  skipped: { businessId: string; reason: string }[];
  replayed?: boolean;
};

/** Reads an ask answer; null when it is not one (a single request answers differently). */
export function readAskSent(value: unknown): AskSent | null {
  const v = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const token = typeof v.token === "string" ? v.token : "";
  if (v.ask !== true || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const number = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  return {
    ask: true,
    askId: typeof v.askId === "string" ? v.askId : "",
    token,
    ...(v.namesHidden === true ? { namesHidden: true } : {}),
    count: number(v.count),
    pricedCount: number(v.pricedCount),
    lowestCents: Number.isInteger(v.lowestCents) ? (v.lowestCents as number) : null,
    answerByMs: number(v.answerByMs),
    endsAtMs: number(v.endsAtMs),
    skipped: Array.isArray(v.skipped)
      ? v.skipped
          .map((row) => ({ businessId: String((row as { businessId?: unknown })?.businessId ?? ""), reason: String((row as { reason?: unknown })?.reason ?? "") }))
          .filter((row) => row.businessId)
      : [],
    replayed: v.replayed === true,
  };
}

/** The businesses that were asked (those not skipped), by name, in the order they were ticked. */
export function askedNames(ticked: readonly Pick<CompareRow, "businessId" | "businessName">[], sent: Pick<AskSent, "skipped">): string[] {
  const skipped = new Set(sent.skipped.map((row) => row.businessId));
  return ticked.filter((row) => !skipped.has(row.businessId)).map((row) => row.businessName);
}

/** The businesses that were asked, each with where it is ("Bronx, NY", "" when unknown). */
export function askedPlaces(
  ticked: readonly (Pick<CompareRow, "businessId" | "businessName"> & { option?: { area?: { city?: unknown; state?: unknown } | null } })[],
  sent: Pick<AskSent, "skipped">,
): { name: string; area: string }[] {
  const skipped = new Set(sent.skipped.map((row) => row.businessId));
  return ticked.filter((row) => !skipped.has(row.businessId)).map((row) => ({ name: row.businessName, area: areaText(row.option) }));
}

/** The businesses that could not be asked, by name. */
export function skippedNames(ticked: readonly Pick<CompareRow, "businessId" | "businessName">[], sent: Pick<AskSent, "skipped">): string[] {
  const skipped = new Set(sent.skipped.map((row) => row.businessId));
  return ticked.filter((row) => skipped.has(row.businessId)).map((row) => row.businessName);
}

/** "2 have a price" and the lowest, for the sent screen (never "2 of 4"); with company names hidden, no number of them. */
export function sentPricesText(sent: Pick<AskSent, "pricedCount" | "lowestCents" | "namesHidden">, lang: Lang): string {
  const fr = lang === "fr";
  if (sent.namesHidden && sent.pricedCount > 0) {
    const ready = fr ? "Un premier prix est arrivé" : "A first price is in";
    return sent.lowestCents === null ? ready : `${ready}${fr ? " : " : ": "}${moneyText(sent.lowestCents, lang)}`;
  }
  if (sent.pricedCount <= 0) return fr ? "Aucun prix pour l’instant" : "No price yet";
  const base = fr
    ? `${sent.pricedCount} ${sent.pricedCount > 1 ? "ont" : "a"} un prix`
    : `${sent.pricedCount} ${sent.pricedCount > 1 ? "have" : "has"} a price`;
  return sent.lowestCents === null ? base : `${base} · ${fr ? "le plus bas" : "lowest"} ${moneyText(sent.lowestCents, lang)}`;
}

/** The page the refusal belongs to: the compare step (the list changed) or the people step. */
export const ASK_ERROR_STEP: Record<string, "compare" | "people"> = {
  ask_unavailable: "compare",
  ask_too_few: "compare",
  ask_too_many: "compare",
  ask_open: "people",
};

/** Where a failed ask send returns the customer (a refusal of a `when` field has no step in an ask). */
export function askErrorStep(reasons: readonly string[], fieldStep: (reason: string) => string | undefined): string | undefined {
  for (const reason of reasons) {
    const own = ASK_ERROR_STEP[reason];
    if (own) return own;
    const field = fieldStep(reason);
    if (field) return field === "when" ? "people" : field;
  }
  return undefined;
}
