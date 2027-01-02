// The console's "Requests" view (docs/ADMIN_REQUESTS.md): the server's answer
// from requestMessages {action: "adminRequests"}, parsed defensively, and the
// pure helpers the view uses. Nothing here reads Firestore.

import { readPerKgView, type PerKgView } from "./package-per-kg.ts";
import { pieceDescriptionAddsToBox, requestBoxOf, requestBoxText, requestSummaryText } from "./package-box.ts";
import { carPieceLine, readCarDetails } from "./package-cars.ts";
import { requestTravelMode } from "./ship-mode-label.ts";

type Lang = "en" | "fr";

export const REQUEST_STAGES = ["waiting", "priced", "accepted", "refused", "ended"] as const;
export type RequestStage = (typeof REQUEST_STAGES)[number];

export type AdminRequestCompany = {
  requestId: string;
  code: string;
  businessId: string;
  businessName: string;
  status: string;
  totalCents: number | null;
  /** The price of a kilo, while the weight is not known (docs/PRICE_PER_KG.md). */
  perKg: PerKgView | null;
  reason: string;
  numberHidden: boolean;
};

export type AdminRequest = {
  id: string;
  requestId: string;
  askId: string;
  createdAtMs: number;
  name: string;
  phone: string;
  receiverName: string;
  receiverPhone: string;
  language: "" | "en" | "fr";
  shipMode: "air" | "sea";
  countryId: string;
  countryName: string;
  pieces: unknown[];
  stage: RequestStage;
  test: boolean;
  /** "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.8). */
  handled?: boolean;
  companies: AdminRequestCompany[];
};

export type AdminRequestPage = { requests: AdminRequest[]; nextBeforeMs: number };

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const str = (value: unknown, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object") : [];

/** The callable's answer; junk becomes an empty page, never an error. */
export function parseAdminRequests(data: unknown): AdminRequestPage {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    nextBeforeMs: num(record.nextBeforeMs),
    requests: rows(record.requests).map((row) => ({
      id: str(row.id, 160),
      requestId: str(row.requestId, 160),
      askId: str(row.askId, 160),
      createdAtMs: num(row.createdAtMs),
      name: str(row.name, 120),
      phone: str(row.phone, 40),
      receiverName: str(row.receiverName, 120),
      receiverPhone: str(row.receiverPhone, 40),
      language: row.language === "fr" ? "fr" : row.language === "en" ? "en" : "",
      // A Guinea -> USA request (direction "to_us") only flies.
      shipMode: requestTravelMode(row),
      countryId: str(row.countryId, 80),
      countryName: str(row.countryName, 120),
      pieces: Array.isArray(row.pieces) ? row.pieces : [],
      stage: REQUEST_STAGES.find((stage) => stage === row.stage) ?? "ended",
      test: row.test === true,
      ...(row.handledBy === "laawol" ? { handled: true } : {}),
      companies: rows(row.companies).map((company) => ({
        requestId: str(company.requestId, 160),
        code: str(company.code, 20),
        businessId: str(company.businessId, 160),
        businessName: str(company.businessName, 160),
        status: str(company.status, 40),
        totalCents: typeof company.totalCents === "number" && Number.isFinite(company.totalCents) ? company.totalCents : null,
        perKg: readPerKgView(company.perKg),
        reason: str(company.reason, 300),
        numberHidden: company.numberHidden === true,
      })),
    })),
  };
}

/** The next page added to the list; a request is never listed twice. */
export function joinPages(current: readonly AdminRequest[], next: readonly AdminRequest[]): AdminRequest[] {
  const seen = new Set(current.map((row) => row.id));
  return [...current, ...next.filter((row) => !seen.has(row.id))];
}

export type RequestListFilter = "all" | RequestStage;

const digits = (value: string) => value.replace(/\D/g, "");
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The rows to show: one stage or all, tests only when asked, and the words typed (name, number, code or company). */
export function shownRequests(
  list: readonly AdminRequest[],
  { stage, withTests, search }: { stage: RequestListFilter; withTests: boolean; search: string },
): AdminRequest[] {
  const words = plain(search.trim());
  const number = digits(search);
  return list.filter((row) => {
    if (!withTests && row.test) return false;
    if (stage !== "all" && row.stage !== stage) return false;
    if (!words) return true;
    if (number.length >= 3 && (digits(row.phone).includes(number) || digits(row.receiverPhone).includes(number))) return true;
    return plain([row.name, row.receiverName, ...row.companies.flatMap((c) => [c.code, c.businessName])].join(" ")).includes(words);
  });
}

