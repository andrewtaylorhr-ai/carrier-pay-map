"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, ClipboardList, Download, Percent, Send, Trophy, Users } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { usePipeline } from "@/lib/hooks/usePipeline";
import { EMPTY_TRACKER, shiftMonth, toMondayWeeks, type TrackerData } from "@/lib/tracker";
import { buildMonthReport, countBy, exportMonthReport, pct, rate } from "@/lib/monthly-report";
import { StatCard } from "@/components/shared/StatCard";
import type { RecruiterTeam } from "@/lib/carriers/types";

const TEAM_LABEL: Record<RecruiterTeam, string> = { uzbek: "Uzbek", philippines: "Philippines" };

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const card = "rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]";
const th = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-faint)] whitespace-nowrap";
const td = "px-3 py-1.5 text-[12.5px] text-[var(--cpm-text)] whitespace-nowrap";
const num = "text-right tabular-nums";

// "+5" / "−3" against last month, green when it went up
function Delta({ now, before, invert = false }: { now: number; before: number; invert?: boolean }) {
  const d = now - before;
  if (!d) return <span className="text-[var(--cpm-text-faint)]">±0</span>;
  const good = invert ? d < 0 : d > 0;
  return <span style={{ color: good ? "var(--cpm-green)" : "var(--cpm-red)" }}>{d > 0 ? `+${d}` : `−${-d}`}</span>;
}

const vs = (now: number, before: number, prevLabel: string) => {
  const d = now - before;
  return `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d)} vs ${prevLabel}`;
};

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className={`${card} overflow-hidden flex-1 min-w-[260px]`}>
      <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-faint)]">{title}</div>
        {right && <div className="ml-auto text-[11.5px] text-[var(--cpm-text-faint)]">{right}</div>}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

