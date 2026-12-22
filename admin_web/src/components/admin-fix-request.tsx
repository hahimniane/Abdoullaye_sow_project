"use client";

// "Fix this request" (docs/FIX_REQUEST.md, owner approved 2026-12-22): a super admin says what a customer's request
// really is, sees who gets it, and sends it again. Four steps as the approved drawing: what the customer sent, what it
// really is, who gets it, the note. It reuses the customer form's own pieces: the car make/model/year lists
// (`car-catalog`, `car-form-lists`), "What is inside?" (`PackageInsidePicker`) and the country catalog. Static English
// (French in lib/french-dom.ts); names and numbers are marked data-no-translate. Never deletes: the server closes a
// copy that no longer fits and keeps it in the history.

import { useCallback, useEffect, useMemo, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Box, Car, Container, Plus, Send, Trash2, X } from "lucide-react";

import { PackageInsidePicker } from "@/components/package-inside-picker";
import { QuantityStepper } from "@/components/quantity-stepper";
import {
  defaultSendTo,
  FIX_KINDS,
  FIX_NOTE_MAX,
  fixErrorText,
  newRow,
  parseFixLoad,
  parseFixPreview,
  parseFixResult,
  piecesFromRows,
  problemText,
  rowProblems,
  rowsFromPieces,
  type FixKind,
  type FixLoad,
  type FixPreview,
  type FixResult,
  type FixRow,
  type FixShipMode,
} from "@/lib/admin-fix-request";
import { canonicalMake, getMakes, getModels } from "@/lib/car-catalog";
import { CAR_TEXT_MAX, formMakes, formModels, formYears } from "@/lib/car-form-lists";
import { COUNTRY_CATALOG } from "@/lib/country-catalog";
import { functions } from "@/lib/firebase";
import { pieceKindLabel } from "@/lib/piece-drafts";
import { useCarCatalog } from "@/lib/use-car-catalog";

const KIND_ICONS = { barrel: Container, box: Box, car: Car, other: Plus } as const;

type Props = {
  askId: string;
  customerName: string;
  code: string;
  /** What the customer sent, in words (the request's own summary line). */
  sentText: string;
  lang: "en" | "fr";
  onClose: () => void;
  onFixed: () => void;
};

async function call(data: Record<string, unknown>) {
  const { data: answer } = await httpsCallable(functions, "adminFixPackageAsk", { timeout: 120_000 })(data);
  return answer;
}

