import assert from "node:assert/strict";
import test from "node:test";

import { labelLogoPixels, labelLogoTargetSize, LABEL_LOGO_MAX_H, LABEL_LOGO_MAX_W } from "./label-logo.ts";

/** A w x h RGBA picture, white, with `paint(x, y)` giving the pixels that are not. */
function picture(w: number, h: number, paint: (x: number, y: number) => [number, number, number, number] | null): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = paint(x, y);
    if (c) px.set(c, (y * w + x) * 4);
  }
  return px;
}

test("cuts the logo to its dark part and makes it black and white", () => {
  // A 10 x 6 picture with a black 3 x 2 block at (4, 2).
  const px = picture(10, 6, (x, y) => (x >= 4 && x < 7 && y >= 2 && y < 4 ? [0, 0, 0, 255] : null));
  const out = labelLogoPixels(px, 10, 6);
  assert.ok(out);
  assert.deepEqual([out.left, out.top, out.width, out.height], [4, 2, 3, 2]);
  assert.deepEqual([...out.dark], [1, 1, 1, 1, 1, 1]);
});

test("colour: dark colours print, light ones do not", () => {
  // Gold (a typical logo accent) is dark enough to print; light grey is not.
  const gold = labelLogoPixels(picture(2, 1, (x) => (x === 0 ? [200, 150, 30, 255] : null)), 2, 1);
  assert.equal(gold?.width, 1);
  assert.equal(labelLogoPixels(picture(2, 1, () => [220, 220, 220, 255]), 2, 1), null);
});

test("transparent counts as white paper", () => {
  assert.equal(labelLogoPixels(picture(3, 3, () => [0, 0, 0, 0]), 3, 3), null);
  // Black at 20 % opacity on white is light grey: no dot.
  assert.equal(labelLogoPixels(picture(3, 3, () => [0, 0, 0, 51]), 3, 3), null);
  assert.equal(labelLogoPixels(picture(3, 3, () => [0, 0, 0, 255]), 3, 3)?.width, 3);
});

test("a blank picture prints nothing", () => {
  assert.equal(labelLogoPixels(picture(4, 4, () => null), 4, 4), null);
});

test("fits the kept size into 640 x 320, keeping the shape", () => {
  assert.deepEqual(labelLogoTargetSize(1214, 510), { width: 640, height: 269 });
  assert.deepEqual(labelLogoTargetSize(1000, 1000), { width: 320, height: 320 });
  assert.deepEqual(labelLogoTargetSize(100, 50), { width: 640, height: 320 });
  assert.deepEqual(labelLogoTargetSize(0, 10), { width: 0, height: 0 });
  const tall = labelLogoTargetSize(300, 3000);
  assert.ok(tall.width <= LABEL_LOGO_MAX_W && tall.height <= LABEL_LOGO_MAX_H);
});
