// Daily Tracker: per-recruiter daily submissions, weekly hires, monthly
// DQP / at-DQP counts and daily attendance — the team's tracking sheet,
// kept in the browser (localStorage) like the rest of the app.
import * as XLSX from "xlsx";

export type Attendance = "P" | "L" | "A" | "O"; // present, late, absent, off
export const ATTENDANCE_CYCLE: (Attendance | undefined)[] = [undefined, "P", "L", "A", "O"];
export const ATTENDANCE_LABEL: Record<Attendance, string> = { P: "Present", L: "Late", A: "Absent", O: "Off" };

// A driver hired in a week: who, for which company, account and state, and on
// what day. Never SSNs, phones or license numbers.
export interface HireNote {
  driver: string;
  company: string;
  kind?: "Trainee" | "Exp"; // Swift only: hired as a student (trainee) or experienced
  account?: string; // the carrier's account the driver was hired on
  state?: string; // driver's state, full name ("Texas")
  day: number; // day of month
}

// A driver submitted, written down by hand (submissions from the Driver
// Pipeline emails already carry the driver and carrier).
export interface SubNote {
  driver: string;
  company: string;
  day: number; // day of month
}

export interface TrackerRow {
  sub?: Record<string, number>; // day of month -> submissions
  hire?: Record<string, number>; // week index -> hires
  hireNotes?: Record<string, HireNote[]>; // week index -> the drivers hired (their count is the week's hires)
  subNotes?: Record<string, SubNote[]>; // week index -> drivers submitted, typed by hand
  dqp?: number;
  atDqp?: number;
  att?: Record<string, Attendance>; // day of month -> attendance
  attNotes?: Record<string, string>; // day of month -> why late / absent / off
  autoAtt?: number[]; // days marked present only because of a submission (worked out, never saved)
}

export interface TrackerData {
  groups: string[]; // ordered group names
  rowGroup: Record<string, string>; // recruiter -> group name
  groupColors?: Record<string, string>; // group name -> color picked by the user
  rowColors?: Record<string, string>; // recruiter -> color of their # cell
  headColors?: Partial<Record<HeadColor, string>>; // header colors picked by the user
  colColors?: Record<string, string>; // one column's header -> color, picked by clicking it (beats headColors)
  rowOrder?: string[]; // recruiters top to bottom, as dragged by the user
  months: Record<string, Record<string, TrackerRow>>; // "YYYY-MM" -> recruiter -> row
  weekStart?: "mon"; // set once hires are keyed by Monday-to-Sunday weeks (older data used Sunday-to-Saturday)
}

// The header colors the user can change, with their default colors.
export const HEAD_COLORS = [
  { key: "day", label: "Dates", color: "#1e3a8a" },
  { key: "off", label: "Sundays & holidays", color: "#5b21b6" },
  { key: "dqp", label: "DQP", color: "#2563eb" },
  { key: "atDqp", label: "at DQP / Late", color: "#ca8a04" },
  { key: "hire", label: "Hire / Present", color: "#15803d" },
  { key: "sub", label: "Submission", color: "#ea8a0c" },
  { key: "rate", label: "App-to-Hire % / Attendance %", color: "#7c2d4f" },
  { key: "abs", label: "Absent", color: "#b91c1c" },
] as const;
export type HeadColor = (typeof HEAD_COLORS)[number]["key"];

export const EMPTY_TRACKER: TrackerData = { groups: ["Team 1", "Team 2", "Team 3"], rowGroup: {}, months: {}, weekStart: "mon" };

export interface Week {
  idx: number;
  days: number[];
}

// Monday-to-Sunday weeks, clipped to the month (endDay 6 gives the old Sunday-to-Saturday ones).
export function monthWeeks(ym: string, endDay = 0): Week[] {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const weeks: Week[] = [];
  let cur: number[] = [];
  for (let d = 1; d <= last; d++) {
    cur.push(d);
    if (new Date(y, m - 1, d).getDay() === endDay || d === last) {
      weeks.push({ idx: weeks.length, days: cur });
      cur = [];
    }
  }
  return weeks;
}

// Moves hires saved under Sunday-to-Saturday week numbers to the Monday-to-Sunday
// week they fall in: a named hire by its hire date, a hire typed only as a number
// by its old week's Saturday. Data already on Monday weeks is returned as is.
export function toMondayWeeks(d: TrackerData): TrackerData {
  if (d.weekStart === "mon") return d;
  const months: TrackerData["months"] = {};
  for (const [ym, rows] of Object.entries(d.months || {})) {
    const oldWeeks = monthWeeks(ym, 6);
    const newWeeks = monthWeeks(ym);
    const weekOf = (day: number) => newWeeks.find((w) => w.days.includes(day))?.idx ?? 0;
    months[ym] = {};
    for (const [name, r] of Object.entries(rows)) {
      const hire: Record<string, number> = {};
      const hireNotes: Record<string, HireNote[]> = {};
      oldWeeks.forEach((ow) => {
        const notes = r.hireNotes?.[ow.idx] ?? [];
        notes.forEach((n) => {
          const w = weekOf(n.day);
          (hireNotes[w] ||= []).push(n);
          hire[w] = (hire[w] ?? 0) + 1;
        });
        const extra = (r.hire?.[ow.idx] ?? 0) - notes.length;
        if (extra > 0) {
          const w = weekOf(ow.days[ow.days.length - 1]);
          hire[w] = (hire[w] ?? 0) + extra;
        }
      });
      months[ym][name] = { ...r, hire, hireNotes };
    }
  }
  return { ...d, months, weekStart: "mon" };
}

