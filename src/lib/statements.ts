// Recruiter pay statements: a monthly Fix plus pay for every driver hired,
// taken from the hired drivers written in the Daily Tracker. Same rules as
// the old recruiter-statement.html generator:
// - hire pay adds up by hire number in the month (1st $100, 2nd $200, ...)
//   and every hire after the last tier pays AFTER_TIERS
// - PAM drivers pay a flat $200 each and don't count as hires
// - unpaid days are docked at the day rate (Fix / Mon-Sat work days), late
//   minutes at the day rate / 480 (an 8-hour day)
// - the Uzbek team is paid in UZS at the month's exchange rate, the
//   Philippines team in USD
// The pay settings hold everyone's pay, so they're kept only in this browser
// (STATEMENTS_KEY isn't a shared key) and the page is shown only to the owner.
import { totalHires, type HireNote, type TrackerRow } from "@/lib/tracker";

export const STATEMENTS_KEY = "cpm_statements";
export const STATEMENTS_OWNER = "andrewtaylorhr@gmail.com";

export const HIRE_TIERS = [100, 200, 250, 250, 250, 300];
export const AFTER_TIERS = 300;
export const FLAT_CARRIERS: Record<string, number> = { pam: 200 };
export const MINUTES_PER_DAY = 480;

// Fix from the November pay table; Philippines recruiters are $400 each.
export const DEFAULT_FIX: Record<string, number> = {
  Daniel: 1000,
  Lewis: 900,
  Kate: 600,
  Frank: 500,
  Ron: 500,
  William: 400,
  Alex: 400,
  Jack: 300,
  Jordan: 300,
  Tyler: 300,
};
export const PH_FIX = 400;

// How one hired driver is paid: as a hire (the next tier), a flat amount
// instead (not counted as a hire), a hire plus an extra amount, or not at all.
export type PayMode = "auto" | "hire" | "flat" | "extra" | "none";

export interface HireSetting {
  mode: PayMode;
  amount?: number;
  note?: string;
}

export interface RecruiterSetting {
  late?: number; // minutes late
  unpaid?: number; // unpaid days (blank = the Daily Tracker's absent days)
  charges?: number;
  commission?: number; // paid directly (the Philippines team)
}

export interface MonthSetting {
  rate?: number; // UZS per USD
  workDays?: number; // blank = Mon-Sat days in the month
  date?: string; // statement date, YYYY-MM-DD
  recruiters: Record<string, RecruiterSetting>;
  hires: Record<string, HireSetting>; // hireKey -> how it's paid
}

export interface StatementSettings {
  fix: Record<string, number>; // recruiter -> monthly Fix (USD), kept month to month
  months: Record<string, MonthSetting>; // "YYYY-MM"
}

export const EMPTY_STATEMENTS: StatementSettings = { fix: {}, months: {} };
export const emptyMonth = (): MonthSetting => ({ recruiters: {}, hires: {} });

export interface Hire extends HireNote {
  key: string;
  week: number;
}

export interface PayLine {
  hire: Hire | null; // null for the direct commission
  type: "HIRE" | "FLAT" | "BONUS" | "NOT PAID" | "COMMISSION";
  desc: string;
  amount: number;
  note: string;
}

export interface Statement {
  recruiter: string;
  fix: number;
  workDays: number;
  dayRate: number;
  unpaid: number;
  absentDays: number; // from the Daily Tracker, the default for unpaid
  lateDays: number; // days marked Late in the Daily Tracker
  late: number;
  unpaidDed: number;
  lateDed: number;
  charges: number;
  hirePay: number;
  hires: number; // counted as hires (move the tiers)
  lines: PayLine[];
  missingNames: number; // hires typed as a number without the driver written down
  total: number; // USD
  paid: number; // in the team's currency
}

const n = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);

export const hireKey = (recruiter: string, week: number, h: HireNote) => `${recruiter}|${week}|${h.day}|${h.driver.trim().toLowerCase()}`;

