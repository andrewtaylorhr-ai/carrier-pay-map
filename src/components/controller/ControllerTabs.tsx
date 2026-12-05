"use client";

import { Gauge, GraduationCap } from "lucide-react";
import { useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { ControllerApp } from "./ControllerApp";
import { PerformanceApp } from "./PerformanceApp";

type Tab = "new" | "performance";

const TEXT: Record<Tab, string> = {
  new: "New recruiters from first training day to first hire: training, quality control, approval and the dates for each step.",
  performance: "Every recruiter's month at a glance: Very good, Good, Medium or Low, with your notes on each of them.",
};

export function ControllerTabs() {
  const [tab, setTab] = useLocalStorageState<Tab>("cpm_controllerTab", "new");
  return (
    <>
      <div className="flex items-center gap-3 flex-wrap mb-1">
        <h1 className="text-xl font-semibold">Controller</h1>
        <div className="segTabs">
          <button type="button" className={tab === "new" ? "active" : undefined} onClick={() => setTab("new")}>
            <GraduationCap size={14} /> New recruiters
          </button>
          <button type="button" className={tab === "performance" ? "active" : undefined} onClick={() => setTab("performance")}>
            <Gauge size={14} /> Performance
          </button>
        </div>
      </div>
      <p className="text-[13px] text-[var(--cpm-text-dim)] mb-4">{TEXT[tab]}</p>
      {tab === "performance" ? <PerformanceApp /> : <ControllerApp />}
    </>
  );
}
