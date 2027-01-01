// Hired drivers and submissions, read from the "Updates" and "Submissions"
// tabs of the HR Department Excel file. Only drivers with the status "Hired"
// are kept, and only the fields below: the file's other tabs (passwords, cards,
// IDs) are never read, and ZIP codes and notes are left out. The file is read
// in the browser and is not uploaded.
import * as XLSX from "xlsx";
import { dayOf, submissionsByDay, type Pipeline } from "@/lib/pipeline";
import { monthLabel, withEmailSubs, type TrackerData } from "@/lib/tracker";

export const HIRED_KEY = "cdlPayMapHiredDrivers";
const SHEET = "Updates";
const SUBS_SHEET = "Submissions";

export interface HiredDriver {
  driver: string;
  recruiter: string;
  carrier: string;
  job?: string;
  state?: string; // two letters
  exp?: string; // as typed in the sheet
  date: string; // "YYYY-MM-DD": the orientation (DQP) day; "" when the row has no usable date
  about?: boolean; // no orientation day in the sheet: worked out from the notes or the submission day
}

export interface SheetSubs {
  days: Record<string, Record<string, Record<string, number>>>; // recruiter -> "YYYY-MM" -> day -> submissions
  unsplit: Record<string, number>; // "YYYY-MM" -> team submissions no recruiter column has any more
}

export interface HiredData {
  updatedAt: string; // when the file was loaded, ISO; "" = never
  drivers: HiredDriver[];
  subs?: SheetSubs; // missing when saved before submissions were read
}

export const EMPTY_HIRED: HiredData = { updatedAt: "", drivers: [] };

const DAY = 864e5;
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : "";
};

// "For 5/13", "6.4.2025", "11/18/2026": month first. Without a year, the year
// that puts it soonest after `near` (or up to two weeks before it).
function textDate(text: string, near: string): string {
  const m = /(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?!\d)/.exec(text);
  if (!m) return "";
  const [mo, d] = [Number(m[1]), Number(m[2])];
  if (m[3]) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mo, d);
  if (!near) return "";
  const year = Number(near.slice(0, 4));
  for (const y of [year, year + 1]) {
    const day = iso(y, mo, d);
    if (day && Date.parse(day) >= Date.parse(near) - 14 * DAY) return day;
  }
  return "";
}

function cellDate(v: unknown, near: string): string {
  // Excel day numbers, 2009 to 2064
  if (typeof v === "number") return v > 40000 && v < 60000 ? new Date(Math.round((v - 25569) * DAY)).toISOString().slice(0, 10) : "";
  return textDate(String(v ?? ""), near);
}

// "." , "NA" and the like mean nothing was written
const clean = (v: unknown) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return /^([.\-_\s]*|n\/?a)$/i.test(s) ? "" : s;
};

// emails and phone numbers typed into the wrong column stay out
const noContact = (s: string) => (/@|\d{7,}|\d{3}\W{1,2}\d{3}\W\d{4}/.test(s) ? "" : s);

// One spelling per carrier
const CARRIERS: Record<string, string> = {
  swift: "Swift",
  usexpress: "US Xpress",
  usxpress: "US Xpress",
  usx: "US Xpress",
  pam: "PAM",
  pamtransportation: "PAM",
  jbhunt: "JB Hunt",
  transam: "Trans AM",
  dayross: "Day & Ross",
  hubgroup: "Hub Group",
  crengland: "CR England",
};
const carrierName = (v: unknown) => {
  const s = clean(v);
  return CARRIERS[s.toLowerCase().replace(/[^a-z]+/g, "")] ?? s;
};

const STATES = new Set(
  "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" ")
);
const stateCode = (v: unknown) => clean(v).toUpperCase().split(/[^A-Z]+/).find((w) => STATES.has(w));

// The sheet's full names for people its Submissions tab lists by first name
const SAME_PERSON: Record<string, string> = { "ron smith": "Ron", "frank mendes": "Frank", "dan carter": "Dan" };

