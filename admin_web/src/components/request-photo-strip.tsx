"use client";

import { useRef } from "react";
import { Camera, X } from "lucide-react";

import type { PhotoDraft } from "@/lib/package-requests";

type Props = {
  photos: PhotoDraft[];
  limit: number;
  disabled?: boolean;
  onAdd: (files: FileList | null) => void;
  onRemove: (photoKey: string) => void;
  /** The line under the photos ("Optional, up to 3 photos. Only the business sees them."). */
  hint: string;
  /** The piece's key on the form: lets "Add a photo first?" scroll to this strip and open its picker. */
  lineKey?: string;
  /**
   * A box or "something else" that may need its photo for a price: while it
   * has none, a friendly line above the photos asks for one (owner,
   * 2026-12-15), and the small hint below is just "Only the business sees
   * them." The photo stays optional.
   */
  remind?: boolean;
};

/**
 * The photos of one piece on the request form: thumbnails with a remove
 * button, "Add photos" until `limit`, and a hint. The files stay on the device
 * until Send (the form uploads them to the chosen business's folder).
 */
export function RequestPhotoStrip({ photos, limit, disabled = false, onAdd, onRemove, hint, lineKey, remind = false }: Props) {
  const input = useRef<HTMLInputElement | null>(null);
  const reminding = remind && photos.length === 0;
  return (
    <>
      {reminding && <p className="pkr-photo-reminder">Add a photo. The business can price it right away when it can see it.</p>}
      <div className="pkr-photos" data-photo-strip={lineKey}>
        {photos.map((photo) => (
          <figure className={`pkr-photo ${photo.status}`} key={photo.key}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="Photo of the piece" src={photo.previewUrl} />
            {photo.status === "error" && <span className="pkr-photo-state pkr-photo-error">Not uploaded</span>}
            <button aria-label="Remove photo" className="pkr-photo-remove" disabled={disabled} onClick={() => onRemove(photo.key)} type="button">
              <X size={12} aria-hidden="true" />
            </button>
          </figure>
        ))}
        {photos.length < limit && (
          <button className="pkr-photo-add" data-photo-add={lineKey} disabled={disabled} onClick={() => input.current?.click()} type="button">
            <Camera size={18} aria-hidden="true" />
            <span>Add photos</span>
          </button>
        )}
        <input
          accept="image/*"
          aria-label="Add photos"
          data-photo-input={lineKey}
          className="sr-only"
          multiple
          onChange={(event) => {
            onAdd(event.target.files);
            event.target.value = "";
          }}
          ref={input}
          tabIndex={-1}
          type="file"
        />
      </div>
      <small className="pkr-hint">{reminding ? "Only the business sees them." : hint}</small>
    </>
  );
}
