"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Download, Percent, RefreshCw, Send, Trophy, Users } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { usePipeline } from "@/lib/hooks/usePipeline";
import { EMPTY_TRACKER, shiftMonth, toMondayWeeks, type TrackerData } from "@/lib/tracker";
import { buildMonthReport, countBy, exportMonthReport, pct, rate, type DqResubmit, type SubmitterMonth } from "@/lib/monthly-report";
import { todayDay } from "@/lib/pipeline";
import { StatCard } from "@/components/shared/StatCard";
import type { RecruiterTeam } from "@/lib/carriers/types";

const TEAM_LABEL: Record<RecruiterTeam, string> = { uzbek: "Uzbek", philippines: "Philippines" };

// the month and day in US Central time, like the pipeline emails
const thisMonth = () => todayDay().slice(0, 7);
const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const daysSince = (iso: string) => Math.max(0, Math.round((Date.parse(`${todayDay()}T12:00:00`) - Date.parse(`${iso}T12:00:00`)) / 864e5));
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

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

// Each recruiter's submissions this month split by carrier; click a row for the drivers.
function SubmittersTable({ rows }: { rows: SubmitterMonth[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={th}>Recruiter</th>
          <th className={`${th} ${num}`}>Subs</th>
          <th className={th}>Carriers</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <Fragment key={s.name}>
            <tr className="border-t border-[var(--cpm-border)] cursor-pointer hover:bg-[var(--cpm-panel-alt)]" onClick={() => setOpen(open === s.name ? null : s.name)}>
              <td className={`${td} font-semibold`}>
                <span className="inline-flex items-center gap-1">
                  <ChevronDown size={13} className={`transition-transform text-[var(--cpm-text-faint)] ${open === s.name ? "" : "-rotate-90"}`} />
                  {s.name}
                </span>
              </td>
              <td className={`${td} ${num} font-semibold`}>{s.total}</td>
              <td className={`${td} !whitespace-normal`}>
                <div className="flex flex-wrap gap-1">
                  {s.carriers.map((c) => (
                    <span key={c.carrier} className="rounded-full border border-[var(--cpm-border)] bg-[var(--cpm-panel-alt)] px-2 py-0.5 text-[11.5px]">
                      {c.carrier} <b className="tabular-nums">{c.n}</b>
                    </span>
                  ))}
                </div>
              </td>
            </tr>
            {open === s.name && (
              <tr className="bg-[var(--cpm-panel-alt)]">
                <td colSpan={3} className="px-3 py-2">
                  <div className="grid gap-x-6 gap-y-0.5 text-[12px] [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
                    {s.drivers.map((d, i) => (
                      <div key={i} className="flex gap-2 min-w-0">
                        <span className="w-[46px] shrink-0 text-[var(--cpm-text-faint)]">{shortDay(d.day)}</span>
                        <span className="truncate font-semibold text-[var(--cpm-text)]">{d.name}</span>
                        <span className="ml-auto truncate text-[var(--cpm-text-dim)]">{d.carrier}</span>
                      </div>
                    ))}
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

// Drivers DQ'd this month: sent to another carrier yet, or is the lead sitting there?
function DqTable({ rows }: { rows: DqResubmit[] }) {
  const [onlyOpen, setOnlyOpen] = useState(false);
  const shown = onlyOpen ? rows.filter((x) => !x.next) : rows;
  const waiting = rows.filter((x) => !x.next).length;
  return (
    <>
      <div className="px-4 py-2 flex items-center gap-3 flex-wrap border-b border-[var(--cpm-border)] text-[12.5px]">
        <span>
          <b style={{ color: "var(--cpm-green)" }}>{rows.length - waiting}</b> of <b>{rows.length}</b> sent to another carrier
        </span>
        {waiting > 0 && (
          <span style={{ color: "var(--cpm-red)" }}>
            <b>{waiting}</b> not sent anywhere yet
          </span>
        )}
        <label className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-[var(--cpm-text-dim)] cursor-pointer">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Only not sent yet
        </label>
      </div>
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Driver</th>
            <th className={th}>Recruiter</th>
            <th className={th}>DQ&apos;d by</th>
            <th className={th}>DQ&apos;d</th>
            <th className={th}>Why</th>
            <th className={th}>Sent to next</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((x) => {
            const days = daysSince(x.dqDay);
            return (
              <tr key={x.key} className="border-t border-[var(--cpm-border)]">
                <td className={`${td} font-semibold`}>{x.driver}</td>
                <td className={`${td} text-[var(--cpm-text-dim)]`}>{x.recruiter}</td>
                <td className={td}>{x.carrier}</td>
                <td className={`${td} text-[var(--cpm-text-dim)]`}>{shortDay(x.dqDay)}</td>
                <td className={`${td} max-w-[320px] truncate text-[var(--cpm-text-dim)]`} title={x.reason}>
                  {x.reason}
                </td>
                <td className={td}>
                  {x.next ? (
                    <span>
                      <b style={{ color: "var(--cpm-green)" }}>{x.next.carrier}</b>
                      <span className="text-[var(--cpm-text-dim)]">
                        {" "}
                        · {shortDay(x.next.day)}
                        {x.next.recruiter !== x.recruiter ? ` · by ${x.next.recruiter}` : ""}
                        {x.next.hired ? " · hired" : x.next.dq ? " · DQ'd again" : ""}
                      </span>
                    </span>
                  ) : (
                    <span style={{ color: "var(--cpm-red)" }}>
                      <b>Not sent yet</b> · {days} day{days === 1 ? "" : "s"}
                      {x.sameCarrierAgain ? " · only to the same carrier again" : ""}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          {!shown.length && (
            <tr>
              <td colSpan={6} className="px-4 py-4 text-[12.5px] text-[var(--cpm-text-faint)]">
                Every DQ&apos;d driver has been sent to another carrier.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

// The month's report, filled in from the Daily Tracker and Driver Pipeline,
// compared with the month before.
export function AutoMonthlyReport() {
  const { getRecruiterTeam } = useCarrierMap();
  const [data] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const { pipeline, loadingEmails, inbox } = usePipeline();
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" || cloud.status === "error";
  const [ym, setYm] = useState(thisMonth);
  // a page left open overnight moves on to the new month by itself
  const [current, setCurrent] = useState(thisMonth);
  useEffect(() => {
    const t = setInterval(() => {
      const now = thisMonth();
      if (now === current) return;
      setYm((m) => (m === current ? now : m));
      setCurrent(now);
    }, 60e3);
    return () => clearInterval(t);
  }, [current]);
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
        {ym === current && signedIn && (
          <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--cpm-text-faint)]" title="This month updates by itself as the emails and the Daily Tracker change">
            <RefreshCw size={11} /> live{inbox.updatedAt ? ` · emails checked ${when(inbox.updatedAt)}` : ""}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, -1))} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <span className="text-[13px] font-semibold text-[var(--cpm-text)] w-[130px] text-center">{r.label}</span>
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, 1))} disabled={ym >= current} aria-label="Next month">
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

          <Section title="Who submits to which carrier" right="Click a recruiter to see their drivers">
            {r.submitters.length ? (
              <SubmittersTable rows={r.submitters} />
            ) : (
              <p className="px-4 py-4 text-[12.5px] text-[var(--cpm-text-faint)]">{loadingEmails ? "Loading the emails…" : "No submission emails this month."}</p>
            )}
          </Section>

          <Section title="DQ'd drivers: sent to another carrier?" right="Send a DQ'd driver to another carrier instead of spending a new lead">
            {r.dq.length ? (
              <DqTable rows={r.dq} />
            ) : (
              <p className="px-4 py-4 text-[12.5px] text-[var(--cpm-text-faint)]">{loadingEmails ? "Loading the emails…" : "No drivers DQ'd this month."}</p>
            )}
          </Section>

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