// Mon-Sat days in the month (Sundays off): 27 for October 2026.
export function workDaysIn(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  let c = 0;
  for (let d = 1; d <= last; d++) if (new Date(y, m - 1, d).getDay() !== 0) c++;
  return c;
}

export const tierRate = (k: number) => HIRE_TIERS[k - 1] ?? AFTER_TIERS; // k = 1-based hire number
export const flatFor = (carrier: string) => FLAT_CARRIERS[carrier.trim().toLowerCase()] ?? null;
export const ordinal = (k: number) => `${k}${k % 10 === 1 && k % 100 !== 11 ? "st" : k % 10 === 2 && k % 100 !== 12 ? "nd" : k % 10 === 3 && k % 100 !== 13 ? "rd" : "th"}`;

// The recruiter's hired drivers this month, in the order they were hired.
export function hiresOf(name: string, row: TrackerRow | undefined): Hire[] {
  return Object.entries(row?.hireNotes || {})
    .flatMap(([week, notes]) => notes.map((h) => ({ ...h, week: Number(week), key: hireKey(name, Number(week), h) })))
    .sort((a, b) => a.day - b.day || a.week - b.week);
}

export function buildStatement(
  recruiter: string,
  ym: string,
  row: TrackerRow | undefined,
  fix: number,
  month: MonthSetting,
  rate: number | null // UZS per USD, null = paid in USD
): Statement {
  const s = month.recruiters[recruiter] ?? {};
  const att = Object.values(row?.att || {});
  const absentDays = att.filter((a) => a === "A").length;
  const lateDays = att.filter((a) => a === "L").length;
  const workDays = n(month.workDays) || workDaysIn(ym);
  const dayRate = workDays ? fix / workDays : 0;
  const unpaid = s.unpaid ?? absentDays;
  const late = n(s.late);
  const hires = hiresOf(recruiter, row);

  const lines: PayLine[] = [];
  let k = 0;
  for (const h of hires) {
    const set = month.hires[h.key] ?? { mode: "auto" };
    const note = set.note ?? "";
    const flat = flatFor(h.company || "");
    if (set.mode === "none") lines.push({ hire: h, type: "NOT PAID", desc: "Not paid this month", amount: 0, note });
    else if (set.mode === "flat") lines.push({ hire: h, type: "FLAT", desc: "Flat payment for this driver, not counted as a hire", amount: n(set.amount), note });
    else if (set.mode === "auto" && flat != null) lines.push({ hire: h, type: "FLAT", desc: `${h.company} driver, flat pay, not counted as a hire`, amount: flat, note });
    else {
      k++;
      lines.push({ hire: h, type: "HIRE", desc: `${ordinal(k)} hire this month`, amount: tierRate(k), note });
      if (set.mode === "extra" && n(set.amount)) lines.push({ hire: h, type: "BONUS", desc: "Additional payment for this driver", amount: n(set.amount), note: "" });
    }
  }
  if (n(s.commission)) lines.push({ hire: null, type: "COMMISSION", desc: "Commission for the month", amount: n(s.commission), note: "" });

  const hirePay = lines.reduce((t, l) => t + l.amount, 0);
  const unpaidDed = -dayRate * unpaid;
  const lateDed = (-dayRate / MINUTES_PER_DAY) * late;
  const charges = -Math.abs(n(s.charges));
  const total = fix + unpaidDed + lateDed + hirePay + charges;
  return {
    recruiter,
    fix,
    workDays,
    dayRate,
    unpaid,
    absentDays,
    lateDays,
    late,
    unpaidDed,
    lateDed,
    charges,
    hirePay,
    hires: k,
    lines,
    missingNames: Math.max(0, totalHires(row) - hires.length),
    total,
    paid: Math.round(total * (rate || 1) * 100) / 100,
  };
}

export const money = (v: number) => {
  const s = `$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return v < 0 ? `(${s})` : s;
};
export const amount = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
