"use client";

import { useEffect, useRef, useState } from "react";
import { Award, Sparkles } from "lucide-react";

import { currentLanguage } from "@/lib/format";
import {
  badgeName,
  badgesUnlockedText,
  celebrationStorageKey,
  earnedHeadline,
  earnedReason,
  levelReachedText,
  levelName,
  parseCelebrationMemory,
  planCelebration,
  progressText,
  type EarnedMoment,
  type PointsAccount,
} from "@/lib/points";

type Moment = { kind: "earned"; earned: EarnedMoment } | { kind: "badge"; id: string };

const CONFETTI_COLORS = ["#032346", "#c99a2e", "#8fb3e0", "#e7c56a", "#b7c3d1"];
// Computed once: a fixed scatter, no per-render work.
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  delay: ((i * 53) % 90) / 100,
  duration: 2.2 + ((i * 29) % 15) / 10,
  rotate: (i * 47) % 180,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  round: i % 3 === 0,
}));

function readMemory(uid: string) {
  try {
    return parseCelebrationMemory(window.localStorage.getItem(celebrationStorageKey(uid)));
  } catch {
    return null;
  }
}

function writeMemory(uid: string, memory: unknown) {
  try {
    window.localStorage.setItem(celebrationStorageKey(uid), JSON.stringify(memory));
  } catch {
    // Storage blocked: nothing to remember, so a pop-up may show again next visit.
  }
}

/**
 * The "+240 points" and "New badge" pop-ups. Compares the loaded account with
 * what this browser last celebrated (per customer), stores the new state at
 * once so nothing shows twice, and queues what is new.
 */
export function PointsCelebrations({
  account,
  onSeeBadges,
  uid,
}: {
  account: PointsAccount;
  onSeeBadges: () => void;
  uid: string;
}) {
  const [queue, setQueue] = useState<Moment[]>([]);

  useEffect(() => {
    if (!uid) return;
    const plan = planCelebration(account, readMemory(uid));
    writeMemory(uid, plan.memory);
    const moments: Moment[] = [];
    if (plan.earned) moments.push({ kind: "earned", earned: plan.earned });
    for (const id of plan.badgeIds) moments.push({ kind: "badge", id });
    if (moments.length) setQueue((current) => [...current, ...moments]);
  }, [account, uid]);

  const current = queue[0];
  if (!current) return null;
  const next = () => setQueue((items) => items.slice(1));
  return current.kind === "earned" ? (
    <EarnedDialog account={account} earned={current.earned} onDone={next} />
  ) : (
    <BadgeDialog
      account={account}
      id={current.id}
      onDone={next}
      onSeeBadges={() => {
        next();
        onSeeBadges();
      }}
    />
  );
}

function Confetti() {
  return (
    <div aria-hidden="true" className="points-confetti">
      {CONFETTI.map((bit, i) => (
        <span
          key={i}
          style={{
            left: `${bit.left}%`,
            background: bit.color,
            borderRadius: bit.round ? "999px" : "2px",
            animationDelay: `${bit.delay}s`,
            animationDuration: `${bit.duration}s`,
            transform: `rotate(${bit.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}

function CelebrationShell({
  children,
  labelledBy,
  onDone,
}: {
  children: React.ReactNode;
  labelledBy: string;
  onDone: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    buttonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);
  return (
    <div className="points-celebration" role="presentation">
      <button aria-label="Close" className="points-celebration-backdrop" onClick={onDone} tabIndex={-1} type="button" />
      <div aria-labelledby={labelledBy} aria-modal="true" className="points-celebration-card" role="dialog">
        <Confetti />
        {children}
        <button className="primary-button points-celebration-continue" onClick={onDone} ref={buttonRef} type="button">
          Continue
        </button>
      </div>
    </div>
  );
}

function EarnedDialog({
  account,
  earned,
  onDone,
}: {
  account: PointsAccount;
  earned: EarnedMoment;
  onDone: () => void;
}) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  return (
    <CelebrationShell labelledBy="points-earned-title" onDone={onDone}>
      <div className="points-celebration-icon">
        <Sparkles size={44} />
      </div>
      <h2 id="points-earned-title">{earnedHeadline(earned.total, lang)}</h2>
      <p>{earnedReason(earned, lang)}</p>
      {earned.levelReached && <span className="points-level-chip">{levelReachedText(earned.levelReached, lang)}</span>}
      <div className="points-celebration-progress">
        <div>
          <strong>{levelName(account.level, lang)}</strong>
          <b>{pointsCountOf(account.available, lang)}</b>
        </div>
        <div className="points-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(Math.min(1, Math.max(0, account.progress)) * 100)}%` }} />
        </div>
        <small>{progressText(account, lang)}</small>
      </div>
    </CelebrationShell>
  );
}

function pointsCountOf(value: number, lang: "en" | "fr") {
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US").format(Math.round(value));
}

function BadgeDialog({
  account,
  id,
  onDone,
  onSeeBadges,
}: {
  account: PointsAccount;
  id: string;
  onDone: () => void;
  onSeeBadges: () => void;
}) {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const unlocked = account.badges.filter((b) => b.unlockedAtMs > 0).length;
  return (
    <CelebrationShell labelledBy="points-badge-title" onDone={onDone}>
      <div className="points-celebration-icon badge">
        <Award size={48} />
      </div>
      <span className="points-level-chip">New badge</span>
      <h2 id="points-badge-title">{badgeName(id, lang)}</h2>
      <p>{badgesUnlockedText(unlocked, lang)}</p>
      <button className="secondary-button" onClick={onSeeBadges} type="button">
        See my badges
      </button>
    </CelebrationShell>
  );
}
