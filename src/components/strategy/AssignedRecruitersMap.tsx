"use client";

// Strategy Builder, first step: the US map with every state in the color of
// the recruiter it's assigned to (one team at a time), their name written on
// it. Pointing at a recruiter's card (or their name below) shows only theirs.
import { useMemo, useState } from "react";
import { ChoroplethMap, type MapPaint } from "@/components/carrier-map/ChoroplethMap";
import { useCarrierMap } from "@/lib/carrier-map-context";
import type { RecruiterTeam } from "@/lib/carriers/types";

const EMPTY = "#232733";
const SHARED = "#64748b";
const TEAMS: [RecruiterTeam, string][] = [
  ["uzbek", "Uzbek team"],
  ["philippines", "Philippines team"],
];

export function AssignedRecruitersMap({ names, focus, setFocus }: { names: string[]; focus: string | null; setFocus: (r: string | null) => void }) {
  const { recruiterAssignments, recruiterColor, getRecruiterTeam } = useCarrierMap();
  const [team, setTeam] = useState<RecruiterTeam>(() => (focus && getRecruiterTeam(focus)) || "uzbek");
  // a recruiter from the other team shows that team's map
  const shownTeam = (focus && getRecruiterTeam(focus)) || team;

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
  const stateCount = (r: string) => Object.values(onState).filter((a) => a.includes(r)).length;

  const paint = useMemo<MapPaint>(
    () => ({
      fill: (s) => {
        const recs = onState[s] ?? [];
        if (focus) return recs.includes(focus) ? recruiterColor(focus) : recs.length ? "#3a3f4b" : EMPTY;
        return recs.length === 1 ? recruiterColor(recs[0]) : recs.length ? SHARED : EMPTY;
      },
      label: (s) => {
        const recs = onState[s] ?? [];
        if (focus) return recs.includes(focus) ? focus.split(" ")[0] : null;
        return recs.length ? `${recs[0].split(" ")[0]}${recs.length > 1 ? ` +${recs.length - 1}` : ""}` : null;
      },
      tooltip: (s) => {
        const recs = onState[s] ?? [];
        return `<div style="font-weight:600;margin-bottom:4px">${s}</div><div>${recs.length ? recs.join(", ") : "— nobody on this team —"}</div>`;
      },
      onClick: () => {},
    }),
    [onState, focus, recruiterColor]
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
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--cpm-text-faint)]">
          {open} state{open === 1 ? "" : "s"} covered · point at a recruiter to see only theirs
        </span>
      </div>
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 wizMap bigMap">
          <ChoroplethMap paint={paint} />
          <div className="flex items-center gap-4 text-[11.5px] text-[var(--cpm-text-faint)] mt-2 flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm" style={{ background: SHARED }} /> 2 or more recruiters (+N)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm border border-[var(--cpm-border-strong)]" style={{ background: EMPTY }} /> nobody yet
            </span>
          </div>
        </div>
        <div className="lg:w-[220px] shrink-0 flex flex-col gap-0.5 max-h-[520px] overflow-y-auto" onMouseLeave={() => setFocus(null)}>
          {inTeam
            .map((r) => ({ r, n: stateCount(r) }))
            .sort((a, b) => b.n - a.n || a.r.localeCompare(b.r))
            .map(({ r, n }) => (
              <button
                key={r}
                type="button"
                onMouseEnter={() => setFocus(r)}
                onFocus={() => setFocus(r)}
                className={`flex items-center gap-2 px-2 py-1 rounded-md text-left text-[12.5px] ${focus === r ? "bg-[var(--cpm-panel-alt)] text-[var(--cpm-text)]" : "text-[var(--cpm-text-dim)]"}`}
              >
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: recruiterColor(r) }} />
                <span className="truncate flex-1">{r}</span>
                <span className="tabular-nums text-[11.5px] text-[var(--cpm-text-faint)]">{n}</span>
              </button>
            ))}
        </div>
      </div>
    </section>
  );
}
