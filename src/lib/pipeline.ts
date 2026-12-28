// Driver Pipeline: the drivers our team submits, their follow-ups and DQP
// schedules, read from the no-reply@classarecruitinginc.com emails.
//
// A Google Apps Script in the manager's Gmail (pipeline-script.ts) reads the
// emails every 10 minutes and adds each as a row of the pipeline_events table
// (pipeline-events.ts); its progress is the shared key PIPELINE_INBOX_KEY.
// Only that script writes them; the app only reads them. What the app's users
// change here (recruiter names, removed emails) lives in PIPELINE_KEY.
// A submission's phone and email are saved in their own fields; any written
// inside a message are masked.

export const PIPELINE_INBOX_KEY = "cdlPayMapPipelineInbox";
export const PIPELINE_KEY = "cdlPayMapPipeline";
export const PIPELINE_SENDER = "no-reply@classarecruitinginc.com";
// Every email's day is counted in US Central time, so the whole team counts
// the same day whatever their own time zone.
export const PIPELINE_TZ = "America/Chicago";

export type PipelineEventType = "submission" | "followup" | "dqp" | "dq" | "hold" | "hired";

export interface PipelineEvent {
  id: string; // Gmail message id
  type: PipelineEventType;
  at: string; // ISO time the email arrived
  driver?: string; // submissions: the Name field; notes: the name in the subject
  carrier?: string;
  account?: string; // submissions: the Account line, if the email has one
  phone?: string; // submissions: the driver's phone
  email?: string; // submissions: the driver's email
  recruiter?: string; // as written in the email
  message?: string; // Recruiter Message, or the newest note of a follow-up / DQP email
  subject?: string;
}

export interface PipelineInbox {
  events: PipelineEvent[]; // in the app: the table's rows; older scripts saved them here
  updatedAt?: string; // last time the script saved
  filledTo?: string; // the script has read every email from here to now
  readTo?: string; // ... and every new email up to here
}

export interface PipelineSettings {
  aliases: Record<string, string>; // recruiter name in the emails -> roster name ("" = not ours)
  hidden?: string[]; // ids of emails removed from the pipeline
}

export const EMPTY_INBOX: PipelineInbox = { events: [] };
export const EMPTY_PIPELINE: PipelineSettings = { aliases: {} };