function CarFields({ row, onChange }: { row: FixRow; onChange: (patch: Partial<FixRow>) => void }) {
  const ready = useCarCatalog();
  const makes = formMakes(ready ? getMakes() : []);
  const models = formModels(canonicalMake(row.make) || row.make, getModels(row.make));
  const years = formYears(new Date().getFullYear());
  return (
    <div className="afr-fields">
      <label>
        <span>Make</span>
        <input list={`afr-makes-${row.key}`} maxLength={CAR_TEXT_MAX} onChange={(event) => onChange({ make: event.target.value })} placeholder="Toyota" value={row.make} />
        <datalist id={`afr-makes-${row.key}`}>{makes.map((make) => <option key={make} value={make} />)}</datalist>
      </label>
      <label>
        <span>Model</span>
        <input list={`afr-models-${row.key}`} maxLength={CAR_TEXT_MAX} onChange={(event) => onChange({ model: event.target.value })} placeholder="Corolla" value={row.model} />
        <datalist id={`afr-models-${row.key}`}>{models.map((model) => <option key={model} value={model} />)}</datalist>
      </label>
      <label>
        <span>Year</span>
        <select onChange={(event) => onChange({ year: event.target.value })} value={row.year}>
          <option value="">Choose a year</option>
          {years.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
      </label>
    </div>
  );
}

function ItemRow({ row, shipMode, lang, showErrors, onChange, onRemove }: { row: FixRow; shipMode: FixShipMode; lang: "en" | "fr"; showErrors: boolean; onChange: (patch: Partial<FixRow>) => void; onRemove: () => void }) {
  if (row.raw) {
    return (
      <li className="afr-item">
        <div className="afr-item-head">
          <span data-no-translate>{row.description || "Item"}</span>
          <span className="arq-muted">Priced from a company list. Kept as it was.</span>
          <button aria-label="Remove this item" className="ghost-button compact" onClick={onRemove} title="Remove this item" type="button"><Trash2 aria-hidden="true" size={15} /></button>
        </div>
      </li>
    );
  }
  return (
    <li className="afr-item">
      <div className="afr-kinds" role="group" aria-label="What is it?">
        {FIX_KINDS.map((kind) => {
          const Icon = KIND_ICONS[kind];
          return (
            <button aria-pressed={row.kind === kind} className={row.kind === kind ? "afr-kind active" : "afr-kind"} key={kind} onClick={() => onChange({ kind })} type="button">
              <Icon aria-hidden="true" size={22} /> <span data-no-translate>{pieceKindLabel(kind, lang)}</span>
            </button>
          );
        })}
      </div>
      {row.kind === "car" ? (
        <CarFields onChange={onChange} row={row} />
      ) : row.kind === "barrel" ? null : shipMode === "air" ? (
        <PackageInsidePicker lang={lang} lineKey={row.key} onChange={(inside) => onChange({ inside })} showErrors={showErrors} value={row.inside} />
      ) : (
        <label className="afr-wide">
          <span>What is it?</span>
          <input maxLength={200} onChange={(event) => onChange({ description: event.target.value })} placeholder="Shoes, clothes, food…" value={row.description} />
        </label>
      )}
      <div className="afr-item-foot">
        <label className="afr-count">
          <span>How many?</span>
          <QuantityStepper label={pieceKindLabel(row.kind, lang)} min={1} onChange={(count) => onChange({ count: Math.max(1, Math.min(50, count)) })} value={row.count} />
        </label>
        <button className="ghost-button compact" onClick={onRemove} type="button"><Trash2 aria-hidden="true" size={15} /> <span>Remove</span></button>
      </div>
    </li>
  );
}

export function AdminFixRequest({ askId, customerName, code, sentText, lang, onClose, onFixed }: Props) {
  const [loaded, setLoaded] = useState<FixLoad | null>(null);
  const [rows, setRows] = useState<FixRow[]>([]);
  const [shipMode, setShipMode] = useState<FixShipMode>("sea");
  const [countryId, setCountryId] = useState("");
  const [preview, setPreview] = useState<FixPreview | null>(null);
  const [sendTo, setSendTo] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<FixResult | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = parseFixLoad(await call({ askId }));
        if (!alive) return;
        setLoaded(data);
        setRows(rowsFromPieces(data.pieces));
        setShipMode(data.shipMode);
        setCountryId(data.destinationCountryId);
      } catch (failure) {
        if (alive) setError(fixErrorText(failure));
      }
    })();
    return () => {
      alive = false;
    };
  }, [askId]);

  const problems = useMemo(() => rowProblems(rows, shipMode), [rows, shipMode]);
  const countries = useMemo(() => {
    const known = COUNTRY_CATALOG.some((country) => country.id === countryId);
    return !countryId || known ? COUNTRY_CATALOG : [...COUNTRY_CATALOG, { id: countryId, name: loaded?.destinationCountryName || countryId, code: "" }];
  }, [countryId, loaded]);

  // Anything the admin changes makes the list of companies stale.
  const edit = useCallback((change: () => void) => {
    change();
    setPreview(null);
    setConfirming(false);
    setError("");
  }, []);
  const patchRow = (key: string, patch: Partial<FixRow>) => edit(() => setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row))));

  async function check() {
    setShowErrors(true);
    if (busy || problems.length > 0) return;
    setBusy(true);
    setError("");
    try {
      const answer = parseFixPreview(await call({ askId, dryRun: true, input: { pieces: piecesFromRows(rows, shipMode), shipMode, destinationCountryId: countryId } }));
      setPreview(answer);
      setSendTo(defaultSendTo(answer));
    } catch (failure) {
      setError(fixErrorText(failure));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (busy || !preview) return;
    setBusy(true);
    setError("");
    try {
      const answer = parseFixResult(await call({ askId, sendTo, note: note.trim(), input: { pieces: piecesFromRows(rows, shipMode), shipMode, destinationCountryId: countryId } }));
      setDone(answer);
      onFixed();
    } catch (failure) {
      setError(fixErrorText(failure));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <section aria-live="polite" className="afr-panel">
        <h3>Request fixed</h3>
        <p>The companies were asked again.</p>
        {done.updated.length > 0 && <p><span>Corrected:</span> <strong data-no-translate>{done.updated.join(", ")}</strong></p>}
        {done.added.length > 0 && <p><span>New request numbers:</span> <strong data-no-translate>{done.added.join(", ")}</strong></p>}
        {done.closed.length > 0 && <p><span>Closed, kept in the history:</span> <strong data-no-translate>{done.closed.join(", ")}</strong></p>}
        {done.failed.length > 0 && <p className="arq-add-error" role="alert">Some companies did not get it. Use "Send to another company" for them.</p>}
        <button className="primary-button" onClick={onClose} type="button">Done</button>
      </section>
    );
  }

  return (
    <section className="afr-panel" aria-label="Fix this request">
      <header className="afr-head">
        <div>
          <h3>Fix this request</h3>
          <p className="arq-muted"><span data-no-translate>{customerName || "No name"} · {code}</span></p>
        </div>
        <button aria-label="Close" className="ghost-button compact" disabled={busy} onClick={onClose} title="Close" type="button"><X aria-hidden="true" size={16} /></button>
      </header>

      <div className="afr-step">
        <h4><span className="afr-num">1</span> What the customer sent</h4>
        <p data-no-translate>{sentText}</p>
      </div>

      <div className="afr-step">
        <h4><span className="afr-num">2</span> What it really is</h4>
        {!loaded && !error && <p className="arq-muted">Loading…</p>}
        {loaded && (
          <>
            <div className="afr-fields">
              <label>
                <span>Going to</span>
                <select onChange={(event) => edit(() => setCountryId(event.target.value))} value={countryId}>
                  {countries.map((country) => <option data-no-translate key={country.id} value={country.id}>{country.name}</option>)}
                </select>
              </label>
              <label>
                <span>How it travels</span>
                <select onChange={(event) => edit(() => setShipMode(event.target.value === "air" ? "air" : "sea"))} value={shipMode}>
                  <option value="sea">By sea</option>
                  <option value="air">By air</option>
                </select>
              </label>
            </div>
            <ul className="afr-items">
              {rows.map((row) => (
                <ItemRow key={row.key} lang={lang} onChange={(patch) => patchRow(row.key, patch)} onRemove={() => edit(() => setRows((list) => list.filter((r) => r.key !== row.key)))} row={row} shipMode={shipMode} showErrors={showErrors} />
              ))}
            </ul>
            <button className="secondary-button" onClick={() => edit(() => setRows((list) => [...list, newRow("box")]))} type="button">
              <Plus aria-hidden="true" size={16} /> <span>Add an item</span>
            </button>
            {showErrors && problems.length > 0 && (
              <ul className="afr-problems" role="alert">{problems.map((code2) => <li key={code2}>{problemText(code2)}</li>)}</ul>
            )}
          </>
        )}
      </div>

      {loaded && (
        <div className="afr-step">
          <h4><span className="afr-num">3</span> Who gets it</h4>
          {!preview ? (
            <button aria-busy={busy} className="secondary-button" disabled={busy} onClick={() => void check()} type="button">{busy ? "Checking…" : "Show who gets it"}</button>
          ) : (
            <>
              <ul className="afr-companies">
                {preview.companies.map((company) => (
                  <li key={company.businessId}>
                    <label>
                      <input
                        checked={company.hasIt || sendTo.includes(company.businessId)}
                        disabled={company.hasIt || busy}
                        onChange={(event) => setSendTo((list) => (event.target.checked ? [...list, company.businessId] : list.filter((id) => id !== company.businessId)))}
                        type="checkbox"
                      />
                      <strong data-no-translate>{company.businessName}</strong>
                      {company.hasIt && <span className="arq-muted">Has it already</span>}
                    </label>
                  </li>
                ))}
              </ul>
              {preview.closes.length > 0 && (
                <p className="arq-muted">
                  <span>These companies do not take the corrected request. Their copy is closed and kept in the history:</span> <strong data-no-translate>{preview.closes.map((c) => c.businessName).join(", ")}</strong>
                </p>
              )}
              <label className="afr-wide">
                <span>Note to the companies (optional)</span>
                <textarea maxLength={FIX_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder="Why it was corrected" rows={2} value={note} />
              </label>
            </>
          )}
        </div>
      )}

      {error && <p className="arq-add-error" role="alert">{error}</p>}

      <footer className="afr-actions">
        <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancel</button>
        {preview && !confirming && (
          <button className="primary-button" disabled={busy} onClick={() => setConfirming(true)} type="button"><Send aria-hidden="true" size={16} /> <span>Fix it and send to the companies</span></button>
        )}
        {preview && confirming && (
          <>
            <span className="afr-confirm">Every company that has it is asked again. Sure?</span>
            <button aria-busy={busy} className="primary-button" disabled={busy} onClick={() => void send()} type="button">{busy ? "Sending…" : "Yes, fix it"}</button>
          </>
        )}
      </footer>
    </section>
  );
}
