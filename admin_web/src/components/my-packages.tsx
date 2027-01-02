"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs, limit, query as firestoreQuery, where } from "firebase/firestore";
import { Inbox, RefreshCw, ShieldCheck, Star } from "lucide-react";

import { ReviewComposerDrawer, type ReviewResult } from "@/components/customer-review-composer";
import { PhoneRefusalBox } from "@/components/phone-sign-in";
import { confirmImportantAction } from "@/lib/action-confirmation";
import { canReportNotMine, visiblePhoneItems, type ActivityAccountRecord } from "@/lib/customer-activity";
import { auth, db } from "@/lib/firebase";
import { currentLanguage, formatDateTime } from "@/lib/format";
import { activityLine, handledAskRows, words as handledWords, type HandledAskRow } from "@/lib/laawol-handles";
import { askQueryLink } from "@/lib/package-ask";
import {
  GUEST_SHIPPING_FIELDS,
  guestPiecesText,
  guestServiceLabel,
  shipmentStageLabel,
} from "@/lib/guest-tracking";
import {
  appendShipmentPage,
  groupMyShipments,
  myShipmentTrackingHref,
  PARKING_STATE_LABEL,
  phoneRefusalOf,
  phoneRefusalText,
  type BusinessShipmentGroup,
  type MyShipmentItem,
  type MyShipmentsCursor,
  type PhoneRefusalText,
} from "@/lib/phone-accounts";
import { ratePackageTarget, reviewThanksText } from "@/lib/points";
import { getMyShipments, reportShipmentNotMine } from "@/lib/phone-accounts-client";

/**
 * The phone side of "My activity" (docs/PHONE_ACCOUNTS.md §6): every package a
 * business recorded with the signed-in person's verified number. Loaded once
 * by the console (this hook) so the Packages count is known before its tab is
 * opened. Every path ends loading (35 s safety).
 */
