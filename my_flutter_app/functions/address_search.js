"use strict";

// Pure helpers for the fast address search (docs/ADDRESS_ENTRY.md section 1).

const MAX_INPUT_LENGTH = 200;
const MAX_PLACE_ID_LENGTH = 300;
const MAX_SESSION_TOKEN_LENGTH = 64;
const MAX_FAST_PREDICTIONS = 6;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;
const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const ADDRESS_ERROR_MESSAGES = {
  address_not_found: "We could not find that address.",
  address_needs_number: "Add the building number.",
  location_invalid: "We could not read your location.",
};

// Returns the cleaned token, "" when absent, or null when present but invalid.
function cleanSessionToken(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (!token) return "";
  if (token.length > MAX_SESSION_TOKEN_LENGTH) return null;
  return SESSION_TOKEN_PATTERN.test(token) ? token : null;
}

function cleanSearchInput(value) {
  const text = String(value ?? "").trim();
  if (text.length > MAX_INPUT_LENGTH) return null;
  return text;
}

// {ok: true, placeId, sessionToken} or {ok: false, error}.
function validateDetailsRequest(data) {
  const placeId = typeof data?.placeId === "string" ? data.placeId.trim() : "";
  if (!placeId || placeId.length > MAX_PLACE_ID_LENGTH ||
      !PLACE_ID_PATTERN.test(placeId)) {
    return {ok: false, error: "address_not_found"};
  }
  const sessionToken = cleanSessionToken(data?.sessionToken);
  if (sessionToken === null) return {ok: false, error: "bad_session_token"};
  return {ok: true, placeId, sessionToken};
}

// "Use where I am now" on the website: {latitude, longitude} from the
// browser. {ok: true, latlng} (rounded to ~10 cm, as Google needs no more)
// or {ok: false, error}.
function validateLocationRequest(data) {
  const latitude = data?.latitude;
  const longitude = data?.longitude;
  if (typeof latitude !== "number" || typeof longitude !== "number" ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 ||
      longitude < -180 || longitude > 180) {
    return {ok: false, error: "location_invalid"};
  }
  return {ok: true, latlng: `${latitude.toFixed(6)},${longitude.toFixed(6)}`};
}

// The reverse-geocode result to use: the first one that is a building
// (street address or premise), so "Use where I am now" never lands on a
// whole neighborhood or ZIP. null when Google found no building.
const BUILDING_TYPES = ["street_address", "premise", "subpremise"];
function pickReverseGeocodeResult(results) {
  for (const result of Array.isArray(results) ? results : []) {
    const types = Array.isArray(result?.types) ? result.types : [];
    if (types.some((type) => BUILDING_TYPES.includes(type))) return result;
  }
  return null;
}

function mapFastPredictions(predictions) {
  const out = [];
  const seen = new Set();
  for (const prediction of Array.isArray(predictions) ? predictions : []) {
    const placeId = String(prediction?.place_id || "").trim();
    if (!placeId || seen.has(placeId)) continue;
    seen.add(placeId);
    const description = String(prediction.description || "").trim();
    const structured = prediction.structured_formatting || {};
    out.push({
      placeId,
      description,
      mainText: String(structured.main_text || description).trim(),
      secondaryText: String(structured.secondary_text || "").trim(),
    });
    if (out.length >= MAX_FAST_PREDICTIONS) break;
  }
  return out;
}

module.exports = {
  ADDRESS_ERROR_MESSAGES,
  MAX_INPUT_LENGTH,
  MAX_SESSION_TOKEN_LENGTH,
  cleanSearchInput,
  cleanSessionToken,
  mapFastPredictions,
  pickReverseGeocodeResult,
  validateDetailsRequest,
  validateLocationRequest,
};
