import assert from "node:assert/strict";
import test from "node:test";

import {
  CHECK_GAP_MS,
  CONNECT_SAFETY_MS,
  HANGUP_SAFETY_MS,
  MIC_SAFETY_MS,
  RING_SAFETY_MS,
  createCallController,
  finalPhase,
  type CallDeps,
  type VoiceCallLike,
  type VoiceDeviceLike,
} from "./laawol-call-controller.ts";

// One call through Laawol, driven with a fake Twilio device and a fake clock (docs/LAAWOL_CALLS.md).

type Timer = { at: number; fn: () => void; live: boolean };

class FakeCall implements VoiceCallLike {
  handlers = new Map<string, ((...args: unknown[]) => void)[]>();
  muted = false;
  disconnected = 0;
  /** A real SDK says "disconnect" when this side hangs up; set false to test the safety timer. */
  echoDisconnect = true;
  on(event: string, listener: (...args: unknown[]) => void) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), listener]);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    (this.handlers.get(event) ?? []).forEach((listener) => listener(...args));
  }
  disconnect() {
    this.disconnected += 1;
    if (this.echoDisconnect && this.disconnected === 1) this.emit("disconnect");
  }
  mute(shouldMute?: boolean) {
    this.muted = shouldMute !== false;
  }
}

class FakeDevice implements VoiceDeviceLike {
  call = new FakeCall();
  destroyed = 0;
  params: Record<string, string> | null = null;
  connectFails: unknown = null;
  async connect(options: { params: Record<string, string> }) {
    this.params = options.params;
    if (this.connectFails) throw this.connectFails;
    return this.call;
  }
  destroy() {
    this.destroyed += 1;
  }
}

function harness(overrides: Partial<CallDeps> & { checks?: unknown[] } = {}) {
  let now = 1_000_000;
  const timers: Timer[] = [];
  const device = new FakeDevice();
  const checks = [...(overrides.checks ?? [])];
  const asked: string[] = [];
  const deps: CallDeps = {
    askMicrophone: async () => true,
    start: async () => ({ callId: "call-1", token: "tok", identity: "c_u1", maxSeconds: 900 }),
    createDevice: async () => device,
    getCall: async (callId) => {
      asked.push(callId);
      return checks.length ? checks.shift() : { status: "ringing" };
    },
    now: () => now,
    after(ms, fn) {
      const timer = { at: now + ms, fn, live: true };
      timers.push(timer);
      return () => { timer.live = false; };
    },
    ...overrides,
  };
  const controller = createCallController(deps);
  const flush = async () => {
    for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
  };
  /** Moves the clock, running due timers in order, letting promises settle between them. */
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      await flush();
      const due = timers.filter((t) => t.live && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      now = due.at;
      due.live = false;
      due.fn();
    }
    now = end;
    await flush();
  };
  return { controller, device, deps, flush, advance, asked, phase: () => controller.getState().phase };
}

test("answered: connecting, ringing, a timer, then Call ended with the server's length", async () => {
  const h = harness({ checks: [{ status: "ringing" }, { status: "answered", seconds: 125 }] });
  h.controller.call();
  assert.equal(h.phase(), "connecting");
  await h.flush();
  assert.deepEqual(h.device.params, { callId: "call-1" });
  assert.equal(h.phase(), "connecting");
  h.device.call.emit("ringing");
  assert.equal(h.phase(), "ringing");
  h.device.call.emit("accept");
  assert.equal(h.phase(), "in_call");
  await h.advance(3_000);
  assert.equal(h.controller.getState().seconds, 3);
  h.controller.toggleMute();
  assert.equal(h.device.call.muted, true);
  assert.equal(h.controller.getState().muted, true);
  h.controller.hangUp();
  assert.equal(h.phase(), "checking");
  assert.equal(h.device.destroyed, 1);
  await h.advance(CHECK_GAP_MS * 3);
  assert.equal(h.phase(), "ended");
  assert.equal(h.controller.getState().seconds, 125);
  assert.deepEqual(h.asked, ["call-1", "call-1"]);
});

test("missed: it rang, nobody answered, the server says missed", async () => {
  const h = harness({ checks: [{ status: "missed", seconds: 0 }] });
  h.controller.call();
  await h.flush();
  h.device.call.emit("ringing");
  h.device.call.emit("disconnect");
  await h.advance(100);
  assert.equal(h.phase(), "missed");
  assert.equal(h.controller.getState().callId, "call-1");
});

test("after hang-up the server is asked at most three times, a second apart, and the screen always resolves", async () => {
  const h = harness({ getCall: async () => { throw new Error("offline"); } });
  h.controller.call();
  await h.flush();
  h.device.call.emit("ringing");
  h.device.call.emit("disconnect");
  await h.advance(10_000);
  // Rang but no word from the server: the No-answer screen.
  assert.equal(h.phase(), "missed");

  let calls = 0;
  const silent = harness({ getCall: () => { calls += 1; return new Promise(() => undefined); } });
  silent.controller.call();
  await silent.flush();
  silent.device.call.emit("ringing");
  silent.device.call.emit("accept");
  await silent.advance(4_000);
  silent.device.call.emit("disconnect");
  await silent.advance(30_000);
  assert.equal(calls, 3);
  assert.equal(silent.phase(), "ended");
  assert.equal(silent.controller.getState().seconds, 4);
});

test("the microphone refused, or never answered, shows Allow the microphone", async () => {
  const h = harness({ askMicrophone: async () => false });
  h.controller.call();
  await h.flush();
  assert.equal(h.phase(), "mic_denied");

  const never = harness({ askMicrophone: () => new Promise(() => undefined) });
  never.controller.call();
  await never.advance(MIC_SAFETY_MS);
  assert.equal(never.phase(), "mic_denied");

  // Twilio's own refusal (31401) reads the same.
  const sdk = harness();
  sdk.device.connectFails = Object.assign(new Error("denied"), { code: 31401 });
  sdk.controller.call();
  await sdk.flush();
  assert.equal(sdk.phase(), "mic_denied");
});

