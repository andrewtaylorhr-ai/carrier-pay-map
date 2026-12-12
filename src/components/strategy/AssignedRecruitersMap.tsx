"use client";

// Strategy Builder, first step: the US map with every state in the color of
// how many recruiters are on it (one team at a time), with the state and that
// number written on it. Pointing at a recruiter's card (or their name below) shows only theirs;
// clicking a state selects it and lists everyone assigned to it.
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { scaleLinear } from "d3-scale";
import { ChoroplethMap, OFFSHORE, type MapPaint } from "@/components/carrier-map/ChoroplethMap";
import { STATE_CODE } from "@/lib/carriers/data";
import { useCarrierMap } from "@/lib/carrier-map-context";
import type { RecruiterTeam } from "@/lib/carriers/types";

const EMPTY = "#232733";
// few recruiters -> dim blue, the most -> bright blue
const SHADES = ["#3d5f8c", "#3b82e0", "#8cc4ff"];
const TEAMS: [RecruiterTeam, string][] = [
  ["uzbek", "Uzbek team"],
  ["philippines", "Philippines team"],
];

export function AssignedRecruitersMap({ names, focus, setFocus }: { names: string[]; focus: string | null; setFocus: (r: string | null) => void }) {
  const { recruiterAssignments, recruiterColor, getRecruiterTeam } = useCarrierMap();
  const [team, setTeam] = useState<RecruiterTeam>(() => (focus && getRecruiterTeam(focus)) || "uzbek");
  // a recruiter from the other team shows that team's map
  const shownTeam = (focus && getRecruiterTeam(focus)) || team;
  const [selected, setSelected] = useState<string | null>(null);

  const inTeam = useMemo(() => names.filter((r) => getRecruiterTeam(r) === shownTeam), [names, shownTeam, getRecruiterTeam]);
  // state -> this team's active recruiters on it
  const onState = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const [s, arr] of Object.entries(recruiterAssignments)) {
      const recs = arr.filter((r) => inTeam.includes(r));
      if (recs.length) out[s] = recs;
    }
    return out;
  }, [recruiterAssignments, inTeam]);
  const most = Math.max(1, ...Object.values(onState).map((a) => a.length));
  const shade = useMemo(
    () => scaleLinear<string>().domain(most > 1 ? [1, 1 + (most - 1) * 0.35, most] : [0, 0.5, 1]).range(SHADES).clamp(true),
    [most]
  );
  const stateCount = (r: string) => Object.values(onState).filter((a) => a.includes(r)).length;

  const paint = useMemo<MapPaint>(
    () => ({
      fill: (s) => {
        const recs = onState[s] ?? [];
        if (focus) return recs.includes(focus) ? recruiterColor(focus) : recs.length ? "#3a3f4b" : EMPTY;
        return recs.length ? shade(recs.length) : EMPTY;
      },
      // "CA · 14" (the off-coast states already get their code from the map)
      label: (s) => {
        const recs = onState[s] ?? [];
        if (!recs.length || (focus && !recs.includes(focus))) return null;
        return OFFSHORE[s] ? `· ${recs.length}` : `${STATE_CODE[s] ?? s} · ${recs.length}`;
      },
      tooltip: (s) => {
        const recs = onState[s] ?? [];
        return `<div style="font-weight:600;margin-bottom:4px">${s}</div><div>${recs.length ? recs.join(", ") : "— nobody on this team —"}</div>`;
      },
      onClick: (s) => setSelected((cur) => (cur === s ? null : s)),
      selected,
    }),
    [onState, focus, recruiterColor, selected, shade]
  );

  const open = Object.keys(onState).length;

  return (
    <section className="mt-5 pt-4 border-t border-[var(--cpm-border)]">
      <div className="flex items-center gap-3 flex-wrap mb-3">
        <h3 className="text-[14px] font-bold text-[var(--cpm-text)]">Assigned recruiters map</h3>
        <div className="segTabs">
          {TEAMS.map(([t, label]) => (
            <button
              key={t}
              type="button"
              className={shownTeam === t ? "active" : undefined}
              onClick={() => {
                setTeam(t);
                setFocus(null);
                setSelected(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--cpm-text-faint)]">
          {open} state{open === 1 ? "" : "s"} covered · click a state to see everyone on it
        </span>
      </div>
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 wizMap bigMap recMap">
          <ChoroplethMap paint={paint} />
          <div className="flex items-center gap-4 text-[11.5px] text-[var(--cpm-text-faint)] mt-2 flex-wrap">
            <span className="flex items-center gap-1.5">
              1
              <span className="w-24 h-3 rounded-sm" style={{ background: `linear-gradient(90deg, ${SHADES.join(", ")})` }} />
              {most} recruiters
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm border border-[var(--cpm-border-strong)]" style={{ background: EMPTY }} /> nobody yet
            </span>
          </div>
        </div>
        <div className="lg:w-[240px] shrink-0 flex flex-col gap-0.5 max-h-[520px] overflow-y-auto" onMouseLeave={() => setFocus(null)}>
          {selected && (
            <div className="flex items-center gap-2 px-2 pb-2 mb-1 border-b border-[var(--cpm-border)]">
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-bold text-[var(--cpm-text)] truncate">{selected}</div>
                <div className="text-[11.5px] text-[var(--cpm-text-faint)]">
                  {(onState[selected] ?? []).length || "No"} recruiter{(onState[selected] ?? []).length === 1 ? "" : "s"} assigned
                </div>
              </div>
              <button type="button" className="iconBtn" onClick={() => setSelected(null)} aria-label="Show all recruiters">
                <X size={14} />
              </button>
            </div>
          )}
          {(selected ? inTeam.filter((r) => onState[selected]?.includes(r)) : inTeam)
            .map((r) => ({ r, n: stateCount(r) }))
            .sort((a, b) => b.n - a.n || a.r.localeCompare(b.r))
            .map(({ r, n }) => (
              <button
                key={r}
                type="button"
                onMouseEnter={() => setFocus(r)}
                onFocus={() => setFocus(r)}
                className={`flex items-center gap-2 px-2 py-1 rounded-md text-left text-[14px] ${focus === r ? "bg-[var(--cpm-panel-alt)] text-[var(--cpm-text)]" : "text-[var(--cpm-text-dim)]"}`}
              >
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: recruiterColor(r) }} />
                <span className="truncate flex-1">{r}</span>
                <span className="tabular-nums text-[12.5px] text-[var(--cpm-text-faint)]">{n}</span>
              </button>
            ))}
        </div>
      </div>
    </section>
  );
}
