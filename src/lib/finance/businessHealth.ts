// Business Health — investment vs profit vs loss, break-even and targets.
// Built only from the shared Finance sources so no number can disagree with
// the Finance dashboard / P&L:
//   - tour profit: getCompletedBookings / getUpcomingBookings (computeBookingProfit)
//   - running costs: Expense rows (minus salary-linked ones) + PAID SalaryRecord,
//     the same rule as getOperatingExpenses (no double-counted salaries)
//   - investment: Expense.paidById (one of the partners)
// Months are India-time "YYYY-MM".
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/bookings/finance";
import { getCompletedBookings, getUpcomingBookings } from "./completedBookings";

const IST_MS = 5.5 * 60 * 60 * 1000;
export const istMonth = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 7);

function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export interface HealthMonth {
  month: string;
  bookings: number; // completed tours (travel month)
  revenue: number;
  tourProfit: number; // gross profit of completed tours
  expectedBookings: number; // confirmed, tour not finished yet
  expectedProfit: number;
  recurringCost: number; // RECURRING categories + paid salaries
  salaryCost: number; // the salary part of recurringCost
  oneTimeCost: number;
  totalCost: number;
  net: number; // tourProfit - totalCost
  cumulativeNet: number;
  target: { bookings: number | null; netProfit: number | null } | null;
}

export interface PartnerPosition {
  id: string;
  name: string;
  sharePct: number;
  invested: number;
  fairShare: number; // sharePct of everything the partners put in
  balance: number; // invested - fairShare (+ = put in more than their share)
  profitShare: number; // sharePct of the net result to date
}

/** Next month, projected: confirmed tours + current payroll + other running costs. */
export interface Forecast {
  month: string;
  confirmedTours: number;
  expectedProfit: number; // gross profit of confirmed tours travelling that month
  salaries: number; // current employees' monthly salary
  employees: { name: string; salary: number }[];
  otherRunning: number; // average non-salary running cost (ads, rent, software…)
  net: number;
  toursNeeded: number | null; // extra tours to reach break-even that month
}

export interface CategorySpend {
  name: string;
  kind: string;
  total: number;
}

export interface BusinessHealth {
  months: HealthMonth[];
  currentMonth: string;
  totals: {
    invested: number; // paid by the partners
    businessPaid: number; // expenses paid from the business account
    totalCost: number; // all running + one-time costs incl. paid salaries
    recurringCost: number;
    oneTimeCost: number;
    revenue: number;
    tourProfit: number;
    completedBookings: number;
    net: number; // tourProfit - totalCost
    costCoveredPct: number; // tourProfit / totalCost
    expectedProfit: number; // upcoming confirmed bookings
    expectedBookings: number;
  };
  partners: PartnerPosition[];
  categories: CategorySpend[];
  forecast: Forecast;
  kpis: {
    avgProfitPerBooking: number | null;
    profitMarginPct: number | null; // tourProfit / revenue
    monthlyBurn: number; // avg recurring cost, last 3 full months
    burnMonths: string[];
    breakEvenBookings: number | null; // bookings/month to cover the burn
    recoverBookings: number | null; // extra bookings to win back the loss to date
    recover12Bookings: number | null; // bookings/month to break even + recover the loss in 12 months
    marketingLast3: number;
    bookingsCreatedLast3: number;
    costPerBooking: number | null; // marketing spend / bookings made, last 3 months
  };
}

const MARKETING = /ads?\b|marketing/i;
const SALARY = /salar/i;

