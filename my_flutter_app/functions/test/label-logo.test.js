"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {checkLabelLogo, labelLogoOf, pngSize, LABEL_LOGO_MAX_BYTES} =
  require("../label_logo");

// A real 1 x 1 black PNG.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6" +
  "fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";

/**
 * A PNG header claiming `w` x `h`, padded to `bytes`.
 *
 * @param {number} w Width.
 * @param {number} h Height.
 * @param {number} bytes File size.
 * @return {string} The data URI.
 */
function fakePng(w, h, bytes = 64) {
  const b = Buffer.alloc(bytes);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return "data:image/png;base64," + b.toString("base64");
}

describe("label logo", () => {
  it("accepts a small PNG and reads its size", () => {
    const out = checkLabelLogo(PNG);
    assert.deepEqual(out, {ok: true, logo: PNG, width: 1, height: 1});
    assert.deepEqual(checkLabelLogo(fakePng(640, 269)).ok, true);
  });

  it("treats nothing as remove", () => {
    for (const v of [undefined, null, ""]) {
      assert.deepEqual(checkLabelLogo(v), {ok: true, logo: "", width: 0,
        height: 0});
    }
  });

  it("refuses what is not a PNG", () => {
    for (const v of [42, "hello", "data:image/jpeg;base64,/9j/4AAQ",
      "data:image/png;base64,not base64!", "data:image/png;base64,AAAA",
      "https://example.com/logo.png"]) {
      assert.deepEqual(checkLabelLogo(v), {ok: false, reason: "not_png"},
          String(v));
    }
  });

  it("refuses one too heavy or too large", () => {
    assert.equal(checkLabelLogo(fakePng(5000, 200)).reason, "too_big");
    assert.equal(checkLabelLogo(fakePng(200, 5000)).reason, "too_big");
    assert.equal(
        checkLabelLogo(fakePng(640, 200, LABEL_LOGO_MAX_BYTES + 10)).reason,
        "too_big");
  });

  it("reads a business's logo, never a broken one", () => {
    assert.equal(labelLogoOf({labelLogo: PNG}), PNG);
    assert.equal(labelLogoOf({labelLogo: "data:image/png;base64,AAAA"}), "");
    assert.equal(labelLogoOf({}), "");
    assert.equal(labelLogoOf(null), "");
    assert.equal(pngSize(Buffer.from("nope")), null);
  });
});
