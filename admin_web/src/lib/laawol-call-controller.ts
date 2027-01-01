// One call through Laawol, from the tap on "Call free" to the screen after hang-up (docs/LAAWOL_CALLS.md).
//
// Pure: Twilio, the callables, the microphone and the clock come in through `CallDeps`, so tests drive a fake
// device and a fake clock. The website binds the real ones in lib/laawol-calls-client.ts; the Twilio SDK is a
// dynamic import there, loaded only when Call is tapped.
//
// Every waiting phase ends on its own: the microphone question, the start, the connection, the ringing, the
// hang-up and the check after it each have a safety timer.

import { callErrorKey, oneMinuteLeft, readCallCheck, type CallCheck, type CallErrorKey, type StartCallAnswer } from "./laawol-calls.ts";

/** The little of a Twilio Voice `Call` this uses. */
export interface VoiceCallLike {
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  disconnect(): void;
  mute(shouldMute?: boolean): void;
}

/** The little of a Twilio Voice `Device` this uses. */
export interface VoiceDeviceLike {
  connect(options: { params: Record<string, string> }): Promise<VoiceCallLike>;
  destroy(): void;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
}

export type CallPhase =
  | "idle"
  | "connecting"
  | "ringing"
  | "in_call"
  | "checking"
  | "ended"
  | "missed"
  | "mic_denied"
  | "failed"
  | "minutes_used"
  | "calls_off"
  | "signin"
  /** Staff calling a customer (docs/CALL_CUSTOMER.md): the server said why not (`reason`). */
  | "refused";

export type CallState = {
  phase: CallPhase;
  callId: string;
  /** Seconds talked: counts up in a call, the final length after it. */
  seconds: number;
  maxSeconds: number;
  muted: boolean;
  oneMinuteLeft: boolean;
  /** Why the server refused ("refused": request_closed, international_number, no_customer_phone). */
  reason?: CallErrorKey;
};

export type CallDeps = {
  /** Asks for the microphone (the browser's question); true when allowed. */
  askMicrophone(): Promise<boolean>;
  /** `startLaawolCall` for this company (or `startCustomerCall` for a request). Throws the callable's error. */
  start(): Promise<StartCallAnswer>;
  /** Loads the SDK and makes a device for the token. */
  createDevice(token: string): Promise<VoiceDeviceLike>;
  /** `getLaawolCall`. */
  getCall(callId: string): Promise<unknown>;
  now(): number;
  /** Runs `fn` after `ms`; returns a cancel. */
  after(ms: number, fn: () => void): () => void;
};

export const MIC_SAFETY_MS = 60_000;
export const CONNECT_SAFETY_MS = 30_000;
/**
 * The company's phone rings 18 s, then (no answer) Laawol's own phone 25 s
 * (docs/LAAWOL_CALLS.md "No answer -> Laawol"): 43 s of ringing, so give up
 * here only after 60 s (the app's ring timeout too).
 */
export const RING_SAFETY_MS = 60_000;
export const HANGUP_SAFETY_MS = 3_000;
export const CHECK_TRIES = 3;
export const CHECK_GAP_MS = 1_000;
export const CHECK_CALL_TIMEOUT_MS = 5_000;

const IDLE: CallState = { phase: "idle", callId: "", seconds: 0, maxSeconds: 0, muted: false, oneMinuteLeft: false };

/** Twilio's microphone refusals (UserMediaPermissionDeniedError and friends). */
const MIC_ERROR_CODES = new Set([31401, 31402, 31208]);

function errorCode(error: unknown): number {
  const e = (error && typeof error === "object" ? error : {}) as { code?: unknown };
  return typeof e.code === "number" ? e.code : Number(e.code) || 0;
}

/** After hang-up: what the server says decides, else what this side saw. */
export function finalPhase(check: CallCheck | null, saw: { accepted: boolean; rang: boolean }): "ended" | "missed" | "failed" {
  if (check?.status === "answered") return "ended";
  if (check?.status === "missed") return saw.accepted ? "ended" : "missed";
  if (saw.accepted) return "ended";
  return saw.rang ? "missed" : "failed";
}

