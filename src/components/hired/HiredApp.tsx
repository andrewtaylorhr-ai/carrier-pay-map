"use client";

// Hired drivers and submissions by month and by year, loaded from the HR
// Department Excel file; days the file doesn't have use the site's own
// submissions. A chosen file shows as a preview until a manager saves it.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Building2, CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Download, FileUp, Percent, Save, Search, Send, Trophy, Users, X } from "lucide-react";
import { OPEN_SIGN_IN } from "@/components/AccountBox";
import { SignInNote } from "@/components/SignInNote";
import { StatCard } from "@/components/shared/StatCard";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { usePipeline } from "@/lib/hooks/usePipeline";
import { useCarrierMap } from "@/lib/carrier-map-context";
import {
  EMPTY_HIRED, HIRED_KEY, MONTHS, UNSPLIT, byMonth, countHired, exportHiredMonth, exportHiredYear, hireRate, rateText, readHiredFile, recruiterTotals, subsByMonth, subsRows, sumTotals, totalRow, yearsOf,
  type HiredData, type HiredDriver, type MonthRow, type RecruiterTotal,
} from "@/lib/hired";
import { EMPTY_TRACKER, monthLabel, shiftMonth, toMondayWeeks, type TrackerData } from "@/lib/tracker";
import { todayDay } from "@/lib/pipeline";

const card = "rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)] overflow-hidden min-w-0";
const th = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-dim)] whitespace-nowrap";
const td = "px-3 py-1.5 text-[13px] text-[var(--cpm-text)] whitespace-nowrap";
const num = "text-right tabular-nums";

const recruiterOf = (d: HiredDriver) => d.recruiter;
const carrierOf = (d: HiredDriver) => d.carrier;
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const change = (now: number, before: number, label: string) => `${now > before ? "+" : now < before ? "−" : "±"}${Math.abs(now - before)} vs ${label}`;

