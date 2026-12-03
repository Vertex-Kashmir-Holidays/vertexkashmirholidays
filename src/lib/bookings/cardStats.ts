// Server-side aggregation for the bookings-page summary cards. Reuses
// computeBookingFinance / computeBookingProfit as the single source of truth —
// never re-derives the profit formula here. Scoped through bookingWhereForUser
// so a salesperson's totals only ever include bookings they're authorized to see.
//
// Query-cost notes (small-team app, keep DB load low):
//   - CANCELLED/REFUNDED/FAILED bookings are excluded via the Prisma `where`
//     itself, not fetched-then-discarded in JS — their payments/services never
//     cross the wire for a booking that will just be thrown away.
//   - Everything is grouped by India month in one pass; the page sums any
//     period (this month till today, a past month, this year, all time).
//   - Cancelled bookings fetch only createdAt, no relations.
//   - Commission sums (sales only — admin runs no commission query at all)
//     use one `groupBy` (EARNED + PAID all-time in one round trip) + two
//     single-column `aggregate()` calls for the month splits.

import { prisma } from "@/lib/prisma";
import { bookingWhereForUser } from "@/lib/bookings/scope";
import { computeBookingFinance } from "@/lib/bookings/finance";
import { computeGstDeduction, computeBookingProfit } from "@/lib/bookings/commission";
import { refreshOpenCommissions } from "@/lib/bookings/commissionSync";
import type { Role } from "@/lib/rbac";

/** Count, value (payable after discount) and profit of a set of bookings. */
export interface BookingAgg {
  count: number;
  value: number;
  profit: number;
}

/** One calendar month (India time), "YYYY-MM". */
export interface BookingMonthStats {
  month: string;
  /** Bookings MADE this month (by booking date). Profit is expected — GST is
   *  deducted only on payments received so far. */
  booked: BookingAgg;
  /** Trips that ENDED this month, up to today — the actual completed business. */
  completed: BookingAgg;
  /** Bookings made this month that are now cancelled. */
  cancelled: number;
}

export interface BookingCardStats {
  isAdmin: boolean;
  /** Today in India, "YYYY-MM-DD" — "this month" means up to this day. */
  today: string;
  /** Every month from the first booking (or trip end) up to the current
   *  month, oldest first — the client sums any period from these. */
  months: BookingMonthStats[];
  /** Trips not started yet — with the balance still to collect. */
  upcoming: { count: number; value: number; balance: number };
  /** Trips in progress today. */
  ongoing: { count: number; value: number };
  // Sales only.
  myCommission?: { all: number; month: number }; // status EARNED — tour completed + paid in full, not yet settled to the employee
  paidCommission?: { all: number; month: number }; // status PAID — actually settled ("Earned Commission" card)
}

/** A date as its India calendar day, "YYYY-MM-DD" (works for dates stored at
 *  UTC midnight and at India midnight alike). */
