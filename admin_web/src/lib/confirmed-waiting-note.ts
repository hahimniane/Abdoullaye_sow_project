/**
 * Requests panel: a request with a known total is created already confirmed
 * and goes straight to Waiting as Expected, so the Requests count can read 0
 * right after a customer sends one. This is the one line that says where it went.
 */
export type NoteLang = "en" | "fr";

export function confirmedWaitingText(count: number, lang: NoteLang = "en"): string {
  if (!Number.isFinite(count) || count < 1) return "";
  const n = Math.floor(count);
  if (lang === "fr") {
    return n === 1 ? "1 demande confirmée attend d’être déposée" : `${n} demandes confirmées attendent d’être déposées`;
  }
  return n === 1 ? "1 confirmed request is waiting to be brought in" : `${n} confirmed requests are waiting to be brought in`;
}

export function confirmedWaitingAction(lang: NoteLang = "en"): string {
  return lang === "fr" ? "Voir dans À charger" : "See in Waiting";
}
