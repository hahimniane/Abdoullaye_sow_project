"use client";

import { useEffect, useId, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { LocateFixed, MapPin, Search } from "lucide-react";

import { COUNTRY_NAMES } from "@/lib/country-catalog";
import { functions } from "@/lib/firebase";
import { US_STATE_OPTIONS, withSelected } from "@/lib/us-locations";
import {
  type StructuredAddress,
  EMPTY_STRUCTURED_ADDRESS,
  structuredAddressFromLine,
  structuredAddressFromSuggestion,
} from "@/lib/address-fields";
import {
  SEARCH_PAUSE_MS,
  US_COUNTRY_NAME,
  type AddressPrediction,
  buildRows,
  confirmedCardLines,
  detailsFailureKind,
  isConfirmed,
  LOCATE_FAILURE_TEXT,
  locateFailureKind,
  moveActive,
  newSessionToken,
  normalizePredictions,
  normalizeZip,
  predictionHasParts,
  shouldSearch,
  withCountry,
} from "@/lib/address-search";

const CALL_TIMEOUT_MS = 30_000;

export type AddressSuggestion = {
  description: string;
  placeId: string;
  borough?: string;
  formattedAddress?: string;
  latitude?: number;
  longitude?: number;
  // Named parts from pickupAddressDetails. Optional so a client build that
  // is newer than the deployed callable degrades to the single line instead
  // of rendering an empty form.
  streetLine?: string;
  apartment?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  postalCode?: string;
  country?: string;
  countryCode?: string;
};

async function callWithTimeout<Result>(promise: Promise<Result>): Promise<Result> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("The request timed out. Try again.")),
          CALL_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function fetchPredictions(input: string, sessionToken: string) {
  const callable = httpsCallable<
    { input: string; sessionToken: string; fast: boolean },
    unknown
  >(functions, "suggestPickupAddresses");
  const response = await callWithTimeout(
    callable({ input, sessionToken, fast: true }),
  );
  return normalizePredictions(response.data);
}

// One Details call on a pick, with the same session token as the search, so
// Google bills a single session. An older server that already sent the parts
// needs no second call.
async function fetchDetails(
  prediction: AddressPrediction,
  sessionToken: string,
): Promise<AddressSuggestion> {
  let found: Partial<AddressSuggestion>;
  if (predictionHasParts(prediction)) {
    found = prediction.source as Partial<AddressSuggestion>;
  } else {
    const callable = httpsCallable<
      { placeId: string; sessionToken: string },
      Partial<AddressSuggestion>
    >(functions, "suggestPickupAddresses");
    const response = await callWithTimeout(
      callable({ placeId: prediction.placeId, sessionToken }),
    );
    found = response.data ?? {};
  }
  return {
    ...found,
    placeId: prediction.placeId,
    description: found.description || prediction.description,
    streetLine: found.streetLine || prediction.mainText,
  };
}

// "Use where I am now": the browser's position, then one server lookup
// (suggestPickupAddresses with {latitude, longitude}) that answers like a
// picked suggestion. The phone app uses the phone's own geocoder.
const LOCATE_TIMEOUT_MS = 20_000;

function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ code: "unsupported" });
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      maximumAge: 60_000,
      timeout: LOCATE_TIMEOUT_MS,
    });
  });
}

async function fetchAddressFromLocation(): Promise<AddressSuggestion> {
  const position = await currentPosition();
  const callable = httpsCallable<
    { latitude: number; longitude: number },
    Partial<AddressSuggestion>
  >(functions, "suggestPickupAddresses");
  const response = await callWithTimeout(
    callable({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    }),
  );
  const found = response.data ?? {};
  return {
    ...found,
    placeId: found.placeId || "",
    description: found.description || found.formattedAddress || "",
  };
}

type PickProblem = "" | "needs_number" | "other";

