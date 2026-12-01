// Recruiter pay statements, worked out like the monthly payroll sheet:
//   Being Paid = e.r. × (Base − Base/WorkDays × UnpaidDays
//                        − Base/WorkDays/480 × MinutesLate + Commission − Charges)
// One row per recruiter, typed on the page or loaded from the sheet itself.
// Commission is a typed amount (there's no per-driver hire pay any more).
// The Uzbek team is paid in UZS at the month's exchange rate; a row with
// e.r. 1 has its base typed in UZS already. The Philippines team is paid in USD.
// The rows hold everyone's pay, so they're kept only in this browser
// (STATEMENTS_KEY isn't a shared key) and the page is shown only to the owner.
import type { RecruiterTeam } from "@/lib/carriers/types";

export const STATEMENTS_KEY = "cpm_pay_sheets";
export const STATEMENTS_OWNER = "andrewtaylorhr@gmail.com";
export const MINUTES_PER_DAY = 480;

export interface SheetRow {
  id: string;
  name: string;
  rate?: number; // e.r. for this row only (blank = the month's rate)
  late?: number; // minutes late
  unpaid?: number; // unpaid days
  charges?: number;
  base?: number;
  commission?: number;
  done?: boolean; // ticked as paid
}

export interface SheetMonth {
  rate?: number; // UZS per USD
  workDays?: number; // blank = Mon-Sat days in the month
  date?: string; // statement date, YYYY-MM-DD
  rows: SheetRow[];
}

export interface StatementSettings {
  months: Record<string, Partial<Record<RecruiterTeam, SheetMonth>>>; // "YYYY-MM" -> team -> sheet
}

export const EMPTY_STATEMENTS: StatementSettings = { months: {} };
export const emptySheet = (): SheetMonth => ({ rows: [] });
export const newId = () => Math.random().toString(36).slice(2, 10);

export interface Statement {
  row: SheetRow;
  workDays: number;
  rate: number; // 1 = no conversion
  inLocal: boolean; // base and commission typed in UZS (e.r. 1 on the Uzbek team)
  base: number;
  dayRate: number;
  unpaid: number;
  late: number;
  unpaidDed: number;
  lateDed: number;
  commission: number;
  charges: number;
  total: number; // before the exchange rate
  paid: number; // in the team's currency
}

const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);

// Mon-Sat days in the month (Sundays off): 25 for November 2026.
export function workDaysIn(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  let c = 0;
  for (let d = 1; d <= last; d++) if (new Date(y, m - 1, d).getDay() !== 0) c++;
  return c;
}

export function buildStatement(row: SheetRow, ym: string, sheet: SheetMonth, team: RecruiterTeam): Statement {
  const workDays = n(sheet.workDays) || workDaysIn(ym);
  const rate = team === "uzbek" ? n(row.rate) || n(sheet.rate) || 1 : 1;
  const base = n(row.base);
  const dayRate = workDays ? base / workDays : 0;
  const unpaid = n(row.unpaid);
  const late = n(row.late);
  const unpaidDed = -dayRate * unpaid;
  const lateDed = (-dayRate / MINUTES_PER_DAY) * late;
  const commission = n(row.commission);
  const charges = -Math.abs(n(row.charges));
  const total = base + unpaidDed + lateDed + commission + charges;
  return {
    row,
    workDays,
    rate,
    inLocal: team === "uzbek" && rate === 1,
    base,
    dayRate,
    unpaid,
    late,
    unpaidDed,
    lateDed,
    commission,
    charges,
    total,
    paid: Math.round(total * rate * 100) / 100,
  };
}

export const money = (v: number) => {
  const s = `$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return v < 0 ? `(${s})` : s;
};
export const amount = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// an amount before the exchange rate: dollars, or UZS for an e.r. 1 row
export const pay = (s: Statement, v: number) => (s.inLocal ? `${v < 0 ? "(" : ""}${amount(Math.abs(v))} UZS${v < 0 ? ")" : ""}` : money(v));
// what's paid out, in the team's currency
export const paidText = (s: Statement, team: RecruiterTeam) => (team === "uzbek" ? `${amount(s.paid)} UZS` : money(s.paid));

// Reads the payroll sheet (Names, Work days, e.r, Minutes late, Unpaid days,
// Charges, Base Pay, Comission, Being Paid). Only those columns are read, so
// anything else in the file (bank details etc.) is never stored.
export interface ImportedSheet {
  workDays?: number;
  rate?: number;
  rows: SheetRow[];
  beingPaid: Record<string, number>; // row id -> the sheet's own Being Paid, to check against
}

const num = (v: unknown): number | undefined => {
  if (typeof v === "number") return isFinite(v) ? v : undefined;
  if (typeof v === "string" && v.trim() !== "") {
    const x = Number(v.replace(/[,\s$]/g, ""));
    return isFinite(x) ? x : undefined;
  }
  return undefined;
};

export function parsePaySheet(grid: unknown[][]): ImportedSheet | null {
  const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const headerAt = grid.findIndex((r) => r.some((c) => /^names?$/.test(norm(c))) && r.some((c) => norm(c).startsWith("base")));
  if (headerAt < 0) return null;
  const head = grid[headerAt].map(norm);
  const col = (test: (h: string) => boolean) => head.findIndex(test);
  const c = {
    name: col((h) => /^names?$/.test(h)),
    days: col((h) => h.startsWith("work day")),
    rate: col((h) => h === "e.r" || h === "e.r." || h === "er" || h.startsWith("exchange")),
    late: col((h) => h.includes("late")),
    unpaid: col((h) => h.startsWith("unpaid")),
    charges: col((h) => h.startsWith("charge")),
    base: col((h) => h.startsWith("base")),
    commission: col((h) => h.startsWith("com")),
    paid: col((h) => h.startsWith("being paid") || h === "final"),
  };
  const at = (r: unknown[], i: number) => (i < 0 ? undefined : num(r[i]));

  const rows: SheetRow[] = [];
  const beingPaid: Record<string, number> = {};
  const days: number[] = [];
  const rates: number[] = [];
  for (const r of grid.slice(headerAt + 1)) {
    const name = String(r[c.name] ?? "").trim();
    if (!name || /^total/i.test(name)) continue;
    const row: SheetRow = {
      id: newId(),
      name,
      rate: at(r, c.rate),
      late: at(r, c.late) || undefined,
      unpaid: at(r, c.unpaid) || undefined,
      charges: at(r, c.charges) || undefined,
      base: at(r, c.base),
      commission: at(r, c.commission) || undefined,
    };
    const d = at(r, c.days);
    if (d) days.push(d);
    if (row.rate) rates.push(row.rate);
    const p = at(r, c.paid);
    if (p != null) beingPaid[row.id] = p;
    rows.push(row);
  }
  // the rate most rows use is the month's; only the odd ones keep their own
  const common = (xs: number[]) => {
    const m = new Map<number, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const rate = common(rates);
  for (const row of rows) if (row.rate === rate) row.rate = undefined;
  return { workDays: common(days), rate, rows, beingPaid };
}
