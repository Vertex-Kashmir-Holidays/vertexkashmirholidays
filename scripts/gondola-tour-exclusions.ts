// One-off (2026-12-02): five tours' "not included" lists said Gondola tickets must
// be bought directly online; we book them for customers on request, no price shown
// (confirmed by the owner). --apply first saves the old lists to
// docs/backups/gondola-tour-exclusions-2026-12-02.json.
//
// Run: DATABASE_URL=<target> npx tsx scripts/gondola-tour-exclusions.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/gondola-tour-exclusions-2026-12-02.json";
const FROM = "Gulmarg Gondola Tickets: Phase 1 and Phase 2 cable car tickets must be purchased directly online.";
const TO = "Gulmarg Gondola Tickets (Phase 1 and Phase 2): we book them for you on request, subject to availability.";
const SLUGS = [
  "kashmir-budget-tour-package-4n-5d",
  "kashmir-family-tour-package-5n-6d",
  "kashmir-group-tour-package-5n-6d",
  "premium-kashmir-tour-package-6n-7d",
  "vaishno-devi-kashmir-tour-package-6n-7d",
];

async function main() {
  const tours = await prisma.tour.findMany({
    where: { slug: { in: SLUGS }, exclusions: { contains: FROM } },
    select: { id: true, slug: true, exclusions: true },
  });
  console.log(`${tours.length} of ${SLUGS.length} tours match`);
  if (tours.length !== SLUGS.length) throw new Error("Nothing written.");
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(BACKUP, JSON.stringify(tours, null, 2));
  await prisma.$transaction(
    tours.map((t) => prisma.tour.update({ where: { id: t.id }, data: { exclusions: t.exclusions.replace(FROM, TO) } })),
  );
  console.log(`Applied. Old lists saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