export const isSunday = (ym: string, day: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, day).getDay() === 0;
};

// US federal holidays on their calendar date (not the weekday they're observed on).
function nthWeekday(y: number, m: number, weekday: number, n: number) {
  const first = new Date(y, m - 1, 1).getDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}
function lastWeekday(y: number, m: number, weekday: number) {
  const last = new Date(y, m, 0);
  return last.getDate() - ((last.getDay() - weekday + 7) % 7);
}
export function usHoliday(ym: string, day: number): string | null {
  const [y, m] = ym.split("-").map(Number);
  const list: [number, number, string][] = [
    [1, 1, "New Year's Day"],
    [1, nthWeekday(y, 1, 1, 3), "MLK Day"],
    [2, nthWeekday(y, 2, 1, 3), "Presidents' Day"],
    [5, lastWeekday(y, 5, 1), "Memorial Day"],
    [6, 19, "Juneteenth"],
    [7, 4, "Independence Day"],
    [9, nthWeekday(y, 9, 1, 1), "Labor Day"],
    [10, nthWeekday(y, 10, 1, 2), "Columbus Day"],
    [11, 11, "Veterans Day"],
    [11, nthWeekday(y, 11, 4, 4), "Thanksgiving"],
    [12, 25, "Christmas Day"],
  ];
  return list.find(([hm, hd]) => hm === m && hd === day)?.[2] ?? null;
}

export const weekdayShort = (ym: string, day: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleString("en-US", { weekday: "short" });
};

// Sundays and US holidays are days off: the holiday's name, "Sunday", or null.
export const dayOff = (ym: string, day: number) => usHoliday(ym, day) ?? (isSunday(ym, day) ? "Sunday" : null);

export const dayLabel = (ym: string, day: number) => {
  const [y, m] = ym.split("-").map(Number);
  return `${day} ${new Date(y, m - 1, day).toLocaleString("en-US", { month: "short" })}`;
};

export const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
};

export const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const sum = (o?: Record<string, number>) => Object.values(o || {}).reduce((a, b) => a + b, 0);

export const weekSubs = (r: TrackerRow | undefined, w: Week) => w.days.reduce((n, d) => n + (r?.sub?.[d] ?? 0), 0);
export const totalSubs = (r?: TrackerRow) => sum(r?.sub);
export const totalHires = (r?: TrackerRow) => sum(r?.hire);
export const appToHire = (subs: number, hires: number) => (subs ? `${((hires / subs) * 100).toFixed(1)}%` : "—");

// A month's typed rows with the submissions counted from the Driver Pipeline
// emails and the typed submission notes filled in: a day counts the emails
// plus the notes written for it, and a number typed by hand stays when it's higher.
// Anyone with a submission on a day was at work, so a day with no attendance
// marked by hand counts as present.
export function withEmailSubs(typed: Record<string, TrackerRow>, emailSubs: Record<string, Record<number, number>>): Record<string, TrackerRow> {
  const out = { ...typed };
  for (const name of new Set([...Object.keys(typed), ...Object.keys(emailSubs)])) {
    const byDay: Record<string, number> = { ...(emailSubs[name] || {}) };
    for (const n of Object.values(typed[name]?.subNotes || {}).flat()) byDay[n.day] = (byDay[n.day] ?? 0) + 1;
    if (!Object.keys(byDay).length) continue;
    const r = out[name] || {};
    const sub = { ...(r.sub || {}) };
    for (const [d, n] of Object.entries(byDay)) sub[d] = Math.max(sub[d] ?? 0, n);
    out[name] = { ...r, sub };
  }
  for (const [name, r] of Object.entries(out)) {
    const days = Object.entries(r.sub || {})
      .filter(([d, n]) => n > 0 && !r.att?.[d])
      .map(([d]) => Number(d));
    if (!days.length) continue;
    const att = { ...(r.att || {}) };
    for (const d of days) att[d] = "P";
    out[name] = { ...r, att, autoAtt: days };
  }
  return out;
}

export function attendanceCounts(r?: TrackerRow) {
  const c: Record<Attendance, number> = { P: 0, L: 0, A: 0, O: 0 };
  Object.values(r?.att || {}).forEach((a) => c[a]++);
  const worked = c.P + c.L + c.A;
  return { ...c, rate: worked ? `${Math.round(((c.P + c.L) / worked) * 100)}%` : "—" };
}

