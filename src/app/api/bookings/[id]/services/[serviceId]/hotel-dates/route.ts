import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { bookingWhereForUser } from "@/lib/bookings/scope";
import { parseJsonBody, parseWithSchema } from "@/lib/api/route-helpers";
import { logPaymentAudit } from "@/lib/bookings/audit";
import { serviceDatesToItineraryOps } from "@/lib/bookings/syncBookingDates";
import type { Role } from "@/lib/rbac";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; serviceId: string }> };

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
  .nullable();

const bodySchema = z
  .object({ checkIn: isoDate, checkOut: isoDate })
  .refine((d) => !d.checkIn || !d.checkOut || d.checkOut > d.checkIn, {
    message: "Check-out must be after check-in.",
    path: ["checkOut"],
  });

/** Hotel check-in / check-out — works after services lock, like hotel-status:
 * stay dates are operations (they move after conversion), not the invoice.
 * Nights follow the dates; the amount is untouched. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await requirePermission("bookings", "edit");
  if (guard instanceof NextResponse) return guard;
  const role = guard.user.role as Role;
  const userId = guard.user.id as string;
  const { id, serviceId } = await params;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;
  const parsed = parseWithSchema(bodySchema, body.data);
  if (!parsed.ok) return parsed.response;
  const { checkIn, checkOut } = parsed.data;

  const service = await prisma.bookingService.findFirst({
    where: {
      id: serviceId,
      kind: "HOTEL",
      booking: { id, deletedAt: null, ...(await bookingWhereForUser(role, userId)) },
    },
    select: { id: true, name: true, location: true, nights: true, checkIn: true, checkOut: true },
  });
  if (!service) return NextResponse.json({ error: "Hotel stay not found" }, { status: 404 });

  const nights =
    checkIn && checkOut
      ? Math.round(
          (Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000,
        )
      : service.nights;

  const newIn = checkIn ? new Date(`${checkIn}T00:00:00Z`) : null;
  const newOut = checkOut ? new Date(`${checkOut}T00:00:00Z`) : null;
  // The booking's itinerary stay follows the new dates (even when locked).
  const itineraryOps = await serviceDatesToItineraryOps(
    id,
    service,
    { checkIn: newIn, checkOut: newOut },
    { id: userId, name: (guard.user.name ?? guard.user.email) as string },
  );
  await prisma.$transaction([
    prisma.bookingService.update({
      where: { id: serviceId },
      data: { checkIn: newIn, checkOut: newOut, nights },
    }),
    ...itineraryOps,
  ]);

  const day = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "—");
  await logPaymentAudit({
    event: "HOTEL_DATES_CHANGED",
    bookingId: id,
    detail:
      `${service.name}: ${day(service.checkIn)}→${day(service.checkOut)} changed to ${checkIn ?? "—"}→${checkOut ?? "—"} by ${guard.user.name ?? guard.user.email}`.slice(
        0,
        500,
      ),
  });

  return NextResponse.json({ ok: true, nights });
}
