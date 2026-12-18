/**
 * The business's bargaining setting (docs/ASK_DISCOUNT.md section 1) and the
 * launch notice. Kept free of other lib imports so package-requests.ts can use
 * it for the request settings without a cycle.
 */

type Lang = "en" | "fr";

function row(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// ---------------------------------------------------------------------------
// The business's setting (docs/ASK_DISCOUNT.md section 1).
// ---------------------------------------------------------------------------

export type BargainSettings = { on: boolean; maxPercent: number };

export const BARGAIN_PERCENTS = [5, 10, 15, 20, 25, 30, 40, 50] as const;
export const DEFAULT_BARGAIN: BargainSettings = { on: true, maxPercent: 10 };

/** `packageRequestSettings.bargain`; a business that never set it gets on / 10. */
export function bargainSettingsOf(settings: unknown): BargainSettings {
  const raw = row(row(settings).bargain);
  const percent = Number(raw.maxPercent);
  return {
    on: typeof raw.on === "boolean" ? raw.on : DEFAULT_BARGAIN.on,
    maxPercent: (BARGAIN_PERCENTS as readonly number[]).includes(percent) ? percent : DEFAULT_BARGAIN.maxPercent,
  };
}

/** The server refuses anything but a boolean and 5..50 (`bargain_setting_invalid`). */
export function bargainSettingProblems(value: BargainSettings): string[] {
  const percent = Number(value.maxPercent);
  const ok = typeof value.on === "boolean" && Number.isInteger(percent) && percent >= 5 && percent <= 50;
  return ok ? [] : ["bargain_setting_invalid"];
}

export function bargainSettingsPayload(value: BargainSettings): BargainSettings {
  return { on: value.on === true, maxPercent: Number(value.maxPercent) };
}

export function percentOptionText(percent: number): string {
  return `${percent}%`;
}

export const BARGAIN_NOTICE_KEY = "laawol.bargainNotice.dismissed";

export function bargainNoticeText(maxPercent: number, lang: Lang): string {
  return lang === "fr"
    ? `Les clients peuvent maintenant vous demander jusqu’à ${maxPercent} % de rabais. Changez-le ou désactivez-le ici.`
    : `Customers can now ask you for up to ${maxPercent}% off. Change it or switch it off here.`;
}

/** Whether this browser already dismissed the launch notice (storage that throws counts as not dismissed). */
export function noticeDismissed(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(BARGAIN_NOTICE_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissNotice(storage: Pick<Storage, "setItem"> | null): void {
  try {
    storage?.setItem(BARGAIN_NOTICE_KEY, "1");
  } catch {
    // A blocked or full storage: the notice shows again next time, nothing else breaks.
  }
}


/** A request whose customer asked for a better price and is waiting for the answer (`bargain.state === "waiting"`). */
export function bargainIsWaiting(requestRow: unknown): boolean {
  return row(row(requestRow).bargain).state === "waiting";
}

/** When that ask was made (ms), 0 when unknown. */
export function bargainAskedAtMs(requestRow: unknown): number {
  const n = Number(row(row(requestRow).bargain).askedAtMs);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
