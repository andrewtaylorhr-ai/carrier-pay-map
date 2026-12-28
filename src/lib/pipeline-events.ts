"use client";

// The Driver Pipeline emails, one row each in the shared database's
// pipeline_events table (supabase/pipeline_events.sql), added by the Gmail
// script. This browser keeps the rows it already has and asks only for the
// ones added since, so a visit downloads a few new emails, not all of them.
// Like the team's other shared data, they show only while signed in and leave
// this browser on sign-out.
import { useSyncExternalStore } from "react";
import { cloudReady, getCloudState, sb, subscribeCloud } from "@/lib/cloud";
import { useCloud } from "@/lib/hooks/useLocalStorage";
import type { PipelineEvent, PipelineEventType } from "@/lib/pipeline";

const TABLE = "pipeline_events";
const DB = "cpm";
const STORE = "cache";
const CACHE_KEY = "pipelineEvents";
const OLD_KEY = "cpm_pipelineEvents"; // the localStorage key it used to be kept under
const PAGE = 1000; // the most rows the database sends at once
const EVERY_MS = 3 * 60e3; // the script adds emails every 10 minutes

export type PipelineRows = {
  events: PipelineEvent[];
  loading: boolean; // the first download hasn't finished yet
  error: string;
};

type Row = {
  id: string;
  type: PipelineEventType;
  at: string;
  driver: string | null;
  carrier: string | null;
  recruiter: string | null;
  account?: string | null; // these three were added later (pipeline_events.sql)
  phone?: string | null;
  email?: string | null;
  subject: string | null;
  message: string | null;
  created_at: string;
};

const EMPTY: PipelineRows = { events: [], loading: true, error: "" };
let rows: PipelineRows = EMPTY;
let since = ""; // created_at of the newest row this browser has
const listeners = new Set<() => void>();
let started = false;
let running = false;
let visit = 0; // goes up at each sign-out, so a download still under way then is dropped
let cached: Promise<void> = Promise.resolve(); // the saved emails, read in before the first download

function set(patch: Partial<PipelineRows>) {
  rows = { ...rows, ...patch };
  listeners.forEach((l) => l());
}

function toEvent(r: Row): PipelineEvent {
  return {
    id: r.id,
    type: r.type,
    at: r.at,
    driver: r.driver ?? undefined,
    carrier: r.carrier ?? undefined,
    recruiter: r.recruiter ?? undefined,
    account: r.account ?? undefined,
    phone: r.phone ?? undefined,
    email: r.email ?? undefined,
    subject: r.subject ?? undefined,
    message: r.message ?? undefined,
  };
}

// The saved emails live in the browser's database (IndexedDB), which has room
// for years of them; localStorage's 5 MB is kept for the rest of the app.
let opened: Promise<IDBDatabase> | null = null;
function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  opened ??= new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  return opened.then(
    (db) =>
      new Promise<T>((ok, fail) => {
        const req = run(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => ok(req.result);
        req.onerror = () => fail(req.error);
      })
  );
}

async function readCache() {
  const mine = visit;
  try {
    let c = await store("readonly", (s) => s.get(CACHE_KEY));
    if (mine !== visit) return;
    // saved before the move to IndexedDB
    if (!c) c = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null");
    if (getCloudState().status === "signedOut") return;
    if (c && Array.isArray(c.events) && typeof c.since === "string") {
      since = c.since;
      set({ events: c.events });
    }
  } catch {
    // unreadable: everything downloads again
  }
}

async function writeCache() {
  try {
    await store("readwrite", (s) => s.put({ events: rows.events, since }, CACHE_KEY));
    localStorage.removeItem(OLD_KEY);
  } catch {
    // no browser database (some private windows): downloads again next visit
  }
}

// Takes the emails (drivers' phones and emails too) off this browser. Also
// called by cloud.ts on sign-out, for pages that never opened the pipeline.
export function clearPipelineRows() {
  visit++;
  since = "";
  localStorage.removeItem(OLD_KEY);
  store("readwrite", (s) => s.delete(CACHE_KEY)).catch(() => {});
  set({ events: [], loading: true, error: "" });
}

// Downloads the rows added since the newest one this browser has.
async function refresh() {
  if (running || !cloudReady()) return;
  running = true;
  const mine = visit;
  try {
    await cached;
    if (mine !== visit) return;
    const have = new Map(rows.events.map((e) => [e.id, e]));
    let newest = since;
    for (let offset = 0; ; offset += PAGE) {
      let q = sb()
        .from(TABLE)
        .select("*") // every column, so the page works before and after the added ones
        .order("created_at")
        .order("id")
        .range(offset, offset + PAGE - 1);
      // rows saved in the same moment share a created_at, so ask from it again
      if (since) q = q.gte("created_at", since);
      const { data, error } = await q;
      if (mine !== visit) return; // signed out meanwhile
      if (error) {
        set({ loading: false, error: error.message });
        return;
      }
      for (const r of (data ?? []) as Row[]) {
        have.set(r.id, toEvent(r));
        if (r.created_at > newest) newest = r.created_at;
      }
      if (!data || data.length < PAGE) break;
    }
    since = newest;
    set({ events: [...have.values()], loading: false, error: "" });
    void writeCache();
  } finally {
    running = false;
    // signed out and in again while downloading: start over
    if (mine !== visit) void refresh();
  }
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  cached = readCache();
  subscribeCloud(() => {
    const { status } = getCloudState();
    if (status === "signedOut") clearPipelineRows();
    else if (cloudReady()) void refresh();
  });
  if (cloudReady()) void refresh();
  setInterval(() => document.visibilityState === "visible" && void refresh(), EVERY_MS);
  // a page left open overnight catches up as soon as it's looked at again
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refresh());
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The pipeline emails from the table; none until signed in.
export function usePipelineRows(): PipelineRows {
  const all = useSyncExternalStore(subscribe, () => rows, () => EMPTY);
  const cloud = useCloud();
  return cloud.status === "ready" || cloud.status === "error" ? all : EMPTY;
}
