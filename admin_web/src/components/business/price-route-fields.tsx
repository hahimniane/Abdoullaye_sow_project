"use client";

import { Plus, Trash2 } from "lucide-react";

import {
  categoryLabel,
  newItemDraft,
  perUnitText,
  unitChangedNotice,
  weekdayShort,
  weeksText,
  type ItemDraft,
  type Lang,
  type RouteDraft,
} from "@/lib/business-price-list";
import { BOX_PRICED_IDS, boxPicture, boxPriceFieldLabel, boxSizeExample, boxSizeLimit, boxSizeName } from "@/lib/package-box";
import { CATEGORIES, LIMIT, WEEK_DAYS, type PriceMode, type WeekDayKey, type WeightUnit } from "@/lib/package-price-list";

/**
 * One route's price editor: the items with a fixed price, the box sizes (Sea only), the price per pound or kilo with
 * the unit, and the departure days. Shared by Shipping > Price list (each destination, Sea and Air) and the Guinea ->
 * USA route card (air only, docs/GUINEA_TO_USA.md §9.4), so both edit prices the same way.
 */
export function PriceRouteFields({ route, mode, unit, unitChanged = false, readOnly, lang: l, onEdit, onUnit }: {
  route: RouteDraft;
  mode: PriceMode;
  unit: WeightUnit;
  /** The unit picked differs from the saved one: the notice says what the amounts now mean. */
  unitChanged?: boolean;
  readOnly: boolean;
  lang: Lang;
  onEdit: (change: (route: RouteDraft) => RouteDraft) => void;
  /** The unit buttons; without it the unit is shown, not picked. */
  onUnit?: (unit: WeightUnit) => void;
}) {
  const setItem = (key: string, patch: Partial<ItemDraft>) =>
    onEdit((r) => ({ ...r, items: r.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) }));
  return (
    <>
      <section className="pkq-settings-block">
        <h4>Items and prices</h4>
        <small className="lst-hint">
          {unit === "kg"
            ? "A fixed price for each item. “Covers up to” is optional: leave it empty when the price is the same at any weight. The extra kilos are charged at the item's category rate per kilo below, else the General goods rate. With neither, you type the price at the counter."
            : "A fixed price for each item. “Covers up to” is optional: leave it empty when the price is the same at any weight. The extra pounds are charged at the item's category rate per pound below, else the General goods rate. With neither, you type the price at the counter."}
        </small>
        {route.items.length > 0 && (
          <div className="plist-items">
            <div className="plist-row plist-head" aria-hidden="true">
              <span>Item</span>
              <span>Category</span>
              <span>Price ($)</span>
              <span>{unit === "kg" ? "Covers up to (kg)" : "Covers up to (lb)"}</span>
              <span />
            </div>
            {route.items.map((item) => (
              <div className="plist-row" key={item.key}>
                <label className="lst-field">
                  <span className="plist-label">Item</span>
                  <input
                    disabled={readOnly}
                    maxLength={LIMIT.LABEL}
                    onChange={(event) => setItem(item.key, { label: event.target.value })}
                    placeholder="e.g. Phone"
                    value={item.label}
                  />
                </label>
                <label className="lst-field">
                  <span className="plist-label">Category</span>
                  <select disabled={readOnly} onChange={(event) => setItem(item.key, { categoryId: event.target.value })} value={item.categoryId}>
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{categoryLabel(c.id, l)}</option>
                    ))}
                  </select>
                </label>
                <label className="lst-field">
                  <span className="plist-label">Price ($)</span>
                  <input
                    disabled={readOnly}
                    inputMode="decimal"
                    onChange={(event) => setItem(item.key, { price: event.target.value })}
                    placeholder={l === "fr" ? "40,00" : "40.00"}
                    value={item.price}
                  />
                </label>
                <label className="lst-field">
                  <span className="plist-label">{unit === "kg" ? "Covers up to (kg)" : "Covers up to (lb)"}</span>
                  <input
                    disabled={readOnly}
                    inputMode="decimal"
                    onChange={(event) => setItem(item.key, { includedLb: event.target.value })}
                    placeholder="Any weight"
                    value={item.includedLb}
                  />
                </label>
                {!readOnly && (
                  <button
                    aria-label="Remove item"
                    className="ghost-button"
                    onClick={() => onEdit((r) => ({ ...r, items: r.items.filter((i) => i.key !== item.key) }))}
                    title="Remove item"
                    type="button"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {!readOnly && (
          <div>
            <button
              className="lst-btn ghost"
              disabled={route.items.length >= LIMIT.ITEMS_PER_ROUTE}
              onClick={() => onEdit((r) => ({ ...r, items: [...r.items, newItemDraft()] }))}
              type="button"
            >
              <Plus size={14} aria-hidden="true" /> Add an item
            </button>
          </div>
        )}
        {readOnly && route.items.length === 0 && <p className="pkq-muted">No items priced.</p>}
      </section>

      {mode === "sea" && (
        <section className="pkq-settings-block plist-boxes">
          <h4>Box sizes</h4>
          <small className="lst-hint">
            Laawol sets the sizes for every business; you set the price of each. Customers pick a size (or type the inches) and see your price. Staff confirm the size at the counter, at today&apos;s price. Leave a size empty to quote it by hand.
          </small>
          <div className="plist-box-grid">
            {BOX_PRICED_IDS.map((id) => (
              <label className="plist-box" key={id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" height={72} src={boxPicture(id)} width={72} />
                <strong data-no-translate>{boxSizeName(id, l)}</strong>
                <small data-no-translate>{boxSizeExample(id, l)}</small>
                <small data-no-translate>{boxSizeLimit(id, l)}</small>
                <span className="lst-field">
                  <span className="plist-label">Price ($)</span>
                  <input
                    aria-label={boxPriceFieldLabel(id, l)}
                    disabled={readOnly}
                    inputMode="decimal"
                    onChange={(event) => onEdit((r) => ({ ...r, boxPrices: { ...r.boxPrices, [id]: event.target.value } }))}
                    placeholder={l === "fr" ? "35,00" : "35.00"}
                    value={route.boxPrices[id] ?? ""}
                  />
                </span>
              </label>
            ))}
            <div className="plist-box quote">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" height={72} src={boxPicture("xl")} width={72} />
              <strong data-no-translate>{boxSizeName("xl", l)}</strong>
              <small data-no-translate>{boxSizeExample("xl", l)}</small>
              <small>Extra large: you quote it</small>
            </div>
          </div>
        </section>
      )}

      <section className="pkq-settings-block">
        <h4>{unit === "kg" ? "Price per kilo" : "Price per pound"}</h4>
        <small className="lst-hint">For goods sold by weight, such as clothes or food. Leave a category empty to quote it by hand.</small>
        <div className="plist-unit-row">
          <span id="plist-unit-label">Price list unit</span>
          <div className="plist-unit" role="radiogroup" aria-labelledby="plist-unit-label">
            {(["lb", "kg"] as WeightUnit[]).map((choice) => (
              <button
                aria-checked={unit === choice}
                className={unit === choice ? "active" : ""}
                data-no-translate
                disabled={readOnly}
                key={choice}
                onClick={() => onUnit?.(choice)}
                role="radio"
                type="button"
              >
                {perUnitText(choice, l)}
              </button>
            ))}
          </div>
        </div>
        {unitChanged && <p className="pkq-banner warn" role="status">{unitChangedNotice(unit)}</p>}
        <div className="plist-rates">
          {CATEGORIES.map((c) => (
            <label className="lst-field" key={c.id}>
              <span>{categoryLabel(c.id, l)}</span>
              <input
                aria-label={unit === "kg" ? `${categoryLabel(c.id, l)}, $ per kilo` : `${categoryLabel(c.id, l)}, $ per pound`}
                disabled={readOnly}
                inputMode="decimal"
                onChange={(event) => onEdit((r) => ({ ...r, rates: { ...r.rates, [c.id]: event.target.value } }))}
                placeholder={unit === "kg" ? "$ per kg" : "$ per lb"}
                value={route.rates[c.id] ?? ""}
              />
            </label>
          ))}
        </div>
      </section>

      <section className="pkq-settings-block">
        <h4>Departure days</h4>
        <small className="lst-hint">
          {mode === "air"
            ? "The regular days a flight leaves. Customers see the next one. A planned date on a flight takes over."
            : "The regular days a container leaves. Customers see the next one. A planned date on a container takes over."}
        </small>
        <fieldset className="destination-departure-days">
          <legend className="sr-only">Departure days</legend>
          <div>
            {WEEK_DAYS.map((day: WeekDayKey) => {
              const on = route.departure.days.includes(day);
              return (
                <label className={on ? "selected" : ""} key={day}>
                  <input
                    checked={on}
                    disabled={readOnly}
                    onChange={(event) =>
                      onEdit((r) => ({
                        ...r,
                        departure: {
                          ...r.departure,
                          days: WEEK_DAYS.filter((d) => (d === day ? event.target.checked : r.departure.days.includes(d))),
                        },
                      }))
                    }
                    type="checkbox"
                  />
                  <span data-no-translate>{weekdayShort(day, l)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {route.departure.days.length > 0 && (
          <div className="plist-cadence">
            <label className="lst-field">
              <span>How often</span>
              <select
                disabled={readOnly}
                onChange={(event) => onEdit((r) => ({ ...r, departure: { ...r.departure, everyWeeks: event.target.value } }))}
                value={route.departure.everyWeeks}
              >
                {Array.from({ length: LIMIT.EVERY_WEEKS }, (_, i) => String(i + 1)).map((n) => (
                  <option key={n} value={n}>
                    {weeksText(Number(n), l)}
                  </option>
                ))}
              </select>
            </label>
            {Number(route.departure.everyWeeks) > 1 && (
              <label className="lst-field">
                <span>Counting from the week of</span>
                <input
                  disabled={readOnly}
                  onChange={(event) => onEdit((r) => ({ ...r, departure: { ...r.departure, anchorDate: event.target.value } }))}
                  type="date"
                  value={route.departure.anchorDate}
                />
              </label>
            )}
          </div>
        )}
      </section>
    </>
  );
}
