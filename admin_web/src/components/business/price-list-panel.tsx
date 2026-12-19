"use client";

import { useEffect, useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { CheckCircle2, History, Plane, RefreshCw, Save, Ship, Tag } from "lucide-react";

import { PriceRouteFields } from "@/components/business/price-route-fields";
import { useBusinessDestinations, useLiveDocRead } from "@/lib/business-data";
import {
  emptyRouteDraft,
  listDraftFrom,
  listPayload,
  listProblem,
  priceListFailure,
  priceListHistory,
  priceListMessage,
  priceListView,
  routeSummary,
  type CountryDraft,
  type Lang,
  type ListDraft,
  type RouteDraft,
} from "@/lib/business-price-list";
import { destinationCountryOptionForRow } from "@/lib/destination-countries";
import { functions } from "@/lib/firebase";
import { currentLanguage, formatDateTime } from "@/lib/format";
import { type PriceMode, type WeightUnit } from "@/lib/package-price-list";

type Props = {
  businessId: string;
  /** The owner (or admin) of the business, or a Laawol platform admin: the server is the judge. */
  canEdit: boolean;
  /** A Laawol admin editing another business's list: saved lists wait for the business to check them. */
  byLaawol?: boolean;
  previewMode?: boolean;
};

function EmptyState({ text: message }: { text: string }) {
  return <div className="empty-state">{message}</div>;
}

const MODE_LABEL: Record<PriceMode, string> = { sea: "Sea", air: "Air" };

function lang(): Lang {
  return currentLanguage() === "fr" ? "fr" : "en";
}

/**
 * Shipping > Price list: what a business charges to send a package, per
 * destination country, separately by Sea and by Air (docs/PACKAGE_PRICE_LIST.md
 * §6). Items with a fixed price (optionally "covers up to X lb"), a price per
 * pound per category, and the weekly departure days. The whole list is priced
 * in one unit, per lb or per kg (docs/SHIPPING_SIMPLE_HOME.md K1). Save sends
 * the WHOLE map. The same component is mounted in the Laawol admin console for any
 * business, where a save asks the business to check it.
 */
export function PriceListPanel({ businessId, canEdit, byLaawol = false, previewMode = false }: Props) {
  const live = !previewMode;
  const destinations = useBusinessDestinations(businessId, live);
  const listRead = useLiveDocRead("packagePriceLists", businessId, live);
  const l = lang();

  const stored = useMemo(() => priceListView(listRead.row), [listRead.row]);
  const history = useMemo(() => priceListHistory(listRead.row), [listRead.row]);

  // The countries the editor offers: the ones the business ships to, plus any
  // that already carry a price (so a paused country keeps its prices on save).
  const countries = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>();
    for (const row of destinations.rows) {
      const id = String(row.id ?? "");
      if (!id) continue;
      if (row.isActive !== true && !stored.routes[id]) continue;
      const option = destinationCountryOptionForRow(row);
      byId.set(id, { id, name: l === "fr" ? option.nameFr ?? option.name : option.name });
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, l));
  }, [destinations.rows, stored.routes, l]);
  const countryIds = useMemo(() => countries.map((c) => c.id), [countries]);
  const countryName = (id: string) => countries.find((c) => c.id === id)?.name ?? id;

  const serverDraft = useMemo(() => listDraftFrom(stored.routes, countryIds, l), [stored.routes, countryIds, l]);
  const [edits, setEdits] = useState<ListDraft | null>(null);
  // After a save, the edits stay on screen until the live list shows the
  // save (so the old prices never flash back), at most 8 seconds.
  const [savedFrom, setSavedFrom] = useState<number | null>(null);
  useEffect(() => {
    if (savedFrom === null) return undefined;
    if (stored.updatedAtMs !== savedFrom) {
      setEdits(null);
      setUnitEdit(null);
      setSavedFrom(null);
      return undefined;
    }
    const timer = setTimeout(() => { setEdits(null); setUnitEdit(null); setSavedFrom(null); }, 8000);
    return () => clearTimeout(timer);
  }, [savedFrom, stored.updatedAtMs]);
  const draft: ListDraft = useMemo(() => ({ ...serverDraft, ...(edits ?? {}) }), [serverDraft, edits]);
  // The list's one unit: what is saved, until the owner picks the other. The
  // amounts stay as typed; only what they mean changes (so they are told once).
  const [unitEdit, setUnitEdit] = useState<WeightUnit | null>(null);
  const unit: WeightUnit = unitEdit ?? stored.weightUnit;
  const unitChanged = unit !== stored.weightUnit;
  const dirty = edits !== null || unitChanged;

  const [picked, setPicked] = useState("");
  const [mode, setMode] = useState<PriceMode>("sea");
  const countryId = countryIds.includes(picked) ? picked : countryIds[0] ?? "";
  const country: CountryDraft = draft[countryId] ?? { sea: emptyRouteDraft(), air: emptyRouteDraft() };
  const route = country[mode];

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");

  function editRoute(change: (route: RouteDraft) => RouteDraft) {
    if (!countryId) return;
    setFlash("");
    setError("");
    setEdits((current) => {
      const base = { ...serverDraft, ...(current ?? {}) };
      const pair = base[countryId] ?? { sea: emptyRouteDraft(), air: emptyRouteDraft() };
      return { ...base, [countryId]: { ...pair, [mode]: change(pair[mode]) } };
    });
  }

  async function call(data: Record<string, unknown>) {
    return httpsCallable<Record<string, unknown>, unknown>(functions, "setPackageRequestSettings")({ businessId, ...data });
  }

  async function save() {
    const problem = listProblem(draft);
    if (problem) {
      setError(priceListMessage(problem, unit));
      return;
    }
    setBusy(true);
    setError("");
    setFlash("");
    try {
      await call({ action: "price_list", ...listPayload(draft), weightUnit: unit });
      setSavedFrom(stored.updatedAtMs);
      setFlash(byLaawol ? "Price list saved. The business is asked to check it." : "Price list saved.");
    } catch (err) {
      setError(priceListFailure(err, unit).message);
    } finally {
      setBusy(false);
    }
  }

  async function looksRight() {
    setBusy(true);
    setError("");
    setFlash("");
    try {
      await call({ action: "price_list_checked" });
      setFlash("Thanks. Your price list is confirmed.");
    } catch (err) {
      setError(priceListFailure(err).message);
    } finally {
      setBusy(false);
    }
  }

  const loading = live && (destinations.loading || !listRead.settled);
  // A list that failed to load is never edited: saving would replace every
  // country's prices with what this screen wrongly thinks is empty.
  const readFailed = live && listRead.failed;
  const readOnly = !canEdit || previewMode || readFailed;
  const modeRoutes = (m: PriceMode) => (countryId ? stored.routes[countryId]?.[m] : undefined);

  return (
    <article className="panel plist">
      <div className="panel-header">
        <div>
          <Tag size={18} aria-hidden="true" />
          <h2>Price list</h2>
        </div>
      </div>
      <p className="panel-lede">What you charge to send a package, by country, for sea and for air. Customers see these prices when they compare businesses.</p>

      {stored.needsCheck && (
        <div className="pkq-banner warn" role="status">
          <strong>{byLaawol ? "Laawol set up these prices. The business has not checked them yet." : "Laawol set up your prices. Please check them."}</strong>
          {!byLaawol && canEdit && !previewMode && (
            <button className="lst-add" data-loading={busy} disabled={busy || dirty} onClick={() => void looksRight()} type="button">
              <CheckCircle2 size={14} aria-hidden="true" /> Looks right
            </button>
          )}
          {!byLaawol && dirty && <small className="pkq-muted">Save or discard your changes first.</small>}
        </div>
      )}
      {readOnly && !previewMode && <p className="pkq-banner" role="status">Only the business owner can change the price list.</p>}
      {flash && <p className="pkq-banner" role="status">{flash}</p>}
      {readFailed && (
        <div className="pkq-banner warn" role="alert">
          <span>The price list could not be loaded, so it cannot be changed right now.</span>
          <button className="lst-btn ghost" onClick={() => window.location.reload()} type="button">
            <RefreshCw size={14} aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="empty-state"><RefreshCw className="spin" size={16} aria-hidden="true" /> Loading…</div>
      ) : countries.length === 0 ? (
        <EmptyState text="No destination countries yet. Add the countries you ship to under Services & coverage, then price them here." />
      ) : (
        <>
          <div className="plist-pick">
            <label className="lst-field">
              <span>Destination country</span>
              <select onChange={(event) => setPicked(event.target.value)} value={countryId}>
                {countries.map((c) => (
                  <option data-no-translate key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <div className="service-segments pcs-kinds" role="tablist" aria-label="How it travels">
              {(["sea", "air"] as PriceMode[]).map((m) => (
                <button
                  aria-selected={mode === m}
                  className={`segment${mode === m ? " active" : ""}`}
                  key={m}
                  onClick={() => setMode(m)}
                  role="tab"
                  type="button"
                >
                  {m === "sea" ? <Ship size={14} aria-hidden="true" /> : <Plane size={14} aria-hidden="true" />}
                  {MODE_LABEL[m]}
                  {modeRoutes(m) && <b aria-hidden="true">•</b>}
                </button>
              ))}
            </div>
          </div>
          {modeRoutes(mode) ? (
            <p className="plist-summary" data-no-translate>{routeSummary(modeRoutes(mode), l)}</p>
          ) : (
            <p className="plist-summary">Nothing priced yet for this route. Customers see it as “ask me”.</p>
          )}

          <PriceRouteFields
            lang={l}
            mode={mode}
            onEdit={editRoute}
            onUnit={(choice) => { setFlash(""); setError(""); setUnitEdit(choice === stored.weightUnit ? null : choice); }}
            readOnly={readOnly}
            route={route}
            unit={unit}
            unitChanged={unitChanged}
          />

          {error && <div className="lst-form-error" role="alert">{error}</div>}
          {!readOnly && (
            <div className="plist-actions">
              <button className="lst-add" data-loading={busy} disabled={busy || !dirty || savedFrom !== null} onClick={() => void save()} type="button">
                {busy ? <RefreshCw className="spin" size={14} aria-hidden="true" /> : <Save size={14} aria-hidden="true" />} {busy ? "Saving..." : "Save price list"}
              </button>
              {dirty && (
                <button className="lst-btn ghost" disabled={busy} onClick={() => { setEdits(null); setUnitEdit(null); setError(""); }} type="button">Discard changes</button>
              )}
              <small className="pkq-muted">Saving sends every country at once. Open requests that use a changed price get a new estimate.</small>
            </div>
          )}

          {history.length > 0 && (
            <details className="pkq-history plist-history">
              <summary><History size={14} aria-hidden="true" /> <span>History</span></summary>
              <ul>
                {history.map((h) => (
                  <li key={`${h.atMs}-${h.action}`}>
                    <span>
                      <strong data-no-translate>{formatDateTime(h.atMs)}</strong>{" "}
                      <span data-no-translate>{h.action === "checked" ? (l === "fr" ? "Vérifiée : c’est bon" : "Checked: looks right") : (l === "fr" ? "Enregistrée" : "Saved")}</span>
                    </span>
                    <small data-no-translate>
                      {h.byLaawol ? `${h.byName || "Laawol"} (Laawol)` : h.byName}
                      {h.countries.length > 0 ? ` · ${h.countries.map(countryName).join(", ")}` : ""}
                    </small>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </article>
  );
}
