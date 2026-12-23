"use client";

import { MessageCircle, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";

import { REQUEST_HELP_WHATSAPP_URL, speechLang, speechSafetyMs, speechText } from "@/lib/request-step-screens";

/**
 * What every question screen of "Send a package" has, as in the app (lib/widgets/request_step_widgets.dart):
 * "Listen" beside "Step N of M", and "Need help? Message us on WhatsApp" at the bottom. Most customers do not
 * read well: the question can be heard.
 */

/** The text of a screen that Listen reads: its heading, its short line and anything marked `data-speak`, in order. */
const SPOKEN = "h2, .pkr-lede, [data-speak]";

function speechAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

/**
 * "Listen": reads the screen's question aloud with the browser's own voice, in the page's language (the words
 * are read from the screen as shown, so French reads the French). Hidden where the browser has no voice.
 * `screen` changing (another step) stops a reading.
 */
export function ListenButton({ scope, lang, screen }: { scope: RefObject<HTMLElement | null>; lang: string; screen: string }) {
  const [available, setAvailable] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const safety = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The reading on now: an older one's late "ended" (after cancel) must not stop the new one.
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    setAvailable(speechAvailable());
  }, []);

  // Another screen (or leaving the form) stops the reading.
  useEffect(() => {
    return () => {
      clearTimeout(safety.current);
      current.current = null;
      if (speechAvailable()) window.speechSynthesis.cancel();
      setSpeaking(false);
    };
  }, [screen]);

  if (!available) return null;

  function stop() {
    current.current = null;
    clearTimeout(safety.current);
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function listen() {
    if (speaking) {
      stop();
      return;
    }
    const nodes = scope.current ? Array.from(scope.current.querySelectorAll<HTMLElement>(SPOKEN)) : [];
    // A part inside another spoken part is read once, with it.
    const text = speechText(nodes.filter((node) => !nodes.some((other) => other !== node && other.contains(node))).map((node) => node.innerText || node.textContent));
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLang(lang);
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang === "fr" ? "fr" : "en"));
    if (voice) utterance.voice = voice;
    utterance.rate = 0.95;
    const done = () => {
      if (current.current !== utterance) return;
      current.current = null;
      clearTimeout(safety.current);
      setSpeaking(false);
    };
    utterance.onend = done;
    utterance.onerror = done;
    window.speechSynthesis.cancel();
    current.current = utterance;
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
    // Some browsers never say the reading ended: the button never stays on "Stop".
    clearTimeout(safety.current);
    safety.current = setTimeout(() => setSpeaking(false), speechSafetyMs(text));
  }

  return (
    <button aria-pressed={speaking} className={`pkr-listen ${speaking ? "active" : ""}`} onClick={listen} type="button">
      {speaking ? <Square aria-hidden="true" size={16} /> : <Volume2 aria-hidden="true" size={18} />}
      <span>{speaking ? "Stop" : "Listen"}</span>
    </button>
  );
}

/** "Need help? Message us on WhatsApp": Laawol's own WhatsApp chat (the number only). */
export function RequestHelpLine() {
  return (
    <p className="pkr-help">
      <a href={REQUEST_HELP_WHATSAPP_URL} rel="noopener noreferrer" target="_blank">
        <MessageCircle aria-hidden="true" size={18} />
        <span>Need help? Message us on WhatsApp</span>
      </a>
    </p>
  );
}
