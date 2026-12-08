/**
 * A business's logo for its package labels (docs/LABEL_LOGO.md).
 *
 * The label printer prints black only, so the uploaded logo is turned into a
 * black-and-white picture here, in the browser, and that small PNG is what
 * `businessCards` (action `saveLabelLogo`) saves: what the owner sees in the preview is exactly
 * what prints. The white around it is cut off so the logo fills its box.
 *
 * The pure parts (`labelLogoPixels`, `labelLogoTargetSize`) work on plain
 * pixel arrays and are tested in `label-logo.test.ts`; `makeLabelLogo` is the
 * browser wrapper around them.
 */

/** The largest picture kept: twice the logo box on a 4 x 6 label, in dots. */
export const LABEL_LOGO_MAX_W = 640;
export const LABEL_LOGO_MAX_H = 320;
/** Darker than this (0-255 brightness, on white) prints black. */
export const LABEL_LOGO_THRESHOLD = 160;
/** What the server accepts (label_logo.js). */
export const LABEL_LOGO_MAX_BYTES = 150 * 1024;

/** 1 = black dot, 0 = white, row by row. */
export type LabelLogoPixels = { left: number; top: number; width: number; height: number; dark: Uint8Array };

/**
 * Black and white from RGBA pixels: transparent counts as white paper, then
 * anything darker than `threshold` is black. Cut to the black part; null when
 * nothing would print.
 */
export function labelLogoPixels(rgba: ArrayLike<number>, width: number, height: number, threshold = LABEL_LOGO_THRESHOLD): LabelLogoPixels | null {
  let top = height;
  let left = width;
  let bottom = -1;
  let right = -1;
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3] / 255;
      // On white paper: a half-transparent pixel is half as dark.
      const lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
      if (lum < threshold) {
        dark[y * width + x] = 1;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (bottom < 0) return null;
  const w = right - left + 1;
  const h = bottom - top + 1;
  const cut = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) cut.set(dark.subarray((top + y) * width + left, (top + y) * width + left + w), y * w);
  return { left, top, width: w, height: h, dark: cut };
}

/** The size the logo is stored at: fitted into 640 x 320, its shape kept. */
export function labelLogoTargetSize(width: number, height: number): { width: number; height: number } {
  if (!(width > 0 && height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(LABEL_LOGO_MAX_W / width, LABEL_LOGO_MAX_H / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Why a logo could not be made, in words for the owner (French in french-dom.ts). */
export const LABEL_LOGO_ERRORS = {
  unreadable: "This picture could not be opened. Use a PNG or JPG.",
  blank: "Nothing in this picture would print. Use a logo with dark parts.",
  tooBig: "This logo is too detailed to save. Try a simpler picture.",
} as const;

/**
 * The browser side: the file, decoded, cut to its dark part, fitted into
 * 640 x 320 and made black and white, as a PNG data URI.
 */
export async function makeLabelLogo(file: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(LABEL_LOGO_ERRORS.unreadable);
  }
  // First pass at the picture's own size, to find the dark part.
  const scanScale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const sw = Math.max(1, Math.round(bitmap.width * scanScale));
  const sh = Math.max(1, Math.round(bitmap.height * scanScale));
  const scan = document.createElement("canvas");
  scan.width = sw;
  scan.height = sh;
  const sctx = scan.getContext("2d", { willReadFrequently: true });
  if (!sctx) throw new Error(LABEL_LOGO_ERRORS.unreadable);
  sctx.drawImage(bitmap, 0, 0, sw, sh);
  const found = labelLogoPixels(sctx.getImageData(0, 0, sw, sh).data, sw, sh);
  if (!found) throw new Error(LABEL_LOGO_ERRORS.blank);
  // Then just the dark part, drawn at the size it is kept at.
  const target = labelLogoTargetSize(found.width, found.height);
  const out = document.createElement("canvas");
  out.width = target.width;
  out.height = target.height;
  const octx = out.getContext("2d", { willReadFrequently: true });
  if (!octx) throw new Error(LABEL_LOGO_ERRORS.unreadable);
  octx.fillStyle = "#fff";
  octx.fillRect(0, 0, target.width, target.height);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(scan, found.left, found.top, found.width, found.height, 0, 0, target.width, target.height);
  const image = octx.getImageData(0, 0, target.width, target.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const v = lum < LABEL_LOGO_THRESHOLD ? 0 : 255;
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  octx.putImageData(image, 0, 0);
  const uri = out.toDataURL("image/png");
  if (uri.length * 0.75 > LABEL_LOGO_MAX_BYTES) throw new Error(LABEL_LOGO_ERRORS.tooBig);
  return uri;
}
