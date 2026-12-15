"use client";

// Performance checker: every recruiter's month from the Daily Tracker and the
// Driver Pipeline emails, a suggested level from those numbers, the level the
// manager sets, and dated notes per recruiter.
import { Fragment, useMemo, useState } from "react";
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Gauge, Send, StickyNote, Trash2, X } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import type { RecruiterTeam } from "@/lib/carriers/types";
import { usePipeline } from "@/lib/hooks/usePipeline";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { buildMonthReport, pct, rate, type RecruiterMonth } from "@/lib/monthly-report";
import { todayDay } from "@/lib/pipeline";
import { SubmissionsWeek } from "./SubmissionsWeek";
import { WeeklyReport, type WeeklyLook } from "./WeeklyReport";
import { EMPTY_TRACKER, monthLabel, shiftMonth, toMondayWeeks, type TrackerData } from "@/lib/tracker";

export const PERFORMANCE_KEY = "cdlPayMapPerformance";

export type Level = "vgood" | "good" | "medium" | "low";
const LEVELS: Level[] = ["vgood", "good", "medium", "low"];
export const LEVEL: Record<Level, { label: string; color: string }> = {
  vgood: { label: "Very good", color: "#16a34a" },
  good: { label: "Good", color: "#3b82f6" },
  medium: { label: "Medium", color: "#f59e0b" },
  low: { label: "Low", color: "#e5484d" },
};

interface PerfNote {
  id: string;
  day: string; // yyyy-mm-dd
  ym: string; // the month it was written about
  text: string;
}
export interface PerformanceData {
  levels: Record<string, Record<string, Level>>; // month -> recruiter -> level set by hand
  notes: Record<string, PerfNote[]>; // recruiter -> notes, newest first
  management?: string[]; // on the roster but not recruiters; left out of the levels
  weekly?: WeeklyLook; // the Weekly report's own row order and row colors
}
export const EMPTY_PERFORMANCE: PerformanceData = { levels: {}, notes: {} };

const TEAM_LABEL: Record<RecruiterTeam, string> = { uzbek: "Uzbek", philippines: "Philippines" };
export const thisMonth = () => todayDay().slice(0, 7);
// Until the list is changed by hand, Andrew and Lewis are the management team.
const MANAGEMENT = /^(andrew|lewis)\b/i;

// what the table is sorted by: a number column (most first) or the level
type SortBy = "subs" | "dqp" | "atDqp" | "hires" | "level";

