// The Supabase Edge Function the manager pastes into the dashboard (Edge
// Functions -> Deploy a new function -> Via editor, named "review-call"):
//   POST /review-call/token  a Deepgram key that works for 2 minutes, so the
//                            browser sends the recording straight to Deepgram
//                            (Supabase stalls on uploads of more than a few
//                            hundred KB)
//   POST /review-call/score  the transcript -> Claude: the skill scores
// The keys live in the project's Edge Function secrets (DEEPGRAM_API_KEY,
// ANTHROPIC_API_KEY), never in the app. Only signed-in managers can call it,
// and nothing is stored.
import { CALL_STEPS } from "@/lib/training-content";
import { CALL_SKILLS } from "@/lib/call-review";

export const CALL_REVIEW_FUNCTION_NAME = "review-call";

const steps = CALL_STEPS.map((s, i) => `${i + 1}. ${s.title}: ${s.goal}`).join("\n");
const skills = CALL_SKILLS.map((s) => `- ${s.key} (${s.label}): ${s.what}`).join("\n");

export const CALL_REVIEW_FUNCTION = `// Call review: a recruiter's call recording -> transcript (Deepgram) -> scores (Claude).
// Secrets needed (Edge Functions -> Secrets): DEEPGRAM_API_KEY, ANTHROPIC_API_KEY.
// No imports, so the dashboard editor can deploy it as it is.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: Object.assign({ "Content-Type": "application/json" }, CORS) });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // read the request first: answering before it's read stalls the connection
    const raw = await req.text();
    // only signed-in managers (checked here, so "Verify JWT with legacy
    // secret" can stay off in the function's settings)
    const who = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { Authorization: req.headers.get("authorization") || "", apikey: req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "" },
    });
    if (!who.ok) return json({ error: "Sign in as a manager to review calls." }, 401);
    const path = new URL(req.url).pathname;
    if (path.endsWith("/token")) return json(await token());
    if (path.endsWith("/score")) return json(await score(JSON.parse(raw)));
    return json({ error: "Unknown step" }, 404);
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
});

async function token() {
  const key = Deno.env.get("DEEPGRAM_API_KEY");
  if (!key) throw new Error("DEEPGRAM_API_KEY isn't set in the Edge Function secrets.");
  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: "Token " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 120 }),
  });
  if (!res.ok) throw new Error("Deepgram: " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return { token: data.access_token };
}

const CALL_STEPS = ${JSON.stringify(steps)};
const SKILLS = ${JSON.stringify(skills)};
const KEYS = ${JSON.stringify(CALL_SKILLS.map((s) => s.key))};

const SYSTEM = [
  "You coach truck-driver recruiters at Class A Recruiting. You review one recorded phone call between a recruiter and a CDL driver and score the recruiter, never the driver.",
  "The transcript comes from speech-to-text, split by speaker (Speaker 0, Speaker 1...). Work out which speaker is the recruiter: they introduce themselves, ask the screening questions and present the job.",
  "The voice measurements were taken from the audio itself: words per minute, filler sounds (um, uh), and cut-ins (starting to talk while the other person was still talking). Use them for voice control, speaking speed and active listening; a comfortable phone pace is roughly 130-160 words per minute.",
  "Our call script has these steps:\\n" + CALL_STEPS,
  "Score each skill from 1 (poor) to 10 (excellent):\\n" + SKILLS,
  "For each skill give one sentence on what went well, one concrete thing to do differently next call, and a short quote from the recruiter that shows it (under 20 words, or empty if there is none). Never quote a phone number, email, SSN, license number or address.",
  "Also list the weak moments: the specific points in the call where the recruiter made a mistake or missed a chance (talked over the driver, ignored an objection or a question, skipped a screening question, rushed, pitched the wrong job, ended without a next step). For each give the time from the transcript (mm:ss), the skill it belongs to, what happened, what the recruiter said (under 20 words, or empty), and a better line they could have said instead. Most important first, at most 8; an empty list if the call had none.",
  "Be fair and specific: a short call that ended early can't show an offer, so score what isn't there low and say why. Write plainly for the recruiter to read.",
].join("\\n\\n");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["recruiterSpeaker", "summary", "skills", "tips", "moments", "prequalAsked", "prequalMissed"],
  properties: {
    recruiterSpeaker: { type: "integer", description: "Which speaker number is the recruiter" },
    summary: { type: "string", description: "Two or three sentences on how the call went" },
    skills: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "score", "good", "improve", "quote"],
        properties: {
          key: { type: "string", enum: KEYS },
          score: { type: "integer", description: "1 to 10" },
          good: { type: "string" },
          improve: { type: "string" },
          quote: { type: "string" },
        },
      },
    },
    tips: { type: "array", items: { type: "string" }, description: "The three most important things to work on, most important first" },
    moments: {
      type: "array",
      description: "Weak moments in the call, most important first",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["at", "skill", "what", "said", "better"],
        properties: {
          at: { type: "string", description: "Time in the call, mm:ss" },
          skill: { type: "string", enum: KEYS },
          what: { type: "string", description: "What went wrong at this point" },
          said: { type: "string", description: "What the recruiter said, or empty" },
          better: { type: "string", description: "A better line to say instead" },
        },
      },
    },
    prequalAsked: { type: "array", items: { type: "string" }, description: "Screening questions the recruiter asked" },
    prequalMissed: { type: "array", items: { type: "string" }, description: "Screening questions from the script they skipped" },
  },
};

const mmss = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

async function score(body) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY isn't set in the Edge Function secrets.");
  const t = body.transcript;
  const voice = Object.entries(t.speakers)
    .map(([id, s]) => "Speaker " + id + ": talked " + mmss(s.talkSec) + ", " + s.wpm + " words per minute, " + s.fillers + " filler sounds, " + s.cutIns + " cut-ins, longest turn " + s.longestSec + "s")
    .join("\\n");
  const text = t.lines.map((l) => "[" + mmss(l.at) + "] Speaker " + l.speaker + ": " + l.text).join("\\n");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "server-side-fallback-2026-07-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: "Recruiter: " + (body.recruiter || "unknown") + "\\nCall length: " + mmss(t.duration) + "\\n\\nVoice measurements:\\n" + voice + "\\n\\nTranscript:\\n" + text,
        },
      ],
    }),
  });
  const msg = await res.json();
  if (!res.ok) throw new Error("Claude: " + ((msg.error && msg.error.message) || res.status));
  if (msg.stop_reason === "refusal") throw new Error("Claude couldn't review this call.");
  if (msg.stop_reason === "max_tokens") throw new Error("The review was cut off. Try a shorter recording.");
  const out = msg.content.find((b) => b.type === "text");
  if (!out) throw new Error("No review came back.");
  return JSON.parse(out.text);
}
`;