// Phone numbers, emails and SSNs are taken out of any text we show or save.
export function maskPrivate(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[removed]")
    .replace(/(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[phone]");
}

// The account the driver was submitted to, from the recruiter message:
// "Account - Walmart - Arcadia, FL - Pay …", "Applied For: Local Intermodal -
// Montebello, CA - Pay …", "Run: MNE Hammond, IN", else a JB Hunt job number.
const ACCOUNT_RE =
  /(?:\baccount(?:\s*name)?|\bapplied for|\brun)\s*[:\-–—]\s*(.+?)(?=\s*[-–—]?\s*\b(?:pay|home ?time|schedule|app(?:lication)?|confirmation|when|recruiter|job|experience|scheduler)\b|$)/i;
export function accountOf(message: string): string {
  const m = message.replace(/\s+/g, " ").match(ACCOUNT_RE);
  const a = m?.[1].replace(/^[\s\-–—:]+|[\s\-–—:,]+$/g, "");
  if (a) return a.slice(0, 80);
  const job = message.match(/\bjob\s*(?:number|#|no\.?)\s*[:\-–]?\s*(\d{3,})/i);
  return job ? `Job #${job[1]}` : "";
}

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: PIPELINE_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
// "YYYY-MM-DD" in US Central time
export const dayOf = (iso: string) => dayFmt.format(new Date(iso));
export const todayDay = () => dayFmt.format(new Date());

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// The roster name for a recruiter name written in an email: a name picked by
// the user, else the same name (either word order, since some emails put the
// surname first), else a unique first-name match on either word.
export function rosterName(emailName: string | undefined, roster: string[], aliases: Record<string, string>): string | null {
  if (!emailName) return null;
  const key = emailName.trim();
  if (key in aliases) return aliases[key] || null;
  const n = norm(key);
  const words = n.split(" ");
  const flipped = [...words].reverse().join(" ");
  const same = roster.find((r) => norm(r) === n || norm(r) === flipped);
  if (same) return same;
  const byFirst = roster.filter((r) => words.includes(norm(r).split(" ")[0]));
  return byFirst.length === 1 ? byFirst[0] : null;
}

// What a follow-up note says, read from its text (not the type the Gmail
// script saved, so notes already read are sorted the same way). A DQ wins over
// a schedule, since a DQ note often repeats the DQP that came before it.
// "Scheduled" needs the word in the past tense next to the DQP or a date, so
// "I may be able to schedule them once the Clearinghouse is done" isn't one.
// "placed on a Security Hold", "30 Day Security Hold", "he is on hold"
// "has been hired", "was hired and has dispatched", "You are all set to invoice!",
// "Status changed from Pending to Hired"
// but not "was hired by another company" / "got hired elsewhere"
const HIRED_NOTE =
  /\b(?:has been|was|got) hired\b(?! (?:elsewhere|somewhere else|(?:by|at|with|on with) (?:another|a different|some other|someone else)))|\bset to invoice\b|status changed from [\w ]+? to hired\b/i;
const HOLD_NOTE = /\bsecurity hold\b|\b(?:is|was|been|placed|put|now) (?:on|under) (?:a )?hold\b/i;
// "Unfortunately Swift has declined to move forward with this application"
const DQ_NOTE =
  /\bDQ(?:['’]?e?d)?\b|\bBQA\b|\bdisqualif|status changed from [\w ]+? to denied\b|\b(?:has|have) declined to (?:move|proceed) forward\b|\b(?:will not|won['’]?t|unable to|not able to) (?:be )?(?:move|moving|proceed|proceeding) forward with (?:this|the|your|his|her) (?:application|driver|candidate)\b/i;
// The carrier turning a driver down in other words: "SWD NQ at this time",
// "NQ-Corporate holistic pass", "This driver is not qualified", "Better
// qualified applicants available", "Swift does not want to bring this driver
// on", "You can close the file", "Too much U/E" (unemployment: DQ for work history)
const DQ_WH = /too much (?:u\s*\/\s*e|unemployment)|\bu\s*\/\s*e\b|\bDQ WH\b/i;
const DQ_MORE =
  /\bNQ\b|\bnot qualified\b|\byou (?:can|may) close (?:the |this |his |her |out (?:the |this )?)?file\b|\bbetter qualified\b|\bholi?stic\b|(?:does not|doesn['’]?t|do not|don['’]?t) want to (?:bring|hire|onboard|move forward with (?:this|the|your) (?:driver|application|candidate))/i;
const isDqNote = (text: string) => DQ_NOTE.test(text) || DQ_MORE.test(text) || DQ_WH.test(text);
// "Please disregard this was sent in error": the note just before it doesn't count
const DISREGARD_NOTE = /\bdisregard\b|\bsent in error\b|\bsent by mistake\b|\bwrong driver\b/i;
// The words of such a note that name what it takes back ("disregard the DQ",
// "DQP was sent in error"), so they aren't read as a new DQ or DQP
const TAKEN_BACK =
  /\bdisregard\b(?: (?:the|this|that|my|last|previous|prior|above|earlier|his|her|security))*(?: (?:DQP|DQ(?:['’]?e?d)?|hold|denial)\b)?(?: (?:note|message|email|update|status)\b)?|\b(?:DQP|DQ(?:['’]?e?d)?|hold|denial)(?: (?:note|message|email|update|status))?(?: (?:was|were))? sent (?:in error|by mistake)\b/gi;
const DQP_NOTE =
  /\bscheduled (?:a |the )?DQP\b|\bscheduled (?:for (?:a |the |his |her )?)?(?:DQP|in[- ]person|orientation)\b|\bDQP (?:is |was |has been |date )?scheduled\b|\bscheduled for (?:mon|tue|wed|thu|fri|sat|sun|\d)|\b(?:driver|he|she|they) (?:is|was|has been|have been|are|were) scheduled\b(?! (?:for |to )?(?:a |the )?(?:call|phone|interview|drug|test|physical))|\bscheduled (?:on )?\d{1,2}\/\d{1,2}\b|\b(?:confirmed|scheduled|booked) for (?:the )?(?:ORT|DQP|orientation)\b/i;
export function noteKind(text: string): "hired" | "dq" | "hold" | "dqp" | "followup" {
  if (HIRED_NOTE.test(text)) return "hired";
  if (isDqNote(text)) return "dq";
  if (HOLD_NOTE.test(text)) return "hold";
  if (DQP_NOTE.test(text)) return "dqp";
  return "followup";
}

// The step a follow-up note is about, read from its text; the first match
// wins, so "moving to no response, lvm" is No response, not Calling.
export const FOLLOW_STEPS = [
  // closed for no response; a plain "called, no response" is still Calling
  {
    key: "noresp",
    label: "No response",
    color: "#a1a1aa",
    re: /\bmov(?:e|ed|ing) (?:to |in ?to )?no response\b|\bno (?:response|contact)\b.{0,40}(?:clos|file)|final action completed|\bunresponsive\b|never received a response|waiting (?:for|on) (?:his|her|their|the driver['’]?s?) response|\bstill interested\b/i,
  },
  {
    key: "declined",
    label: "Declined / NQ",
    color: "#ff6b6e",
    re: /\bdeclined?\b|\bNQ\b|does not want|doesn['’]?t want|not (?:be )?(?:able to )?(?:moving|move|proceed\w*) forward|out of (?:the )?hiring (?:area|radius)|not in the hiring area|holi?s?t?i?c review|better qualified|not qualif|required experience|denied rehire|file (?:is )?closed|clos(?:e|ed|ing) (?:the |this )?file|we will not be|status changed from [\w ]+? to (?:archived|lost)\b/i,
  },
  // "added to my call list": the driver is in the admin's queue, even when
  // the same note says RC granted or the Clearinghouse was requested
  { key: "admin", label: "Waiting on admin", color: "#e879f9", re: /call list/i },
  { key: "rc", label: "Recruiter change", color: "#c084fc", re: /\brc\b|recruiter change/i },
  {
    key: "docs",
    label: "Reports & docs",
    color: "#f5b84a",
    re: /\breports?\b|prequal|pending aa\b|\bsta\b|\bmvr\b|\bpsp\b|background|more information (?:is )?needed|releases?\b|accident|clearing ?house|\bCH\b|certificate|\bw-?2|\bdocs?\b|documents?|copy of|drug screen|physical|security (?:for an )?interview|referred to security/i,
  },
  { key: "account", label: "Account / LOB", color: "#38bdf8", re: /\bLOB\b|which account|what account|another account|new account|which (?:regional|local) |what local position/i },
  { key: "app", label: "Full app", color: "#60a5fa", re: /full app|complete (?:driver )?app|application link|updated app|app(?:lication)? (?:received|sent|link)/i },
  {
    key: "calling",
    label: "Calling driver",
    color: "#2dd4bf",
    re: /\blvm\b|voice ?mail|no answer|no response|\bcalled\b|\bcall (?:me|us) back\b|\battempt\b|tried to reach|spoke (?:with|to) (?:the )?driver|reach(?:ed)? out|\bSWD\b/i,
  },
] as const;
export type FollowStep = (typeof FOLLOW_STEPS)[number]["key"] | "other";

// What the newest note says happened to the driver, for the Status column, in
// the team's own words; the first match wins ("Status: DQ WH" is DQ WH, not DQ).
export const OUTCOMES = [
  { key: "dqwh", label: "DQ WH", color: "#ff6b6e", re: DQ_WH },
  { key: "dq", label: "DQ", color: "#ff6b6e", re: { test: isDqNote } },
  { key: "norc", label: "No RC", color: "#c084fc", re: /recruiter change[ds]? (?:was |has been |is )?denied|\bRC (?:was |has been |is )?denied|denied (?:the )?(?:3rd[- ]party |third[- ]party )?(?:RC|recruiter change)/i },
  {
    key: "nowant",
    label: "Driver does not want",
    color: "#f97316",
    re: /(?:does not|doesn['’]?t|did not|didn['’]?t|do not|don['’]?t) want\b|\b(?:not|no longer) interested\b|decided not to|took another (?:job|position|offer)/i,
  },
  {
    key: "noresp",
    label: "No response",
    color: "#a1a1aa",
    re: /\bno (?:response|contact)\b.{0,40}(?:clos|file)|\bmov(?:e|ed|ing) (?:to |in ?to )?no response\b|\bunresponsive\b|final action completed|never received a response/i,
  },
  {
    key: "noanswer",
    label: "Called no answer",
    color: "#2dd4bf",
    re: /\bno answer\b|(?:did not|didn['’]?t|not) answer|call attempted|mailbox (?:is )?full|\blvm\b|voice ?mail|left (?:a )?message/i,
  },
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export function noteOutcome(text: string): Outcome | null {
  const said = text.replace(/^[^:]{2,40}:\s*/, ""); // drop "Name: "
  return OUTCOMES.find((o) => o.re.test(said)) ?? null;
}

export function followStep(text: string): FollowStep {
  const said = text.replace(/^[^:]{2,40}:\s*/, ""); // drop "Name: "
  return FOLLOW_STEPS.find((s) => s.re.test(said))?.key ?? "other";
}

export interface Touch {
  id: string;
  at: string;
  text: string;
  said?: string; // the text to read a status from, if not all of it ("" for a note taken back)
}
export const saidIn = (t: Touch) => t.said ?? t.text;

export interface PipelineDriver {
  key: string;
  id: string; // the submission email's id
  name: string;
  carrier: string;
  account: string; // the email's Account line, else from the recruiter message
  phone: string;
  email: string;
  recruiter: string | null; // roster name
  emailRecruiter: string; // as written in the email
  at: string; // submitted
  message: string;
  followups: Touch[];
  dqp: Touch[];
  dq: Touch[]; // notes saying the driver was DQ'd (or denied)
  hold: Touch[]; // notes saying the driver is on a (security) hold
  hired: Touch[]; // notes saying the driver was hired
}

export interface Pipeline {
  drivers: PipelineDriver[]; // newest first
  unmatchedFollowups: PipelineEvent[];
  unmatchedDqp: PipelineEvent[];
  emailRecruiters: { name: string; count: number; roster: string | null }[];
}

// Drivers from the submission emails, with each follow-up and DQP email
// matched to the driver whose full name it mentions (the latest one submitted
// before it, if the name was submitted more than once).
export function buildPipeline(inbox: PipelineInbox, settings: PipelineSettings, roster: string[]): Pipeline {
  const hidden = new Set(settings.hidden ?? []);
  const events = [...inbox.events].sort((a, b) => a.at.localeCompare(b.at));
  const drivers: PipelineDriver[] = [];
  const byName = new Map<string, PipelineDriver[]>();
  const counts = new Map<string, number>();
  // The site sometimes sends the same submission twice, seconds apart. The
  // copy of a removed one goes with it, but one sent again later still shows.
  const lastSent = new Map<string, { t: number; removed: boolean }>();
  for (const e of events) {
    if (e.type !== "submission" || !e.driver) continue;
    const name = e.driver.replace(/\s+/g, " ").trim();
    const same = `${norm(name)}|${norm(e.carrier ?? "")}|${norm(e.recruiter ?? "")}`;
    const t = Date.parse(e.at);
    const prev = lastSent.get(same);
    const copy = !!prev && t - prev.t < (prev.removed ? 2 : 30) * 60e3;
    const removed = hidden.has(e.id) || (copy && prev.removed);
    lastSent.set(same, { t, removed });
    if (copy || removed) continue;
    const d: PipelineDriver = {
      key: e.id,
      id: e.id,
      name,
      carrier: e.carrier?.trim() ?? "",
      recruiter: rosterName(e.recruiter, roster, settings.aliases),
      emailRecruiter: e.recruiter?.trim() ?? "",
      at: e.at,
      message: maskPrivate(e.message ?? ""),
      account: e.account?.trim() || accountOf(e.message ?? ""),
      phone: e.phone?.trim() ?? "",
      email: e.email?.trim() ?? "",
      followups: [],
      dqp: [],
      dq: [],
      hold: [],
      hired: [],
    };
    drivers.push(d);
    const n = norm(name);
    if (n.includes(" ") || n.length >= 4) byName.set(n, [...(byName.get(n) ?? []), d]);
    if (d.emailRecruiter) counts.set(d.emailRecruiter, (counts.get(d.emailRecruiter) ?? 0) + 1);
  }
  // longest names first, so "Mike Allen Jr" wins over "Mike Allen"
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  // "Swift" in a note's subject matches a "Swift Transportation" submission
  const sameCarrier = (a: string, b: string) => {
    const x = norm(a).split(" ")[0];
    const y = norm(b).split(" ")[0];
    return !!x && x === y;
  };
  // of a driver submitted more than once, the submission for the carrier the
  // note names, else the latest one submitted before the note
  const pickOf = (list: PipelineDriver[], e: PipelineEvent) => {
    const own = e.carrier ? list.filter((d) => sameCarrier(d.carrier, e.carrier!)) : [];
    const from = own.length ? own : list;
    return [...from].reverse().find((d) => d.at <= e.at) ?? from[0];
  };
  const match = (e: PipelineEvent) => {
    // the driver named in the subject, else any submitted name in the email
    const own = e.driver ? byName.get(norm(e.driver)) : undefined;
    if (own) return pickOf(own, e);
    const text = ` ${norm(`${e.subject ?? ""} ${e.driver ?? ""} ${e.message ?? ""}`)} `;
    const n = names.find((x) => text.includes(` ${x} `));
    if (!n) return null;
    return pickOf(byName.get(n)!, e);
  };
  const unmatchedFollowups: PipelineEvent[] = [];
  const unmatchedDqp: PipelineEvent[] = [];
  const lastNote = new Map<PipelineDriver, { list: Touch[]; touch: Touch }>();
  for (const e of events) {
    if (e.type === "submission" || hidden.has(e.id)) continue;
    const d = match(e);
    const touch: Touch = { id: e.id, at: e.at, text: maskPrivate(e.message || e.subject || "") };
    const takesBack = DISREGARD_NOTE.test(e.message || "");
    if (takesBack) touch.said = touch.text.replace(TAKEN_BACK, " ");
    // a note taken back: the one before it stays in the history as a plain
    // follow-up that says nothing about where the driver stands
    if (d && takesBack) {
      const last = lastNote.get(d);
      if (last) {
        last.touch.said = "";
        if (last.list !== d.followups) {
          last.list.splice(last.list.indexOf(last.touch), 1);
          d.followups.push(last.touch);
          d.followups.sort((a, b) => a.at.localeCompare(b.at));
        }
      }
      lastNote.delete(d);
    }
    const kind = noteKind(takesBack ? saidIn(touch) : e.message || "");
    if (!d) {
      (kind === "dqp" ? unmatchedDqp : unmatchedFollowups).push(e);
      continue;
    }
    const list = kind === "dqp" ? d.dqp : kind === "dq" ? d.dq : kind === "hold" ? d.hold : kind === "hired" ? d.hired : d.followups;
    list.push(touch);
    lastNote.set(d, { list, touch });
  }
  const emailRecruiters = [...counts.entries()]
    .map(([name, count]) => ({ name, count, roster: rosterName(name, roster, settings.aliases) }))
    .sort((a, b) => Number(!!a.roster) - Number(!!b.roster) || b.count - a.count);
  return { drivers: drivers.reverse(), unmatchedFollowups: unmatchedFollowups.reverse(), unmatchedDqp: unmatchedDqp.reverse(), emailRecruiters };
}

// Every note about a driver (follow-ups, DQP, DQ, hold and hired), oldest first
export function allNotes(d: PipelineDriver): Touch[] {
  return [...d.followups, ...d.dqp, ...d.dq, ...d.hold, ...d.hired].sort((a, b) => a.at.localeCompare(b.at));
}

// Where a driver stands: the step of their newest note that says one ("thank
// you" and "ty" notes are skipped; a DQ note is Declined / NQ), else "other".
export function driverStep(d: PipelineDriver): FollowStep {
  const notes = allNotes(d);
  for (let i = notes.length - 1; i >= 0; i--) {
    if (d.dq.includes(notes[i])) return "declined";
    const s = followStep(saidIn(notes[i]));
    if (s !== "other") return s;
  }
  return "other";
}

// A driver DQ'd after their DQP was scheduled: the DQ note, else null.
export function dqAfterDqp(d: PipelineDriver): Touch | null {
  if (!d.dqp.length) return null;
  return d.dq.find((x) => x.at >= d.dqp[0].at) ?? null;
}

// A driver put on hold after their DQP was scheduled and not DQ'd: the hold
// note, else null. A DQP scheduled again after the hold takes them off hold.
export function holdAfterDqp(d: PipelineDriver): Touch | null {
  if (!d.dqp.length || dqAfterDqp(d)) return null;
  const lastDqp = d.dqp[d.dqp.length - 1].at;
  return [...d.hold].reverse().find((x) => x.at >= lastDqp) ?? null;
}

// Whether the driver went to their DQP: "no show", "did not show", "missed the
// orientation" / "showed up", "arrived at orientation", "completed the DQP".
// No-show is checked first, so "never showed up" is a no-show. What a report
// shows ("PSP showed 3 accidents", "a DUI showed up on his MVR", "MVR did not
// show any violations") says nothing about the driver being there.
const NO_SHOW_NOTE =
  /\bno[- ]?show(?:ed|s)?\b|\b(?:did not|didn['’]?t|never|failed to|has not|hasn['’]?t) (?:show(?:ed|n)?\b(?! (?:any|an?|that|his|her|their|the|as|(?:up )?(?:on|in) (?:(?:the|his|her|their|our|my) )?(?:\w+ )?(?:reports?|mvr|psp|dac|background|clearing ?house|records?|system)))|attend|make it|arrive)|\bmissed (?:the |his |her |their )?(?:DQP|orientation)\b/i;
const SHOW_NOTE =
  /\bshowed up\b(?! (?:on|in) (?:(?:the|his|her|their|our|my) )?(?:\w+ )?(?:reports?|mvr|psp|dac|background|clearing ?house|records?|system)\b)|\b(?:driver|he|she|they) showed\b(?! (?:up|any|an?|that|his|her|their|the|me|us|as|\d+)\b)|\bshowed (?:for|to|at) (?:the |his |her |their )?(?:DQP|orientation)\b|\b(?:arrived|checked in) (?:at|for|to) (?:the )?(?:DQP|orientation)\b|\b(?:is|was) (?:at|in) (?:the )?(?:DQP|orientation)\b|\b(?:completed|passed|finished|attended) (?:the |his |her |their )?(?:DQP|orientation)\b|\bin orientation\b/i;

// Did the driver show up to their DQP? The newest note since the latest DQP
// was scheduled that says so (a DQP booked again after a no-show starts over).
// Null when nothing says yet; a hire shows under Status, not here.
export function dqpShow(d: PipelineDriver): { show: boolean; touch: Touch } | null {
  const from = d.dqp.at(-1)?.at ?? d.at;
  const notes = [...d.followups, ...d.dqp, ...d.dq, ...d.hold, ...d.hired].filter((x) => x.at >= from).sort((a, b) => b.at.localeCompare(a.at));
  for (const x of notes) {
    if (NO_SHOW_NOTE.test(saidIn(x))) return { show: false, touch: x };
    if (SHOW_NOTE.test(saidIn(x))) return { show: true, touch: x };
  }
  return null;
}

// Submissions per roster recruiter per day of the month, for the Daily Tracker.
// The drivers each recruiter submitted, by day of the month.
export function submittedByDay(p: Pipeline, ym: string): Record<string, Record<number, { name: string; carrier: string }[]>> {
  const out: Record<string, Record<number, { name: string; carrier: string }[]>> = {};
  for (const d of p.drivers) {
    if (!d.recruiter) continue;
    const day = dayOf(d.at);
    if (!day.startsWith(ym)) continue;
    ((out[d.recruiter] ??= {})[Number(day.slice(8))] ??= []).push({ name: d.name, carrier: d.carrier });
  }
  return out;
}

export function submissionsByDay(p: Pipeline, ym: string): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = {};
  for (const d of p.drivers) {
    if (!d.recruiter) continue;
    const day = dayOf(d.at);
    if (!day.startsWith(ym)) continue;
    const n = Number(day.slice(8));
    const row = (out[d.recruiter] ??= {});
    row[n] = (row[n] ?? 0) + 1;
  }
  return out;
}
