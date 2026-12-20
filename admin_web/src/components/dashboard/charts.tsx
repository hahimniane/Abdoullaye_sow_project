"use client";

// The dashboard's charts, drawn by hand in SVG and HTML: no library, and every
// number a tooltip shows is also in the table view or printed in the chart.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  axisTicks,
  blockTotals,
  columnPath,
  heatLevel,
  labelledColumns,
  sparkPath,
  type DashLang,
  type TrendColumn,
} from "@/lib/admin-dashboard";
import { blockStart, blockText, dayText, requestsText, spanText, weekdayText } from "@/lib/admin-dashboard-words";

/** The drawing width, so text never stretches with the card. */
function useWidth<T extends HTMLElement>(start: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(start);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const read = () => setWidth((old) => {
      const next = Math.round(node.clientWidth);
      return next > 0 && next !== old ? next : old;
    });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

export type ChartPart = { label: string; color: string };

const HEIGHT = 236;
const TOP = 22;
const BOTTOM = 26;
const GAP = 2;

/** Columns over time, one or two parts stacked in each. Hover, tap or arrow keys read a column. */
export function TrendChart({
  columns,
  parts,
  format,
  axisFormat,
  whole,
  label,
  lang,
  unknown,
  totalLabel,
  soFar,
}: {
  columns: TrendColumn[];
  parts: ChartPart[];
  format: (value: number) => string;
  axisFormat: (value: number) => string;
  whole: boolean;
  label: string;
  lang: DashLang;
  unknown: string;
  totalLabel: string;
  soFar: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>(640);
  const [active, setActive] = useState<number | null>(null);
  const tipId = useId();
  const ticks = axisTicks(Math.max(0, ...columns.map((column) => column.total)), whole);
  const top = ticks[ticks.length - 1];
  const left = Math.max(...ticks.map((tick) => axisFormat(tick).length)) * 7 + 12;
  const plot = Math.max(80, width - left - 4);
  const band = plot / Math.max(1, columns.length);
  const bar = Math.max(3, Math.min(24, band * 0.66));
  const base = HEIGHT - BOTTOM;
  const y = (value: number) => base - (value / top) * (base - TOP);
  const dates = labelledColumns(columns.length, Math.floor(plot / 62));
  const best = columns.reduce((found, column, i) => (column.total > (columns[found]?.total ?? 0) ? i : found), 0);
  const read = active !== null && active < columns.length ? columns[active] : null;
  const at = active === null ? 0 : left + band * active + band / 2;

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Escape") setActive(null);
    if (!step) return;
    event.preventDefault();
    setActive((old) => Math.min(columns.length - 1, Math.max(0, (old ?? (step > 0 ? -1 : columns.length)) + step)));
  };

  return (
    <div className="dash-chart" ref={ref}>
      <svg
        aria-describedby={read ? tipId : undefined}
        aria-label={label}
        height={HEIGHT}
        onBlur={() => setActive(null)}
        onFocus={() => setActive((old) => old ?? columns.length - 1)}
        onKeyDown={onKeyDown}
        onPointerLeave={() => setActive(null)}
        role="img"
        tabIndex={0}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width="100%"
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line className={tick === 0 ? "dash-base" : "dash-grid"} x1={left} x2={width - 4} y1={y(tick)} y2={y(tick)} />
            <text className="dash-tick" textAnchor="end" x={left - 8} y={y(tick) + 4}>{axisFormat(tick)}</text>
          </g>
        ))}
        {active !== null && read && <rect className="dash-hover" height={base - TOP + 8} rx={6} width={band} x={at - band / 2} y={TOP - 8} />}
        {columns.map((column, i) => {
          const x = left + band * i + (band - bar) / 2;
          const last = column.parts.reduce<number>((found, part, p) => ((part ?? 0) > 0 ? p : found), -1);
          let from = 0;
          return (
            <g key={column.from}>
              {column.parts.map((part, p) => {
                const value = part ?? 0;
                if (value <= 0) return null;
                const bottom = y(from);
                from += value;
                const height = Math.max(1.5, bottom - y(from) - (p === last ? 0 : GAP));
                const topY = bottom - height - 0;
                return p === last
                  ? <path d={columnPath(x, topY, bar, height)} fill={parts[p].color} key={parts[p].label} />
                  : <rect fill={parts[p].color} height={height} key={parts[p].label} width={bar} x={x} y={topY} />;
              })}
              {i === best && column.total > 0 && (
                <text className="dash-cap" textAnchor="middle" x={Math.min(width - 24, Math.max(left + 20, x + bar / 2))} y={y(column.total) - 7}>{format(column.total)}</text>
              )}
              {dates.has(i) && (
                <text className="dash-tick" textAnchor={i === columns.length - 1 && band < 60 ? "end" : "middle"} x={i === columns.length - 1 && band < 60 ? width - 4 : x + bar / 2} y={HEIGHT - 6}>
                  {dayText(column.to, lang)}
                </text>
              )}
              <rect fill="transparent" height={base} onPointerDown={() => setActive(i)} onPointerEnter={() => setActive(i)} width={band} x={left + band * i} y={0} />
            </g>
          );
        })}
      </svg>
      {read && (
        <div className="dash-tip" id={tipId} role="status" style={{ left: Math.min(width - 96, Math.max(96, at)) }}>
          <span className="dash-tip-day">{spanText(read.from, read.to, lang)}</span>
          {parts.length > 1 && read.known && (
            <span className="dash-tip-row"><b>{format(read.total)}</b> {read.partial ? `${totalLabel}, ${soFar}` : totalLabel}</span>
          )}
          {parts.map((part, p) => (
            <span className="dash-tip-row" key={part.label}>
              <i aria-hidden="true" style={{ background: part.color }} />
              <b>{read.parts[p] === null ? "–" : format(read.parts[p] ?? 0)}</b> {read.parts[p] === null ? `${part.label}, ${unknown}` : part.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Spark({ values }: { values: number[] }) {
  const path = sparkPath(values, 120, 34);
  if (!path) return <span className="dash-spark" />;
  return (
    <svg aria-hidden="true" className="dash-spark" preserveAspectRatio="none" viewBox="0 0 120 34">
      <path className="dash-spark-fill" d={`${path}L120 34L0 34Z`} />
      <path className="dash-spark-line" d={path} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A labelled bar per row; the number is always printed. */
export function Bars({ rows }: { rows: Array<{ id: string; label: ReactNode; value: number; text: string; note?: string }> }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="dash-bars">
      {rows.map((row) => (
        <li key={row.id}>
          <span className="dash-bars-line"><span>{row.label}</span><b>{row.text}</b></span>
          <span aria-hidden="true" className="dash-track"><span style={{ width: `${row.value > 0 ? Math.max(2, (row.value / max) * 100) : 0}%` }} /></span>
          {row.note && <small>{row.note}</small>}
        </li>
      ))}
    </ul>
  );
}

/** One whole split in parts, with its names and numbers under it. */
export function Split({ title, parts, lang }: { title: string; parts: Array<{ id: string; label: string; value: number }>; lang: DashLang }) {
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  if (!total) return null;
  const number = new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US");
  return (
    <div className="dash-split">
      <h3>{title}</h3>
      <span aria-hidden="true" className="dash-split-bar">
        {parts.map((part, i) => part.value > 0 && <span className={`dash-c${i}`} key={part.id} style={{ flexGrow: part.value }} />)}
      </span>
      <ul>
        {parts.map((part, i) => part.value > 0 && (
          <li key={part.id}><i aria-hidden="true" className={`dash-c${i}`} />{part.label} <b>{number.format(part.value)}</b></li>
        ))}
      </ul>
    </div>
  );
}

/** Seven days by eight parts of the day; every cell that has requests prints its number. */
export function WeekHeat({ blocks, lang, title }: { blocks: Array<{ weekday: number; counts: number[] }>; lang: DashLang; title: string }) {
  const max = Math.max(0, ...blocks.flatMap((row) => row.counts));
  return (
    <div className="dash-heat-scroll">
      <table aria-label={title} className="dash-heat">
        <thead>
          <tr>
            <td />
            {blockTotals(blocks).map((_, block) => (
              <th key={block} scope="col"><span aria-hidden="true">{blockStart(block, lang)}</span><span className="dash-hidden">{blockText(block, lang)}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {blocks.map((row) => (
            <tr key={row.weekday}>
              <th scope="row"><span aria-hidden="true">{weekdayText(row.weekday, lang)}</span><span className="dash-hidden">{weekdayText(row.weekday, lang, "long")}</span></th>
              {row.counts.map((n, block) => (
                <td key={block}>
                  <span className={`dash-cell dash-l${heatLevel(n, max)}`} title={`${weekdayText(row.weekday, lang, "long")}, ${blockText(block, lang)}: ${requestsText(n, lang)}`}>
                    {n > 0 ? n : <span className="dash-hidden">0</span>}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
