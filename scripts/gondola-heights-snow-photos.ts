// One-off (2026-12-02): corrects the Gulmarg Gondola heights on public pages
// (Kongdori ~3,080 m, Phase 2 top station ~3,980 m — 13,780 ft is the peak, not
// the ride) and replaces the summer-flowers photo on winter Gulmarg days.
// Every edit must match the stored text, or nothing is written. --apply first
// saves the old values to docs/backups/gondola-heights-snow-photos-2026-12-02.json.
//
// Run: DATABASE_URL=<target> npx tsx scripts/gondola-heights-snow-photos.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/gondola-heights-snow-photos-2026-12-02.json";

const FLOWERS = "https://res.cloudinary.com/dgvyci9jk/image/upload/v1783246976/vertex-kashmir/prod/general/1783246976856-z7csmh.webp";
const SNOW = "https://res.cloudinary.com/dgvyci9jk/image/upload/v1787429946/vertex-kashmir/prod/gulmarg/1787429946827-z3e0yx.webp";

type Table = "blog" | "destination" | "activity" | "faq" | "tour";
type Edit = [field: string, from: string, to: string];

const KONGDORI = (field: string): Edit => [field, "Kongdori (8,530 ft)", "Kongdori (about 10,000 ft)"];
const SHOULDER = (field: string): Edit => [field, "shoulder of Mt. Apharwat (13,780 ft)", "shoulder of Mt. Apharwat (about 13,000 ft)"];
const PHASE_2: Edit = ["body", "(Phase 2, 13,780 ft)", "(Phase 2, about 13,000 ft)"];
// Only the itinerary day — covers and galleries keep the photo.
const PHOTO: Edit = ["itinerary", FLOWERS, SNOW];

const EDITS: { table: Table; key: string; edits: Edit[] }[] = [
  {
    table: "destination",
    key: "gulmarg",
    edits: [KONGDORI("topAttractions"), ["topAttractions", "Phase 2 to Apharwat Peak (13,780 ft)", "Phase 2 to a shoulder of Mt. Apharwat (about 13,000 ft)"]],
  },
  {
    table: "activity",
    key: "gulmarg-gondola-ride",
    edits: [
      KONGDORI("whyExperience"),
      SHOULDER("whyExperience"),
      KONGDORI("activityHighlights"),
      SHOULDER("activityHighlights"),
      ["safetyTips", "13,780 ft can cause", "about 13,000 ft can cause"],
    ],
  },
  {
    table: "activity",
    key: "skiing-in-gulmarg",
    edits: [["whyExperience", "Phase 2 (Apharwat Peak) at 13,780 feet", "Phase 2 (Apharwat) at about 13,000 feet"]],
  },
  { table: "blog", key: "kashmir-family-travel-planning-guide", edits: [PHASE_2] },
  { table: "blog", key: "kashmir-honeymoon-planning-guide", edits: [PHASE_2] },
  { table: "blog", key: "is-kashmir-safe-for-tourists", edits: [["body", "Gulmarg Phase 2 (13,780 ft)", "Gulmarg Phase 2 (about 13,000 ft)"]] },
  {
    table: "faq",
    key: "should-i-stay-in-srinagar-or-gulmarg-first-when-starting-my-kashmir-itinerary",
    edits: [["answer", "the high-altitude peak of Mt. Apharwat at 13,780 feet (Phase 2)", "the high slopes of Mt. Apharwat at about 13,000 feet (Phase 2)"]],
  },
  {
    table: "faq",
    key: "is-altitude-sickness-ams-a-risk-in-gulmarg-and-pahalgam",
    edits: [
      ["answer", "Gondola Phase 2 (13,780 ft)", "Gondola Phase 2 (about 13,000 ft)"],
      ["shortAnswer", "Phase 2 on Mt. Apharwat (13,780 ft)", "Phase 2 on Mt. Apharwat (about 13,000 ft)"],
    ],
  },
  { table: "tour", key: "premium-kashmir-tour-package-5n-6d", edits: [PHOTO] },
  { table: "tour", key: "luxury-kashmir-honeymoon-package-5n-6d", edits: [PHOTO] },
  { table: "tour", key: "deluxe-kashmir-tour-package-5n-6d", edits: [PHOTO] },
  { table: "tour", key: "deluxe-kashmir-honeymoon-package-5n-6d", edits: [PHOTO] },
];

type Row = Record<string, unknown> & { id: string };

function find(table: Table, slug: string): Promise<Row | null> {
  const where = { slug };
  switch (table) {
    case "blog":
      return prisma.blog.findUnique({ where });
    case "destination":
      return prisma.destination.findUnique({ where });
    case "activity":
      return prisma.activity.findUnique({ where });
    case "faq":
      return prisma.faq.findUnique({ where });
    case "tour":
      return prisma.tour.findUnique({ where });
  }
}

function update(table: Table, id: string, data: Record<string, string>) {
  const where = { id };
  switch (table) {
    case "blog":
      return prisma.blog.update({ where, data });
    case "destination":
      return prisma.destination.update({ where, data });
    case "activity":
      return prisma.activity.update({ where, data });
    case "faq":
      return prisma.faq.update({ where, data });
    case "tour":
      return prisma.tour.update({ where, data });
  }
}

async function main() {
  const problems: string[] = [];
  const changes: { table: Table; key: string; id: string; old: Record<string, string>; next: Record<string, string> }[] = [];
  for (const { table, key, edits } of EDITS) {
    const row = await find(table, key);
    if (!row) {
      problems.push(`${table} ${key}: not found`);
      continue;
    }
    const old: Record<string, string> = {};
    const next: Record<string, string> = {};
    for (const [field, from, to] of edits) {
      const current = next[field] ?? row[field];
      if (typeof current !== "string" || !current.includes(from)) {
        problems.push(`${table} ${key}.${field}: no match for "${from.slice(0, 60)}"`);
        continue;
      }
      old[field] ??= current;
      next[field] = current.replaceAll(from, to);
      if (/^[[{]/.test(current)) JSON.parse(next[field]); // still valid JSON
      console.log(`${table} ${key}.${field}: ${current.split(from).length - 1}x`);
    }
    changes.push({ table, key, id: row.id, old, next });
  }
  console.log(`${changes.length} records, ${problems.length} problems`);
  if (problems.length) throw new Error(`Nothing written:\n${problems.join("\n")}`);
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(BACKUP, JSON.stringify(changes.map(({ table, key, id, old }) => ({ table, key, id, old })), null, 2));
  await prisma.$transaction(changes.map((c) => update(c.table, c.id, c.next)));
  console.log(`Applied. Old text saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
