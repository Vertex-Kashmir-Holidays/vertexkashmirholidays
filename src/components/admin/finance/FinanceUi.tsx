"use client";

// Shared building blocks for the four Finance pages (Dashboard, P&L,
// Expenses, Business Health) so they look and read the same: one tab bar,
// one KPI card (standard term + plain-language hint), one section header.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, HeartPulse, LayoutDashboard, Receipt } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin/finance", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/admin/finance-overview", label: "Profit & Loss", Icon: BarChart3 },
  { href: "/admin/expenses", label: "Expenses", Icon: Receipt },
  { href: "/admin/business-health", label: "Business Health", Icon: HeartPulse },
] as const;

/** Finance sub-navigation — scrolls sideways on phones. */
export function FinanceTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Finance" className="-mx-1 overflow-x-auto px-1">
      <div className="inline-flex min-w-full gap-1 rounded-2xl border border-border bg-muted/40 p-1 sm:min-w-0">
        {TABS.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition sm:flex-none",
                active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Page title + one-line purpose + optional actions, with the Finance tabs above. */
export function FinanceHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <FinanceTabs />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-extrabold text-foreground sm:text-2xl">{title}</h1>
          <p className="mt-0.5 max-w-3xl text-xs text-muted-foreground sm:text-sm">{description}</p>
        </div>
        {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}

const TONES = {
  default: "text-foreground",
  good: "text-emerald-700 dark:text-emerald-400",
  bad: "text-red-600 dark:text-red-400",
  warn: "text-amber-700 dark:text-amber-400",
  brand: "text-primary",
} as const;
export type KpiTone = keyof typeof TONES;

/** Positive = good (green), negative = bad (red). */
export const signTone = (n: number): KpiTone => (n < 0 ? "bad" : "good");

/**
 * KPI card: the standard finance term, the value, and a plain-language line
 * saying what it means — so nobody needs an accountant to read the page.
 */
export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  children,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: KpiTone;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        {Icon ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </div>
      <p className={cn("mt-1 text-xl font-extrabold tabular-nums sm:text-2xl", TONES[tone])}>{value}</p>
      {children}
      {hint ? <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Section title with an icon chip and a one-line subtitle. */
export function FinanceSection({
  icon: Icon,
  title,
  subtitle,
  action,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-foreground">{title}</h2>
            {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Simple horizontal bar (0–100%). */
export function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full", className ?? "bg-primary")}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

/** Light panel style used by every Finance card. */
export const financeCard = "rounded-2xl border border-border bg-card shadow-sm";
