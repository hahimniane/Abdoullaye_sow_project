// Staff call a customer whose number is hidden, through Laawol (docs/CALL_CUSTOMER.md "When the button shows").
// Pure: no React, no Firebase, so `node --test` runs it as is. The words live with the other call words in
// lib/laawol-calls.ts.

import { askState, isAskChild, CLOSED_STATES } from "./package-ask-console.ts";
import { OPEN_REQUEST_STATUSES, requestContactSealed, requestStatus } from "./package-requests.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);

/** The customer's number is hidden on this request: sealed, or an ask's share with no sender number yet. */
export function customerNumberHidden(request: unknown): boolean {
  if (requestContactSealed(request)) return true;
  const r = row(request);
  return Boolean(str(r.askId, 80)) && !str(row(r.sender).phoneE164, 40);
}

/** Still open: new, priced or confirmed (not declined, cancelled, expired or received), and not an ask that ended. */
export function customerCallRequestOpen(request: unknown): boolean {
  if (!OPEN_REQUEST_STATUSES.includes(requestStatus(request))) return false;
  if (isAskChild(request) && (CLOSED_STATES as readonly string[]).includes(askState(request))) return false;
  return true;
}

/** Call customer shows (web: calls always work in the browser): the number is hidden and the request is open. */
export function showsCustomerCall(request: unknown): boolean {
  return customerNumberHidden(request) && customerCallRequestOpen(request);
}

/** The callable's data: `startCustomerCall({businessId, requestId})`. */
export function customerCallTarget(businessId: string, request: unknown): { businessId: string; requestId: string } {
  return { businessId: str(businessId, 128), requestId: str(row(request).id, 128) };
}
