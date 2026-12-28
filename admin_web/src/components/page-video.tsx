"use client";

// "How this page works" page videos (docs/PAGE_VIDEOS.md): the provider that
// turns them on for customers and guests, the "Watch how" pill, and the
// pop-up. The decisions live in lib/page-videos.ts.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Play, Volume2, X } from "lucide-react";

import { trackPageVideo } from "@/lib/customer-analytics-events";
import { currentWebLanguage } from "@/lib/language";
import {
  PAGE_VIDEO_CLOSE_EVENT,
  PAGE_VIDEO_COPY,
  PAGE_VIDEO_MANIFEST_TIMEOUT_MS,
  PAGE_VIDEO_MANIFEST_URL,
  PAGE_VIDEO_OPEN_EVENT,
  PAGE_VIDEO_START_TIMEOUT_MS,
  PAGE_VIDEO_WAIT_POLL_MS,
  clipFor,
  formatClock,
  pageVideoCloseProps,
  pageVideoLang,
  pageVideoOpenProps,
  parseManifest,
  progressFraction,
  readSeen,
  shouldAutoOpen,
  writeSeen,
  type PageVideoHow,
  type PageVideoId,
  type PageVideoManifest,
  type PageVideoSource,
} from "@/lib/page-videos";

// ---- Turned on only inside the customer site --------------------------------

const PageVideosEnabled = createContext(false);

/**
 * Wraps the customer console and the guest service pages. `enabled` is false
 * for staff, owners and admins (a staff member scanning a label lands on the
 * guest tracking page too). Outside a provider nothing ever shows.
 */
export function PageVideosProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <PageVideosEnabled.Provider value={enabled}>{children}</PageVideosEnabled.Provider>;
}

// ---- The manifest: once per page load, failures included ---------------------

let manifestOnce: Promise<PageVideoManifest | null> | null = null;

/** The clip list, fetched once per page load (no-cache). Any failure = null, kept for the page load. */
export function loadPageVideoManifest(): Promise<PageVideoManifest | null> {
  if (manifestOnce) return manifestOnce;
  manifestOnce = (async () => {
    if (typeof fetch !== "function") return null;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), PAGE_VIDEO_MANIFEST_TIMEOUT_MS);
    try {
      const response = await fetch(PAGE_VIDEO_MANIFEST_URL, { cache: "no-store", signal: controller?.signal });
      if (!response.ok) return null;
      return parseManifest(await response.json());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  return manifestOnce;
}

function usePageVideoManifest(enabled: boolean): PageVideoManifest | null {
  const [manifest, setManifest] = useState<PageVideoManifest | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    void loadPageVideoManifest().then((value) => {
      if (live) setManifest(value);
    });
    return () => {
      live = false;
    };
  }, [enabled]);
  return manifest;
}

