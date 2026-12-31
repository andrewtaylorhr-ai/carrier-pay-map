import { HiredApp } from "@/components/hired/HiredApp";

export default function HiredPage() {
  return (
    <main className="w-full px-6 py-6 min-w-0">
      <h1 className="text-xl font-semibold mb-1">Hired Drivers</h1>
      <p className="text-[13px] text-[var(--cpm-text-dim)] mb-4">
        Every driver marked Hired in the Updates tab of the HR Department Excel file, by month and by year.
      </p>
      <HiredApp />
    </main>
  );
}
