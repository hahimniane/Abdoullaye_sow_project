import type { ConsoleHost } from "./console-host.ts";
import type { CustomerService } from "./customer-service-intent.ts";

/**
 * The service a page opens: the one its address asks for, else - for a
 * signed-OUT visitor on the customer host - "Send a package or a car" (the
 * same as ?service=barrel) instead of an operations sign-in wall. A signed-in
 * visitor, and the business and admin hosts, are decided exactly as before.
 * A guest's anonymous session counts as signed out. `ready` is false while the
 * sign-in state is still being read (nothing is decided before it is known).
 */
export function effectiveServiceIntent(args: {
  intent: CustomerService | null;
  host: ConsoleHost;
  signedIn: boolean;
  ready: boolean;
}): CustomerService | null {
  if (args.intent) return args.intent;
  if (args.host === "customer" && args.ready && !args.signedIn) return "barrel";
  return null;
}
