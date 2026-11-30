import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { sendPushToUsers } from "@/lib/push";
import { evaluateB2bActivity } from "@/lib/b2b/activity";
import { sendB2bActivityEmail } from "@/lib/b2b/notify";
import { notifyExpiredB2bRateCards } from "@/lib/rateCards/b2b";
import { notifyRateCardExpired } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * Daily B2B jobs:
 * 1. Partner-activity sweep (rules in src/lib/b2b/activity.ts): ACTIVE B2B
 *    agents short of bookings get a warning 14 days before a checkpoint, and
 *    are made inactive (SUSPENDED, audit-logged as "System") once they miss
 *    one. Nothing happens before the rules take effect on 1 Jan 2027.
 * 2. Package rates expiry: admins are told (once) when the rate card agents
 *    could see has passed its end date (src/lib/rateCards/b2b.ts).
 */
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!secret || secret !== env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const agents = await prisma.user.findMany({
    where: { agencyStatus: "ACTIVE" },
    select: { id: true, email: true, name: true, agencyName: true, createdAt: true },
  });

  let warned = 0;
  let deactivated = 0;
  for (const agent of agents) {
    const result = await evaluateB2bActivity(agent);
    if (result.action === "none") continue;
    const { bookings, checkpoint } = result;

    if (result.action === "deactivate") {
      // Only flip an agent that is still ACTIVE (an admin may have changed it meanwhile).
      const { count } = await prisma.user.updateMany({
        where: { id: agent.id, agencyStatus: "ACTIVE" },
        data: { agencyStatus: "SUSPENDED" },
      });
      if (count === 0) continue;
      await prisma.auditLog.create({
        data: {
          action: "B2B_AGENT_STATUS_CHANGE",
          targetUserId: agent.id,
          targetUserName: agent.name,
          targetUserEmail: agent.email,
          performedById: null,
          performedByName: "System",
          metadata: {
            fromStatus: "ACTIVE",
            toStatus: "SUSPENDED",
            reason: `${bookings} of ${checkpoint.minBookings} required bookings by ${checkpoint.at.toISOString().slice(0, 10)}`,
          },
        },
      });
      deactivated++;
    } else {
      warned++;
    }

    await sendB2bActivityEmail(agent, bookings, checkpoint.minBookings, checkpoint.at, result.action === "deactivate");
    await sendPushToUsers([agent.id], {
      title: result.action === "deactivate" ? "Partner account inactive" : "Booking review in 2 weeks",
      body: `${bookings} of ${checkpoint.minBookings} bookings needed`,
      link: "/account",
    });
  }

  const rateCardsExpired = await notifyExpiredB2bRateCards(notifyRateCardExpired);

  return NextResponse.json({ ok: true, checked: agents.length, warned, deactivated, rateCardsExpired });
}
