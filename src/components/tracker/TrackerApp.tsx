"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, Download, Palette, Send, StickyNote, X } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import { useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { usePipeline } from "@/lib/hooks/usePipeline";
import { submissionsByDay, submittedByDay } from "@/lib/pipeline";
import { NEW_RECRUITER_COLOR, todayISO } from "@/lib/trainees";
import {
  ATTENDANCE_CYCLE,
  ATTENDANCE_LABEL,
  EMPTY_TRACKER,
  appToHire,
  attendanceCounts,
  dayLabel,
  exportTrackerToExcel,
  dayOff,
  usHoliday,
  weekdayShort,
  monthLabel,
  monthWeeks,
  toMondayWeeks,
  HEAD_COLORS,
  type HeadColor,
  shiftMonth,
  totalHires,
  totalSubs,
  weekSubs,
  withEmailSubs,
  type Attendance,
  type HireNote,
  type SubNote,
  type Week,
  type TrackerData,
  type TrackerRow,
} from "@/lib/tracker";
import { HireNotesBox, noteMissing, notesTitle } from "./HireNotes";
import { SubNotesBox, subsTitle, type EmailSub } from "./SubNotes";
import { AttNoteBox, NEEDS_REASON } from "./AttNote";
import { SignInNote } from "@/components/SignInNote";

