"use client";

// The callables and the browser pieces behind Calls through Laawol (docs/LAAWOL_CALLS.md). The Twilio Voice SDK
// is a dynamic import: it is downloaded only when a customer taps Call free.

import { httpsCallable } from "firebase/functions";
import { ref, uploadBytes } from "firebase/storage";

import { auth, functions, storage } from "@/lib/firebase";
import type { CallDeps, VoiceDeviceLike } from "@/lib/laawol-call-controller";
import { readCallsPage, readStartAnswer, voiceMessagePath, type CallSource, type ContactTapKind, type LaawolCallsPage, type StartCallAnswer } from "@/lib/laawol-calls";

const CALL_TIMEOUT_MS = 20_000;

async function callable<T>(name: string, data: Record<string, unknown>, timeout = CALL_TIMEOUT_MS): Promise<T> {
  const response = await httpsCallable<Record<string, unknown>, T>(functions, name, { timeout })(data);
  return response.data;
}

export type CallTarget = { businessId: string; askToken?: string; source: CallSource };

function targetPayload(target: CallTarget): Record<string, unknown> {
  return { businessId: target.businessId, source: target.source, ...(target.askToken ? { askToken: target.askToken } : {}) };
}

/** `startLaawolCall`: the call's id, a Voice token and how long it may last. Throws the server's refusal. */
export async function startLaawolCall(target: CallTarget): Promise<StartCallAnswer> {
  const answer = readStartAnswer(await callable<unknown>("startLaawolCall", targetPayload(target)));
  if (!answer) throw Object.assign(new Error("bad-answer"), { code: "functions/internal" });
  return answer;
}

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
    void callable<unknown>("logBusinessContactTap", { ...targetPayload(target), kind: target.kind }, 10_000).catch(() => undefined);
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
  return {
    askMicrophone,
    start: () => startLaawolCall(target),
    createDevice: createVoiceDevice,
    getCall: getLaawolCall,
    now: () => Date.now(),
    after(ms, fn) {
      const handle = window.setTimeout(fn, ms);
      return () => window.clearTimeout(handle);
    },
  };
}