// "ANDREW TAYLOR" and "Andrew Taylor" are one person; initials like "AW" stay
const personName = (v: unknown) => {
  const s = clean(v);
  const same = SAME_PERSON[s.toLowerCase()];
  if (same) return same;
  return s.length > 3 && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])[a-z]/g, (c) => c.toUpperCase()) : s;
};

// Reads the hired drivers out of the Excel file. Throws a message for the
// user when the file isn't the right one.
export function readHiredFile(file: ArrayBuffer): { drivers: HiredDriver[]; subs: SheetSubs } {
  const wb = XLSX.read(file, { sheets: [SHEET, SUBS_SHEET] });
  const sheet = wb.Sheets[SHEET];
  if (!sheet) throw new Error(`This file has no "${SHEET}" tab.`);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: false });
  // A submitted, B driver, C recruiter, D carrier, E job, G state, H experience, I status, J orientation day, K-L notes
  if (clean(rows[0]?.[8]).toLowerCase() !== "status") throw new Error(`The "${SHEET}" tab changed: "Status" is no longer in column I.`);
  const out: HiredDriver[] = [];
  let last = "";
  for (const r of rows.slice(1)) {
    if (clean(r[8]).toLowerCase() !== "hired" || !clean(r[1])) continue;
    const submitted = cellDate(r[0], last);
    const near = submitted || last;
    const planned = cellDate(r[9], near);
    const note = /hired\D{0,25}(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i.exec(`${r[9] ?? ""} ${r[10] ?? ""} ${r[11] ?? ""}`);
    const date = planned || (note && textDate(note[1], near)) || submitted;
    if (date) last = date;
    const d: HiredDriver = { driver: personName(r[1]), recruiter: personName(r[2]) || "Not given", carrier: carrierName(r[3]) || "Not given", date };
    const job = noContact(clean(r[4]));
    const state = stateCode(r[6]);
    const exp = noContact(clean(r[7]));
    if (job) d.job = job.slice(0, 80);
    if (state) d.state = state;
    if (exp) d.exp = exp.slice(0, 40);
    if (!planned) d.about = true;
    out.push(d);
  }
  if (!out.length) throw new Error(`No drivers with the status "Hired" in the "${SHEET}" tab.`);
  out.sort((a, b) => b.date.localeCompare(a.date) || a.driver.localeCompare(b.driver));
  return { drivers: out, subs: readSubs(wb.Sheets[SUBS_SHEET]) };
}

// The Submissions tab: a column per recruiter, a row per day, and an "In total:"
// row after each week. Columns of people who left were deleted over time; where
// the week's typed total is still there, what is missing goes to `unsplit`.
function readSubs(sheet: XLSX.WorkSheet | undefined): SheetSubs {
  const subs: SheetSubs = { days: {}, unsplit: {} };
  if (!sheet?.["!ref"]) return subs;
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const cell = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  const names = new Map<number, string>();
  let totalCol = -1; // the column without a name between the recruiters
  for (let c = 1; c <= range.e.c; c++) {
    const name = personName(cell(0, c)?.v);
    if (name) names.set(c, name);
    else if (totalCol < 0) totalCol = c;
  }
  let week = 0;
  let weekDays: string[] = [];
  for (let r = 1; r <= range.e.r; r++) {
    const a = cell(r, 0);
    if (a?.t === "n") {
      const date = cellDate(a.v, "");
      if (!date) continue;
      weekDays.push(date);
      for (const [c, name] of names) {
        const x = cell(r, c);
        // a formula in a recruiter's day is a total put in the wrong cell
        if (x?.t !== "n" || x.f || !(Number(x.v) > 0)) continue;
        const n = Number(x.v);
        const month = ((subs.days[name] ??= {})[date.slice(0, 7)] ??= {});
        const d = String(Number(date.slice(8)));
        month[d] = (month[d] ?? 0) + n;
        week += n;
      }
    } else if (/total/i.test(String(a?.v ?? ""))) {
      const total = cell(r, totalCol);
      if (total?.t === "n" && !total.f && Number(total.v) > week && weekDays.length) {
        const ym = weekDays[Math.floor(weekDays.length / 2)].slice(0, 7); // the month most of the week is in
        subs.unsplit[ym] = (subs.unsplit[ym] ?? 0) + Number(total.v) - week;
      }
      week = 0;
      weekDays = [];
    }
  }
  return subs;
}

