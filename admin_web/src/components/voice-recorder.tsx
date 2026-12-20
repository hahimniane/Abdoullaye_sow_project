"use client";

// The one browser voice recorder and the one voice-bubble player, shared by
// the WhatsApp thread (Support) and request messages (docs/REQUEST_VOICE.md).
// The recorder is a hook so each screen draws its own buttons; the browser
// work (getUserMedia, MediaRecorder, format choice, stopping the microphone)
// lives here once.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

import { MAX_VOICE_NOTE_MS, chooseRecorderMime, recordingFile } from "@/lib/whatsapp-conversations";

export type RecorderState = "idle" | "starting" | "recording" | "ready";
export type Recording = { file: File; url: string; playsOnWhatsApp: boolean; durationMs: number };

export function useVoiceRecorder(maxMs: number = MAX_VOICE_NOTE_MS) {
  const supported = typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const choice = useMemo(
    () => (supported ? chooseRecorderMime((mime) => window.MediaRecorder.isTypeSupported(mime)) : { recorderMime: "", playsOnWhatsApp: false }),
    [supported],
  );
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [recording, setRecording] = useState<Recording | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const discardRef = useRef(false);

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Leaving the screen mid-recording stops the microphone and forgets it.
  useEffect(() => () => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    stopTracks();
  }, [stopTracks]);
  useEffect(() => () => {
    if (recording) URL.revokeObjectURL(recording.url);
  }, [recording]);

  const start = useCallback(async () => {
    if (!supported || state !== "idle") return;
    setBlocked(false);
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = choice.recorderMime
        ? new MediaRecorder(stream, { mimeType: choice.recorderMime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopTracks();
        if (discardRef.current) {
          setState("idle");
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || choice.recorderMime });
        const file = recordingFile(blob.type, choice.recorderMime, Date.now());
        setRecording({
          file: new File([blob], file.fileName, { type: file.mimeType }),
          url: URL.createObjectURL(blob),
          playsOnWhatsApp: file.playsOnWhatsApp,
          durationMs: Date.now() - startedAtRef.current,
        });
        setState("ready");
      };
      recorder.start();
      startedAtRef.current = Date.now();
      setElapsed(0);
      setState("recording");
      timerRef.current = window.setInterval(() => {
        const ms = Date.now() - startedAtRef.current;
        setElapsed(ms);
        if (ms >= maxMs && recorder.state === "recording") recorder.stop();
      }, 250);
    } catch {
      stopTracks();
      setState("idle");
      setBlocked(true);
    }
  }, [choice.recorderMime, maxMs, state, stopTracks, supported]);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === "recording") recorderRef.current.stop();
  }, []);

  const cancel = useCallback(() => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    else setState("idle");
  }, []);

  const discard = useCallback(() => {
    setRecording(null);
    setState("idle");
  }, []);

  return { supported, state, elapsed, blocked, recording, start, stop, cancel, discard };
}

/** A recording as base64 (no data: prefix) for the request-messages callable. */
export async function fileToBase64(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

/**
 * A voice bubble's player: play/pause button, a progress bar and the length.
 * `lengthText` is shown until it plays; no audio element exists until then.
 */
export function VoicePlayer({ audioUrl, lengthText, durationMs, label }: { audioUrl: string; lengthText: string; durationMs: number; label: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => {
    audioRef.current?.pause();
    audioRef.current = null;
  }, []);

  function toggle() {
    if (!audioRef.current) {
      const audio = new Audio(audioUrl);
      audio.ontimeupdate = () => {
        const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : durationMs;
        setProgress(total > 0 ? Math.min(1, (audio.currentTime * 1000) / total) : 0);
      };
      audio.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      audio.onerror = () => {
        setPlaying(false);
        setFailed(true);
      };
      audioRef.current = audio;
    }
    const audio = audioRef.current;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setFailed(false);
      audio.play().then(() => setPlaying(true)).catch(() => setFailed(true));
    }
  }

  return (
    <span className="rvm-player">
      <button aria-label={label} className="rvm-play" onClick={toggle} type="button">
        {playing ? <Pause aria-hidden="true" size={20} /> : <Play aria-hidden="true" size={20} />}
      </button>
      <span aria-hidden="true" className="rvm-bar"><span className="rvm-bar-fill" style={{ width: `${Math.round(progress * 100)}%` }} /></span>
      <span className="rvm-length" data-no-translate>{lengthText}</span>
      {failed && <span className="rvm-fail" role="alert">Could not play this message.</span>}
    </span>
  );
}
