"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, ClipboardList, Award, Menu, X, FileBarChart, GraduationCap, Receipt, GripVertical, LayoutDashboard, Map, Route, Truck, UserCheck, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCloud, useLocalStorageState } from "@/lib/hooks/useLocalStorage";
import { STATEMENTS_OWNER } from "@/lib/statements";
import { RecruiterManage } from "@/components/carrier-map/RecruiterManage";
import { ReportsMonthNav } from "@/components/reports/ReportsMonthNav";
import { AccountBox, OPEN_SIGN_IN } from "@/components/AccountBox";

type NavItem = {
  label: string;
  icon: LucideIcon;
  ownerOnly?: boolean; // shown only to STATEMENTS_OWNER
} & ({ href: string; disabled?: false } | { href?: undefined; disabled: true });

// Live pages only. Strategy Builder (the guided recruiter-plan wizard) is
// the home page; Team Overview is the full all-in-one dashboard.
const NAV_ITEMS: NavItem[] = [
  { label: "Strategy Builder", icon: Route, href: "/" },
  { label: "Pay Map", icon: Map, href: "/pay-map" },
  { label: "Team Overview", icon: LayoutDashboard, href: "/overview" },
  { label: "Daily Tracker", icon: ClipboardList, href: "/tracker" },
  { label: "Driver Pipeline", icon: Workflow, href: "/pipeline" },
  { label: "Hired Drivers", icon: Award, href: "/hired" },
  { label: "Reports", icon: FileBarChart, href: "/reports" },
  { label: "Statements", icon: Receipt, href: "/statements", ownerOnly: true },
  { label: "Training", icon: GraduationCap, href: "/training" },
  { label: "Controller", icon: UserCheck, href: "/controller" },
  { label: "Agencies", icon: Building2, href: "/agencies" },
];

