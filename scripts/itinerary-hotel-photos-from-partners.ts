// One-off (2026-11-30): point every itinerary hotel row at its Hotel Partners
// main photo (HotelSupplier.coverImageUrl) instead of a Gallery upload, so the
// hotel photos in the Gallery (duplicates / junk) can be deleted without
// breaking itineraries. Both the staff copy (data) and the client copy
// (publishedData) are updated. A row is changed only when its hotel name
// matches exactly one Hotel Partners hotel that has a photo; everything else
// is listed so it can be fixed by hand.
//
// Run: DATABASE_URL=<target> npx tsx scripts/itinerary-hotel-photos-from-partners.ts [--apply]
import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

// "Hotel The Pahalgam Dayz" → "pahalgamdayz" — same idea as the rate-card linker.
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(hotel|the|resorts?|group of houseboats|houseboats?|srinagar|pahalgam|gulmarg)\b/g, "")
    .replace(/[^a-z0-9]/g, "");

type HotelRow = { hotelDetails?: string; image?: string };
type Doc = { hotels?: HotelRow[] } & Record<string, unknown>;

async function main() {
  const suppliers = await prisma.hotelSupplier.findMany({
    where: { coverImageUrl: { not: null } },
    select: { hotelName: true, coverImageUrl: true },
  });
  const exact = new Map<string, string[]>();
  const loose = new Map<string, string[]>();
  for (const s of suppliers) {
    const e = s.hotelName.trim().toLowerCase();
    exact.set(e, [...(exact.get(e) ?? []), s.coverImageUrl!]);
    const n = norm(s.hotelName);
    if (n.length >= 4) loose.set(n, [...(loose.get(n) ?? []), s.coverImageUrl!]);
  }
  const photoFor = (rowName: string): string | null => {
    // "The Idyll / Royale Comfort / Similar" → the first hotel named is the stay.
    const name = rowName.split(/\s*\/\s*|\s+or\s+/i)[0].trim();
    const e = exact.get(name.toLowerCase());
    if (e?.length === 1) return e[0];
    const k = norm(name);
    const l = loose.get(k);
    if (l?.length === 1) return l[0];
    // "Olympias Houseboat" → "Olympias Athena (Group of Houseboats)": exactly one
    // Hotel Partners name containing this one (6+ letters, never the reverse,
    // so a short partner name can't swallow a different hotel).
    if (k.length < 6) return null;
    const partial = [...loose.entries()].filter(([key]) => key.includes(k)).flatMap(([, v]) => v);
    return partial.length === 1 ? partial[0] : null;
  };

  const itineraries = await prisma.itinerary.findMany({ select: { id: true, title: true, data: true, publishedData: true } });
  let rowsChanged = 0;
  let itinerariesChanged = 0;
  const unmatched = new Map<string, number>();

  const fix = (doc: unknown): { doc: Doc; changed: number } | null => {
    if (!doc || typeof doc !== "object" || !Array.isArray((doc as Doc).hotels)) return null;
    let changed = 0;
    const hotels = (doc as Doc).hotels!.map((h) => {
      const name = (h.hotelDetails ?? "").trim();
      if (!name) return h;
      const photo = photoFor(name);
      if (!photo) {
        if (h.image && !h.image.startsWith("/itinerary/")) unmatched.set(name, (unmatched.get(name) ?? 0) + 1);
        return h;
      }
      if (h.image === photo) return h;
      changed++;
      return { ...h, image: photo };
    });
    return { doc: { ...(doc as Doc), hotels }, changed };
  };

  for (const it of itineraries) {
    const d = fix(it.data);
    const p = fix(it.publishedData);
    const n = (d?.changed ?? 0) + (p?.changed ?? 0);
    if (n === 0) continue;
    rowsChanged += n;
    itinerariesChanged++;
    console.log(`${APPLY ? "✓" : "·"} ${it.title} — ${n} hotel photo(s)`);
    if (APPLY) {
      await prisma.itinerary.update({
        where: { id: it.id },
        data: {
          ...(d?.changed ? { data: d.doc as Prisma.InputJsonValue } : {}),
          ...(p?.changed ? { publishedData: p.doc as Prisma.InputJsonValue } : {}),
        },
      });
    }
  }
  console.log(`\n${APPLY ? "Updated" : "Would update"} ${rowsChanged} hotel row(s) in ${itinerariesChanged} itinerary(ies).`);
  if (unmatched.size) {
    console.log("Hotel rows still on a Gallery photo (no unique Hotel Partners photo):");
    for (const [name, n] of unmatched) console.log(`  - ${name} (${n})`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