function localStorageOrNull(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** One pop-up on screen at a time, whichever page asked first. */
let dialogOpen = false;

/** Another pop-up is showing (a sign-in sheet, a confirm): an aria-modal that is not ours and does not hold this page. */
function anotherPopupShowing(anchor: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false;
  const modals = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'));
  return modals.some((modal) => !modal.hasAttribute("data-page-video-dialog") && !(anchor && modal.contains(anchor)));
}

// ---- The pill + the pop-up ----------------------------------------------------

/**
 * Put once at the top of a customer page, near its title. Shows the "Watch
 * how" pill when the manifest lists this page's web clip in the page's
 * language, and opens the clip by itself the first time (per version).
 * Renders nothing when there is no clip, outside the customer site, or when
 * the manifest failed.
 */
export function PageVideo({ pageId, className = "", row = false, autoOpen = true }: {
  pageId: PageVideoId | null;
  className?: string;
  /** Put the pill on its own line, right-aligned (pages with no row to sit in). */
  row?: boolean;
  /** False where another page's clip already opens by itself on the same screen: pill only. */
  autoOpen?: boolean;
}) {
  const enabled = useContext(PageVideosEnabled);
  const manifest = usePageVideoManifest(enabled && pageId !== null);
  const lang = pageVideoLang(currentWebLanguage());
  const source = enabled && pageId ? clipFor(manifest, pageId, "web", lang) : null;
  const [open, setOpen] = useState<PageVideoHow | null>(null);
  const pill = useRef<HTMLButtonElement | null>(null);
  const anchor = useRef<HTMLSpanElement | null>(null);
  // This page holds the one pop-up slot (taken before the pop-up renders, so two pages cannot both open).
  const claimed = useRef(false);
  const claim = useCallback(() => {
    if (dialogOpen) return false;
    dialogOpen = true;
    claimed.current = true;
    return true;
  }, []);
  const release = useCallback(() => {
    if (!claimed.current) return;
    claimed.current = false;
    dialogOpen = false;
  }, []);
  useEffect(() => release, [release]);
  const sourceKey = source ? `${source.pageId}:${source.v}:${source.url}` : "";

  // Opens by itself once per version; waits while another pop-up is showing.
  // Leaving the page first cancels it (it opens on the next visit instead).
  useEffect(() => {
    if (!source || open || !autoOpen) return undefined;
    if (!shouldAutoOpen(source.pageId, manifest, readSeen(localStorageOrNull()), lang)) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const tryOpen = () => {
      if (!live) return;
      if (dialogOpen || anotherPopupShowing(anchor.current) || !claim()) {
        timer = setTimeout(tryOpen, PAGE_VIDEO_WAIT_POLL_MS);
        return;
      }
      setOpen("auto");
    };
    tryOpen();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // sourceKey stands for `source` (a new object every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey, manifest, lang, autoOpen]);

  const close = useCallback(() => {
    setOpen(null);
    release();
    // Back to the pill, or (when the pill is gone) nowhere in particular.
    window.setTimeout(() => pill.current?.focus(), 0);
  }, [release]);

  if (!source) return <span aria-hidden="true" className="page-video-anchor" ref={anchor} />;
  const button = (
    <button className={`page-video-pill ${className}`.trim()} data-no-translate onClick={() => { if (claim()) setOpen("button"); }} ref={pill} type="button">
      <span aria-hidden="true" className="page-video-pill-icon"><Play fill="currentColor" size={14} /></span>
      <span>{PAGE_VIDEO_COPY[lang].watch}</span>
    </button>
  );
  return (
    <>
      <span aria-hidden="true" className="page-video-anchor" ref={anchor} />
      {row ? <div className="page-video-pill-row">{button}</div> : button}
      {open && <PageVideoDialog how={open} lang={lang} onDone={close} source={source} />}
    </>
  );
}

function PageVideoDialog({ source, how, lang, onDone }: {
  source: PageVideoSource;
  how: PageVideoHow;
  lang: "en" | "fr";
  onDone: () => void;
}) {
  const copy = PAGE_VIDEO_COPY[lang];
  const video = useRef<HTMLVideoElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const started = useRef(false);
  const reported = useRef(false);
  const furthest = useRef(0);
  const [muted, setMuted] = useState(how === "auto");
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(source.seconds ?? 0);
  const [finished, setFinished] = useState(false);
  const finishedRef = useRef(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  /** Close: counted (when it really opened), marked seen when it played or the person closed it. */
  const finish = useCallback((byPerson: boolean) => {
    if (started.current || byPerson) writeSeen(localStorageOrNull(), source.pageId, source.v);
    if (started.current && !reported.current) {
      reported.current = true;
      trackPageVideo(PAGE_VIDEO_CLOSE_EVENT, pageVideoCloseProps(source.pageId, furthest.current, finishedRef.current));
    }
    onDone();
  }, [onDone, source.pageId, source.v]);

  // Never block the page: a clip that has not started within 6 s closes, not marked seen.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!started.current) finish(false);
    }, PAGE_VIDEO_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [finish]);

  // Start: muted when it opened by itself (the browser's rule), with sound after a tap on the pill.
  // A browser that refuses sound even then falls back to muted + "Tap for sound".
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.muted = how === "auto";
    const attempt = element.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {
        if (!element.muted) {
          element.muted = true;
          setMuted(true);
          void element.play()?.catch(() => undefined);
        }
      });
    }
  }, [how, mounted]);

  // Esc closes; Tab stays inside; the page behind does not scroll.
  useEffect(() => {
    if (!mounted) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(true);
        return;
      }
      if (event.key !== "Tab" || !card.current) return;
      const focusable = Array.from(card.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !card.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !card.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
    };
  }, [finish, mounted]);

  function onPlaying() {
    if (started.current) return;
    started.current = true;
    // Marked seen as soon as it really opens (docs/PAGE_VIDEOS.md rule 1).
    writeSeen(localStorageOrNull(), source.pageId, source.v);
    trackPageVideo(PAGE_VIDEO_OPEN_EVENT, pageVideoOpenProps(source.pageId, how, lang));
  }

  function turnSoundOn() {
    const element = video.current;
    if (!element) return;
    element.muted = false;
    setMuted(false);
    element.currentTime = 0;
    finishedRef.current = false;
    setFinished(false);
    void element.play()?.catch(() => undefined);
  }

  if (!mounted) return null;
  return createPortal(
    <div className="page-video-overlay" data-no-translate>
      <div
        aria-label={copy.title}
        aria-modal="true"
        className="page-video-card"
        data-page-video-dialog
        ref={card}
        role="dialog"
      >
        <header className="page-video-head">
          <span aria-hidden="true" className="page-video-head-icon"><Play fill="currentColor" size={14} /></span>
          <strong>{copy.title}</strong>
          <button aria-label={copy.close} className="page-video-close" onClick={() => finish(true)} ref={closeButton} type="button">
            <X aria-hidden="true" size={20} />
          </button>
        </header>
        <div className="page-video-frame">
          <video
            className="page-video-video"
            muted={muted}
            onEnded={() => { finishedRef.current = true; setFinished(true); }}
            onError={() => { if (!started.current) finish(false); }}
            onLoadedMetadata={(event) => {
              const d = event.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onPlaying={onPlaying}
            onTimeUpdate={(event) => {
              const t = event.currentTarget.currentTime;
              furthest.current = Math.max(furthest.current, t);
              setCurrent(t);
            }}
            playsInline
            preload="auto"
            ref={video}
            src={source.url}
          />
          {muted && (
            <button className="page-video-sound" onClick={turnSoundOn} type="button">
              <Volume2 aria-hidden="true" size={20} />
              <span>{copy.sound}</span>
            </button>
          )}
        </div>
        <div className="page-video-progress">
          <div aria-hidden="true" className="page-video-progress-track">
            <i style={{ width: `${Math.round(progressFraction(finished ? duration : current, duration) * 100)}%` }} />
          </div>
          <span className="page-video-times">
            <span>{formatClock(finished ? duration : current)}</span>
            <span>{formatClock(duration)}</span>
          </span>
        </div>
        <button className="page-video-done" onClick={() => finish(true)} type="button">{copy.gotIt}</button>
      </div>
    </div>,
    document.body,
  );
}