/** Static English (French in french-dom.ts). */
export const REQUEST_STAGE_LABELS: Record<RequestStage, string> = {
  waiting: "No price yet",
  priced: "Price sent, no answer yet",
  accepted: "Customer accepted",
  refused: "Companies said no",
  ended: "Ended",
};

export const COMPANY_STATUS_LABELS: Record<string, string> = {
  new: "No price yet",
  estimate_sent: "Price sent",
  confirmed: "Customer accepted",
  received: "Package received",
  declined: "Company said no",
  customer_declined: "Customer said no",
  cancelled: "Customer cancelled",
  expired: "Ran out of time",
};

export function companyStatusText(status: string): string {
  return COMPANY_STATUS_LABELS[status] ?? "Ended";
}

export function whatText(request: Pick<AdminRequest, "pieces">, lang: Lang): string {
  return requestSummaryText(request.pieces, lang);
}

/**
 * One line per piece, saying what it is ("2005 Toyota Corolla · Runs: Yes", "50 × Small box · gloves"), so the
 * person calling knows what to ask about. A piece that only repeats the summary ("Barrel") has no line.
 */
export function pieceLines(request: Pick<AdminRequest, "pieces">, lang: Lang): string[] {
  const lines = rows(request.pieces).map((piece) => {
    const description = str(piece.description, 300).trim();
    if (piece.kind === "car") return carPieceLine({ description, car: readCarDetails(piece) }, lang);
    const box = requestBoxOf(piece, lang);
    if (!box) return description;
    return [requestBoxText(box, lang), pieceDescriptionAddsToBox(piece, description, lang) ? description : ""].filter(Boolean).join(" · ");
  });
  const said = [plain(whatText(request, "en")), plain(whatText(request, "fr"))];
  return [...new Set(lines)].filter((line) => line && !said.some((text) => text === plain(line) || text === `1 ${plain(line)}`));
}

/**
 * Every photo the customer sent with the request, once each, in the order of the items (Storage paths). A
 * request copied to several companies may name one photo twice.
 */
export function requestPhotoPaths(request: Pick<AdminRequest, "pieces">): string[] {
  const paths = rows(request.pieces).flatMap((piece) => (Array.isArray(piece.photoPaths) ? piece.photoPaths : []));
  return [...new Set(paths.map((path) => str(path, 300).trim()).filter(Boolean))];
}

/** "tel:" and WhatsApp links; "" without a usable number. */
export function telHref(phone: string): string {
  const number = digits(phone);
  return number.length >= 7 ? `tel:+${number}` : "";
}
export function whatsappHref(phone: string): string {
  const number = digits(phone);
  return number.length >= 7 ? `https://wa.me/${number}` : "";
}

export type AddableCompany = { businessId: string; businessName: string };

/** The companies `adminAddCompany` says can take this request too. */
export function readAddable(data: unknown): AddableCompany[] {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return rows(record.companies).map((row) => ({ businessId: str(row.businessId, 160), businessName: str(row.businessName, 160) })).filter((row) => row.businessId);
}

/** Whether a request can go to one more company: sent to companies, and the customer has not chosen yet. */
export function canAddCompany(request: AdminRequest): boolean {
  return Boolean(request.askId) && (request.stage === "waiting" || request.stage === "priced");
}

/** Whether Laawol can still fix what the request says (docs/FIX_REQUEST.md): sent to companies. A chosen request can be fixed too; the server refuses one that was received or paid, or ended. */
export function canFixRequest(request: AdminRequest): boolean {
  return Boolean(request.askId) && (request.stage === "waiting" || request.stage === "priced" || request.stage === "accepted");
}

/** Why a company was not added (static English, French in french-dom.ts). */
export function addCompanyError(error: unknown): string {
  const reason = ((error as { details?: { reason?: unknown } } | null)?.details ?? {}).reason;
  if (reason === "ask_closed") return "The time to answer is over, or the customer already chose.";
  if (reason === "ask_already_sent") return "This company already has the request.";
  if (reason === "company_cannot") return "This company cannot take this request.";
  if (reason === "not_ask") return "This request was sent to one company only.";
  return "It was not sent. Try again in a moment.";
}