const headLabel = (ym: string, d: number) => {
  const holiday = usHoliday(ym, d);
  return `${dayLabel(ym, d)} ${weekdayShort(ym, d)}${holiday ? ` (${holiday})` : ""}`;
};

// attNames: the Attendance sheet's rows (the recruiters plus anyone in training)
// dayEmail: the drivers the submission emails list for a recruiter on a day
export function exportTrackerToExcel(
  ym: string,
  recruiters: string[],
  rows: Record<string, TrackerRow>,
  attNames = recruiters,
  dayEmail: (name: string, d: number) => { name?: string; carrier?: string }[] = () => []
) {
  const weeks = monthWeeks(ym);
  const subHead = ["Recruiter", "DQP", "at DQP", "Hire"];
  weeks.forEach((w) => {
    w.days.forEach((d) => subHead.push(headLabel(ym, d)));
    subHead.push(`Week ${w.idx + 1} Submission`, `Week ${w.idx + 1} Hire`);
  });
  subHead.push("Submission", "App-to-Hire %");
  const subRows = recruiters.map((name) => {
    const r = rows[name];
    const line: (string | number)[] = [name, r?.dqp ?? 0, r?.atDqp ?? 0, totalHires(r)];
    weeks.forEach((w) => {
      w.days.forEach((d) => line.push(r?.sub?.[d] ?? ""));
      line.push(weekSubs(r, w), r?.hire?.[w.idx] ?? 0);
    });
    line.push(totalSubs(r), appToHire(totalSubs(r), totalHires(r)));
    return line;
  });

  const days = weeks.flatMap((w) => w.days);
  const attHead = ["Recruiter", ...days.map((d) => headLabel(ym, d)), "Present", "Late", "Absent", "Off", "Attendance %"];
  const attRows = attNames.map((name) => {
    const r = rows[name];
    const c = attendanceCounts(r);
    return [name, ...days.map((d) => r?.att?.[d] ?? ""), c.P, c.L, c.A, c.O, c.rate];
  });

  const reasonRows = attNames.flatMap((name) =>
    days
      .filter((d) => rows[name]?.att?.[d] && rows[name]?.att?.[d] !== "P")
      .map((d) => [name, dayLabel(ym, d), ATTENDANCE_LABEL[rows[name]!.att![d]], rows[name]?.attNotes?.[d] ?? ""])
  );

  const hireHead = ["Recruiter", "Driver", "Company", "Trainee / Exp", "Account", "State", "Hire date"];
  const hireRows = recruiters.flatMap((name) =>
    weeks.flatMap((w) => (rows[name]?.hireNotes?.[w.idx] ?? []).map((n) => [name, n.driver, n.company, n.kind ?? "", n.account ?? "", n.state ?? "", dayLabel(ym, n.day)]))
  );

  // one line per submitted driver: from the emails, then typed by hand, then any count left without a name
  const subDriverRows = days.flatMap((d) =>
    recruiters.flatMap((name) => {
      const r = rows[name];
      const email = dayEmail(name, d).map((e) => [headLabel(ym, d), name, e.name || "(no name)", e.carrier || "", "Email"]);
      const typed = Object.values(r?.subNotes ?? {})
        .flat()
        .filter((n) => n.day === d)
        .map((n) => [headLabel(ym, d), name, n.driver.trim() || "(no name)", n.company.trim(), "Typed"]);
      const unnamed = (r?.sub?.[d] ?? 0) - email.length - typed.length;
      return [...email, ...typed, ...(unnamed > 0 ? [[headLabel(ym, d), name, `${unnamed} without a name`, "", ""]] : [])];
    })
  );

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([subHead, ...subRows]);
  ws1["!cols"] = [{ wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws1, "Submissions & Hires");
  const ws5 = XLSX.utils.aoa_to_sheet([["Day", "Recruiter", "Driver", "Carrier", "From"], ...subDriverRows]);
  ws5["!cols"] = [{ wch: 18 }, { wch: 22 }, { wch: 28 }, { wch: 18 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, ws5, "Submitted drivers");
  const ws2 = XLSX.utils.aoa_to_sheet([attHead, ...attRows]);
  ws2["!cols"] = [{ wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws2, "Attendance");
  const ws4 = XLSX.utils.aoa_to_sheet([["Recruiter", "Day", "Attendance", "Reason"], ...reasonRows]);
  ws4["!cols"] = [{ wch: 22 }, { wch: 10 }, { wch: 11 }, { wch: 50 }];
  XLSX.utils.book_append_sheet(wb, ws4, "Attendance reasons");
  const ws3 = XLSX.utils.aoa_to_sheet([hireHead, ...hireRows]);
  ws3["!cols"] = [{ wch: 22 }, { wch: 26 }, { wch: 18 }, { wch: 13 }, { wch: 28 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws3, "Hires");
  XLSX.writeFile(wb, `Daily_Tracker_${monthLabel(ym).replace(/ /g, "_")}.xlsx`);
}
