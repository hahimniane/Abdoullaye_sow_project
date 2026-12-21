"use client";

import { useId, useRef, type Dispatch, type SetStateAction } from "react";
import { Camera, RefreshCw, X } from "lucide-react";

import { photoUploadError } from "@/components/business/proof-fields";
import { DeviceLines } from "@/components/device-lines";
import { uploadPackagePhoto } from "@/lib/package-photo";
import type { ProofDraft, ProofPhotoDraft } from "@/lib/package-proof";
import {
  EXAMPLE_TENTHS,
  SECOND_EXAMPLE_TENTHS,
  costOf,
  deviceBoxLabel,
  deviceKey,
  kgText,
  lowerUsedText,
  perKgText,
  readPerKgDraft,
  readTenths,
  roundMoney,
  weightAtText,
  type PerKg,
  type PerKgDraft,
  type PerKgScope,
} from "@/lib/package-per-kg";

type Lang = "en" | "fr";

/** The scale photo's place in the proof's photos: it is one of them, and also shown to the customer. */
export const SCALE_PHOTO_KEY = "scale";

/** One big box: "$ 12 per kg". */
function BigInput({ label, labelAsIs, value, onChange, before, after, disabled, big, invalid }: {
  label: string;
  /** Already in the reader's language, with a model's name in it. */
  labelAsIs?: boolean;
  value: string;
  onChange: (next: string) => void;
  before?: string;
  after?: string;
  disabled: boolean;
  big?: boolean;
  invalid?: boolean;
}) {
  const id = useId();
  return (
    <div className="pkg-field">
      <label data-no-translate={labelAsIs || undefined} htmlFor={id}>{label}</label>
      <span className={`pkg-input${big ? " big" : ""}`} data-invalid={invalid || undefined}>
        {before && <b data-no-translate>{before}</b>}
        <input
          aria-invalid={invalid || undefined}
          autoComplete="off"
          disabled={disabled}
          id={id}
          inputMode="decimal"
          maxLength={9}
          // Numbers only, on a computer too.
          onChange={(event) => onChange(event.target.value.replace(/[^\d.,]/g, ""))}
          value={value}
        />
        {after && <span>{after}</span>}
      </span>
    </div>
  );
}

/** "Send your price", per kg (docs/PRICE_PER_KG.md, drawings 1 and 2). */
export function PerKgEditor({ draft, scope, onChange, disabled, lang }: {
  draft: PerKgDraft;
  scope: PerKgScope;
  onChange: Dispatch<SetStateAction<PerKgDraft>>;
  disabled: boolean;
  lang: Lang;
}) {
  const set = (change: Partial<PerKgDraft>) => onChange((current) => ({ ...current, ...change }));
  // The sentence follows the price per kg alone: a device's box may still be empty.
  const { perKg } = readPerKgDraft(draft, { ...scope, deviceRows: [] });
  const full = readPerKgDraft(draft, scope).perKg;
  const at = (tenths: number) => `${kgText(tenths, lang)} = ${roundMoney(perKg ? costOf(perKg, tenths).cents : 0, lang)}`;
  return (
    <section className="pkg-editor">
      <p className="pkg-weight">
        <span>Weight the customer gave</span>
        {scope.tenths === null ? <span className="pkg-pill unknown">Weight not known</span> : <span className="pkg-pill" data-no-translate>{kgText(scope.tenths, lang)}</span>}
      </p>
      <BigInput after="per kg" before="$" big disabled={disabled} label="Your price per kg" onChange={(price) => set({ price })} value={draft.price} />
      {scope.deviceRows.map((row) => (
        <div className="pkg-device" key={deviceKey(row)}>
          <BigInput
            before="$"
            disabled={disabled}
            label={deviceBoxLabel(row, lang)}
            labelAsIs
            onChange={(typed) => onChange((current) => ({ ...current, devices: { ...current.devices, [deviceKey(row)]: typed } }))}
            value={draft.devices[deviceKey(row)] ?? ""}
          />
          {/* What it usually costs: the customer sees it crossed out beside the price (owner 2026-12-21). */}
          <BigInput
            before="$"
            disabled={disabled}
            label="Normal price ($, optional)"
            onChange={(typed) => onChange((current) => ({ ...current, normals: { ...current.normals, [deviceKey(row)]: typed } }))}
            value={draft.normals?.[deviceKey(row)] ?? ""}
          />
        </div>
      ))}
      <div className="pkg-tier">
        <label className="pkg-switch">
          <span>Lower price for more kilos</span>
          <input checked={draft.lowerOn} disabled={disabled} onChange={(event) => set({ lowerOn: event.target.checked })} role="switch" type="checkbox" />
        </label>
        {draft.lowerOn && (
          <div className="pkg-pair">
            <BigInput after="kg" disabled={disabled} label={lang === "fr" ? "À partir de" : "From"} onChange={(from) => set({ from })} value={draft.from} />
            <BigInput before="$" disabled={disabled} label="Price per kg" onChange={(lowerPrice) => set({ lowerPrice })} value={draft.lowerPrice} />
          </div>
        )}
      </div>
      {perKg && (
        <div className="pkg-reads" role="status">
          <small>The customer reads</small>
          <strong data-no-translate>{perKgText(perKg, lang)}</strong>
          {scope.tenths === null ? (
            <span data-no-translate>{`${lang === "fr" ? "Exemple :" : "Example:"} ${at(EXAMPLE_TENTHS)}, ${at(SECOND_EXAMPLE_TENTHS)}`}</span>
          ) : (
            <div className="pkg-sum">
              <p><span data-no-translate>{weightAtText(perKg, scope.tenths, lang)}</span> <strong data-no-translate>{roundMoney(costOf(perKg, scope.tenths).cents, lang)}</strong></p>
              {full && <DeviceLines lang={lang} price={full} />}
            </div>
          )}
        </div>
      )}
      <label className="pkg-remember">
        <input checked={draft.remember} disabled={disabled} onChange={(event) => set({ remember: event.target.checked })} type="checkbox" />
        <span>Remember my price for next time</span>
      </label>
    </section>
  );
}

