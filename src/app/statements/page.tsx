import { StatementsApp } from "@/components/statements/StatementsApp";

export default function StatementsPage() {
  return (
    <main className="w-full px-6 py-6 min-w-0">
      <h1 className="text-xl font-semibold mb-1">Recruiter Statements</h1>
      <p className="text-[13px] text-[var(--cpm-text-dim)] mb-4">
        Each recruiter&apos;s monthly pay, worked out like the payroll sheet. Load the sheet from Excel or type it in, then download one or all statements as a Word file.
      </p>
      <StatementsApp />
    </main>
  );
}
