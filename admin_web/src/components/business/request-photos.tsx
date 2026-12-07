"use client";

import { useEffect, useState } from "react";
import { getDownloadURL, ref } from "firebase/storage";
import { ImageOff, RefreshCw } from "lucide-react";

import { storage } from "@/lib/firebase";

/** A photo whose link could not be fetched (no access, or the file is gone). */
const FAILED = "failed";

/**
 * The customer's photos of a piece, as thumbnails that open full size.
 * `linked={false}` draws plain thumbnails, for use inside a clickable card
 * (a link may not sit inside a button). A photo that cannot be opened says
 * so instead of spinning forever.
 */
export function RequestPhotos({ paths, linked = true }: { paths: string[]; linked?: boolean }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join("|");
  useEffect(() => {
    let active = true;
    for (const path of key ? key.split("|") : []) {
      getDownloadURL(ref(storage, path))
        .then((url) => {
          if (active) setUrls((current) => ({ ...current, [path]: url }));
        })
        .catch(() => {
          if (active) setUrls((current) => ({ ...current, [path]: FAILED }));
        });
    }
    return () => {
      active = false;
    };
  }, [key]);
  if (paths.length === 0) return null;
  return (
    <span className="pkq-photos">
      {paths.map((path) => {
        const url = urls[path];
        if (!url) {
          return <span className="pkq-photo-wait" key={path}><RefreshCw className="spin" size={12} aria-hidden="true" /></span>;
        }
        if (url === FAILED) {
          return (
            <span className="pkq-photo-wait pkq-photo-failed" key={path} title="This photo could not be opened">
              <ImageOff size={14} aria-hidden="true" />
            </span>
          );
        }
        // eslint-disable-next-line @next/next/no-img-element
        const image = <img alt="Photo from the customer" src={url} />;
        return linked ? (
          <a href={url} key={path} rel="noopener noreferrer" target="_blank">{image}</a>
        ) : (
          <span key={path}>{image}</span>
        );
      })}
    </span>
  );
}

/** Every photo of a request, in piece order, each once. */
export function requestPhotoPaths(pieces: { photoPaths: string[] }[]): string[] {
  return [...new Set(pieces.flatMap((piece) => piece.photoPaths))];
}
