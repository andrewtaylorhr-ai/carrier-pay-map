// Hired drivers, read from the "Updates" tab of the HR Department Excel file.
// Only rows with the status "Hired" are kept, and only the fields below: the
// file's other tabs (passwords, cards, IDs) are never read, and ZIP codes and
// notes are left out. The file is read in the browser and is not uploaded.
import * as XLSX from "xlsx";
import { monthLabel } from "@/lib/tracker";

export const HIRED_KEY = "cdlPayMapHiredDrivers";
const SHEET = "Updates";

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

export interface HiredData {
  updatedAt: string; // when the file was loaded, ISO; "" = never
  drivers: HiredDriver[];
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

// "ANDREW TAYLOR" and "Andrew Taylor" are one person; initials like "AW" stay
const personName = (v: unknown) => {
  const s = clean(v);
  return s.length > 3 && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])[a-z]/g, (c) => c.toUpperCase()) : s;
};

// Reads the hired drivers out of the Excel file. Throws a message for the
// user when the file isn't the right one.
export function readHiredFile(file: ArrayBuffer): HiredDriver[] {
  const wb = XLSX.read(file, { sheets: [SHEET] });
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
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.driver.localeCompare(b.driver));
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
export function byMonth(list: HiredDriver[], pick: (d: HiredDriver) => string): { name: string; months: number[]; total: number }[] {
  return countHired(list, pick).map(({ name, n }) => {
    const months = Array<number>(12).fill(0);
    for (const d of list) if (pick(d) === name) months[Number(d.date.slice(5, 7)) - 1]++;
    return { name, months, total: n };
  });
}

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

export function exportHiredMonth(all: HiredDriver[], ym: string) {
  const list = all.filter((d) => d.date.startsWith(ym));
  const wb = XLSX.utils.book_new();
  const count = (title: string, pick: (d: HiredDriver) => string) => [[title, "Hired"], ...countHired(list, pick).map((c) => [c.name, c.n]), []];
  addSheet(
    wb,
    "Summary",
    XLSX.utils.aoa_to_sheet([["Hired drivers", monthLabel(ym)], ["Total", list.length], [], ...count("Recruiter", (d) => d.recruiter), ...count("Carrier", (d) => d.carrier)]),
    [24, 16]
  );
  addSheet(wb, "Hired drivers", XLSX.utils.json_to_sheet(driverRows(list)), [12, 26, 20, 16, 36, 8, 18, 44]);
  XLSX.writeFile(wb, `Hired drivers ${monthLabel(ym)}.xlsx`);
}

export function exportHiredYear(all: HiredDriver[], year: string) {
  const list = all.filter((d) => d.date.startsWith(year));
  const wb = XLSX.utils.book_new();
  const table = (title: string, pick: (d: HiredDriver) => string) => {
    const rows = byMonth(list, pick);
    const total = MONTHS.map((_, i) => rows.reduce((s, r) => s + r.months[i], 0));
    return XLSX.utils.aoa_to_sheet([[title, ...MONTHS, "Total"], ...rows.map((r) => [r.name, ...r.months, r.total]), ["TOTAL", ...total, list.length]]);
  };
  const widths = [24, ...MONTHS.map(() => 6), 8];
  addSheet(wb, "By recruiter", table("Recruiter", (d) => d.recruiter), widths);
  addSheet(wb, "By carrier", table("Carrier", (d) => d.carrier), widths);
  addSheet(wb, "Hired drivers", XLSX.utils.json_to_sheet(driverRows(list)), [12, 26, 20, 16, 36, 8, 18, 44]);
  XLSX.writeFile(wb, `Hired drivers ${year}.xlsx`);
}