// Submissions counted for the team but not for any one recruiter
export const UNSPLIT = "Not split by recruiter";

// Until November 2026 the submission emails named this person for everybody's
// submissions, so on them the name doesn't say whose driver it was.
const SHARED_SENDER = "andrew tate";

// "YYYY-MM" -> recruiter (or UNSPLIT) -> submissions, from the sheet and from the site
// (Daily Tracker and Driver Pipeline). Both can hold the same day, so each day
// counts from the one that has more. siteName turns a sheet name into the
// site's spelling.
export function subsByMonth(sheet: SheetSubs | undefined, tracker: TrackerData, pipeline: Pipeline, siteName: (name: string) => string): Record<string, Record<string, number>> {
  type Days = Record<string, Record<string, number>>; // day -> recruiter -> submissions
  const months = new Map<string, { sheet: Days; site: Days }>();
  const at = (ym: string) => months.get(ym) ?? months.set(ym, { sheet: {}, site: {} }).get(ym)!;
  const add = (days: Days, d: string, name: string, n: number) => {
    const day = (days[d] ??= {});
    day[name] = (day[name] ?? 0) + n;
  };
  for (const [name, byYm] of Object.entries(sheet?.days ?? {}))
    for (const [ym, days] of Object.entries(byYm)) for (const [d, n] of Object.entries(days)) add(at(ym).sheet, d, siteName(name), n);
  const isShared = (d: Pipeline["drivers"][number]) => d.emailRecruiter.toLowerCase() === SHARED_SENDER;
  for (const d of pipeline.drivers) if (d.recruiter && isShared(d)) add(at(dayOf(d.at).slice(0, 7)).site, String(Number(dayOf(d.at).slice(8))), UNSPLIT, 1);
  const named = { ...pipeline, drivers: pipeline.drivers.filter((d) => !isShared(d)) };
  for (const ym of new Set([...Object.keys(tracker.months), ...named.drivers.map((d) => dayOf(d.at).slice(0, 7))]))
    for (const [name, r] of Object.entries(withEmailSubs(tracker.months[ym] || {}, submissionsByDay(named, ym))))
      for (const [d, n] of Object.entries(r.sub ?? {})) if (n > 0) add(at(ym).site, d, name, n);
  const sum = (day?: Record<string, number>) => Object.values(day ?? {}).reduce((a, b) => a + b, 0);
  const out: Record<string, Record<string, number>> = {};
  for (const [ym, m] of months)
    for (const d of new Set([...Object.keys(m.sheet), ...Object.keys(m.site)]))
      for (const [name, n] of Object.entries(sum(m.site[d]) > sum(m.sheet[d]) ? m.site[d] : m.sheet[d])) {
        const row = (out[ym] ??= {});
        row[name] = (row[name] ?? 0) + n;
      }
  for (const [ym, n] of Object.entries(sheet?.unsplit ?? {})) {
    const row = (out[ym] ??= {});
    row[UNSPLIT] = (row[UNSPLIT] ?? 0) + n;
  }
  return out;
}

export interface RecruiterTotal {
  name: string;
  subs: number;
  hires: number;
  known: number; // hires in months where this recruiter's submissions are recorded
}

