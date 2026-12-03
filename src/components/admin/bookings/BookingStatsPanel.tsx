"use client";

import { useMemo, useState } from "react";
import { Ban, Banknote, CalendarCheck, CalendarClock, ChevronDown, IndianRupee, TrendingUp, User, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatCard } from "@/components/ui/molecules/stat-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/organisms/select";
import { LIST_FILTER_TRIGGER } from "@/components/admin/ui/ListFilterBar";
import type { BookingAgg, BookingCardStats, BookingMonthStats } from "@/lib/bookings/cardStats";

const fmtINR = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

const monthLabel = (ym: string, short = false) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: short ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  });

const sumAgg = (rows: BookingAgg[]): BookingAgg =>
  rows.reduce((a, r) => ({ count: a.count + r.count, value: a.value + r.value, profit: a.profit + r.profit }), {
    count: 0,
    value: 0,
    profit: 0,
  });

/**
 * Bookings summary for a chosen period. Every figure is summed from the
 * per-month stats (India months, src/lib/bookings/cardStats.ts):
 * - Bookings / Booking profit — bookings MADE in the period (profit expected).
 * - Trips completed — trips that ENDED in the period, up to today.
 * - Upcoming trips — from today on, whatever the period.
 */
export function BookingStatsPanel({ stats }: { stats: BookingCardStats }) {
  const current = stats.today.slice(0, 7);
  const months = stats.months;
  const [period, setPeriod] = useState("this-month");
  const [showMonths, setShowMonths] = useState(false);

  const options = useMemo(() => {
    const past = [...months].reverse().filter((m) => m.month !== current);
    const todayLabel = new Date(`${stats.today}T00:00:00Z`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return [
      { value: "this-month", label: `This month (till ${todayLabel})` },
      ...(past[0] ? [{ value: "last-month", label: `Last month (${monthLabel(past[0].month, true)})` }] : []),
      { value: "this-year", label: `This year (${current.slice(0, 4)})` },
      { value: "all", label: "All time" },
      ...past.slice(1).map((m) => ({ value: m.month, label: monthLabel(m.month) })),
    ];
  }, [months, current, stats.today]);

  const selected: BookingMonthStats[] = useMemo(() => {
    if (period === "this-month") return months.filter((m) => m.month === current);
    if (period === "last-month") return months.filter((m) => m.month !== current).slice(-1);
    if (period === "this-year") return months.filter((m) => m.month.startsWith(current.slice(0, 4)));
    if (period === "all") return months;
    return months.filter((m) => m.month === period);
  }, [period, months, current]);

  const booked = sumAgg(selected.map((m) => m.booked));
  const completed = sumAgg(selected.map((m) => m.completed));
  const cancelled = selected.reduce((n, m) => n + m.cancelled, 0);
  const periodLabel = options.find((o) => o.value === period)?.label.toLowerCase() ?? "";
  const title = stats.isAdmin ? "" : "My ";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Figures for <span className="font-semibold text-foreground">{periodLabel}</span>
        </p>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className={cn(LIST_FILTER_TRIGGER, "max-sm:w-full")} aria-label="Stats period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label={`${title}Bookings made`}
          value={booked.count}
          sub={`${fmtINR(booked.value)} booked`}
          icon={User}
          accent="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        />
        <StatCard
          label={`${title}Booking profit`}
          value={fmtINR(booked.profit)}
          sub="Expected, on bookings made"
          icon={TrendingUp}
          accent="bg-purple-500/10 text-purple-600 dark:text-purple-400"
        />
        <StatCard
          label="Trips completed"
          value={completed.count}
          sub={`${fmtINR(completed.value)} · ${fmtINR(completed.profit)} profit`}
          icon={CalendarCheck}
          accent="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
        <StatCard
          label="Upcoming trips"
          value={stats.upcoming.count}
          sub={`${fmtINR(stats.upcoming.value)} · ${fmtINR(stats.upcoming.balance)} to collect${
            stats.ongoing.count ? ` · ${stats.ongoing.count} on trip now` : ""
          }`}
          icon={CalendarClock}
          accent="bg-sky-500/10 text-sky-600 dark:text-sky-400"
        />
        <StatCard
          label="Cancelled"
          value={cancelled}
          sub="Bookings made in this period"
          icon={Ban}
          accent="bg-red-500/10 text-red-600 dark:text-red-400"
        />
        {!stats.isAdmin && (
          <>
            <StatCard
              label="My Commission"
              value={fmtINR(stats.myCommission?.all ?? 0)}
              sub={`${fmtINR(stats.myCommission?.month ?? 0)} this month · earned, awaiting payout`}
              icon={Wallet}
              accent="bg-amber-500/10 text-amber-600 dark:text-amber-400"
            />
            <StatCard
              label="Earned Commission"
              value={fmtINR(stats.paidCommission?.all ?? 0)}
              sub={`${fmtINR(stats.paidCommission?.month ?? 0)} this month · paid out to you`}
              icon={Banknote}
              accent="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            />
          </>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-sm">
        <button
          type="button"
          onClick={() => setShowMonths((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          aria-expanded={showMonths}
        >
          <span className="flex items-center gap-2 text-sm font-bold text-foreground">
            <IndianRupee className="h-4 w-4 text-primary" /> Month-wise
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", showMonths ? "" : "-rotate-90")} />
        </button>
        {showMonths && (
          <div className="overflow-x-auto border-t border-border">
            <table className="table-cards table-cards-dashed w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted">
                  {[
                    "Month",
                    "Bookings",
                    "Booked value",
                    "Expected profit",
                    "Completed trips",
                    "Completed value",
                    "Completed profit",
                    "Cancelled",
                  ].map((h, i) => (
                    <th
                      key={h}
                      className={cn(
                        "whitespace-nowrap px-4 py-3 text-[12px] font-bold uppercase tracking-wide text-muted-foreground",
                        i === 0 ? "text-left" : "text-right",
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[...months].reverse().map((m) => (
                  <tr key={m.month}>
                    <td data-span="full" className="whitespace-nowrap px-4 py-2.5 text-xs font-bold text-foreground">
                      {monthLabel(m.month)}
                      {m.month === current && <span className="ml-1 font-normal text-muted-foreground">(till today)</span>}
                    </td>
                    <Num label="Bookings" v={m.booked.count} />
                    <Num label="Booked value" v={m.booked.value} money />
                    <Num label="Expected profit" v={m.booked.profit} money />
                    <Num label="Completed trips" v={m.completed.count} />
                    <Num label="Completed value" v={m.completed.value} money />
                    <Num label="Completed profit" v={m.completed.profit} money strong />
                    <Num label="Cancelled" v={m.cancelled} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Num({ label, v, money, strong }: { label: string; v: number; money?: boolean; strong?: boolean }) {
  return (
    <td
      data-label={label}
      className={cn(
        "whitespace-nowrap px-4 py-2.5 text-right text-xs tabular-nums",
        v === 0 ? "text-muted-foreground/60" : strong ? "font-bold text-foreground" : "text-foreground",
      )}
    >
      {money ? fmtINR(v) : v}
    </td>
  );
}
