"use client";

// Call review: a manager uploads a recruiter's call recording, the review-call
// Edge Function (call-review-function.ts) turns it into a transcript and
// scores it, and the scores are kept for the team under CALL_REVIEWS_KEY.
// The recording and the transcript are never saved, since they hold the
// driver's details.
import { sb } from "@/lib/cloud";

export const CALL_REVIEWS_KEY = "cdlPayMapCallReviews";

export const CALL_SKILLS = [
  { key: "rapport", label: "Building rapport", what: "Warm, friendly opening; uses the driver's name; connects before screening." },
  { key: "prequal", label: "Prequalification", what: "Covers the screening questions in the script: location, CDL, experience, work history, preferences, MVR, accidents, DUI, criminal, recent applications." },
  { key: "offer", label: "Offer", what: "Presents a job that fits what the driver wants: pay, home time, freight, benefits; handles objections; moves to the application." },
  { key: "confidence", label: "Confidence", what: "Sounds sure of the jobs and the process, leads the call, doesn't hesitate or apologize." },
  { key: "voice", label: "Voice control", what: "Speaks clearly and confidently, steady tone and volume." },
  { key: "speed", label: "Speaking speed", what: "Doesn't rush the words; a pace the driver can follow." },
  { key: "listening", label: "Active listening", what: "Lets the driver finish speaking, doesn't cut in, picks up on what the driver said." },
  { key: "questioning", label: "Questioning", what: "Asks relevant follow-up questions instead of only reading the list." },
  { key: "language", label: "Professional language", what: "Avoids unnecessary words and fillers (um, uh, like, you know); no slang." },
] as const;

export type CallSkillKey = (typeof CALL_SKILLS)[number]["key"];

export type SpeakerVoice = { talkSec: number; words: number; wpm: number; fillers: number; cutIns: number; longestSec: number; turns: number };

export type Transcript = {
  duration: number; // seconds
  speakers: Record<string, SpeakerVoice>;
  lines: { speaker: number; at: number; text: string }[];
};

export type CallScores = {
  recruiterSpeaker: number;
  summary: string;
  skills: { key: CallSkillKey; score: number; good: string; improve: string; quote: string }[];
  tips: string[];
  moments?: { at: string; skill: CallSkillKey; what: string; said: string; better: string }[]; // older reviews have none
  prequalAsked: string[];
  prequalMissed: string[];
};

// One saved review.
export type CallReview = CallScores & {
  id: string;
  recruiter: string;
  at: string; // when it was reviewed
  file: string;
  duration: number;
  voice?: SpeakerVoice; // the recruiter's measurements
  by?: string; // the manager who uploaded it
};

export const overallScore = (r: Pick<CallScores, "skills">) =>
  r.skills.length ? Math.round((r.skills.reduce((n, s) => n + s.score, 0) / r.skills.length) * 10) / 10 : 0;

export const scoreColor = (n: number) => (n >= 8 ? "#4ade80" : n >= 6 ? "#f5b84a" : "#ff6b6e");

// a little over Supabase's own limit for one function run
const STEP_TIMEOUT_MS = 160_000;

async function call<T>(step: string, body: Blob | object, contentType?: string): Promise<T> {
  const { data, error } = await sb().functions.invoke(`review-call/${step}`, {
    body: body as Blob,
    headers: contentType ? { "Content-Type": contentType } : undefined,
    timeout: STEP_TIMEOUT_MS,
  });
  if (error) {
    // no answer at all: timed out, offline, or the function isn't deployed
    // (an undeployed function fails the browser's CORS check)
    if (error.name === "FunctionsFetchError") {
      const cause = (error as { context?: { name?: string } }).context;
      if (cause?.name === "TimeoutError" || cause?.name === "AbortError")
        throw new Error("The review took too long and was stopped. Try a shorter recording, or check review-call → Logs in Supabase.");
      throw new Error("Couldn't reach the review-call function. Check your internet, and that it's deployed in Supabase (see Setup).");
    }
    // the function's own message, when it sent one
    let msg = error.message;
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.error) msg = j.error;
    } catch {
      // keep the general message
    }
    if (/not found|404/i.test(msg)) msg = "The review-call function isn't set up in Supabase yet. Open Setup on this page.";
    throw new Error(msg);
  }
  return data as T;
}

// recording names often carry the driver's phone number ("Call recording of
// (480) 888-6833 at ..."), so it's hidden before the name is saved
export const safeFileName = (name: string) => name.replace(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, "[phone]");

export const transcribeCall = (file: File) => call<Transcript>("transcribe", file, file.type || "audio/mpeg");
export const scoreCall = (recruiter: string, transcript: Transcript) => call<CallScores>("score", { recruiter, transcript });