// The search field: search icon, spinner, one listbox of suggestions with
// "Enter the address yourself" last. Shared by the whole-address component
// and by callers that keep their own city/state fields.
function AddressSearchBox({
  autoFocus = false,
  disabled = false,
  id,
  label,
  onBlur,
  onManual,
  onPick,
  onTextChange,
  required,
  searchOnMount = false,
  suggestionsEnabled,
  value,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  id: string;
  label: string;
  onBlur?: () => void;
  onManual: () => void;
  onPick: (suggestion: AddressSuggestion) => void;
  onTextChange: (text: string) => void;
  required: boolean;
  searchOnMount?: boolean;
  suggestionsEnabled: boolean;
  value: string;
}) {
  const [predictions, setPredictions] = useState<AddressPrediction[]>([]);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchedText, setSearchedText] = useState("");
  const [pickProblem, setPickProblem] = useState<PickProblem>("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [touched, setTouched] = useState(false);
  const sessionRef = useRef(newSessionToken());
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requestRef = useRef(0);
  const listboxId = `${id}-suggestions`;
  const query = value.trim();
  const rows = buildRows(predictions, { manual: true });
  const showList =
    open && suggestionsEnabled && shouldSearch(query) && searchedText === query;
  const invalid = required && touched && query.length === 0;

  function runSearch(text: string) {
    clearTimeout(timerRef.current);
    const clean = text.trim();
    const request = ++requestRef.current;
    if (!suggestionsEnabled || !shouldSearch(clean)) {
      setPredictions([]);
      setSearching(false);
      setSearchFailed(false);
      setSearchedText("");
      setActiveIndex(-1);
      return;
    }
    setSearching(true);
    timerRef.current = setTimeout(() => {
      void fetchPredictions(clean, sessionRef.current)
        .then((result) => {
          if (request !== requestRef.current) return;
          setPredictions(result);
          setSearchFailed(false);
          setSearchedText(clean);
          setActiveIndex(-1);
        })
        .catch(() => {
          if (request !== requestRef.current) return;
          setPredictions([]);
          setSearchFailed(true);
          setSearchedText(clean);
          setActiveIndex(-1);
        })
        .finally(() => {
          if (request === requestRef.current) setSearching(false);
        });
    }, SEARCH_PAUSE_MS);
  }

  useEffect(() => {
    if (searchOnMount) {
      setOpen(true);
      runSearch(value);
    }
    return () => {
      requestRef.current += 1;
      clearTimeout(timerRef.current);
    };
    // Mount only: later searches start from typing, never from a value the
    // caller sets after a pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pick(prediction: AddressPrediction) {
    setOpen(false);
    setActiveIndex(-1);
    setPickProblem("");
    setPicking(true);
    requestRef.current += 1;
    clearTimeout(timerRef.current);
    setSearching(false);
    try {
      const suggestion = await fetchDetails(prediction, sessionRef.current);
      // A new session starts after every pick.
      sessionRef.current = newSessionToken();
      setPredictions([]);
      setSearchedText("");
      onPick(suggestion);
    } catch (error) {
      setPickProblem(
        detailsFailureKind(error) === "needs_number" ? "needs_number" : "other",
      );
      setOpen(true);
    } finally {
      setPicking(false);
    }
  }

  function chooseRow(index: number) {
    const row = rows[index];
    if (!row) return;
    if (row.kind === "prediction") {
      void pick(row.prediction);
    } else if (row.kind === "manual") {
      setOpen(false);
      setActiveIndex(-1);
      onManual();
    }
  }

  const statusLine = pickProblem === "needs_number"
    ? "Add the building number."
    : pickProblem === "other"
      ? "We could not load that address. Try another or enter it yourself."
      : searchFailed && showList
        ? "No suggestions right now. You can type the address."
        : "";

  return (
    <div className="addr-search">
      <label className="addr-label" htmlFor={id}>
        {label}
      </label>
      <div className="addr-control">
        <Search aria-hidden="true" className="addr-icon" size={18} />
        <input
          aria-activedescendant={
            showList && activeIndex >= 0
              ? `${listboxId}-option-${activeIndex}`
              : undefined
          }
          aria-autocomplete="list"
          aria-busy={searching || picking}
          aria-controls={suggestionsEnabled ? listboxId : undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          aria-expanded={showList}
          aria-haspopup="listbox"
          aria-invalid={invalid}
          autoComplete="off"
          autoFocus={autoFocus}
          className="addr-input"
          disabled={disabled}
          id={id}
          onBlur={() => {
            setTouched(true);
            setOpen(false);
            onBlur?.();
          }}
          onChange={(event) => {
            setPickProblem("");
            setOpen(true);
            onTextChange(event.target.value);
            runSearch(event.target.value);
          }}
          onFocus={() => {
            if (shouldSearch(query)) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              if (!showList) return;
              event.preventDefault();
              setActiveIndex((current) =>
                moveActive(current, event.key as "ArrowDown" | "ArrowUp", rows.length),
              );
            } else if (event.key === "Enter" && showList && activeIndex >= 0) {
              event.preventDefault();
              chooseRow(activeIndex);
            } else if (event.key === "Escape" && showList) {
              event.preventDefault();
              setOpen(false);
              setActiveIndex(-1);
            }
          }}
          placeholder={
            suggestionsEnabled ? "Start typing your address" : "Enter an address"
          }
          required={required}
          role="combobox"
          value={value}
        />
        {(searching || picking) && (
          <span aria-hidden="true" className="loading-spinner addr-spinner" />
        )}
      </div>
      {invalid && (
        <small className="addr-note error" id={`${id}-error`}>
          Enter a complete address.
        </small>
      )}
      {showList && (
        <div
          aria-label="Address suggestions"
          className="addr-list"
          id={listboxId}
          role="listbox"
        >
          {rows.map((row, index) => {
            const optionId = `${listboxId}-option-${index}`;
            const active = activeIndex === index;
            return (
              <div
                aria-selected={active}
                className={`addr-row${active ? " active" : ""}${row.kind === "manual" ? " manual" : ""}`}
                id={optionId}
                key={row.kind === "prediction" ? row.prediction.placeId : row.kind}
                onClick={() => chooseRow(index)}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
              >
                {row.kind === "prediction" ? (
                  <>
                    <MapPin aria-hidden="true" className="addr-icon" size={18} />
                    <span className="addr-row-text">
                      <strong>{row.prediction.mainText}</strong>
                      {row.prediction.secondaryText && (
                        <small>{row.prediction.secondaryText}</small>
                      )}
                    </span>
                  </>
                ) : (
                  <span className="addr-row-text">
                    <strong>Enter the address yourself</strong>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {statusLine && (
        <small
          className={`addr-note${pickProblem ? " error" : ""}`}
          role="status"
        >
          {statusLine}
        </small>
      )}
    </div>
  );
}

// Address search for callers that keep their own city/state/ZIP fields (the
// fleet pickers and the office-location editor): one search field whose pick
// reports the full parts through onSelect.
export function AddressAutocomplete({
  id,
  label = "Address",
  onBlur,
  onChange,
  onSelect,
  required = true,
  suggestionsEnabled,
  value,
}: {
  id: string;
  label?: string;
  onBlur?: () => void;
  onChange: (value: string) => void;
  onSelect: (suggestion: AddressSuggestion) => void;
  required?: boolean;
  suggestionsEnabled: boolean;
  value: string;
}) {
  return (
    <div className="customer-address-field customer-form-span addr">
      <AddressSearchBox
        id={id}
        label={label}
        onBlur={onBlur}
        // Without their own manual fields the caller types in the same box.
        onManual={() => document.getElementById(id)?.focus()}
        onPick={onSelect}
        onTextChange={onChange}
        required={required}
        suggestionsEnabled={suggestionsEnabled}
        value={value}
      />
    </div>
  );
}

// "Apt, suite, floor (optional)": the one apartment box every address form
// uses (owner 2026-12-19: every address needs one). Shared, so its label,
// autocomplete and French stay one.
export function ApartmentField({
  disabled = false,
  id,
  maxLength,
  onBlur,
  onChange,
  value,
}: {
  disabled?: boolean;
  id: string;
  maxLength?: number;
  onBlur?: () => void;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="addr-field">
      <label className="addr-label" htmlFor={id}>
        Apt, suite, floor (optional)
      </label>
      <input
        autoComplete="address-line2"
        className="addr-input plain"
        disabled={disabled}
        id={id}
        maxLength={maxLength}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        type="text"
        value={value}
      />
    </div>
  );
}

// The customer's address as separate, editable fields. Search first: one
// field with suggestions; a pick becomes a confirmed card with "Change" and
// an optional apartment; "Enter the address yourself" opens the manual
// fields. Nothing forces the customer to accept a suggestion.
//
// Pickups are in the United States, so there is no Country field (the text
// "United States" shows instead). A caller that needs another country passes
// allowOtherCountries and gets the previous country and free-text region.
export function StructuredAddressFields({
  allowOtherCountries = false,
  disabled = false,
  idPrefix,
  locateEnabled = false,
  onBlur,
  onChange,
  required = true,
  streetLabel = "Street address",
  suggestionsEnabled,
  value,
}: {
  allowOtherCountries?: boolean;
  disabled?: boolean;
  idPrefix: string;
  // Shows the big "Use where I am now" button above the search (the pickup
  // screen), as in the phone app.
  locateEnabled?: boolean;
  onBlur?: () => void;
  // The chosen suggestion travels with the change so a caller can apply
  // server-derived extras (the pickup borough) in the same state update
  // instead of a second, racing one.
  onChange: (value: StructuredAddress, suggestion?: AddressSuggestion) => void;
  required?: boolean;
  streetLabel?: string;
  suggestionsEnabled: boolean;
  value: StructuredAddress;
}) {
  const [manual, setManual] = useState(false);
  const [changing, setChanging] = useState(false);
  const [searchKey, setSearchKey] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState("");
  const groupId = useId();
  const confirmed = !manual && !changing && isConfirmed(value);
  const isUnitedStates =
    !allowOtherCountries || value.country.trim() === US_COUNTRY_NAME;
  const stateOptions = withSelected(
    US_STATE_OPTIONS.map((option) => option.code),
    value.state.trim(),
  );

  function emit(next: StructuredAddress, suggestion?: AddressSuggestion) {
    onChange(withCountry(next, allowOtherCountries), suggestion);
  }

  async function locate() {
    if (locating) return;
    setLocating(true);
    setLocateError("");
    try {
      const suggestion = await fetchAddressFromLocation();
      const next = structuredAddressFromSuggestion(suggestion, value);
      // A located address with a city is a confirmed one; anything thinner
      // opens the fields so the customer can finish it (as in the app).
      setChanging(false);
      setManual(!isConfirmed(next));
      emit(next, suggestion);
    } catch (error) {
      setLocateError(LOCATE_FAILURE_TEXT[locateFailureKind(error)]);
    } finally {
      setLocating(false);
    }
  }

  const locateBlock = locateEnabled && !confirmed ? (
    <div className="addr-locate-wrap">
      <button
        className="addr-locate"
        data-loading={locating}
        disabled={disabled || locating}
        onClick={() => void locate()}
        type="button"
      >
        <LocateFixed aria-hidden="true" size={24} strokeWidth={2.5} />
        <span data-speak="">
          {locating ? "Finding where you are..." : "Use where I am now"}
        </span>
      </button>
      {locateError && (
        <p className="addr-note error" role="alert">
          {locateError}
        </p>
      )}
      <p aria-hidden="true" className="addr-or">
        <span>or type it</span>
      </p>
    </div>
  ) : null;

  const apartmentField = (
    <ApartmentField
      disabled={disabled}
      id={`${idPrefix}-apartment`}
      onBlur={onBlur}
      onChange={(apartment) => emit({ ...value, apartment })}
      value={value.apartment}
    />
  );

  return (
    <div
      aria-labelledby={`${groupId}-label`}
      className="addr customer-form-span"
      role="group"
    >
      <span className="addr-group-label" hidden id={`${groupId}-label`}>
        {streetLabel}
      </span>
      {locateBlock}
      {manual ? (
        <>
          <div className="addr-field">
            <label className="addr-label" htmlFor={`${idPrefix}-street`}>
              {streetLabel}
            </label>
            <input
              autoComplete="address-line1"
              className="addr-input plain"
              disabled={disabled}
              id={`${idPrefix}-street`}
              onBlur={onBlur}
              onChange={(event) =>
                emit(structuredAddressFromLine(event.target.value, value))
              }
              required={required}
              type="text"
              value={value.streetLine}
            />
          </div>
          {apartmentField}
          <div className="addr-field">
            <label className="addr-label" htmlFor={`${idPrefix}-city`}>
              City
            </label>
            <input
              autoComplete="address-level2"
              className="addr-input plain"
              disabled={disabled}
              id={`${idPrefix}-city`}
              onBlur={onBlur}
              onChange={(event) => emit({ ...value, city: event.target.value })}
              type="text"
              value={value.city}
            />
          </div>
          <div className="addr-pair">
            <div className="addr-field">
              <label className="addr-label" htmlFor={`${idPrefix}-state`}>
                {isUnitedStates ? "State" : "State or region"}
              </label>
              {isUnitedStates ? (
                <select
                  autoComplete="address-level1"
                  className="addr-input plain"
                  disabled={disabled}
                  id={`${idPrefix}-state`}
                  onBlur={onBlur}
                  onChange={(event) =>
                    emit({ ...value, state: event.target.value })
                  }
                  value={value.state.trim()}
                >
                  <option value="">Select a state</option>
                  {stateOptions.map((code) => (
                    <option key={code} value={code}>
                      {US_STATE_OPTIONS.find((option) => option.code === code)
                        ?.name ?? code}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  autoComplete="address-level1"
                  className="addr-input plain"
                  disabled={disabled}
                  id={`${idPrefix}-state`}
                  onBlur={onBlur}
                  onChange={(event) =>
                    emit({ ...value, state: event.target.value })
                  }
                  type="text"
                  value={value.state}
                />
              )}
            </div>
            <div className="addr-field">
              <label className="addr-label" htmlFor={`${idPrefix}-postal-code`}>
                {isUnitedStates ? "ZIP code" : "ZIP or postal code"}
              </label>
              <input
                autoComplete="postal-code"
                className="addr-input plain"
                disabled={disabled}
                id={`${idPrefix}-postal-code`}
                inputMode="numeric"
                maxLength={isUnitedStates ? 5 : undefined}
                onBlur={onBlur}
                onChange={(event) =>
                  emit({
                    ...value,
                    postalCode: isUnitedStates
                      ? normalizeZip(event.target.value)
                      : event.target.value,
                  })
                }
                type="text"
                value={value.postalCode}
              />
            </div>
          </div>
          {allowOtherCountries ? (
            <div className="addr-field">
              <label className="addr-label" htmlFor={`${idPrefix}-country`}>
                Country
              </label>
              <select
                autoComplete="country-name"
                className="addr-input plain"
                disabled={disabled}
                id={`${idPrefix}-country`}
                onBlur={onBlur}
                onChange={(event) =>
                  emit({ ...value, country: event.target.value })
                }
                value={value.country.trim()}
              >
                <option value="">Select a country</option>
                {withSelected([...COUNTRY_NAMES], value.country.trim()).map(
                  (country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ),
                )}
              </select>
            </div>
          ) : (
            <p className="addr-country">United States</p>
          )}
          <button
            className="addr-link"
            disabled={disabled}
            onClick={() => {
              setManual(false);
              setChanging(true);
              setSearchKey((key) => key + 1);
            }}
            type="button"
          >
            Search instead
          </button>
        </>
      ) : confirmed ? (
        <>
          <div className="addr-card">
            <MapPin aria-hidden="true" className="addr-icon" size={20} />
            <span className="addr-row-text">
              <strong>{confirmedCardLines(value).title}</strong>
              <small>{confirmedCardLines(value).subtitle}</small>
            </span>
            <button
              className="addr-change"
              disabled={disabled}
              onClick={() => {
                setChanging(true);
                setSearchKey((key) => key + 1);
              }}
              type="button"
            >
              Change
            </button>
          </div>
          {apartmentField}
        </>
      ) : (
        <AddressSearchBox
          autoFocus={searchKey > 0}
          disabled={disabled}
          id={`${idPrefix}-street`}
          key={searchKey}
          label={streetLabel}
          onBlur={onBlur}
          onManual={() => setManual(true)}
          onPick={(suggestion) => {
            setChanging(false);
            emit(structuredAddressFromSuggestion(suggestion, value), suggestion);
          }}
          // Typing again clears the old pick, so a stale city or ZIP never
          // rides along with new text. The apartment stays.
          onTextChange={(text) =>
            emit({
              ...EMPTY_STRUCTURED_ADDRESS,
              apartment: value.apartment,
              streetLine: text,
            })
          }
          required={required}
          searchOnMount={searchKey > 0}
          suggestionsEnabled={suggestionsEnabled}
          value={value.streetLine}
        />
      )}
    </div>
  );
}
