import { LANG_SWITCH_EVENT } from "./package-draft-store.ts";
import { storeLanguage, type SupportedLanguage } from "./language.ts";

/**
 * Switches the page language. The page reloads (the French text is written
 * into the page by the translation engine, so English cannot be put back
 * without it), so anything that must survive hears LANG_SWITCH_EVENT first
 * and saves itself (the request form keeps its draft and its step).
 * With site storage blocked the choice cannot survive a reload: nothing happens.
 */
export function switchLanguage(next: SupportedLanguage): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.dispatchEvent(new Event(LANG_SWITCH_EVENT));
  } catch {
    // A listener failing must never stop the switch.
  }
  if (!storeLanguage(next)) return false;
  // A `?lang=` in the address would win again after the reload: drop only that parameter.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.delete("lang");
      window.history.replaceState(window.history.state, "", url.toString());
    }
  } catch {
    // The address stays; the saved choice still applies unless the link says otherwise.
  }
  window.location.reload();
  return true;
}
