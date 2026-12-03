import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPublicHotels } from "@/lib/hotelSuppliers/stats";
import { getMinMapRate, hotelDataSchema } from "@/lib/hotelSuppliers/schema";
import { AgentHotelsClient, type AgentHotel } from "@/components/account/AgentHotelsClient";

export const metadata: Metadata = { title: "Hotel Partners" };
export const dynamic = "force-dynamic";

/**
 * Hotels B2B agents can browse and suggest on a request — the same
 * showOnWebsite list as the Trip Planner carousel: name, location, photos,
 * rating and Google link. Never rates or contacts — prices are only used here,
 * server-side, to order the list low → high (no-price hotels last); they are
 * not sent to the browser. Agents only; noindex via the account layout.
 */
export default async function AccountHotelsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.agencyStatus === null) redirect("/account");

  const publicHotels = await getPublicHotels();
  const rateRows = await prisma.hotelSupplier.findMany({
    where: { id: { in: publicHotels.map((h) => h.id) } },
    select: { id: true, data: true },
  });
  const price = new Map(
    rateRows.map((r) => {
      const parsed = hotelDataSchema.safeParse(r.data);
      return [r.id, parsed.success ? getMinMapRate(parsed.data.rate) : null] as const;
    }),
  );
  const byPrice = [...publicHotels].sort((a, b) => {
    const pa = price.get(a.id) ?? null;
    const pb = price.get(b.id) ?? null;
    if (pa == null && pb == null) return 0;
    if (pa == null) return 1;
    if (pb == null) return -1;
    return pa - pb;
  });

  const hotels: AgentHotel[] = byPrice.map((h) => ({
    id: h.id,
    hotelName: h.hotelName,
    location: h.location,
    images: [h.coverImageUrl, h.roomImageUrl, h.roomImage2Url].filter((u): u is string => !!u),
    rating: h.rating,
    googleUrl: h.googleProfileUrl,
  }));

  return (
    <div className="space-y-5">
      <h1 className="font-display text-xl font-bold text-foreground sm:text-2xl">Hotel Partners</h1>
      <AgentHotelsClient hotels={hotels} canRequest={session.user.agencyStatus === "ACTIVE"} />
    </div>
  );
}
