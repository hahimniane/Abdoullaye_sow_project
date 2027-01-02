/**
 * "Add a photo first?" (owner, 2026-12-15): a box or a "something else" with
 * no photo is a piece whose price a business can only quote once it sees it.
 * Before the customer sends, the form reminds them once.
 *
 * The rule, pure: a piece needs a photo for its price when it is a `box` or
 * `other` line with no photo AND the chosen business (in an ask, at least one
 * ticked business) has no listed price for it. "No listed price" is the very
 * rule behind each row's "waiting for a price" list and `piecesToQuote`
 * (`lineWaitsForPrice` in package-compare.ts), never a second one. Barrels,
 * weighed lines and cars never count. Where no business is known yet, any
 * box / other line without a photo counts.
 *
 * Sentences built from data are produced here in both languages and rendered
 * `data-no-translate`.
 */

import { boxLineSize, boxSizeLabel } from "./package-box.ts";
import { lineWaitsForPrice, type BasketLine, type ShipMode } from "./package-compare.ts";
import { localizedDescription, pieceTitles } from "./package-photo-ask.ts";
import { insidePicksName } from "./package-inside.ts";
import type { Lang, RequestOption } from "./package-requests.ts";

export type PhotoLine = Extract<BasketLine, { type: "box" | "other" }>;

/** A box or a "something else" line (the only pieces a photo can price). */
export function isPhotoLine(line: BasketLine): line is PhotoLine {
  return line.type === "box" || line.type === "other";
}

/** A photo line with nothing attached yet. */
export function lacksPhoto(line: BasketLine): line is PhotoLine {
  return isPhotoLine(line) && line.photos.length === 0;
}

/**
 * The lines that need a photo for their price, in basket order. `options` are
 * the businesses that would get the request (one when single, the ticked ones
 * in an ask); an empty list means none is known yet.
 */
export function linesNeedingPhoto(lines: readonly BasketLine[], options: readonly RequestOption[], mode: ShipMode): PhotoLine[] {
  return lines.filter(lacksPhoto).filter((line) => options.length === 0 || options.some((option) => lineWaitsForPrice(option, line, mode)));
}

/** An air package with no words: the pictures tapped ("Phone, Clothes"), docs/PACKAGE_INSIDE.md. */
function insideName(line: Extract<BasketLine, { type: "other" }>, lang: Lang): string {
  return insidePicksName(line.inside, lang);
}

/** What to call each of those lines, in the reader's language; numbered when two share a name ("Other 1", "Other 2"). */
export function photoLineTitles(lines: readonly PhotoLine[], lang: Lang): { key: string; title: string }[] {
  const titles = pieceTitles(
    lines.map((line) => ({
      id: line.key,
      kind: line.type === "box" ? ("box" as const) : line.kind,
      description: line.type === "box" ? boxSizeLabel(boxLineSize(line), "en") : localizedDescription(line.description, lang) || insideName(line, lang),
    })),
    lang,
  );
  return lines.map((line) => ({ key: line.key, title: titles.get(line.key) ?? "" }));
}

/** "Large box, Other" / "Grande boîte et Autre": the titles in a sentence. */
export function titlesList(titles: readonly string[], lang: Lang): string {
  const list = titles.filter(Boolean);
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")}${lang === "fr" ? " et " : " and "}${list[list.length - 1]}`;
}

export type PhotoReminderCopy = { title: string; body: string; addPhoto: string; sendWithout: string };

/** The dialog's words, both languages (the owner's exact copy). `handled`: the customer chose "Laawol gets my best price". */
export function photoReminderCopy(titles: readonly string[], lang: Lang, handled = false): PhotoReminderCopy {
  const list = titlesList(titles, lang);
  if (lang === "fr") {
    return {
      title: "Ajouter une photo d’abord ?",
      // "Laawol gets my best price": nothing about how the companies work (owner, 2027-01-02).
      body: handled
        ? `Pas de photo de : ${list}. Une photo aide à obtenir votre prix.`
        : `Pas de photo de : ${list}. Avec une photo, l’entreprise peut vous envoyer votre prix tout de suite. Sans photo, elle devra peut-être vous le demander d’abord.`,
      addPhoto: "Ajouter une photo",
      sendWithout: "Envoyer sans photo",
    };
  }
  return {
    title: "Add a photo first?",
    body: handled
      ? `No photo of: ${list}. A photo helps get your price.`
      : `No photo of: ${list}. With a photo, the business can send your price right away. Without one, it may have to ask you for it first.`,
    addPhoto: "Add a photo",
    sendWithout: "Send without a photo",
  };
}

/**
 * The reminder's one-time gate. `skipped` is set when the customer chose
 * "Send without a photo": from then on the request never blocks again.
 * Returns the lines to remind about, or [] to send now.
 */
export function photoReminderFor(
  lines: readonly BasketLine[],
  options: readonly RequestOption[],
  mode: ShipMode,
  skipped: boolean,
): PhotoLine[] {
  return skipped ? [] : linesNeedingPhoto(lines, options, mode);
}

export type PhotoLaterCopy = {
  /** The dialog's third action. */
  sendLater: string;
  /** The block on the sent screen. */
  heading: string;
  whatsapp: string;
  requestPage: string;
  /** Under the WhatsApp button of an ask (the reply reaches every business asked). */
  askHint: string;
};

/** "Send now, add the photo later" (owner, 2026-12-15): the words of the dialog's third action and the sent screen's block. */
export function photoLaterCopy(lang: Lang): PhotoLaterCopy {
  if (lang === "fr") {
    return {
      sendLater: "Envoyer maintenant, ajouter la photo plus tard",
      heading: "Ajoutez la photo quand vous l’avez",
      whatsapp: "Envoyer la photo sur WhatsApp",
      requestPage: "Ajoutez-la depuis la page de votre demande",
      askHint: "Envoyez la photo sur WhatsApp : elle arrive chez toutes les entreprises que vous avez sollicitées.",
    };
  }
  return {
    sendLater: "Send now, add the photo later",
    heading: "Add the photo when you have it",
    whatsapp: "Send the photo on WhatsApp",
    requestPage: "Add it from your request page",
    askHint: "Send the photo on WhatsApp: it reaches every business you asked.",
  };
}

/** The photo lines "Send now, add the photo later" is about: those the reminder would have named. Empty = nothing to add later. */
export function photoLaterLines(lines: readonly BasketLine[], options: readonly RequestOption[], mode: ShipMode, chosen: boolean): PhotoLine[] {
  return chosen ? linesNeedingPhoto(lines, options, mode) : [];
}

/** The words of the ask photo upload (sent screen and /a/ page). */
export function askPhotoCopy(lang: Lang): { add: string; another: string; sent: string; nothingMore: string; failed: string } {
  return lang === "fr"
    ? { add: "Ajouter une photo", another: "Ajouter une autre photo", sent: "Photo envoyée à toutes les entreprises sollicitées.", nothingMore: "Plus aucune photo n’est demandée.", failed: "La photo n’a pas pu être envoyée. Essayez-en une autre." }
    : { add: "Add a photo", another: "Add another photo", sent: "Photo sent to every business you asked.", nothingMore: "No more photos are needed.", failed: "That photo could not be sent. Try another one." };
}
