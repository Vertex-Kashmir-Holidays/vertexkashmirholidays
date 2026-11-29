import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getPublicHotels } from "@/lib/hotelSuppliers/stats";
import { AgentHotelsClient, type AgentHotel } from "@/components/account/AgentHotelsClient";

export const metadata: Metadata = { title: "Hotels" };
export const dynamic = "force-dynamic";

/**
 * Hotels B2B agents can browse and suggest on a request — the same
 * showOnWebsite list as the Trip Planner carousel, reduced to name, location
 * and photos (never rates, contacts or rating). Agents only; noindex via the
 * account layout.
 */
export default async function AccountHotelsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.agencyStatus === null) redirect("/account");

  const hotels: AgentHotel[] = (await getPublicHotels()).map((h) => ({
    id: h.id,
    hotelName: h.hotelName,
    location: h.location,
    images: [h.coverImageUrl, h.roomImageUrl, h.roomImage2Url].filter((u): u is string => !!u),
  }));

  return (
    <div className="space-y-5">
      <h1 className="font-display text-xl font-bold text-foreground sm:text-2xl">Hotels</h1>
      <AgentHotelsClient hotels={hotels} canRequest={session.user.agencyStatus === "ACTIVE"} />
    </div>
  );
}
