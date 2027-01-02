"use client";

// The callables and the browser pieces behind Calls through Laawol (docs/LAAWOL_CALLS.md). The Twilio Voice SDK
// is a dynamic import: it is downloaded only when a customer taps Call free.

import { httpsCallable } from "firebase/functions";
import { ref, uploadBytes } from "firebase/storage";

import { auth, functions, storage } from "@/lib/firebase";
import type { CallDeps, VoiceDeviceLike } from "@/lib/laawol-call-controller";
import { callTargetPayload, laawolLinePayload, readCallsPage, readStartAnswer, voiceMessagePath, type CallTarget, type ContactTapKind, type LaawolCallsPage, type StartCallAnswer } from "@/lib/laawol-calls";

const CALL_TIMEOUT_MS = 20_000;

async function callable<T>(name: string, data: Record<string, unknown>, timeout = CALL_TIMEOUT_MS): Promise<T> {
  const response = await httpsCallable<Record<string, unknown>, T>(functions, name, { timeout })(data);
  return response.data;
}

export type { CallTarget };

/** `startLaawolCall`: the call's id, a Voice token and how long it may last. Throws the server's refusal. */
export async function startLaawolCall(target: CallTarget): Promise<StartCallAnswer> {
  const answer = readStartAnswer(await callable<unknown>("startLaawolCall", callTargetPayload(target)));
  if (!answer) throw Object.assign(new Error("bad-answer"), { code: "functions/internal" });
  return answer;
}

/** `startLaawolCall({target: "laawol", askToken})`: the customer calls Laawol about a request Laawol handles. */
export async function startLaawolLineCall(askToken: string): Promise<StartCallAnswer> {
  const answer = readStartAnswer(await callable<unknown>("startLaawolCall", laawolLinePayload(askToken)));
  if (!answer) throw Object.assign(new Error("bad-answer"), { code: "functions/internal" });
  return answer;
}

/**
 * `startCustomerCall`: staff call the customer of a request whose number is hidden (docs/CALL_CUSTOMER.md). Same
 * answer as `startLaawolCall`; the refusal's message is the reason key (callErrorKey reads it).
 */
export async function startCustomerCall(target: CustomerCallTarget): Promise<StartCallAnswer> {
  const answer = readStartAnswer(await callable<unknown>("startCustomerCall", { businessId: target.businessId, requestId: target.requestId }));
  if (!answer) throw Object.assign(new Error("bad-answer"), { code: "functions/internal" });
  return answer;
}

export type CustomerCallTarget = { businessId: string; requestId: string };

/** `getLaawolCall`: `{status, seconds, businessName}` (read with readCallCheck). */
export function getLaawolCall(callId: string): Promise<unknown> {
  return callable<unknown>("getLaawolCall", { callId }, 8_000);
}

/** `attachLaawolCallVoice` after the recording is uploaded. */
export async function attachLaawolCallVoice(callId: string, storagePath: string): Promise<void> {
  await callable<unknown>("attachLaawolCallVoice", { callId, storagePath });
}

/** Uploads the voice message to `laawolCalls/{callId}/voice.*` and hands it to the call. */
export async function sendLaawolCallVoice(callId: string, file: Blob): Promise<void> {
  const path = voiceMessagePath(callId, file.type);
  await uploadBytes(ref(storage, path), file, { contentType: file.type.split(";")[0] || "audio/webm" });
  await attachLaawolCallVoice(callId, path);
}

/** `logBusinessContactTap`: fire-and-forget. Never waited on, never shows an error. */
export function logBusinessContactTap(target: CallTarget & { kind: ContactTapKind }): void {
  try {
    void callable<unknown>("logBusinessContactTap", { ...callTargetPayload(target), kind: target.kind }, 10_000).catch(() => undefined);
  } catch {
    // A tap is only counted; nothing to tell the customer.
  }
}

/** `listLaawolCalls`: one page of the business's calls, newest first. */
export async function listLaawolCalls(businessId: string, cursor: string | null): Promise<LaawolCallsPage> {
  return readCallsPage(await callable<unknown>("listLaawolCalls", { businessId, ...(cursor ? { cursor } : {}) }));
}

/** The signed-in customer's own number, for "We sent them your name and number: …". */
export function myPhoneNumber(): string {
  return auth.currentUser?.phoneNumber ?? "";
}

/** The browser's microphone question; the stream is closed at once (Twilio opens its own). */
export async function askMicrophone(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch {
    return false;
  }
}

/** Loads `@twilio/voice-sdk` (only now) and makes a device for the token. */
export async function createVoiceDevice(token: string): Promise<VoiceDeviceLike> {
  const sdk = (await import("@twilio/voice-sdk")) as unknown as { Device: new (token: string, options?: Record<string, unknown>) => VoiceDeviceLike };
  return new sdk.Device(token, { codecPreferences: ["opus", "pcmu"], logLevel: "error", closeProtection: false });
}

/** The real pieces for one company's call. */
export function liveCallDeps(target: CallTarget): CallDeps {
  return callDepsWith(() => startLaawolCall(target));
}

/** The real pieces for "Call Laawol" on a handled request: the same engine, started with the Laawol target. */
export function liveLaawolLineDeps(askToken: string): CallDeps {
  return callDepsWith(() => startLaawolLineCall(askToken));
}

/** The real pieces for staff calling a request's customer: the same engine, started by `startCustomerCall`. */
export function liveCustomerCallDeps(target: CustomerCallTarget): CallDeps {
  return callDepsWith(() => startCustomerCall(target));
}

function callDepsWith(start: () => Promise<StartCallAnswer>): CallDeps {
  return {
    askMicrophone,
    start,
    createDevice: createVoiceDevice,
    getCall: getLaawolCall,
    now: () => Date.now(),
    after(ms, fn) {
      const handle = window.setTimeout(fn, ms);
      return () => window.clearTimeout(handle);
    },
  };
}
