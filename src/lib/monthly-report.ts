// The auto-filled monthly report: everything is counted from the Daily
// Tracker (submissions, hires and their notes, DQP, attendance) and the
// Driver Pipeline emails (submissions per carrier and what became of them),
// so nothing is typed twice.
import * as XLSX from "xlsx";
import { dayOf, submissionsByDay, type Pipeline } from "@/lib/pipeline";
import { attendanceCounts, monthLabel, monthWeeks, totalHires, totalSubs, withEmailSubs, type HireNote, type TrackerData } from "@/lib/tracker";

export interface RecruiterMonth {
  name: string;
  subs: number;
  hires: number;
  dqp: number;
  atDqp: number;
  present: number; // present + late
  worked: number; // present + late + absent
}

export interface CarrierMonth {
  carrier: string;
  submitted: number; // drivers submitted this month (Driver Pipeline)
  dq: number; // ... of them DQ'd or denied so far
  hold: number; // ... on hold
  hired: number; // ... hired, as the emails say
}

export interface MonthReport {
  ym: string;
  label: string;
  recruiters: RecruiterMonth[]; // everyone with numbers this month
  weeks: { label: string; subs: number; hires: number }[];
  notes: HireNote[]; // the hired drivers written down in the tracker
  carriers: CarrierMonth[];
  totals: { subs: number; hires: number; dqp: number; atDqp: number; present: number; worked: number };
}

export const rate = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);
export const pct = (n: number | null, digits = 1) => (n == null ? "—" : `${n.toFixed(digits)}%`);

export function buildMonthReport(data: TrackerData, pipeline: Pipeline, ym: string): MonthReport {
  const rows = withEmailSubs(data.months[ym] || {}, submissionsByDay(pipeline, ym));
  const recruiters: RecruiterMonth[] = Object.entries(rows)
    .map(([name, r]) => {
      const a = attendanceCounts(r);
      return { name, subs: totalSubs(r), hires: totalHires(r), dqp: r.dqp ?? 0, atDqp: r.atDqp ?? 0, present: a.P + a.L, worked: a.P + a.L + a.A };
    })
    .filter((r) => r.subs || r.hires || r.dqp || r.atDqp || r.worked);

  const weeks = monthWeeks(ym).map((w) => {
    const first = w.days[0];
    const last = w.days[w.days.length - 1];
    let subs = 0;
    let hires = 0;
    for (const r of Object.values(rows)) {
      for (const d of w.days) subs += r.sub?.[d] ?? 0;
      hires += r.hire?.[w.idx] ?? 0;
    }
    return { label: first === last ? `${first}` : `${first}–${last}`, subs, hires };
  });

  const notes = Object.values(rows).flatMap((r) => Object.values(r.hireNotes || {}).flat());

  const byCarrier = new Map<string, CarrierMonth>();
  for (const d of pipeline.drivers) {
    if (!dayOf(d.at).startsWith(ym)) continue;
    const name = d.carrier || "Not given";
    const c = byCarrier.get(name.toLowerCase()) ?? { carrier: name, submitted: 0, dq: 0, hold: 0, hired: 0 };
    c.submitted++;
    if (d.hired.length) c.hired++;
    else if (d.dq.length) c.dq++;
    else if (d.hold.length) c.hold++;
    byCarrier.set(name.toLowerCase(), c);
  }
  const carriers = [...byCarrier.values()].sort((a, b) => b.submitted - a.submitted || a.carrier.localeCompare(b.carrier));

  const totals = recruiters.reduce(
    (t, r) => ({ subs: t.subs + r.subs, hires: t.hires + r.hires, dqp: t.dqp + r.dqp, atDqp: t.atDqp + r.atDqp, present: t.present + r.present, worked: t.worked + r.worked }),
    { subs: 0, hires: 0, dqp: 0, atDqp: 0, present: 0, worked: 0 }
  );
  return { ym, label: monthLabel(ym), recruiters, weeks, notes, carriers, totals };
}

// counts of a field across the hire notes, most first
export function countBy(notes: HireNote[], pick: (n: HireNote) => string | undefined): { name: string; n: number }[] {
  const m = new Map<string, number>();
  for (const n of notes) {
    const k = pick(n)?.trim() || "Not written";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

export function exportMonthReport(r: MonthReport, prev: MonthReport, teamOf: (name: string) => string) {
  const wb = XLSX.utils.book_new();
  const prevOf = new Map(prev.recruiters.map((p) => [p.name, p]));
  const summary = [
    ["Monthly report", r.label],
    [],
    ["", r.label, prev.label],
    ["Submissions", r.totals.subs, prev.totals.subs],
    ["Hires", r.totals.hires, prev.totals.hires],
    ["App-to-Hire %", pct(rate(r.totals.hires, r.totals.subs)), pct(rate(prev.totals.hires, prev.totals.subs))],
    ["DQP", r.totals.dqp, prev.totals.dqp],
    ["at DQP", r.totals.atDqp, prev.totals.atDqp],
    ["Attendance %", pct(rate(r.totals.present, r.totals.worked), 0), pct(rate(prev.totals.present, prev.totals.worked), 0)],
    ["Recruiters with numbers", r.recruiters.length, prev.recruiters.length],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      [...r.recruiters]
        .sort((a, b) => b.hires - a.hires || b.subs - a.subs)
        .map((x) => ({
          Recruiter: x.name,
          Team: teamOf(x.name),
          Submissions: x.subs,
          [`Submissions ${prev.label}`]: prevOf.get(x.name)?.subs ?? 0,
          Hires: x.hires,
          [`Hires ${prev.label}`]: prevOf.get(x.name)?.hires ?? 0,
          "App-to-Hire %": pct(rate(x.hires, x.subs)),
          DQP: x.dqp,
          "at DQP": x.atDqp,
          "Attendance %": pct(rate(x.present, x.worked), 0),
        }))
    ),
    "Recruiters"
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(r.weeks.map((w) => ({ Days: w.label, Submissions: w.subs, Hires: w.hires }))), "Weeks");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(r.carriers.map((c) => ({ Carrier: c.carrier, Submitted: c.submitted, "DQ'd": c.dq, "On hold": c.hold, Hired: c.hired }))),
    "Carriers"
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(r.notes.map((n) => ({ Driver: n.driver, Company: n.company, Account: n.account ?? "", State: n.state ?? "", Day: n.day, Kind: n.kind ?? "" }))),
    "Hired drivers"
  );
  XLSX.writeFile(wb, `Monthly report ${r.label}.xlsx`);
}
