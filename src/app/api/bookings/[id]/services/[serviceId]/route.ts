import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { serviceUpdateSchema } from "@/lib/bookings/service-schema";
import { round2 } from "@/lib/bookings/finance";
import { syncBookingCommission } from "@/lib/bookings/commissionSync";
import { bookingWhereForUser } from "@/lib/bookings/scope";
import { hotelLinkData } from "@/lib/bookings/hotelLink";
import { serviceDatesToItineraryOps } from "@/lib/bookings/syncBookingDates";
import type { Role } from "@/lib/rbac";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; serviceId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await requirePermission("bookings", "edit");
  if (guard instanceof NextResponse) return guard;
  const role = guard.user.role as Role;
  const userId = guard.user.id as string;
  const { id, serviceId } = await params;

  const booking = await prisma.booking.findFirst({
    where: { id, ...(await bookingWhereForUser(role, userId)) },
    select: {
      id: true,
      amount: true,
      servicesLocked: true,
      services: {
        select: {
          id: true,
          amount: true,
          kind: true,
          hotelConfirmation: true,
          location: true,
          checkIn: true,
          checkOut: true,
        },
      },
    },
  });
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.servicesLocked) {
    return NextResponse.json(
      { error: "Services are locked and cannot be changed." },
      { status: 423 },
    );
  }
  const service = booking.services.find((s) => s.id === serviceId);
  if (!service) return NextResponse.json({ error: "Service not found" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = serviceUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 422 },
    );
  }
  const d = parsed.data;

  // Re-check the cap with the new amount (others + this one).
  if (d.amount !== undefined) {
    const othersTotal = booking.services
      .filter((s) => s.id !== serviceId)
      .reduce((s, x) => s + x.amount, 0);
    const newTotal = round2(othersTotal + d.amount);
    if (newTotal > booking.amount) {
      return NextResponse.json(
        {
          error: `Services total (₹${newTotal.toLocaleString("en-IN")}) would exceed the booking amount (₹${booking.amount.toLocaleString("en-IN")}).`,
        },
        { status: 422 },
      );
    }
  }

  const link =
    (d.kind ?? service.kind) === "HOTEL"
      ? await hotelLinkData(d, service.hotelConfirmation)
      : { data: {} };
  if ("error" in link) return NextResponse.json({ error: link.error }, { status: 422 });

  // Hotel dates changed here → the booking's itinerary stay follows.
  const itineraryOps =
    (d.kind ?? service.kind) === "HOTEL" && (d.checkIn !== undefined || d.checkOut !== undefined)
      ? await serviceDatesToItineraryOps(
          id,
          service,
          {
            checkIn: d.checkIn !== undefined ? d.checkIn : service.checkIn,
            checkOut: d.checkOut !== undefined ? d.checkOut : service.checkOut,
          },
          { id: userId, name: (guard.user.name ?? guard.user.email) as string },
        )
      : [];

  const [updated] = await prisma.$transaction([
    prisma.bookingService.update({
      where: { id: serviceId },
      data: {
        ...(d.kind !== undefined ? { kind: d.kind } : {}),
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.amount !== undefined ? { amount: d.amount } : {}),
        ...(d.location !== undefined ? { location: d.location } : {}),
        ...(d.nights !== undefined ? { nights: d.nights } : {}),
        ...(d.roomType !== undefined ? { roomType: d.roomType } : {}),
        ...(d.rooms !== undefined ? { rooms: d.rooms } : {}),
        ...(d.checkIn !== undefined ? { checkIn: d.checkIn } : {}),
        ...(d.checkOut !== undefined ? { checkOut: d.checkOut } : {}),
        ...(d.pickup !== undefined ? { pickup: d.pickup } : {}),
        ...(d.vehicles !== undefined ? { vehicles: d.vehicles } : {}),
        ...(d.dropoff !== undefined ? { dropoff: d.dropoff } : {}),
        ...(d.timing !== undefined ? { timing: d.timing } : {}),
        ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
        ...link.data,
      },
    }),
    ...itineraryOps,
  ]);
  await syncBookingCommission(prisma, id);
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await requirePermission("bookings", "edit");
  if (guard instanceof NextResponse) return guard;
  const role = guard.user.role as Role;
  const userId = guard.user.id as string;
  const { id, serviceId } = await params;

  const booking = await prisma.booking.findFirst({
    where: { id, ...(await bookingWhereForUser(role, userId)) },
    select: {
      id: true,
      servicesLocked: true,
      services: { select: { id: true, _count: { select: { hotelPayments: true } } } },
    },
  });
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.servicesLocked) {
    return NextResponse.json(
      { error: "Services are locked and cannot be changed." },
      { status: 423 },
    );
  }
  const target = booking.services.find((s) => s.id === serviceId);
  if (!target) {
    return NextResponse.json({ error: "Service not found" }, { status: 404 });
  }
  // Deleting the stay would delete the record of money paid to the hotel.
  if (target._count.hotelPayments > 0) {
    return NextResponse.json(
      { error: "This hotel has payments recorded — remove them on the hotel's page first." },
      { status: 409 },
    );
  }

  await prisma.bookingService.delete({ where: { id: serviceId } });
  await syncBookingCommission(prisma, id);
  return NextResponse.json({ ok: true });
}
