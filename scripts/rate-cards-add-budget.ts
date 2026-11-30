// One-off (2026-11-29): add the "Budget" tier — the package the ads advertise
// (MAP, Sedan, no activities / union cab). Customer Base is fixed at ₹28,000
// for 2 (₹27,000 + 5% GST = ₹28,350, ₹350 waived) and B2B Base at ₹26,500 (₹1,500 under customer) so
// agents always pay less than the ad; "With activities" / "With union cab" add
// their cost + GST on top. Idempotent: a card that already has the tier only
// gets its fixed prices brought to BASE_PRICE. Saves through saveRateCardData
// (revision + version bump).
//
// Run: DATABASE_URL=<target> npx tsx scripts/rate-cards-add-budget.ts
import { PrismaClient } from "@prisma/client";
import { withCalculatedPrices, type RateCardHotel, type RateCardTier } from "../src/lib/rateCards/schema";
import { parseRateCardData, saveRateCardData } from "../src/lib/rateCards/server";

const prisma = new PrismaClient();
const BASE_PRICE = { b2b: 26500, customer: 28000 };

const HOTELS: [string, string, number][] = [
  ["Srinagar", "Olive Grove Inn", 2000],
  ["Srinagar", "Star of Kashmir", 2000],
  ["Srinagar", "Star Residency", 2000],
  ["Pahalgam", "Blue Whale Resort", 2200],
  ["Dal Lake", "Olympias", 2500],
];

async function main() {
  const admin = await prisma.user.findFirst({ where: { role: "SUPERADMIN" }, select: { id: true } });
  if (!admin) throw new Error("No SUPERADMIN user to attribute the revision to.");
  const cards = await prisma.rateCard.findMany({ select: { id: true, name: true, version: true, data: true } });
  for (const card of cards) {
    const data = parseRateCardData(card.data);
    if (!data) {
      console.log(`✗ ${card.name}: data does not parse — skipped.`);
      continue;
    }
    const existing = data.tiers.find((t) => t.key === "budget");
    if (existing) {
      if (existing.basePrice.b2b === BASE_PRICE.b2b && existing.basePrice.customer === BASE_PRICE.customer) {
        console.log(`= ${card.name}: Budget tier already up to date.`);
        continue;
      }
      const next = withCalculatedPrices({
        ...data,
        tiers: data.tiers.map((t) => (t.key === "budget" ? { ...t, basePrice: { ...BASE_PRICE } } : t)),
      });
      await prisma.$transaction((tx) =>
        saveRateCardData(tx, {
          id: card.id,
          expectedVersion: card.version,
          data: next,
          changeNote: "Budget tier: customer ₹28,000 (₹27,000 + 5% GST, ₹350 waived) / B2B ₹26,500 for 2.",
          userId: admin.id,
        }),
      );
      const b = next.tiers.find((t) => t.key === "budget")!;
      console.log(`✓ ${card.name}: v${card.version + 1} — b2b ${JSON.stringify(b.packages.b2b)} customer ${JSON.stringify(b.packages.customer)}`);
      continue;
    }
    // Extra-bed / CNB / family-room rates carried over where another tier lists the same hotel.
    const known = new Map(data.tiers.flatMap((t) => t.hotels).map((h) => [h.name.toLowerCase(), h]));
    const hotels: RateCardHotel[] = HOTELS.map(([location, name, perNight]) => {
      const k = known.get(name.toLowerCase());
      return {
        location,
        name,
        perNight,
        extraBed: k?.extraBed ?? null,
        childNoBed: k?.childNoBed ?? null,
        familyRoom: k?.familyRoom ?? null,
        supplierId: k?.supplierId ?? null,
      };
    });
    const zero = { base: 0, withActivities: 0, withUnionCab: 0 };
    const budget: RateCardTier = {
      key: "budget",
      label: "Budget",
      order: Math.min(...data.tiers.map((t) => t.order)) - 1,
      hotels,
      packages: { b2b: { ...zero }, customer: { ...zero } },
      cost: { ...zero },
      stay: [
        { location: "Srinagar", nights: 3 },
        { location: "Pahalgam", nights: 1 },
        { location: "Dal Lake", nights: 1 },
      ],
      basePrice: { ...BASE_PRICE },
    };
    const next = withCalculatedPrices({ ...data, tiers: [budget, ...data.tiers] });
    await prisma.$transaction((tx) =>
      saveRateCardData(tx, {
        id: card.id,
        expectedVersion: card.version,
        data: next,
        changeNote: "Added Budget tier (ad package): customer ₹28,000 / B2B ₹26,500 for 2, fixed base price.",
        userId: admin.id,
      }),
    );
    const b = next.tiers.find((t) => t.key === "budget")!;
    console.log(`✓ ${card.name}: v${card.version + 1} — cost ${JSON.stringify(b.cost)} b2b ${JSON.stringify(b.packages.b2b)} customer ${JSON.stringify(b.packages.customer)}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
