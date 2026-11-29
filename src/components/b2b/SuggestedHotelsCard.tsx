import Image from "next/image";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { imgSrc } from "@/lib/placeholder";
import type { getPreferredHotels } from "@/lib/b2b/preferredHotels";

type SuggestedHotel = Awaited<ReturnType<typeof getPreferredHotels>>[number];

/** Hotels the agent suggested on a B2B request — agent + CRM request pages. */
export function SuggestedHotelsCard({
  hotels,
  linkToHotel = false,
}: {
  hotels: SuggestedHotel[];
  /** CRM: names link to the hotel's Hotel Rates page. */
  linkToHotel?: boolean;
}) {
  if (hotels.length === 0) return null;
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:col-span-2 lg:col-span-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Suggested Hotels</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {hotels.map((h) => (
          <div key={h.id} className="overflow-hidden rounded-xl border border-border">
            <div
              className="relative h-24 select-none bg-muted [-webkit-touch-callout:none]"
            >
              <Image
                src={imgSrc(h.imageUrl)}
                alt="Hotel photo"
                fill
                draggable={false}
                sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                className="pointer-events-none object-cover"
              />
            </div>
            <div className="p-2.5">
              {linkToHotel ? (
                <Link
                  href={`/admin/hotel-suppliers/${h.id}`}
                  className="line-clamp-2 text-sm font-semibold leading-snug text-foreground hover:text-primary hover:underline"
                >
                  {h.hotelName}
                </Link>
              ) : (
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">{h.hotelName}</p>
              )}
              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 shrink-0" />
                {h.location}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
