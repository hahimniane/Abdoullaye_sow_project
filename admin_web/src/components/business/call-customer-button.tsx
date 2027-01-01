"use client";

// "Call customer" under the lock line of a request whose number is hidden (docs/CALL_CUSTOMER.md). The call runs
// over the internet like the customer's Call free (docs/LAAWOL_CALLS.md): the same controller and calling
// screen, started by `startCustomerCall`, and Laawol's number rings the customer's phone. Neither side sees the
// other's number.
//
// The calling screen writes its words per language under data-no-translate, so the button does too
// (lib/laawol-calls.ts; french-dom.ts lists the same words).

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Phone } from "lucide-react";

import { LaawolCallOverlay } from "@/components/laawol-call-overlay";
import { customerCallTarget, showsCustomerCall } from "@/lib/customer-call";
import { currentLanguage } from "@/lib/format";
import { createCallController } from "@/lib/laawol-call-controller";
import { callWords, sayHelloText, type Lang } from "@/lib/laawol-calls";
import { liveCustomerCallDeps } from "@/lib/laawol-calls-client";

type Row = Record<string, unknown>;
const str = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);
const asRow = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});

export function CallCustomerButton({ businessId, row, onMessage }: {
  businessId: string;
  row: Row;
  /** Opens "Messages with the customer" on this request; without one, no Send a message. */
  onMessage?: (() => void) | null;
}) {
  if (!businessId || !str(row.id) || !showsCustomerCall(row)) return null;
  return <CallCustomer businessId={businessId} onMessage={onMessage ?? null} row={row} />;
}

function CallCustomer({ businessId, row, onMessage }: { businessId: string; row: Row; onMessage: (() => void) | null }) {
  const lang: Lang = currentLanguage() === "fr" ? "fr" : "en";
  const words = callWords(lang);
  const requestId = str(row.id, 128);
  const controller = useMemo(
    () => createCallController(liveCustomerCallDeps(customerCallTarget(businessId, { id: requestId }))),
    [businessId, requestId],
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useEffect(() => () => controller.close(), [controller]);

  // An ask's share keeps the name hidden until the customer chooses (docs/ASK_BUSINESSES.md): "Customer".
  const name = str(asRow(row.sender).name, 120) || words.customer;
  return (
    <span className="pkq-call-customer" data-no-translate>
      <button className="lst-btn ghost pkq-call-customer-btn" onClick={() => controller.call()} type="button">
        <Phone aria-hidden="true" size={16} /> <span>{words.callCustomer}</span>
      </button>
      <small className="pkq-muted">{words.callCustomerSub}</small>
      {state.phase !== "idle" && (
        <LaawolCallOverlay
          afterCall="customer"
          badge={words.throughLaawolBadge}
          businessName={str(row.businessName, 120)}
          controller={controller}
          hint={sayHelloText(str(row.businessName, 120), lang)}
          lang={lang}
          onMessage={onMessage}
          state={state}
          title={name}
        />
      )}
    </span>
  );
}
