import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { reviewableBookingWhere } from "@/lib/reviews";
import { z } from "zod";

// Customer self-service review creation — a "Verified trip" review. Scoped to
// the authenticated user: the review is written for one of their own finished
// direct bookings (package or custom trip; see reviewableBookingWhere), once
// per booking (Review.bookingId is unique). New reviews wait for admin approval.
const schema = z.object({
  bookingId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().min(10, "Review must be at least 10 characters").max(2000),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to write a review." }, { status: 401 });
  }
  const userId = session.user.id;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 });
  }
  const { bookingId, rating, body } = parsed.data;

  const booking = await prisma.booking.findFirst({
    where: { AND: [{ id: bookingId }, reviewableBookingWhere(userId, session.user.email)] },
    select: { id: true, tour: { select: { id: true, published: true } } },
  });
  if (!booking) {
    return NextResponse.json(
      { error: "You can review a trip once it has finished, and only once." },
      { status: 403 },
    );
  }

  // Display name from the account, falling back to the email local part.
  const name = session.user.name?.trim() || session.user.email?.split("@")[0] || "Traveller";

  try {
    const review = await prisma.review.create({
      data: {
        bookingId: booking.id,
        // Package-tour trips also count towards that tour's rating once approved.
        tourId: booking.tour?.published ? booking.tour.id : null,
        userId,
        name,
        rating,
        body,
        approved: false,
      },
    });
    return NextResponse.json(
      { ...review, message: "Thank you! Your review will appear once our team has checked it." },
      { status: 201 },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("P2002") || msg.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "You have already reviewed this trip. Edit your existing review instead." },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Could not submit review." }, { status: 500 });
  }
}
