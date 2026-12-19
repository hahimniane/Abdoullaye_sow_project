"use client";

import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Clock3, MapPin, Plane, RefreshCw, Save } from "lucide-react";

import { PriceRouteFields } from "@/components/business/price-route-fields";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import { emptyRouteDraft, listProblem, priceListFailure, priceListMessage, routeDraftFrom, routePayload, type RouteDraft } from "@/lib/business-price-list";
import { functions } from "@/lib/firebase";
import { currentLanguage } from "@/lib/format";
import { WEEK_DAYS, emptyWeek, weekHasHours, type DayHours, type WeekDay, type WeekHours } from "@/lib/package-requests";
import type { WeightUnit } from "@/lib/package-price-list";
import {
  TO_US_SETTINGS_MESSAGES,
  routeSettingsPayload,
  routeSettingsProblems,
  routeText,
  storedToUsRoute,
  type RouteSettingsDraft,
  type StoredToUsRoute,
} from "@/lib/to-us-route";
import { countryFlag } from "@/lib/calling-code-catalog";
import { OTHER_CITY, US_STATE_OPTIONS, citiesForState } from "@/lib/us-locations";

const ORIGIN_ID = "guinea";
/** A read that has not answered by then shows Retry (the card never spins forever). */
const LOAD_SAFETY_MS = 10_000;

const DAY_LABELS: Record<WeekDay, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

type Props = {
  businessId: string;
  /** The owner (or admin) of the business, or a Laawol platform admin: the server is the judge. */
  canEdit: boolean;
  /** A Laawol admin setting the route up for the business ("Set up by Laawol"). */
  byLaawol?: boolean;
  previewMode?: boolean;
};

const lang = () => (currentLanguage() === "fr" ? "fr" : "en");

function draftOf(stored: StoredToUsRoute): RouteSettingsDraft {
  return { on: stored.on, label: stored.label, address: stored.address, phone: stored.phone, arrivalCity: stored.arrivalCity, arrivalState: stored.arrivalState };
}

/**
 * Guinea -> USA by air, the business's switch and its route (docs/GUINEA_TO_USA.md §9.4): the drop-off office in
 * Conakry, the US city packages arrive in, and the air prices for this route (the price list's own editor). Off and
 * never set up, it is one line with the switch.
 */
