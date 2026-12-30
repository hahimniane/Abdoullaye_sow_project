"use client";

// Calls through Laawol (docs/LAAWOL_CALLS.md): the customer's Call free, WhatsApp and Their number, on price
// cards and the chosen card ("card") and on the choose-the-companies rows ("row"). With the switch off for this
// viewer, or no full number to ring, it is exactly today's BusinessPhoneLine (docs/BUSINESS_NUMBERS.md).
//
// The words carry the company's name and number, so they are written per language (lib/laawol-calls.ts) under
// data-no-translate. A tap here never ticks or unticks the row it sits in.

import { useEffect, useMemo, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Hash, MessageCircle, Phone, PhoneCall } from "lucide-react";

import { BusinessPhoneLine } from "@/components/business-phone-line";
import { LaawolCallOverlay } from "@/components/laawol-call-overlay";
import { createCallController } from "@/lib/laawol-call-controller";
import { callTargetOf, callWords, dialHref, showsLaawolCall, theirNumberText, whatsAppPrefillHref, type CallSource, type Lang } from "@/lib/laawol-calls";
import { liveCallDeps, logBusinessContactTap, type CallTarget } from "@/lib/laawol-calls-client";

// "calls_off" from the server (the switch went off since the page loaded): every button on the page goes
// back to today's line for the rest of the visit.
let callsOffThisVisit = false;
const offListeners = new Set<() => void>();
function turnCallsOff() {
  callsOffThisVisit = true;
  offListeners.forEach((listener) => listener());
}
function subscribeOff(listener: () => void) {
  offListeners.add(listener);
  return () => { offListeners.delete(listener); };
}
const readOff = () => callsOffThisVisit;
const readOffOnServer = () => false;

/**
 * Keeps a tap inside from reaching the row: no row handler runs, and a tap on text or a button inside a row's
 * <label> does not tick it (links still open). Clicks from the calling screen's portal pass untouched.
 */
function keepInside(event: MouseEvent<HTMLElement>) {
  event.stopPropagation();
  const target = event.target as Node | null;
  if (!target || !event.currentTarget.contains(target)) return;
  if (target instanceof Element && target.closest("a[href]")) return;
  event.preventDefault();
}

export type LaawolCallButtonsProps = {
  variant: "card" | "row";
  businessId: string;
  businessName: string;
  phone: string | undefined;
  phoneE164: string | undefined;
  /** The server's `callsEnabled`: the switch is on and this viewer is signed in. */
  callsEnabled: boolean | undefined;
  /** The country the package goes to, for the WhatsApp text ("" when not known). */
  country: string;
  source: CallSource;
  askToken?: string;
  /**
   * The row's country id (the destination; the origin on a Guinea -> USA row), so a call before any request rings
   * the company's number for that country (docs/LAAWOL_CALLS.md "One number per country").
   */
  countryId?: string;
  lang: Lang;
  className?: string;
};

export function LaawolCallButtons(props: LaawolCallButtonsProps) {
  const off = useSyncExternalStore(subscribeOff, readOff, readOffOnServer);
  if (off || !showsLaawolCall(props.callsEnabled, props.phoneE164)) {
    return <BusinessPhoneLine businessName={props.businessName} className={props.className} lang={props.lang} phone={props.phone} phoneE164={props.phoneE164} />;
  }
  return <CallButtons {...props} />;
}

// `className` styles only today's line (the fallback); the call block keeps its own full-width layout.
function CallButtons({ variant, businessId, businessName, phone, phoneE164, country, countryId, source, askToken, lang }: LaawolCallButtonsProps) {
  const words = callWords(lang);
  const [showNumber, setShowNumber] = useState(false);
  const target: CallTarget = useMemo(() => callTargetOf(businessId, source, askToken, countryId), [businessId, source, askToken, countryId]);
  const controller = useMemo(() => createCallController(liveCallDeps(target)), [target]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useEffect(() => () => controller.close(), [controller]);
  useEffect(() => {
    if (state.phase !== "calls_off") return;
    controller.close();
    turnCallsOff();
  }, [controller, state.phase]);

  const whatsAppHref = whatsAppPrefillHref(phoneE164, country, lang);
  const telHref = dialHref(phoneE164);
  const numberText = theirNumberText(phone, phoneE164);
  const row = variant === "row";

  const openNumber = () => {
    if (!showNumber) logBusinessContactTap({ ...target, kind: "number" });
    setShowNumber(!showNumber);
  };
  const onWhatsApp = () => logBusinessContactTap({ ...target, kind: "whatsapp" });

  return (
    <span aria-label={businessName} className={`pkr-call pkr-call-${variant}`} data-no-translate onClick={keepInside} role="group">
      {row && <span className="pkr-call-ask">{words.needAnswer}</span>}
      <span className="pkr-call-actions">
        <button className="pkr-call-primary" onClick={() => controller.call()} type="button">
          <PhoneCall aria-hidden="true" size={row ? 18 : 22} />
          <span className="pkr-call-primary-words">
            <strong>{words.callFree}</strong>
            {!row && <small>{words.callFreeSub}</small>}
          </span>
        </button>
        <span className="pkr-call-more">
          {whatsAppHref && (
            <a className="pkr-call-secondary" href={whatsAppHref} onClick={onWhatsApp} rel="noreferrer" target="_blank">
              <MessageCircle aria-hidden="true" size={18} /> <span>{words.whatsApp}</span>
            </a>
          )}
          <button aria-expanded={showNumber} className="pkr-call-secondary" onClick={openNumber} type="button">
            <Hash aria-hidden="true" size={18} /> <span>{words.theirNumber}</span>
          </button>
        </span>
      </span>
      {showNumber && (
        <span className="pkr-call-number">
          <span className="pkr-call-number-line">
            <span className="pkr-call-number-text">{numberText}</span>
            {telHref && (
              <a className="pkr-call-secondary pkr-call-dial" href={telHref} onClick={() => logBusinessContactTap({ ...target, kind: "tel" })}>
                <Phone aria-hidden="true" size={18} /> <span>{words.dial}</span>
              </a>
            )}
          </span>
          <span className="pkr-call-warning" role="note">{words.intlWarning}</span>
          <span className="pkr-call-say">{words.say}</span>
        </span>
      )}
      {row && <small className="pkr-call-tip">{words.sendFirstTip}</small>}
      {state.phase !== "idle" && state.phase !== "calls_off" && (
        <LaawolCallOverlay
          businessName={businessName}
          controller={controller}
          lang={lang}
          state={state}
          whatsAppHref={whatsAppHref}
          onWhatsApp={onWhatsApp}
        />
      )}
    </span>
  );
}