test("refusals from startLaawolCall: today's minutes used, the switch off, anything else", async () => {
  const used = harness({ start: async () => { throw Object.assign(new Error("minutes_used"), { code: "functions/resource-exhausted" }); } });
  used.controller.call();
  await used.flush();
  assert.equal(used.phase(), "minutes_used");

  const off = harness({ start: async () => { throw Object.assign(new Error("calls_off"), { code: "functions/failed-precondition" }); } });
  off.controller.call();
  await off.flush();
  assert.equal(off.phase(), "calls_off");

  const broken = harness({ start: async () => { throw Object.assign(new Error("x"), { code: "functions/not-found" }); } });
  broken.controller.call();
  await broken.flush();
  assert.equal(broken.phase(), "failed");
});

test("refusals from startCustomerCall keep their reason; Try again starts clean (docs/CALL_CUSTOMER.md)", async () => {
  for (const reason of ["request_closed", "international_number", "no_customer_phone"] as const) {
    let tries = 0;
    const h = harness({
      start: async () => {
        tries += 1;
        if (tries === 1) throw Object.assign(new Error(reason), { code: "functions/failed-precondition" });
        return { callId: "call-2", token: "tok", identity: "c_staff", maxSeconds: 900 };
      },
    });
    h.controller.call();
    await h.flush();
    assert.equal(h.phase(), "refused", reason);
    assert.equal(h.controller.getState().reason, reason);
    assert.equal(h.device.params, null, "no call is placed");
    h.controller.call();
    assert.equal(h.controller.getState().reason, undefined);
    await h.flush();
    assert.deepEqual(h.device.params, { callId: "call-2" });
  }
});

test("could not connect: the SDK fails to load, or nothing happens within the safety time", async () => {
  const noSdk = harness({ createDevice: async () => { throw new Error("chunk failed"); } });
  noSdk.controller.call();
  await noSdk.flush();
  assert.equal(noSdk.phase(), "failed");

  const stuck = harness({ createDevice: () => new Promise(() => undefined) });
  stuck.controller.call();
  await stuck.advance(CONNECT_SAFETY_MS);
  assert.equal(stuck.phase(), "failed");

  // An error before anyone answered, without ringing: could not connect, and Try again starts over.
  const h = harness();
  h.controller.call();
  await h.flush();
  h.device.call.emit("error", { code: 31005 });
  assert.equal(h.phase(), "failed");
  assert.equal(h.device.call.disconnected, 1);
  h.controller.call();
  assert.equal(h.phase(), "connecting");
});

test("ringing outlasts the company's 18 s plus Laawol's 25 s fallback", () => {
  assert.ok(RING_SAFETY_MS >= 55_000, String(RING_SAFETY_MS));
});

test("ringing that never ends is given up on, and asked about", async () => {
  const h = harness({ checks: [{ status: "missed" }] });
  h.controller.call();
  await h.flush();
  h.device.call.emit("ringing");
  await h.advance(RING_SAFETY_MS + 100);
  assert.equal(h.phase(), "missed");
});

test("End call before it rings stops and closes; a hang-up the SDK never confirms still finishes", async () => {
  const h = harness();
  h.controller.call();
  await h.flush();
  h.controller.hangUp();
  assert.equal(h.phase(), "idle");
  assert.equal(h.device.destroyed, 1);

  const quiet = harness({ checks: [{ status: "answered", seconds: 9 }] });
  quiet.controller.call();
  await quiet.flush();
  quiet.device.call.echoDisconnect = false;
  quiet.device.call.emit("ringing");
  quiet.device.call.emit("accept");
  quiet.controller.hangUp();
  assert.equal(quiet.phase(), "in_call");
  await quiet.advance(HANGUP_SAFETY_MS + 100);
  assert.equal(quiet.phase(), "ended");
  assert.equal(quiet.controller.getState().seconds, 9);
});

test("the last minute is flagged, and the call stops itself past its limit", async () => {
  const h = harness({ start: async () => ({ callId: "c2", token: "t", identity: "c_u1", maxSeconds: 120 }), checks: [{ status: "answered", seconds: 120 }] });
  h.controller.call();
  await h.flush();
  h.device.call.echoDisconnect = false;
  h.device.call.emit("accept");
  await h.advance(59_000);
  assert.equal(h.controller.getState().oneMinuteLeft, false);
  await h.advance(1_000);
  assert.equal(h.controller.getState().oneMinuteLeft, true);
  await h.advance(70_000);
  assert.equal(h.phase(), "ended");
});

test("closing mid-call hangs up and late answers are ignored", async () => {
  const h = harness();
  h.controller.call();
  await h.flush();
  h.device.call.emit("ringing");
  h.controller.close();
  assert.equal(h.phase(), "idle");
  assert.equal(h.device.call.disconnected, 1);
  h.device.call.emit("accept");
  await h.advance(5_000);
  assert.equal(h.phase(), "idle");
});

test("the final screen: the server decides, else what this side saw", () => {
  assert.equal(finalPhase({ status: "answered", seconds: 3, businessName: "" }, { accepted: false, rang: true }), "ended");
  assert.equal(finalPhase({ status: "missed", seconds: 0, businessName: "" }, { accepted: false, rang: true }), "missed");
  assert.equal(finalPhase(null, { accepted: true, rang: true }), "ended");
  assert.equal(finalPhase(null, { accepted: false, rang: true }), "missed");
  assert.equal(finalPhase(null, { accepted: false, rang: false }), "failed");
});
