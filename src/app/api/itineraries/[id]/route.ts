import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { itineraryDataSchema } from "@/types/itinerary";
import { resolveItineraryAccess } from "@/lib/itinerary/access";
import { itineraryTitleExists, uniqueItineraryTitle } from "@/lib/itinerary/list";
import { buildDocumentTitle, duplicateTitleMessage } from "@/lib/itinerary/documentTitle";
import { convertedBookingAmountUpdate, parseProposedAmount } from "@/lib/bookings/syncBookingAmount";
import { hotelShiftOps, itineraryHotelDateOps, tripSyncOps } from "@/lib/bookings/syncBookingDates";
import { parseTravelDates } from "@/lib/itinerary/leadFactsSync";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Itinerary + the minimal lead fields needed to resolve access.
const ACCESS_SELECT = {
  ownerId: true,
  leadId: true,
  bookingId: true,
  locked: true,
  title: true,
  data: true,
  lead: { select: { assignedToId: true, locked: true, status: true, b2bAgentId: true } },
  booking: {
    select: {
      id: true,
      servicesLocked: true,
      travelDate: true,
      travelEndDate: true,
      services: { where: { kind: "HOTEL" }, select: { id: true, checkIn: true, checkOut: true } },
    },
  },
} as const;

export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await requirePermission("itinerary", "view");
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const record = await prisma.itinerary.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true, email: true } },
      lead: {
        select: { id: true, assignedToId: true, locked: true, status: true, b2bAgentId: true },
      },
      booking: { select: { servicesLocked: true } },
    },
  });
  // B2B itineraries are managed exclusively via /api/admin/b2b-itineraries —
  // this route's resolveItineraryAccess() has no B2B concept, so a B2B row
  // must never reach it (an admin's view-any-lead bypass would otherwise let
  // one through).
  if (!record || record.lead?.b2bAgentId != null) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const access = resolveItineraryAccess(record, { id: guard.user.id, role: guard.user.role });
  if (!access.canView) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  return NextResponse.json({
    id: record.id,
    title: record.title,
    status: record.status,
    ownerId: record.ownerId,
    ownerName: record.owner?.name ?? null,
    leadId: record.leadId,
    bookingId: record.bookingId,
    locked: access.locked,
    canEdit: access.canEdit,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    data: record.data,
  });
}

// The title is generated from `data` (see documentTitle.ts), not accepted from the client.
const patchSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "CONFIRMED"]).optional(),
  data: itineraryDataSchema.optional(),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await requirePermission("itinerary", "edit");
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const existing = await prisma.itinerary.findUnique({ where: { id }, select: ACCESS_SELECT });
  // B2B itineraries are managed exclusively via /api/admin/b2b-itineraries.
  if (!existing || existing.lead?.b2bAgentId != null) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const access = resolveItineraryAccess(existing, { id: guard.user.id, role: guard.user.role });
  if (!access.canView) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!access.canEdit) {
    return NextResponse.json(
      {
        error: access.locked
          ? "This itinerary is locked because the lead is converted and can no longer be edited."
          : "Forbidden",
      },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 422 },
    );
  }

  const editedByName = (guard.user.name ?? guard.user.email) as string;

  // Every itinerary is titled from its content (see documentTitle.ts) and names
  // are unique, drafts and sent alike. A standalone one whose regenerated name
  // is taken — e.g. a copy saved without changing the customer name/phone — is
  // refused; a lead/booking-linked one gets a " (2)" suffix instead, since its
  // link already identifies it and CRM saves must not fail on a name.
  const isLinked = !!existing.leadId || !!existing.bookingId;
  let title: string | undefined;
  if (parsed.data.data !== undefined) {
    if (isLinked) {
      title = await uniqueItineraryTitle(parsed.data.data, id);
    } else {
      title = buildDocumentTitle(parsed.data.data);
      if (await itineraryTitleExists(title, id)) {
        return NextResponse.json({ error: duplicateTitleMessage(title) }, { status: 409 });
      }
    }
  }

  const ops: Prisma.PrismaPromise<unknown>[] = [
    prisma.itinerary.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.data !== undefined ? { data: parsed.data.data } : {}),
        lastEditedById: guard.user.id,
      },
      select: { id: true, updatedAt: true },
    }),
  ];

  // Snapshot a history row (version history) whenever content changes for a
  // lead- OR booking-linked itinerary.
  if ((existing.leadId || existing.bookingId) && parsed.data.data !== undefined) {
    ops.push(
      prisma.itineraryHistory.create({
        data: {
          itineraryId: id,
          title: title ?? existing.title,
          data: parsed.data.data,
          editedById: guard.user.id,
          editedByName,
        },
      }),
    );

    // Lead-only: sync the proposed package cost into the lead's negotiated amount
    // (tentative until conversion). Only while the lead is unlocked; the Convert
    // modal then prefills its Booking Amount from this. No-op if no positive number.
    // A converted lead is only unlocked while an admin corrects its booking —
    // then the booking amount follows the new price too.
    if (existing.leadId && !existing.lead?.locked) {
      // Travel dates on the cover flow on to the lead (and its unlocked booking).
      const dates = parseTravelDates(parsed.data.data.travelDates);
      if (dates) ops.push(...(await tripSyncOps(existing.leadId, dates)));

      const proposed = parseProposedAmount(parsed.data.data.totalCost);
      if (proposed != null) {
        ops.push(
          prisma.lead.update({
            where: { id: existing.leadId },
            data: { negotiatedAmount: proposed },
          }),
        );
        if (existing.lead?.status === "CONVERTED") {
          const sync = await convertedBookingAmountUpdate(existing.leadId, proposed);
          if (sync.error) return NextResponse.json({ error: sync.error }, { status: 422 });
          if (sync.op) ops.push(sync.op);
        }
      }
    }
    // Direct (website) booking's itinerary: its booking follows the cover dates
    // while services are unlocked.
    const b = existing.booking;
    const bookingDates = b && !b.servicesLocked ? parseTravelDates(parsed.data.data.travelDates) : null;
    if (
      b &&
      bookingDates &&
      (b.travelDate.getTime() !== bookingDates.start.getTime() ||
        (b.travelEndDate?.getTime() ?? null) !== (bookingDates.end?.getTime() ?? null))
    ) {
      ops.push(
        prisma.booking.update({
          where: { id: b.id },
          data: { travelDate: bookingDates.start, travelEndDate: bookingDates.end },
        }),
        ...hotelShiftOps(b.services, b.travelDate, bookingDates.start),
      );
    }

    // Hotel stay dates edited in the itinerary → its booking's hotel services
    // (after the shift above, so the exact dates win).
    ops.push(
      ...(await itineraryHotelDateOps(
        { leadId: existing.leadId, bookingId: existing.bookingId },
        existing.data,
        parsed.data.data,
      )),
    );
  }

  const [updated] = await prisma.$transaction(ops);
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await requirePermission("itinerary", "delete");
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const existing = await prisma.itinerary.findUnique({ where: { id }, select: ACCESS_SELECT });
  // B2B itineraries are managed exclusively via /api/admin/b2b-itineraries.
  if (!existing || existing.lead?.b2bAgentId != null) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const access = resolveItineraryAccess(existing, { id: guard.user.id, role: guard.user.role });
  if (!access.canView) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Linked itineraries (to a lead or a direct booking) are the record that
  // customer/lead relies on — never deletable, regardless of lock state.
  if (existing.leadId || existing.bookingId) {
    return NextResponse.json(
      { error: "This itinerary is linked to a lead/booking and can't be deleted." },
      { status: 422 },
    );
  }

  await prisma.itinerary.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
