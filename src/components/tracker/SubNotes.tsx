"use client";

// The note on a week's Submission cell: every driver submitted that week with
// their carrier. Drivers from the Driver Pipeline emails are listed by
// themselves; others are typed in and count toward that day's submissions.
import { useEffect, useRef } from "react";
import { Mail, Plus, Trash2, X } from "lucide-react";
import { CARRIERS, CARRIER_ORDER } from "@/lib/carriers/data";
import { dayLabel, weekdayShort, type SubNote, type Week } from "@/lib/tracker";

const COMPANIES = [...CARRIER_ORDER.map((id) => CARRIERS[id].label), "Barr-Nunn", "Day & Ross"];

export interface EmailSub {
  name: string;
  carrier: string;
  day: number;
}

export const subNoteMissing = (n: SubNote) => !n.driver.trim() || !n.company.trim();

// One line per driver for the hover text.
export const subsTitle = (ym: string, email: EmailSub[], notes: SubNote[]) =>
  [
    ...email.map((e) => `${e.name || "(no name)"} · ${e.carrier || "(no carrier)"} · ${dayLabel(ym, e.day)} (email)`),
    ...notes.map((n) => `${n.driver.trim() || "(no name)"} · ${n.company.trim() || "(no carrier)"} · ${dayLabel(ym, n.day)}`),
  ].join("\n");

export function SubNotesBox({
  recruiter,
  ym,
  week,
  email,
  notes,
  unnamed,
  at,
  today,
  usedCompanies,
  onChange,
  onClose,
}: {
  recruiter: string;
  ym: string;
  week: Week;
  email: EmailSub[];
  notes: SubNote[];
  unnamed: number; // submissions counted in the day cells with no driver listed
  at: { x: number; y: number; below: boolean };
  today: number | null;
  usedCompanies: string[];
  onChange: (notes: SubNote[]) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  const defaultDay = today && week.days.includes(today) ? today : week.days[week.days.length - 1];
  const set = (i: number, patch: Partial<SubNote>) => onChange(notes.map((n, j) => (j === i ? { ...n, ...patch } : n)));
  const listId = `subco-${recruiter}-${week.idx}`.replace(/\W/g, "");

  return (
    <div
      ref={box}
      className="hireNotes"
      style={{ left: at.x, ...(at.below ? { top: at.y } : { bottom: window.innerHeight - at.y }) }}
      role="dialog"
      aria-label={`Submissions for ${recruiter}, week ${week.idx + 1}`}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-[var(--cpm-text)] truncate">{recruiter} · submissions</div>
          <div className="text-[11px] text-[var(--cpm-text-faint)]">
            {week.days.length === 1
              ? `${weekdayShort(ym, week.days[0])} ${dayLabel(ym, week.days[0])}`
              : `Week ${week.idx + 1} · ${dayLabel(ym, week.days[0])} – ${dayLabel(ym, week.days[week.days.length - 1])}`}
          </div>
        </div>
        <button type="button" className="iconBtn ml-auto" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      {!email.length && !notes.length && (
        <div className="text-[12px] text-[var(--cpm-text-dim)] py-1">No drivers listed {week.days.length === 1 ? "this day" : "this week"} yet.</div>
      )}
      <div className="flex flex-col gap-1.5">
        {email.map((e, i) => (
          <div key={`e${i}`} className="hireNoteLine items-center text-[12.5px]">
            <span className="text-[11px] font-bold text-[var(--cpm-text-faint)] w-4 text-right">{i + 1}</span>
            <span className="flex-[3] min-w-0 truncate font-semibold text-[var(--cpm-text)]">{e.name || "(no name)"}</span>
            <span className="flex-[2] min-w-0 truncate text-[var(--cpm-text-dim)]">{e.carrier || "(no carrier)"}</span>
            <span className="w-[74px] text-[var(--cpm-text-dim)]">{dayLabel(ym, e.day)}</span>
            <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--cpm-text-faint)]" title="From the Driver Pipeline emails">
              <Mail size={12} /> email
            </span>
          </div>
        ))}
        <datalist id={listId}>
          {[...new Set([...COMPANIES, ...usedCompanies])].map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {notes.map((n, i) => (
          <div key={i} className={`hireNoteLine${subNoteMissing(n) ? " missing" : ""}`}>
            <span className="text-[11px] font-bold text-[var(--cpm-text-faint)] w-4 text-right self-center">{email.length + i + 1}</span>
            <input
              className="noteIn flex-[3]"
              placeholder="Driver full name"
              value={n.driver}
              autoFocus={i === notes.length - 1 && !n.driver}
              onChange={(e) => set(i, { driver: e.target.value })}
              aria-label={`Submission ${i + 1} driver full name`}
            />
            <input
              className="noteIn flex-[2]"
              placeholder="Carrier"
              list={listId}
              value={n.company}
              onChange={(e) => set(i, { company: e.target.value })}
              aria-label={`Submission ${i + 1} carrier`}
            />
            <select className="noteIn w-[74px]" value={n.day} onChange={(e) => set(i, { day: Number(e.target.value) })} aria-label={`Submission ${i + 1} date`}>
              {week.days.map((d) => (
                <option key={d} value={d}>
                  {dayLabel(ym, d)}
                </option>
              ))}
            </select>
            <button type="button" className="iconBtn" onClick={() => onChange(notes.filter((_, j) => j !== i))} aria-label={`Remove submission ${i + 1}`}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
      {unnamed > 0 && (
        <div className="mt-2 text-[11.5px] text-[#eab308]">
          {unnamed} submission{unnamed === 1 ? "" : "s"} typed as a number with no driver listed. Add them below.
        </div>
      )}
      <button type="button" className="ghostBtn mt-2" onClick={() => onChange([...notes, { driver: "", company: "", day: defaultDay }])}>
        <Plus size={14} /> Add submission
      </button>
      <div className="mt-2 text-[10.5px] leading-snug text-[var(--cpm-text-faint)]">
        Drivers from the submission emails show up by themselves. A driver typed here counts as a submission on the day picked. No SSN or phone.
      </div>
    </div>
  );
}
