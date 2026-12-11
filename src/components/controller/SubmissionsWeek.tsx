"use client";

// One week of submissions per recruiter (Monday to Sunday, the same numbers as
// the Daily Tracker), ranked by the week's total.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { submissionsByDay, todayDay, type Pipeline } from "@/lib/pipeline";
import { usHoliday, withEmailSubs, type TrackerData, type TrackerRow } from "@/lib/tracker";

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...o });

export function SubmissionsWeek({ names, tracker, pipeline, signedIn }: { names: string[]; tracker: TrackerData; pipeline: Pipeline; signedIn: boolean }) {
  const today = todayDay();
  const [monday, setMonday] = useState(() => mondayOf(today));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday]);

  // each month the week touches, with the email submissions filled in
  const monthRows = useMemo(() => {
    const out: Record<string, Record<string, TrackerRow>> = {};
    for (const ym of new Set(days.map((d) => d.slice(0, 7)))) out[ym] = withEmailSubs(tracker.months[ym] || {}, submissionsByDay(pipeline, ym));
    return out;
  }, [days, tracker, pipeline]);
  const subsOn = (name: string, day: string) => monthRows[day.slice(0, 7)]?.[name]?.sub?.[Number(day.slice(8))] ?? 0;

  const rows = names
    .map((name) => {
      const byDay = days.map((d) => subsOn(name, d));
      return { name, byDay, total: byDay.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const dayTotals = days.map((_, i) => rows.reduce((n, r) => n + r.byDay[i], 0));
  const weekTotal = dayTotals.reduce((a, b) => a + b, 0);

  const th = "px-2 py-2 font-semibold text-center";
  const offDay = (day: string, i: number) => i === 6 || !!usHoliday(day.slice(0, 7), Number(day.slice(8)));

  return (
    <div className="rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
      <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b border-[var(--cpm-border)]">
        <button type="button" className="iconBtn" onClick={() => setMonday(addDays(monday, -7))} aria-label="Week before">
          <ChevronLeft size={16} />
        </button>
        <span className="text-[14px] font-bold text-[var(--cpm-text)] text-center min-w-[170px]">
          {fmt(days[0], { month: "short", day: "numeric" })} – {fmt(days[6], { month: "short", day: "numeric", year: "numeric" })}
        </span>
        <button type="button" className="iconBtn" onClick={() => setMonday(addDays(monday, 7))} disabled={monday >= mondayOf(today)} aria-label="Next week">
          <ChevronRight size={16} />
        </button>
        {monday !== mondayOf(today) && (
          <button type="button" className="text-[12px] font-semibold text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)]" onClick={() => setMonday(mondayOf(today))}>
            This week
          </button>
        )}
        <span className="ml-auto text-[12.5px] text-[var(--cpm-text-dim)]">
          Team total <b className="text-[var(--cpm-text)] tabular-nums">{weekTotal}</b>
        </span>
      </div>
      {!signedIn ? (
        <div className="px-4 py-8 text-center text-[12.5px] text-[var(--cpm-text-faint)]">Sign in to see the team&apos;s numbers.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px] border-collapse">
            <thead>
              <tr className="text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)]">
                <th className={`${th} w-10`}>#</th>
                <th className="px-3 py-2 font-semibold text-left">Recruiter</th>
                {days.map((d, i) => (
                  <th
                    key={d}
                    className={`${th} ${d === today ? "bg-[var(--cpm-red-soft)] text-[var(--cpm-text)]" : offDay(d, i) ? "opacity-60" : ""}`}
                    title={usHoliday(d.slice(0, 7), Number(d.slice(8))) ?? undefined}
                  >
                    <div>{fmt(d, { weekday: "short" })}</div>
                    <div className="normal-case tracking-normal text-[11.5px] text-[var(--cpm-text-dim)]">{fmt(d, { day: "numeric", month: "short" })}</div>
                  </th>
                ))}
                <th className={`${th} text-[#ea8a0c]`}>Submissions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name} className="border-t border-[var(--cpm-border)]">
                  <td className="px-2 py-2 text-center tabular-nums text-[var(--cpm-text-faint)]">{i + 1}</td>
                  <td className="px-3 py-2 font-semibold text-[var(--cpm-text)] whitespace-nowrap">{r.name}</td>
                  {r.byDay.map((n, j) => (
                    <td key={days[j]} className={`px-2 py-2 text-center tabular-nums ${days[j] === today ? "bg-[var(--cpm-red-soft)]" : ""} ${n ? "text-[#60a5fa] font-semibold" : ""}`}>
                      {n || ""}
                    </td>
                  ))}
                  <td className="px-2 py-2 text-center tabular-nums font-bold text-[var(--cpm-text)] bg-[rgba(234,138,12,0.12)]">{r.total}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                <td />
                <td className="px-3 py-2 text-[var(--cpm-text-dim)]">Total</td>
                {dayTotals.map((n, j) => (
                  <td key={days[j]} className="px-2 py-2 text-center tabular-nums text-[var(--cpm-text)]">
                    {n || ""}
                  </td>
                ))}
                <td className="px-2 py-2 text-center tabular-nums text-[var(--cpm-text)] bg-[rgba(234,138,12,0.12)]">{weekTotal}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
