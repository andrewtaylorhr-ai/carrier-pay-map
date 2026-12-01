"use client";

import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { AlertTriangle, ChevronLeft, ChevronRight, FileText, Lock, Plus, Upload, X } from "lucide-react";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { downloadStatementsDocx } from "@/lib/statements-docx";
import { monthLabel, shiftMonth } from "@/lib/tracker";
import {
  EMPTY_STATEMENTS,
  STATEMENTS_KEY,
  STATEMENTS_OWNER,
  amount,
  buildStatement,
  emptySheet,
  newId,
  paidText,
  parsePaySheet,
  workDaysIn,
  type SheetMonth,
  type SheetRow,
  type StatementSettings,
} from "@/lib/statements";
import type { RecruiterTeam } from "@/lib/carriers/types";

const TEAMS: { key: RecruiterTeam; label: string }[] = [
  { key: "uzbek", label: "Uzbek team (UZS)" },
  { key: "philippines", label: "Philippines team (USD)" },
];

// statements are paid for the month that just ended
const lastMonth = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const todayISO = () => new Date().toISOString().slice(0, 10);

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
  const [settings, setSettings] = useLocalStorageState<StatementSettings>(STATEMENTS_KEY, EMPTY_STATEMENTS);
  const [ym, setYm] = useState(lastMonth);
  const [team, setTeam] = useState<RecruiterTeam>("uzbek");
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<string[]>([]); // what the last Excel load found
  const fileRef = useRef<HTMLInputElement>(null);

  const uz = team === "uzbek";
  const sheet: SheetMonth = settings.months[ym]?.[team] ?? emptySheet();
  const prevYm = shiftMonth(ym, -1);
  const prev = settings.months[prevYm]?.[team];
  const stmtDate = sheet.date || todayISO();

  const setSheet = (fn: (s: SheetMonth) => SheetMonth) =>
    setSettings((p) => ({ ...p, months: { ...p.months, [ym]: { ...p.months[ym], [team]: fn(p.months[ym]?.[team] ?? emptySheet()) } } }));
  const setRow = (id: string, patch: Partial<SheetRow>) => setSheet((s) => ({ ...s, rows: s.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));

  const statements = sheet.rows.map((r) => buildStatement(r, ym, sheet, team));
  const totalPaid = statements.reduce((t, s) => t + s.paid, 0);
  const warnings = [
    ...(uz && sheet.rows.length && !sheet.rate ? ["Type the exchange rate (UZS per $1) for this month."] : []),
    ...(sheet.rows.some((r) => !r.name.trim()) ? ["A row has no name."] : []),
    ...notes,
  ];

  const number = (id: string) => `RS-${ym.replace("-", "")}-${uz ? "UZ" : "PH"}-${String(sheet.rows.findIndex((r) => r.id === id) + 1).padStart(2, "0")}`;

  const word = async (ids: string[]) => {
    const docs = statements.filter((s) => ids.includes(s.row.id) && s.row.name.trim()).map((s) => ({ s, no: number(s.row.id) }));
    if (!docs.length) return;
    const file = docs.length === 1 ? `Statement ${docs[0].s.row.name} ${monthLabel(ym)}.docx` : `Statements ${uz ? "UZ" : "PH"} ${monthLabel(ym)}.docx`;
    setSaving(true);
    try {
      await downloadStatementsDocx(file, docs, ym, stmtDate, team);
    } finally {
      setSaving(false);
    }
  };

  // last month's people and base pay, with this month's numbers blank
  const startFromPrev = () =>
    prev &&
    setSheet((s) => ({ ...s, rate: s.rate ?? prev.rate, rows: prev.rows.map((r) => ({ id: newId(), name: r.name, base: r.base, rate: r.rate })) }));

  const loadExcel = async (file: File) => {
    const wb = XLSX.read(await file.arrayBuffer());
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const got = parsePaySheet(grid);
    if (!got || !got.rows.length) {
      setNotes([`Couldn't find the pay table in ${file.name}. The first sheet needs a header row with Names and Base Pay.`]);
      return;
    }
    if (sheet.rows.length && !window.confirm(`Replace the ${sheet.rows.length} rows on ${monthLabel(ym)} with the ${got.rows.length} in ${file.name}?`)) return;
    const next: SheetMonth = { ...sheet, rows: got.rows, workDays: got.workDays ?? sheet.workDays, rate: uz ? got.rate ?? sheet.rate : undefined };
    setSheet(() => next);
    const off = got.rows.flatMap((r) => {
      const want = got.beingPaid[r.id];
      if (want == null) return [];
      const s = buildStatement(r, ym, next, team);
      return Math.abs(s.paid - want) > 0.05 ? [`${r.name}: the sheet says ${amount(want)}, this page works out ${amount(s.paid)}.`] : [];
    });
    setNotes(off.length ? off : [`Loaded ${got.rows.length} rows from ${file.name}. Every Being Paid matches the sheet.`]);
  };

  const cols = uz ? 11 : 10;
  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} px-4 py-3 flex items-center gap-3 flex-wrap`}>
        <div className="flex items-center gap-1">
          <button type="button" className="ghostBtn !px-2" onClick={() => { setYm((m) => shiftMonth(m, -1)); setNotes([]); }} aria-label="Previous month">
            <ChevronLeft size={15} />
          </button>
          <span className="text-[13px] font-semibold text-[var(--cpm-text)] w-[130px] text-center">{monthLabel(ym)}</span>
          <button type="button" className="ghostBtn !px-2" onClick={() => { setYm((m) => shiftMonth(m, 1)); setNotes([]); }} aria-label="Next month">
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
                setNotes([]);
              }}
              className={`px-3 h-7 rounded-md text-[12px] font-semibold ${team === t.key ? "bg-[var(--cpm-accent)] text-[var(--cpm-accent-ink)]" : "text-[var(--cpm-text-dim)]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {uz && (
          <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
            Exchange rate
            <NumIn value={sheet.rate} placeholder="UZS" width={90} onChange={(v) => setSheet((s) => ({ ...s, rate: v }))} />
          </label>
        )}
        <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
          Work days
          <NumIn value={sheet.workDays} placeholder={String(workDaysIn(ym))} width={56} onChange={(v) => setSheet((s) => ({ ...s, workDays: v }))} />
        </label>
        <label className="text-[12px] text-[var(--cpm-text-dim)] flex items-center gap-1.5">
          Statement date
          <input
            type="date"
            className={`${inputCls} !w-[130px] !text-left`}
            value={sheet.date ?? ""}
            onChange={(e) => setSheet((s) => ({ ...s, date: e.target.value || undefined }))}
          />
        </label>
        <div className="ml-auto flex gap-2">
          <button type="button" className="ghostBtn" onClick={() => fileRef.current?.click()} title="Load the month's payroll sheet (.xlsx)">
            <Upload size={14} /> Load Excel
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) loadExcel(f);
            }}
          />
          <button type="button" className="primaryBtn" onClick={() => word(sheet.rows.map((r) => r.id))} disabled={!sheet.rows.length || saving}>
            <FileText size={14} /> {saving ? "Making the file…" : "Download all (Word)"}
          </button>
        </div>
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
              <th className={`${th} !text-left`}>Names</th>
              <th className={th}>Work days</th>
              {uz && (
                <th className={th} title="Blank = the month's exchange rate. Type 1 when the base is already in UZS.">
                  e.r.
                </th>
              )}
              <th className={th}>Minutes late</th>
              <th className={th}>Unpaid days</th>
              <th className={th}>Charges</th>
              <th className={th}>Base pay</th>
              <th className={th}>Commission</th>
              <th className={th}>Being paid {uz ? "UZS" : "USD"}</th>
              <th className={th} title="Ticked when paid">
                Paid
              </th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {statements.map((s) => {
              const r = s.row;
              return (
                <tr key={r.id} className="border-t border-[var(--cpm-border)]">
                  <td className={`${td} !text-left`}>
                    <input
                      className={`${inputCls} !w-[250px] !text-left font-semibold`}
                      value={r.name}
                      placeholder="Full name"
                      onChange={(e) => setRow(r.id, { name: e.target.value })}
                    />
                  </td>
                  <td className={td}>{s.workDays}</td>
                  {uz && (
                    <td className={td}>
                      <NumIn value={r.rate} placeholder={sheet.rate ? String(sheet.rate) : "—"} onChange={(v) => setRow(r.id, { rate: v })} width={70} />
                    </td>
                  )}
                  <td className={td}>
                    <NumIn value={r.late} placeholder="0" onChange={(v) => setRow(r.id, { late: v })} width={60} />
                  </td>
                  <td className={td}>
                    <NumIn value={r.unpaid} placeholder="0" onChange={(v) => setRow(r.id, { unpaid: v })} width={56} />
                  </td>
                  <td className={td}>
                    <NumIn value={r.charges} placeholder="0" onChange={(v) => setRow(r.id, { charges: v })} width={70} />
                  </td>
                  <td className={td} title={s.inLocal ? "In UZS (e.r. 1)" : "In USD"}>
                    <NumIn value={r.base} placeholder="0" onChange={(v) => setRow(r.id, { base: v })} width={s.inLocal ? 100 : 76} />
                  </td>
                  <td className={td}>
                    <NumIn value={r.commission} placeholder="0" onChange={(v) => setRow(r.id, { commission: v })} width={76} />
                  </td>
                  <td className={`${td} font-semibold`}>{uz ? amount(s.paid) : paidText(s, team)}</td>
                  <td className={`${td} !text-center`}>
                    <input type="checkbox" checked={!!r.done} onChange={(e) => setRow(r.id, { done: e.target.checked || undefined })} aria-label={`${r.name} paid`} />
                  </td>
                  <td className={td}>
                    <div className="flex gap-1 justify-end">
                      <button
                        type="button"
                        className="ghostBtn !py-0.5 !px-2 !text-[12px]"
                        onClick={() => word([r.id])}
                        disabled={saving || !r.name.trim()}
                        title={`Download ${r.name || "this"} statement as a Word file`}
                      >
                        <FileText size={13} /> Word
                      </button>
                      <button
                        type="button"
                        className="ghostBtn !py-0.5 !px-1.5"
                        onClick={() => window.confirm(`Remove ${r.name || "this row"} from ${monthLabel(ym)}?`) && setSheet((x) => ({ ...x, rows: x.rows.filter((y) => y.id !== r.id) }))}
                        aria-label="Remove row"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!statements.length && (
              <tr>
                <td colSpan={cols} className="px-4 py-6 text-center text-[13px] text-[var(--cpm-text-faint)]">
                  <div className="flex flex-col items-center gap-2">
                    No rows for {monthLabel(ym)} yet. Load the payroll sheet from Excel, or add the recruiters.
                    {prev?.rows.length ? (
                      <button type="button" className="ghostBtn" onClick={startFromPrev}>
                        Start from {monthLabel(prevYm)} ({prev.rows.length} people, same base pay)
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            )}
            {statements.length > 0 && (
              <tr className="border-t-2 border-[var(--cpm-border-strong)] font-bold">
                <td className={`${td} !text-left`}>Total ({statements.length})</td>
                <td className={td} colSpan={uz ? 7 : 6} />
                <td className={td}>{uz ? amount(totalPaid) : `$${amount(totalPaid)}`}</td>
                <td className={td} colSpan={2} />
              </tr>
            )}
          </tbody>
        </table>
        <div className="px-3 py-2 border-t border-[var(--cpm-border)]">
          <button type="button" className="ghostBtn !text-[12px]" onClick={() => setSheet((s) => ({ ...s, rows: [...s.rows, { id: newId(), name: "" }] }))}>
            <Plus size={13} /> Add recruiter
          </button>
        </div>
      </section>
      <p className="text-[11.5px] text-[var(--cpm-text-faint)] -mt-2">
        Being paid = e.r. × (base − base ÷ work days × unpaid days − base ÷ work days ÷ 480 × minutes late + commission − charges). Pay is kept only in this
        browser and this page is only shown to you.
      </p>
    </div>
  );
}
