import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { computeBookingFinance } from "@/lib/bookings/finance";
import { bookingWhereForUser } from "@/lib/bookings/scope";
import { Prisma } from "@prisma/client";
import {
  bookingListOrderBy,
  bookingListWhere,
  parseBookingListFilters,
  paymentFilterIds,
} from "@/lib/bookings/listFilters";
import type { Role } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requirePermission("bookings", "view");
  if (guard instanceof NextResponse) return guard;
  const role = guard.user.role as Role;
  const userId = guard.user.id as string;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const take = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") ?? "20")));
  const skip = (page - 1) * take;
  const filters = parseBookingListFilters(searchParams);

  let where: Prisma.BookingWhereInput = {
    deletedAt: null,
    ...(await bookingWhereForUser(role, userId)),
    AND: bookingListWhere(filters),
  };
  if (filters.payment) where = { id: { in: await paymentFilterIds(where, filters.payment) } };

  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: bookingListOrderBy(filters.sort),
      take,
      skip,
      select: {
        id: true,
        razorpayOrderId: true,
        razorpayPayId: true,
        status: true,
        amount: true,
        discountType: true,
        discountValue: true,
        travelDate: true,
        travellers: true,
        guestName: true,
        guestEmail: true,
        guestPhone: true,
        createdAt: true,
        tour: { select: { title: true, slug: true, coverImage: true } },
        user: { select: { name: true, email: true } },
        payments: { select: { amount: true, type: true } },
        leads: { take: 1, select: { assignedTo: { select: { name: true, email: true } } } },
      },
    }),
    prisma.booking.count({ where }),
  ]);

  // Derive payment status (Pending/Partial/Full) per booking from its ledger —
  // same helper and shape admin/bookings/page.tsx used before this route took
  // over as BookingsClient's data source. Strip the raw payments array before
  // sending to the client.
  const bookings = rows.map(({ payments, leads, ...b }) => {
    const finance = computeBookingFinance({
      amount: b.amount,
      discountType: b.discountType,
      discountValue: b.discountValue,
      payments,
      services: [],
    });
    return {
      ...b,
      paymentStatus: finance.paymentStatus,
      paidAmount: finance.paidAmount,
      balance: finance.balance,
      convertedBy: leads[0]?.assignedTo?.name ?? leads[0]?.assignedTo?.email ?? null,
    };
  });

  return NextResponse.json({ bookings, total, page, pages: Math.ceil(total / take) });
}
