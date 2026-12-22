"use client";

import { CalendarClock, Plane, Clock } from "lucide-react";
import { useMemo } from "react";

import { holidayChips, keyValid, tooSoon, usDate, words, todayKey, addDays, MAX_AHEAD_DAYS, type Lang, type Mode, type NeededBy } from "@/lib/arrive-by";

/**
 * "When do you need it?" (docs/ARRIVE_BY.md). Two big buttons (No rush is the default), a date and the
 * holiday chips under "By a date", and a warning that never blocks. Words come from the lib in both languages.
 */
export function NeededByPicker({
  value,
  onChange,
  mode,
  lang,
  onSwitchToAir,
  disabled,
}: {
  value: NeededBy | null | undefined;
  onChange: (next: NeededBy | null) => void;
  mode: Mode;
  lang: Lang;
  /** Given only where air exists for the route and the form is not already air. */
  onSwitchToAir?: () => void;
  disabled?: boolean;
}) {
  const w = words(lang);
  const nowMs = useMemo(() => Date.now(), []);
  const chips = useMemo(() => holidayChips(nowMs), [nowMs]);
  const today = todayKey(nowMs);
  const warn = value ? tooSoon(mode, value.date, nowMs) : null;
  return (
    <fieldset className="pkr-needed" data-no-translate disabled={disabled}>
      <legend className="pkr-needed-title">{w.title}</legend>
      <div className="pkr-needed-buttons">
        <button aria-pressed={!value} className="pkr-needed-big" onClick={() => onChange(null)} type="button">
          <Clock aria-hidden="true" size={28} />
          <span>{w.noRush}</span>
        </button>
        <button
          aria-pressed={Boolean(value)}
          className="pkr-needed-big"
          onClick={() => onChange(value ?? { date: addDays(today, mode === "air" ? 14 : 56), reason: "date" })}
          type="button"
        >
          <CalendarClock aria-hidden="true" size={28} />
          <span>{w.byDate}</span>
        </button>
      </div>
      {value && (
        <div className="pkr-needed-date">
          <div className="pkr-needed-chips">
            {chips.map((chip) => (
              <button aria-pressed={value.reason === chip.reason && value.date === chip.date} className="pkr-needed-chip" key={chip.reason} onClick={() => onChange(chip)} type="button">
                <span>{w.chip[chip.reason as "new_year" | "korite" | "tabaski"]}</span>
                <small>{chip.reason === "new_year" ? usDate(chip.date) : `${w.about} ${usDate(chip.date)}`}</small>
              </button>
            ))}
          </div>
          <label className="pkr-needed-input">
            <span>{w.pickDate}</span>
            <input
              max={addDays(today, MAX_AHEAD_DAYS)}
              min={today}
              onChange={(event) => onChange(keyValid(event.target.value) ? { date: event.target.value, reason: "date" } : value)}
              type="date"
              value={value.date}
            />
            <small>{usDate(value.date)}</small>
          </label>
          {warn && (
            <div className="pkr-needed-warn" role="status">
              <p>{warn === "sea_short" ? w.seaShort : w.airShort}</p>
              {warn === "sea_short" && onSwitchToAir && (
                <button className="secondary-button" onClick={onSwitchToAir} type="button">
                  <Plane aria-hidden="true" size={18} /> {w.switchToAir}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
