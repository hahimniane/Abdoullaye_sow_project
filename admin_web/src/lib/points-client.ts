import { httpsCallable } from "firebase/functions";

import { functions } from "@/lib/firebase";
import {
  INVITE_CODE_STORAGE_KEY,
  parsePointsAccount,
  readStoredInvite,
  serializeStoredInvite,
  type PointsAccount,
} from "@/lib/points";

/**
 * The signed-in customer's points. `failed` is true when the call itself
 * failed (so nothing is known); account is null when the program is off.
 * A guest (anonymous) session never calls the server and shows nothing.
 */
export async function loadMyPointsChecked(
  user?: { isAnonymous?: boolean } | null,
): Promise<{ account: PointsAccount | null; failed: boolean }> {
  if (user?.isAnonymous === true) return { account: null, failed: false };
  try {
    const result = await httpsCallable<Record<string, never>, unknown>(functions, "getMyPoints")({});
    return { account: parsePointsAccount(result.data), failed: false };
  } catch {
    return { account: null, failed: true };
  }
}

/** The signed-in customer's points; null when the program is off, for a guest, or when the call fails. */
export async function loadMyPoints(user?: { isAnonymous?: boolean } | null): Promise<PointsAccount | null> {
  return (await loadMyPointsChecked(user)).account;
}

const INVITE_SESSION_KEY = "laawol.inviteSession";

/** An id for this browser tab's session; the invite code is only used by the session that opened the link. */
function inviteSessionId() {
  try {
    let id = window.sessionStorage.getItem(INVITE_SESSION_KEY);
    if (!id) {
      id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(INVITE_SESSION_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

/** Keeps a friend's invite code for after sign-in. */
export function rememberInviteCode(code: string) {
  const session = inviteSessionId();
  if (!session) return;
  try {
    window.localStorage.setItem(INVITE_CODE_STORAGE_KEY, serializeStoredInvite(code, Date.now(), session));
  } catch {
    // Private mode: the code is simply not kept.
  }
}

/** The kept code for this session, "" when none, too old or left by another session. */
export function storedInviteCode() {
  try {
    return readStoredInvite(window.localStorage.getItem(INVITE_CODE_STORAGE_KEY), Date.now(), inviteSessionId());
  } catch {
    return "";
  }
}

export function forgetInviteCode() {
  try {
    window.localStorage.removeItem(INVITE_CODE_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Uses a friend's invite code. Throws the server's refusal. */
export async function redeemInviteCode(code: string): Promise<{ ok: boolean; inviterName: string }> {
  const result = await httpsCallable<{ code: string }, { ok?: boolean; inviterName?: string }>(
    functions,
    "usePointsInviteCode",
  )({ code });
  return { ok: result.data?.ok === true, inviterName: String(result.data?.inviterName ?? "") };
}
