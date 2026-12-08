"use strict";

/**
 * A business's logo for its package labels (docs/LABEL_LOGO.md).
 *
 * Labels print on a black-only thermal printer, so this is not the colour
 * logo receipts use (`documentLogo`): it is a small black-and-white PNG the
 * console made from the logo the business uploaded, kept on the business
 * record itself as a data URI (`labelLogo`). The label drawers (website and
 * app) get it inside the `getPackageLabels` answer, so they never fetch an
 * image from another site (a fetched image would block reading the canvas
 * back to send it to the printer).
 *
 * Pure: no Firestore.
 */

const LABEL_LOGO_PREFIX = "data:image/png;base64,";
// A 1-bit logo 640 dots wide is a few KB; 150 KB leaves room for a busy one
// and keeps the business record far below Firestore's 1 MB.
const LABEL_LOGO_MAX_BYTES = 150 * 1024;
// What the console makes: at most 640 x 320 dots (it scales down to fit).
const LABEL_LOGO_MAX_WIDTH = 1200;
const LABEL_LOGO_MAX_HEIGHT = 800;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Width and height of a PNG from its IHDR, or null when `bytes` is no PNG.
 *
 * @param {Buffer} bytes The file.
 * @return {{width: number, height: number}|null} Its size.
 */
function pngSize(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  if (bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width > 0 && height > 0 ? {width, height} : null;
}

/**
 * Checks a label logo sent by the console. "" (or nothing) means "remove
 * it". Anything else must be a PNG data URI, small, of a sane size.
 *
 * @param {*} value What the caller sent.
 * @return {{ok: true, logo: string, width: number, height: number}|
 *   {ok: false, reason: string}} The logo to save ("" = remove), or why not.
 */
function checkLabelLogo(value) {
  if (value === undefined || value === null || value === "") {
    return {ok: true, logo: "", width: 0, height: 0};
  }
  if (typeof value !== "string" || !value.startsWith(LABEL_LOGO_PREFIX)) {
    return {ok: false, reason: "not_png"};
  }
  const base64 = value.slice(LABEL_LOGO_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return {ok: false, reason: "not_png"};
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > LABEL_LOGO_MAX_BYTES) {
    return {ok: false, reason: "too_big"};
  }
  const size = pngSize(bytes);
  if (!size) return {ok: false, reason: "not_png"};
  if (size.width > LABEL_LOGO_MAX_WIDTH ||
      size.height > LABEL_LOGO_MAX_HEIGHT) {
    return {ok: false, reason: "too_big"};
  }
  return {ok: true, logo: value, width: size.width, height: size.height};
}

/**
 * The label logo saved on a business, "" when it has none (or what is saved
 * is not a usable one: an old or hand-edited value never breaks a label).
 *
 * @param {object} business The business record.
 * @return {string} The PNG data URI, or "".
 */
function labelLogoOf(business) {
  const value = business && typeof business === "object" ?
    business.labelLogo : "";
  const checked = checkLabelLogo(value);
  return checked.ok ? checked.logo : "";
}

const LABEL_LOGO_MESSAGES = Object.freeze({
  not_png: "The label logo must be a PNG picture.",
  too_big: "The label logo is too big. Use a smaller picture.",
});

module.exports = {
  LABEL_LOGO_MAX_BYTES,
  LABEL_LOGO_MESSAGES,
  LABEL_LOGO_PREFIX,
  checkLabelLogo,
  labelLogoOf,
  pngSize,
};
