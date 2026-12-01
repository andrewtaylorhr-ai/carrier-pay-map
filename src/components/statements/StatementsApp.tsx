"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronLeft, ChevronRight, Lock, Printer } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { BASE_PATH } from "@/lib/basePath";
import { EMPTY_TRACKER, monthLabel, shiftMonth, toMondayWeeks, type TrackerData } from "@/lib/tracker";
import {
  AFTER_TIERS,
  DEFAULT_FIX,
  EMPTY_STATEMENTS,
  HIRE_TIERS,
  MINUTES_PER_DAY,
  PH_FIX,
  STATEMENTS_KEY,
  STATEMENTS_OWNER,
  amount,
  buildStatement,
  emptyMonth,
  money,
  ordinal,
  workDaysIn,
  type MonthSetting,
  type PayMode,
  type RecruiterSetting,
  type Statement,
  type StatementSettings,
} from "@/lib/statements";
import type { RecruiterTeam } from "@/lib/carriers/types";

const TEAMS: { key: RecruiterTeam; label: string }[] = [
  { key: "uzbek", label: "Uzbek team (UZS)" },
  { key: "philippines", label: "Philippines team (USD)" },
];

const MODES: { key: PayMode; label: string }[] = [
  { key: "auto", label: "Hire (PAM = flat $200)" },
  { key: "hire", label: "Hire, even if PAM" },
  { key: "flat", label: "Flat amount instead" },
  { key: "extra", label: "Hire + extra amount" },
  { key: "none", label: "Not paid this month" },
];

// statements are paid for the month that just ended
const lastMonth = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

const card = "rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]";
const th = "px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-[var(--cpm-text-faint)] whitespace-nowrap";
const td = "px-2 py-1 text-right text-[12.5px] text-[var(--cpm-text)] whitespace-nowrap tabular-nums";
const inputCls =
  "w-[72px] text-right bg-[var(--cpm-panel-alt)] border border-[var(--cpm-border)] rounded px-1.5 py-0.5 text-[12.5px] text-[var(--cpm-text)] outline-none focus:border-[var(--cpm-accent)]";

// A number box that saves blank as "not set".
function NumIn({ value, placeholder, onChange, width }: { value: number | undefined; placeholder?: string; onChange: (v: number | undefined) => void; width?: number }) {
  return (
    <input
      type="number"
      className={inputCls}
      style={width ? { width } : undefined}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
    />
  );
}

export function StatementsApp() {
  const cloud = useCloud();
  const owner = cloud.email.toLowerCase() === STATEMENTS_OWNER;
  if (cloud.status === "loading") return <p className="text-[13px] text-[var(--cpm-text-faint)]">Checking sign-in…</p>;
  if (!owner)
    return (
      <div className={`${card} px-4 py-8 text-center text-[13px] text-[var(--cpm-text-dim)] flex flex-col items-center gap-2`}>
        <Lock size={18} />
        {cloud.email ? "This page is only for the owner of the account." : "Sign in to see the recruiter statements."}
      </div>
    );
  return <Statements />;
}