/** "Weigh the package": what the scale says, the price it makes, and an optional photo of the scale. */
export function PerKgScale({ businessId, perKg, typed, onType, photo, setProof, disabled, invalid, lang }: {
  businessId: string;
  perKg: PerKg;
  typed: string;
  onType: (typed: string) => void;
  photo: ProofPhotoDraft | null;
  setProof: Dispatch<SetStateAction<ProofDraft>>;
  disabled: boolean;
  invalid: boolean;
  lang: Lang;
}) {
  const file = useRef<HTMLInputElement | null>(null);
  const tenths = readTenths(typed);
  const cost = tenths === null ? null : costOf(perKg, tenths);
  const lower = tenths === null ? "" : lowerUsedText(perKg, tenths, lang);

  const put = (next: ProofPhotoDraft | null) => setProof((current) => {
    const others = current.photos.filter((entry) => entry.key !== SCALE_PHOTO_KEY);
    return { ...current, photos: next ? [next, ...others] : others };
  });

  async function take(chosen: File | undefined) {
    if (!chosen) return;
    const entry: ProofPhotoDraft = { key: SCALE_PHOTO_KEY, path: "", previewUrl: URL.createObjectURL(chosen), status: "uploading", error: "" };
    put(entry);
    try {
      const path = await uploadPackagePhoto(businessId, chosen);
      put({ ...entry, path, status: "ready" });
    } catch (error) {
      put({ ...entry, status: "error", error: photoUploadError(error) });
    }
  }

  return (
    <section className="pkg-editor">
      <BigInput after="kg" big disabled={disabled} invalid={invalid} label="What the scale says" onChange={onType} value={typed} />
      {cost && tenths !== null && (
        <div className="pkg-reads" role="status">
          <div className="pkg-sum">
            <p><span data-no-translate>{weightAtText(perKg, tenths, lang)}</span> <strong data-no-translate>{roundMoney(cost.cents, lang)}</strong></p>
            <DeviceLines lang={lang} price={perKg} />
            {lower && <p className="pkg-lower" data-no-translate>{lower}</p>}
            <p className="total"><span>Total</span> <strong data-no-translate>{roundMoney(cost.cents + perKg.devicesCents, lang)}</strong></p>
          </div>
        </div>
      )}
      {photo ? (
        <div className="pkg-scale-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="Photo of the scale" src={photo.previewUrl} />
          {photo.status === "uploading" && <RefreshCw aria-hidden="true" className="spin" size={18} />}
          {photo.status === "error" ? <small className="lst-field-error" role="alert">{photo.error}</small> : <span>Photo of the scale</span>}
          <button aria-label="Remove photo" className="lst-icon-btn" disabled={disabled} onClick={() => put(null)} type="button"><X aria-hidden="true" size={18} /></button>
        </div>
      ) : (
        <button className="pkg-photo" disabled={disabled} onClick={() => file.current?.click()} type="button"><Camera aria-hidden="true" size={22} /> <span>Photo of the scale (optional)</span></button>
      )}
      <input
        accept="image/*"
        aria-label="Photo of the scale (optional)"
        capture="environment"
        className="sr-only"
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={file}
        tabIndex={-1}
        type="file"
      />
    </section>
  );
}
