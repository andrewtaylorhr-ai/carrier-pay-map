"use client";

// Strategy Builder, first step: the US map with every state in the color of
// the recruiter it's assigned to (one team at a time), their name written on
// it. Pointing at a recruiter's card (or their name below) shows only theirs.
import { useEffect, useMemo, useRef, useState } from "react";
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
  // a state clicked on the map, picked out in the full list below it
  const [picked, setPicked] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked) listRef.current?.querySelector(`[data-state="${CSS.escape(picked)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [picked]);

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
      onClick: (s) => setPicked((p) => (p === s ? null : s)),
    }),
    [onState, focus, recruiterColor]
  );

  const open = Object.keys(onState).length;
  const states = Object.keys(onState).sort((a, b) => a.localeCompare(b));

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
      {states.length > 0 && (
        <div className="mt-4">
          <div className="text-[12px] font-semibold text-[var(--cpm-text-dim)] mb-2">
            Every recruiter on each state <span className="font-normal text-[var(--cpm-text-faint)]">· click a state on the map to find it here</span>
          </div>
          <div ref={listRef} className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(240px,1fr))] max-h-[420px] overflow-y-auto pr-1">
            {states.map((s) => {
              const recs = onState[s];
              const dim = focus && !recs.includes(focus);
              return (
                <div
                  key={s}
                  data-state={s}
                  onClick={() => setPicked((p) => (p === s ? null : s))}
                  className={`rounded-lg border px-3 py-2 cursor-pointer transition-opacity ${picked === s ? "border-[var(--cpm-red)] bg-[var(--cpm-red-soft)]" : "border-[var(--cpm-border)] bg-[var(--cpm-panel-alt)]"} ${dim ? "opacity-35" : ""}`}
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-[13px] font-bold text-[var(--cpm-text)] flex-1 truncate">{s}</span>
                    <span className="text-[11px] tabular-nums text-[var(--cpm-text-faint)]">
                      {recs.length} recruiter{recs.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {recs.map((r) => (
                      <span
                        key={r}
                        onMouseEnter={() => setFocus(r)}
                        onMouseLeave={() => setFocus(null)}
                        className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] ${focus === r ? "bg-[var(--cpm-border)] text-[var(--cpm-text)]" : "text-[var(--cpm-text-dim)] bg-[var(--cpm-panel)]"}`}
                      >
                        <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: recruiterColor(r) }} />
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