export function Sidebar() {
  const pathname = usePathname();
  const onDashboard = pathname?.startsWith("/overview") ?? false;
  const onReports = pathname?.startsWith("/reports") ?? false;

  // Menu order is drag-and-drop, saved per browser. Pages added later that
  // aren't in the saved order go at the end.
  const [order, setOrder] = useLocalStorageState<string[]>("cpm_navOrder", []);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  // The full menu stays out of the way until the menu button opens it; the
  // page keeps only a thin strip of icons.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_SIGN_IN, show);
    return () => window.removeEventListener(OPEN_SIGN_IN, show);
  }, []);
  const isOwner = useCloud().email.toLowerCase() === STATEMENTS_OWNER;
  const navItems = NAV_ITEMS.filter((n) => !n.ownerOnly || isOwner);
  const items = [
    ...order.map((l) => navItems.find((n) => n.label === l)).filter((n): n is NavItem => !!n),
    ...navItems.filter((n) => !order.includes(n.label)),
  ];
  const customOrder = items.some((n, i) => n.label !== navItems[i].label);
  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };
  const moveItem = (label: string, to: number) => {
    const labels = items.map((n) => n.label);
    const from = labels.indexOf(label);
    labels.splice(from, 1);
    labels.splice(from < to ? to - 1 : to, 0, label);
    setOrder(labels);
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href) ?? false);

  return (
    <>
    <aside className="w-[56px] shrink-0 sticky top-0 h-screen border-r border-[var(--cpm-border)] bg-[var(--cpm-panel-alt)] flex flex-col items-center gap-1 py-3">
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Open menu"
        aria-label="Open menu"
        className="grid place-items-center w-9 h-9 mb-2 rounded-lg bg-[var(--cpm-accent)] text-[var(--cpm-accent-ink)]"
      >
        <Menu size={18} strokeWidth={2.25} />
      </button>
      {items.map((item) =>
        item.disabled ? null : (
          <Link
            key={item.label}
            href={item.href}
            title={item.label}
            aria-label={item.label}
            className={`grid place-items-center w-9 h-9 rounded-lg transition-colors ${
              isActive(item.href)
                ? "bg-[var(--cpm-panel)] text-[var(--cpm-accent)]"
                : "text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)] hover:bg-[var(--cpm-panel)]"
            }`}
          >
            <item.icon size={17} strokeWidth={2.25} />
          </Link>
        )
      )}
    </aside>
    {open && <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setOpen(false)} />}
    <aside
      className={`fixed left-0 top-0 z-50 w-[280px] h-screen border-r border-[var(--cpm-border)] bg-[var(--cpm-panel-alt)] flex flex-col overflow-hidden shadow-2xl transition-transform duration-200 ${
        open ? "translate-x-0" : "-translate-x-full invisible"
      }`}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <div className="flex items-center gap-2 px-4 h-16 border-b border-[var(--cpm-border)] shrink-0">
        <div className="rounded-lg bg-[var(--cpm-accent)] p-1.5 text-[var(--cpm-accent-ink)] shrink-0">
          <Truck size={18} strokeWidth={2.25} />
        </div>
        <div className="min-w-0">
          <div className="brandSilver text-[12.5px] font-extrabold tracking-wide leading-tight">
            CLASS A RECRUITING
          </div>
          <div className="text-[9.5px] font-medium tracking-wider text-[var(--cpm-text-faint)] uppercase leading-tight">
            Drive talent. Build tomorrow.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          title="Close menu"
          aria-label="Close menu"
          className="ml-auto p-1.5 rounded-lg text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)] hover:bg-[var(--cpm-panel)]"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="flex flex-col gap-0.5 px-2.5 py-3 shrink-0" onDragOver={(e) => dragging && e.preventDefault()}>
        {items.map((item, i) => {
          const Icon = item.icon;
          const dropLine =
            dragging && dropAt != null && dragging !== item.label && (dropAt === i || (dropAt === i + 1 && i === items.length - 1))
              ? dropAt === i
                ? "shadow-[inset_0_2px_0_var(--cpm-accent)]"
                : "shadow-[inset_0_-2px_0_var(--cpm-accent)]"
              : "";
          const dragProps = {
            draggable: true,
            onDragStart: (e: React.DragEvent) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", item.label);
              setDragging(item.label);
            },
            onDragOver: (e: React.DragEvent) => {
              if (!dragging) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              setDropAt(e.clientY < r.top + r.height / 2 ? i : i + 1);
            },
            onDrop: (e: React.DragEvent) => {
              e.preventDefault();
              if (dragging && dropAt != null) moveItem(dragging, dropAt);
              endDrag();
            },
            onDragEnd: endDrag,
          };
          if (item.disabled) {
            return (
              <span
                key={item.label}
                title="Coming soon"
                className="flex items-center gap-2.5 px-3 h-9 rounded-lg text-[13px] font-medium text-[var(--cpm-text-faint)] opacity-60 cursor-default select-none"
              >
                <Icon size={16} strokeWidth={2} />
                {item.label}
              </span>
            );
          }
          const active = isActive(item.href);
          return (
            <Link
              key={item.label}
              href={item.href}
              {...dragProps}
              onClick={() => setOpen(false)}
              title="Drag to move"
              className={`group flex items-center gap-2.5 px-3 h-9 rounded-lg text-[13px] font-semibold transition-colors ${dropLine} ${
                dragging === item.label ? "opacity-40" : ""
              } ${
                active
                  ? "bg-[var(--cpm-accent)] text-[var(--cpm-accent-ink)]"
                  : "text-[var(--cpm-text-dim)] hover:text-[var(--cpm-text)] hover:bg-[var(--cpm-panel)]"
              }`}
            >
              <Icon size={16} strokeWidth={2.25} />
              <span className="flex-1">{item.label}</span>
              <GripVertical size={14} className="opacity-0 group-hover:opacity-60 cursor-grab shrink-0" />
            </Link>
          );
        })}
        {customOrder && (
          <button
            type="button"
            onClick={() => setOrder([])}
            className="self-start mt-1 px-3 text-[11px] text-[var(--cpm-text-faint)] hover:text-[var(--cpm-text)] hover:underline"
          >
            Reset menu order
          </button>
        )}
      </nav>

      {/* Recruiters management, merged directly into the sidebar strip
          (rather than a separate boxed panel in the page content) — only
          shown on the Team Overview route, scrollable independently of the nav
          above it so a long recruiter list doesn't push the nav off-screen. */}
      {onDashboard && (
        <div className="flex-1 overflow-y-auto px-2.5 pb-4 pt-3 border-t border-[var(--cpm-border)]">
          <RecruiterManage />
        </div>
      )}

      {/* Same slot as RecruiterManage above, shown on /reports instead —
          the two routes never overlap so there's no conflict over this
          space. See ReportsMonthNav.tsx for why this replaced the old
          in-card pill row. */}
      {onReports && (
        <div className="flex-1 overflow-y-auto px-2.5 pb-4 pt-3 border-t border-[var(--cpm-border)]">
          <ReportsMonthNav />
        </div>
      )}

      <AccountBox />
    </aside>
    </>
  );
}