// Submissions and hires per recruiter over some months, most hires first.
export function recruiterTotals(drivers: HiredDriver[], subs: Record<string, Record<string, number>>, inPeriod: (ym: string) => boolean): RecruiterTotal[] {
  const m = new Map<string, RecruiterTotal>();
  const at = (name: string) => m.get(name) ?? m.set(name, { name, subs: 0, hires: 0, known: 0 }).get(name)!;
  for (const [ym, row] of Object.entries(subs)) if (inPeriod(ym)) for (const [name, n] of Object.entries(row)) if (name !== UNSPLIT) at(name).subs += n;
  for (const d of drivers) {
    const ym = d.date.slice(0, 7);
    if (!inPeriod(ym)) continue;
    const t = at(d.recruiter);
    t.hires++;
    if (subs[ym]?.[d.recruiter]) t.known++;
  }
  return [...m.values()].sort((a, b) => b.hires - a.hires || b.subs - a.subs || a.name.localeCompare(b.name));
}

export const sumTotals = (list: RecruiterTotal[]) =>
  list.reduce((t, r) => ({ name: "", subs: t.subs + r.subs, hires: t.hires + r.hires, known: t.known + r.known }), { name: "", subs: 0, hires: 0, known: 0 });

// The team's total, submissions without a recruiter included. In a month with
// many of those the whole team's submissions are in, so all its hires compare.
export function teamTotal(drivers: HiredDriver[], subs: Record<string, Record<string, number>>, inPeriod: (ym: string) => boolean): RecruiterTotal {
  const months = new Set([...Object.keys(subs), ...drivers.map((d) => d.date.slice(0, 7))].filter(inPeriod));
  return sumTotals(
    [...months].map((ym) => {
      const t = sumTotals(recruiterTotals(drivers, subs, (m) => m === ym));
      const unsplit = subs[ym]?.[UNSPLIT] ?? 0;
      const all = t.subs + unsplit;
      return { ...t, subs: all, known: unsplit && unsplit >= all * 0.1 ? t.hires : t.known };
    })
  );
}

// Hires out of submissions. Hires in a month without that recruiter's
// submissions are left out; null when that leaves nothing to compare.
export const hireRate = (t: RecruiterTotal) => (t.subs && (t.known || !t.hires) ? (t.known / t.subs) * 100 : null);
export const rateText = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);

export interface MonthRow {
  name: string;
  months: number[];
  total: number;
}

export function subsRows(subs: Record<string, Record<string, number>>, year: string): MonthRow[] {
  const m = new Map<string, MonthRow>();
  for (const [ym, row] of Object.entries(subs)) {
    if (!ym.startsWith(year)) continue;
    for (const [name, n] of Object.entries(row)) {
      const r = m.get(name) ?? m.set(name, { name, months: Array<number>(12).fill(0), total: 0 }).get(name)!;
      r.months[Number(ym.slice(5)) - 1] += n;
      r.total += n;
    }
  }
  return [...m.values()].sort((a, b) => Number(a.name === UNSPLIT) - Number(b.name === UNSPLIT) || b.total - a.total || a.name.localeCompare(b.name));
}

export interface HiredCount {
  name: string;
  n: number;
}