export async function getBusinessHealth(now = new Date()): Promise<BusinessHealth> {
  const currentMonth = istMonth(now);

  const [completed, upcoming, expenses, salaries, partnersRaw, targets, recentBookings, staff] = await Promise.all([
    getCompletedBookings({ dateField: "travelDate" }),
    getUpcomingBookings(),
    prisma.expense.findMany({
      where: { deletedAt: null },
      select: {
        date: true,
        amount: true,
        salaryRecordId: true,
        paidById: true,
        category: { select: { name: true, kind: true } },
      },
    }),
    prisma.salaryRecord.findMany({
      where: { status: "PAID", paidAt: { not: null } },
      select: { paidAt: true, netSalary: true },
    }),
    prisma.user.findMany({
      where: { partnerSharePct: { not: null } },
      select: { id: true, name: true, email: true, partnerSharePct: true },
      orderBy: { name: "asc" },
    }),
    prisma.financeTarget.findMany(),
    prisma.booking.count({
      where: {
        deletedAt: null,
        status: { notIn: ["FAILED", "CANCELLED", "REFUNDED"] },
        createdAt: { gte: new Date(now.getTime() - 92 * 24 * 60 * 60 * 1000) },
      },
    }),
    // Current employees on payroll (partners don't draw a salary).
    prisma.user.findMany({
      where: { deletedAt: null, monthlySalary: { gt: 0 }, partnerSharePct: null },
      select: { name: true, email: true, monthlySalary: true },
      orderBy: { name: "asc" },
    }),
  ]);

  // ---- Months -------------------------------------------------------------
  const seen = [
    ...completed.map((r) => istMonth(r.travelDate)),
    ...expenses.map((e) => istMonth(e.date)),
    ...salaries.map((s) => istMonth(s.paidAt!)),
  ];
  const first = seen.length ? seen.reduce((a, b) => (a < b ? a : b)) : currentMonth;
  const lastUpcoming = upcoming.map((r) => istMonth(r.travelDate)).reduce((a, b) => (a > b ? a : b), currentMonth);
  const keys = monthsBetween(first < currentMonth ? first : currentMonth, lastUpcoming);
  const targetBy = new Map(targets.map((t) => [t.month, t]));
  const byMonth = new Map<string, HealthMonth>(
    keys.map((month) => {
      const t = targetBy.get(month);
      return [
        month,
        {
          month,
          bookings: 0,
          revenue: 0,
          tourProfit: 0,
          expectedBookings: 0,
          expectedProfit: 0,
          recurringCost: 0,
          salaryCost: 0,
          oneTimeCost: 0,
          totalCost: 0,
          net: 0,
          cumulativeNet: 0,
          target: t ? { bookings: t.bookings, netProfit: t.netProfit } : null,
        },
      ];
    }),
  );

  for (const r of completed) {
    const m = byMonth.get(istMonth(r.travelDate));
    if (!m) continue;
    m.bookings++;
    m.revenue += r.bookingTotal;
    m.tourProfit += r.profit;
  }
  for (const r of upcoming) {
    const m = byMonth.get(istMonth(r.travelDate));
    if (!m) continue;
    m.expectedBookings++;
    m.expectedProfit += r.profit;
  }

  // ---- Costs + who paid ---------------------------------------------------
  const partnerIds = new Set(partnersRaw.map((p) => p.id));
  const investedBy = new Map<string, number>();
  const catTotals = new Map<string, CategorySpend>();
  let businessPaid = 0;
  for (const e of expenses) {
    // Who paid counts every row (a partner may pay a salary too).
    if (e.paidById && partnerIds.has(e.paidById)) investedBy.set(e.paidById, (investedBy.get(e.paidById) ?? 0) + e.amount);
    else businessPaid += e.amount;

    // Salary-linked rows are already counted through SalaryRecord below.
    if (e.salaryRecordId) continue;
    const m = byMonth.get(istMonth(e.date));
    if (m) {
      if (e.category.kind === "ONE_TIME") m.oneTimeCost += e.amount;
      else m.recurringCost += e.amount;
      if (SALARY.test(e.category.name)) m.salaryCost += e.amount;
    }
    const c = catTotals.get(e.category.name) ?? { name: e.category.name, kind: e.category.kind, total: 0 };
    c.total += e.amount;
    catTotals.set(e.category.name, c);
  }
  let salaryTotal = 0;
  for (const s of salaries) {
    salaryTotal += s.netSalary;
    const m = byMonth.get(istMonth(s.paidAt!));
    if (m) {
      m.recurringCost += s.netSalary;
      m.salaryCost += s.netSalary;
    }
  }
  if (salaryTotal > 0) {
    const c = catTotals.get("Salary") ?? { name: "Salary", kind: "RECURRING", total: 0 };
    c.total += salaryTotal;
    catTotals.set("Salary", c);
  }

  let running = 0;
  const months = keys.map((k) => {
    const m = byMonth.get(k)!;
    m.revenue = round2(m.revenue);
    m.tourProfit = round2(m.tourProfit);
    m.expectedProfit = round2(m.expectedProfit);
    m.recurringCost = round2(m.recurringCost);
    m.salaryCost = round2(m.salaryCost);
    m.oneTimeCost = round2(m.oneTimeCost);
    m.totalCost = round2(m.recurringCost + m.oneTimeCost);
    m.net = round2(m.tourProfit - m.totalCost);
    if (k <= currentMonth) running += m.net;
    m.cumulativeNet = round2(running);
    return m;
  });

  // ---- Totals -------------------------------------------------------------
  const sum = (f: (m: HealthMonth) => number) => round2(months.reduce((s, m) => s + f(m), 0));
  const totalCost = sum((m) => m.totalCost);
  const tourProfit = sum((m) => m.tourProfit);
  const revenue = sum((m) => m.revenue);
  const completedBookings = completed.length;
  const partnerInvested = round2([...investedBy.values()].reduce((s, n) => s + n, 0));
  const net = round2(tourProfit - totalCost);

  const partners: PartnerPosition[] = partnersRaw.map((p) => {
    const pct = p.partnerSharePct ?? 0;
    const invested = round2(investedBy.get(p.id) ?? 0);
    const fairShare = round2((partnerInvested * pct) / 100);
    return {
      id: p.id,
      name: p.name ?? p.email,
      sharePct: pct,
      invested,
      fairShare,
      balance: round2(invested - fairShare),
      profitShare: round2((net * pct) / 100),
    };
  });

  // ---- KPIs ---------------------------------------------------------------
  // Burn = average recurring cost of the last 3 full months (the current month
  // is still running). Falls back to whatever full months exist.
  const full = months.filter((m) => m.month < currentMonth && m.month >= first);
  const burnWindow = full.slice(-3);
  const monthlyBurn = burnWindow.length
    ? round2(burnWindow.reduce((s, m) => s + m.recurringCost, 0) / burnWindow.length)
    : 0;
  const avgProfitPerBooking = completedBookings ? round2(tourProfit / completedBookings) : null;
  const perBooking = (amount: number) =>
    avgProfitPerBooking && avgProfitPerBooking > 0 ? Math.ceil(amount / avgProfitPerBooking) : null;

  const last3Start = burnWindow[0]?.month ?? currentMonth;
  const marketingLast3 = round2(
    expenses
      .filter((e) => !e.salaryRecordId && MARKETING.test(e.category.name) && istMonth(e.date) >= last3Start)
      .reduce((s, e) => s + e.amount, 0),
  );
  const deficit = net < 0 ? -net : 0;

  // Next month: confirmed tours' expected profit − today's payroll − the usual
  // non-salary running costs (burn window average).
  const fMonth = byMonth.get(keys.find((k) => k > currentMonth) ?? "") ?? null;
  const forecastMonth = fMonth?.month ?? (() => {
    const [y, mo] = currentMonth.split("-").map(Number);
    return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  })();
  const nextData = byMonth.get(forecastMonth);
  const employees = staff.map((s) => ({ name: s.name ?? s.email, salary: s.monthlySalary ?? 0 }));
  const salaryNext = round2(employees.reduce((s, e) => s + e.salary, 0));
  const otherRunning = burnWindow.length
    ? round2(burnWindow.reduce((s, m) => s + (m.recurringCost - m.salaryCost), 0) / burnWindow.length)
    : 0;
  const fProfit = nextData?.expectedProfit ?? 0;
  const fNet = round2(fProfit - salaryNext - otherRunning);

  return {
    months,
    currentMonth,
    totals: {
      invested: partnerInvested,
      businessPaid: round2(businessPaid),
      totalCost,
      recurringCost: sum((m) => m.recurringCost),
      oneTimeCost: sum((m) => m.oneTimeCost),
      revenue,
      tourProfit,
      completedBookings,
      net,
      costCoveredPct: totalCost > 0 ? Math.round((tourProfit / totalCost) * 100) : 0,
      expectedProfit: round2(upcoming.reduce((s, r) => s + r.profit, 0)),
      expectedBookings: upcoming.length,
    },
    partners,
    forecast: {
      month: forecastMonth,
      confirmedTours: nextData?.expectedBookings ?? 0,
      expectedProfit: fProfit,
      salaries: salaryNext,
      employees,
      otherRunning,
      net: fNet,
      toursNeeded: fNet < 0 ? perBooking(-fNet) : 0,
    },
    categories: [...catTotals.values()].map((c) => ({ ...c, total: round2(c.total) })).sort((a, b) => b.total - a.total),
    kpis: {
      avgProfitPerBooking,
      profitMarginPct: revenue > 0 ? Math.round((tourProfit / revenue) * 1000) / 10 : null,
      monthlyBurn,
      burnMonths: burnWindow.map((m) => m.month),
      breakEvenBookings: perBooking(monthlyBurn),
      recoverBookings: deficit ? perBooking(deficit) : 0,
      recover12Bookings: perBooking(monthlyBurn + deficit / 12),
      marketingLast3,
      bookingsCreatedLast3: recentBookings,
      costPerBooking: recentBookings ? round2(marketingLast3 / recentBookings) : null,
    },
  };
}