function Statements() {
  const { recruiters, getRecruiterTeam, getRecruiterStatus } = useCarrierMap();
  const [data] = useLocalStorageState<TrackerData>("cdlPayMapTracker", EMPTY_TRACKER, {
    migrate: (raw) => toMondayWeeks(raw as TrackerData),
  });
  const [settings, setSettings] = useLocalStorageState<StatementSettings>(STATEMENTS_KEY, EMPTY_STATEMENTS);
  const [ym, setYm] = useState(lastMonth);
  const [team, setTeam] = useState<RecruiterTeam>("uzbek");
  const [open, setOpen] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string[] | null>(null);

  const month: MonthSetting = settings.months[ym] ?? emptyMonth();
  const rows = data.months[ym] || {};
  const rate = team === "uzbek" ? month.rate ?? null : null;
  const stmtDate = month.date || todayISO();

  const setMonth = (fn: (m: MonthSetting) => MonthSetting) =>
    setSettings((prev) => ({ ...prev, months: { ...prev.months, [ym]: fn(prev.months[ym] ?? emptyMonth()) } }));
  const setRec = (name: string, patch: Partial<RecruiterSetting>) =>
    setMonth((m) => ({ ...m, recruiters: { ...m.recruiters, [name]: { ...m.recruiters[name], ...patch } } }));
  const fixOf = (name: string) => settings.fix[name] ?? DEFAULT_FIX[name] ?? (getRecruiterTeam(name) === "philippines" ? PH_FIX : 0);

  // this team's recruiters: everyone active, plus anyone with numbers this month
  const names = useMemo(() => {
    const all = new Set([...recruiters.filter((r) => getRecruiterStatus(r) !== "inactive"), ...Object.keys(rows)]);
    return [...all].filter((r) => getRecruiterTeam(r) === team).sort((a, b) => a.localeCompare(b));
  }, [recruiters, rows, team, getRecruiterTeam, getRecruiterStatus]);

  const statements = names.map((r) => buildStatement(r, ym, rows[r], fixOf(r), month, rate));
  const byName = new Map(statements.map((s) => [s.recruiter, s]));
  const total = statements.reduce((t, s) => ({ usd: t.usd + s.total, paid: t.paid + s.paid }), { usd: 0, paid: 0 });
  const noTeam = Object.keys(rows).filter((r) => !getRecruiterTeam(r) && Object.values(rows[r].hireNotes || {}).flat().length);
  const warnings = [
    ...(team === "uzbek" && !month.rate ? ["Type the exchange rate (UZS per $1) for this month."] : []),
    ...statements.filter((s) => s.missingNames).map((s) => `${s.recruiter}: ${s.missingNames} hire(s) in the Daily Tracker without the driver written down, so they aren't paid. Add the drivers' names there.`),
    ...statements.filter((s) => s.lines.length && !s.fix).map((s) => `${s.recruiter} has no Fix.`),
    ...statements.flatMap((s) => s.lines.filter((l) => l.type === "FLAT" && !l.amount).map((l) => `${s.recruiter}: ${l.hire?.driver} is set to a flat amount but no amount is typed.`)),
    ...noTeam.map((r) => `${r} has hires but no team, so isn't on either list. Set their team in Team Overview.`),
  ];

  const number = (name: string) => `RS-${ym.replace("-", "")}-${String(names.indexOf(name) + 1).padStart(2, "0")}`;

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done, { once: true });
    const t = setTimeout(() => window.print(), 300); // let the logo load
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  const openS = open ? byName.get(open) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <style>{PAPER_CSS}</style>

      <section className={`${card} px-4 py-3 flex items-center gap-3 flex-wrap`}>
        <div className="flex items-center gap-1">
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, -1))} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <span className="text-[13px] font-semibold text-[var(--cpm-text)] w-[130px] text-center">{monthLabel(ym)}</span>
          <button type="button" className="ghostBtn !px-2" onClick={() => setYm((m) => shiftMonth(m, 1))} aria-label="Next month">
            <ChevronRight size={15} />
          </button>
        </div>
        <div className="flex rounded-lg border border-[var(--cpm-border)] bg-[var(--cpm-panel-alt)] p-0.5">
          {TEAMS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTeam(t.key);
                setOpen(null);
              }}
              className={`px-3 h-7 rounded-md text-[12px] font-semibold ${team === t.key ? "bg-[var(--cpm-accent)] text-[var(--cpm-accent-ink)]" : "text-[var(--cpm-text-dim)]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {team === "uzbek" && (
          <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
            Exchange rate
            <NumIn value={month.rate} placeholder="UZS" width={90} onChange={(v) => setMonth((m) => ({ ...m, rate: v }))} />
          </label>
        )}
        <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
          Work days
          <NumIn value={month.workDays} placeholder={String(workDaysIn(ym))} width={56} onChange={(v) => setMonth((m) => ({ ...m, workDays: v }))} />
        </label>
        <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
          Statement date
          <input
            type="date"
            className={`${inputCls} !w-[130px] !text-left`}
            value={month.date ?? ""}
            onChange={(e) => setMonth((m) => ({ ...m, date: e.target.value || undefined }))}
          />
        </label>
        <button type="button" className="primaryBtn ml-auto" onClick={() => setPrinting(names)} disabled={!names.length}>
          <Printer size={14} /> Print all / PDF
        </button>
      </section>

      {warnings.length > 0 && (
        <section className="rounded-xl border border-[#f5b971] bg-[rgba(245,185,113,0.12)] px-4 py-2.5 text-[12.5px] text-[var(--cpm-text)]">
          <div className="flex items-center gap-1.5 font-semibold mb-1">
            <AlertTriangle size={14} /> Check before paying
          </div>
          <ul className="list-disc pl-5 flex flex-col gap-0.5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${card} overflow-x-auto`}>
        <table className="w-full">
          <thead>
            <tr className="border-b border-[var(--cpm-border)]">
              <th className={`${th} !text-left`}>Recruiter</th>
              <th className={th}>Fix $</th>
              <th className={th} title="Blank = the days marked Absent in the Daily Tracker">
                Unpaid days
              </th>
              <th className={th}>Late min</th>
              <th className={th}>Charges $</th>
              {team === "philippines" && <th className={th}>Commission $</th>}
              <th className={th}>Hires</th>
              <th className={th}>Hire pay</th>
              <th className={th}>Total USD</th>
              {rate != null && <th className={th}>Being paid UZS</th>}
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {statements.map((s) => {
              const set = month.recruiters[s.recruiter] ?? {};
              return (
                <tr key={s.recruiter} className={`border-t border-[var(--cpm-border)] ${open === s.recruiter ? "bg-[var(--cpm-panel-alt)]" : ""}`}>
                  <td className={`${td} !text-left font-semibold`}>
                    <button type="button" className="hover:underline" onClick={() => setOpen(open === s.recruiter ? null : s.recruiter)}>
                      {s.recruiter}
                    </button>
                  </td>
                  <td className={td}>
                    <NumIn value={s.fix} onChange={(v) => setSettings((p) => ({ ...p, fix: { ...p.fix, [s.recruiter]: v ?? 0 } }))} />
                  </td>
                  <td className={td} title={`${s.absentDays} absent · ${s.lateDays} late in the Daily Tracker`}>
                    <NumIn value={set.unpaid} placeholder={String(s.absentDays)} onChange={(v) => setRec(s.recruiter, { unpaid: v })} width={56} />
                  </td>
                  <td className={td} title={s.lateDays ? `${s.lateDays} day(s) marked Late in the Daily Tracker` : undefined}>
                    <NumIn value={set.late} placeholder="0" onChange={(v) => setRec(s.recruiter, { late: v })} width={60} />
                  </td>
                  <td className={td}>
                    <NumIn value={set.charges} placeholder="0" onChange={(v) => setRec(s.recruiter, { charges: v })} width={64} />
                  </td>
                  {team === "philippines" && (
                    <td className={td}>
                      <NumIn value={set.commission} placeholder="0" onChange={(v) => setRec(s.recruiter, { commission: v })} width={64} />
                    </td>
                  )}
                  <td className={td}>{s.hires || "—"}</td>
                  <td className={td}>{money(s.hirePay)}</td>
                  <td className={`${td} font-semibold`}>{money(s.total)}</td>
                  {rate != null && <td className={`${td} font-semibold`}>{amount(s.paid)}</td>}
                  <td className={td}>
                    <div className="flex gap-1 justify-end">
                      <button type="button" className="ghostBtn !py-0.5 !px-2 !text-[12px]" onClick={() => setOpen(open === s.recruiter ? null : s.recruiter)}>
                        {open === s.recruiter ? "Close" : "View"}
                      </button>
                      <button type="button" className="ghostBtn !py-0.5 !px-2" onClick={() => setPrinting([s.recruiter])} aria-label={`Print ${s.recruiter}`}>
                        <Printer size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!statements.length && (
              <tr>
                <td colSpan={11} className="px-4 py-6 text-center text-[13px] text-[var(--cpm-text-faint)]">
                  No recruiters on this team.
                </td>
              </tr>
            )}
            {statements.length > 0 && (
              <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                <td className={`${td} !text-left`}>Total ({statements.length})</td>
                <td className={td} colSpan={team === "philippines" ? 7 : 6} />
                <td className={td}>{money(total.usd)}</td>
                {rate != null && <td className={td}>{amount(total.paid)}</td>}
                <td className={td} />
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <p className="text-[11.5px] text-[var(--cpm-text-faint)] -mt-2">
        Hires come from the drivers written in the Daily Tracker. Pay settings are kept only in this browser and this page is only shown to you.
      </p>

      {openS && (
        <section className="flex flex-col xl:flex-row gap-4 items-start">
          <div className={`${card} p-3 w-full xl:w-[420px] shrink-0`}>
            <div className="text-[12px] font-bold uppercase tracking-wide text-[var(--cpm-text-faint)] mb-2">{openS.recruiter}&apos;s drivers</div>
            {openS.lines.filter((l) => l.hire).length === 0 && <p className="text-[12.5px] text-[var(--cpm-text-faint)]">No hired drivers written down in the Daily Tracker this month.</p>}
            <div className="flex flex-col gap-2">
              {openS.lines
                .filter((l) => l.hire && l.type !== "BONUS")
                .map((l) => {
                  const h = l.hire!;
                  const set = month.hires[h.key] ?? { mode: "auto" as PayMode };
                  const setHire = (p: Partial<typeof set>) => setMonth((m) => ({ ...m, hires: { ...m.hires, [h.key]: { ...set, ...p } } }));
                  return (
                    <div key={h.key} className="rounded-lg border border-[var(--cpm-border)] px-2.5 py-2 text-[12.5px]">
                      <div className="flex gap-2">
                        <b className="text-[var(--cpm-text)]">{h.driver}</b>
                        <span className="text-[var(--cpm-text-dim)] truncate">
                          {h.company}
                          {h.account ? ` · ${h.account}` : ""} · day {h.day}
                        </span>
                      </div>
                      <div className="flex gap-1.5 mt-1.5 items-center flex-wrap">
                        <select className={`${inputCls} !w-auto !text-left`} value={set.mode} onChange={(e) => setHire({ mode: e.target.value as PayMode })}>
                          {MODES.map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        {(set.mode === "flat" || set.mode === "extra") && (
                          <NumIn value={set.amount} placeholder="$" onChange={(v) => setHire({ amount: v })} width={70} />
                        )}
                        <input
                          className={`${inputCls} !w-[120px] !text-left`}
                          placeholder="Note"
                          value={set.note ?? ""}
                          onChange={(e) => setHire({ note: e.target.value || undefined })}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
          <div className="overflow-x-auto w-full">
            <Paper s={openS} no={number(openS.recruiter)} ym={ym} date={stmtDate} rate={rate} />
          </div>
        </section>
      )}

      {/* printed straight from <body>, so nothing else on the page moves it */}
      {printing &&
        createPortal(
          <div className="stmt-print">
            {printing.map((r) => {
              const s = byName.get(r);
              return s ? <Paper key={r} s={s} no={number(r)} ym={ym} date={stmtDate} rate={rate} /> : null;
            })}
          </div>,
          document.body
        )}
    </div>
  );
}

// One statement page, laid out like the old generator (and the GTS driver
// Pay Settlement it copied).
function Paper({ s, no, ym, date, rate }: { s: Statement; no: string; ym: string; date: string; rate: number | null }) {
  const drivers = s.lines.filter((l) => l.hire);
  const commission = s.lines.filter((l) => !l.hire);
  const byDriver: { key: string; lines: typeof s.lines }[] = [];
  for (const l of drivers) {
    const last = byDriver[byDriver.length - 1];
    if (last && last.key === l.hire!.key) last.lines.push(l);
    else byDriver.push({ key: l.hire!.key, lines: [l] });
  }
  const sub = (ls: typeof s.lines) => ls.reduce((t, l) => t + l.amount, 0);
  const lineTable = (ls: typeof s.lines) => (
    <table>
      <thead>
        <tr>
          <th style={{ width: 110 }}>Payment Type</th>
          <th>Description</th>
          <th className="num" style={{ width: 90 }}>
            Payment
          </th>
          <th style={{ width: 140 }}>Note</th>
        </tr>
      </thead>
      <tbody>
        {ls.map((l, i) => (
          <tr key={i}>
            <td>{l.type}</td>
            <td>{l.desc}</td>
            <td className="num">{money(l.amount)}</td>
            <td>{l.note}</td>
          </tr>
        ))}
        <tr className="sub">
          <td colSpan={2} />
          <td className="amt">{money(sub(ls))}</td>
          <td />
        </tr>
      </tbody>
    </table>
  );
  const neg = (v: number) => (v < 0 ? "neg" : undefined);
  return (
    <div className="stmt-page">
      <div className="top">
        <img className="logo" src={`${BASE_PATH}/logos/class-a.png`} alt="Class A Recruiting" />
        <div className="title">Recruiter Pay Statement</div>
        <div className="co">
          Period
          <br />
          <b>
            {fmtDate(`${ym}-01`)} – {fmtDate(monthEnd(ym))}
          </b>
        </div>
      </div>
      <div className="idline">
        <span>Statement {no}</span>
        <span>{fmtDate(date)}</span>
        <span>Recruiter {s.recruiter}</span>
      </div>
      <div className="sum">
        <table>
          <tbody>
            <tr>
              <td>Base pay (Fix)</td>
              <td>{money(s.fix)}</td>
            </tr>
            <tr>
              <td>Unpaid days ({s.unpaid})</td>
              <td className={neg(s.unpaidDed)}>{money(s.unpaidDed)}</td>
            </tr>
            <tr>
              <td>Late ({s.late} min)</td>
              <td className={neg(s.lateDed)}>{money(s.lateDed)}</td>
            </tr>
            <tr>
              <td>Commission (hire pay)</td>
              <td>{money(s.hirePay)}</td>
            </tr>
            <tr>
              <td>Charges</td>
              <td className={neg(s.charges)}>{money(s.charges)}</td>
            </tr>
            <tr className="tot">
              <td>Total (USD)</td>
              <td>
                <b>{money(s.total)}</b>
              </td>
            </tr>
          </tbody>
        </table>
        <table>
          <tbody>
            <tr>
              <td>Work days</td>
              <td>{s.workDays}</td>
            </tr>
            <tr>
              <td>Unpaid days</td>
              <td>{s.unpaid}</td>
            </tr>
            <tr>
              <td>Minutes late</td>
              <td>{s.late}</td>
            </tr>
            <tr>
              <td>Day rate</td>
              <td>{money(s.dayRate)}</td>
            </tr>
            {rate != null ? (
              <>
                <tr>
                  <td>Exchange rate</td>
                  <td>{rate.toLocaleString("en-US")} UZS</td>
                </tr>
                <tr className="tot">
                  <td>Being Paid</td>
                  <td>
                    <b>{amount(s.paid)} UZS</b>
                  </td>
                </tr>
              </>
            ) : (
              <>
                <tr>
                  <td>&nbsp;</td>
                  <td />
                </tr>
                <tr className="tot">
                  <td>Being Paid</td>
                  <td>
                    <b>{money(s.total)}</b>
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      <h4>{drivers.length ? "Hire Pay by Driver" : "Commission"}</h4>
      {byDriver.map((d) => {
        const h = d.lines[0].hire!;
        return (
          <div className="drv" key={d.key}>
            <div className="h">
              <u>
                {h.driver}
                {h.company ? ` — ${h.company}` : ""}
                {h.account ? `, ${h.account}` : ""}
              </u>
              <u>Hired {fmtDate(`${ym}-${String(h.day).padStart(2, "0")}`)}</u>
            </div>
            {lineTable(d.lines)}
          </div>
        );
      })}
      {commission.length > 0 && (
        <div className="drv">
          {drivers.length > 0 && (
            <div className="h">
              <b>Commission</b>
            </div>
          )}
          {lineTable(commission)}
        </div>
      )}
      {!s.lines.length && <div className="empty">{drivers.length ? "" : "No drivers on this statement."}</div>}

      <div className="grand">
        <span />
        <span>{money(s.hirePay)}</span>
        <span>Drivers {drivers.filter((l) => l.type !== "BONUS").length}</span>
        <span>New hires {s.hires}</span>
      </div>

      <div className="foot">
        Monthly pay = base pay (Fix) + hire pay. Hire pay adds up by hire number in the month:{" "}
        {HIRE_TIERS.map((r, i) => `${ordinal(i + 1)} ${money(r)}`).join(" · ")} · each hire after that {money(AFTER_TIERS)}. PAM drivers are paid a flat $200.00 each and
        do not count as hires. Unpaid days are deducted at the day rate (Fix ÷ work days); late minutes at the day rate ÷ {MINUTES_PER_DAY}.{" "}
        {rate != null ? "Paid in UZS at the exchange rate shown." : "Paid in USD."} Questions about this statement? Contact payroll.
      </div>
    </div>
  );
}

// The paper is always white like the printed page, whatever the app theme.
const PAPER_CSS = `
.stmt-page { --ink:#111; --muted:#555; --line:#222; --soft:#e6e6e6; --negc:#b42318;
  background:#fff; color:var(--ink); width:8.5in; min-height:11in; padding:.55in .6in; margin:0 auto;
  box-shadow:0 1px 4px rgba(0,0,0,.15); font:13px/1.35 Arial, Helvetica, sans-serif; box-sizing:border-box; }
.stmt-page .top { display:grid; grid-template-columns:1fr auto 1fr; align-items:start; }
.stmt-page .logo { max-width:130px; max-height:110px; display:block; }
.stmt-page .title { font-size:20px; font-weight:bold; text-align:center; }
.stmt-page .co { text-align:right; font-size:11px; color:var(--muted); }
.stmt-page .co b { color:var(--ink); }
.stmt-page .idline { display:grid; grid-template-columns:1fr auto 1fr; margin:34px 0 12px; font-size:15px; font-weight:bold; }
.stmt-page .idline span:nth-child(2) { font-weight:normal; }
.stmt-page .idline span:last-child { text-align:right; }
.stmt-page .sum { display:grid; grid-template-columns:1fr 1fr; gap:40px; margin-left:40px; }
.stmt-page .sum table { width:100%; border-collapse:collapse; font-size:12px; }
.stmt-page .sum td { padding:3px 0; font-weight:bold; }
.stmt-page .sum td:last-child { text-align:right; font-weight:normal; }
.stmt-page .sum tr.tot td { border-top:1.5px solid var(--line); font-weight:bold; }
.stmt-page h4 { font-size:18px; margin:22px 0 4px; border-bottom:1.5px solid var(--line); padding-bottom:3px; font-weight:bold; }
.stmt-page .drv { margin:14px 0 0 40px; font-size:12px; }
.stmt-page .drv .h { display:flex; justify-content:space-between; gap:14px; }
.stmt-page .drv table { width:100%; border-collapse:collapse; margin-top:3px; }
.stmt-page .drv th { text-align:left; font-weight:bold; padding:2px 4px; }
.stmt-page .drv td { padding:2px 4px; }
.stmt-page .num { text-align:right !important; }
.stmt-page .drv .sub td { font-weight:bold; }
.stmt-page .drv .sub td.amt { border-top:1px solid var(--line); text-align:right; }
.stmt-page .neg { color:var(--negc); }
.stmt-page .grand { display:grid; grid-template-columns:1fr auto auto auto; gap:24px; margin:10px 0 0 40px; padding-top:4px;
  border-top:1.5px solid var(--line); font-weight:bold; font-size:14px; }
.stmt-page .foot { margin-top:40px; font-size:10px; color:var(--muted); border-top:1px solid var(--soft); padding-top:8px; }
.stmt-page .empty { margin:20px 40px; color:var(--muted); font-style:italic; }
.stmt-print { display:none; }
@media print {
  @page { size:letter; margin:0; }
  body > *:not(.stmt-print) { display:none !important; }
  body { background:#fff !important; }
  .stmt-print { display:block; width:8.5in; }
  .stmt-print .stmt-page { box-shadow:none; margin:0; height:11in; overflow:hidden; break-after:page; }
}
`;
