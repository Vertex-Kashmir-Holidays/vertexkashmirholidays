// One-off (2026-12-02), follows gondola-tour-exclusions.ts: the same five tours
// show Gondola tickets as "On request" (no price) in the budget breakdown and
// personal expenses, the totals drop the ₹1,800 / ₹7,200 they included, and the
// Family tour's tips say to ask us. Must match the stored text, or nothing is
// written. --apply first saves the old values to
// docs/backups/gondola-tour-on-request-2026-12-02.json.
//
// Run: DATABASE_URL=<target> npx tsx scripts/gondola-tour-on-request.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/gondola-tour-on-request-2026-12-02.json";

const FAMILY = "kashmir-family-tour-package-5n-6d";
const SLUGS = [
  "kashmir-budget-tour-package-4n-5d",
  FAMILY,
  "kashmir-group-tour-package-5n-6d",
  "premium-kashmir-tour-package-6n-7d",
  "vaishno-devi-kashmir-tour-package-6n-7d",
];

type Row = { category: string; perPerson: string; perFamily: string; note: string };
type Expense = { activity: string; cost: string; mandatory: boolean };

/** Takes `amount` off every rupee figure in "₹1,10,396 - ₹1,55,396". */
const less = (range: string, amount: number) =>
  range.replace(/₹([\d,]+)/g, (_, n: string) => `₹${(Number(n.replaceAll(",", "")) - amount).toLocaleString("en-IN")}`);

function must(text: string, from: string, to: string) {
  if (!text.includes(from)) throw new Error(`Nothing written — no match for "${from.slice(0, 60)}"`);
  return text.replace(from, to);
}

function budget(slug: string, raw: string) {
  const rows: Row[] = JSON.parse(raw);
  const gondola = rows.find((r) => r.category === "Gondola Tickets (Ph 1 & 2)" && r.perPerson === "₹1,800");
  const total = rows.find((r) => r.category === "ESTIMATED TOTAL BUDGET");
  if (!gondola || !total) throw new Error(`Nothing written — ${slug}: budget rows not as expected`);
  Object.assign(gondola, { perPerson: "On request", perFamily: "On request", note: "Optional. We book them for you on request, subject to availability." });
  // The Family totals are rounded and don't add up with or without the Gondola, so they stay.
  if (slug !== FAMILY) {
    total.perPerson = less(total.perPerson, 1800);
    total.perFamily = less(total.perFamily, 7200);
    total.note += " Gondola tickets are extra.";
  }
  console.log(`${slug}: total ${total.perPerson} | ${total.perFamily}`);
  return JSON.stringify(rows);
}

function expenses(slug: string, raw: string) {
  const rows: Expense[] = JSON.parse(raw);
  const at = rows.findIndex((r) => r.activity === "Gulmarg Gondola Ticket (Phase 1)");
  if (at < 0 || rows[at + 1]?.activity !== "Gulmarg Gondola Ticket (Phase 2)") throw new Error(`Nothing written — ${slug}: expense rows not as expected`);
  rows.splice(at, 2, { activity: "Gulmarg Gondola Tickets (Phase 1 & 2)", cost: "On request", mandatory: false });
  return JSON.stringify(rows);
}

async function main() {
  const tours = await prisma.tour.findMany({
    where: { slug: { in: SLUGS } },
    select: { id: true, slug: true, budgetBreakdown: true, personalExpenses: true, itinerary: true, localTravelTips: true },
  });
  if (tours.length !== SLUGS.length) throw new Error("Nothing written — a tour is missing");
  const updates = tours.map((t) => ({
    id: t.id,
    data: {
      budgetBreakdown: budget(t.slug, t.budgetBreakdown),
      ...(t.slug === FAMILY
        ? {
            itinerary: must(t.itinerary, "Pre-book your Gondola tickets online well in advance,", "Ask us to book your Gondola tickets well in advance,"),
            localTravelTips: must(
              t.localTravelTips,
              "You must book them online via the official J&K Cable Car website well before your travel date.",
              "Ask us to book them for you well before your travel date, subject to availability.",
            ),
          }
        : { personalExpenses: expenses(t.slug, t.personalExpenses) }),
    },
  }));
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(BACKUP, JSON.stringify(tours, null, 2));
  await prisma.$transaction(updates.map((u) => prisma.tour.update({ where: { id: u.id }, data: u.data })));
  console.log(`Applied. Old values saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
