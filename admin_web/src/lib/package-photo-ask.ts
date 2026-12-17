/**
 * "Ask for a photo" (docs/PACKAGE_REQUESTS.md, "Ask for a photo"), the pure
 * side: what the business console and the customer's /e/ page show about it.
 * No Firebase here, so it is unit-tested on its own.
 *
 * The request keeps its status. `photoAsk` on the request is the only trace:
 * {askedAtMs, askedByUid, askedByName, note, pieceIds, count, doneAtMs}.
 * "Waiting for photo" = asked, not answered, still waiting for the price.
 */

import { pieceKindLabel, type Lang, type RequestPieceKind } from "./package-requests.ts";
import { BOX_LABELS } from "./package-price-list.ts";

export const PHOTO_ASK_NOTE_MAX = 200;
export const PHOTO_ASK_COOLDOWN_MS = 30 * 60 * 1000;
/** The customer link base: the same page the estimate button opens. */
export const CUSTOMER_REQUEST_BASE = "https://customer.laawoldigital.com/e/";

type Row = Record<string, unknown>;

function asRow(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

function text(value: unknown, max = 200): string {
  return String(value ?? "").trim().slice(0, max);
}

export type PhotoAsk = {
  askedAtMs: number;
  askedByName: string;
  note: string;
  pieceIds: string[];
  count: number;
  doneAtMs: number | null;
  /** "customer": the customer sent without a photo and said they will add it; anything else is the business asking. */
  source: PhotoAskSource;
};

export type PhotoAskSource = "customer" | "business";

/** The ask stored on a request document (the business's own read), or null. */
export function photoAskOf(row: unknown): PhotoAsk | null {
  const ask = asRow(asRow(row).photoAsk);
  if (!Number(ask.askedAtMs)) return null;
  return {
    askedAtMs: Number(ask.askedAtMs),
    askedByName: text(ask.askedByName, 120),
    note: text(ask.note, PHOTO_ASK_NOTE_MAX),
    pieceIds: Array.isArray(ask.pieceIds) ? ask.pieceIds.map((id) => text(id, 10)).filter(Boolean) : [],
    count: Number(ask.count) || 1,
    doneAtMs: Number(ask.doneAtMs) || null,
    source: ask.source === "customer" ? "customer" : "business",
  };
}

/** Sent without a photo, the customer said it is coming: the request is already with the business ("Photo coming"). */
export function photoComing(row: unknown): boolean {
  return waitingForPhoto(row) && photoAskOf(row)?.source === "customer";
}

/** Asked, not answered, and still waiting for the price. Never stored. */
export function waitingForPhoto(row: unknown): boolean {
  const ask = photoAskOf(row);
  return Boolean(ask && !ask.doneAtMs && text(asRow(row).status, 40) === "new");
}

/**
 * The business asked for a photo and it has not come: the request waits on the customer, not on the business
 * (owner 2026-12-16). The customer's own "photo later" is not that: nothing holds the business back.
 */
export function businessWaitsForPhoto(row: unknown): boolean {
  return waitingForPhoto(row) && photoAskOf(row)?.source !== "customer";
}

/** When the photo the business asked for came in (0: never asked, or not here yet): its wait starts again then. */
export function askedPhotoCameMs(row: unknown): number {
  const ask = photoAskOf(row);
  return ask && ask.source !== "customer" ? ask.doneAtMs ?? 0 : 0;
}

type PieceLike = { id: string; kind: RequestPieceKind; description: string; photoPaths?: string[] };

/** A stored box-size name ("Large box" / "Grande boîte") in the reader's language; anything else as typed. */
export function localizedDescription(description: string, lang: Lang): string {
  const typed = description.trim();
  const size = Object.values(BOX_LABELS).find((label) => label.en === typed || label.fr === typed);
  return size ? size[lang] : typed;
}

/** What to call a piece: its description, else its kind; numbered when two share a name. */
export function pieceTitles(pieces: readonly { id: string; kind: RequestPieceKind; description: string }[], lang: Lang): Map<string, string> {
  const base = pieces.map((piece) => localizedDescription(piece.description, lang) || pieceKindLabel(piece.kind, lang));
  const titles = new Map<string, string>();
  pieces.forEach((piece, index) => {
    const same = base.filter((title) => title === base[index]).length;
    const nth = base.slice(0, index + 1).filter((title) => title === base[index]).length;
    titles.set(piece.id, same > 1 ? `${base[index]} ${nth}` : base[index]);
  });
  return titles;
}

/** The pieces of a request that have no photo, with their titles. */
export function piecesLackingPhoto(pieces: readonly PieceLike[], lang: Lang): { id: string; title: string }[] {
  const titles = pieceTitles(pieces, lang);
  return pieces.filter((piece) => !(piece.photoPaths && piece.photoPaths.length > 0)).map((piece) => ({ id: piece.id, title: titles.get(piece.id) ?? "" }));
}

/** Milliseconds before the business may ask again (0 = now). The server enforces the same 30 minutes. */
export function photoAskWaitMs(row: unknown, nowMs: number): number {
  const ask = photoAskOf(row);
  // The customer's own "photo later" never holds the business back (the server agrees).
  if (!ask || ask.source === "customer") return 0;
  return Math.max(0, ask.askedAtMs + PHOTO_ASK_COOLDOWN_MS - nowMs);
}

/** "Dec 15, 2026, 3:05 PM" (month first, 12-hour); French as the rest of the console: "15 déc. 2026, 15:05". */
export function askedAtText(ms: number, zone?: string, lang: Lang = "en"): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
    ...(lang === "fr" ? {} : { hour12: true }),
    ...(zone ? { timeZone: zone } : {}),
  }).format(new Date(ms));
}

