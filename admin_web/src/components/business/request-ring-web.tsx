"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { currentLanguage } from "@/lib/format";
import { moreRingingText, newRingingIds, REQUEST_SOUND_URL, requestNotificationTag, RING_LIMIT_MS, RING_SILENCE_EVENT, ringingTitle, ringShouldStop, ringSoundShouldPlay } from "@/lib/request-ring";
import { waitingItems } from "@/lib/waiting-requests";

// A new package request rings in the open console (functions/request_ring.js):
// a short normal notification ding once per new request (never a phone-call
// ring, docs/REQUEST_REMINDERS.md §1), a bar above every page for up to
// a minute, the tab
// title and a computer notification. Opening it here or on any phone stops it.
// Names and counts are written per language (data-no-translate); fixed words
// go through french-dom.

const lang = (): "en" | "fr" => (currentLanguage() === "fr" ? "fr" : "en");

type Props = {
  rows: readonly unknown[];
  /** True until the first list arrived: what is there then never rings. */
  loading: boolean;
  onOpen: (requestId: string) => void;
};

type Ringing = { id: string; startedMs: number };

export function RequestRingWeb({ rows, loading, onOpen }: Props) {
  const l = lang();
  const previous = useRef<Set<string> | null>(null);
  const [ringing, setRinging] = useState<Ringing[]>([]);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const baseTitle = useRef("");
  const items = useMemo(() => waitingItems(rows, l), [rows, l]);

  // New requests start ringing.
  useEffect(() => {
    // The list while loading is not "before": wait for the first real one.
    if (loading) return;
    const now = Date.now();
    const fresh = newRingingIds(previous.current, rows, now);
    previous.current = new Set(rows.map((row) => String((row as Record<string, unknown>)?.id ?? "")));
    if (fresh.length === 0) return;
    setRinging((current) => [...current, ...fresh.filter((id) => !current.some((r) => r.id === id)).map((id) => ({ id, startedMs: now }))]);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const item = waitingItems(rows, l).find((i) => i.id === fresh[0]);
      try {
        const note = new Notification(l === "fr" ? "Nouvelle demande d'envoi" : "New package request", {
          body: item ? [item.who, item.what, item.code].filter(Boolean).join(" · ") : "",
          // The same tag as the phone pushes: a newer one replaces this one.
          tag: requestNotificationTag(fresh[0]),
        });
        note.onclick = () => {
          window.focus();
          onOpen(fresh[0]);
          note.close();
        };
      } catch {
        // Some browsers only allow notifications from a service worker.
      }
    }
  }, [rows, loading, l, onOpen]);

  // The waiting-requests pop-up was answered ("Answer now" or "Later").
  useEffect(() => {
    const quiet = () => setRinging([]);
    window.addEventListener(RING_SILENCE_EVENT, quiet);
    return () => window.removeEventListener(RING_SILENCE_EVENT, quiet);
  }, []);

  // Stopped elsewhere, gone, or a minute passed: the bar goes away.
  useEffect(() => {
    if (ringing.length === 0) return undefined;
    const check = () => {
      const now = Date.now();
      setRinging((current) => {
        const kept = current.filter((r) => !ringShouldStop(r.id, rows, r.startedMs, now));
        return kept.length === current.length ? current : kept;
      });
    };
    check();
    const timer = window.setInterval(check, 1000);
    return () => window.clearInterval(timer);
  }, [ringing.length, rows]);

  // The ding plays once each time a new request starts ringing (no loop).
  const active = ringing.length > 0;
  const ringCount = useRef(0);
  useEffect(() => {
    const previousCount = ringCount.current;
    ringCount.current = ringing.length;
    if (!ringSoundShouldPlay(previousCount, ringing.length)) return;
    if (!audio.current) {
      audio.current = new Audio(REQUEST_SOUND_URL);
      audio.current.loop = false;
    }
    const sound = audio.current;
    sound.currentTime = 0;
    sound.play().then(() => setSoundBlocked(false)).catch(() => setSoundBlocked(true));
  }, [ringing.length]);
  // The tab title follows "is anything ringing"; going quiet stops the sound.
  useEffect(() => {
    if (!active) return undefined;
    baseTitle.current = document.title.replace(/^\(\d+\) [^·]+· /, "");
    return () => {
      audio.current?.pause();
      document.title = baseTitle.current;
    };
  }, [active]);
  useEffect(() => {
    if (active) document.title = ringingTitle(baseTitle.current || document.title, ringing.length, l);
  }, [active, ringing.length, l]);

  if (!active) return null;
  const first = items.find((i) => i.id === ringing[0].id);
  const silence = () => setRinging([]);
  const open = () => {
    const id = ringing[0].id;
    setRinging((current) => current.filter((r) => r.id !== id));
    onOpen(id);
  };
  const turnOnSound = () => {
    audio.current?.play().then(() => setSoundBlocked(false)).catch(() => undefined);
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => undefined);
    }
  };
  return (
    <div className="rr-bar" role="alert">
      <BellRing aria-hidden="true" className="rr-bell" size={20} />
      <span className="wr-bar-text">
        <strong>New package request</strong>{" "}
        {first && <span data-no-translate>{[first.who, first.what, first.code].filter(Boolean).join(" · ")}</span>}
        {ringing.length > 1 && <strong className="rr-more" data-no-translate> {moreRingingText(ringing.length, l)}</strong>}
      </span>
      {soundBlocked && <button className="rr-btn-ghost" onClick={turnOnSound} type="button">Turn on sound</button>}
      <button className="rr-btn-ghost" onClick={silence} type="button">Silence</button>
      <button className="rr-btn" onClick={open} type="button">Open request</button>
    </div>
  );
}

export { RING_LIMIT_MS };
