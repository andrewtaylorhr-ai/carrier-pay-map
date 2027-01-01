"use client";

// US map of the hired drivers: the greener the state, the more hires. Picking
// a state (on the map or in the table) shows its recruiters, carriers and years.
import { useEffect, useMemo, useState } from "react";
import { geoPath } from "d3-geo";
import type { Feature, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { X } from "lucide-react";
import { BASE_PATH } from "@/lib/basePath";
import { STATE_CODE } from "@/lib/carriers/data";
import { countHired, yearsOf, type HiredDriver } from "@/lib/hired";

type Shape = { code: string; name: string; d: string; x: number; y: number; wide: boolean };
const NAMES = Object.fromEntries(Object.entries(STATE_CODE).map(([name, code]) => [code, name]));
export const stateName = (code: string) => NAMES[code] ?? code;

const th = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-dim)] whitespace-nowrap";
const td = "px-3 py-1.5 text-[13px] text-[var(--cpm-text)] whitespace-nowrap";
const num = "text-right tabular-nums";

// square root, so the states after the top two or three still stand apart
const shade = (n: number, max: number) => `rgba(21,128,61,${(0.25 + Math.sqrt(n / max) * 0.75).toFixed(2)})`;

function Top({ title, rows }: { title: string; rows: { name: string; n: number }[] }) {
  return (
    <div className="min-w-[140px]">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-dim)] mb-1">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="flex justify-between gap-4 text-[13px] leading-6">
          <span>{r.name}</span>
          <span className="font-semibold tabular-nums">{r.n}</span>
        </div>
      ))}
      {!rows.length && <div className="text-[13px] text-[var(--cpm-text-dim)]">None</div>}
    </div>
  );
}

export function HiredMap({ list, all, period, picked, onPick }: { list: HiredDriver[]; all: HiredDriver[]; period: string; picked: string; onPick: (code: string) => void }) {
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    fetch(`${BASE_PATH}/data/states-albers-10m.json`)
      .then((r) => r.json())
      .then((us: Topology<{ states: GeometryCollection<{ name: string }> }>) => {
        if (gone) return;
        const path = geoPath();
        const found = feature(us, us.objects.states).features as Feature<Geometry, { name: string }>[];
        setShapes(
          found.flatMap((f) => {
            const code = STATE_CODE[f.properties.name];
            if (!code) return [];
            const [[x0], [x1]] = path.bounds(f);
            const [x, y] = path.centroid(f);
            return [{ code, name: f.properties.name, d: path(f) ?? "", x, y, wide: x1 - x0 > 40 }];
          })
        );
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, []);

  const known = useMemo(() => list.filter((d) => d.state), [list]);
  const rows = useMemo(() => countHired(known, (d) => d.state!), [known]);
  const hires = new Map(rows.map((r) => [r.name, r.n]));
  const max = Math.max(1, ...rows.map((r) => r.n));
  const unknown = list.length - known.length;
  const pick = (code: string) => onPick(picked === code ? "" : code);
  const here = list.filter((d) => d.state === picked);
  const ever = all.filter((d) => d.state === picked);

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="p-4 min-w-0">
        <div className="overflow-x-auto">
          {failed ? (
            <p className="text-[13px] text-[var(--cpm-text-dim)]">The map couldn&apos;t load. Refresh the page to try again. The table has the same numbers.</p>
          ) : (
            <svg viewBox="0 0 975 610" className="w-full min-w-[480px] max-w-[900px] mx-auto block" role="group" aria-label={`Hired drivers by state, ${period}`}>
              {shapes.map((s) => {
                const n = hires.get(s.code) ?? 0;
                return (
                  <path
                    key={s.code}
                    d={s.d}
                    fill={n ? shade(n, max) : "var(--cpm-panel-alt)"}
                    stroke="var(--cpm-border-strong)"
                    strokeWidth={1}
                    className="cursor-pointer hover:brightness-125"
                    onClick={() => pick(s.code)}
                  >
                    <title>{`${s.name}: ${n} hired`}</title>
                  </path>
                );
              })}
              {/* drawn last, so no neighbor covers its outline */}
              {shapes.filter((s) => s.code === picked).map((s) => <path key="picked" d={s.d} fill="none" stroke="var(--cpm-text)" strokeWidth={3} pointerEvents="none" />)}
              {shapes.filter((s) => s.wide && hires.has(s.code)).map((s) => (
                <text key={s.code} x={s.x} y={s.y} textAnchor="middle" pointerEvents="none" fill="#fff" fontSize={15} fontWeight={700}>
                  <tspan x={s.x}>{s.code}</tspan>
                  <tspan x={s.x} dy={16}>{hires.get(s.code)}</tspan>
                </text>
              ))}
            </svg>
          )}
        </div>
        <p className="mt-2 text-[12.5px] text-[var(--cpm-text-dim)]">
          Greener means more hires. Click a state for its recruiters and carriers.
          {unknown > 0 && ` ${unknown} of the ${list.length} hired drivers ${unknown === 1 ? "has" : "have"} no state in the Excel file and ${unknown === 1 ? "isn't" : "aren't"} on the map.`}
        </p>
        {picked && (
          <div className="mt-3 pt-3 border-t border-[var(--cpm-border)]">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-[14px] font-semibold">
                {stateName(picked)}: {here.length} hired in {period}
              </h3>
              <button type="button" className="ml-auto inline-flex items-center gap-1 h-7 px-2 rounded-md border border-[var(--cpm-border-strong)] text-[12px] text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)]" onClick={() => onPick("")}>
                <X size={13} /> Show all states
              </button>
            </div>
            <div className="flex gap-x-10 gap-y-3 flex-wrap">
              <Top title="Recruiters" rows={countHired(here, (d) => d.recruiter).slice(0, 8)} />
              <Top title="Carriers" rows={countHired(here, (d) => d.carrier).slice(0, 8)} />
              <Top title="Every year" rows={yearsOf(ever).map((y) => ({ name: y, n: ever.filter((d) => d.date.startsWith(y)).length }))} />
            </div>
          </div>
        )}
      </div>
      <div className="max-h-[460px] overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--cpm-border)]">
        <table className="w-full">
          <thead className="sticky top-0 bg-[var(--cpm-panel)]">
            <tr>
              <th className={th}>State</th>
              <th className={`${th} ${num}`}>Hired</th>
              <th className={`${th} ${num}`}>Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className={`border-t border-[var(--cpm-border)] ${r.name === picked ? "bg-[var(--cpm-panel-alt)]" : ""}`}>
                <td className={td}>
                  <button type="button" className="underline underline-offset-2" aria-pressed={r.name === picked} onClick={() => pick(r.name)}>
                    {stateName(r.name)}
                  </button>
                </td>
                <td className={`${td} ${num} font-semibold`}>{r.n}</td>
                <td className={`${td} ${num} text-[var(--cpm-text-dim)]`}>{Math.round((r.n / known.length) * 100)}%</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-[13px] text-[var(--cpm-text-dim)]">
                  No states for {period}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
