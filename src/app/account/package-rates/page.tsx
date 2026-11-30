import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BedDouble, Download, ExternalLink, Info, MapPin, Star } from "lucide-react";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { formatInr } from "@/lib/rateCards/schema";
import { B2B_PICKUP_NOTE, getB2bRateCard, type B2bRateHotel } from "@/lib/rateCards/b2b";
import { FIVE_STAR, HOTELS_NOTE } from "@/lib/rateCards/packageContent";
import { PackageRateTiers } from "@/components/account/PackageRateTiers";

export const metadata: Metadata = { title: "Package Rates" };
export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "base", label: "Base package" },
  { key: "withActivities", label: "+ Activities" },
  { key: "withUnionCab", label: "+ Activities & Union Cab" },
] as const;

const fmtDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00.000Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * Read-only B2B package rates for active agents — the rate card an admin has
 * switched on (Manage rate cards → B2B agents), only while it is ACTIVE and in
 * date (src/lib/rateCards/b2b.ts). B2B package totals and hotel names only.
 */
export default async function PackageRatesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.agencyStatus !== "ACTIVE") redirect("/account");

  const card = await getB2bRateCard();
  if (!card) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl font-bold text-foreground sm:text-2xl">Package Rates</h1>
        <p className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Package rates are being updated. Please check back soon, or send us a request and we&apos;ll quote you.
        </p>
      </div>
    );
  }

  const { nights, days, pax } = card.basis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-foreground sm:text-2xl">Package Rates</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {card.name} · valid till <span className="font-semibold text-foreground">{fmtDate(card.endDate)}</span>
          </p>
        </div>
        {/* A file download, not a page — a plain link (Link would prefetch it). */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/api/account/package-rates/pdf"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted max-sm:w-full max-sm:justify-center"
        >
          <Download className="h-3.5 w-3.5" /> Download PDF
        </a>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 text-[13px] leading-relaxed text-muted-foreground">
        <p className="flex items-start gap-2 text-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            B2B price for the whole package — {nights} Nights / {days} Days for {pax} adults sharing one room, breakfast
            &amp; dinner (MAP), private {card.vehicle} for {days} days. GST included. Not per person.
          </span>
        </p>
        <ul className="mt-2 space-y-1 pl-6">
          {card.activitiesIncluded.length > 0 && (
            <li>
              <span className="font-semibold text-foreground">+ Activities:</span> {card.activitiesIncluded.join(", ")}
            </li>
          )}
          {card.unionCabIncluded.length > 0 && (
            <li>
              <span className="font-semibold text-foreground">+ Union Cab:</span> {card.unionCabIncluded.join(", ")}
            </li>
          )}
          <li>{B2B_PICKUP_NOTE}</li>
          <li>
            Larger groups, extra beds, a bigger vehicle, more nights or a custom route —{" "}
            <Link href="/account/requests" className="font-semibold text-primary hover:underline">
              send us a request
            </Link>{" "}
            and we&apos;ll quote within 24 hours. Rates are subject to hotel availability.
          </li>
          <li>{HOTELS_NOTE}</li>
        </ul>
      </div>

      <div className="space-y-4">
        <PackageRateTiers
          items={card.tiers.map((tier) => {
            const locations = [...new Set(tier.hotels.map((h) => h.location))];
            return {
              key: tier.key,
              label: tier.label,
              route: tier.stay.map((s) => `${s.nights}N ${s.location}`).join(" · "),
              basePrice: formatInr(tier.prices.base),
              body: (
                <>
                  <div
                    className={cn(
                      "grid grid-cols-3 divide-x divide-border border-border",
                      tier.extraNight ? "border-b" : "border-b-2",
                    )}
                  >
                    {COLUMNS.map((c) => (
                      <div key={c.key} className="px-3 py-3 text-center">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {c.label}
                        </p>
                        <p className="mt-1 font-display text-base font-bold tabular-nums text-foreground sm:text-lg">
                          {formatInr(tier.prices[c.key])}
                        </p>
                      </div>
                    ))}
                  </div>

                  {tier.extraNight && (
                    <p className="border-b-2 border-border px-4 py-2 text-[12px] text-muted-foreground">
                      <span className="font-semibold text-foreground">More or fewer nights:</span> +
                      {formatInr(tier.extraNight.price)} per extra night ({tier.extraNight.location}, incl. hotel &amp;
                      cab) · −{formatInr(tier.extraNight.price)} per night less
                    </p>
                  )}

                  {/* Thick rule between places (Srinagar / Pahalgam / Dal Lake …). */}
                  <div className="divide-y-2 divide-border px-4">
                    {locations.map((loc) => (
                      <div key={loc} className="py-4">
                        <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5" /> {loc}
                          <span className="font-medium normal-case tracking-normal">— any one of</span>
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                          {tier.hotels
                            .filter((h) => h.location === loc)
                            .map((h, i) => (
                              <HotelTile key={`${h.name}-${i}`} hotel={h} />
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ),
            };
          })}
        />

        <section className="rounded-2xl border border-dashed border-border bg-card p-4">
          <h2 className="font-display text-lg font-bold text-foreground">{FIVE_STAR.title}</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{FIVE_STAR.body}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
            {FIVE_STAR.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <Link
            href="/account/requests"
            className="mt-3 inline-flex rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            Send a 5 Star request
          </Link>
        </section>
      </div>
    </div>
  );
}

/** Photo + name (Google link) + rating. The photo can't be dragged or
 *  right-click saved (overlay on top, no pointer events on the image). */
function HotelTile({ hotel }: { hotel: B2bRateHotel }) {
  const body = (
    <>
      <div className="relative aspect-[4/3] w-full select-none overflow-hidden bg-muted">
        {hotel.imageUrl ? (
          <>
            <Image
              src={hotel.imageUrl}
              alt={hotel.name}
              fill
              draggable={false}
              sizes="(min-width: 1280px) 15vw, (min-width: 640px) 22vw, 45vw"
              className="pointer-events-none object-cover"
            />
            <div className="absolute inset-0 [-webkit-touch-callout:none]" aria-hidden />
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground/50">
            <BedDouble className="h-8 w-8" />
          </div>
        )}
      </div>
      <div className="p-2">
        <p className="flex items-start gap-1 text-[13px] font-semibold leading-snug text-foreground">
          <span className="min-w-0 flex-1">{hotel.name}</span>
          {hotel.googleUrl && <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />}
        </p>
        {hotel.rating && (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {hotel.rating}
          </p>
        )}
      </div>
    </>
  );
  const cls = "block overflow-hidden rounded-xl border border-border bg-background transition";
  return hotel.googleUrl ? (
    <a href={hotel.googleUrl} target="_blank" rel="noopener noreferrer" className={cn(cls, "hover:border-primary/50")}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
