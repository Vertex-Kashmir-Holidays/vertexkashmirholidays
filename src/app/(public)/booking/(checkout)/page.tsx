import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSiteSettings } from "@/lib/siteSettings";
import { authAllowingPending } from "@/lib/auth";
import { BookingForm } from "@/components/booking/BookingForm";
import { parseJson } from "@/lib/tours/content";

export const metadata: Metadata = {
  title: "Complete Your Booking",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ tour?: string; date?: string; travellers?: string }>;
}) {
  const { tour: tourSlug, date, travellers } = await searchParams;

  if (!tourSlug) redirect("/tours");

  const session = await authAllowingPending();

  const [tour, settings, customer] = await Promise.all([
    prisma.tour.findFirst({
      where: { slug: tourSlug, published: true },
      select: {
        id: true,
        title: true,
        slug: true,
        category: true,
        priceFrom: true,
        duration: true,
        minPersons: true,
        coverImage: true,
        rating: true,
        reviewCount: true,
        batches: true,
        formMode: true,
        hidePrice: true,
      },
    }),
    getSiteSettings(),
    // Prefill the form for a signed-in customer (their own details only).
    session?.user?.id
      ? prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true, phone: true },
        })
      : Promise.resolve(null),
  ]);

  if (!tour) redirect("/tours");
  // Inquiry-only tours can't be bought online — send the visitor back to the
  // tour page's enquiry form (create-order enforces this server-side too).
  // Price-on-request tours are enquiry-only too (whatever formMode says).
  if (tour.formMode === "INQUIRY_ONLY" || tour.hidePrice) redirect(`/tours/${tour.slug}`);

  // For logged-in customers, compute the earliest they can book based on their
  // last active booking's end date + 15 days gap.
  let earliestDateFromBooking: string | undefined;
  if (session?.user?.email) {
    const lastBooking = await prisma.booking.findFirst({
      where: {
        guestEmail: session.user.email.toLowerCase(),
        status: { in: ["CONFIRMED", "PAID"] },
        deletedAt: null,
      },
      orderBy: { travelDate: "desc" },
      select: { travelDate: true, tour: { select: { duration: true } } },
    });
    if (lastBooking) {
      const tripEnd = new Date(lastBooking.travelDate);
      tripEnd.setDate(tripEnd.getDate() + (lastBooking.tour?.duration ?? 1));
      tripEnd.setDate(tripEnd.getDate() + 15);
      earliestDateFromBooking = tripEnd.toISOString().split("T")[0];
    }
  }

  const initialDate = date ?? "";
  const initialTravellers = parseInt(travellers ?? "1", 10) || tour.minPersons;
  const whatsappNumber = (settings?.whatsapp ?? settings?.sitePhone ?? "919419000000").replace(
    /\D/g,
    "",
  );

  // Real, admin-entered scarcity carried over from the tour page — only shown
  // when it genuinely applies to the date this visitor picked (or the nearest
  // upcoming departure if they haven't picked one yet).
  const batches = parseJson<{ date: string; seats: number; price: string; status: string }[]>(
    tour.batches,
    [],
  );
  const today = new Date().toISOString().split("T")[0];
  const departure =
    (initialDate ? batches.find((b) => b.date === initialDate) : undefined) ??
    batches.filter((b) => b.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ??
    null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Header strip ─────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-muted pt-20 pb-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav aria-label="breadcrumb" className="mb-4">
            <ol className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <li>
                <Link href="/" className="hover:text-foreground transition-colors">
                  Home
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3 h-3" />
              </li>
              <li>
                <Link href="/tours" className="hover:text-foreground transition-colors">
                  Tours
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3 h-3" />
              </li>
              <li>
                <Link
                  href={`/tours/${tour.slug}`}
                  className="hover:text-foreground transition-colors truncate max-w-[160px] inline-block"
                >
                  {tour.title}
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3 h-3" />
              </li>
              <li className="text-foreground font-medium">Booking</li>
            </ol>
          </nav>

          <h1 className="font-display font-extrabold text-foreground text-3xl sm:text-4xl">
            Complete Your Booking
          </h1>
          <p className="text-muted-foreground text-sm mt-2">
            Secure checkout · Takes less than 2 minutes
          </p>
        </div>
      </div>

      {/* ── Form ─────────────────────────────────────────────────────────── */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <BookingForm
          tourId={tour.id}
          tourSlug={tour.slug}
          tourTitle={tour.title}
          tourCategory={tour.category}
          priceFrom={tour.priceFrom}
          duration={tour.duration}
          coverImage={tour.coverImage}
          minPersons={tour.minPersons}
          rating={tour.rating}
          reviewCount={tour.reviewCount}
          departureStatus={departure?.status ?? null}
          departureSeats={departure?.seats ?? null}
          initialDate={initialDate}
          initialTravellers={initialTravellers}
          earliestDateFromBooking={earliestDateFromBooking}
          whatsappNumber={whatsappNumber}
          defaultName={customer?.name ?? ""}
          defaultEmail={customer?.email ?? ""}
          defaultPhone={customer?.phone ?? ""}
        />
      </div>
    </div>
  );
}
