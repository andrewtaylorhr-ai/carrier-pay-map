// Renaming a recruiter in the data kept outside the roster: the Daily Tracker,
// the Driver Pipeline settings and the Performance levels and notes. The
// roster side is renameRecruiter in carrier-map-context.
import type { PerformanceData } from "@/components/controller/PerformanceApp";
import type { PipelineSettings } from "@/lib/pipeline";
import type { TrackerData, TrackerRow } from "@/lib/tracker";

// The same record with the key `from` called `to`; if both are there, what
// `to` already has wins field by field, so nothing under either is lost.
function moveKey<V>(rec: Record<string, V> | undefined, from: string, to: string, merge?: (a: V, b: V) => V): Record<string, V> | undefined {
  if (!rec || !(from in rec)) return rec;
  const out: Record<string, V> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k === from) out[to] = to in rec ? (merge ? merge(v, rec[to]) : rec[to]) : v;
    else if (k !== to) out[k] = v;
  }
  return out;
}

const mergeRow = (a: TrackerRow, b: TrackerRow): TrackerRow => ({ ...a, ...b });

export function renameInTracker(d: TrackerData, from: string, to: string): TrackerData {
  return {
    ...d,
    rowGroup: moveKey(d.rowGroup, from, to) ?? {},
    rowColors: moveKey(d.rowColors, from, to),
    rowOrder: d.rowOrder && [...new Set(d.rowOrder.map((r) => (r === from ? to : r)))],
    months: Object.fromEntries(Object.entries(d.months).map(([ym, rows]) => [ym, moveKey(rows, from, to, mergeRow) ?? rows])),
  };
}

// Emails keep the recruiter's old name, so every email name that meant `from`
// is pinned to `to`.
export function renameInPipeline(s: PipelineSettings, from: string, to: string, emailNames: string[]): PipelineSettings {
  const aliases = Object.fromEntries(Object.entries(s.aliases).map(([k, v]) => [k, v === from ? to : v]));
  for (const n of emailNames) aliases[n] = to;
  return { ...s, aliases };
}

export function renameInPerformance(p: PerformanceData, from: string, to: string): PerformanceData {
  return {
    ...p,
    levels: Object.fromEntries(Object.entries(p.levels).map(([ym, m]) => [ym, moveKey(m, from, to) ?? m])),
    notes: moveKey(p.notes, from, to, (a, b) => [...b, ...a]) ?? p.notes,
    management: p.management && [...new Set(p.management.map((n) => (n === from ? to : n)))],
  };
}
