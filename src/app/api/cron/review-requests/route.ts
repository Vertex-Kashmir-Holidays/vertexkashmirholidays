import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { NOT_B2B_BOOKING, REVIEWABLE_BOOKING_STATUSES } from "@/lib/reviews";
import { sendReviewRequestEmail } from "@/lib/bookings/notify";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;
// Trips that ended longer ago than this are left alone — a "How was Kashmir?"
// email weeks after the trip feels like spam, not care.
const LOOKBACK_DAYS = 30;

/**
 * Daily: one "How was Kashmir?" email per finished trip, the day after it
 * ends (trip ended at least 1 day ago, at most LOOKBACK_DAYS). Direct
 * customers only — never a B2B agency's guests — and only bookings with a
 * customer account (the review form lives in /account). Each booking is
 * claimed by stamping reviewAskedAt first, so it is emailed at most
 * once even if two runs overlap; the stamp is cleared again if sending fails,
 * so the next day's run retries.
 */
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!secret || secret !== env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const windowStart = new Date(now - LOOKBACK_DAYS * DAY_MS);
  const windowEnd = new Date(now - DAY_MS);
  const candidates = await prisma.booking.findMany({
    where: {
      AND: [
        {
          deletedAt: null,
          status: { in: [...REVIEWABLE_BOOKING_STATUSES] },
          reviewAskedAt: null,
          review: null,
          userId: { not: null },
        },
        // Trip's last day (or start day, when no end is set) inside the window.
        // Spelled out rather than NOT(tripEndedWhere(...)): NOT over a NULL
        // travelEndDate comparison evaluates to NULL in SQL and would silently
        // drop every booking without an end date.
        {
          OR: [
            { travelEndDate: { gte: windowStart, lt: windowEnd } },
            { travelEndDate: null, travelDate: { gte: windowStart, lt: windowEnd } },
          ],
        },
        NOT_B2B_BOOKING,
      ],
    },
    select: { id: true },
  });

  let sent = 0;
  let failed = 0;
  for (const { id } of candidates) {
    const claim = await prisma.booking.updateMany({
      where: { id, reviewAskedAt: null },
      data: { reviewAskedAt: new Date() },
    });
    if (claim.count === 0) continue;

    const { delivered } = await sendReviewRequestEmail(id);
    if (delivered) {
      sent++;
    } else {
      failed++;
      await prisma.booking.update({ where: { id }, data: { reviewAskedAt: null } });
    }
  }

  return NextResponse.json({ ok: true, candidates: candidates.length, sent, failed });
}