const DEFAULT_ROW_COLOR = "#475569";
const FORMER_ROW_COLOR = "#e5484d";
const PALETTE = ["#7c2d4f", "#a8577e", "#dc2626", "#ea8a0c", "#eab308", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#475569"];

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function TrackerApp() {
  const { recruiters, getRecruiterStatus, showFormer, setShowFormer, trainees, isNewRecruiter, updateTrainee } = useCarrierMap();
  const [data, setData] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const [ym, setYm] = useState(thisMonth);
  const [tab, setTab] = useState<"subs" | "att">("subs");
  // rows picked by clicking their # cell (shift = range, ctrl = add/remove one)
  const [picked, setPicked] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  // the Hire or Submission cell whose note box is open, and where to show it
  const [noteAt, setNoteAt] = useState<{ kind: "hire" | "sub"; name: string; week: number; day?: number; x: number; y: number; below: boolean } | null>(null);

  const weeks = useMemo(() => monthWeeks(ym), [ym]);
  const days = weeks.flatMap((w) => w.days);
  const { pipeline, loadingEmails } = usePipeline();
  // Submissions from the Driver Pipeline emails fill the day cells; a number
  // typed by hand stays when it's higher.
  const emailSubs = useMemo(() => submissionsByDay(pipeline, ym), [pipeline, ym]);
  const rows = useMemo(() => withEmailSubs(data.months[ym] || {}, emailSubs), [data.months, ym, emailSubs]);
  const emailDrivers = useMemo(() => submittedByDay(pipeline, ym), [pipeline, ym]);
  const dayEmail = (name: string, d: number): EmailSub[] => (emailDrivers[name]?.[d] ?? []).map((e) => ({ name: e.name, carrier: e.carrier, day: d }));
  const now = new Date();
  const today = ym === thisMonth() ? now.getDate() : null;

  // Active recruiters, plus (when "Show former" is on, shared with Team
  // Overview) anyone inactive who already has numbers this month.
  // In the order the user dragged them; anyone new goes to the bottom in roster order.
  // Former recruiters always sit below everyone active, shown in red.
  const isFormer = (r: string) => (getRecruiterStatus(r) === "inactive" ? 1 : 0);
  const isNew = (r: string) => !isFormer(r) && isNewRecruiter(r);
  const inQc = (r: string) => trainees[r]?.stage === "qc";
  // A new recruiter stops being "new" the first time a hire is entered for them.
  useEffect(() => {
    for (const [n, t] of Object.entries(trainees)) {
      if (t.stage !== "approved" || t.firstHireAt) continue;
      if (Object.values(data.months).some((m) => totalHires(m[n]) > 0)) updateTrainee(n, { firstHireAt: todayISO() });
    }
  }, [trainees, data.months, updateTrainee]);
  const pos = (r: string) => {
    const i = data.rowOrder?.indexOf(r) ?? -1;
    return i < 0 ? Infinity : i;
  };
  const ordered = recruiters
    .filter((r) => getRecruiterStatus(r) === "active" || (showFormer && rows[r]))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => isFormer(a.r) - isFormer(b.r) || pos(a.r) - pos(b.r) || a.i - b.i)
    .map((x) => x.r);
  // People still in training (not on the recruiter list yet) get attendance
  // rows too, below the recruiters, in the order they were dragged (by name
  // until then). In quality control they're on the recruiter list.
  const traineeRows = Object.entries(trainees)
    .filter(([n, t]) => (t.stage === "training" || t.stage === "qc") && !recruiters.includes(n))
    .map(([n]) => n)
    .sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
  const attNames = [...ordered, ...traineeRows];
  const formerWithData = recruiters.filter((r) => getRecruiterStatus(r) === "inactive" && rows[r]).length;
  const [dragging, setDragging] = useState<string[] | null>(null);
  const [dropAt, setDropAt] = useState<{ name: string; after: boolean } | null>(null);
  const rowColor = (r: string) =>
    isFormer(r) ? FORMER_ROW_COLOR : isNew(r) || traineeRows.includes(r) ? NEW_RECRUITER_COLOR : data.rowColors?.[r] ?? DEFAULT_ROW_COLOR;
  // numbering starts again at 1 wherever the row color changes (one block per team color)
  const blockNo = ordered.reduce<number[]>((acc, r, i) => {
    acc.push(i > 0 && rowColor(r) === rowColor(ordered[i - 1]) ? acc[i - 1] + 1 : 1);
    return acc;
  }, []);

  // Sundays and US holidays are marked on their date only; today stands out on top.
  const dayClass = (d: number) => [dayOff(ym, d) ? "off" : "", d === today ? "today" : ""].filter(Boolean).join(" ") || undefined;
  const dayHead = (d: number) => {
    const holiday = usHoliday(ym, d);
    return (
      <>
        <span className="wkTag">{weekdayShort(ym, d)}</span>
        {dayLabel(ym, d)}
        {holiday && <span className="offTag">{holiday}</span>}
      </>
    );
  };

  // which week or month a total column counts, above its name
  const perTag = (text: string) => <span className="wkTag per">{text}</span>;
  const weekSpan = (w: Week) => `Week ${w.idx + 1}: ${dayLabel(ym, w.days[0])} – ${dayLabel(ym, w.days.at(-1)!)}`;

  const updateRow = (name: string, fn: (r: TrackerRow) => TrackerRow) =>
    setData((d) => {
      const month = d.months[ym] || {};
      return { ...d, months: { ...d.months, [ym]: { ...month, [name]: fn(month[name] || {}) } } };
    });
  const setIn = (name: string, field: "sub" | "hire", key: number, v: number | null) =>
    updateRow(name, (r) => {
      const next = { ...(r[field] || {}) };
      if (v == null) delete next[key];
      else next[key] = v;
      return { ...r, [field]: next };
    });
  // A week's hire notes, plus blank lines for hires typed as a number without names.
  const weekNotes = (r: TrackerRow | undefined, w: number): HireNote[] => {
    const notes = r?.hireNotes?.[w] ?? [];
    const count = r?.hire?.[w] ?? 0;
    const day = monthWeeks(ym)[w]?.days.at(-1) ?? 1;
    return [...notes, ...Array.from({ length: Math.max(0, count - notes.length) }, () => ({ driver: "", company: "", day }))];
  };
  const setNotes = (name: string, w: number, notes: HireNote[]) =>
    updateRow(name, (r) => {
      const hire = { ...(r.hire || {}) };
      const hireNotes = { ...(r.hireNotes || {}) };
      if (notes.length) {
        hire[w] = notes.length;
        hireNotes[w] = notes;
      } else {
        delete hire[w];
        delete hireNotes[w];
      }
      return { ...r, hire, hireNotes };
    });
  const setSubNotes = (name: string, w: number, notes: SubNote[]) =>
    updateRow(name, (r) => {
      const subNotes = { ...(r.subNotes || {}) };
      if (notes.length) subNotes[w] = notes;
      else delete subNotes[w];
      return { ...r, subNotes };
    });
  const openNotes = (name: string, w: number, cell: HTMLElement, kind: "hire" | "sub" = "hire", day?: number) => {
    const box = cell.getBoundingClientRect();
    const below = box.bottom + 260 < window.innerHeight;
    setNoteAt({ kind, name, week: w, day, x: Math.max(8, Math.min(box.left, window.innerWidth - 570)), y: below ? box.bottom + 4 : box.top - 4, below });
  };
  const usedCompanies = useMemo(
    () => [
      ...new Set(
        Object.values(data.months).flatMap((m) =>
          Object.values(m).flatMap((r) => Object.values(r.hireNotes || {}).flatMap((ns) => ns.map((n) => n.company.trim()).filter(Boolean)))
        )
      ),
    ],
    [data.months]
  );

  // a reason stays while the day is Late, Absent or Off
  const setAtt = (name: string, day: number, a: Attendance | undefined) =>
    updateRow(name, (r) => {
      const att = { ...(r.att || {}) };
      if (a) att[day] = a;
      else delete att[day];
      if (a && NEEDS_REASON.includes(a)) return { ...r, att };
      const attNotes = { ...(r.attNotes || {}) };
      delete attNotes[day];
      return { ...r, att, attNotes };
    });
  const setAttNote = (name: string, day: number, note: string) =>
    updateRow(name, (r) => {
      const attNotes = { ...(r.attNotes || {}) };
      if (note) attNotes[day] = note;
      else delete attNotes[day];
      return { ...r, attNotes };
    });
  const [attNoteAt, setAttNoteAt] = useState<{ name: string; day: number; x: number; y: number; below: boolean } | null>(null);
  const openAttNote = (name: string, day: number, cell: HTMLElement) => {
    const box = cell.getBoundingClientRect();
    const below = box.bottom + 140 < window.innerHeight;
    setAttNoteAt({ name, day, x: Math.max(8, Math.min(box.left, window.innerWidth - 350)), y: below ? box.bottom + 4 : box.top - 4, below });
  };

  // Enter / arrow keys move between cells like a spreadsheet.
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    const caretAtEnd = el.selectionStart === el.value.length;
    const caretAtStart = el.selectionStart === 0;
    let to: [number, number] | null = null;
    if (e.key === "Enter" || e.key === "ArrowDown") to = [r + (e.shiftKey && e.key === "Enter" ? -1 : 1), c];
    else if (e.key === "ArrowUp") to = [r - 1, c];
    else if (e.key === "ArrowRight" && caretAtEnd) to = [r, c + 1];
    else if (e.key === "ArrowLeft" && caretAtStart) to = [r, c - 1];
    if (!to) return;
    const next = tableRef.current?.querySelector<HTMLInputElement>(`input[data-r="${to[0]}"][data-c="${to[1]}"]`);
    if (next) {
      e.preventDefault();
      next.focus();
      next.select();
    }
  };

  const num = (name: string, value: number | undefined, set: (v: number | null) => void, r: number, c: number, cls = "") => (
    <input
      className={`tCell ${cls}`}
      inputMode="numeric"
      data-r={r}
      data-c={c}
      value={value ? String(value) : ""}
      onKeyDown={onKey}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9]/g, "");
        set(t === "" ? null : Number(t));
      }}
      aria-label={name}
    />
  );

  // column totals
  const colSum = (fn: (r: TrackerRow | undefined) => number) => ordered.reduce((n, name) => n + fn(rows[name]), 0);
  const grandSubs = colSum(totalSubs);
  const grandHires = colSum(totalHires);
  // TOTAL row: every driver behind the days' totals, grouped by recruiter
  const totalGroups = (ds: number[]) =>
    ordered.flatMap((name) => {
      const r = rows[name];
      const email = ds.flatMap((d) => dayEmail(name, d));
      const typed = (r?.subNotes ? Object.values(r.subNotes).flat() : []).filter((n) => ds.includes(n.day));
      const total = ds.reduce((n, d) => n + (r?.sub?.[d] ?? 0), 0);
      const listed = email.length + typed.length;
      if (!total && !listed) return [];
      const drivers = [
        ...email.map((e) => ({ driver: e.name || "(no name)", carrier: e.carrier || "—", day: e.day })),
        ...typed.map((n) => ({ driver: n.driver.trim() || "(no name)", carrier: n.company.trim() || "—", day: n.day })),
      ].sort((a, b) => a.day - b.day);
      return [{ name, count: Math.max(total, listed), drivers, unnamed: Math.max(0, total - listed) }];
    });
  const totalTitle = (ds: number[]) =>
    totalGroups(ds)
      .map((g) => `${g.name} (${g.count})${g.drivers.map((x) => `\n  ${x.driver} · ${x.carrier} · ${dayLabel(ym, x.day)}`).join("")}${g.unnamed ? `\n  ${g.unnamed} without a name` : ""}`)
      .join("\n") || undefined;
  const [totalPick, setTotalPick] = useState<{ days: number[]; label: string } | null>(null);
  const pickTotal = (days: number[], label: string) => setTotalPick((p) => (p?.label === label ? null : { days, label }));
  const totalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (totalPick) totalRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [totalPick]);

  const pick = (name: string, e: MouseEvent) => {
    if (e.shiftKey && anchor.current && ordered.includes(anchor.current)) {
      const [a, b] = [ordered.indexOf(anchor.current), ordered.indexOf(name)].sort((x, y) => x - y);
      setPicked(ordered.slice(a, b + 1));
      return;
    }
    anchor.current = name;
    if (e.ctrlKey || e.metaKey) setPicked((cur) => (cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name]));
    else setPicked((cur) => (cur.length === 1 && cur[0] === name ? [] : [name]));
  };
  const [headOpen, setHeadOpen] = useState(false);
  const headColor = (k: HeadColor) => data.headColors?.[k] ?? HEAD_COLORS.find((h) => h.key === k)!.color;
  const setHeadColor = (k: HeadColor | null, color?: string) =>
    setData((d) => {
      if (!k) return { ...d, headColors: undefined };
      return { ...d, headColors: { ...(d.headColors || {}), [k]: color } };
    });
  // The picked header colors, as the CSS variables the header styles read.
  const headStyle = Object.fromEntries(Object.entries(data.headColors || {}).map(([k, c]) => [`--th-${k}`, c])) as CSSProperties;
  // On this month, open scrolled to the current week: its Monday sits just
  // right of the frozen columns.
  // (and again once the team's numbers arrive, as they widen the columns)
  const hasTable = ordered.length > 0;
  const hasRows = Object.keys(rows).length > 0;
  useEffect(() => {
    const wrap = tableRef.current;
    if (!wrap || !today) return;
    const first = weeks.find((w) => w.days.includes(today))?.days[0];
    const th = wrap.querySelector<HTMLElement>(`thead th[data-col="${ym}/d${first}"]`);
    const frozen = [...wrap.querySelectorAll<HTMLElement>("thead th.stick")].filter((x) => getComputedStyle(x).left !== "auto").at(-1);
    if (th && frozen) wrap.scrollLeft = Math.max(0, wrap.scrollLeft + th.getBoundingClientRect().left - frozen.getBoundingClientRect().right);
  }, [ym, tab, hasTable, hasRows, today, weeks]);

  // The column whose header was clicked, to color just that header.
  const [colPick, setColPick] = useState<{ key: string; label: string } | null>(null);
  const setColColor = (key: string, color: string | null) =>
    setData((d) => {
      const colColors = { ...(d.colColors || {}) };
      if (color) colColors[key] = color;
      else delete colColors[key];
      return { ...d, colColors };
    });
  // Props for a header cell: click it to pick its color. Day and week columns
  // are per month; the others keep their color in every month.
  const col = (key: string, label: string) => ({
    "data-col": key,
    onClick: () => setColPick({ key, label }),
    style: data.colColors?.[key] ? { background: data.colColors[key] } : undefined,
  });
  const colorPicked = (color: string | null) =>
    setData((d) => {
      const rowColors = { ...(d.rowColors || {}) };
      picked.forEach((r) => {
        if (color) rowColors[r] = color;
        else delete rowColors[r];
      });
      return { ...d, rowColors };
    });
  // Drag a row by its # cell (all selected rows move together if it is one of them).
  // Recruiters move among recruiters, trainees among trainees.
  const rowDnD = (name: string) => {
    const group = ordered.includes(name) ? ordered : traineeRows;
    return {
    onDragOver: (e: DragEvent<HTMLTableRowElement>) => {
      if (!dragging || !group.includes(dragging[0])) return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > box.top + box.height / 2;
      if (dropAt?.name !== name || dropAt.after !== after) setDropAt({ name, after });
    },
    onDrop: (e: DragEvent<HTMLTableRowElement>) => {
      e.preventDefault();
      if (dragging && dropAt && group.includes(dropAt.name) && !dragging.includes(dropAt.name)) {
        const rest = group.filter((r) => !dragging.includes(r));
        const at = rest.indexOf(dropAt.name) + (dropAt.after ? 1 : 0);
        const moved = group.filter((r) => dragging.includes(r));
        const next = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
        setData((d) => ({ ...d, rowOrder: group === ordered ? [...next, ...traineeRows] : [...ordered, ...next] }));
      }
      setDragging(null);
      setDropAt(null);
    },
    className: [
      isFormer(name) ? "formerRow" : "",
      isNew(name) ? "newRow" : "",
      dragging?.includes(name) ? "dragSrc" : "",
      dropAt?.name === name ? (dropAt.after ? "dropBelow" : "dropAbove") : "",
    ]
      .filter(Boolean)
      .join(" ") || undefined,
    };
  };

  const numCell = (name: string, n: number) => (
    <td
      className={`stick num pickable${picked.includes(name) ? " picked" : ""}`}
      style={{ background: rowColor(name) }}
      onClick={(e) => pick(name, e)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", name);
        setDragging(picked.includes(name) ? picked : [name]);
      }}
      onDragEnd={() => {
        setDragging(null);
        setDropAt(null);
      }}
      title="Click to select for coloring (Shift = range, Ctrl = add) · drag to move the row"
    >
      {n}
    </td>
  );

  const noNumbers = !loadingEmails && !attNames.some((n) => {
    const r = rows[n];
    return !!r && (totalSubs(r) > 0 || totalHires(r) > 0 || !!r.dqp || !!r.atDqp || Object.keys(r.att || {}).length > 0);
  });

  const markAllPresentToday = () => {
    if (!today) return;
    attNames.forEach((name) => {
      if (!rows[name]?.att?.[today]) setAtt(name, today, "P");
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <SignInNote what="The team's numbers" empty={noNumbers ? `Nothing entered for ${monthLabel(ym)} yet` : undefined} />
      <div className="flex items-center gap-3 flex-wrap">
        <div className="monthNav">
          <button type="button" onClick={() => (setNoteAt(null), setYm((m) => shiftMonth(m, -1)))} aria-label="Previous month">
            <ChevronLeft size={16} />
          </button>
          <span>{monthLabel(ym)}</span>
          <button type="button" onClick={() => (setNoteAt(null), setYm((m) => shiftMonth(m, 1)))} aria-label="Next month">
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="segTabs">
          <button type="button" className={tab === "subs" ? "active" : undefined} onClick={() => setTab("subs")}>
            <Send size={14} /> Submissions & Hires
          </button>
          <button type="button" className={tab === "att" ? "active" : undefined} onClick={() => setTab("att")}>
            <CalendarCheck size={14} /> Attendance
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {formerWithData > 0 && (
            <button type="button" className="ghostBtn" onClick={() => setShowFormer(!showFormer)}>
              {showFormer ? "Hide former recruiters" : `Show former recruiters (${formerWithData})`}
            </button>
          )}
          {tab === "att" && today && (
            <button type="button" className="ghostBtn" onClick={markAllPresentToday}>
              Mark everyone present today
            </button>
          )}
          <button type="button" className={`ghostBtn${headOpen ? " active" : ""}`} onClick={() => setHeadOpen((o) => !o)}>
            <Palette size={14} /> Header colors
          </button>
          <button type="button" className="primaryBtn" onClick={() => exportTrackerToExcel(ym, ordered, rows, attNames, dayEmail)}>
            <Download size={14} /> Download Excel
          </button>
        </div>
      </div>

      {headOpen && (
        <div className="colorBar flex-wrap">
          <b>Header colors</b>
          {HEAD_COLORS.map((h) => (
            <label key={h.key} className="flex items-center gap-1.5 text-[12px] text-[var(--cpm-text-dim)]">
              <span className="colorSwatch" style={{ background: headColor(h.key) }}>
                <input type="color" value={headColor(h.key)} onChange={(e) => setHeadColor(h.key, e.target.value)} aria-label={`${h.label} header color`} />
              </span>
              {h.label}
            </label>
          ))}
          <button type="button" className="ghostBtn" onClick={() => setHeadColor(null)} disabled={!data.headColors}>
            Reset
          </button>
          <button type="button" className="ghostBtn ml-auto" onClick={() => setHeadOpen(false)}>
            <X size={14} /> Done
          </button>
        </div>
      )}

      {colPick && (
        <div className="colorBar">
          <b>Header: {colPick.label}</b>
          <span className="text-[var(--cpm-text-faint)]">Color:</span>
          {PALETTE.map((c) => (
            <button key={c} type="button" className="paletteDot" style={{ background: c }} onClick={() => setColColor(colPick.key, c)} aria-label={`Color ${c}`} />
          ))}
          <label className="colorSwatch" title="Any color" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
            <input type="color" value={data.colColors?.[colPick.key] ?? "#1e3a8a"} onChange={(e) => setColColor(colPick.key, e.target.value)} aria-label="Pick any color" />
          </label>
          <button type="button" className="ghostBtn" onClick={() => setColColor(colPick.key, null)} disabled={!data.colColors?.[colPick.key]}>
            Reset
          </button>
          <button type="button" className="ghostBtn ml-auto" onClick={() => setColPick(null)}>
            <X size={14} /> Done
          </button>
        </div>
      )}

      {picked.length > 0 && (
        <div className="colorBar">
          <b>
            {picked.length} row{picked.length === 1 ? "" : "s"} selected
          </b>
          <span className="text-[var(--cpm-text-faint)]">Color:</span>
          {PALETTE.map((c) => (
            <button key={c} type="button" className="paletteDot" style={{ background: c }} onClick={() => colorPicked(c)} aria-label={`Color ${c}`} />
          ))}
          <label className="colorSwatch" title="Any color" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
            <input type="color" value={rowColor(picked[0])} onChange={(e) => colorPicked(e.target.value)} aria-label="Pick any color" />
          </label>
          <button type="button" className="ghostBtn" onClick={() => colorPicked(null)}>
            Reset
          </button>
          <button type="button" className="ghostBtn ml-auto" onClick={() => setPicked([])}>
            <X size={14} /> Done
          </button>
        </div>
      )}

      {!ordered.length ? (
        <div className="py-10 text-center text-[14px] text-[var(--cpm-text-dim)]">
          No recruiters yet — add them in <b>Team Overview</b>.
        </div>
      ) : (
        <div className="trackerWrap" ref={tableRef} style={headStyle}>
          {tab === "subs" ? (
            <table className="tracker">
              <thead>
                <tr>
                  <th className="stick num" {...col("num", "#")}>#</th>
                  <th className="stick name" {...col("name", "Recruiter")}>Recruiter</th>
                  <th className="stick c1 hDqp" title="DQPs booked this month (typed in by the manager)" {...col("dqp", "DQP")}>{perTag("Month")}DQP</th>
                  <th className="stick c2 hAtDqp" title="Drivers who got to their DQP this month (typed in by the manager)" {...col("atDqp", "at DQP")}>{perTag("Month")}at DQP</th>
                  <th className="stick c3 hHire" title="Hires this month, added up from the weeks" {...col("hireTotal", "Hire (month)")}>{perTag("Month")}Hire</th>
                  {weeks.map((w) => (
                    <Fragment key={w.idx}>
                      {w.days.map((d) => (
                        <th key={d} className={dayClass(d)} title={dayOff(ym, d) ?? undefined} {...col(`${ym}/d${d}`, `${weekdayShort(ym, d)} ${dayLabel(ym, d)}`)}>
                          {dayHead(d)}
                        </th>
                      ))}
                      <th className="hSub" title={weekSpan(w)} {...col(`${ym}/w${w.idx}/sub`, `Week ${w.idx + 1} Submission`)}>
                        {perTag(`Week ${w.idx + 1}`)}
                        Submission
                      </th>
                      <th className="hHire" title={weekSpan(w)} {...col(`${ym}/w${w.idx}/hire`, `Week ${w.idx + 1} Hire`)}>
                        {perTag(`Week ${w.idx + 1}`)}
                        Hire
                      </th>
                    </Fragment>
                  ))}
                  <th className="hSub pinR r2" title="Submissions this month" {...col("subTotal", "Submission (month)")}>
                    {perTag("Month")}
                    Submission
                  </th>
                  <th className="hRate pinR r1" title="Hires ÷ submissions this month" {...col("rate", "App-to-Hire %")}>
                    {perTag("Month")}
                    App-to-Hire %
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((name, ri) => {
                    const r = rows[name];
                      let c = 0;
                      return (
                        <tr key={name} {...rowDnD(name)}>
                          {numCell(name, blockNo[ri])}
                          <td className="stick name">
                            {name}
                            {isFormer(name) ? <span className="formerTag">Former</span> : null}
                            {isNew(name) ? <span className="newTag">{inQc(name) ? "In QC" : "New"}</span> : null}
                          </td>
                          <td className="stick c1">{num(`${name} DQP`, r?.dqp, (v) => updateRow(name, (x) => ({ ...x, dqp: v ?? undefined })), ri, c++)}</td>
                          <td className="stick c2">{num(`${name} at DQP`, r?.atDqp, (v) => updateRow(name, (x) => ({ ...x, atDqp: v ?? undefined })), ri, c++)}</td>
                          <td className="stick c3 calc hire">{totalHires(r)}</td>
                          {weeks.map((w) => (
                            <Fragment key={w.idx}>
                              {w.days.map((d) => {
                                // the day's drivers: from the emails, plus any typed in
                                const email = dayEmail(name, d);
                                const typed = (r?.subNotes?.[w.idx] ?? []).filter((n) => n.day === d);
                                const total = r?.sub?.[d] ?? 0;
                                const listed = email.length + typed.length;
                                const noted = total > 0 || listed > 0;
                                return (
                                  <td
                                    key={d}
                                    className={[dayClass(d), noted && "noteCell"].filter(Boolean).join(" ") || undefined}
                                    title={
                                      noted
                                        ? `${listed ? subsTitle(ym, email, typed) : "No drivers listed"}${total > listed ? `\n${total - listed} without a name: click the note to add them` : ""}`
                                        : dayOff(ym, d) ?? undefined
                                    }
                                  >
                                    {num(`${name} ${dayLabel(ym, d)}`, r?.sub?.[d], (v) => setIn(name, "sub", d, v), ri, c++, (emailSubs[name]?.[d] ?? 0) > (data.months[ym]?.[name]?.sub?.[d] ?? 0) ? "fromEmail" : "")}
                                    <button
                                      type="button"
                                      className="noteBtn"
                                      onClick={(e) => openNotes(name, w.idx, e.currentTarget.parentElement!, "sub", d)}
                                      aria-label={`${name} ${dayLabel(ym, d)} drivers submitted`}
                                    >
                                      <StickyNote size={10} />
                                    </button>
                                  </td>
                                );
                              })}
                              <td className="calc sub">{weekSubs(r, w) || ""}</td>
                              {(() => {
                                const saved = r?.hireNotes?.[w.idx] ?? [];
                                const notes = weekNotes(r, w.idx);
                                const missing = notes.some(noteMissing);
                                const title = notes.length
                                  ? `${notesTitle(ym, notes)}${missing ? "\nNames missing: click to add them" : ""}`
                                  : "Type the hires, or click the note to add each driver";
                                const col = c++;
                                return (
                                  <td
                                    className={`hireIn noteCell${notes.length && !missing ? " hasNote" : ""}${missing ? " missing" : ""}`}
                                    title={title}
                                  >
                                    {saved.length ? (
                                      <input
                                        className="tCell"
                                        readOnly
                                        data-r={ri}
                                        data-c={col}
                                        value={String(notes.length)}
                                        onKeyDown={onKey}
                                        onClick={(e) => openNotes(name, w.idx, e.currentTarget.parentElement!)}
                                        aria-label={`${name} week ${w.idx + 1} hires`}
                                      />
                                    ) : (
                                      num(`${name} week ${w.idx + 1} hires`, r?.hire?.[w.idx], (v) => setIn(name, "hire", w.idx, v), ri, col)
                                    )}
                                    <button
                                      type="button"
                                      className="noteBtn"
                                      onClick={(e) => openNotes(name, w.idx, e.currentTarget.parentElement!)}
                                      aria-label={`${name} week ${w.idx + 1} hire notes`}
                                    >
                                      <StickyNote size={10} />
                                    </button>
                                  </td>
                                );
                              })()}
                            </Fragment>
                          ))}
                          <td className="calc sub pinR r2">{totalSubs(r)}</td>
                          <td className="calc pinR r1">{appToHire(totalSubs(r), totalHires(r))}</td>
                        </tr>
                      );
                    })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="stick num" />
                  <td className="stick name">TOTAL</td>
                  <td className="stick c1">{colSum((r) => r?.dqp ?? 0)}</td>
                  <td className="stick c2">{colSum((r) => r?.atDqp ?? 0)}</td>
                  <td className="stick c3">{grandHires}</td>
                  {weeks.map((w) => (
                    <Fragment key={w.idx}>
                      {w.days.map((d) => (
                        <td
                          key={d}
                          title={totalTitle([d])}
                          className="cursor-pointer hover:brightness-150"
                          style={totalPick?.label === `${weekdayShort(ym, d)} ${dayLabel(ym, d)}` ? { boxShadow: "inset 0 0 0 2px var(--cpm-accent)" } : undefined}
                          onClick={() => pickTotal([d], `${weekdayShort(ym, d)} ${dayLabel(ym, d)}`)}
                        >
                          {colSum((r) => r?.sub?.[d] ?? 0)}
                        </td>
                      ))}
                      <td
                        title={totalTitle(w.days)}
                        className="cursor-pointer hover:brightness-150"
                        style={totalPick?.label === `Week ${w.idx + 1}` ? { boxShadow: "inset 0 0 0 2px var(--cpm-accent)" } : undefined}
                        onClick={() => pickTotal(w.days, `Week ${w.idx + 1}`)}
                      >
                        {colSum((r) => weekSubs(r, w))}
                      </td>
                      <td>{colSum((r) => r?.hire?.[w.idx] ?? 0)}</td>
                    </Fragment>
                  ))}
                  <td className="pinR r2">{grandSubs}</td>
                  <td className="pinR r1">{appToHire(grandSubs, grandHires)}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="tracker att">
              <thead>
                <tr>
                  <th className="stick num" {...col("num", "#")}>#</th>
                  <th className="stick name" {...col("name", "Recruiter")}>Recruiter</th>
                  {days.map((d) => (
                    <th key={d} className={dayClass(d)} title={dayOff(ym, d) ?? undefined} {...col(`${ym}/d${d}`, `${weekdayShort(ym, d)} ${dayLabel(ym, d)}`)}>
                      {dayHead(d)}
                    </th>
                  ))}
                  <th className="hHire" {...col("present", "Present")}>
                    Present
                  </th>
                  <th className="hAtDqp" {...col("late", "Late")}>
                    Late
                  </th>
                  <th className="hAbs" {...col("absent", "Absent")}>
                    Absent
                  </th>
                  <th {...col("off", "Off")}>Off</th>
                  <th className="hRate pinR r1" {...col("attRate", "Attendance %")}>
                    Attendance %
                  </th>
                </tr>
              </thead>
              <tbody>
                {attNames.map((name, ri) => {
                    const r = rows[name];
                      const c = attendanceCounts(r);
                      const trainee = ri >= ordered.length;
                      return (
                        <tr key={name} {...rowDnD(name)}>
                          {numCell(name, trainee ? ri - ordered.length + 1 : blockNo[ri])}
                          <td className="stick name">
                            {name}
                            {isFormer(name) ? <span className="formerTag">Former</span> : null}
                            {isNew(name) ? <span className="newTag">{inQc(name) ? "In QC" : "New"}</span> : null}
                            {trainee ? <span className="newTag">Training</span> : null}
                          </td>
                          {days.map((d) => {
                            const a = r?.att?.[d];
                            const auto = !!r?.autoAtt?.includes(d);
                            const step = (dir: number) => {
                              const at = ATTENDANCE_CYCLE.indexOf(a);
                              const n = ATTENDANCE_CYCLE.length;
                              setAtt(name, d, ATTENDANCE_CYCLE[(at + dir + n) % n]);
                            };
                            const why = !!a && NEEDS_REASON.includes(a);
                            const note = r?.attNotes?.[d] ?? "";
                            // a Sunday or holiday off needs no reason
                            const missing = why && !note.trim() && !(a === "O" && dayOff(ym, d));
                            return (
                              <td
                                key={d}
                                className={[dayClass(d), why && "noteCell", why && note.trim() && "hasNote", missing && "missing"].filter(Boolean).join(" ") || undefined}
                                title={dayOff(ym, d) ?? undefined}
                              >
                                <button
                                  type="button"
                                  className={`attCell${a ? " a" + a : ""}${auto ? " auto" : ""}`}
                                  onClick={(e) => step(e.shiftKey ? -1 : 1)}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    setAtt(name, d, undefined);
                                  }}
                                  title={
                                    auto
                                      ? `${name}, ${dayLabel(ym, d)}: Present (made a submission) — click to change`
                                      : `${name}, ${dayLabel(ym, d)}: ${a ? ATTENDANCE_LABEL[a] : "not marked"}${note.trim() ? ` — ${note.trim()}` : ""} — click to change, right-click to clear`
                                  }
                                >
                                  {a ?? ""}
                                </button>
                                {why && (
                                  <button
                                    type="button"
                                    className="noteBtn"
                                    onClick={(e) => openAttNote(name, d, e.currentTarget.parentElement!)}
                                    aria-label={`${name} ${dayLabel(ym, d)} reason`}
                                  >
                                    <StickyNote size={10} />
                                  </button>
                                )}
                              </td>
                            );
                          })}
                          <td className="calc">{c.P}</td>
                          <td className="calc">{c.L}</td>
                          <td className="calc">{c.A}</td>
                          <td className="calc">{c.O}</td>
                          <td className="calc pinR r1">{c.rate}</td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "subs" && totalPick && (() => {
        const groups = totalGroups(totalPick.days);
        const n = groups.reduce((s, g) => s + g.count, 0);
        return (
          <div ref={totalRef} className="rounded-[10px] border border-[var(--cpm-border)] bg-[var(--cpm-panel)]">
            <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-3">
              <h3 className="text-[14px] font-bold text-[var(--cpm-text)]">
                Submitted · {totalPick.label} · {n}
              </h3>
              <button type="button" className="ml-auto text-[var(--cpm-text-faint)] hover:text-[var(--cpm-text)]" onClick={() => setTotalPick(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            {!groups.length ? (
              <div className="px-4 py-3 text-[12.5px] text-[var(--cpm-text-dim)]">No submissions.</div>
            ) : (
              <ul className="divide-y divide-[var(--cpm-border)]">
                {groups.map((g) => (
                  <li key={g.name} className="px-4 py-2 flex items-start gap-3 text-[12.5px]">
                    <span className="font-bold min-w-[160px] text-[var(--cpm-text)]">
                      {g.name} <span className="text-[#60a5fa]">({g.count})</span>
                    </span>
                    <span className="flex flex-col gap-0.5 text-[var(--cpm-text-dim)]">
                      {g.drivers.map((x, i) => (
                        <span key={i}>
                          <span className="font-semibold text-[var(--cpm-text)]">{x.driver}</span> · {x.carrier}
                          {totalPick.days.length > 1 ? ` · ${weekdayShort(ym, x.day)} ${dayLabel(ym, x.day)}` : ""}
                        </span>
                      ))}
                      {g.unnamed > 0 && <span className="text-[#eab308]">{g.unnamed} without a name — click the note on that recruiter&apos;s cell to add them</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {noteAt?.kind === "sub" && noteAt.day != null && weeks[noteAt.week] && (() => {
        // one day's drivers; typed ones are kept with the rest of their week
        const day = noteAt.day;
        const weekTyped = rows[noteAt.name]?.subNotes?.[noteAt.week] ?? [];
        const dayTyped = weekTyped.filter((n) => n.day === day);
        const email = dayEmail(noteAt.name, day);
        return (
          <SubNotesBox
            recruiter={noteAt.name}
            ym={ym}
            week={{ idx: noteAt.week, days: [day] }}
            email={email}
            notes={dayTyped}
            unnamed={Math.max(0, (rows[noteAt.name]?.sub?.[day] ?? 0) - email.length - dayTyped.length)}
            at={noteAt}
            today={today}
            usedCompanies={usedCompanies}
            onChange={(notes) => setSubNotes(noteAt.name, noteAt.week, [...weekTyped.filter((n) => n.day !== day), ...notes])}
            onClose={() => setNoteAt(null)}
          />
        );
      })()}
      {attNoteAt && rows[attNoteAt.name]?.att?.[attNoteAt.day] && NEEDS_REASON.includes(rows[attNoteAt.name]!.att![attNoteAt.day]) && (
        <AttNoteBox
          recruiter={attNoteAt.name}
          ym={ym}
          day={attNoteAt.day}
          mark={rows[attNoteAt.name]!.att![attNoteAt.day]}
          note={rows[attNoteAt.name]?.attNotes?.[attNoteAt.day] ?? ""}
          at={attNoteAt}
          onChange={(note) => setAttNote(attNoteAt.name, attNoteAt.day, note)}
          onClose={() => setAttNoteAt(null)}
        />
      )}
      {noteAt?.kind === "hire" && weeks[noteAt.week] && (
        <HireNotesBox
          recruiter={noteAt.name}
          ym={ym}
          week={weeks[noteAt.week]}
          notes={weekNotes(rows[noteAt.name], noteAt.week)}
          at={noteAt}
          today={today}
          usedCompanies={usedCompanies}
          onChange={(notes) => setNotes(noteAt.name, noteAt.week, notes)}
          onClose={() => setNoteAt(null)}
        />
      )}

      <div className="trackerHelp">
        {tab === "subs" ? (
          <ul>
            <li>
              <b>Fill in:</b> type submissions per day and hires per week. Totals and App-to-Hire % (hires ÷ submissions) fill in by themselves. Enter and the arrow keys move between cells.
            </li>
            <li>
              <b>DQP</b> = DQPs booked this month. <b>at DQP</b> = drivers who got to their DQP. A manager types both in.
            </li>
            <li>
              <b>Drivers submitted:</b> click the note on a day&apos;s cell to see who was submitted and to which carrier, or to add others by hand.
            </li>
            <li>
              <b>Drivers hired:</b> click the note on a week&apos;s Hire cell to add each driver&apos;s name, company and hire date. Red corner = names added, yellow = names missing.
            </li>
            <li>
              <b>Colors and order:</b> click a # or a header to color it. Drag a # up or down to move the row.
            </li>
          </ul>
        ) : (
          <ul>
            <li>
            <b>Mark a day:</b> click it to cycle{" "}
            {(["P", "L", "A", "O"] as Attendance[]).map((a) => (
              <span key={a} className={`attCell a${a} legend`}>
                {a}
              </span>
            ))}{" "}
            (Present, Late, Absent, Off). Shift-click goes back, right-click clears.
            </li>
            <li>
              <b>Blue P</b> = present because that day has a submission.
            </li>
            <li>
              <b>Reasons:</b> on an L, A or O day, click the note in the cell&apos;s corner to write why. Red corner = reason written, yellow = reason missing.
            </li>
            <li>
              <b>Attendance %</b> = (present + late) ÷ days worked or missed.
            </li>
          </ul>
        )}
      </div>
    </div>
  );
}
