import type { ConsoleHost } from "./console-host.ts";
import type { CustomerService } from "./customer-service-intent.ts";

/**
 * The service a page opens: the one its address asks for, else - for a
 * signed-OUT visitor on the customer host - "Send a package or a car" (the
 * same as ?service=barrel) instead of an operations sign-in wall. A signed-in
 * visitor, and the business and admin hosts, are decided exactly as before.
 * A guest's anonymous session counts as signed out. `ready` is false while the
 * sign-in state is still being read (nothing is decided before it is known).
 * `plainAddress` is false when the address carries anything that means
 * something else (an invite code, a payment return, a console deep link):
 * those keep the sign-in screen they always had.
 */
export function effectiveServiceIntent(args: {
  intent: CustomerService | null;
  host: ConsoleHost;
  signedIn: boolean;
  ready: boolean;
  plainAddress: boolean;
}): CustomerService | null {
  if (args.intent) return args.intent;
  if (args.host === "customer" && args.ready && !args.signedIn && args.plainAddress) return "barrel";
  return null;
}

/** Parameters that never change which screen opens: the language, the
 * destination the form preselects, and ad / share tags. */
const NEUTRAL_PARAMS = new Set(["lang", "to", "country", "fbclid", "gclid", "ref", "source"]);

/** True when the query string holds nothing but neutral parameters. */
export function isPlainAddress(search: string): boolean {
  for (const key of new URLSearchParams(search).keys()) {
    if (NEUTRAL_PARAMS.has(key) || key.startsWith("utm_")) continue;
    return false;
  }
  return true;
}
