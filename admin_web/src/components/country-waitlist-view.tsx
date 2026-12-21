"use client";

// "Waiting for a country" (owner, 2026-12-15): who left a number for a country
// nobody ships to yet. Read through the super-admin-only callable
// listCountryWaitlist, never straight from Firestore. No deletes. Strings are
// static (French lives in lib/french-dom.ts); names, numbers and dates are
// marked data-no-translate.

import { useCallback, useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Globe2, RefreshCw } from "lucide-react";

import { functions } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import { parseWaitingList, peopleFor, totalWaiting, kindText, wayText, type WaitingList } from "@/lib/waitlist-admin";

export function AdminCountryWaitlistView({ previewMode }: { previewMode: boolean }) {
  const [list, setList] = useState<WaitingList | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    // The wait always ends: a call that never answers is a failure.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        httpsCallable(functions, "listCountryWaitlist")({}),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), 30_000);
        }),
      ]);
      setList(parseWaitingList(result.data));
    } catch {
      setFailed(true);
    } finally {
      if (timer) clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (previewMode) {
      setLoading(false);
      return;
    }
    void load();
  }, [load, previewMode]);

  const chosen = list?.countries.find((row) => row.key === selected) ?? null;
  const people = list && chosen ? peopleFor(list, chosen.key) : [];

  return (
    <div className="stack waitlist-page">
      <section className="vol-topbar">
        <div className="vol-topbar-title">
          <h2>Waiting for a country</h2>
          <p>People who asked to be told when a company ships to their country. They get a WhatsApp message once a company does.</p>
        </div>
        <div className="totals-status" aria-live="polite">
          {list && (
            <span>
              <span>People waiting:</span> <span data-no-translate>{totalWaiting(list)}</span>
            </span>
          )}
          <button aria-busy={loading} className="ghost-button compact" disabled={loading || previewMode} onClick={() => void load()} type="button">
            <RefreshCw size={14} /> {loading ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
      </section>

      {loading && !list && <div className="empty-state">Loading…</div>}
      {failed && <div className="empty-state">Could not load the list. Try again in a moment.</div>}
      {list && list.countries.length === 0 && !failed && (
        <div className="empty-state">
          <Globe2 size={18} /> <span>Nobody is waiting yet.</span>
        </div>
      )}

      {list && list.truncated && <p className="waitlist-note">Only the newest people are shown because there are too many.</p>}

      {list && list.countries.length > 0 && (
        <section className="panel waitlist-card">
          <div className="panel-header">
            <div>
              <h2>Countries</h2>
            </div>
          </div>
          <div className="waitlist-body">
            <div className="vol-table-scroll">
              <table className="commission-table">
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col">How</th>
                    <th className="waitlist-num" scope="col">People waiting</th>
                    <th className="waitlist-num" scope="col">Latest request</th>
                  </tr>
                </thead>
                <tbody>
                  {list.countries.map((row) => (
                    <tr aria-selected={row.key === selected} className={row.key === selected ? "waitlist-selected" : undefined} key={row.key}>
                      <th scope="row">
                        <button className="waitlist-pick" onClick={() => setSelected(row.key === selected ? "" : row.key)} type="button">
                          <span data-no-translate>{row.countryName}</span>
                        </button>
                      </th>
                      <td><span>{wayText(row.shipMode)}</span></td>
                      <td className="waitlist-num"><span data-no-translate>{row.count}</span></td>
                      <td className="waitlist-num"><span data-no-translate>{row.latestMs ? formatDateTime(row.latestMs) : "—"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {chosen && (
        <section className="panel waitlist-card">
          <div className="panel-header">
            <div>
              <h2><span>Waiting for</span> <span data-no-translate>{chosen.countryName}</span>{chosen.shipMode && <> <span className="waitlist-way">{wayText(chosen.shipMode)}</span></>}</h2>
            </div>
          </div>
          <div className="waitlist-body">
            <div className="vol-table-scroll">
              <table className="commission-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">WhatsApp</th>
                    <th scope="col">Sending</th>
                    <th scope="col">Shipping from</th>
                    <th scope="col">Date</th>
                    <th scope="col">Told</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((person) => (
                    <tr key={person.id}>
                      <th scope="row"><span data-no-translate>{person.name || "—"}</span></th>
                      <td><span data-no-translate>{person.phone}</span></td>
                      <td><span>{kindText(person.itemKind)}</span></td>
                      <td><span data-no-translate>{person.fromText}</span></td>
                      <td><span data-no-translate>{formatDateTime(person.createdAtMs)}</span></td>
                      <td>{person.notified ? <span>Yes</span> : <span>No</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
