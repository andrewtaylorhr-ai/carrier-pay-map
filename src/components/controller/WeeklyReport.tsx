"use client";

// Submissions per recruiter, week by week (Monday to Sunday, the same numbers
// as the Daily Tracker). Click a number to see those drivers and where each
// of them stands now.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  allNotes,
  dayOf,
  submissionsByDay,
  todayDay,
  type Pipeline,
  type PipelineDriver,
} from "@/lib/pipeline";
import {
  withEmailSubs,
  type TrackerData,
  type TrackerRow,
} from "@/lib/tracker";
import {
  StatusPill,
  driverStatus,
  when,
} from "@/components/pipeline/PipelineApp";

const WEEKS = 6;

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (day: string) =>
  addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
const md = (day: string) =>
  `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const fmt = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });

// what was clicked: one recruiter's week, or all their weeks shown
interface Pick {
  name: string;
  from: string; // first day
  to: string; // last day
  count: number; // the number in the table
}

export function WeeklyReport({
  names,
  tracker,
  pipeline,
  signedIn,
}: {
  names: string[];
  tracker: TrackerData;
  pipeline: Pipeline;
  signedIn: boolean;
}) {
  const today = todayDay();
  const [lastMonday, setLastMonday] = useState(() => mondayOf(today));
  const [pick, setPick] = useState<Pick | null>(null);
  const weeks = useMemo(
    () =>
      Array.from({ length: WEEKS }, (_, i) =>
        addDays(lastMonday, (i - WEEKS + 1) * 7),
      ),
    [lastMonday],
  );
  const days = useMemo(
    () => Array.from({ length: WEEKS * 7 }, (_, i) => addDays(weeks[0], i)),
    [weeks],
  );

  // each month the weeks touch, with the email submissions filled in
  const monthRows = useMemo(() => {
    const out: Record<string, Record<string, TrackerRow>> = {};
    for (const ym of new Set(days.map((d) => d.slice(0, 7))))
      out[ym] = withEmailSubs(
        tracker.months[ym] || {},
        submissionsByDay(pipeline, ym),
      );
    return out;
  }, [days, tracker, pipeline]);
  const subsOn = (name: string, day: string) =>
    day > today
      ? 0
      : (monthRows[day.slice(0, 7)]?.[name]?.sub?.[Number(day.slice(8))] ?? 0);

  const rows = names
    .map((name) => {
      const byWeek = weeks.map((w) =>
        Array.from({ length: 7 }, (_, i) => subsOn(name, addDays(w, i))).reduce(
          (a, b) => a + b,
          0,
        ),
      );
      return { name, byWeek, total: byWeek.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const weekTotals = weeks.map((_, i) =>
    rows.reduce((n, r) => n + r.byWeek[i], 0),
  );
  const total = weekTotals.reduce((a, b) => a + b, 0);

  const cell = "px-3 py-2 text-center tabular-nums";
  const numBtn = (n: string | number, p: Pick, cls = "") => (
    <button
      type="button"
      className={`min-w-[34px] px-1.5 py-0.5 rounded-md hover:bg-[var(--cpm-panel-alt)] hover:underline ${cls} ${pick && pick.name === p.name && pick.from === p.from && pick.to === p.to ? "ring-1 ring-[var(--cpm-accent)] bg-[var(--cpm-panel-alt)]" : ""}`}
      onClick={() =>
        setPick(
          pick &&
            pick.name === p.name &&
            pick.from === p.from &&
            pick.to === p.to
            ? null
            : p,
        )
      }
      title="See these submissions"
    >
      {n}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
        <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b border-[var(--cpm-border)]">
          <button
            type="button"
            className="iconBtn"
            onClick={() => setLastMonday(addDays(lastMonday, -7))}
            aria-label="Week before"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-[14px] font-bold text-[var(--cpm-text)] text-center min-w-[190px]">
            {fmt(weeks[0])} – {fmt(addDays(lastMonday, 6))}
          </span>
          <button
            type="button"
            className="iconBtn"
            onClick={() => setLastMonday(addDays(lastMonday, 7))}
            disabled={lastMonday >= mondayOf(today)}
            aria-label="Next week"
          >
            <ChevronRight size={16} />
          </button>
          {lastMonday !== mondayOf(today) && (
            <button
              type="button"
              className="text-[12px] font-semibold text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)]"
              onClick={() => setLastMonday(mondayOf(today))}
            >
              This week
            </button>
          )}
          <span className="text-[12px] text-[var(--cpm-text-faint)]">
            Click a number to see those drivers
          </span>
          <span className="ml-auto text-[12.5px] text-[var(--cpm-text-dim)]">
            Team total{" "}
            <b className="text-[var(--cpm-text)] tabular-nums">{total}</b>
          </span>
        </div>
        {!signedIn ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--cpm-text-faint)]">
            Sign in to see the team&apos;s numbers.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px] border-collapse">
              <thead>
                <tr className="text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)]">
                  <th className="px-2 py-2 font-semibold text-center w-10">
                    #
                  </th>
                  <th className="px-3 py-2 font-semibold text-left">
                    Recruiter
                  </th>
                  {weeks.map((w) => (
                    <th
                      key={w}
                      className={`px-3 py-2 font-semibold text-center ${w === mondayOf(today) ? "text-[var(--cpm-text)]" : ""}`}
                      title={`${fmt(w)} – ${fmt(addDays(w, 6))}`}
                    >
                      <div className="normal-case tracking-normal text-[13px]">
                        {md(w)}
                      </div>
                      <div className="text-[9.5px]">
                        {w === mondayOf(today) ? "this week" : "week of"}
                      </div>
                    </th>
                  ))}
                  <th className="px-3 py-2 font-semibold text-center text-[#ea8a0c]">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={r.name}
                    className="border-t border-[var(--cpm-border)]"
                  >
                    <td className="px-2 py-2 text-center tabular-nums text-[var(--cpm-text-faint)]">
                      {i + 1}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[var(--cpm-text)] whitespace-nowrap">
                      {r.name}
                    </td>
                    {r.byWeek.map((n, j) => {
                      const prev = j ? r.byWeek[j - 1] : null;
                      // up on the week before: green; down: red
                      const trend =
                        !n || prev === null || !prev
                          ? "text-[var(--cpm-text)]"
                          : n > prev
                            ? "text-[#4ade80]"
                            : n < prev
                              ? "text-[#ff8a8d]"
                              : "text-[var(--cpm-text)]";
                      return (
                        <td key={weeks[j]} className={cell}>
                          {n ? (
                            numBtn(
                              n,
                              {
                                name: r.name,
                                from: weeks[j],
                                to: addDays(weeks[j], 6),
                                count: n,
                              },
                              `font-semibold ${trend}`,
                            )
                          ) : (
                            <span className="text-[var(--cpm-text-faint)]">
                              ·
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td
                      className={`${cell} font-bold bg-[rgba(234,138,12,0.12)]`}
                    >
                      {r.total ? (
                        numBtn(
                          r.total,
                          {
                            name: r.name,
                            from: weeks[0],
                            to: addDays(lastMonday, 6),
                            count: r.total,
                          },
                          "text-[var(--cpm-text)]",
                        )
                      ) : (
                        <span className="text-[var(--cpm-text-faint)]">0</span>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                  <td />
                  <td className="px-3 py-2 text-[var(--cpm-text-dim)]">
                    Total
                  </td>
                  {weekTotals.map((n, j) => (
                    <td
                      key={weeks[j]}
                      className={`${cell} text-[var(--cpm-text)]`}
                    >
                      {n || ""}
                    </td>
                  ))}
                  <td
                    className={`${cell} text-[var(--cpm-text)] bg-[rgba(234,138,12,0.12)]`}
                  >
                    {total}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pick && signedIn && (
        <SubmissionsDetail
          pick={pick}
          pipeline={pipeline}
          onClose={() => setPick(null)}
        />
      )}
    </div>
  );
}

function SubmissionsDetail({
  pick,
  pipeline,
  onClose,
}: {
  pick: Pick;
  pipeline: Pipeline;
  onClose: () => void;
}) {
  const drivers = useMemo(
    () =>
      pipeline.drivers
        .filter(
          (d) =>
            d.recruiter === pick.name &&
            dayOf(d.at) >= pick.from &&
            dayOf(d.at) <= pick.to,
        )
        .sort((a, b) => a.at.localeCompare(b.at)),
    [pipeline, pick],
  );
  // how many ended up where, most first
  const tally = useMemo(() => {
    const m = new Map<string, { color: string; n: number }>();
    for (const d of drivers) {
      const s = driverStatus(d);
      m.set(s.text, { color: s.color, n: (m.get(s.text)?.n ?? 0) + 1 });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [drivers]);
  const typed = pick.count - drivers.length;

  return (
    <div className="rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
      <div className="flex items-start gap-3 px-4 py-3 border-b border-[var(--cpm-border)]">
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-bold text-[var(--cpm-text)]">
            {pick.name} · {pick.count} submission{pick.count === 1 ? "" : "s"}
          </div>
          <div className="text-[12px] text-[var(--cpm-text-faint)]">
            {fmt(pick.from)} – {fmt(pick.to)}
          </div>
          {tally.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {tally.map(([text, { color, n }]) => (
                <span
                  key={text}
                  className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full border"
                  style={{
                    color,
                    borderColor: color,
                    background: `${color}1f`,
                  }}
                >
                  {text} {n}
                </span>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          className="iconBtn"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={15} />
        </button>
      </div>
      {drivers.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)] text-left">
                <th className="px-4 py-2 font-semibold">Driver</th>
                <th className="px-3 py-2 font-semibold">Carrier</th>
                <th className="px-3 py-2 font-semibold">Submitted</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Latest note</th>
              </tr>
            </thead>
            <tbody>
              {drivers.map((d) => (
                <DriverRow key={d.key} d={d} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {typed > 0 && (
        <div className="px-4 py-3 text-[12px] text-[var(--cpm-text-faint)] border-t border-[var(--cpm-border)]">
          {typed} of these {typed === 1 ? "was" : "were"} typed in the Daily
          Tracker and {typed === 1 ? "has" : "have"} no submission email, so
          there&apos;s nothing to follow.
        </div>
      )}
    </div>
  );
}

function DriverRow({ d }: { d: PipelineDriver }) {
  const last = allNotes(d).at(-1);
  return (
    <tr className="border-t border-[var(--cpm-border)] align-top">
      <td className="px-4 py-2 font-semibold text-[var(--cpm-text)] whitespace-nowrap">
        {d.name}
      </td>
      <td className="px-3 py-2 text-[var(--cpm-text-dim)] whitespace-nowrap">
        {d.carrier}
      </td>
      <td className="px-3 py-2 text-[var(--cpm-text-dim)] whitespace-nowrap">
        {when(d.at)}
      </td>
      <td className="px-3 py-2">
        <StatusPill d={d} />
      </td>
      <td className="px-3 py-2 text-[12px] text-[var(--cpm-text-dim)] min-w-[260px]">
        {last ? (
          <>
            <span className="text-[var(--cpm-text-faint)]">
              {when(last.at)} ·{" "}
            </span>
            {last.text}
          </>
        ) : (
          <span className="text-[var(--cpm-text-faint)]">No reply yet</span>
        )}
      </td>
    </tr>
  );
}