export type CallController = {
  getState(): CallState;
  subscribe(listener: () => void): () => void;
  /** Tap on Call free / Call again / Try again. */
  call(): void;
  /** The red End call button. Before the company's phone rings, it just stops and closes. */
  hangUp(): void;
  toggleMute(): void;
  /** Close the screen (after the call, or to give up). */
  close(): void;
};

export function createCallController(deps: CallDeps): CallController {
  let state: CallState = IDLE;
  const listeners = new Set<() => void>();
  // Each tap is one run; anything that answers for an older run is ignored.
  let run = 0;
  let device: VoiceDeviceLike | null = null;
  let current: VoiceCallLike | null = null;
  let acceptedAt = 0;
  let rang = false;
  let ending = false;
  let cancels: (() => void)[] = [];
  let tickCancel: (() => void) | null = null;

  function set(next: Partial<CallState>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  }

  function clearTimers() {
    cancels.forEach((cancel) => cancel());
    cancels = [];
    tickCancel?.();
    tickCancel = null;
  }

  function guard(ms: number, fn: () => void) {
    cancels.push(deps.after(ms, fn));
  }

  function teardown() {
    clearTimers();
    const call = current;
    const dev = device;
    current = null;
    device = null;
    try { call?.disconnect(); } catch { /* already gone */ }
    try { dev?.destroy(); } catch { /* already gone */ }
  }

  function talkedSeconds(): number {
    return acceptedAt ? Math.max(0, Math.floor((deps.now() - acceptedAt) / 1000)) : 0;
  }

  function tick(mine: number) {
    if (mine !== run || state.phase !== "in_call") return;
    const seconds = talkedSeconds();
    set({ seconds, oneMinuteLeft: oneMinuteLeft(seconds, state.maxSeconds) });
    // Twilio ends the call at the limit (Dial timeLimit); this side stops a moment later if it did not.
    if (state.maxSeconds > 0 && seconds >= state.maxSeconds + 5) {
      finish(mine);
      return;
    }
    tickCancel = deps.after(1000, () => tick(mine));
  }

  async function check(mine: number, callId: string): Promise<CallCheck | null> {
    for (let attempt = 0; attempt < CHECK_TRIES; attempt += 1) {
      if (attempt > 0) await new Promise<void>((resolve) => { cancels.push(deps.after(CHECK_GAP_MS, resolve)); });
      if (mine !== run) return null;
      try {
        const answer = await Promise.race([
          deps.getCall(callId),
          new Promise<never>((_, reject) => { cancels.push(deps.after(CHECK_CALL_TIMEOUT_MS, () => reject(new Error("timeout")))); }),
        ]);
        const read = readCallCheck(answer);
        if (read.status === "answered" || read.status === "missed") return read;
      } catch {
        // Try again; after the last try this side's own view decides.
      }
    }
    return null;
  }

  /** The call is over (hung up by either side, or lost): ask the server how it went. */
  function finish(mine: number) {
    if (mine !== run || ending) return;
    ending = true;
    const seconds = talkedSeconds();
    const saw = { accepted: acceptedAt > 0, rang };
    const callId = state.callId;
    teardown();
    set({ phase: "checking", seconds, muted: false, oneMinuteLeft: false });
    // The check itself always ends: at most CHECK_TRIES answers, each with its own timeout.
    void check(mine, callId).then((result) => {
      if (mine !== run) return;
      const phase = finalPhase(result, saw);
      set({ phase, seconds: phase === "ended" ? (result?.status === "answered" && result.seconds > 0 ? result.seconds : seconds) : seconds });
    });
  }

  function fail(mine: number, phase: CallPhase, reason?: CallErrorKey) {
    if (mine !== run || ending) return;
    // Ending first: the hang-up below fires "disconnect", which must not turn this screen into a check.
    ending = true;
    teardown();
    set({ phase, muted: false, oneMinuteLeft: false, ...(reason ? { reason } : {}) });
  }

  async function begin(mine: number) {
    // 1. The microphone, asked on the tap. A question nobody answers ends as "not allowed".
    let micResolved = false;
    guard(MIC_SAFETY_MS, () => { if (!micResolved) fail(mine, "mic_denied"); });
    let allowed = false;
    try {
      allowed = await deps.askMicrophone();
    } catch {
      allowed = false;
    }
    micResolved = true;
    if (mine !== run) return;
    if (!allowed) {
      fail(mine, "mic_denied");
      return;
    }

    // 2. Start (the server checks the switch, the daily minutes and the company), then the SDK and the device.
    let connected = false;
    guard(CONNECT_SAFETY_MS, () => { if (!connected && !rang && !acceptedAt) fail(mine, "failed"); });
    let started: StartCallAnswer;
    try {
      started = await deps.start();
    } catch (error) {
      const key = callErrorKey(error);
      if (key === "request_closed" || key === "international_number" || key === "no_customer_phone") {
        fail(mine, "refused", key);
        return;
      }
      fail(mine, key === "minutes_used" ? "minutes_used" : key === "calls_off" ? "calls_off" : key === "signin" ? "signin" : "failed");
      return;
    }
    if (mine !== run) return;
    set({ callId: started.callId, maxSeconds: started.maxSeconds });

    let call: VoiceCallLike;
    try {
      const made = await deps.createDevice(started.token);
      if (mine !== run) {
        try { made.destroy(); } catch { /* gone */ }
        return;
      }
      device = made;
      made.on?.("error", (error: unknown) => {
        if (mine !== run) return;
        if (MIC_ERROR_CODES.has(errorCode(error))) fail(mine, "mic_denied");
        else if (!acceptedAt) fail(mine, "failed");
      });
      call = await made.connect({ params: { callId: started.callId } });
    } catch (error) {
      fail(mine, MIC_ERROR_CODES.has(errorCode(error)) ? "mic_denied" : "failed");
      return;
    }
    if (mine !== run) {
      try { call.disconnect(); } catch { /* gone */ }
      return;
    }
    connected = true;
    current = call;

    call.on("ringing", () => {
      if (mine !== run || acceptedAt) return;
      rang = true;
      set({ phase: "ringing" });
      guard(RING_SAFETY_MS, () => { if (mine === run && !acceptedAt && !ending) finish(mine); });
    });
    call.on("accept", () => {
      if (mine !== run || acceptedAt) return;
      acceptedAt = deps.now();
      set({ phase: "in_call", seconds: 0, oneMinuteLeft: false });
      tickCancel = deps.after(1000, () => tick(mine));
    });
    const over = () => finish(mine);
    call.on("disconnect", over);
    call.on("cancel", over);
    call.on("reject", over);
    call.on("error", (error: unknown) => {
      if (mine !== run || ending) return;
      if (acceptedAt || rang) finish(mine);
      else fail(mine, MIC_ERROR_CODES.has(errorCode(error)) ? "mic_denied" : "failed");
    });
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    call() {
      if (state.phase === "connecting" || state.phase === "ringing" || state.phase === "in_call" || state.phase === "checking") return;
      run += 1;
      teardown();
      acceptedAt = 0;
      rang = false;
      ending = false;
      state = { ...IDLE };
      set({ phase: "connecting" });
      void begin(run);
    },
    hangUp() {
      const mine = run;
      if (state.phase === "connecting" && !rang) {
        // Nothing rang yet: stop and close, no screen after.
        run += 1;
        teardown();
        set({ ...IDLE });
        return;
      }
      if (state.phase !== "ringing" && state.phase !== "in_call") return;
      const call = current;
      try { call?.disconnect(); } catch { /* gone */ }
      // The SDK says "disconnect" right after; if it does not, finish anyway.
      guard(HANGUP_SAFETY_MS, () => finish(mine));
    },
    toggleMute() {
      if (!current || state.phase !== "in_call" && state.phase !== "ringing") return;
      const next = !state.muted;
      try { current.mute(next); } catch { return; }
      set({ muted: next });
    },
    close() {
      run += 1;
      teardown();
      set({ ...IDLE });
    },
  };
}
