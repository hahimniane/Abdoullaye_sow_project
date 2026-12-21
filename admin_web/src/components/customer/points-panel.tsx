"use client";

import { FormEvent, useState } from "react";
import { Award, Check, Copy, Gift, MessageCircle, ShieldCheck, Star } from "lucide-react";

import { currentLanguage, formatDateTime } from "@/lib/format";
import {
  BADGE_IDS,
  POINTS_LEVELS,
  badgeName,
  formatPoints,
  historyLine,
  inviteCodeFromInput,
  inviteErrorText,
  invitedByText,
  inviteLinkLabel,
  inviteWhatsAppHref,
  levelName,
  pointsCountText,
  progressText,
  signedPoints,
  type PointsAccount,
} from "@/lib/points";
import { redeemInviteCode } from "@/lib/points-client";

/** The small card on Home: level, points, progress to the next level. */
export function PointsCard({ account, onOpen }: { account: PointsAccount; onOpen: () => void }) {
  const lang = currentLanguage();
  return (
    <section className="panel points-card">
      <div className="points-card-body">
        <div>
          <span className="points-level-chip">
            <Star size={14} /> {levelName(account.level, lang)}
          </span>
          <h3>{pointsCountText(account.available, lang)}</h3>
          <p>{progressText(account, lang)}</p>
          <PointsBar progress={account.progress} />
        </div>
        <button className="secondary-button" onClick={onOpen} type="button">
          See my points
        </button>
      </div>
    </section>
  );
}

function PointsBar({ progress }: { progress: number }) {
  return (
    <div className="points-bar" aria-hidden="true">
      <span style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
    </div>
  );
}