export function countHired(list: HiredDriver[], pick: (d: HiredDriver) => string): HiredCount[] {
  const m = new Map<string, number>();
  for (const d of list) m.set(pick(d), (m.get(pick(d)) ?? 0) + 1);
  return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// name -> hires in each of the 12 months, most hires first
export function byMonth(list: HiredDriver[], pick: (d: HiredDriver) => string): MonthRow[] {
  return countHired(list, pick).map(({ name, n }) => {
    const months = Array<number>(12).fill(0);
    for (const d of list) if (pick(d) === name) months[Number(d.date.slice(5, 7)) - 1]++;
    return { name, months, total: n };
  });
}

export const totalRow = (rows: MonthRow[], name = "Total"): MonthRow => ({
  name,
  months: MONTHS.map((_, i) => rows.reduce((s, r) => s + r.months[i], 0)),
  total: rows.reduce((s, r) => s + r.total, 0),
});

export const yearsOf = (list: HiredDriver[]) => [...new Set(list.map((d) => d.date.slice(0, 4)).filter(Boolean))].sort().reverse();

const driverRows = (list: HiredDriver[]) =>
  list.map((d) => ({
    Date: d.date || "No date",
    Driver: d.driver,
    Recruiter: d.recruiter,
    Carrier: d.carrier,
    Job: d.job ?? "",
    State: d.state ?? "",
    Experience: d.exp ?? "",
    Note: d.about ? "Date worked out: no orientation day in the sheet" : "",
  }));

function addSheet(wb: XLSX.WorkBook, name: string, ws: XLSX.WorkSheet, widths: number[]) {
  ws["!cols"] = widths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, name);
}

export function exportHiredMonth(all: HiredDriver[], ym: string, totals: RecruiterTotal[], unsplit: number, sum: RecruiterTotal, working: (name: string) => boolean) {
  const list = all.filter((d) => d.date.startsWith(ym));
  const wb = XLSX.utils.book_new();
  const count = (title: string, pick: (d: HiredDriver) => string) => [[title, "Hired"], ...countHired(list, pick).map((c) => [c.name, c.n]), []];
  addSheet(
    wb,
    "Summary",
    XLSX.utils.aoa_to_sheet([["Hired drivers", monthLabel(ym)], ["Hired", list.length], ["Submissions", sum.subs], [], ...count("Carrier", (d) => d.carrier)]),
    [24, 16]
  );
  addSheet(
    wb,
    "Recruiters",
    XLSX.utils.aoa_to_sheet([
      ["Recruiter", "Working now", "Submissions", "Hired", "Hire %"],
      ...totals.map((t) => [t.name, working(t.name) ? "Yes" : "No", t.subs, t.hires, rateText(hireRate(t))]),
      ...(unsplit ? [[UNSPLIT, "", unsplit, "", ""]] : []),
      ["TOTAL", "", sum.subs, sum.hires, rateText(hireRate(sum))],
    ]),
    [24, 12, 12, 8, 8]
  );
  addSheet(wb, "Hired drivers", XLSX.utils.json_to_sheet(driverRows(list)), [12, 26, 20, 16, 36, 8, 18, 44]);
  XLSX.writeFile(wb, `Hired drivers ${monthLabel(ym)}.xlsx`);
}

export function exportHiredYear(all: HiredDriver[], year: string, subs: MonthRow[], working: (name: string) => boolean) {
  const list = all.filter((d) => d.date.startsWith(year));
  const wb = XLSX.utils.book_new();
  const table = (title: string, rows: MonthRow[], people: boolean) => {
    const t = totalRow(rows);
    const now = (name: string) => (people ? [name === UNSPLIT ? "" : working(name) ? "Yes" : "No"] : []);
    return XLSX.utils.aoa_to_sheet([
      [title, ...MONTHS, "Total", ...(people ? ["Working now"] : [])],
      ...rows.map((r) => [r.name, ...r.months, r.total, ...now(r.name)]),
      ["TOTAL", ...t.months, t.total],
    ]);
  };
  const widths = [24, ...MONTHS.map(() => 6), 8, 12];
  addSheet(wb, "Hired by recruiter", table("Recruiter", byMonth(list, (d) => d.recruiter), true), widths);
  if (subs.length) addSheet(wb, "Submissions", table("Recruiter", subs, true), widths);
  addSheet(wb, "Hired by carrier", table("Carrier", byMonth(list, (d) => d.carrier), false), widths);
  addSheet(wb, "Hired drivers", XLSX.utils.json_to_sheet(driverRows(list)), [12, 26, 20, 16, 36, 8, 18, 44]);
  XLSX.writeFile(wb, `Hired drivers ${year}.xlsx`);
}
