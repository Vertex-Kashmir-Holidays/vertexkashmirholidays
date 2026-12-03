// One-off helper: link rate-card hotels to their Hotel Partners record
// (hotel.supplierId) by name, so B2B agents see the photo, rating and Google
// link on /account/package-rates. Only fills hotels that aren't linked yet and
// only when exactly one Hotel Partners record matches — everything else is
// listed so it can be linked by hand in the rate card editor ("Hotel Partners
// link" column). Saves through saveRateCardData (revision + version bump).
//
// Run: DATABASE_URL=<target> npx tsx scripts/rate-cards-link-hotels.ts [--dry-run]
import { PrismaClient } from "@prisma/client";
import { parseRateCardData, saveRateCardData } from "../src/lib/rateCards/server";

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");

// "HOTEL The Pahalgam Dayz" → "pahalgamdayz"; "Apple Tree Resorts" → "appletree".
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(hotel|the|resorts?|group of houseboats|houseboats?|srinagar|pahalgam|gulmarg)\b/g, "")
    .replace(/[^a-z0-9]/g, "");

async function main() {
  const admin = await prisma.user.findFirst({ where: { role: "SUPERADMIN" }, select: { id: true } });
  if (!admin) throw new Error("No SUPERADMIN user to attribute the revision to.");
  const suppliers = await prisma.hotelSupplier.findMany({ select: { id: true, hotelName: true, destination: true } });
  const keyed = suppliers.map((s) => ({ ...s, key: norm(s.hotelName) })).filter((s) => s.key.length > 0);

  const cards = await prisma.rateCard.findMany({ select: { id: true, name: true, version: true, data: true } });
  for (const card of cards) {
    const data = parseRateCardData(card.data);
    if (!data) {
      console.log(`✗ ${card.name}: data does not parse — skipped.`);
      continue;
    }
    const unmatched = new Set<string>();
    let linked = 0;
    const tiers = data.tiers.map((t) => ({
      ...t,
      hotels: t.hotels.map((h) => {
        if (h.supplierId) return h;
        const k = norm(h.name);
        // Same place only (rate-card "Dal Lake" = Hotel Partners "Houseboats"),
        // and partial matches only for names long enough not to hit by chance
        // ("as" would be inside half the list).
        const place = h.location.toLowerCase() === "dal lake" ? "houseboat" : h.location.toLowerCase();
        const partial = (a: string, b: string) => Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a));
        const hits = k
          ? keyed.filter((s) => s.destination.toLowerCase().includes(place) && (s.key === k || partial(s.key, k)))
          : [];
        const exact = hits.filter((s) => s.key === k);
        const pick = exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null;
        if (!pick) {
          unmatched.add(`${h.location} / ${h.name}${hits.length > 1 ? ` (${hits.length} possible)` : ""}`);
          return h;
        }
        linked++;
        return { ...h, supplierId: pick.id };
      }),
    }));
    console.log(`${card.name}: ${linked} hotel row(s) linked.`);
    if (unmatched.size) console.log(`   not linked — link by hand:\n   - ${[...unmatched].join("\n   - ")}`);
    if (linked === 0 || DRY_RUN) continue;
    await prisma.$transaction((tx) =>
      saveRateCardData(tx, {
        id: card.id,
        expectedVersion: card.version,
        data: { ...data, tiers },
        changeNote: `Linked ${linked} hotel row(s) to Hotel Partners by name.`,
        userId: admin.id,
      }),
    );
    console.log(`   ✓ saved as v${card.version + 1}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