const shortDay =(iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// Hires count most, then drivers who got to their DQP, DQPs booked and submissions.
const score = (r: RecruiterMonth) => r.hires * 10 + r.atDqp * 4 + r.dqp * 2 + r.subs;

// Suggested level: the team ranked by score and split in four; nobody with no
// submissions and no hires is above Low.
function suggest(rows: RecruiterMonth[]): Record<string, Level> {
  const ranked = [...rows].sort((a, b) => score(b) - score(a));
  const out: Record<string, Level> = {};
  const best = ranked[0] ? score(ranked[0]) : 0;
  for (const r of ranked) {
    // equal scores share the level of the first of them
    const first = ranked.findIndex((x) => score(x) === score(r));
    out[r.name] = !best || (!r.subs && !r.hires) ? "low" : LEVELS[Math.min(3, Math.floor((first / ranked.length) * 4))];
  }
  return out;
}

const btn = "h-7 px-2.5 rounded-md text-[11.5px] font-semibold border transition-colors whitespace-nowrap";
const btnGhost = `${btn} border-[var(--cpm-border-strong)] text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)]`;
const input =
  "h-8 px-2.5 rounded-lg border border-[var(--cpm-border-strong)] bg-[var(--cpm-panel-alt)] text-[13px] text-[var(--cpm-text)] outline-none focus:border-[var(--cpm-accent)]";

// The month's numbers for every active recruiter and their level (set by hand,
// else suggested); shared with the Strategy Builder's recruiters map.
export function useTeamPerformance(ym: string) {
  const { recruiters, getRecruiterStatus } = useCarrierMap();
  const [tracker] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const [perf, setPerf] = useLocalStorageState<PerformanceData>(PERFORMANCE_KEY, EMPTY_PERFORMANCE);
  const { pipeline, loadingEmails } = usePipeline();

  const report = useMemo(() => buildMonthReport(tracker, pipeline, ym), [tracker, pipeline, ym]);

  // the active recruiters on the roster only: someone removed or made inactive
  // drops off even if the Daily Tracker still has a row for them this month;
  // the management team is kept apart
  const everyone = useMemo(() => {
    const byName = new Map(report.recruiters.map((r) => [r.name, r]));
    return recruiters
      .filter((n) => getRecruiterStatus(n) !== "inactive")
      .map((name) => byName.get(name) ?? { name, subs: 0, hires: 0, dqp: 0, atDqp: 0, present: 0, worked: 0 });
  }, [report, recruiters, getRecruiterStatus]);
  const mgmt = useMemo(
    () => new Set(perf.management ?? everyone.map((r) => r.name).filter((n) => MANAGEMENT.test(n.trim()))),
    [perf.management, everyone]
  );
  const rows = useMemo(() => everyone.filter((r) => !mgmt.has(r.name)), [everyone, mgmt]);
  const suggested = useMemo(() => suggest(rows), [rows]);
  const set = perf.levels[ym] ?? {};
  const levelOf = (n: string): Level => set[n] ?? suggested[n] ?? "low";
  return { tracker, perf, setPerf, pipeline, loadingEmails, rows, mgmt, set, suggested, levelOf };
}

export function PerformanceApp() {
  const { getRecruiterTeam } = useCarrierMap();
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" || cloud.status === "error";

  const [ym, setYm] = useState(thisMonth);
  const { tracker, perf, setPerf, pipeline, loadingEmails, rows, mgmt, set, suggested, levelOf } = useTeamPerformance(ym);
  const [pick, setPick] = useState<Level | "">("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [showMgmt, setShowMgmt] = useState(false);
  const [sortBy, setSortBy] = useLocalStorageState<SortBy>("cpm_perfSort", "subs");
  const [view, setView] = useLocalStorageState<"levels" | "subs" | "weeks">("cpm_perfView", "levels");

  const setMgmt = (name: string, on: boolean) =>
    setPerf((p) => ({ ...p, management: on ? [...new Set([...mgmt, name])] : [...mgmt].filter((n) => n !== name) }));

  const counts = Object.fromEntries(LEVELS.map((l) => [l, rows.filter((r) => levelOf(r.name) === l).length])) as Record<Level, number>;
  const shown = rows
    .filter((r) => !pick || levelOf(r.name) === pick)
    .filter((r) => !query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(
      (a, b) =>
        (sortBy === "level" ? LEVELS.indexOf(levelOf(a.name)) - LEVELS.indexOf(levelOf(b.name)) : b[sortBy] - a[sortBy]) ||
        score(b) - score(a) ||
        a.name.localeCompare(b.name)
    );
  // a header that sorts the table by its column
  const sortTh = (key: SortBy, label: string, right = true) => (
    <th className={`px-3 py-2 font-semibold${right ? " text-right" : ""}`} aria-sort={sortBy === key ? "descending" : undefined}>
      <button
        type="button"
        onClick={() => setSortBy(key)}
        className={`uppercase tracking-wider inline-flex items-center gap-0.5 hover:text-[var(--cpm-text)] ${sortBy === key ? "text-[var(--cpm-text)]" : ""}`}
        title={`Sort by ${label.toLowerCase()}`}
      >
        {label}
        {sortBy === key && <ChevronDown size={12} />}
      </button>
    </th>
  );

  const setLevel = (name: string, level: Level | null) =>
    setPerf((p) => {
      const month = { ...(p.levels[ym] ?? {}) };
      if (level) month[name] = level;
      else delete month[name];
      return { ...p, levels: { ...p.levels, [ym]: month } };
    });
  const addNote = (name: string) => {
    const text = draft.trim();
    if (!text) return;
    const note: PerfNote = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, day: todayDay(), ym, text };
    setPerf((p) => ({ ...p, notes: { ...p.notes, [name]: [note, ...(p.notes[name] ?? [])] } }));
    setDraft("");
  };
  const removeNote = (name: string, id: string) =>
    setPerf((p) => ({ ...p, notes: { ...p.notes, [name]: (p.notes[name] ?? []).filter((n) => n.id !== id) } }));

  const teamName = (n: string) => {
    const t = getRecruiterTeam(n);
    return t ? TEAM_LABEL[t] : "No team";
  };

  const viewTabs = (
    <div className="segTabs self-start">
      <button type="button" className={view === "levels" ? "active" : undefined} onClick={() => setView("levels")}>
        <Gauge size={14} /> Levels
      </button>
      <button type="button" className={view === "subs" ? "active" : undefined} onClick={() => setView("subs")}>
        <Send size={14} /> Submissions
      </button>
      <button type="button" className={view === "weeks" ? "active" : undefined} onClick={() => setView("weeks")}>
        <CalendarRange size={14} /> Weekly report
      </button>
    </div>
  );
  if (view === "weeks")
    return (
      <div className="flex flex-col gap-4">
        {viewTabs}
        <WeeklyReport
          names={rows.map((r) => r.name)}
          tracker={tracker}
          pipeline={pipeline}
          signedIn={signedIn}
          look={perf.weekly ?? { order: [], colors: {} }}
          setLook={(fn) => setPerf((p) => ({ ...p, weekly: fn(p.weekly ?? { order: [], colors: {} }) }))}
        />
      </div>
    );
  if (view === "subs")
    return (
      <div className="flex flex-col gap-4">
        {viewTabs}
        <SubmissionsWeek names={rows.map((r) => r.name)} tracker={tracker} pipeline={pipeline} signedIn={signedIn} />
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {viewTabs}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setPick(pick === l ? "" : l)}
            className="text-left rounded-xl border bg-[var(--cpm-panel)] px-4 py-3"
            style={{ boxShadow: `inset 3px 0 0 ${LEVEL[l].color}`, borderColor: pick === l ? LEVEL[l].color : "var(--cpm-border)" }}
          >
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--cpm-text-faint)]">{LEVEL[l].label}</div>
            <div className="text-[24px] font-bold tabular-nums" style={{ color: LEVEL[l].color }}>
              {counts[l]}
            </div>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
        <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b border-[var(--cpm-border)]">
          <div className="flex items-center gap-1">
            <button type="button" className="iconBtn" onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Month before">
              <ChevronLeft size={16} />
            </button>
            <span className="text-[14px] font-bold text-[var(--cpm-text)] w-[120px] text-center">{monthLabel(ym)}</span>
            <button type="button" className="iconBtn" onClick={() => setYm(shiftMonth(ym, 1))} disabled={ym >= thisMonth()} aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="segTabs flex-wrap">
            <button type="button" className={!pick ? "active" : undefined} onClick={() => setPick("")}>
              All <span className="opacity-70">{rows.length}</span>
            </button>
            {LEVELS.map((l) => (
              <button key={l} type="button" className={pick === l ? "active" : undefined} onClick={() => setPick(l)}>
                <span style={{ color: pick === l ? undefined : LEVEL[l].color }}>●</span> {LEVEL[l].label} <span className="opacity-70">{counts[l]}</span>
              </button>
            ))}
          </div>
          <input className={`${input} ml-auto w-[160px]`} placeholder="Search name" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className={btnGhost} onClick={() => setShowMgmt(!showMgmt)} aria-expanded={showMgmt}>
            Management team {mgmt.size}
          </button>
        </div>
        {showMgmt && (
          <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-2 flex-wrap text-[12px] text-[var(--cpm-text-dim)]">
            <span className="text-[var(--cpm-text-faint)]">Not recruiters, so not ranked:</span>
            {[...mgmt].sort().map((n) => (
              <span key={n} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full border border-[var(--cpm-border-strong)] text-[var(--cpm-text)]">
                {n}
                <button type="button" className="iconBtn !p-0.5" onClick={() => setMgmt(n, false)} aria-label={`Rank ${n} as a recruiter`} title="Rank as a recruiter">
                  <X size={12} />
                </button>
              </span>
            ))}
            {!mgmt.size && <span>nobody</span>}
          </div>
        )}
        <div className="px-4 py-2 text-[11.5px] text-[var(--cpm-text-faint)] border-b border-[var(--cpm-border)]">
          Numbers come from the Daily Tracker and the Driver Pipeline emails. Suggested level: the team ranked by hires (most), then drivers at their DQP, DQPs
          booked and submissions, split into four. Pick a level to set it yourself for this month; click a name for notes. Click a column name to sort by it.
        </div>

        {!signedIn ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--cpm-text-faint)]">Sign in to see the team&apos;s numbers.</div>
        ) : !shown.length ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--cpm-text-faint)]">{loadingEmails ? "Loading…" : "Nobody matches these filters."}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)]">
                  <th className="px-4 py-2 font-semibold">Recruiter</th>
                  {sortTh("subs", "Subs")}
                  {sortTh("dqp", "DQP")}
                  {sortTh("atDqp", "At DQP")}
                  {sortTh("hires", "Hires")}
                  <th className="px-3 py-2 font-semibold text-right">App → hire</th>
                  <th className="px-3 py-2 font-semibold text-right">Attendance</th>
                  {sortTh("level", "Level", false)}
                  <th className="px-3 py-2 font-semibold">Latest note</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const level = levelOf(r.name);
                  const byHand = !!set[r.name];
                  const notes = perf.notes[r.name] ?? [];
                  const isOpen = open === r.name;
                  return (
                    <Fragment key={r.name}>
                      <tr className="border-t border-[var(--cpm-border)] align-middle">
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 font-semibold text-[var(--cpm-text)] hover:text-[var(--cpm-accent-text)]"
                            onClick={() => (setOpen(isOpen ? null : r.name), setDraft(""))}
                            aria-expanded={isOpen}
                          >
                            <ChevronDown size={13} className={isOpen ? "" : "-rotate-90"} /> {r.name}
                          </button>
                          <div className="text-[11px] text-[var(--cpm-text-faint)] pl-[17px]">
                            {teamName(r.name)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.subs || "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.dqp || "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.atDqp || "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-bold">{r.hires || "—"}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[var(--cpm-text-dim)]">{pct(rate(r.hires, r.subs))}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[var(--cpm-text-dim)]">{pct(rate(r.present, r.worked), 0)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1">
                            {LEVELS.map((l) => (
                              <button
                                key={l}
                                type="button"
                                onClick={() => setLevel(r.name, byHand && level === l ? null : l)}
                                title={byHand && level === l ? "Set by you · click to go back to the suggested level" : `Set ${LEVEL[l].label}`}
                                className="h-6 px-2 rounded-full text-[11px] font-semibold border whitespace-nowrap"
                                style={
                                  level === l
                                    ? { color: LEVEL[l].color, borderColor: LEVEL[l].color, background: `${LEVEL[l].color}${byHand ? "33" : "14"}`, borderStyle: byHand ? "solid" : "dashed" }
                                    : { color: "var(--cpm-text-faint)", borderColor: "var(--cpm-border)" }
                                }
                              >
                                {LEVEL[l].label}
                              </button>
                            ))}
                          </div>
                          <div className="text-[10.5px] text-[var(--cpm-text-faint)] mt-0.5">
                            {byHand ? `Set by you · suggested ${LEVEL[suggested[r.name] ?? "low"].label}` : "Suggested"}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 max-w-[280px]">
                          {notes[0] ? (
                            <button type="button" className="text-left w-full" onClick={() => (setOpen(r.name), setDraft(""))}>
                              <div className="truncate text-[var(--cpm-text-dim)]">{notes[0].text}</div>
                              <div className="text-[10.5px] text-[var(--cpm-text-faint)]">
                                {shortDay(notes[0].day)}
                                {notes.length > 1 && ` · ${notes.length} notes`}
                              </div>
                            </button>
                          ) : (
                            <button type="button" className={btnGhost} onClick={() => (setOpen(r.name), setDraft(""))}>
                              <span className="inline-flex items-center gap-1">
                                <StickyNote size={12} /> Add note
                              </span>
                            </button>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[var(--cpm-panel-alt)]">
                          <td colSpan={9} className="px-4 py-3">
                            <div className="flex items-start gap-2 mb-2">
                              <textarea
                                className="noteIn flex-1 min-h-[56px]"
                                placeholder={`Note about ${r.name} for ${monthLabel(ym)}: coaching, warnings, goals…`}
                                value={draft}
                                autoFocus
                                onChange={(e) => setDraft(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && addNote(r.name)}
                              />
                              <button type="button" className="primaryBtn" disabled={!draft.trim()} onClick={() => addNote(r.name)}>
                                Save note
                              </button>
                            </div>
                            {notes.length ? (
                              <div className="flex flex-col gap-1.5">
                                {notes.map((n) => (
                                  <div key={n.id} className="flex items-start gap-2 text-[12.5px]">
                                    <span className="w-[110px] shrink-0 text-[11px] text-[var(--cpm-text-faint)] pt-0.5">
                                      {shortDay(n.day)} · {monthLabel(n.ym).split(" ")[0]}
                                    </span>
                                    <span className="flex-1 whitespace-pre-wrap text-[var(--cpm-text)]">{n.text}</span>
                                    <button
                                      type="button"
                                      className="iconBtn"
                                      onClick={() => confirm("Delete this note?") && removeNote(r.name, n.id)}
                                      aria-label="Delete note"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[12px] text-[var(--cpm-text-faint)]">No notes yet.</div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
