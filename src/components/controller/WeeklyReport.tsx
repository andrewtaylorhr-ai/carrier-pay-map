"use client";

// Submissions per recruiter, week by week (Monday to Sunday, the same numbers
// as the Daily Tracker). Click a number to see those drivers and where each
// of them stands now (in a pop-up). Rows can be sorted by a column, dragged into your own
// order and given a color; the order and colors are kept with Performance.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, GripVertical, X } from "lucide-react";
import { allNotes, dayOf, noteOutcome, submissionsByDay, todayDay, type Pipeline, type PipelineDriver } from "@/lib/pipeline";
import { withEmailSubs, type TrackerData, type TrackerRow } from "@/lib/tracker";
import { useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { StatusPill, driverStatus, when } from "@/components/pipeline/PipelineApp";

const WEEKS = 6;
// the colors a recruiter's row can be marked with
const ROW_COLORS = ["#22c55e", "#3b82f6", "#a855f7", "#eab308", "#f97316", "#ef4444"];

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const fmt = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

// what was clicked: one recruiter's week, or all their weeks shown
interface Pick {
  name: string;
  from: string; // first day
  to: string; // last day
  count: number; // the number in the table
}

// "total" / "name" / "mine" (the dragged order) / "w0".."w5" (one week, most first)
type Sort = string;

export interface WeeklyLook {
  order: string[]; // recruiters in the order they were dragged into
  colors: Record<string, string>; // recruiter -> row color
}

export function WeeklyReport({
  names,
  tracker,
  pipeline,
  signedIn,
  look,
  setLook,
}: {
  names: string[];
  tracker: TrackerData;
  pipeline: Pipeline;
  signedIn: boolean;
  look: WeeklyLook;
  setLook: (fn: (l: WeeklyLook) => WeeklyLook) => void;
}) {
  const today = todayDay();
  const [lastMonday, setLastMonday] = useState(() => mondayOf(today));
  const [pick, setPick] = useState<Pick | null>(null);
  const [sort, setSort] = useLocalStorageState<Sort>("cpm_weeklySort", "total");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [painting, setPainting] = useState<string | null>(null); // whose color menu is open
  const weeks = useMemo(() => Array.from({ length: WEEKS }, (_, i) => addDays(lastMonday, (i - WEEKS + 1) * 7)), [lastMonday]);
  const days = useMemo(() => Array.from({ length: WEEKS * 7 }, (_, i) => addDays(weeks[0], i)), [weeks]);

  // each month the weeks touch, with the email submissions filled in
  const monthRows = useMemo(() => {
    const out: Record<string, Record<string, TrackerRow>> = {};
    for (const ym of new Set(days.map((d) => d.slice(0, 7)))) out[ym] = withEmailSubs(tracker.months[ym] || {}, submissionsByDay(pipeline, ym));
    return out;
  }, [days, tracker, pipeline]);
  const subsOn = (name: string, day: string) => (day > today ? 0 : monthRows[day.slice(0, 7)]?.[name]?.sub?.[Number(day.slice(8))] ?? 0);

  // the dragged order; anyone not in it yet goes after, by total
  const place = (n: string) => {
    const i = look.order.indexOf(n);
    return i < 0 ? Infinity : i;
  };
  const rows = names
    .map((name) => {
      const byWeek = weeks.map((w) => Array.from({ length: 7 }, (_, i) => subsOn(name, addDays(w, i))).reduce((a, b) => a + b, 0));
      return { name, byWeek, total: byWeek.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "mine") return place(a.name) - place(b.name) || b.total - a.total || a.name.localeCompare(b.name);
      if (sort.startsWith("w")) {
        const j = Number(sort.slice(1));
        return b.byWeek[j] - a.byWeek[j] || b.total - a.total || a.name.localeCompare(b.name);
      }
      return b.total - a.total || a.name.localeCompare(b.name);
    });
  const weekTotals = weeks.map((_, i) => rows.reduce((n, r) => n + r.byWeek[i], 0));
  const total = weekTotals.reduce((a, b) => a + b, 0);

  // drop `name` where `target` is: the table as it is now becomes your order
  const drop = (name: string, target: string) => {
    if (name === target) return;
    const from = rows.findIndex((r) => r.name === name);
    const to = rows.findIndex((r) => r.name === target);
    const list = rows.map((r) => r.name).filter((n) => n !== name);
    list.splice(list.indexOf(target) + (from < to ? 1 : 0), 0, name);
    setLook((l) => ({ ...l, order: list }));
    setSort("mine");
  };
  const paint = (name: string, color: string | null) => {
    setLook((l) => {
      const colors = { ...l.colors };
      if (color) colors[name] = color;
      else delete colors[name];
      return { ...l, colors };
    });
    setPainting(null);
  };

  const cell = "px-3 py-2 text-center tabular-nums";
  const sortTh = (key: Sort, label: React.ReactNode, cls: string) => (
    <th key={key} className={`${cls} cursor-pointer select-none hover:text-[var(--cpm-text)] ${sort === key ? "text-[var(--cpm-text)]" : ""}`} onClick={() => setSort(key)} title="Sort by this">
      <span className="inline-flex items-center gap-0.5">
        {label}
        {sort === key && <ChevronDown size={11} />}
      </span>
    </th>
  );
  const isPick = (p: Pick) => !!pick && pick.name === p.name && pick.from === p.from && pick.to === p.to;
  const numBtn = (n: string | number, p: Pick, cls = "") => (
    <button
      type="button"
      className={`min-w-[34px] px-1.5 py-0.5 rounded-md hover:bg-[var(--cpm-panel-alt)] hover:underline ${cls} ${isPick(p) ? "ring-1 ring-[var(--cpm-accent)] bg-[var(--cpm-panel-alt)]" : ""}`}
      onClick={() => setPick(isPick(p) ? null : p)}
      title="See these submissions"
    >
      {n}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
        <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b border-[var(--cpm-border)]">
          <button type="button" className="iconBtn" onClick={() => setLastMonday(addDays(lastMonday, -7))} aria-label="Week before">
            <ChevronLeft size={16} />
          </button>
          <span className="text-[14px] font-bold text-[var(--cpm-text)] text-center min-w-[190px]">
            {fmt(weeks[0])} – {fmt(addDays(lastMonday, 6))}
          </span>
          <button type="button" className="iconBtn" onClick={() => setLastMonday(addDays(lastMonday, 7))} disabled={lastMonday >= mondayOf(today)} aria-label="Next week">
            <ChevronRight size={16} />
          </button>
          {lastMonday !== mondayOf(today) && (
            <button type="button" className="text-[12px] font-semibold text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)]" onClick={() => setLastMonday(mondayOf(today))}>
              This week
            </button>
          )}
          <span className="text-[12px] text-[var(--cpm-text-faint)]">Click a number to see those drivers · drag a row to move it · click the dot to color it</span>
          <div className="ml-auto flex items-center gap-3">
            <div className="segTabs">
              <button
                type="button"
                className={sort === "mine" ? "active" : undefined}
                onClick={() => setSort("mine")}
                disabled={!look.order.length}
                title={look.order.length ? "Your order" : "Drag a row to make your own order"}
              >
                My order
              </button>
              <button type="button" className={sort === "total" ? "active" : undefined} onClick={() => setSort("total")}>
                By total
              </button>
            </div>
            <span className="text-[12.5px] text-[var(--cpm-text-dim)]">
              Team total <b className="text-[var(--cpm-text)] tabular-nums">{total}</b>
            </span>
          </div>
        </div>
        {!signedIn ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--cpm-text-faint)]">Sign in to see the team&apos;s numbers.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px] border-collapse">
              <thead>
                <tr className="text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)]">
                  <th className="px-2 py-2 font-semibold text-center w-14">#</th>
                  {sortTh("name", "Recruiter", "px-3 py-2 font-semibold text-left")}
                  {weeks.map((w, j) =>
                    sortTh(
                      `w${j}`,
                      <span className="flex flex-col items-center">
                        <span className="normal-case tracking-normal text-[13px]">{md(w)}</span>
                        <span className="text-[9.5px]">{w === mondayOf(today) ? "this week" : "week of"}</span>
                      </span>,
                      `px-3 py-2 font-semibold text-center ${w === mondayOf(today) ? "text-[var(--cpm-text)]" : ""}`
                    )
                  )}
                  {sortTh("total", "Total", "px-3 py-2 font-semibold text-center text-[#ea8a0c]")}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const color = look.colors[r.name];
                  return (
                    <tr
                      key={r.name}
                      draggable
                      onDragStart={(e) => {
                        setDragging(r.name);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (over !== r.name) setOver(r.name);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragging) drop(dragging, r.name);
                        setDragging(null);
                        setOver(null);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      className={`border-t ${over === r.name && dragging && dragging !== r.name ? "border-t-2 border-[var(--cpm-accent)]" : "border-[var(--cpm-border)]"} ${dragging === r.name ? "opacity-40" : ""}`}
                      style={color ? { background: `${color}26`, boxShadow: `inset 4px 0 0 ${color}` } : undefined}
                    >
                      <td className="px-2 py-2 text-center tabular-nums text-[var(--cpm-text-faint)] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 cursor-grab active:cursor-grabbing" title="Drag to move">
                          <GripVertical size={13} className="opacity-50" />
                          {i + 1}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-semibold text-[var(--cpm-text)] whitespace-nowrap">
                        <span className="relative inline-flex items-center gap-2">
                          <button
                            type="button"
                            className="w-3.5 h-3.5 rounded-full border border-[var(--cpm-border-strong)] shrink-0"
                            style={{ background: color ?? "transparent" }}
                            onClick={() => setPainting(painting === r.name ? null : r.name)}
                            title="Color this row"
                            aria-label={`Color ${r.name}'s row`}
                          />
                          {r.name}
                          {painting === r.name && (
                            <span className="absolute left-0 top-full mt-1 z-20 flex items-center gap-1.5 p-1.5 rounded-lg border border-[var(--cpm-border-strong)] bg-[var(--cpm-panel)] shadow-lg">
                              {ROW_COLORS.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  className={`w-5 h-5 rounded-full ${color === c ? "ring-2 ring-white" : ""}`}
                                  style={{ background: c }}
                                  onClick={() => paint(r.name, c)}
                                  aria-label="Pick this color"
                                />
                              ))}
                              <button type="button" className="iconBtn" onClick={() => paint(r.name, null)} title="No color" aria-label="No color">
                                <X size={13} />
                              </button>
                            </span>
                          )}
                        </span>
                      </td>
                      {r.byWeek.map((n, j) => {
                        const prev = j ? r.byWeek[j - 1] : null;
                        // up on the week before: green; down: red
                        const trend = !n || !prev ? "text-[var(--cpm-text)]" : n > prev ? "text-[#4ade80]" : n < prev ? "text-[#ff8a8d]" : "text-[var(--cpm-text)]";
                        return (
                          <td key={weeks[j]} className={cell}>
                            {n ? numBtn(n, { name: r.name, from: weeks[j], to: addDays(weeks[j], 6), count: n }, `font-semibold ${trend}`) : <span className="text-[var(--cpm-text-faint)]">·</span>}
                          </td>
                        );
                      })}
                      <td className={`${cell} font-bold bg-[rgba(234,138,12,0.12)]`}>
                        {r.total ? numBtn(r.total, { name: r.name, from: weeks[0], to: addDays(lastMonday, 6), count: r.total }, "text-[var(--cpm-text)]") : <span className="text-[var(--cpm-text-faint)]">0</span>}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                  <td />
                  <td className="px-3 py-2 text-[var(--cpm-text-dim)]">Total</td>
                  {weekTotals.map((n, j) => (
                    <td key={weeks[j]} className={`${cell} text-[var(--cpm-text)]`}>
                      {n || ""}
                    </td>
                  ))}
                  <td className={`${cell} text-[var(--cpm-text)] bg-[rgba(234,138,12,0.12)]`}>{total}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pick && signedIn && <SubmissionsDetail pick={pick} pipeline={pipeline} onClose={() => setPick(null)} />}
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

  // Esc closes it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${pick.name}'s submissions`}
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-[1100px] max-h-[88vh] flex flex-col rounded-xl border border-[var(--cpm-border-strong)] bg-[var(--cpm-bg)] shadow-2xl"
    >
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
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full text-[13px] border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--cpm-bg)]">
              <tr className="text-[10.5px] uppercase tracking-wider text-[var(--cpm-text-faint)] text-left">
                <th className="px-4 py-2 font-semibold">Driver</th>
                <th className="px-3 py-2 font-semibold">Carrier</th>
                <th className="px-3 py-2 font-semibold">Submitted</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Latest note · click a driver for the whole conversation</th>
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
    </div>,
    document.body
  );
}

