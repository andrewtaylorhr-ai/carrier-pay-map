"use client";

// Says on the page itself whether the team's data is showing, with a button
// that opens the menu's Manager sign-in (AccountBox) while signed out.
import { Cloud, CloudOff, LoaderCircle, LogIn } from "lucide-react";
import { OPEN_SIGN_IN } from "@/components/AccountBox";
import { useCloud } from "@/lib/hooks/useLocalStorage";

export function SignInNote({ what, empty }: { what: string; empty?: string }) {
  const cloud = useCloud();
  if (cloud.status === "signedOut")
    return (
      <div className="flex items-center gap-x-3 gap-y-2 flex-wrap px-3.5 py-2.5 rounded-[10px] border border-[#f5b84a] bg-[rgba(245,184,74,0.1)] text-[13px] text-[var(--cpm-text)]">
        <CloudOff size={16} className="shrink-0 text-[#f5b84a]" />
        <span className="flex-1 min-w-[200px]">
          <b>You&apos;re signed out.</b> {what} show after a manager signs in. Anything typed now isn&apos;t saved.
          {cloud.message && ` ${cloud.message}`}
        </span>
        <button type="button" className="primaryBtn" onClick={() => window.dispatchEvent(new Event(OPEN_SIGN_IN))}>
          <LogIn size={14} /> Manager sign-in
        </button>
      </div>
    );
  if (cloud.status === "loading" || cloud.status === "syncing")
    return (
      <div className="flex items-center gap-2 text-[12.5px] text-[var(--cpm-text-dim)]">
        <LoaderCircle size={14} className="animate-spin shrink-0" />
        <span>
          {cloud.status === "loading" ? `Checking your sign-in… ${what} show after a manager signs in.` : "Signed in. Loading the team's numbers…"}
          {cloud.message && <b className="text-[var(--cpm-text)]"> {cloud.message}</b>}
        </span>
      </div>
    );
  return (
    <div className="flex items-center gap-x-2 gap-y-1 flex-wrap text-[12.5px] text-[var(--cpm-text-dim)]">
      <Cloud size={14} className="shrink-0 text-[var(--cpm-green)]" />
      <span>
        Signed in as {cloud.email}
        {cloud.message ? "" : " · changes save for the whole team"}
      </span>
      {cloud.message && <span className="text-[var(--cpm-accent-text)]">{cloud.message}</span>}
      {empty && <b className="text-[var(--cpm-text)]">· {empty}</b>}
    </div>
  );
}
