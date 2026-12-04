import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reviewableBookingWhere } from "@/lib/reviews";
import { AccountReviews } from "@/components/account/AccountReviews";

export const metadata: Metadata = { title: "My Reviews" };
export const dynamic = "force-dynamic";

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

// "Premium Kashmir Tour Package · 12 Nov 2026", or "Kashmir trip · …" for a
// custom (non-package) trip.
const tripLabel = (b: { travelDate: Date; tour: { title: string } | null }) =>
  `${b.tour?.title ?? "Kashmir trip"} · ${fmtDate(b.travelDate)}`;

type PageProps = { searchParams: Promise<{ booking?: string }> };

export default async function AccountReviewsPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  const userId = session.user.id;
  const { booking: requestedBookingId } = await searchParams;

  const [reviews, bookings] = await Promise.all([
    prisma.review.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        rating: true,
        body: true,
        approved: true,
        createdAt: true,
        tour: { select: { title: true } },
        booking: { select: { travelDate: true, tour: { select: { title: true } } } },
      },
    }),
    // Finished trips (package or custom) that don't have a review yet.
    prisma.booking.findMany({
      where: reviewableBookingWhere(userId, session.user.email),
      orderBy: { travelDate: "desc" },
      select: { id: true, travelDate: true, tour: { select: { title: true } } },
    }),
  ]);

  const reviewableTrips = bookings.map((b) => ({ id: b.id, label: tripLabel(b) }));

  return (
    <AccountReviews
      reviews={reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        body: r.body,
        approved: r.approved,
        createdAt: r.createdAt.toISOString(),
        tripTitle: r.booking ? tripLabel(r.booking) : (r.tour?.title ?? "Kashmir trip"),
        verified: !!r.booking,
      }))}
      reviewableTrips={reviewableTrips}
      // Opened from the "How was Kashmir?" email: start the form on that trip.
      initialBookingId={
        reviewableTrips.some((t) => t.id === requestedBookingId) ? requestedBookingId : undefined
      }
    />
  );
}