export function useMyShipmentsFeed() {
  const [items, setItems] = useState<MyShipmentItem[]>([]);
  const [cursor, setCursor] = useState<MyShipmentsCursor | null>(null);
  const [lastTwo, setLastTwo] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<PhoneRefusalText | null>(null);
  const [needsPhone, setNeedsPhone] = useState(false);
  const [actionError, setActionError] = useState<PhoneRefusalText | null>(null);
  const [reload, setReload] = useState(0);
  const moreRef = useRef(false);
  // Bumped when a (re)load starts: a "Show more" page fetched before it is stale.
  const generationRef = useRef(0);

  useEffect(() => {
    let active = true;
    generationRef.current += 1;
    setLoading(true);
    setError(null);
    setNeedsPhone(false);
    // The callable has its own 30 s limit; this is the last word, so the
    // spinner ends on every path.
    const safety = window.setTimeout(() => {
      if (!active) return;
      active = false;
      setLoading(false);
      setError(phoneRefusalText({ reason: "unknown" }));
    }, 35_000);
    getMyShipments(null)
      .then((page) => {
        if (!active) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setLastTwo(page.phoneLastTwo);
      })
      .catch((caught) => {
        if (!active) return;
        const refusal = phoneRefusalOf(caught);
        // A failed refresh keeps what is already shown; only "no verified
        // phone" means the list really is gone.
        if (refusal.reason === "no_verified_phone") {
          setItems([]);
          setCursor(null);
          setNeedsPhone(true);
        } else setError(phoneRefusalText(refusal));
      })
      .finally(() => {
        window.clearTimeout(safety);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(safety);
    };
  }, [reload]);

  const showMore = useCallback(async () => {
    if (!cursor || moreRef.current) return;
    moreRef.current = true;
    const generation = generationRef.current;
    setLoadingMore(true);
    setActionError(null);
    try {
      const page = await getMyShipments(cursor);
      if (generation !== generationRef.current) return; // a refresh started meanwhile
      setItems((current) => appendShipmentPage(current, page.items));
      setCursor(page.nextCursor);
    } catch (caught) {
      if (generation === generationRef.current) setActionError(phoneRefusalText(phoneRefusalOf(caught)));
    } finally {
      moreRef.current = false;
      setLoadingMore(false);
    }
  }, [cursor]);

  const refresh = useCallback(() => setReload((value) => value + 1), []);
  return {
    items, setItems, cursor, lastTwo, loading, loadingMore, error, needsPhone,
    actionError, setActionError, refresh, showMore,
  };
}

export type MyShipmentsFeed = ReturnType<typeof useMyShipmentsFeed>;

/**
 * The packages part of "My activity": phone-only items (an item the account
 * already lists is dropped, the account row wins), grouped by business, the
 * ones the person sent apart from the ones coming to them. Status only -
 * never a price, a list of contents or the other person's details.
 */
export function MyPackages({
  feed,
  accountRecords,
  query,
  showList,
  hasAccountRows,
  accountTabsEmpty = false,
  onOpenProfile,
  pointsEnabled = false,
  onRated,
}: {
  feed: MyShipmentsFeed;
  /** What the account already lists, to drop duplicates. */
  accountRecords: readonly ActivityAccountRecord[];
  query: string;
  /** The Packages filter is open: list the items. Otherwise only the notices show. */
  showList: boolean;
  /** The account has rows of its own, so the no-phone notice stays quiet. */
  hasAccountRows: boolean;
  /** No inner tab has anything: with nothing here either, say so instead of a blank page. */
  accountTabsEmpty?: boolean;
  onOpenProfile: () => void;
  /** Show the "+25 Laawol points" hint on the rate button. */
  pointsEnabled?: boolean;
  /** A rating was saved: the console reloads the points. */
  onRated?: () => void;
}) {
  const { items, setItems, cursor, lastTwo, loading, loadingMore, error, needsPhone, actionError, setActionError, refresh, showMore } = feed;
  const [reportingKey, setReportingKey] = useState("");
  const [flash, setFlash] = useState("");
  const [rating, setRating] = useState<MyShipmentItem | null>(null);
  const [ratedNow, setRatedNow] = useState<Set<string>>(new Set());
  const lang = currentLanguage() === "fr" ? "fr" : "en";

  async function reportNotMine(item: MyShipmentItem) {
    if (reportingKey) return;
    const confirmed = await confirmImportantAction(
      "Tell the business this package isn't yours? It will be removed from your list.",
      "Signaler à l’entreprise que ce colis n’est pas le vôtre ? Il sera retiré de votre liste.",
    );
    if (!confirmed) return;
    setReportingKey(item.key);
    setActionError(null);
    setFlash("");
    try {
      await reportShipmentNotMine(item.key, item.role);
      setItems((current) => current.filter((row) => row.key !== item.key));
      setFlash("Thanks. We removed it from your list and asked the business to check the number.");
    } catch (caught) {
      setActionError(phoneRefusalText(phoneRefusalOf(caught)));
    } finally {
      setReportingKey("");
    }
  }

  function ratingSubmitted(item: MyShipmentItem, result: ReviewResult) {
    const target = ratePackageTarget(item);
    if (target) setRatedNow((current) => new Set(current).add(`containerLines_${target.relatedId}`));
    setFlash(result.alreadyRated ? "You rated this company" : reviewThanksText(result.pointsAwarded, lang));
    if (!result.alreadyRated) onRated?.();
  }

  const isRated = useCallback(
    (item: MyShipmentItem) => {
      const target = ratePackageTarget(item);
      if (!target) return false;
      // The server says whether it was rated before; ratedNow covers a rating just sent.
      return item.reviewed === true || ratedNow.has(`containerLines_${target.relatedId}`);
    },
    [ratedNow],
  );

  // Once per data change: dedupe against the account rows, search, newest first, group.
  const visible = useMemo(() => visiblePhoneItems(accountRecords, items, query), [accountRecords, items, query]);
  const grouped = useMemo(() => groupMyShipments(visible), [visible]);
  const empty = !loading && !error && !needsPhone && items.length === 0;

  return (
    <div className="stack my-packages">
      {loading && (
        <div className="my-packages-state" role="status">
          <RefreshCw aria-hidden="true" className="spin" size={18} />
          Loading your packages...
        </div>
      )}
      {!loading && needsPhone && (
        hasAccountRows ? (
          <div className="info-band customer-phone-prompt">
            <span>Add your phone number to also see packages businesses recorded with it</span>
            <button className="secondary-button" onClick={onOpenProfile} type="button">
              Open profile
            </button>
          </div>
        ) : (
          <div className="my-packages-state my-packages-needs-phone">
            <ShieldCheck aria-hidden="true" size={20} />
            <div>
              <strong>Add and verify your phone number to see your packages.</strong>
              <p>Businesses record packages with your phone number. Verify it once in your profile.</p>
            </div>
            <button className="primary-button" onClick={onOpenProfile} type="button">
              Open profile
            </button>
          </div>
        )
      )}
      {!loading && error && (
        <div className="my-packages-error">
          <PhoneRefusalBox refusal={error} />
          <button className="secondary-button" onClick={refresh} type="button">
            <RefreshCw aria-hidden="true" size={15} />
            Retry
          </button>
        </div>
      )}
      {actionError && <PhoneRefusalBox refusal={actionError} />}
      {flash && <div className="info-band" role="status">{flash}</div>}
      {showList && (
        <>
          {lastTwo && !loading && (
            <p className="panel-lede">
              Packages businesses recorded with your number ending in{" "}
              <span data-no-translate>••{lastTwo}</span>.
            </p>
          )}
          {empty && !hasAccountRows && (
            <div className="my-packages-state">
              <Inbox aria-hidden="true" size={20} />
              <p>No packages yet. When a business records a package with your number, it shows here.</p>
            </div>
          )}
          {(empty || needsPhone) && !loading && hasAccountRows && accountTabsEmpty && (
            <p className="my-packages-none">Nothing here yet.</p>
          )}
          {!loading && grouped.mine.length > 0 && (
            <PackageGroups
              groups={grouped.mine}
              lang={lang}
              isRated={isRated}
              onRate={setRating}
              onReport={(item) => void reportNotMine(item)}
              pointsEnabled={pointsEnabled}
              reportingKey={reportingKey}
            />
          )}
          {!loading && grouped.comingToYou.length > 0 && (
            <section>
              <h3>Coming to you</h3>
              <p className="panel-lede">Packages someone is sending to your number.</p>
              <PackageGroups
                groups={grouped.comingToYou}
                lang={lang}
                isRated={isRated}
                onRate={setRating}
                onReport={(item) => void reportNotMine(item)}
                pointsEnabled={pointsEnabled}
                reportingKey={reportingKey}
              />
            </section>
          )}
          {!loading && !empty && !error && !needsPhone && visible.length === 0 && (
            <p className="my-packages-none">{query.trim() ? "No package matches your search." : "Nothing here yet."}</p>
          )}
          {!loading && cursor && (
            <button
              className="secondary-button my-packages-more"
              data-loading={loadingMore}
              disabled={loadingMore}
              onClick={() => void showMore()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className={loadingMore ? "spin" : ""} size={15} />
              {loadingMore ? "Loading more..." : "Show more"}
            </button>
          )}
        </>
      )}
      {rating && (
        <ReviewComposerDrawer
          businessId={rating.businessId}
          businessName={rating.businessName}
          onClose={() => setRating(null)}
          onSubmitted={(result) => ratingSubmitted(rating, result)}
          open
          orderTitle={rating.trackingCode}
          pointsHint={pointsEnabled}
          relatedCollection="containerLines"
          relatedId={ratePackageTarget(rating)?.relatedId ?? ""}
        />
      )}
    </div>
  );
}

/** The customer's requests Laawol is pricing (docs/LAAWOL_HANDLES.md §6); nothing when there are none or it fails. */
export function HandledAsks() {
  const lang = currentLanguage() === "fr" ? "fr" : "en";
  const [rows, setRows] = useState<HandledAskRow[]>([]);
  const uid = auth.currentUser?.uid ?? "";
  useEffect(() => {
    if (!uid) return;
    let active = true;
    getDocs(firestoreQuery(collection(db, "packageAsks"), where("sender.uid", "==", uid), limit(50)))
      .then((snapshot) => {
        if (active) setRows(handledAskRows(snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }))));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [uid]);
  if (rows.length === 0) return null;
  return (
    <ul className="lh-activity" data-no-translate>
      {rows.map((row) => (
        <li key={row.id}>
          <a href={askQueryLink(row.token)}>
            <strong>{row.sent ? handledWords(lang).priceReady : activityLine(row.deadlineMs, lang)}</strong>
            <small>{[row.destination, row.code].filter(Boolean).join(" · ")}</small>
          </a>
        </li>
      ))}
    </ul>
  );
}

function PackageGroups({
  groups,
  isRated,
  lang,
  onRate,
  onReport,
  pointsEnabled,
  reportingKey,
}: {
  groups: BusinessShipmentGroup[];
  isRated: (item: MyShipmentItem) => boolean;
  lang: "en" | "fr";
  onRate: (item: MyShipmentItem) => void;
  onReport: (item: MyShipmentItem) => void;
  pointsEnabled: boolean;
  reportingKey: string;
}) {
  return (
    <div className="my-packages-groups">
      {groups.map((group) => (
        <section className="my-packages-business" key={group.businessId || group.businessName}>
          <h3>
            {group.businessName ? <span data-no-translate>{group.businessName}</span> : "A Laawol business"}
          </h3>
          <div className="my-packages-cards">
            {group.items.map((item) => (
              <PackageCard
                item={item}
                key={item.key}
                lang={lang}
                onRate={() => onRate(item)}
                pointsEnabled={pointsEnabled}
                rated={isRated(item)}
                onReport={() => onReport(item)}
                reporting={reportingKey === item.key}
                reportLocked={reportingKey !== ""}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function PackageCard({
  item,
  lang,
  onRate,
  onReport,
  pointsEnabled,
  rated,
  reporting,
  reportLocked,
}: {
  item: MyShipmentItem;
  lang: "en" | "fr";
  onRate: () => void;
  pointsEnabled: boolean;
  rated: boolean;
  onReport: () => void;
  reporting: boolean;
  reportLocked: boolean;
}) {
  const shipping = item.shipping;
  // A parked car is the car, then "Parking · PK-…", and says whether it is still parked.
  const car = item.service === "parking" && item.vehicleLabel ? item.vehicleLabel : "";
  const href = myShipmentTrackingHref(item);
  const statusWord =
    item.service === "parking" && item.parkingState
      ? PARKING_STATE_LABEL[item.parkingState]
      : shipmentStageLabel(item.service, item.stage, item.mode);
  return (
    <article className={`my-package-card${href ? " openable" : ""}`}>
      <div className="my-package-head">
        <div>
          {car ? (
            <>
              {href ? (
                <a className="my-package-title-link" href={href}>
                  <span data-no-translate>{car}</span>
                </a>
              ) : (
                <strong data-no-translate>{car}</strong>
              )}
              <span className="customer-service-kicker">
                Parking
                {item.trackingCode && (
                  <>
                    {" · "}
                    <code className="ctn-code" data-no-translate>{item.trackingCode}</code>
                  </>
                )}
              </span>
            </>
          ) : (
            <>
              <span className="customer-service-kicker">{guestServiceLabel(item.service)}</span>
              {item.trackingCode && <code className="ctn-code" data-no-translate>{item.trackingCode}</code>}
            </>
          )}
        </div>
        <span className="status-pill compact">{statusWord}</span>
      </div>
      <dl className="my-package-facts">
        {item.pieceCount > 0 && (
          <div>
            <dt>Pieces</dt>
            <dd data-no-translate>{guestPiecesText(item.pieceCount, lang)}</dd>
          </div>
        )}
        {item.createdAtMs > 0 && (
          <div>
            <dt>Created</dt>
            <dd>{formatDateTime(item.createdAtMs)}</dd>
          </div>
        )}
        {item.updatedAtMs > item.createdAtMs && (
          <div>
            <dt>Updated</dt>
            <dd>{formatDateTime(item.updatedAtMs)}</dd>
          </div>
        )}
        {shipping &&
          GUEST_SHIPPING_FIELDS.filter(({ key }) => shipping[key]).map(({ key, label }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd data-no-translate>{shipping[key]}</dd>
            </div>
          ))}
      </dl>
      {item.parts.length > 1 && (
        <ul className="my-package-parts">
          {item.parts.map((part) => (
            <li key={part.trackingCode}>
              <code className="ctn-code" data-no-translate>{part.trackingCode}</code>
              <span className="status-pill compact">{shipmentStageLabel(item.service, part.stage, item.mode)}</span>
              <small data-no-translate>{guestPiecesText(part.pieceCount, lang)}</small>
            </li>
          ))}
        </ul>
      )}
      {item.roles.length > 1 && <p className="my-package-note">You are the sender and the receiver.</p>}
      <div className="my-package-actions">
        {ratePackageTarget(item) && item.role === "sender" && (
          rated ? (
            <span className="status-pill compact">You rated this company</span>
          ) : (
            <button className="secondary-button" onClick={onRate} type="button">
              <Star aria-hidden="true" size={15} /> Rate this company
              {pointsEnabled && <small className="points-note"> +25 Laawol points</small>}
            </button>
          )
        )}
        {canReportNotMine(item) && (
          <button
            className="text-button"
            data-loading={reporting}
            disabled={reportLocked}
            onClick={onReport}
            type="button"
          >
            {reporting ? "Sending..." : "This isn't mine"}
          </button>
        )}
      </div>
    </article>
  );
}
