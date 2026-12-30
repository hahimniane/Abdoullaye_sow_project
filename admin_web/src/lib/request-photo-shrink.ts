/**
 * A photo made small enough for the check before Send (docs/AI_REQUEST_CHECK.md §10.2): longest side 768 px, JPEG
 * at about 0.7, as base64 without the "data:" part. Never throws: a photo that cannot be read or is still over
 * 250 KB answers null and simply does not go. The sizes are in lib/request-ready.ts (unit-tested).
 */

import { PHOTO_QUALITY, photoFits, shrunkSize } from "./request-ready.ts";

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Older Safari: through an <img> below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image"));
      img.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => undefined };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrinkPhotoForCheck(file: Blob): Promise<string | null> {
  try {
    const decoded = await decode(file);
    if (!decoded) return null;
    const size = shrunkSize(decoded.width, decoded.height);
    if (!size) {
      decoded.close();
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) {
      decoded.close();
      return null;
    }
    context.drawImage(decoded.source, 0, 0, size.width, size.height);
    decoded.close();
    const dataUrl = canvas.toDataURL("image/jpeg", PHOTO_QUALITY);
    const data = dataUrl.startsWith("data:image/jpeg;base64,") ? dataUrl.slice("data:image/jpeg;base64,".length) : "";
    return data && photoFits(data) ? data : null;
  } catch {
    return null;
  }
}
