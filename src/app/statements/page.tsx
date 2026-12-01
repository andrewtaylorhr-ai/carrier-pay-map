import { StatementsApp } from "@/components/statements/StatementsApp";

export default function StatementsPage() {
  return (
    <main className="w-full px-6 py-6 min-w-0">
      <h1 className="text-xl font-semibold mb-1">Recruiter Statements</h1>
      <p className="text-[13px] text-[var(--cpm-text-dim)] mb-4">
        Each recruiter&apos;s monthly pay statement: Fix plus pay for every driver hired, from the Daily Tracker. Print one or all, or save them as PDF.
      </p>
      <StatementsApp />
    </main>
  );
}
