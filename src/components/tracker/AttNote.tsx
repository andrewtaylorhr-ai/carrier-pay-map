"use client";

// The reason written on a Late, Absent or Off day in the Attendance sheet.
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { ATTENDANCE_LABEL, dayLabel, type Attendance } from "@/lib/tracker";

export const NEEDS_REASON: Attendance[] = ["L", "A", "O"];

export function AttNoteBox({
  recruiter,
  ym,
  day,
  mark,
  note,
  at,
  onChange,
  onClose,
}: {
  recruiter: string;
  ym: string;
  day: number;
  mark: Attendance;
  note: string;
  at: { x: number; y: number; below: boolean };
  onChange: (note: string) => void;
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

  return (
    <div
      ref={box}
      className="hireNotes !w-[340px]"
      style={{ left: at.x, ...(at.below ? { top: at.y } : { bottom: window.innerHeight - at.y }) }}
      role="dialog"
      aria-label={`Reason for ${recruiter}, ${dayLabel(ym, day)}`}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-[var(--cpm-text)] truncate">{recruiter}</div>
          <div className="text-[11px] text-[var(--cpm-text-faint)]">
            {ATTENDANCE_LABEL[mark]} · {dayLabel(ym, day)}
          </div>
        </div>
        <button type="button" className="iconBtn ml-auto" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>
      <textarea
        className="noteIn w-full !h-[70px] py-1.5 resize-none"
        placeholder={mark === "L" ? "Why late? e.g. traffic, 20 min" : mark === "A" ? "Why absent? e.g. sick" : "Why off? e.g. vacation"}
        value={note}
        autoFocus
        onChange={(e) => onChange(e.target.value)}
        aria-label="Reason"
      />
    </div>
  );
}