export function istDay(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** First moment of the current India month. */
function monthStart(): Date {
  return new Date(`${istDay(new Date()).slice(0, 7)}-01T00:00:00+05:30`);
}

const emptyAgg = (): BookingAgg => ({ count: 0, value: 0, profit: 0 });

function nextMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export async function getBookingCardStats(role: Role, userId: string): Promise<BookingCardStats> {
  const isAdmin = role === "SUPERADMIN" || role === "ADMIN";
  const start = monthStart();
  const today = istDay(new Date());
  const scope = { deletedAt: null, ...(await bookingWhereForUser(role, userId)) };

  const [activeRows, cancelledRows] = await Promise.all([
    // CANCELLED + REFUNDED are both inactive for sales/commission purposes — a
    // refunded booking's token amount doesn't make it commissionable, same as
    // a cancelled one. FAILED (payment never went through) isn't business
    // either. Excluded here, in SQL, not after fetching.
    prisma.booking.findMany({
      where: { ...scope, status: { notIn: ["CANCELLED", "REFUNDED", "FAILED"] } },
      select: {
        amount: true,
        discountType: true,
        discountValue: true,
        createdAt: true,
        travelDate: true,
        travelEndDate: true,
        payments: { select: { amount: true, type: true, gstAmount: true } },
        services: { select: { amount: true } },
      },
    }),
    // The cancelled figures count CANCELLED only, per their label.
    prisma.booking.findMany({ where: { ...scope, status: "CANCELLED" }, select: { createdAt: true } }),
  ]);

  const byMonth = new Map<string, BookingMonthStats>();
  const monthOf = (ym: string) => {
    let m = byMonth.get(ym);
    if (!m) {
      m = { month: ym, booked: emptyAgg(), completed: emptyAgg(), cancelled: 0 };
      byMonth.set(ym, m);
    }
    return m;
  };
  const upcoming = { count: 0, value: 0, balance: 0 };
  const ongoing = { count: 0, value: 0 };

  for (const b of activeRows) {
    const finance = computeBookingFinance({
      amount: b.amount,
      discountType: b.discountType,
      discountValue: b.discountValue,
      payments: b.payments,
      services: b.services,
    });
    const value = finance.effectivePayable;
    const profit = computeBookingProfit(finance, computeGstDeduction(b.payments));

    const booked = monthOf(istDay(b.createdAt).slice(0, 7)).booked;
    booked.count++;
    booked.value += value;
    booked.profit += profit;

    const startDay = istDay(b.travelDate);
    const endDay = istDay(b.travelEndDate ?? b.travelDate);
    if (endDay <= today) {
      const done = monthOf(endDay.slice(0, 7)).completed;
      done.count++;
      done.value += value;
      done.profit += profit;
    } else if (startDay > today) {
      upcoming.count++;
      upcoming.value += value;
      upcoming.balance += finance.balance;
    } else {
      ongoing.count++;
      ongoing.value += value;
    }
  }
  for (const c of cancelledRows) monthOf(istDay(c.createdAt).slice(0, 7)).cancelled++;

  // Every month from the first one up to now, gaps filled, so the client can
  // sum any period.
  const current = today.slice(0, 7);
  const keys = [...byMonth.keys()].filter((k) => k <= current).sort();
  const months: BookingMonthStats[] = [];
  for (let ym = keys[0] ?? current; ym <= current; ym = nextMonth(ym)) months.push(monthOf(ym));
  const round = (a: BookingAgg): BookingAgg => ({ ...a, value: Math.round(a.value), profit: Math.round(a.profit) });
  for (const m of months) {
    m.booked = round(m.booked);
    m.completed = round(m.completed);
  }

  const stats: BookingCardStats = {
    isAdmin,
    today,
    months,
    upcoming: { count: upcoming.count, value: Math.round(upcoming.value), balance: Math.round(upcoming.balance) },
    ongoing: { count: ongoing.count, value: Math.round(ongoing.value) },
  };

  if (!isAdmin) {
    // Tours completed since the last booking edit move to EARNED first.
    await refreshOpenCommissions(prisma, userId);
    const [byStatus, earnedMonth, paidMonth] = await Promise.all([
      prisma.bookingCommission.groupBy({
        by: ["status"],
        where: { employeeId: userId, status: { in: ["EARNED", "PAID"] } },
        _sum: { commissionAmount: true },
      }),
      prisma.bookingCommission.aggregate({
        where: { employeeId: userId, status: "EARNED", earnedAt: { gte: start } },
        _sum: { commissionAmount: true },
      }),
      prisma.bookingCommission.aggregate({
        where: { employeeId: userId, status: "PAID", paidAt: { gte: start } },
        _sum: { commissionAmount: true },
      }),
    ]);
    const sumFor = (status: string) =>
      byStatus.find((r) => r.status === status)?._sum.commissionAmount ?? 0;

    stats.myCommission = { all: sumFor("EARNED"), month: earnedMonth._sum.commissionAmount ?? 0 };
    stats.paidCommission = { all: sumFor("PAID"), month: paidMonth._sum.commissionAmount ?? 0 };
  }

  return stats;
}
