// Hotel photos shared with itineraries: a converted itinerary's hotel rows use
// the hotel's main photo, and a photo picked by hand on a hotel row becomes
// that hotel's main photo. Hotels are found by exact name first (same rule as
// bookings: matchHotelSupplierIds), then by a cautious loose match.
import { prisma } from "@/lib/prisma";
import { matchHotelSupplierIds } from "@/lib/bookings/hotelLink";

const key = (name: string) => name.trim().toLowerCase();

// "HOTEL The Pahalgam Dayz" → "pahalgamdayz", "Olympias Houseboat" → "olympias".
const loose = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(hotel|the|resorts?|group of houseboats|houseboats?|srinagar|pahalgam|gulmarg)\b/g, "")
    .replace(/[^a-z0-9]/g, "");

/** The one hotel a loosely written name means: the first hotel named in
 *  "A / B / Similar", by loose spelling, else the only hotel whose name
 *  contains it (6+ letters). Null when it isn't clear. */
function looseMatch(hotels: { id: string; k: string }[], name: string): string | null {
  const k = loose(name.split(/\s*\/\s*|\s+or\s+/i)[0]);
  if (!k) return null;
  const same = hotels.filter((r) => r.k === k);
  if (same.length === 1) return same[0].id;
  if (k.length < 6) return null;
  const containing = hotels.filter((r) => r.k.includes(k));
  return containing.length === 1 ? containing[0].id : null;
}

/**
 * Hotel name → its main photo ("" when the hotel isn't in the list or has
 * none). Exact name first (same rule as bookings); otherwise the first hotel
 * named in "A / B / Similar", by loose spelling, or the one hotel whose name
 * contains it ("Olympias Houseboat" → "Olympias Athena (Group of Houseboats)").
 */
export async function hotelMainImages(names: string[]): Promise<Map<string, string>> {
  const ids = await matchHotelSupplierIds(prisma, names);
  const withPhoto = await prisma.hotelSupplier.findMany({
    where: { coverImageUrl: { not: null } },
    select: { id: true, hotelName: true, coverImageUrl: true },
  });
  const coverById = new Map(withPhoto.map((r) => [r.id, r.coverImageUrl ?? ""]));
  const keyed = withPhoto.map((r) => ({ id: r.id, k: loose(r.hotelName) })).filter((r) => r.k.length >= 4);

  const fallback = (name: string): string => {
    const id = looseMatch(keyed, name);
    return id ? (coverById.get(id) ?? "") : "";
  };

  return new Map(
    names.map((n) => {
      const id = ids.get(key(n));
      // Exactly that hotel, even when it has no photo yet — never borrow a
      // similarly named hotel's photo for it.
      return [n, id ? (coverById.get(id) ?? "") : fallback(n)];
    }),
  );
}

export type SaveHotelPhotoResult =
  | { saved: true; kept: "room" | "room 2" | null }
  | { saved: false; reason: "not-in-hotel-list" | "already-saved" };

/**
 * A photo picked by hand for a hotel row becomes that hotel's MAIN photo in
 * Hotel Rates. The previous main photo moves into the first empty room slot
 * (so it isn't lost); if both room slots are full it is replaced.
 */
export async function saveHotelPhoto(hotelName: string, imageUrl: string): Promise<SaveHotelPhotoResult> {
  let id = (await matchHotelSupplierIds(prisma, [hotelName])).get(key(hotelName));
  if (!id) {
    const all = await prisma.hotelSupplier.findMany({ select: { id: true, hotelName: true } });
    id = looseMatch(all.map((r) => ({ id: r.id, k: loose(r.hotelName) })).filter((r) => r.k.length >= 4), hotelName) ?? undefined;
  }
  if (!id) return { saved: false, reason: "not-in-hotel-list" };
  const hotel = await prisma.hotelSupplier.findUniqueOrThrow({
    where: { id },
    select: { coverImageUrl: true, roomImageUrl: true, roomImage2Url: true },
  });
  if (hotel.coverImageUrl === imageUrl) return { saved: false, reason: "already-saved" };

  const old = hotel.coverImageUrl;
  const keepIn = !old ? null : !hotel.roomImageUrl ? "roomImageUrl" : !hotel.roomImage2Url ? "roomImage2Url" : null;
  // The new photo may already sit in a room slot — clear it there so it isn't shown twice.
  const clear = (["roomImageUrl", "roomImage2Url"] as const).filter((f) => hotel[f] === imageUrl);
  await prisma.hotelSupplier.update({
    where: { id },
    data: {
      coverImageUrl: imageUrl,
      ...Object.fromEntries(clear.map((f) => [f, null])),
      ...(keepIn && old ? { [keepIn]: old } : {}),
    },
  });
  return { saved: true, kept: keepIn === "roomImageUrl" ? "room" : keepIn === "roomImage2Url" ? "room 2" : null };
}