/** The Points tab: level, how it works, history, badges, invite. */
export function PointsPanel({
  account,
  onInviteUsed,
  needsPhoneVerification = false,
  onVerifyPhone,
}: {
  account: PointsAccount;
  onInviteUsed: () => void;
  /** No confirmed phone yet: invite codes need one (anti-fake accounts). */
  needsPhoneVerification?: boolean;
  /** Opens the phone check on this same account (no sign-out). */
  onVerifyPhone?: () => void;
}) {
  const lang = currentLanguage();
  return (
    <div className="stack points-page">
      <section className="panel points-hero">
        <div className="points-hero-body">
          <span className="points-level-chip">
            <Star size={14} /> {levelName(account.level, lang)}
          </span>
          <h2>{pointsCountText(account.available, lang)}</h2>
          <p>{progressText(account, lang)}</p>
          <PointsBar progress={account.progress} />
          <ol className="points-levels">
            {POINTS_LEVELS.map((level) => (
              <li className={level.id === account.level ? "current" : ""} key={level.id}>
                <strong>{levelName(level.id, lang)}</strong>
                <span>{formatPoints(level.min, lang)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <InvitePanel
        account={account}
        needsPhoneVerification={needsPhoneVerification}
        onInviteUsed={onInviteUsed}
        onVerifyPhone={onVerifyPhone}
      />

      <section className="panel">
        <div className="panel-header">
          <div>
            <Award size={18} />
            <h2>Badges</h2>
          </div>
          <span className="panel-count">
            {lang === "fr"
              ? `${account.badges.filter((b) => b.unlockedAtMs > 0).length} sur ${BADGE_IDS.length}`
              : `${account.badges.filter((b) => b.unlockedAtMs > 0).length} of ${BADGE_IDS.length}`}
          </span>
        </div>
        <ul className="points-badges">
          {BADGE_IDS.map((id) => {
            const unlocked = (account.badges.find((b) => b.id === id)?.unlockedAtMs ?? 0) > 0;
            return (
              <li className={unlocked ? "unlocked" : "locked"} key={id}>
                <Award size={22} />
                <span>{badgeName(id, lang)}</span>
                <small>{unlocked ? "Unlocked" : "Locked"}</small>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <Star size={18} />
            <h2>History</h2>
          </div>
        </div>
        {account.entries.length === 0 ? (
          <p className="points-empty">Your points will show here after your first package.</p>
        ) : (
          <ul className="points-history">
            {account.entries.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{historyLine(entry, lang)}</strong>
                  {entry.createdAtMs > 0 && <small>{formatDateTime(entry.createdAtMs)}</small>}
                </div>
                <b className={entry.points < 0 ? "negative" : "positive"}>
                  {signedPoints(entry.points, lang)}
                </b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <HowPointsWork account={account} />
    </div>
  );
}

function InvitePanel({
  account,
  onInviteUsed,
  needsPhoneVerification = false,
  onVerifyPhone,
}: {
  account: PointsAccount;
  onInviteUsed: () => void;
  needsPhoneVerification?: boolean;
  onVerifyPhone?: () => void;
}) {
  const lang = currentLanguage();
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(account.inviteUrl || account.inviteCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the link stays visible to copy by hand.
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = inviteCodeFromInput(code);
    if (!clean) {
      setError(inviteErrorText({ message: "invite_code_invalid" }, lang));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await redeemInviteCode(clean);
      setDone(result.inviterName);
      onInviteUsed();
    } catch (err) {
      setError(inviteErrorText(err, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <Gift size={18} />
          <h2>Invite a friend</h2>
        </div>
      </div>
      <div className="points-invite">
        <p>You get 200 points when their first package of $25 or more is delivered and paid.</p>
        {account.inviteCode && (
          <>
            <div className="points-invite-code">
              <span>{inviteLinkLabel(account.inviteUrl)}</span>
              <strong>
                <span>Code:</span> {account.inviteCode}
              </strong>
            </div>
            <div className="button-row">
              <a
                className="primary-button"
                href={inviteWhatsAppHref(account, lang)}
                rel="noopener noreferrer"
                target="_blank"
              >
                <MessageCircle size={16} /> Share on WhatsApp
              </a>
              <button className="secondary-button" onClick={copy} type="button">
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          </>
        )}
        {account.canUseInviteCode && !done && (
          <form className="points-invite-form" onSubmit={submit}>
            <label htmlFor="points-invite-input">Who invited you?</label>
            {needsPhoneVerification && onVerifyPhone && (
              <div className="points-phone-first">
                <span>First confirm your phone number. It is added to this same account, no need to sign out.</span>
                <button className="primary-button" onClick={onVerifyPhone} type="button">
                  <ShieldCheck size={16} /> Confirm my phone number
                </button>
              </div>
            )}
            <div className="button-row">
              <input
                autoCapitalize="characters"
                id="points-invite-input"
                maxLength={200}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Invite code or link"
                value={code}
              />
              <button className="secondary-button" disabled={busy || !code.trim()} type="submit">
                Use code
              </button>
            </div>
            {error && <small className="points-error">{error}</small>}
          </form>
        )}
        {done !== "" || (account.invitedBy && !account.canUseInviteCode) ? (
          <small className="points-note">
            {done
              ? lang === "fr" ? `Merci ! ${done} vous a invité.` : `Thanks! ${done} invited you.`
              : invitedByText(account.invitedByName, lang) ||
                (lang === "fr" ? "Vous avez rejoint Laawol avec un code d'invitation." : "You joined Laawol with an invite code.")}
          </small>
        ) : null}
      </div>
    </section>
  );
}

function BonusItem({ done, children }: { done: boolean; children: string }) {
  return (
    <li className={done ? "points-bonus-done" : undefined}>
      {done && <Check aria-hidden="true" size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />}
      {children}
    </li>
  );
}

function HowPointsWork({ account }: { account: PointsAccount }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <Star size={18} />
          <h2>How Laawol points work</h2>
        </div>
      </div>
      <div className="points-how">
        <h3>Earn 1 point for every $1</h3>
        <p>
          Send a package through Laawol: the app, the website or Laawol&apos;s WhatsApp. Once it is delivered and
          paid, you get 1 point for every dollar you paid.
        </p>
        <p>If a payment is cancelled or the price changes, your points change with it. You always see why in your history.</p>
        <h3>Bonus points</h3>
        <ul>
          <BonusItem done={account.bonuses.welcome}>Joining Laawol +100</BonusItem>
          <BonusItem done={account.bonuses.firstPackage}>Your first package +100</BonusItem>
          <BonusItem done={account.bonuses.profile}>Complete your profile (name and home country) +50</BonusItem>
          <li>A friend you invited gets their first package of $25 or more +200</li>
          <li>+25 Rate the company after each delivery</li>
        </ul>
        <p>Your level counts every point you have ever earned.</p>
        <p className="points-soon">Coming soon: use your Laawol points for discounts and free shipping.</p>
        <small>Points have no cash value and can&apos;t be exchanged for money. Laawol may update this program.</small>
      </div>
    </section>
  );
}
