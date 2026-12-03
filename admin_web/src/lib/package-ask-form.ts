/**
 * The compare step's tick boxes and the ask payload (docs/ASK_BUSINESSES.md
 * §2, §5.2, §8.1), as pure rules: which businesses are ticked, what the
 * button says, what is sent, and what the "sent" screen reports.
 *
 * Pure: no Firebase, no React, no clock. Sentences built from data (names,
 * counts, dates) are produced here in both languages and rendered
 * `data-no-translate`; fixed strings live in the components and french-dom.ts.
 */

import {
  piecesFor,
  type CompareRow,
  type SendDraft,
  type SendPiece,
} from "./package-compare.ts";
import { e164, moneyText, type Lang } from "./package-requests.ts";

/** An ask is for 2 to 20 businesses (the server's MIN/MAX_BUSINESSES). */
export const ASK_MIN_BUSINESSES = 2;
export const ASK_MAX_BUSINESSES = 20;

/** Rows a customer may tick: every business that can take the goods (never one blocked by the address). */
export function selectableRows<R extends Pick<CompareRow, "blocked">>(rows: readonly R[]): R[] {
  return rows.filter((row) => !row.blocked);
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
 * The ids "Select all" ticks: every non-blocked, non-slow business. When every
 * business is slow it ticks them all (a button that does nothing is worse
 * than asking slow businesses).
 */
export function selectAllIds(rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[]): string[] {
  const open = selectableRows(rows);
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
): string[] {
  const open = new Set(selectableRows(rows).map((row) => row.businessId));
  const ids = ticks && ticks.key === rowsKey(rows) ? ticks.ids : selectAllIds(rows);
  return ids.filter((id) => open.has(id));
}

/** One more or one fewer tick. */
export function toggleTick(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
  businessId: string,
): Ticks {
  const current = effectiveTicks(rows, ticks);
  const ids = current.includes(businessId) ? current.filter((id) => id !== businessId) : [...current, businessId];
  return { key: rowsKey(rows), ids };
}

/** "Select all" is on when every business it would tick is ticked; clicking it again clears every tick. */
export function toggleAllTicks(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
): Ticks {
  const current = effectiveTicks(rows, ticks);
  const all = selectAllIds(rows);
  const everything = all.length > 0 && all.every((id) => current.includes(id));
  return { key: rowsKey(rows), ids: everything ? [] : all };
}

export function allTicked(
  rows: readonly Pick<CompareRow, "blocked" | "slow" | "businessId">[],
  ticks: Ticks | null,
): boolean {
  const current = effectiveTicks(rows, ticks);
  const all = selectAllIds(rows);
  return all.length > 0 && all.every((id) => current.includes(id));
}

/** The ticked rows, in the order they are shown. */
export function tickedRows<R extends Pick<CompareRow, "blocked" | "businessId">>(rows: readonly R[], ids: readonly string[]): R[] {
  const set = new Set(ids);
  return rows.filter((row) => !row.blocked && set.has(row.businessId));
}

/** "2 of 4 selected" / "2 sur 4 sélectionnées". */
export function selectedCountText(selected: number, total: number, lang: Lang): string {
  return lang === "fr" ? `${selected} sur ${total} sélectionnée${selected > 1 ? "s" : ""}` : `${selected} of ${total} selected`;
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
  if (n === total) {
    return {
      action: "ask",
      label: fr ? `Demander le prix aux ${n}` : `Ask all ${n} for their price`,
      helper: fr
        ? "Chaque entreprise choisie reçoit votre demande et vous envoie son prix. Vous choisissez celle que vous voulez."
        : "Each business you select gets your request and sends you its price. You pick the one you like.",
    };
  }
  return {
    action: "ask",
    label: fr ? `Demander le prix à ${n} entreprises` : `Ask ${n} businesses for their price`,
    helper: fr ? `Seules les ${n} entreprises choisies reçoivent votre demande.` : `Only the ${n} businesses you selected get your request.`,
  };
}

/** "Sent to 4 businesses". */
export function sentHeading(count: number, lang: Lang): string {
  return lang === "fr" ? `Envoyé à ${count} entreprises` : `Sent to ${count} businesses`;
}

/** The ask's send button: "Send to 4 businesses". */
export function askSendLabel(count: number, lang: Lang): string {
  return lang === "fr" ? `Envoyer à ${count} entreprises` : `Send to ${count} businesses`;
}

/** The people step's heading: "Ask 4 businesses". */
export function askHeading(count: number, lang: Lang): string {
  return lang === "fr" ? `Demander à ${count} entreprises` : `Ask ${count} businesses`;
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

export type AskPayload = {
  ask: true;
  businessIds: string[];
  destinationCountryId: string;
  handoff: string;
  shipMode: string;
  channel: "web";
  pickup?: { address: string };
  sender: { name: string; phoneE164: string };
  receiver: { name: string; phoneE164: string };
  piecesByBusiness: Record<string, SendPiece[]>;
  photoBusinessId: string;
  language: Lang;
  idempotencyKey: string;
};

/**
 * The `submitPackageRequest {ask: true}` payload (contract §5.2): the basket
 * as each ticked business's own pieces (the same `piecesFor` a single request
 * uses), the photos already in one business's folder, the address for a
 * pickup and no day or time (those come after the customer chooses).
 */
export function askPayload(
  draft: SendDraft,
  ticked: readonly Pick<CompareRow, "businessId" | "option">[],
  extra: { lang: Lang; idempotencyKey: string; photoBusinessId?: string },
): AskPayload {
  const businessIds = ticked.map((row) => row.businessId);
  const piecesByBusiness: Record<string, SendPiece[]> = {};
  for (const row of ticked) piecesByBusiness[row.businessId] = piecesFor(draft.lines, row.option, draft.shipMode);
  return {
    ask: true,
    businessIds,
    destinationCountryId: draft.countryId,
    handoff: draft.handoff,
    shipMode: draft.shipMode,
    channel: "web",
    ...(draft.handoff === "collect" ? { pickup: { address: draft.pickupAddress.trim() } } : {}),
    sender: { name: draft.senderName.trim(), phoneE164: e164(draft.senderPhone) },
    receiver: { name: draft.receiverName.trim(), phoneE164: e164(draft.receiverPhone) },
    piecesByBusiness,
    photoBusinessId: extra.photoBusinessId || businessIds[0] || "",
    language: extra.lang,
    idempotencyKey: extra.idempotencyKey,
  };
}

/** The server's answer to an ask (contract §5.2). */
export type AskSent = {
  success?: boolean;
  ask: true;
  askId: string;
  token: string;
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

/** The businesses that could not be asked, by name. */
export function skippedNames(ticked: readonly Pick<CompareRow, "businessId" | "businessName">[], sent: Pick<AskSent, "skipped">): string[] {
  const skipped = new Set(sent.skipped.map((row) => row.businessId));
  return ticked.filter((row) => skipped.has(row.businessId)).map((row) => row.businessName);
}

/** "2 of 4 have a price" and the lowest, for the sent screen. */
export function sentPricesText(sent: Pick<AskSent, "count" | "pricedCount" | "lowestCents">, lang: Lang): string {
  const fr = lang === "fr";
  if (sent.pricedCount <= 0) return fr ? "Aucun prix pour l’instant" : "No price yet";
  const base = fr ? `${sent.pricedCount} sur ${sent.count} ont un prix` : `${sent.pricedCount} of ${sent.count} have a price`;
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