function CountTable({ rows, label }: { rows: { name: string; n: number }[]; label: string }) {
  if (!rows.length) return <p className="px-4 py-4 text-[12.5px] text-[var(--cpm-text-faint)]">No hires written down in the Daily Tracker this month.</p>;
  const total = rows.reduce((s, r) => s + r.n, 0);
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={th}>{label}</th>
          <th className={`${th} ${num}`}>Hires</th>
          <th className={`${th} ${num}`}>Share</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-t border-[var(--cpm-border)]">
            <td className={td}>{r.name}</td>
            <td className={`${td} ${num} font-semibold`}>{r.n}</td>
            <td className={`${td} ${num} text-[var(--cpm-text-dim)]`}>{pct(rate(r.n, total), 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The month's report, filled in from the Daily Tracker and Driver Pipeline,
// compared with the month before.
export function AutoMonthlyReport() {
  const { getRecruiterTeam } = useCarrierMap();
  const [data] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const { pipeline, loadingEmails } = usePipeline();
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" || cloud.status === "error";
  const [ym, setYm] = useState(thisMonth);
  const r = useMemo(() => buildMonthReport(data, pipeline, ym), [data, pipeline, ym]);
  const prev = useMemo(() => buildMonthReport(data, pipeline, shiftMonth(ym, -1)), [data, pipeline, ym]);
  const prevShort = prev.label.split(" ")[0];
  const prevOf = new Map(prev.recruiters.map((p) => [p.name, p]));
  const teamName = (n: string) => {
    const t = getRecruiterTeam(n);
    return t ? TEAM_LABEL[t] : "No team";
  };

  const ranked = [...r.recruiters].sort((a, b) => b.hires - a.hires || b.subs - a.subs || a.name.localeCompare(b.name));
  const teams = (["uzbek", "philippines", null] as (RecruiterTeam | null)[])
    .map((t) => {
      const list = r.recruiters.filter((x) => getRecruiterTeam(x.name) === t);
      const before = prev.recruiters.filter((x) => getRecruiterTeam(x.name) === t);
      return {
        name: t ? TEAM_LABEL[t] : "No team",
        people: list.length,
        subs: list.reduce((s, x) => s + x.subs, 0),
        hires: list.reduce((s, x) => s + x.hires, 0),
        prevSubs: before.reduce((s, x) => s + x.subs, 0),
        prevHires: before.reduce((s, x) => s + x.hires, 0),
      };
    })
    .filter((t) => t.people || t.prevSubs || t.prevHires);
  const top = ranked[0];
  const maxWeek = Math.max(1, ...r.weeks.map((w) => w.subs));
  const noteless = r.totals.hires - r.notes.length;
  const empty = !r.recruiters.length && !r.carriers.length;

  return (
    <section className="mb-4 flex flex-col gap-3">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-[16px] font-bold text-[var(--cpm-text)]">Monthly report</h2>
        <span className="text-[12px] text-[var(--cpm-text-faint)]">filled in from the Daily Tracker and Driver Pipeline</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, -1))} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <span className="text-[13px] font-semibold text-[var(--cpm-text)] w-[130px] text-center">{r.label}</span>
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, 1))} disabled={ym >= thisMonth()} aria-label="Next month">
            <ChevronRight size={15} />
          </button>
          <button type="button" className="ghostBtn ml-2" onClick={() => exportMonthReport(r, prev, teamName)} disabled={empty}>
            <Download size={14} /> Excel
          </button>
        </div>
      </div>

      {empty ? (
        <div className={`${card} px-4 py-8 text-center text-[13px] text-[var(--cpm-text-faint)]`}>
          {!signedIn ? "Sign in to see the team's numbers." : loadingEmails ? "Loading…" : `No Daily Tracker or Driver Pipeline numbers for ${r.label}.`}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <StatCard icon={Send} label="Submissions" value={String(r.totals.subs)} sub={vs(r.totals.subs, prev.totals.subs, prevShort)} />
            <StatCard icon={Trophy} label="Hires" value={String(r.totals.hires)} sub={vs(r.totals.hires, prev.totals.hires, prevShort)} color="green" />
            <StatCard
              icon={Percent}
              label="App-to-Hire"
              value={pct(rate(r.totals.hires, r.totals.subs))}
              sub={`${pct(rate(prev.totals.hires, prev.totals.subs))} in ${prevShort}`}
              color="purple"
            />
            <StatCard icon={ClipboardList} label="DQP / at DQP" value={`${r.totals.dqp} / ${r.totals.atDqp}`} sub={`${prev.totals.dqp} / ${prev.totals.atDqp} in ${prevShort}`} color="blue" />
            <StatCard
              icon={CalendarCheck}
              label="Attendance"
              value={pct(rate(r.totals.present, r.totals.worked), 0)}
              sub={`${pct(rate(prev.totals.present, prev.totals.worked), 0)} in ${prevShort}`}
              color="blue"
            />
            <StatCard
              icon={Users}
              label="Top recruiter"
              value={top && (top.hires || top.subs) ? top.name : "—"}
              sub={top && (top.hires || top.subs) ? `${top.hires} hires · ${top.subs} submissions` : undefined}
              color="green"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <Section title="Teams">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Team</th>
                    <th className={`${th} ${num}`}>People</th>
                    <th className={`${th} ${num}`}>Subs</th>
                    <th className={`${th} ${num}`}>vs {prevShort}</th>
                    <th className={`${th} ${num}`}>Hires</th>
                    <th className={`${th} ${num}`}>vs {prevShort}</th>
                    <th className={`${th} ${num}`}>App-to-Hire</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t) => (
                    <tr key={t.name} className="border-t border-[var(--cpm-border)]">
                      <td className={`${td} font-semibold`}>{t.name}</td>
                      <td className={`${td} ${num}`}>{t.people}</td>
                      <td className={`${td} ${num}`}>{t.subs}</td>
                      <td className={`${td} ${num}`}>
                        <Delta now={t.subs} before={t.prevSubs} />
                      </td>
                      <td className={`${td} ${num} font-semibold`}>{t.hires}</td>
                      <td className={`${td} ${num}`}>
                        <Delta now={t.hires} before={t.prevHires} />
                      </td>
                      <td className={`${td} ${num}`}>{pct(rate(t.hires, t.subs))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title="Week by week">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Days</th>
                    <th className={th}>Submissions</th>
                    <th className={`${th} ${num}`}>Hires</th>
                  </tr>
                </thead>
                <tbody>
                  {r.weeks.map((w) => (
                    <tr key={w.label} className="border-t border-[var(--cpm-border)]">
                      <td className={`${td} text-[var(--cpm-text-dim)]`}>{w.label}</td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <div className="h-2 rounded-full bg-[var(--cpm-accent)]" style={{ width: `${(w.subs / maxWeek) * 120}px` }} />
                          <span className="tabular-nums">{w.subs}</span>
                        </div>
                      </td>
                      <td className={`${td} ${num} font-semibold`}>{w.hires}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </div>

          <Section title="Recruiters" right="Ranked by hires, then submissions">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Recruiter</th>
                  <th className={th}>Team</th>
                  <th className={`${th} ${num}`}>Subs</th>
                  <th className={`${th} ${num}`}>vs {prevShort}</th>
                  <th className={`${th} ${num}`}>Hires</th>
                  <th className={`${th} ${num}`}>vs {prevShort}</th>
                  <th className={`${th} ${num}`}>App-to-Hire</th>
                  <th className={`${th} ${num}`}>DQP</th>
                  <th className={`${th} ${num}`}>at DQP</th>
                  <th className={`${th} ${num}`}>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((x, i) => {
                  const p = prevOf.get(x.name);
                  return (
                    <tr key={x.name} className="border-t border-[var(--cpm-border)]">
                      <td className={`${td} text-[var(--cpm-text-faint)]`}>{i + 1}</td>
                      <td className={`${td} font-semibold`}>{x.name}</td>
                      <td className={`${td} text-[var(--cpm-text-dim)]`}>{teamName(x.name)}</td>
                      <td className={`${td} ${num}`}>{x.subs}</td>
                      <td className={`${td} ${num}`}>
                        <Delta now={x.subs} before={p?.subs ?? 0} />
                      </td>
                      <td className={`${td} ${num} font-semibold`}>{x.hires}</td>
                      <td className={`${td} ${num}`}>
                        <Delta now={x.hires} before={p?.hires ?? 0} />
                      </td>
                      <td className={`${td} ${num}`}>{pct(rate(x.hires, x.subs))}</td>
                      <td className={`${td} ${num}`}>{x.dqp || "—"}</td>
                      <td className={`${td} ${num}`}>{x.atDqp || "—"}</td>
                      <td className={`${td} ${num}`}>{pct(rate(x.present, x.worked), 0)}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                  <td className={td} />
                  <td className={td}>Total</td>
                  <td className={td} />
                  <td className={`${td} ${num}`}>{r.totals.subs}</td>
                  <td className={`${td} ${num}`}>
                    <Delta now={r.totals.subs} before={prev.totals.subs} />
                  </td>
                  <td className={`${td} ${num}`}>{r.totals.hires}</td>
                  <td className={`${td} ${num}`}>
                    <Delta now={r.totals.hires} before={prev.totals.hires} />
                  </td>
                  <td className={`${td} ${num}`}>{pct(rate(r.totals.hires, r.totals.subs))}</td>
                  <td className={`${td} ${num}`}>{r.totals.dqp}</td>
                  <td className={`${td} ${num}`}>{r.totals.atDqp}</td>
                  <td className={`${td} ${num}`}>{pct(rate(r.totals.present, r.totals.worked), 0)}</td>
                </tr>
              </tbody>
            </table>
          </Section>

          <div className="flex flex-wrap gap-3">
            <Section title="Hires by company" right={noteless > 0 ? `${noteless} not written down` : undefined}>
              <CountTable rows={countBy(r.notes, (n) => n.company)} label="Company" />
            </Section>
            <Section title="Hires by state">
              <CountTable rows={countBy(r.notes, (n) => n.state)} label="State" />
            </Section>
          </div>

          <Section title="Submissions by carrier" right="Drivers submitted this month, from the Driver Pipeline emails">
            {r.carriers.length ? (
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={th}>Carrier</th>
                    <th className={`${th} ${num}`}>Submitted</th>
                    <th className={`${th} ${num}`}>Hired</th>
                    <th className={`${th} ${num}`}>DQ&apos;d</th>
                    <th className={`${th} ${num}`}>On hold</th>
                    <th className={`${th} ${num}`}>Still open</th>
                    <th className={`${th} ${num}`}>Hire %</th>
                  </tr>
                </thead>
                <tbody>
                  {r.carriers.map((c) => (
                    <tr key={c.carrier} className="border-t border-[var(--cpm-border)]">
                      <td className={`${td} font-semibold`}>{c.carrier}</td>
                      <td className={`${td} ${num}`}>{c.submitted}</td>
                      <td className={`${td} ${num}`} style={{ color: c.hired ? "var(--cpm-green)" : undefined }}>
                        {c.hired}
                      </td>
                      <td className={`${td} ${num}`} style={{ color: c.dq ? "var(--cpm-red)" : undefined }}>
                        {c.dq}
                      </td>
                      <td className={`${td} ${num}`}>{c.hold}</td>
                      <td className={`${td} ${num} text-[var(--cpm-text-dim)]`}>{c.submitted - c.hired - c.dq - c.hold}</td>
                      <td className={`${td} ${num}`}>{pct(rate(c.hired, c.submitted), 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-4 py-4 text-[12.5px] text-[var(--cpm-text-faint)]">
                {!signedIn ? "Sign in to see the team's Driver Pipeline." : loadingEmails ? "Loading the emails…" : "No submission emails this month."}
              </p>
            )}
          </Section>
        </>
      )}
    </section>
  );
}
