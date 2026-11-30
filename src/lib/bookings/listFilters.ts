// Filters for the admin bookings list (GET /api/bookings). Dates follow India
// time: a "month" is an India calendar month and the trip stage is judged
// against today in India.
import type { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeBookingFinance, type PaymentStatus } from "@/lib/bookings/finance";
import { istDay } from "@/lib/bookings/cardStats";

export const BOOKING_STATUSES = ["PENDING", "CONFIRMED", "PAID", "FAILED", "CANCELLED", "REFUNDED"] as const;
export const TRIP_STAGES = ["upcoming", "ongoing", "completed"] as const;
export const PAYMENT_FILTERS = ["PENDING", "PARTIAL", "FULL"] as const;
export const BOOKING_SORTS = ["booked_desc", "booked_asc", "travel_asc", "travel_desc", "amount_desc"] as const;

export type TripStage = (typeof TRIP_STAGES)[number];
export type BookingSort = (typeof BOOKING_SORTS)[number];

export interface BookingListFilters {
  status?: BookingStatus;
  stage?: TripStage;
  payment?: PaymentStatus;
  /** "YYYY-MM" — trip starts in this month. */
  travelMonth?: string;
  /** "YYYY-MM" — booking made in this month. */
  bookedMonth?: string;
  /** A staff user id, or "website" (no assigned salesperson). */
  convertedBy?: string;
  search?: string;
  sort: BookingSort;
}

const pick = <T extends string>(list: readonly T[], v: string | null): T | undefined =>
  v && (list as readonly string[]).includes(v) ? (v as T) : undefined;
const ym = (v: string | null) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined);

export function parseBookingListFilters(sp: URLSearchParams): BookingListFilters {
  const convertedBy = sp.get("convertedBy")?.trim();
  return {
    status: pick(BOOKING_STATUSES, sp.get("status")),
    stage: pick(TRIP_STAGES, sp.get("stage")),
    payment: pick(PAYMENT_FILTERS, sp.get("payment")),
    travelMonth: ym(sp.get("travelMonth")),
    bookedMonth: ym(sp.get("bookedMonth")),
    convertedBy: convertedBy && convertedBy.length <= 40 ? convertedBy : undefined,
    search: sp.get("search")?.trim() || undefined,
    sort: pick(BOOKING_SORTS, sp.get("sort")) ?? "booked_desc",
  };
}

/** [start, end) of an India month as Dates. */
function monthRange(month: string): { gte: Date; lt: Date } {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { gte: new Date(`${month}-01T00:00:00+05:30`), lt: new Date(`${next}-01T00:00:00+05:30`) };
}

/** Start of tomorrow in India — a trip day before this is today or earlier. */
function tomorrowStart(): Date {
  return new Date(new Date(`${istDay(new Date())}T00:00:00+05:30`).getTime() + 86_400_000);
}

/** The trip's last day (travelEndDate, else travelDate) matches `cond`. */
const tripEnd = (cond: Prisma.DateTimeFilter): Prisma.BookingWhereInput => ({
  OR: [{ travelEndDate: cond }, { travelEndDate: null, travelDate: cond }],
});

/** Where-clause for everything except the payment filter (derived, see below). */
export function bookingListWhere(f: BookingListFilters): Prisma.BookingWhereInput[] {
  const and: Prisma.BookingWhereInput[] = [];
  if (f.status) and.push({ status: f.status });
  if (f.stage) {
    const t = tomorrowStart();
    if (f.stage === "upcoming") and.push({ travelDate: { gte: t } });
    if (f.stage === "completed") and.push(tripEnd({ lt: t }));
    if (f.stage === "ongoing") and.push({ travelDate: { lt: t } }, tripEnd({ gte: t }));
  }
  if (f.travelMonth) and.push({ travelDate: monthRange(f.travelMonth) });
  if (f.bookedMonth) and.push({ createdAt: monthRange(f.bookedMonth) });
  if (f.convertedBy === "website") and.push({ leads: { none: { assignedToId: { not: null } } } });
  else if (f.convertedBy) and.push({ leads: { some: { assignedToId: f.convertedBy } } });
  if (f.search) {
    and.push({
      OR: [
        { guestName: { contains: f.search, mode: "insensitive" } },
        { guestEmail: { contains: f.search, mode: "insensitive" } },
        { guestPhone: { contains: f.search } },
        { razorpayOrderId: { contains: f.search } },
      ],
    });
  }
  return and;
}

/**
 * Payment status is derived from the payments ledger (never stored), so it
 * can't be a SQL filter: narrow `where` to the matching booking ids instead.
 * Fine at this app's size (one light query over the already-filtered set).
 */
export async function paymentFilterIds(
  where: Prisma.BookingWhereInput,
  payment: PaymentStatus,
): Promise<string[]> {
  const rows = await prisma.booking.findMany({
    where,
    select: {
      id: true,
      amount: true,
      discountType: true,
      discountValue: true,
      payments: { select: { amount: true, type: true } },
    },
  });
  return rows
    .filter(
      (b) =>
        computeBookingFinance({
          amount: b.amount,
          discountType: b.discountType,
          discountValue: b.discountValue,
          payments: b.payments,
          services: [],
        }).paymentStatus === payment,
    )
    .map((b) => b.id);
}

export function bookingListOrderBy(sort: BookingSort): Prisma.BookingOrderByWithRelationInput[] {
  switch (sort) {
    case "booked_asc":
      return [{ createdAt: "asc" }];
    case "travel_asc":
      return [{ travelDate: "asc" }, { createdAt: "desc" }];
    case "travel_desc":
      return [{ travelDate: "desc" }, { createdAt: "desc" }];
    case "amount_desc":
      return [{ amount: "desc" }, { createdAt: "desc" }];
    default:
      return [{ createdAt: "desc" }];
  }
}
