import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// B2B partner activity terms — an ACTIVE agent must keep giving bookings or
// the account is made inactive (SUSPENDED) by the daily cron
// /api/cron/b2b-daily. The clock starts on the later of 1 Jan 2027 (rules
// take effect for existing partners) and the agent's latest activation (a
// reactivated partner starts again from zero, like b2bClosedCount).
//
// Checkpoints after the clock start:
//   3 months  → at least 1 booking
//   6 months  → at least 3 bookings
//   12 months → at least 5 bookings
//   then every anniversary → at least 5 bookings in the previous 12 months

export const B2B_ACTIVITY_RULES_FROM = new Date("2027-01-01T00:00:00+05:30");
export const B2B_ACTIVITY_WARNING_DAYS = 14;

const FIRST_YEAR = [
  { months: 3, minBookings: 1 },
  { months: 6, minBookings: 3 },
  { months: 12, minBookings: 5 },
];
const YEARLY_MIN_BOOKINGS = 5;

const DAY = 86_400_000;

function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  const day = r.getDate();
  r.setMonth(r.getMonth() + months);
  if (r.getDate() !== day) r.setDate(0); // 31 Jan + 1 month → 28/29 Feb, not 3 Mar
  return r;
}

export type B2bCheckpoint = { at: Date; windowStart: Date; minBookings: number };

/** The checkpoint at index i (0-based) for a clock starting at `start`. */
function checkpoint(start: Date, i: number): B2bCheckpoint {
  if (i < FIRST_YEAR.length) {
    const c = FIRST_YEAR[i];
    return { at: addMonths(start, c.months), windowStart: start, minBookings: c.minBookings };
  }
  const years = i - FIRST_YEAR.length + 2; // index 3 → 2nd anniversary
  return {
    at: addMonths(start, years * 12),
    windowStart: addMonths(start, (years - 1) * 12),
    minBookings: YEARLY_MIN_BOOKINGS,
  };
}

/** Latest checkpoint already reached (or null before the first) and the next one. */
export function b2bCheckpoints(start: Date, now = new Date()) {
  let i = 0;
  while (checkpoint(start, i).at <= now) i++;
  return { last: i > 0 ? checkpoint(start, i - 1) : null, next: checkpoint(start, i) };
}

/** When this agent's activity clock started. */
export async function b2bActivityStart(
  agent: { id: string; createdAt: Date },
  db: Prisma.TransactionClient = prisma,
): Promise<Date> {
  const lastActivation = await db.auditLog.findFirst({
    where: {
      action: "B2B_AGENT_STATUS_CHANGE",
      targetUserId: agent.id,
      metadata: { path: ["toStatus"], equals: "ACTIVE" },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const activated = lastActivation?.createdAt ?? agent.createdAt;
  return activated > B2B_ACTIVITY_RULES_FROM ? activated : B2B_ACTIVITY_RULES_FROM;
}

/** Bookings converted from this agent's requests in [from, to] — cancelled,
 *  failed, refunded and deleted bookings don't count. */
export function b2bBookingCount(agentId: string, from: Date, to: Date): Promise<number> {
  return prisma.booking.count({
    where: {
      deletedAt: null,
      status: { notIn: ["FAILED", "CANCELLED", "REFUNDED"] },
      createdAt: { gte: from, lte: to },
      leads: { some: { b2bAgentId: agentId } },
    },
  });
}

export type B2bActivityResult =
  | { action: "deactivate"; bookings: number; checkpoint: B2bCheckpoint }
  | { action: "warn"; bookings: number; checkpoint: B2bCheckpoint }
  | { action: "none" };

/**
 * What the daily sweep should do for one ACTIVE agent:
 * - deactivate: the latest checkpoint was reached with too few bookings in
 *   its window (counted up to now, so a booking that lands late still saves
 *   the partner if the sweep hasn't run yet);
 * - warn: the next checkpoint is exactly B2B_ACTIVITY_WARNING_DAYS away and
 *   the agent is short — sent on that one day only (the sweep runs daily).
 */
export async function evaluateB2bActivity(
  agent: { id: string; createdAt: Date },
  now = new Date(),
): Promise<B2bActivityResult> {
  const start = await b2bActivityStart(agent);
  if (now < start) return { action: "none" };
  const { last, next } = b2bCheckpoints(start, now);

  if (last) {
    const bookings = await b2bBookingCount(agent.id, last.windowStart, now);
    if (bookings < last.minBookings) return { action: "deactivate", bookings, checkpoint: last };
  }

  const daysLeft = Math.ceil((next.at.getTime() - now.getTime()) / DAY);
  if (daysLeft === B2B_ACTIVITY_WARNING_DAYS) {
    const bookings = await b2bBookingCount(agent.id, next.windowStart, now);
    if (bookings < next.minBookings) return { action: "warn", bookings, checkpoint: next };
  }
  return { action: "none" };
}
