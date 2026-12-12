import { httpsCallable } from "firebase/functions";

import { functions } from "@/lib/firebase";
import { parsePointsAccount, type PointsAccount } from "@/lib/points";

/** The signed-in customer's points; null when the program is off or the call fails. */
export async function loadMyPoints(): Promise<PointsAccount | null> {
  try {
    const result = await httpsCallable<Record<string, never>, unknown>(functions, "getMyPoints")({});
    return parsePointsAccount(result.data);
  } catch {
    return null;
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
