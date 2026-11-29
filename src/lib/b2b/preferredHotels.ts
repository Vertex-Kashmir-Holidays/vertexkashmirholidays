// Hotels a B2B agent suggests on a request (Lead.preferredHotelIds). Agents
// only ever see showOnWebsite hotels (/account/hotels), so only those ids are
// accepted — anything else posted is silently dropped.
import { prisma } from "@/lib/prisma";
import { MAX_PREFERRED_HOTELS } from "@/lib/b2b/requestSchema";

/** Keep only ids of showOnWebsite hotels, in the order given. `undefined` stays undefined (= leave unchanged). */
export async function sanitizePreferredHotelIds(ids: string[] | undefined): Promise<string[] | undefined> {
  if (ids === undefined) return undefined;
  const unique = [...new Set(ids)].slice(0, MAX_PREFERRED_HOTELS);
  if (unique.length === 0) return [];
  const rows = await prisma.hotelSupplier.findMany({
    where: { id: { in: unique }, showOnWebsite: true },
    select: { id: true },
  });
  const ok = new Set(rows.map((r) => r.id));
  return unique.filter((id) => ok.has(id));
}

/** Name + location of the suggested hotels, for request detail pages. */
export async function getPreferredHotels(ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await prisma.hotelSupplier.findMany({
    where: { id: { in: ids } },
    select: { id: true, hotelName: true, destination: true, coverImageUrl: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r
      ? [{ id: r.id, hotelName: r.hotelName, location: r.destination, imageUrl: r.coverImageUrl }]
      : [];
  });
}
