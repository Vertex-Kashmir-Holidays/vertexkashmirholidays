"use client";

// Finance → Business Health: capital invested vs gross profit vs operating
// expenses, break-even and monthly targets. Standard finance terms, each with a
// plain-language line, so partners can read it without an accountant.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Flag,
  Flame,
  Handshake,
  Lightbulb,
  Loader2,
  Megaphone,
  PiggyBank,
  Receipt,
  Scale,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/organisms/dialog";
import { BusinessHealthChart } from "@/components/admin/finance/charts/FinanceChartsLazy";
import {
  FinanceHeader,
  FinanceSection,
  KpiCard,
  ProgressBar,
  financeCard,
  signTone,
} from "@/components/admin/finance/FinanceUi";
import { cn } from "@/lib/utils";
import { formatCurrency, formatMonthLabel } from "@/lib/format";
import type { BusinessHealth, HealthMonth } from "@/lib/finance/businessHealth";

const inr = formatCurrency;
const signed = (n: number) => (n < 0 ? `− ${inr(-n)}` : inr(n));
const toneText = (n: number) => (n < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400");

function nextMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

const GLOSSARY: [string, string][] = [
  ["Capital invested", "Money the partners paid from their own pockets for business costs — picked as “Paid by” on each expense."],
  ["Gross profit", "Per finished, fully paid tour: what the guest paid − hotel/cab/activity costs − GST. Same formula as sales commission."],
  ["Operating expenses (OpEx)", "Costs of running the business: ads, salaries, rent, software, internet, plus setup buys. Salaries paid through Payroll are included."],
  ["Net profit / loss", "Gross profit − operating expenses. A loss means the invested money is still being earned back."],
  ["Burn rate", "Average monthly running cost (last 3 full months), without one-time setup buys."],
  ["Break-even point", "Finished tours needed each month so gross profit equals the burn rate — no profit, no loss."],
  ["Cost per booking (CAC)", "Ad spend ÷ bookings made. Must stay below gross profit per tour, or ads lose money."],
  ["Pipeline", "Confirmed tours not finished yet. Their profit is an estimate from the costs entered so far."],
];

function TargetDialog({
  open,
  onOpenChange,
  health,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  health: BusinessHealth;
}) {
  const router = useRouter();
  const months = [health.currentMonth, nextMonth(health.currentMonth), nextMonth(nextMonth(health.currentMonth))];
  const targetOf = (m: string) => health.months.find((x) => x.month === m)?.target ?? null;
  const [month, setMonth] = useState(health.currentMonth);
  const [bookings, setBookings] = useState(targetOf(month)?.bookings?.toString() ?? "");
  const [netProfit, setNetProfit] = useState(targetOf(month)?.netProfit?.toString() ?? "");
  const [saving, startSaving] = useTransition();
  const { breakEvenBookings, recover12Bookings, avgProfitPerBooking, monthlyBurn } = health.kpis;

  function pickMonth(m: string) {
    setMonth(m);
    setBookings(targetOf(m)?.bookings?.toString() ?? "");
    setNetProfit(targetOf(m)?.netProfit?.toString() ?? "");
  }
  function suggest(n: number | null) {
    if (n == null) return;
    setBookings(String(n));
    if (avgProfitPerBooking) setNetProfit(String(Math.round(n * avgProfitPerBooking - monthlyBurn)));
  }
  function save(clear = false) {
    startSaving(async () => {
      const res = await fetch("/api/finance/targets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          bookings: clear || bookings === "" ? null : Number(bookings),
          netProfit: clear || netProfit === "" ? null : Number(netProfit),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(j.error ?? "Could not save the target.");
        return;
      }
      toast.success(clear ? "Target cleared." : `Target saved for ${formatMonthLabel(month)}.`);
      onOpenChange(false);
      router.refresh();
    });
  }

  const input =
    "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 max-md:text-[16px]";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Monthly target</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5">
            {months.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => pickMonth(m)}
                className={cn(
                  "rounded-xl border px-2 py-2 text-xs font-bold",
                  m === month ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
                )}
              >
                {formatMonthLabel(m)}
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-muted/50 p-3">
            <p className="text-xs font-semibold text-foreground">Suggested</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[
                ["Break-even", breakEvenBookings, "No loss this month"],
                ["Recover in 12 months", recover12Bookings, "Break-even + win back past losses"],
              ].map(([label, n, sub]) => (
                <button
                  key={label as string}
                  type="button"
                  disabled={n == null}
                  onClick={() => suggest(n as number | null)}
                  className="rounded-xl border border-border bg-card p-2.5 text-left hover:border-primary disabled:opacity-50"
                >
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
                  <span className="block text-base font-extrabold text-foreground">{n ?? "—"} tours</span>
                  <span className="block text-[11px] text-muted-foreground">{sub}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Net profit target = tours × {inr(avgProfitPerBooking ?? 0)} (profit per tour) − {inr(monthlyBurn)} (burn rate).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-foreground">
              Completed tours
              <input type="number" min={0} inputMode="numeric" className={input} value={bookings} onChange={(e) => setBookings(e.target.value)} />
            </label>
            <label className="text-xs font-semibold text-foreground">
              Net profit (₹)
              <input type="number" step={500} inputMode="numeric" className={input} value={netProfit} onChange={(e) => setNetProfit(e.target.value)} />
            </label>
          </div>
        </div>
        <DialogFooter className="gap-2">
          {targetOf(month) ? (
            <button
              type="button"
              onClick={() => save(true)}
              disabled={saving}
              className="rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-500/10 sm:mr-auto"
            >
              Clear target
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => save()}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save target
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ThisMonth({ health, canEdit, onSetTarget }: { health: BusinessHealth; canEdit: boolean; onSetTarget: () => void }) {
  const m = health.months.find((x) => x.month === health.currentMonth) as HealthMonth;
  const tours = m.bookings + m.expectedBookings;
  const profit = m.tourProfit + m.expectedProfit;
  const projected = profit - m.totalCost;
  const t = m.target;
  const tourPct = t?.bookings ? (tours / t.bookings) * 100 : null;
  const profitPct = t?.netProfit && t.netProfit > 0 ? (projected / t.netProfit) * 100 : null;
  return (
    <div className={cn(financeCard, "flex flex-col p-5")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">This month</p>
          <p className="text-lg font-bold text-foreground">{formatMonthLabel(m.month)}</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={onSetTarget}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:brightness-110"
          >
            <Flag className="h-3.5 w-3.5" /> {t ? "Edit target" : "Set target"}
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Tours (finished + confirmed)</p>
          <p className="mt-0.5 text-2xl font-extrabold tabular-nums">
            {tours}
            {t?.bookings != null && <span className="text-sm font-semibold text-muted-foreground"> of {t.bookings}</span>}
          </p>
          {tourPct != null && (
            <div className="mt-2">
              <ProgressBar pct={tourPct} className={tourPct >= 100 ? "bg-emerald-500" : "bg-primary"} />
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {m.bookings} finished · {m.expectedBookings} still to travel
          </p>
        </div>
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Projected net profit</p>
          <p className={cn("mt-0.5 text-2xl font-extrabold tabular-nums", toneText(projected))}>{signed(projected)}</p>
          {profitPct != null && (
            <div className="mt-2">
              <ProgressBar pct={profitPct} className={profitPct >= 100 ? "bg-emerald-500" : "bg-primary"} />
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {inr(profit)} gross profit − {inr(m.totalCost)} expenses so far
            {t?.netProfit != null ? ` · target ${signed(t.netProfit)}` : ""}
          </p>
        </div>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
        Tours travelling this month. Confirmed tours use the costs entered so far, so the projection firms up as hotels
        and cabs are added.
        {!t && canEdit ? " Set a target to track progress here and in the monthly table." : ""}
      </p>
    </div>
  );
}

/** Next month, projected from what is already known today. */
function NextMonthForecast({ health }: { health: BusinessHealth }) {
  const f = health.forecast;
  const lines: [string, number, string][] = [
    [`Gross profit from ${f.confirmedTours} confirmed tour${f.confirmedTours === 1 ? "" : "s"}`, f.expectedProfit, "+"],
    [`Salaries (${f.employees.length} employee${f.employees.length === 1 ? "" : "s"})`, f.salaries, "−"],
    ["Other running costs (ads, software, internet…)", f.otherRunning, "−"],
  ];
  return (
    <div className={cn(financeCard, "flex flex-col p-5")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Next month forecast</p>
          <p className="text-lg font-bold text-foreground">{formatMonthLabel(f.month)}</p>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[11px] font-bold",
            f.net >= 0 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-red-500/15 text-red-700 dark:text-red-300",
          )}
        >
          {f.net >= 0 ? "Expected profit" : "Expected loss"}
        </span>
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        {lines.map(([label, amount, sign]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={cn("shrink-0 font-semibold tabular-nums", sign === "+" ? "text-emerald-700 dark:text-emerald-400" : "text-foreground")}>
              {sign} {inr(amount)}
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-border pt-2">
          <dt className="font-bold text-foreground">Expected net</dt>
          <dd className={cn("text-lg font-extrabold tabular-nums", toneText(f.net))}>{signed(f.net)}</dd>
        </div>
      </dl>

      <p className="mt-3 rounded-xl bg-muted/50 p-3 text-[12px] leading-relaxed text-foreground">
        {f.net >= 0
          ? `Tours already confirmed cover next month's costs with ${inr(f.net)} left over.`
          : f.toursNeeded
            ? `Book about ${f.toursNeeded} more tour${f.toursNeeded === 1 ? "" : "s"} travelling in ${formatMonthLabel(f.month)} to avoid a loss.`
            : `Confirmed tours don't cover next month's costs yet.`}
      </p>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {f.employees.length ? `Salaries: ${f.employees.map((e) => `${e.name} ${inr(e.salary)}`).join(", ")} (current employees in HR). ` : ""}
        Other running costs = average of recent months. Confirmed tour profit uses the costs entered so far.
      </p>
    </div>
  );
}

function Insights({ h }: { h: BusinessHealth }) {
  const { totals: T, kpis: K } = h;
  const items: { ok: boolean; title: string; text: string }[] = [];
  if (T.net < 0) {
    items.push({
      ok: false,
      title: "Still earning back the investment",
      text: `The business is ${inr(-T.net)} in loss overall${
        K.recoverBookings ? ` — about ${K.recoverBookings} extra tours at ${inr(K.avgProfitPerBooking ?? 0)} profit each would win it back` : ""
      }.`,
    });
  } else {
    items.push({ ok: true, title: "In profit", text: `Gross profit has covered every expense so far, with ${inr(T.net)} to spare.` });
  }
  if (K.breakEvenBookings != null) {
    items.push({
      ok: true,
      title: "Monthly goal",
      text: `Running costs are about ${inr(K.monthlyBurn)} a month: ${K.breakEvenBookings} finished tours a month means no loss, ${K.recover12Bookings} a month also clears past losses within a year.`,
    });
  }
  if (K.costPerBooking != null && K.avgProfitPerBooking) {
    const bad = K.costPerBooking > K.avgProfitPerBooking;
    items.push({
      ok: !bad,
      title: bad ? "Ads cost more than a booking earns" : "Ads pay for themselves",
      text: `Each booking from the last 3 months cost ${inr(K.costPerBooking)} in ads; a tour earns ${inr(K.avgProfitPerBooking)}.${
        bad ? " Move spend to the campaigns that actually convert, or raise the margin per tour." : ""
      }`,
    });
  }
  if (T.expectedBookings > 0) {
    const months = K.monthlyBurn > 0 ? T.expectedProfit / K.monthlyBurn : 0;
    items.push({
      ok: true,
      title: "Pipeline",
      text: `${T.expectedBookings} confirmed tours still to travel, about ${inr(T.expectedProfit)} gross profit${
        months >= 0.5 ? ` — roughly ${months.toFixed(1)} months of running costs` : ""
      }.`,
    });
  }
  const f = h.forecast;
  items.push({
    ok: f.net >= 0,
    title: `${formatMonthLabel(f.month)} outlook`,
    text:
      f.net >= 0
        ? `Confirmed tours already cover next month's salaries and running costs (${signed(f.net)}).`
        : `With today's bookings, next month ends at ${signed(f.net)} after ${inr(f.salaries)} salaries${
            f.toursNeeded ? ` — about ${f.toursNeeded} more tours needed to break even` : ""
          }.`,
  });
  const top = h.categories[0];
  if (top && T.totalCost > 0) {
    items.push({
      ok: true,
      title: "Biggest expense",
      text: `${top.name}: ${inr(top.total)}, ${Math.round((top.total / T.totalCost) * 100)}% of everything spent.`,
    });
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {items.map((it) => (
        <div key={it.title} className={cn(financeCard, "flex gap-3 p-4")}>
          {it.ok ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          )}
          <div className="text-sm">
            <p className="font-bold text-foreground">{it.title}</p>
            <p className="mt-0.5 text-muted-foreground">{it.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function BusinessHealthClient({ health, canEdit }: { health: BusinessHealth; canEdit: boolean }) {
  const [targetOpen, setTargetOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const { totals: T, kpis: K, currentMonth } = health;
  const loss = T.net < 0;
  const chartData = health.months.map((m) => ({
    month: m.month,
    tourProfit: m.tourProfit,
    expectedProfit: m.expectedProfit,
    totalCost: m.totalCost,
    cumulativeNet: m.month <= currentMonth ? m.cumulativeNet : null,
  }));
  const rows = [...health.months].reverse();

  return (
    <div className="space-y-8">
      <FinanceHeader
        title="Business Health"
        description="How much the partners have invested, what tours have earned, what it costs to run, and how many tours it takes to become profitable."
        action={
          <>
            <button
              type="button"
              onClick={() => setGuideOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-bold hover:bg-muted"
            >
              <BookOpen className="h-3.5 w-3.5" /> Terms explained
              <ChevronDown className={cn("h-3.5 w-3.5 transition", guideOpen && "rotate-180")} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setTargetOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:brightness-110"
              >
                <Target className="h-3.5 w-3.5" /> Set target
              </button>
            )}
          </>
        }
      />

      {guideOpen && (
        <dl className={cn(financeCard, "grid gap-x-6 gap-y-4 p-5 text-sm sm:grid-cols-2 xl:grid-cols-4")}>
          {GLOSSARY.map(([term, meaning]) => (
            <div key={term}>
              <dt className="font-bold text-foreground">{term}</dt>
              <dd className="mt-0.5 text-[13px] text-muted-foreground">{meaning}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Headline: invested → earned → spent → result */}
      <FinanceSection icon={PiggyBank} title="Overview" subtitle="Everything to date">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Capital invested"
            icon={Wallet}
            value={inr(T.invested)}
            hint={`Paid by the partners${T.businessPaid ? `; ${inr(T.businessPaid)} more came from the business account` : ""}.`}
          />
          <KpiCard
            label="Gross profit"
            icon={TrendingUp}
            tone="good"
            value={inr(T.tourProfit)}
            hint={`${T.completedBookings} finished tours, ${inr(T.revenue)} in sales${
              K.profitMarginPct != null ? ` (${K.profitMarginPct}% margin)` : ""
            }.`}
          />
          <KpiCard
            label="Operating expenses"
            icon={Receipt}
            value={inr(T.totalCost)}
            hint={`${inr(T.recurringCost)} running + ${inr(T.oneTimeCost)} one-time setup.`}
          />
          <KpiCard
            label={loss ? "Net loss" : "Net profit"}
            icon={Scale}
            tone={signTone(T.net)}
            value={signed(T.net)}
            hint={`Gross profit has covered ${T.costCoveredPct}% of expenses.${
              T.expectedBookings ? ` Pipeline adds ~${inr(T.expectedProfit)}.` : ""
            }`}
          >
            <div className="mt-2">
              <ProgressBar pct={T.costCoveredPct} className={T.costCoveredPct >= 100 ? "bg-emerald-500" : "bg-amber-500"} />
            </div>
          </KpiCard>
        </div>
      </FinanceSection>

      <FinanceSection icon={Target} title="Break-even & targets" subtitle="What it takes to become profitable">
        <div className="grid gap-3 lg:grid-cols-2">
          <ThisMonth health={health} canEdit={canEdit} onSetTarget={() => setTargetOpen(true)} />
          <NextMonthForecast health={health} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Burn rate"
              icon={Flame}
              value={`${inr(K.monthlyBurn)}/mo`}
              hint={
                K.burnMonths.length
                  ? `Average running cost of ${K.burnMonths.map(formatMonthLabel).join(", ")}.`
                  : "Needs one full month of expenses."
              }
            />
            <KpiCard
              label="Profit per tour"
              icon={TrendingUp}
              value={K.avgProfitPerBooking != null ? inr(K.avgProfitPerBooking) : "—"}
              hint="Average gross profit of a finished tour."
            />
            <KpiCard
              label="Break-even point"
              icon={Scale}
              tone="brand"
              value={K.breakEvenBookings != null ? `${K.breakEvenBookings} tours/mo` : "—"}
              hint="Burn rate ÷ profit per tour. Fewer = a loss that month."
            />
            <KpiCard
              label="Recover in 12 months"
              icon={CalendarRange}
              tone="brand"
              value={K.recover12Bookings != null ? `${K.recover12Bookings} tours/mo` : "—"}
              hint={loss ? `Break-even + 1/12 of the ${inr(-T.net)} loss each month.` : "No past losses to recover."}
            />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KpiCard
            label="Cost per booking (ads, 3 months)"
            icon={Megaphone}
            tone={K.costPerBooking != null && K.avgProfitPerBooking != null && K.costPerBooking > K.avgProfitPerBooking ? "bad" : "default"}
            value={K.costPerBooking != null ? inr(K.costPerBooking) : "—"}
            hint={`${inr(K.marketingLast3)} ad spend ÷ ${K.bookingsCreatedLast3} bookings made. Keep it below profit per tour.`}
          />
          <KpiCard
            label="Tours to win back losses"
            icon={PiggyBank}
            value={loss ? (K.recoverBookings ?? "—") : 0}
            hint={loss ? `Extra tours whose profit equals the ${inr(-T.net)} loss to date.` : "Nothing to win back."}
          />
        </div>
      </FinanceSection>

      <FinanceSection icon={Lightbulb} title="Key takeaways" subtitle="What the numbers mean, in plain words">
        <Insights h={health} />
      </FinanceSection>

      <FinanceSection icon={CalendarRange} title="Month by month" subtitle="Gross profit vs operating expenses, and the running result">
        <div className={cn(financeCard, "p-3 sm:p-4")}>
          <BusinessHealthChart data={chartData} />
          <p className="mt-2 text-[12px] text-muted-foreground">
            Green = profit from finished tours (light green = confirmed tours still to travel). Red = expenses. The blue line
            is the net result to date — when it crosses zero, everything invested has been earned back.
          </p>
        </div>

        <div className={cn(financeCard, "overflow-hidden")}>
          <ul className="divide-y divide-border md:hidden">
            {rows.map((m) => (
              <li key={m.month} className={cn("p-4 text-sm", m.month === currentMonth && "bg-primary/5")}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-bold">
                    {formatMonthLabel(m.month)}
                    {m.month === currentMonth && <span className="ml-1.5 text-[11px] font-semibold text-primary">now</span>}
                  </p>
                  <p className={cn("font-bold tabular-nums", toneText(m.net))}>{signed(m.net)}</p>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">Tours</dt>
                  <dd className="text-right tabular-nums">
                    {m.bookings}
                    {m.expectedBookings ? ` + ${m.expectedBookings} confirmed` : ""}
                    {m.target?.bookings != null ? ` / ${m.target.bookings}` : ""}
                  </dd>
                  <dt className="text-muted-foreground">Gross profit</dt>
                  <dd className="text-right tabular-nums">{inr(m.tourProfit)}</dd>
                  <dt className="text-muted-foreground">Running costs</dt>
                  <dd className="text-right tabular-nums">{inr(m.recurringCost)}</dd>
                  <dt className="text-muted-foreground">Setup</dt>
                  <dd className="text-right tabular-nums">{inr(m.oneTimeCost)}</dd>
                  {m.month <= currentMonth && (
                    <>
                      <dt className="text-muted-foreground">Result to date</dt>
                      <dd className={cn("text-right font-semibold tabular-nums", toneText(m.cumulativeNet))}>{signed(m.cumulativeNet)}</dd>
                    </>
                  )}
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="sticky left-0 bg-muted p-3 font-semibold">Month</th>
                  <th className="p-3 text-right font-semibold">Tours</th>
                  <th className="p-3 text-right font-semibold">Gross profit</th>
                  <th className="p-3 text-right font-semibold">Pipeline</th>
                  <th className="p-3 text-right font-semibold">Running</th>
                  <th className="p-3 text-right font-semibold">Setup</th>
                  <th className="p-3 text-right font-semibold">Net</th>
                  <th className="p-3 text-right font-semibold">Result to date</th>
                  <th className="p-3 text-right font-semibold">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((m) => (
                  <tr key={m.month} className={cn(m.month === currentMonth && "bg-primary/5")}>
                    <td className="sticky left-0 bg-card p-3 font-semibold whitespace-nowrap">{formatMonthLabel(m.month)}</td>
                    <td className="p-3 text-right tabular-nums">
                      {m.bookings}
                      {m.expectedBookings ? <span className="text-muted-foreground"> +{m.expectedBookings}</span> : null}
                    </td>
                    <td className="p-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{inr(m.tourProfit)}</td>
                    <td className="p-3 text-right tabular-nums text-muted-foreground">{m.expectedProfit ? inr(m.expectedProfit) : "—"}</td>
                    <td className="p-3 text-right tabular-nums">{inr(m.recurringCost)}</td>
                    <td className="p-3 text-right tabular-nums text-muted-foreground">{m.oneTimeCost ? inr(m.oneTimeCost) : "—"}</td>
                    <td className={cn("p-3 text-right font-semibold tabular-nums", toneText(m.net))}>{signed(m.net)}</td>
                    <td className={cn("p-3 text-right tabular-nums", toneText(m.cumulativeNet))}>
                      {m.month <= currentMonth ? signed(m.cumulativeNet) : "—"}
                    </td>
                    <td className="p-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                      {m.target
                        ? [m.target.bookings != null ? `${m.target.bookings} tours` : null, m.target.netProfit != null ? signed(m.target.netProfit) : null]
                            .filter(Boolean)
                            .join(" · ")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </FinanceSection>

      <FinanceSection icon={Handshake} title="Partners" subtitle="Capital each partner has put in and their share of the result">
        {health.partners.length === 0 ? (
          <p className={cn(financeCard, "p-4 text-sm text-muted-foreground")}>No partners set up yet.</p>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {health.partners.map((p) => {
                const pct = T.invested ? Math.round((p.invested / T.invested) * 100) : 0;
                return (
                  <div key={p.id} className={cn(financeCard, "p-5")}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-base font-bold">{p.name}</p>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold">{p.sharePct}% partner</span>
                    </div>
                    <p className="mt-2 text-2xl font-extrabold tabular-nums">{inr(p.invested)}</p>
                    <p className="text-xs text-muted-foreground">invested · {pct}% of all capital</p>
                    <div className="mt-2">
                      <ProgressBar pct={pct} />
                    </div>
                    <dl className="mt-4 space-y-1.5 text-sm">
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Agreed share ({p.sharePct}%)</dt>
                        <dd className="font-semibold tabular-nums">{inr(p.fairShare)}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{p.balance >= 0 ? "Put in extra" : "Still to put in"}</dt>
                        <dd className={cn("font-semibold tabular-nums", p.balance >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                          {inr(Math.abs(p.balance))}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Share of net result</dt>
                        <dd className={cn("font-semibold tabular-nums", toneText(p.profitShare))}>{signed(p.profitShare)}</dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
            <p className="text-[12px] text-muted-foreground">
              Agreed share = each partner’s % of the {inr(T.invested)} invested. The partner who has put in less can pay the
              other the “still to put in” amount to even up, or cover the next expenses until it evens out.
            </p>
          </>
        )}
      </FinanceSection>

      <FinanceSection
        icon={Receipt}
        title="Where the money goes"
        subtitle="Operating expenses to date by category"
        action={
          <Link href="/admin/expenses" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
            All expenses <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      >
        <div className={cn(financeCard, "grid gap-x-8 gap-y-3 p-5 md:grid-cols-2")}>
          {health.categories.length === 0 && <p className="text-sm text-muted-foreground">No expenses recorded yet.</p>}
          {health.categories.map((c) => (
            <div key={c.name}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium">
                  {c.name}
                  <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {c.kind === "ONE_TIME" ? "one-time" : "running"}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {inr(c.total)} · {T.totalCost ? Math.round((c.total / T.totalCost) * 100) : 0}%
                </span>
              </div>
              <ProgressBar pct={T.totalCost ? (c.total / T.totalCost) * 100 : 0} className={c.kind === "ONE_TIME" ? "bg-slate-400" : "bg-primary"} />
            </div>
          ))}
        </div>
      </FinanceSection>

      {targetOpen && <TargetDialog open={targetOpen} onOpenChange={setTargetOpen} health={health} />}
    </div>
  );
}
