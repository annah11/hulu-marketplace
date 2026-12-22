"use client";

import { useId, useState } from "react";
import { Table2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ColumnDatum {
  key: string;
  /** Short axis label (e.g. "12 Dec"). */
  label: string;
  value: number;
  /** Extra line for the tooltip and table (e.g. "3 orders"). */
  detail?: string;
}

function niceMax(max: number) {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= max) ?? 10;
  return step * pow;
}

const compact = (n: number) => new Intl.NumberFormat("en", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);

/**
 * Single-series column chart: one hue (brand primary, validated ≥3:1 on white), 4px rounded caps
 * square at the baseline, 2px surface gaps, hairline grid, hover/focus tooltip, and a table view.
 */
export function ColumnChart({ data, format, title, height = 200, axisDivisor = 1 }: { data: ColumnDatum[]; format: (v: number) => string; title: string; height?: number; /** Divide values for axis ticks (100 turns santim into ETB). */ axisDivisor?: number }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [0, max / 2, max];
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const labelEvery = Math.ceil(data.length / 6);

  return (
    <figure aria-labelledby={`${id}-title`}>
      <div className="mb-3 flex items-center justify-between">
        <figcaption id={`${id}-title`} className="text-sm font-semibold">
          {title}
        </figcaption>
        <button type="button" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-surface-raised">
          <Table2 className="h-3.5 w-3.5" aria-hidden /> {showTable ? "Chart" : "Table"}
        </button>
      </div>
      {showTable ? (
        <div className="max-h-[260px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">Value</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key} className="border-t border-border"><td className="py-1.5">{d.label}</td><td className="py-1.5 text-right tabular-nums">{format(d.value)}{d.detail ? ` · ${d.detail}` : ""}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-2">
          <div className="relative w-12 shrink-0 text-right text-[11px] text-subtle tabular-nums" style={{ height }} aria-hidden>
            {ticks.map((tk) => (
              <span key={tk} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (tk / max) * 100}%` }}>{compact(tk / axisDivisor)}</span>
            ))}
          </div>
          <div className="relative flex-1">
            <div className="relative" style={{ height }}>
              {ticks.map((tk) => (
                <div key={tk} className="absolute inset-x-0 border-t border-border" style={{ top: `${100 - (tk / max) * 100}%` }} aria-hidden />
              ))}
              <ul className="absolute inset-0 flex items-end gap-[2px]" aria-label={title}>
                {data.map((d, i) => {
                  const pct = (d.value / max) * 100;
                  return (
                    <li key={d.key} className="relative flex h-full flex-1 items-end justify-center">
                      <button
                        type="button"
                        className="absolute inset-0 z-10 cursor-default focus-visible:outline-2"
                        onMouseEnter={() => setActive(i)}
                        onMouseLeave={() => setActive(null)}
                        onFocus={() => setActive(i)}
                        onBlur={() => setActive(null)}
                        aria-label={`${d.label}: ${format(d.value)}${d.detail ? `, ${d.detail}` : ""}`}
                      />
                      <div
                        aria-hidden
                        className={cn("w-full max-w-[24px] rounded-t-[4px] bg-primary transition-opacity", active !== null && active !== i && "opacity-40")}
                        style={{ height: d.value > 0 ? `max(${pct}%, 2px)` : 0 }}
                      />
                      {i === peak && d.value > 0 && active === null && (
                        <span className="absolute -translate-y-full pb-1 text-[11px] font-semibold whitespace-nowrap text-foreground tabular-nums" style={{ bottom: `${pct}%` }} aria-hidden>
                          {compact(d.value / axisDivisor)}
                        </span>
                      )}
                      {active === i && (
                        <div role="tooltip" className="pointer-events-none absolute z-20 mb-2 -translate-y-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md" style={{ bottom: `${pct}%` }}>
                          <p className="font-semibold">{d.label}</p>
                          <p className="text-muted tabular-nums">{format(d.value)}</p>
                          {d.detail && <p className="text-muted">{d.detail}</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="mt-1.5 flex gap-[2px] text-[10px] text-subtle" aria-hidden>
              {data.map((d, i) => (
                <span key={d.key} className="flex-1 text-center whitespace-nowrap">{i % labelEvery === 0 ? d.label : ""}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </figure>
  );
}
