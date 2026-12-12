"use client";

// Strategy Builder, first step: the US map with every state in the color of
// how many recruiters are on it (one team at a time), with the state and that
// number written on it. Beside it, each recruiter with this month's numbers and
// level from Performance. Pointing at a recruiter's card (or their name there)
// shows only their states; clicking a state lists everyone assigned to it.
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { scaleLinear } from "d3-scale";
import { ChoroplethMap, OFFSHORE, type MapPaint } from "@/components/carrier-map/ChoroplethMap";
import { STATE_CODE } from "@/lib/carriers/data";
import { useCarrierMap } from "@/lib/carrier-map-context";
import type { RecruiterTeam } from "@/lib/carriers/types";
import { LEVEL, thisMonth, useTeamPerformance } from "@/components/controller/PerformanceApp";
import { monthLabel } from "@/lib/tracker";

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
  const ym = thisMonth();
  const perf = useTeamPerformance(ym);
  const numbers = useMemo(() => new Map(perf.rows.map((r) => [r.name, r])), [perf.rows]);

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
        <div className="lg:w-[300px] shrink-0 flex flex-col gap-0.5 max-h-[560px] overflow-y-auto thinScroll" onMouseLeave={() => setFocus(null)}>
          <div className="px-2 pb-1 text-[11px] uppercase tracking-wider text-[var(--cpm-text-faint)]">{monthLabel(ym)} performance</div>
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
            .map(({ r, n }) => {
              const m = numbers.get(r);
              const level = m ? LEVEL[perf.levelOf(r)] : null;
              return (
                <button
                  key={r}
                  type="button"
                  onMouseEnter={() => setFocus(r)}
                  onFocus={() => setFocus(r)}
                  className={`flex flex-col gap-0.5 px-2 py-1.5 rounded-md text-left ${focus === r ? "bg-[var(--cpm-panel-alt)]" : ""}`}
                >
                  <span className="flex items-center gap-2 w-full">
                    <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ background: recruiterColor(r) }} />
                    <span className={`truncate flex-1 text-[15.5px] font-semibold ${focus === r ? "text-[var(--cpm-text)]" : "text-[var(--cpm-text-dim)]"}`}>{r}</span>
                    {level && (
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: level.color, background: `${level.color}22` }}>
                        {level.label}
                      </span>
                    )}
                  </span>
                  <span className="pl-[22px] text-[12px] tabular-nums text-[var(--cpm-text-faint)]">
                    {n} state{n === 1 ? "" : "s"}
                    {m && (
                      <>
                        {" · "}
                        <b className="text-[#60a5fa] font-semibold">{m.subs}</b> subs · <b className="text-[var(--cpm-text-dim)] font-semibold">{m.dqp}</b> DQP ·{" "}
                        <b className="text-[#4ade80] font-semibold">{m.hires}</b> hire{m.hires === 1 ? "" : "s"}
                      </>
                    )}
                  </span>
                </button>
              );
            })}
        </div>
      </div>
    </section>
  );
}