/** "Asked Dec 15, 2026, 3:05 PM" / "Demandée le 15 déc. 2026, 15:05". */
export function askedAtLabel(ms: number, lang: Lang, zone?: string): string {
  return `${lang === "fr" ? "Demandée le" : "Asked"} ${askedAtText(ms, zone, lang)}`;
}

export function customerRequestLink(token: string): string {
  return `${CUSTOMER_REQUEST_BASE}${encodeURIComponent(text(token, 80))}`;
}

/** The message the business can send itself when WhatsApp could not (no approved template yet). */
export function photoAskMessageText(args: { name: string; business: string; titles: string[]; note: string; link: string; lang: Lang }): string {
  const what = args.titles.length > 0 ? args.titles.join(", ") : args.lang === "fr" ? "votre colis" : "your package";
  const typed = args.note.trim();
  // The note is a sentence of its own: close it, so it never runs into "Add it here".
  const note = typed ? ` ${/[.!?…]$/.test(typed) ? typed : `${typed}.`}` : "";
  if (args.lang === "fr") {
    return `Bonjour ${args.name}, ${args.business} a besoin d'une photo de ${what} pour préparer votre devis.${note} Ajoutez-la ici : ${args.link}`;
  }
  return `Hi ${args.name}, ${args.business} needs a photo of ${what} to prepare your estimate.${note} Add it here: ${args.link}`;
}

/** wa.me link that opens WhatsApp to the customer's number with the message filled in. */
export function waMeLink(phoneE164: string, message: string): string {
  const digits = String(phoneE164 ?? "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** The body of `askPackageRequestPhoto`. */
export function askPhotoPayload(businessId: string, requestId: string, pieceIds: readonly string[], note: string) {
  return { businessId, requestId, pieceIds: [...pieceIds], note: note.trim().slice(0, PHOTO_ASK_NOTE_MAX) };
}

export type AskPhotoResult = { whatsapp: "sent" | "not_sent"; reason: string; askedAtMs?: number };

/** What the console says after asking. */
export function askResultText(result: AskPhotoResult): string {
  if (result.whatsapp === "sent") return "Asked. The customer got a WhatsApp message.";
  return "Asked, but WhatsApp could not send it. Copy the link or open WhatsApp to send it yourself.";
}

// ---------------------------------------------------------------------------
// The customer's /e/ page.
// ---------------------------------------------------------------------------

export type PublicPhotoAsk = { note: string; pieceIds: string[]; done: boolean; askedAt: string; source: PhotoAskSource };

/** The ask the page shows, or null. Tolerates an older server that sends nothing. */
export function publicPhotoAskOf(request: { pieces: readonly { id: string; kind: RequestPieceKind; description: string; photoCount: number }[]; photoAsk?: unknown }): { ask: PublicPhotoAsk; pieces: { id: string; kind: RequestPieceKind; description: string; photoCount: number }[] } | null {
  const raw = asRow(request.photoAsk);
  const ids = Array.isArray(raw.pieceIds) ? raw.pieceIds.map((id) => text(id, 10)).filter(Boolean) : [];
  if (ids.length === 0) return null;
  const pieces = request.pieces.filter((piece) => ids.includes(piece.id));
  if (pieces.length === 0) return null;
  return {
    ask: { note: text(raw.note, PHOTO_ASK_NOTE_MAX), pieceIds: ids, done: raw.done === true, askedAt: text(raw.askedAt, 40), source: raw.source === "customer" ? "customer" : "business" },
    pieces: pieces.map((piece) => ({ id: piece.id, kind: piece.kind, description: piece.description, photoCount: piece.photoCount })),
  };
}

/** "Dala Shipping asked for a photo of: Barrel, Clothes" */
export function askedLine(business: string, titles: string[], lang: Lang): string {
  return lang === "fr" ? `${business} vous demande une photo de : ${titles.join(", ")}` : `${business} asked for a photo of: ${titles.join(", ")}`;
}

/** The heading of /e/ when the customer said they would add the photo themselves. */
export function ownPhotoHeading(lang: Lang): string {
  return lang === "fr" ? "Ajoutez votre photo" : "Add your photo";
}

/** "<Business> can send your price as soon as it sees it." */
export function ownPhotoLine(business: string, lang: Lang): string {
  return lang === "fr" ? `${business} peut vous envoyer votre prix dès qu’elle la voit.` : `${business} can send your price as soon as it sees it.`;
}

/** The Laawol WhatsApp number as digits: the same number the public site's "Send a package on WhatsApp" button opens (public_site/assets/site.js). */
export const LAAWOL_WHATSAPP_DIGITS = "13475596214";

/** "Photo for my request R-48KQ2" / "Photo pour ma demande R-48KQ2" (no code to give for an ask: just "Photo for my request"). */
export function photoWhatsAppText(code: string, lang: Lang): string {
  const clean = text(code, 20);
  const words = lang === "fr" ? "Photo pour ma demande" : "Photo for my request";
  return clean ? `${words} ${clean}` : words;
}

/** wa.me link to Laawol's WhatsApp with the request's code (when it has one) filled in. */
export function photoWhatsAppLink(code: string, lang: Lang): string {
  return `https://wa.me/${LAAWOL_WHATSAPP_DIGITS}?text=${encodeURIComponent(photoWhatsAppText(code, lang))}`;
}

/** The photo's bytes without the data-URL prefix. */
export function base64Of(dataUrl: string): string {
  return String(dataUrl ?? "").replace(/^data:[^,]*,/, "");
}

export function addPhotoPayload(token: string, pieceId: string, dataUrl: string) {
  return { token, pieceId, imageBase64: base64Of(dataUrl) };
}
