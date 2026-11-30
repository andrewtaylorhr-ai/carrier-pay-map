import { CallReviewApp } from "@/components/calls/CallReviewApp";

export default function CallsPage() {
  return (
    <main className="w-full px-6 py-6 min-w-0">
      <h1 className="text-xl font-semibold mb-1">Call Review</h1>
      <p className="text-[13px] text-[var(--cpm-text-dim)] mb-4">
        Upload a recruiter&apos;s call. It&apos;s scored on rapport, prequalification, the offer, confidence, voice, speed, listening, questioning and language, with notes on what to
        do better next time.
      </p>
      <CallReviewApp />
    </main>
  );
}
