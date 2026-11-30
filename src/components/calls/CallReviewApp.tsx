"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Mic, Trash2, Upload, X } from "lucide-react";
import { useCarrierMap } from "@/lib/carrier-map-context";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import {
  CALL_REVIEWS_KEY,
  CALL_SKILLS,
  type CallReview,
  type Transcript,
  overallScore,
  scoreCall,
  safeFileName,
  scoreColor,
  transcribeCall,
} from "@/lib/call-review";
import { CALL_REVIEW_FUNCTION } from "@/lib/call-review-function";

const card = "rounded-xl border border-[var(--cpm-border)] bg-[var(--cpm-panel)]";
const input =
  "h-8 px-2.5 rounded-lg border border-[var(--cpm-border-strong)] bg-[var(--cpm-panel-alt)] text-[12.5px] text-[var(--cpm-text)] outline-none focus:border-[var(--cpm-accent)]";
const MAX_MB = 100;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

// Upload a recruiter's call, get it scored on the 9 call skills, and keep the
// scores per recruiter to follow their progress.
export function CallReviewApp() {
  const { recruiters, getRecruiterStatus, trainees } = useCarrierMap();
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" || cloud.status === "error";
  const [reviews, setReviews] = useLocalStorageState<CallReview[]>(CALL_REVIEWS_KEY, []);
  const [recruiter, setRecruiter] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<"" | "transcribe" | "score">("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<CallReview | null>(null);
  const [transcript, setTranscript] = useState<Transcript | null>(null); // this visit only, never saved
  const [setup, setSetup] = useState(false);
  const [filter, setFilter] = useState("");

  // everyone whose calls can be reviewed, A-Z: the team, people still in
  // training, and those who left (for calls recorded before they went)
  const az = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b));
  const active = az(recruiters.filter((r) => getRecruiterStatus(r) !== "inactive"));
  const inTraining = az(Object.keys(trainees).filter((n) => trainees[n].stage === "training" && !recruiters.includes(n)));
  const left = az(recruiters.filter((r) => getRecruiterStatus(r) === "inactive"));
  const groups: [string, string[]][] = [
    ["Team", active],
    ["In training", inTraining],
    ["Left", left],
  ];

  const run = async () => {
    if (!file || !recruiter) return;
    if (file.size > MAX_MB * 1024 * 1024) return setError(`The recording is over ${MAX_MB} MB. Use a shorter or compressed (MP3) file.`);
    setError("");
    setOpen(null);
    setTranscript(null);
    try {
      setStep("transcribe");
      const t = await transcribeCall(file);
      setStep("score");
      const s = await scoreCall(recruiter, t);
      const review: CallReview = {
        ...s,
        id: crypto.randomUUID(),
        recruiter,
        at: new Date().toISOString(),
        file: safeFileName(file.name),
        duration: t.duration,
        voice: t.speakers[String(s.recruiterSpeaker)],
        by: cloud.email || undefined,
      };
      setReviews((prev) => [review, ...prev]);
      setTranscript(t);
      setOpen(review);
      setFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStep("");
    }
  };

  const shown = reviews.filter((r) => !filter || r.recruiter === filter);
  const remove = (id: string) => {
    if (!confirm("Delete this call review?")) return;
    setReviews((prev) => prev.filter((r) => r.id !== id));
    if (open?.id === id) setOpen(null);
  };

  if (!signedIn) {
    return <div className={`${card} px-4 py-8 text-center text-[13px] text-[var(--cpm-text-dim)]`}>Sign in as a manager to review calls and see the team&apos;s reviews.</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} px-4 py-3`}>
        <div className="flex items-center gap-2 mb-3">
          <Mic size={16} className="text-[var(--cpm-accent-text)]" />
          <h2 className="text-[14px] font-bold text-[var(--cpm-text)]">Review a call</h2>
          <button type="button" className="ml-auto text-[12px] text-[var(--cpm-text-faint)] hover:text-[var(--cpm-text)] hover:underline" onClick={() => setSetup((v) => !v)}>
            {setup ? "Hide setup" : "Setup"}
          </button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select className={`${input} w-[200px]`} value={recruiter} onChange={(e) => setRecruiter(e.target.value)} disabled={!!step}>
            <option value="">Recruiter…</option>
            {groups.map(([label, names]) =>
              names.length ? (
                <optgroup key={label} label={`${label} (${names.length})`}>
                  {names.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </optgroup>
              ) : null
            )}
          </select>
          <label className={`ghostBtn cursor-pointer ${step ? "opacity-50 pointer-events-none" : ""}`}>
            <Upload size={14} /> {file ? file.name : "Choose recording"}
            <input type="file" accept="audio/*,video/mp4,.m4a,.mp3,.wav,.ogg,.webm" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <button type="button" className="primaryBtn" onClick={run} disabled={!file || !recruiter || !!step}>
            {step ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
            {step === "transcribe" ? "Listening to the call…" : step === "score" ? "Scoring the call…" : "Review call"}
          </button>
        </div>
        <p className="text-[11.5px] text-[var(--cpm-text-faint)] mt-2">
          MP3, M4A, WAV or other recordings up to {MAX_MB} MB. A 10-minute call takes about a minute. Only the scores and notes are saved; the recording and transcript are not.
        </p>
        {error && <p className="text-[12.5px] text-[#ff9a9d] mt-2">{error}</p>}
      </section>

      {setup && <SetupPanel onClose={() => setSetup(false)} />}

      {open && <ReviewCard review={open} transcript={transcript?.lines.length && open === reviews[0] ? transcript : null} onClose={() => setOpen(null)} />}

      <section className={`${card} overflow-x-auto`}>
        <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-2 flex-wrap">
          <h3 className="text-[14px] font-bold text-[var(--cpm-text)]">Reviewed calls</h3>
          <span className="text-[12px] text-[var(--cpm-text-faint)]">{shown.length}</span>
          <select className={`${input} ml-auto w-[200px]`} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All recruiters</option>
            {[...new Set(reviews.map((r) => r.recruiter))].sort().map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        {!shown.length ? (
          <div className="px-4 py-6 text-center text-[12.5px] text-[var(--cpm-text-faint)]">No calls reviewed yet.</div>
        ) : (
          <table className="payTable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Recruiter</th>
                <th>Length</th>
                <th>Overall</th>
                {CALL_SKILLS.map((s) => (
                  <th key={s.key} title={s.what}>
                    {s.label}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {filter && shown.length > 1 && <AverageRow reviews={shown} />}
              {shown.map((r) => {
                const o = overallScore(r);
                return (
                  <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                    <td className="whitespace-nowrap">{day(r.at)}</td>
                    <td className="font-semibold whitespace-nowrap">{r.recruiter}</td>
                    <td>{mmss(r.duration)}</td>
                    <td className="font-bold" style={{ color: scoreColor(o) }}>
                      {o}
                    </td>
                    {CALL_SKILLS.map((s) => {
                      const v = r.skills.find((x) => x.key === s.key)?.score;
                      return (
                        <td key={s.key} style={{ color: v != null ? scoreColor(v) : undefined }}>
                          {v ?? "—"}
                        </td>
                      );
                    })}
                    <td>
                      <button
                        type="button"
                        className="text-[var(--cpm-text-faint)] hover:text-[#ff9a9d]"
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(r.id);
                        }}
                        aria-label="Delete review"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

// The picked recruiter's average on each skill, above their calls.
function AverageRow({ reviews }: { reviews: CallReview[] }) {
  const avg = (key: string) => {
    const v = reviews.flatMap((r) => r.skills.filter((s) => s.key === key).map((s) => s.score));
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  };
  const o = Math.round((reviews.reduce((n, r) => n + overallScore(r), 0) / reviews.length) * 10) / 10;
  return (
    <tr className="bg-[var(--cpm-panel-alt)]">
      <td colSpan={3} className="font-semibold">
        Average of {reviews.length} calls
      </td>
      <td className="font-bold" style={{ color: scoreColor(o) }}>
        {o}
      </td>
      {CALL_SKILLS.map((s) => {
        const v = avg(s.key);
        return (
          <td key={s.key} className="font-semibold" style={{ color: v != null ? scoreColor(v) : undefined }}>
            {v ?? "—"}
          </td>
        );
      })}
      <td />
    </tr>
  );
}

function ReviewCard({ review: r, transcript, onClose }: { review: CallReview; transcript: Transcript | null; onClose: () => void }) {
  const [showText, setShowText] = useState(false);
  const o = overallScore(r);
  const v = r.voice;
  return (
    <section className={card}>
      <div className="px-4 py-3 border-b border-[var(--cpm-border)] flex items-start gap-4 flex-wrap">
        <div className="text-center">
          <div className="text-[30px] font-bold leading-none" style={{ color: scoreColor(o) }}>
            {o}
          </div>
          <div className="text-[10.5px] text-[var(--cpm-text-faint)] mt-1">out of 10</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-[var(--cpm-text)]">
            {r.recruiter} · {day(r.at)} · {mmss(r.duration)}
          </div>
          <p className="text-[12.5px] text-[var(--cpm-text-dim)] mt-1">{r.summary}</p>
          {v && (
            <div className="flex gap-3 flex-wrap mt-2 text-[11.5px] text-[var(--cpm-text-faint)]">
              <span>
                <b className="text-[var(--cpm-text)]">{v.wpm}</b> words/min
              </span>
              <span>
                <b className="text-[var(--cpm-text)]">{v.fillers}</b> um/uh
              </span>
              <span>
                <b className="text-[var(--cpm-text)]">{v.cutIns}</b> cut-ins
              </span>
              <span>
                talked <b className="text-[var(--cpm-text)]">{r.duration ? Math.round((v.talkSec / r.duration) * 100) : 0}%</b> of the call
              </span>
            </div>
          )}
        </div>
        <button type="button" className="text-[var(--cpm-text-faint)] hover:text-[var(--cpm-text)]" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      {r.tips.length > 0 && (
        <div className="px-4 py-3 border-b border-[var(--cpm-border)]">
          <div className="text-[12px] font-bold uppercase tracking-wide text-[var(--cpm-text-faint)] mb-1.5">Work on next</div>
          <ol className="list-decimal pl-5 text-[12.5px] text-[var(--cpm-text)] flex flex-col gap-1">
            {r.tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
        </div>
      )}

      {r.moments && r.moments.length > 0 && (
        <div className="px-4 py-3 border-b border-[var(--cpm-border)]">
          <div className="text-[12px] font-bold uppercase tracking-wide text-[var(--cpm-text-faint)] mb-2">Weak moments</div>
          <div className="flex flex-col gap-2">
            {r.moments.map((m, i) => (
              <div key={i} className="flex gap-3 rounded-md bg-[var(--cpm-panel-alt)] px-3 py-2">
                <span className="text-[13px] font-bold tabular-nums text-[#ff6b6e] w-11 shrink-0">{m.at}</span>
                <div className="min-w-0 text-[12.5px]">
                  <div className="text-[var(--cpm-text)]">
                    {m.what} <span className="text-[11px] text-[var(--cpm-text-faint)]">· {CALL_SKILLS.find((s) => s.key === m.skill)?.label ?? m.skill}</span>
                  </div>
                  {m.said && <div className="italic text-[var(--cpm-text-faint)] mt-0.5">Said: &ldquo;{m.said}&rdquo;</div>}
                  {m.better && (
                    <div className="text-[var(--cpm-text-dim)] mt-0.5">
                      <b className="text-[#4ade80]">Better:</b> &ldquo;{m.better}&rdquo;
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-px bg-[var(--cpm-border)] sm:grid-cols-2 lg:grid-cols-3">
        {CALL_SKILLS.map((s) => {
          const x = r.skills.find((k) => k.key === s.key);
          if (!x) return null;
          return (
            <div key={s.key} className="bg-[var(--cpm-panel)] px-4 py-3">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[13px] font-semibold text-[var(--cpm-text)]">{s.label}</span>
                <span className="ml-auto text-[14px] font-bold" style={{ color: scoreColor(x.score) }}>
                  {x.score}/10
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--cpm-panel-alt)] overflow-hidden mb-2">
                <div className="h-full" style={{ width: `${x.score * 10}%`, background: scoreColor(x.score) }} />
              </div>
              <p className="text-[12px] text-[var(--cpm-text-dim)]">
                <b className="text-[#4ade80]">Good:</b> {x.good}
              </p>
              <p className="text-[12px] text-[var(--cpm-text-dim)] mt-1">
                <b className="text-[#f5b84a]">Improve:</b> {x.improve}
              </p>
              {x.quote && <p className="text-[11.5px] italic text-[var(--cpm-text-faint)] mt-1">&ldquo;{x.quote}&rdquo;</p>}
            </div>
          );
        })}
      </div>

      {(r.prequalAsked.length > 0 || r.prequalMissed.length > 0) && (
        <div className="px-4 py-3 border-t border-[var(--cpm-border)] grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-[12px] font-bold text-[#4ade80] mb-1">Screening questions asked</div>
            <ul className="text-[12px] text-[var(--cpm-text-dim)] flex flex-col gap-0.5">
              {r.prequalAsked.map((q, i) => (
                <li key={i}>✓ {q}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-[12px] font-bold text-[#ff9a9d] mb-1">Missed</div>
            <ul className="text-[12px] text-[var(--cpm-text-dim)] flex flex-col gap-0.5">
              {r.prequalMissed.length ? r.prequalMissed.map((q, i) => <li key={i}>✗ {q}</li>) : <li>Nothing missed</li>}
            </ul>
          </div>
        </div>
      )}

      {transcript && (
        <div className="px-4 py-3 border-t border-[var(--cpm-border)]">
          <button type="button" className="text-[12px] text-[var(--cpm-accent-text)] hover:underline" onClick={() => setShowText((v) => !v)}>
            {showText ? "Hide transcript" : "Show transcript (not saved)"}
          </button>
          {showText && (
            <div className="mt-2 max-h-[360px] overflow-y-auto flex flex-col gap-1 text-[12px]">
              {transcript.lines.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <span className="text-[var(--cpm-text-faint)] tabular-nums w-10 shrink-0">{mmss(l.at)}</span>
                  <span className="font-semibold w-[72px] shrink-0" style={{ color: l.speaker === r.recruiterSpeaker ? "var(--cpm-accent-text)" : "var(--cpm-text-dim)" }}>
                    {l.speaker === r.recruiterSpeaker ? "Recruiter" : "Driver"}
                  </span>
                  <span className="text-[var(--cpm-text)]">{l.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function SetupPanel({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CALL_REVIEW_FUNCTION);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Couldn't copy the code.");
    }
  };
  const step = "flex gap-2.5 text-[12.5px] text-[var(--cpm-text-dim)]";
  const num = "w-5 h-5 shrink-0 rounded-full bg-[var(--cpm-accent)] text-[var(--cpm-accent-ink)] text-[11px] font-bold flex items-center justify-center";
  const link = "text-[var(--cpm-accent-text)] underline";
  return (
    <section className={card}>
      <div className="px-4 py-2.5 border-b border-[var(--cpm-border)] flex items-center gap-2">
        <h3 className="text-[14px] font-bold text-[var(--cpm-text)]">Call review setup · once, about 15 minutes</h3>
        <button type="button" className="ml-auto text-[var(--cpm-text-faint)] hover:text-[var(--cpm-text)]" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>
      <ol className="px-4 py-3 flex flex-col gap-2.5">
        <li className={step}>
          <span className={num}>1</span>
          <span>
            <b className="text-[var(--cpm-text)]">Deepgram key</b> (turns the recording into text).{" "}
            <a className={link} href="https://console.deepgram.com/signup" target="_blank" rel="noreferrer">
              Sign up at Deepgram
            </a>
            , then API Keys → Create a New API Key. Copy it somewhere safe for step 3.
          </span>
        </li>
        <li className={step}>
          <span className={num}>2</span>
          <span>
            <b className="text-[var(--cpm-text)]">Claude key</b> (scores the call).{" "}
            <a className={link} href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
              Claude Console → API keys
            </a>{" "}
            → Create Key. Add a payment method under Billing.
          </span>
        </li>
        <li className={step}>
          <span className={num}>3</span>
          <span>
            <b className="text-[var(--cpm-text)]">Add both keys to Supabase.</b> In your project open{" "}
            <a className={link} href="https://supabase.com/dashboard/project/cwagyfzverxrmjridwsu/functions/secrets" target="_blank" rel="noreferrer">
              Edge Functions → Secrets
            </a>{" "}
            and add <code>DEEPGRAM_API_KEY</code> and <code>ANTHROPIC_API_KEY</code>. Never paste these keys anywhere else, including this app or a chat.
          </span>
        </li>
        <li className={step}>
          <span className={num}>4</span>
          <span>
            <b className="text-[var(--cpm-text)]">Add the function.</b> Open{" "}
            <a className={link} href="https://supabase.com/dashboard/project/cwagyfzverxrmjridwsu/functions" target="_blank" rel="noreferrer">
              Edge Functions
            </a>{" "}
            → Deploy a new function → Via Editor. Set the Function name (at the bottom) to <code>review-call</code> but keep the file named <code>index.ts</code>, delete the sample code and paste this.{" "}
            <button type="button" className="ghostBtn !inline-flex !h-6 !px-2 align-middle" onClick={copy}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy the code"}
            </button>{" "}
            Then click Deploy function. In the function&apos;s <b>Settings</b>, turn <b>off</b> &ldquo;Verify JWT with legacy secret&rdquo; and save; the code checks that
            you&apos;re signed in itself.
          </span>
        </li>
        <li className={step}>
          <span className={num}>5</span>
          <span>
            <b className="text-[var(--cpm-text)]">Try it.</b> Pick a recruiter, choose a short recording and click Review call.
          </span>
        </li>
      </ol>
    </section>
  );
}
