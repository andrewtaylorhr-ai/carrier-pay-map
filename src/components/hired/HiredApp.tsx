"use client";

// Hired drivers by month and by year, loaded from the HR Department Excel
// file. A chosen file shows as a preview until a manager saves it.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Building2, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Download, FileUp, Save, Search, Trophy, Users, X } from "lucide-react";
import { OPEN_SIGN_IN } from "@/components/AccountBox";
import { SignInNote } from "@/components/SignInNote";
import { StatCard } from "@/components/shared/StatCard";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { EMPTY_HIRED, HIRED_KEY, MONTHS, byMonth, countHired, exportHiredMonth, exportHiredYear, readHiredFile, yearsOf, type HiredData, type HiredDriver } from "@/lib/hired";
import { monthLabel, shiftMonth } from "@/lib/tracker";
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

// A row per name and a column per month; the greener, the more hires.
function MonthTable({ label, rows, onMonth, onRow }: { label: string; rows: { name: string; months: number[]; total: number }[]; onMonth?: (row: string, month: number) => void; onRow?: (row: string) => void }) {
  const max = Math.max(1, ...rows.flatMap((r) => r.months));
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
        {rows.map((r) => (
          <tr key={r.name} className="border-t border-[var(--cpm-border)]">
            <td className={`${td} font-semibold sticky left-0 bg-[var(--cpm-panel-alt)]`}>
              {onRow ? (
                <button type="button" className="underline underline-offset-2" onClick={() => onRow(r.name)}>
                  {r.name}
                </button>
              ) : (
                r.name
              )}
            </td>
            {r.months.map((n, i) => (
              <td key={i} className={`${td} ${num}`} style={n ? { background: `rgba(34,197,94,${(0.06 + (n / max) * 0.34).toFixed(2)})` } : undefined}>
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
        ))}
      </tbody>
    </table>
  );
}

function DriversTable({ list }: { list: HiredDriver[] }) {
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
            <td className={td}>{d.recruiter}</td>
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
  const [draft, setDraft] = useState<HiredDriver[] | null>(null); // a chosen file, not saved yet
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  const [view, setView] = useState<"month" | "year">("month");
  const [pickedYm, setYm] = useState("");
  const [find, setFind] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const all = draft ?? saved.drivers;
  const undated = all.filter((d) => !d.date).length;
  const years = useMemo(() => yearsOf(all), [all]);
  // opens on the newest month that has hires
  const dated = all.filter((d) => d.date);
  const newest = dated[0]?.date.slice(0, 7) ?? todayDay().slice(0, 7);
  const oldest = dated[dated.length - 1]?.date.slice(0, 7) ?? newest;
  const ym = pickedYm || newest;
  const year = ym.slice(0, 4);

  const inMonth = (m: string) => all.filter((d) => d.date.startsWith(m));
  const month = inMonth(ym);
  const prevYm = shiftMonth(ym, -1);
  const inYear = all.filter((d) => d.date.startsWith(year));
  const lastYear = String(Number(year) - 1);
  const months = MONTHS.map((_, i) => inYear.filter((d) => Number(d.date.slice(5, 7)) === i + 1).length);
  const best = months.indexOf(Math.max(...months));
  const list = view === "month" ? month : inYear;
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
    setSaved({ updatedAt: new Date().toISOString(), drivers: draft });
    setDraft(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <SignInNote what="The hired drivers" />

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
          <button type="button" className="primaryBtn" disabled={!list.length} onClick={() => (view === "month" ? exportHiredMonth(all, ym) : exportHiredYear(all, year))}>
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
            <b>Not saved yet.</b> {draft.length.toLocaleString("en-US")} hired drivers found in the file.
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
            {view === "month" ? (
              <StatCard icon={CalendarRange} label={`Hired in ${year}`} value={String(inYear.length)} sub="whole year" color="blue" />
            ) : (
              <StatCard icon={CalendarDays} label="Best month" value={months[best] ? MONTHS[best] : "—"} sub={months[best] ? `${months[best]} hired` : undefined} color="blue" />
            )}
            <StatCard icon={Trophy} label="Top recruiter" value={top?.name ?? "—"} sub={top && `${top.n} hired`} color="purple" />
            <StatCard icon={Building2} label="Top carrier" value={topCarrier?.name ?? "—"} sub={topCarrier && `${topCarrier.n} hired`} color="blue" />
          </div>

          {view === "year" && (
            <>
              <Panel title="All years">
                <MonthTable
                  label="Year"
                  rows={byMonth(dated, (d) => d.date.slice(0, 4)).sort((a, b) => b.name.localeCompare(a.name))}
                  onRow={(y) => setYm(`${y}${ym.slice(4)}`)}
                  onMonth={(y, m) => {
                    setYm(`${y}-${String(m + 1).padStart(2, "0")}`);
                    setView("month");
                  }}
                />
              </Panel>
              <Panel title={`${year} by carrier`}>
                <MonthTable label="Carrier" rows={byMonth(inYear, carrierOf)} />
              </Panel>
              <Panel title={`${year} by recruiter`}>
                <MonthTable label="Recruiter" rows={byMonth(inYear, recruiterOf)} />
              </Panel>
            </>
          )}
          {view === "month" && month.length > 0 && (
            <div className="grid gap-4 items-start lg:grid-cols-2">
              <Panel title="By recruiter">
                <CountTable label="Recruiter" list={month} pick={recruiterOf} />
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
            <DriversTable list={shown} />
          </Panel>

          <p className="text-[13px] leading-relaxed text-[var(--cpm-text-dim)] max-w-[80ch]">
            A driver counts in the month of their orientation day (column J). If that is empty, the date comes from the notes or the submission day and shows as “about”.
            {undated > 0 && ` ${undated} without any date ${undated === 1 ? "is" : "are"} not in the reports.`}
            {!draft && saved.updatedAt && ` Last loaded ${new Date(saved.updatedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}.`}
          </p>
        </>
      )}
    </div>
  );
}