function DriverRow({ d }: { d: PipelineDriver }) {
  const [open, setOpen] = useState(false);
  const notes = allNotes(d);
  const last = notes.at(-1);
  return (
    <>
      <tr className={`border-t border-[var(--cpm-border)] align-top cursor-pointer hover:bg-[var(--cpm-panel-alt)] ${open ? "bg-[var(--cpm-panel-alt)]" : ""}`} onClick={() => setOpen(!open)} title={open ? "Hide the conversation" : "Open the whole conversation"}>
        <td className="px-4 py-2 font-semibold text-[var(--cpm-text)] whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <ChevronDown size={13} className={`text-[var(--cpm-text-faint)] transition-transform ${open ? "" : "-rotate-90"}`} />
            {d.name}
          </span>
        </td>
        <td className="px-3 py-2 text-[var(--cpm-text-dim)] whitespace-nowrap">{d.carrier}</td>
        <td className="px-3 py-2 text-[var(--cpm-text-dim)] whitespace-nowrap">{when(d.at)}</td>
        <td className="px-3 py-2">
          <StatusPill d={d} />
        </td>
        <td className="px-3 py-2 text-[12px] text-[var(--cpm-text-dim)] min-w-[260px]">
          {last ? (
            <>
              <span className="text-[var(--cpm-text-faint)]">{when(last.at)} · </span>
              {last.text}
              {notes.length > 1 && <span className="text-[var(--cpm-text-faint)]"> · {notes.length} updates</span>}
            </>
          ) : (
            <span className="text-[var(--cpm-text-faint)]">No reply yet</span>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-[var(--cpm-panel-alt)]">
          <td />
          <td colSpan={4} className="px-3 pb-3 pt-1 text-[12.5px] text-[var(--cpm-text-dim)]">
            <ol className="flex flex-col gap-1.5 border-l border-[var(--cpm-border-strong)] pl-3">
              <li>
                <span className="text-[var(--cpm-text-faint)]">{when(d.at)} · </span>
                <b className="font-semibold text-[#f5b84a]">Submitted · </b>
                <span className="text-[var(--cpm-text)]">{d.message || "—"}</span>
              </li>
              {notes.map((n) => {
                const said = noteOutcome(n.text);
                return (
                  <li key={n.id} className="relative">
                    <span className="absolute -left-[16.5px] top-[5px] w-2 h-2 rounded-full" style={{ background: said?.color ?? "var(--cpm-text-faint)" }} />
                    <span className="text-[var(--cpm-text-faint)]">{when(n.at)} · </span>
                    {said && (
                      <b className="font-semibold" style={{ color: said.color }}>
                        {said.label} ·{" "}
                      </b>
                    )}
                    <span className="text-[var(--cpm-text)]">{n.text}</span>
                  </li>
                );
              })}
              {!notes.length && <li className="text-[var(--cpm-text-faint)]">No reply from the carrier yet</li>}
            </ol>
          </td>
        </tr>
      )}
    </>
  );
}