export function ToUsRoutePanel({ businessId, canEdit, byLaawol = false, previewMode = false }: Props) {
  const l = lang();
  const [stored, setStored] = useState<StoredToUsRoute | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<RouteSettingsDraft>(() => draftOf(storedToUsRoute({})));
  const [hours, setHours] = useState<WeekHours>(() => emptyWeek());
  const [air, setAir] = useState<RouteDraft>(() => emptyRouteDraft());
  const [unit, setUnit] = useState<WeightUnit>("lb");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  // "Other city" at the end of the city list opens a text box (a city the list does not have).
  const [typingCity, setTypingCity] = useState(false);

  function take(route: StoredToUsRoute) {
    setStored(route);
    setDraft(draftOf(route));
    setHours(route.hours ?? emptyWeek());
    setAir(routeDraftFrom(route.air, l));
    setUnit(route.weightUnit);
  }

  useEffect(() => {
    if (previewMode) {
      take(storedToUsRoute({}));
      return undefined;
    }
    let active = true;
    setLoadFailed(false);
    const timer = setTimeout(() => {
      if (active) setLoadFailed(true);
    }, LOAD_SAFETY_MS);
    httpsCallable<Record<string, unknown>, { routes?: unknown }>(functions, "setPackageRequestSettings")({ action: "to_us_route_get", businessId })
      .then((response) => {
        if (!active) return;
        take(storedToUsRoute({ toUsRoutes: response.data?.routes }, ORIGIN_ID));
        setLoadFailed(false);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // `take` reads the language once per load; a language switch reloads the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, previewMode, attempt]);

  const readOnly = !canEdit || previewMode || stored === null;
  const setupShown = draft.on || Boolean(stored?.address) || Boolean(stored?.arrivalCity);

  function edit(patch: Partial<RouteSettingsDraft>) {
    setFlash("");
    setError("");
    setDraft((d) => ({ ...d, ...patch }));
  }

  function setDay(day: WeekDay, patch: Partial<DayHours>) {
    setFlash("");
    setHours((week) => ({ ...week, [day]: { ...week[day], ...patch } }));
  }

  async function save() {
    const airPayload = routePayload(air, "air");
    const priced = Boolean(airPayload) && ((airPayload?.items as unknown[] | undefined)?.length ?? 0) + Object.keys((airPayload?.perLbCents as Record<string, number> | undefined) ?? {}).length > 0;
    const priceProblem = airPayload ? listProblem({ [ORIGIN_ID]: { sea: emptyRouteDraft(), air } }) : "";
    if (priceProblem) {
      setError(priceListMessage(priceProblem, unit));
      return;
    }
    const problems = routeSettingsProblems(draft, priced);
    if (problems.length > 0) {
      setError(TO_US_SETTINGS_MESSAGES[problems[0]] ?? problems[0]);
      return;
    }
    setBusy(true);
    setError("");
    setFlash("");
    try {
      const response = await httpsCallable<Record<string, unknown>, { routes?: unknown }>(functions, "setPackageRequestSettings")(
        routeSettingsPayload(businessId, ORIGIN_ID, draft, airPayload, unit, weekHasHours(hours) ? hours : null),
      );
      take(storedToUsRoute({ toUsRoutes: response.data?.routes }, ORIGIN_ID));
      setFlash("Saved.");
    } catch (err) {
      const failure = priceListFailure(err, unit);
      const reason = String((err as { details?: { reason?: unknown } })?.details?.reason ?? "");
      setError(TO_US_SETTINGS_MESSAGES[reason] ?? failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="panel plist to-us-route">
      <div className="panel-header">
        <div>
          <Plane size={18} aria-hidden="true" />
          <h2>Route settings</h2>
        </div>
      </div>
      <div className="to-us-route-body">
      {stored === null && !loadFailed && (
        <div className="empty-state"><RefreshCw className="spin" size={16} aria-hidden="true" /> Loading…</div>
      )}
      {stored === null && loadFailed && (
        <div className="pkq-banner warn" role="alert">
          <span>Could not load. Try again.</span>
          <button className="lst-btn ghost" onClick={() => setAttempt((n) => n + 1)} type="button"><RefreshCw size={14} aria-hidden="true" /> Try again</button>
        </div>
      )}
      {stored !== null && (
        <>
          {stored.updatedByLaawol && !byLaawol && <p className="pkq-banner" role="status">Set up by Laawol</p>}
          <div className="tus-settings-head">
            <span className="tus-route-pill">
              <span aria-hidden="true">{countryFlag("GN")}</span>
              <span data-no-translate>{routeText(ORIGIN_ID, l)}</span>
              <span aria-hidden="true">{countryFlag("US")}</span>
              <Plane aria-hidden="true" size={16} />
            </span>
            <label className="tus-switch">
              <span>Route on</span>
              <input aria-label="We ship from Guinea to the USA by air" checked={draft.on} disabled={readOnly || busy} onChange={(event) => edit({ on: event.target.checked })} role="switch" type="checkbox" />
            </label>
          </div>
          {!setupShown && <p className="pkq-muted">We ship from Guinea to the USA by air</p>}

          {setupShown && (
            <div className="tus-settings-grid">
              <div className="tus-settings-col">
                <section className="pkq-settings-block">
                  <h4><MapPin size={16} aria-hidden="true" /> Office in Conakry</h4>
                  <label className="lst-field">
                    <span>Office name</span>
                    <input data-no-translate disabled={readOnly} maxLength={80} onChange={(event) => edit({ label: event.target.value })} placeholder="Conakry" value={draft.label} />
                  </label>
                  <label className="lst-field">
                    <span>Address</span>
                    <input data-no-translate disabled={readOnly} maxLength={200} onChange={(event) => edit({ address: event.target.value })} value={draft.address} />
                  </label>
                  <CustomerPhoneField disabled={readOnly} id="to-us-office-phone" initialCountryCode="GN" label="Phone" onChange={(value) => edit({ phone: value })} value={draft.phone} />
                </section>

                <section className="pkq-settings-block">
                  <h4><Plane size={16} aria-hidden="true" /> Arrival city</h4>
                  <div className="plist-cadence">
                    <label className="lst-field">
                      <span>State</span>
                      <select disabled={readOnly} onChange={(event) => { const next = event.target.value; setTypingCity(false); edit({ arrivalState: next, arrivalCity: citiesForState(next).includes(draft.arrivalCity) ? draft.arrivalCity : "" }); }} value={draft.arrivalState}>
                        <option value="">Choose the state</option>
                        {US_STATE_OPTIONS.map((state) => (
                          <option data-no-translate key={state.code} value={state.code}>{state.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="lst-field">
                      <span>City</span>
                      {(() => {
                        const cities = citiesForState(draft.arrivalState).filter((city) => city !== OTHER_CITY);
                        const listed = !typingCity && (!draft.arrivalCity || cities.includes(draft.arrivalCity));
                        return (
                          <select
                            disabled={readOnly || !draft.arrivalState}
                            onChange={(event) => {
                              if (event.target.value === OTHER_CITY) {
                                setTypingCity(true);
                                edit({ arrivalCity: "" });
                              } else {
                                setTypingCity(false);
                                edit({ arrivalCity: event.target.value });
                              }
                            }}
                            value={listed ? draft.arrivalCity : OTHER_CITY}
                          >
                            <option value="">Choose the city</option>
                            {cities.map((city) => (
                              <option data-no-translate key={city} value={city}>{city}</option>
                            ))}
                            <option value={OTHER_CITY}>Other city</option>
                          </select>
                        );
                      })()}
                    </label>
                  </div>
                  {(typingCity || (draft.arrivalCity && !citiesForState(draft.arrivalState).includes(draft.arrivalCity))) && (
                    <label className="lst-field">
                      <span>Type the city</span>
                      <input data-no-translate disabled={readOnly} maxLength={80} onChange={(event) => edit({ arrivalCity: event.target.value })} value={draft.arrivalCity} />
                    </label>
                  )}
                </section>

                <section className="pkq-settings-block">
                  <h4>Air prices</h4>
                  <PriceRouteFields
                    lang={l}
                    mode="air"
                    onEdit={(change) => { setFlash(""); setError(""); setAir((current) => change(current)); }}
                    onUnit={(choice) => { setFlash(""); setUnit(choice); }}
                    readOnly={readOnly}
                    route={air}
                    unit={unit}
                    unitChanged={stored.air !== null && unit !== stored.weightUnit}
                  />
                </section>
              </div>

              <div className="tus-settings-col">
                <section className="pkq-settings-block">
                  <h4><Clock3 size={16} aria-hidden="true" /> Office hours</h4>
                  <div className="pkq-hours">
                    {WEEK_DAYS.map((day) => {
                      const value = hours[day];
                      return (
                        <div className="pkq-hours-row tus-hours-row" key={day}>
                          <label className="ctn-notify">
                            <input checked={value.open} disabled={readOnly} onChange={(event) => setDay(day, { open: event.target.checked })} type="checkbox" />
                            <span>{DAY_LABELS[day]}</span>
                          </label>
                          {value.open ? (
                            <span className="tus-hours-times">
                              <input aria-label="Opens" disabled={readOnly} onChange={(event) => setDay(day, { from: event.target.value })} type="time" value={value.from} />
                              <span aria-hidden="true">–</span>
                              <input aria-label="Closes" disabled={readOnly} onChange={(event) => setDay(day, { to: event.target.value })} type="time" value={value.to} />
                            </span>
                          ) : (
                            <small className="pkq-muted">Closed</small>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {error && <div className="lst-form-error" role="alert">{error}</div>}
          {flash && <p className="pkq-banner" role="status">{flash}</p>}
          {!readOnly && setupShown && (
            <div className="plist-actions tus-settings-actions">
              <button className="lst-add tus-staff-save" data-loading={busy} disabled={busy} onClick={() => void save()} type="button">
                {busy ? <RefreshCw className="spin" size={14} aria-hidden="true" /> : <Save size={14} aria-hidden="true" />} {busy ? "Saving..." : "Save"}
              </button>
            </div>
          )}
        </>
      )}
      </div>
    </article>
  );
}