function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={card}>
      <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-3 flex-wrap">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {right && <div className="ml-auto">{right}</div>}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function CountTable({ label, list, pick }: { label: string; list: HiredDriver[]; pick: (d: HiredDriver) => string }) {
  const rows = countHired(list, pick);
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={th}>{label}</th>
          <th className={`${th} ${num}`}>Hired</th>
          <th className={`${th} ${num}`}>Share</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-t border-[var(--cpm-border)]">
            <td className={td}>{r.name}</td>
            <td className={`${td} ${num} font-semibold`}>{r.n}</td>
            <td className={`${td} ${num} text-[var(--cpm-text-dim)]`}>{Math.round((r.n / list.length) * 100)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The row that folds everyone who no longer works here into one line.
function FormerToggle({ n, open, onClick }: { n: number; open: boolean; onClick: () => void }) {
  return (
    <button type="button" className="inline-flex items-center gap-1 font-semibold" onClick={onClick} aria-expanded={open}>
      <ChevronDown size={14} className={`transition-transform ${open ? "" : "-rotate-90"}`} />
      Not working now ({n})
    </button>
  );
}

// Submissions, hires and hire % per recruiter: who works here first, the rest folded.
function RecruiterTable({ rows, unsplit, working }: { rows: RecruiterTotal[]; unsplit: number; working: (name: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const now = rows.filter((r) => working(r.name));
  const left = rows.filter((r) => !working(r.name));
  const all = sumTotals(rows);
  const line = (key: string, name: ReactNode, t: RecruiterTotal, cls = "") => (
    <tr key={key} className={`border-t border-[var(--cpm-border)] ${cls}`}>
      <td className={td}>{name}</td>
      <td className={`${td} ${num}`}>{t.subs || <span className="text-[var(--cpm-text-faint)]">–</span>}</td>
      <td className={`${td} ${num} font-semibold`}>{t.hires || <span className="font-normal text-[var(--cpm-text-faint)]">–</span>}</td>
      <td className={`${td} ${num} text-[var(--cpm-text-dim)]`}>{rateText(hireRate(t))}</td>
    </tr>
  );
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={th}>Recruiter</th>
          <th className={`${th} ${num}`}>Submissions</th>
          <th className={`${th} ${num}`}>Hired</th>
          <th className={`${th} ${num}`}>Hire %</th>
        </tr>
      </thead>
      <tbody>
        {now.map((r) => line(r.name, r.name, r))}
        {left.length > 0 && line("former", <FormerToggle n={left.length} open={open} onClick={() => setOpen(!open)} />, sumTotals(left), "bg-[var(--cpm-panel-alt)]")}
        {open && left.map((r) => line(r.name, <span className="pl-5 text-[var(--cpm-text-dim)]">{r.name}</span>, r))}
        {unsplit > 0 && line("unsplit", UNSPLIT, { name: "", subs: unsplit, hires: 0, known: 0 })}
        {line("total", "Total", { ...all, subs: all.subs + unsplit }, "font-bold bg-[var(--cpm-panel-alt)]")}
      </tbody>
    </table>
  );
}

// A row per name and a column per month; the greener, the higher. With
// `working`, people who left are folded into one row; `total` adds a last row.
function MonthTable({
  label,
  rows,
  onMonth,
  onRow,
  working,
  total,
}: {
  label: string;
  rows: MonthRow[];
  onMonth?: (row: string, month: number) => void;
  onRow?: (row: string) => void;
  working?: (name: string) => boolean;
  total?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const max = Math.max(1, ...rows.flatMap((r) => r.months));
  const now = working ? rows.filter((r) => r.name === UNSPLIT || working(r.name)) : rows;
  const left = working ? rows.filter((r) => r.name !== UNSPLIT && !working(r.name)) : [];
  const line = (key: string, name: ReactNode, r: MonthRow, plain = false) => (
    <tr key={key} className={`border-t border-[var(--cpm-border)] ${plain ? "bg-[var(--cpm-panel-alt)] font-semibold" : ""}`}>
      <td className={`${td} font-semibold sticky left-0 bg-[var(--cpm-panel-alt)]`}>
        {onRow ? (
          <button type="button" className="underline underline-offset-2" onClick={() => onRow(r.name)}>
            {name}
          </button>
        ) : (
          name
        )}
      </td>
      {r.months.map((n, i) => (
        <td key={i} className={`${td} ${num}`} style={n && !plain ? { background: `rgba(34,197,94,${(0.06 + (n / max) * 0.34).toFixed(2)})` } : undefined}>
          {!n ? (
            <span className="text-[var(--cpm-text-faint)]">–</span>
          ) : onMonth ? (
            <button type="button" className="underline underline-offset-2" onClick={() => onMonth(r.name, i)} title={`Open ${MONTHS[i]} ${r.name}`}>
              {n}
            </button>
          ) : (
            n
          )}
        </td>
      ))}
      <td className={`${td} ${num} font-bold`}>{r.total}</td>
    </tr>
  );
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className={`${th} sticky left-0 bg-[var(--cpm-panel-alt)]`}>{label}</th>
          {MONTHS.map((m) => (
            <th key={m} className={`${th} ${num}`}>
              {m}
            </th>
          ))}
          <th className={`${th} ${num}`}>Total</th>
        </tr>
      </thead>
      <tbody>
        {now.map((r) => line(r.name, r.name, r))}
        {left.length > 0 && line("former", <FormerToggle n={left.length} open={open} onClick={() => setOpen(!open)} />, totalRow(left), true)}
        {open && left.map((r) => line(r.name, <span className="pl-5 text-[var(--cpm-text-dim)]">{r.name}</span>, r))}
        {total && line("total", "Total", totalRow(rows), true)}
      </tbody>
    </table>
  );
}

function DriversTable({ list, working }: { list: HiredDriver[]; working: (name: string) => boolean }) {
  return (
    <table className="w-full">
      <thead>
        <tr>
          {["#", "Date", "Driver", "Recruiter", "Carrier", "Job", "State", "Experience"].map((h) => (
            <th key={h} className={th}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((d, i) => (
          <tr key={i} className="border-t border-[var(--cpm-border)]">
            <td className={`${td} text-[var(--cpm-text-dim)] tabular-nums`}>{i + 1}</td>
            <td className={td} title={d.about ? "No orientation day in the sheet: worked out from the notes or the submission day" : undefined}>
              {d.date ? `${d.about ? "about " : ""}${day(d.date)}` : "No date"}
            </td>
            <td className={`${td} font-semibold`}>{d.driver}</td>
            <td className={td}>
              {d.recruiter}
              {!working(d.recruiter) && <span className="ml-1.5 text-[11.5px] text-[var(--cpm-text-dim)]">(left)</span>}
            </td>
            <td className={td}>{d.carrier}</td>
            <td className={`${td} max-w-[280px] truncate`} title={d.job}>
              {d.job}
            </td>
            <td className={td}>{d.state}</td>
            <td className={`${td} max-w-[180px] truncate`} title={d.exp}>
              {d.exp}
            </td>
          </tr>
        ))}
        {!list.length && (
          <tr>
            <td colSpan={8} className="px-4 py-6 text-center text-[13px] text-[var(--cpm-text-dim)]">
              No hired drivers here.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

export function HiredApp() {
  const [saved, setSaved] = useLocalStorageState<HiredData>(HIRED_KEY, EMPTY_HIRED);
  const cloud = useCloud();
  const signedIn = cloud.status === "ready";
  const [tracker] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const { pipeline, settings } = usePipeline();
  const { recruiters, getRecruiterStatus, trainees } = useCarrierMap();
  const [draft, setDraft] = useState<Pick<HiredData, "drivers" | "subs"> | null>(null); // a chosen file, not saved yet
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  const [view, setView] = useState<"month" | "year">("month");
  const [pickedYm, setYm] = useState("");
  const [find, setFind] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const source = draft ?? saved;
  // A sheet name in the site's spelling: a name matched on the Driver Pipeline
  // page, else the same name. Never a guess by first name: "Jack Brown" of 2024
  // isn't today's Jack.
  const siteName = useMemo(() => {
    const known = new Map([...recruiters, ...Object.keys(trainees)].map((r) => [r.trim().toLowerCase(), r]));
    return (name: string) => {
      const n = name.toLowerCase();
      return known.get(n) ?? (n === "criston" ? known.get("cris") : undefined) ?? (settings.aliases[name] || name);
    };
  }, [recruiters, trainees, settings.aliases]);
  // Works here now: on the site's team list and not marked as former there.
  // Signed out that list isn't loaded, so nobody is marked.
  const working = (name: string) => !signedIn || (getRecruiterStatus(name) !== "inactive" && (recruiters.includes(name) || name in trainees));
  const all = useMemo(() => source.drivers.map((d) => ({ ...d, recruiter: siteName(d.recruiter) })), [source.drivers, siteName]);
  const subs = useMemo(() => subsByMonth(source.subs, tracker, pipeline, siteName), [source.subs, tracker, pipeline, siteName]);
  const unsplitIn = (period: string) =>
    Object.entries(source.subs?.unsplit ?? {}).reduce((s, [m, n]) => s + (m.startsWith(period) ? n : 0), 0);
  const undated = all.filter((d) => !d.date).length;
  const years = useMemo(() => yearsOf(all), [all]);
  // opens on the newest month that has hires
  const dated = all.filter((d) => d.date);
  const newestHire = dated[0]?.date.slice(0, 7) ?? todayDay().slice(0, 7);
  const newest = [newestHire, ...Object.keys(subs)].sort().at(-1)!;
  const oldest = dated[dated.length - 1]?.date.slice(0, 7) ?? newest;
  const ym = pickedYm || newestHire;
  const year = ym.slice(0, 4);

  const inMonth = (m: string) => all.filter((d) => d.date.startsWith(m));
  const month = inMonth(ym);
  const prevYm = shiftMonth(ym, -1);
  const inYear = all.filter((d) => d.date.startsWith(year));
  const lastYear = String(Number(year) - 1);
  const months = MONTHS.map((_, i) => inYear.filter((d) => Number(d.date.slice(5, 7)) === i + 1).length);
  const best = months.indexOf(Math.max(...months));
  const list = view === "month" ? month : inYear;
  const period = view === "month" ? ym : year;
  const totals = recruiterTotals(all, subs, (m) => m.startsWith(period));
  const sum = sumTotals(totals);
  const unsplit = unsplitIn(period);
  const subsTotal = (p: string) => Object.entries(subs).reduce((s, [m, row]) => s + (m.startsWith(p) ? Object.values(row).reduce((a, b) => a + b, 0) : 0), 0) + unsplitIn(p);
  const missing = sum.hires - sum.known;
  const withUnsplit = (rows: MonthRow[], y: string): MonthRow[] => {
    const months = MONTHS.map((_, i) => unsplitIn(`${y}-${String(i + 1).padStart(2, "0")}`));
    const n = months.reduce((a, b) => a + b, 0);
    return n ? [...rows, { name: UNSPLIT, months, total: n }] : rows;
  };
  const yearSubs = withUnsplit(subsRows(subs, year), year);
  const allYearSubs = [...new Set([...Object.keys(subs), ...Object.keys(source.subs?.unsplit ?? {})].map((m) => m.slice(0, 4)))]
    .sort()
    .reverse()
    .map((y) => totalRow(withUnsplit(subsRows(subs, y), y), y));
  const openMonth = (y: string, m: number) => {
    setYm(`${y}-${String(m + 1).padStart(2, "0")}`);
    setView("month");
  };
  const words = find.trim().toLowerCase();
  const shown = words ? list.filter((d) => [d.driver, d.recruiter, d.carrier, d.job, d.state].join(" ").toLowerCase().includes(words)) : list;
  const top = countHired(list, recruiterOf)[0];
  const topCarrier = countHired(list, carrierOf)[0];
  const canNext = view === "month" ? ym < newest : year < newest.slice(0, 4);
  const canPrev = view === "month" ? ym > oldest : year > oldest.slice(0, 4);
  const step = (n: number) => {
    const to = shiftMonth(ym, view === "month" ? n : n * 12);
    setYm(to < oldest ? oldest : to > newest ? newest : to);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem("");
    setReading(true);
    // let "Reading…" show first: a big file holds the page for a moment
    await new Promise((r) => setTimeout(r, 50));
    try {
      setDraft(readHiredFile(await file.arrayBuffer()));
      setYm("");
      setFind("");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't read this file.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const save = () => {
    if (!draft) return;
    if (!signedIn) return void window.dispatchEvent(new Event(OPEN_SIGN_IN));
    setSaved({ updatedAt: new Date().toISOString(), ...draft });
    setDraft(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <SignInNote what="The hired drivers" empty={signedIn && !draft && saved.drivers.length > 0 && !saved.subs ? "Load the Excel file again to add its submissions" : undefined} />

      <div className="flex items-center gap-3 flex-wrap">
        <div className="segTabs">
          <button type="button" className={view === "month" ? "active" : ""} onClick={() => setView("month")}>
            <CalendarDays size={14} /> Monthly
          </button>
          <button type="button" className={view === "year" ? "active" : ""} onClick={() => setView("year")}>
            <CalendarRange size={14} /> Yearly
          </button>
        </div>
        {all.length > 0 && (
          <div className="monthNav">
            <button type="button" onClick={() => step(-1)} disabled={!canPrev} aria-label={`Previous ${view}`}>
              <ChevronLeft size={16} />
            </button>
            <span>{view === "month" ? monthLabel(ym) : year}</span>
            <button type="button" onClick={() => step(1)} disabled={!canNext} aria-label={`Next ${view}`}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <div className="flex gap-2 flex-wrap ml-auto">
          <input ref={fileRef} type="file" accept=".xlsx,.xlsm" className="hidden" onChange={(e) => choose(e.target.files?.[0])} aria-label="HR Department Excel file" />
          <button type="button" className="ghostBtn" disabled={reading} onClick={() => fileRef.current?.click()}>
            <FileUp size={14} /> {reading ? "Reading…" : "Load HR Department Excel"}
          </button>
          <button type="button" className="primaryBtn" disabled={!list.length} onClick={() => (view === "month" ? exportHiredMonth(all, ym, totals, unsplit, working) : exportHiredYear(all, year, yearSubs, working))}>
            <Download size={14} /> Download Excel
          </button>
        </div>
      </div>

      {problem && (
        <p role="alert" className="text-[13px] text-[var(--cpm-accent-text)]">
          {problem}
        </p>
      )}
      {draft && (
        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap px-3.5 py-2.5 rounded-[10px] border border-[var(--cpm-blue)] bg-[var(--cpm-blue-soft)] text-[13px]">
          <span className="flex-1 min-w-[220px]">
            <b>Not saved yet.</b> {draft.drivers.length.toLocaleString("en-US")} hired drivers{Object.keys(draft.subs?.days ?? {}).length > 0 && " and the daily submissions"} found in the file.
            {saved.drivers.length > 0 && ` Saving replaces the ${saved.drivers.length.toLocaleString("en-US")} on the site.`}
          </span>
          <button type="button" className="ghostBtn" onClick={() => setDraft(null)}>
            <X size={14} /> Cancel
          </button>
          <button type="button" className="primaryBtn" onClick={save}>
            <Save size={14} /> {signedIn ? "Save for the team" : "Sign in to save"}
          </button>
        </div>
      )}

      {!all.length ? (
        (signedIn || cloud.status === "signedOut") && (
          <div className={`${card} px-4 py-10 text-center text-[13px] text-[var(--cpm-text-dim)]`}>
            {signedIn ? "No hired drivers yet. Load the HR Department Excel file to fill this page." : "Sign in to see the hired drivers."}
          </div>
        )
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {view === "month" ? (
              <StatCard icon={Users} label="Hired this month" value={String(month.length)} sub={change(month.length, inMonth(prevYm).length, monthLabel(prevYm))} color="green" />
            ) : (
              <StatCard icon={Users} label={`Hired in ${year}`} value={String(inYear.length)} sub={years.includes(lastYear) ? change(inYear.length, inMonth(lastYear).length, lastYear) : undefined} color="green" />
            )}
            <StatCard
              icon={Send}
              label="Submissions"
              value={sum.subs + unsplit ? (sum.subs + unsplit).toLocaleString("en-US") : "—"}
              sub={view === "month" ? change(sum.subs + unsplit, subsTotal(prevYm), monthLabel(prevYm)) : undefined}
              color="blue"
            />
            <StatCard icon={Percent} label="Hire %" value={rateText(hireRate(sum))} sub={hireRate(sum) == null ? "submissions incomplete" : "hired ÷ submissions"} color="purple" />
            {view === "month" ? (
              <StatCard icon={CalendarRange} label={`Hired in ${year}`} value={String(inYear.length)} sub="whole year" color="blue" />
            ) : (
              <StatCard icon={CalendarDays} label="Best month" value={months[best] ? MONTHS[best] : "—"} sub={months[best] ? `${months[best]} hired` : undefined} color="blue" />
            )}
            <StatCard icon={Trophy} label="Top recruiter" value={top?.name ?? "—"} sub={top && `${top.n} hired`} color="purple" />
            <StatCard icon={Building2} label="Top carrier" value={topCarrier?.name ?? "—"} sub={topCarrier && `${topCarrier.n} hired`} color="blue" />
          </div>

          {sum.hires > 0 && hireRate(sum) == null && (
            <p className="text-[13px] leading-relaxed text-[var(--cpm-text)] max-w-[80ch]">
              <b>Submissions are incomplete for {view === "month" ? monthLabel(ym) : year}.</b> {missing} of the {sum.hires} hired drivers belong to recruiters whose submissions aren&apos;t recorded for that month, so there is no total Hire %.
            </p>
          )}

          {view === "year" && (
            <>
              <Panel title="Hired, all years">
                <MonthTable label="Year" rows={byMonth(dated, (d) => d.date.slice(0, 4)).sort((a, b) => b.name.localeCompare(a.name))} onRow={(y) => setYm(`${y}${ym.slice(4)}`)} onMonth={openMonth} />
              </Panel>
              {allYearSubs.length > 0 && (
                <Panel title="Submissions, all years">
                  <MonthTable label="Year" rows={allYearSubs} onRow={(y) => setYm(`${y}${ym.slice(4)}`)} onMonth={openMonth} />
                </Panel>
              )}
              <Panel title={`${year} hired by recruiter`}>
                <MonthTable label="Recruiter" rows={byMonth(inYear, recruiterOf)} working={working} total />
              </Panel>
              {yearSubs.length > 0 && (
                <Panel title={`${year} submissions by recruiter`}>
                  <MonthTable label="Recruiter" rows={yearSubs} working={working} total />
                </Panel>
              )}
              <Panel title={`${year} hired by carrier`}>
                <MonthTable label="Carrier" rows={byMonth(inYear, carrierOf)} total />
              </Panel>
            </>
          )}
          {view === "month" && (month.length > 0 || sum.subs > 0) && (
            <div className="grid gap-4 items-start lg:grid-cols-2">
              <Panel title="By recruiter">
                <RecruiterTable rows={totals} unsplit={unsplit} working={working} />
              </Panel>
              <Panel title="By carrier">
                <CountTable label="Carrier" list={month} pick={carrierOf} />
              </Panel>
            </div>
          )}

          <Panel
            title={`Hired drivers, ${view === "month" ? monthLabel(ym) : year} (${shown.length})`}
            right={
              <label className="flex items-center gap-2 px-2.5 h-8 rounded-lg border border-[var(--cpm-border-strong)]">
                <Search size={14} className="text-[var(--cpm-text-dim)]" />
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Driver, recruiter, carrier" aria-label="Search hired drivers" className="bg-transparent text-[13px] w-[180px] outline-none" />
              </label>
            }
          >
            <DriversTable list={shown} working={working} />
          </Panel>

          <p className="text-[13px] leading-relaxed text-[var(--cpm-text-dim)] max-w-[80ch]">
            A driver counts in the month of their orientation day (column J). If that is empty, the date comes from the notes or the submission day and shows as “about”. Submissions come from the Submissions tab, and from the Daily Tracker and Driver Pipeline on days that tab doesn&apos;t cover. “Not working now” follows the recruiter list on Team Overview.
            {undated > 0 && ` ${undated} without any date ${undated === 1 ? "is" : "are"} not in the reports.`}
            {!draft && saved.updatedAt && ` Last loaded ${new Date(saved.updatedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}.`}
          </p>
        </>
      )}
    </div>
  );
}
