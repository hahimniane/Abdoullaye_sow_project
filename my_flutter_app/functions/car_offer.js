"use strict";

/**
 * Which businesses take cars to which country (docs/ONE_DOOR.md §3).
 *
 * One rule, read by the old car-transport marketplace (listTransportBusiness
 * Options, eligibleTransportProviders) and by the package request form
 * ("one door": a car is a piece of a package request). A business takes
 * cars to a country when it is approved, its enabled services include
 * carTransport, and that destination country is active with car transport
 * available.
 *
 * Pure: no Firestore. index.js loads the documents and decides with these.
 */

const CAR_SERVICE = "carTransport";

/**
 * @param {object} country A destinationCountries document.
 * @return {?object} Its per-service availability map, or null (an older
 *   document with no map).
 */
function destinationServiceMap(country) {
  const availability = country?.serviceAvailability;
  return availability && typeof availability === "object" ?
    availability :
    null;
}

/**
 * Whether a destination offers one service (barrelShipping, freightAir,
 * freightSea, carTransport): the per-service map when it has the key, else
 * what the older fields imply.
 *
 * @param {object} country A destinationCountries document.
 * @param {string} serviceKey The service.
 * @return {boolean} Whether it is offered.
 */
function destinationServiceEnabled(country, serviceKey) {
  const availability = destinationServiceMap(country);
  if (availability &&
      Object.prototype.hasOwnProperty.call(availability, serviceKey)) {
    return availability[serviceKey] === true;
  }

  const isActive = country?.isActive === true;
  if (serviceKey === "barrelShipping") {
    return isActive && Number(country?.barrelShippingPrice || 0) > 0;
  }
  if (serviceKey === "freightAir") {
    return isActive && Number(country?.freightAirPricePerKg || 0) > 0;
  }
  if (serviceKey === "freightSea") {
    return isActive && Number(country?.freightSeaPricePerKg || 0) > 0;
  }
  if (serviceKey === CAR_SERVICE) {
    return isActive && country?.carTransportAvailable === true;
  }
  return false;
}

/**
 * @param {object} country A destinationCountries document.
 * @return {boolean} Whether the destination is active with car transport.
 */
function carTransportDestinationAvailable(country) {
  return country?.isActive === true &&
    destinationServiceEnabled(country, CAR_SERVICE);
}

/**
 * Whether a business has the car transport service switched on. A business
 * that never chose its services has the default list, which includes car
 * transport (index.js DEFAULT_BUSINESS_SERVICES: everything but inventory);
 * a stored value that is not a list has none.
 *
 * @param {*} enabledServices The business's `enabledServices`.
 * @return {boolean} Whether carTransport is on.
 */
function businessHasCarService(enabledServices) {
  if (enabledServices === undefined || enabledServices === null) return true;
  return Array.isArray(enabledServices) &&
    enabledServices.includes(CAR_SERVICE);
}

/**
 * Whether a business takes cars to a destination.
 *
 * @param {object} business The business document.
 * @param {object} destination Its destinationCountries document.
 * @return {boolean} True when approved, carTransport on and the destination
 *   active with car transport available.
 */
function takesCars(business, destination) {
  return String(business?.status ?? "").trim() === "approved" &&
    businessHasCarService(business?.enabledServices) &&
    carTransportDestinationAvailable(destination);
}

module.exports = {
  CAR_SERVICE,
  destinationServiceMap,
  destinationServiceEnabled,
  carTransportDestinationAvailable,
  businessHasCarService,
  takesCars,
};
