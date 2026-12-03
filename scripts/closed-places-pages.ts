// One-off (2026-12-02), follows closed-places-tour-text.ts: Chandanwari,
// Doodhpathri and Yusmarg are closed (confirmed by the owner). Fixes the rest of
// the public content — blogs, destinations, the ATV activity, the union-cab
// banner, and FAQ short answers the first script missed. Every edit must match
// the stored text exactly, or nothing is written. --apply first saves the old
// values to docs/backups/closed-places-pages-2026-12-02.json.
//
// Run: DATABASE_URL=<target> npx tsx scripts/closed-places-pages.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/closed-places-pages-2026-12-02.json";

type Table = "blog" | "destination" | "activity" | "faq" | "banner";
/** [field, stored text, new text]; stored text "" = put the new text in front. */
type Edit = [field: string, from: string, to: string];

const CAB_RULE: Edit = ["body", "Aru Valley, Betaab Valley, or Chandanwari, you must hire", "Aru Valley or Betaab Valley, you must hire"];
const FAQ_NO: Edit = ["shortAnswer", "can't enter Betaab, Aru and Chandanwari", "can't enter Aru and Betaab"];
const GULMARG_DAY_FROM =
  "Check out in the morning to drive from Gulmarg to the untouched, pine-rimmed meadows of Doodhpathri to enjoy a quiet walk across the green pastures. Afterward, travel to Srinagar to check into";
const GULMARG_DAY_TO = "Enjoy an unhurried morning in Gulmarg, then drive to Srinagar to check into";
const notice = (place: string) =>
  `${place} is currently closed to tourists (checked 2 December 2026). Please don't plan a visit until the district administration reopens it. The guide below is for when it does. `;

const EDITS: { table: Table; key: string; edits: Edit[] }[] = [
  {
    table: "blog",
    key: "kashmir-tour-packages-complete-guide",
    edits: [
      ["body", "Day Trip to Sonamarg or Doodhpathri", "Day Trip to Sonamarg"],
      ["body", ", or opt to visit the untouched, pine-rimmed meadows of Doodhpathri.", "."],
      ["body", "the pine forests of Betaab Valley, the scenic trails of Aru Valley, and the mountain streams of Chandanwari.", "the pine forests of Betaab Valley and the scenic trails of Aru Valley, if open that day."],
      ["body", "areas like Pahalgam and Chandanwari", "areas like Pahalgam"],
    ],
  },
  {
    table: "blog",
    key: "kashmir-family-travel-planning-guide",
    edits: [
      ["body", "Gulmarg to Doodhpathri Excursion & Srinagar Stay", "Gulmarg Morning & Srinagar Stay"],
      ["body", GULMARG_DAY_FROM, GULMARG_DAY_TO],
      ["body", "Aru Valley, scenic Betaab Valley, and Chandanwari.", "Aru Valley and scenic Betaab Valley, if open that day."],
      CAB_RULE,
    ],
  },
  {
    table: "blog",
    key: "kashmir-honeymoon-planning-guide",
    edits: [
      ["body", "Gulmarg to Doodhpathri Excursion & Srinagar Stay", "Gulmarg Morning & Srinagar Stay"],
      ["body", GULMARG_DAY_FROM, GULMARG_DAY_TO],
      [
        "body",
        "Doodhpathri is perfect for quiet, crowd-free walks; carry a light jacket as this high-altitude valley can experience sudden cool winds.",
        "Gulmarg is quietest in the morning, before the day-trippers arrive. Keep a warm jacket handy.",
      ],
      ["body", "Aru Valley, scenic Betaab Valley, and Chandanwari.", "Aru Valley and scenic Betaab Valley, if open that day."],
      CAB_RULE,
    ],
  },
  {
    table: "blog",
    key: "kashmir-trip-cost-budget-guide",
    edits: [
      ["body", "\n  <li>Srinagar to Doodhpathri: Indicative range of ₹3,000 to ₹4,000 round-trip.</li>", ""],
      ["body", "(Aru Valley, Betaab Valley, Chandanwari)", "(Aru Valley and Betaab Valley)"],
      [
        "body",
        "for the full 3-point circuit, while a private SUV ranges from ₹4,000 to ₹4,500 per vehicle.",
        "for the full 3-point circuit, while a private SUV ranges from ₹4,000 to ₹4,500 per vehicle. That circuit included Chandanwari, which is currently closed to tourists, so confirm the current fare at the taxi stand.",
      ],
    ],
  },
  {
    table: "destination",
    key: "doodhpathri",
    edits: [
      ["description", "", notice("Doodhpathri")],
      ["excerpt", "", "Currently closed to tourists. "],
      ["metaDesc", "Explore Doodhpathri, the Valley of Milk in Kashmir. Plan your trip with local tips on day trips, the Shaliganga River, things to do, and weather.", "Doodhpathri is currently closed to tourists. Read our guide to the Valley of Milk, the Shaliganga River and things to do for when it reopens."],
      ["ogDescription", "", "Currently closed to tourists. "],
    ],
  },
  {
    table: "destination",
    key: "yusmarg",
    edits: [
      ["description", "", notice("Yusmarg")],
      ["excerpt", "", "Currently closed to tourists. "],
      ["metaDesc", "Explore Yusmarg, the Meadow of Jesus in Kashmir. Plan your trip with local tips on day trips, the Doodhganga River, Nilnag Lake, and weather.", "Yusmarg is currently closed to tourists. Read our guide to the Meadow of Jesus, Nilnag Lake and the Doodhganga River for when it reopens."],
      ["ogDescription", "", "Currently closed to tourists. "],
    ],
  },
  {
    table: "destination",
    key: "pahalgam",
    edits: [
      ["description", "trails of Aru, Betaab, and Chandanwari", "trails of Aru and Betaab"],
      ["topAttractions", '{"name":"Chandanwari","description":"Located 16 km away, the historic starting point of the Amarnath Yatra, surrounded by rocky gorges. Approx. 45 minutes–1 hour."},', ""],
      ["travelTips", "(Aru, Betaab, Chandanwari) require a local union taxi.", "(Aru, Betaab) require a local union taxi. Chandanwari is currently closed to tourists."],
    ],
  },
  {
    table: "activity",
    key: "atv-ride-gulmarg-doodhpathri",
    edits: [
      ["name", "ATV Ride in Gulmarg & Doodhpathri", "ATV Ride in Gulmarg"],
      ["description", "elevated ridges of Gulmarg and Doodhpathri.", "elevated ridges of Gulmarg."],
      ["description", " In Doodhpathri, they navigate wide, uncrowded dirt tracks that descend toward the rushing rapids of the Shaliganga River.", ""],
      ["location", "Gulmarg Meadow and Doodhpathri", "Gulmarg Meadow"],
      ["metaTitle", "ATV Ride in Gulmarg & Doodhpathri: Rates & Tips", "ATV Ride in Gulmarg: Rates, Routes & Tips"],
      ["metaDesc", "adventure in Gulmarg and Doodhpathri.", "adventure in Gulmarg."],
      ["whyExperience", " In Doodhpathri, the ride crosses wide, rolling green pastures before descending into a deep glen along the rocky shores of the Shaliganga River, where the engine roar matches the river's rapids.", ""],
      ["activityHighlights", '{"name":"Shaliganga River Run (Doodhpathri)","description":"A steep, gravelly descent from the Doodhpathri meadows down to the rocky bed of the Shaliganga River."},', ""],
      ["activityHighlights", '{"name":"Palmaidan Pastures (Doodhpathri)","description":"Vast, rolling pasture land with wide, uncrowded dirt tracks perfect for testing the quad bike\'s power."},', ""],
      ["activityHighlights", "Specialized Winter Snow ATV (Gulmarg only)", "Specialized Winter Snow ATV"],
      ["pricingGuide", "to the Gulmarg or Doodhpathri parking lots", "to the Gulmarg parking lot"],
    ],
  },
  { table: "faq", key: "budget-tour-can-i-change-the-itinerary", edits: [["shortAnswer", "Swap Sonamarg for Doodhpathri, add a night", "Add a night"]] },
  { table: "faq", key: "family-tour-is-the-pahalgam-union-cab-included", edits: [FAQ_NO] },
  { table: "faq", key: "honeymoon-tour-is-the-pahalgam-union-cab-included", edits: [FAQ_NO] },
  { table: "faq", key: "vaishno-devi-tour-is-the-pahalgam-union-cab-included", edits: [FAQ_NO] },
  { table: "faq", key: "group-tour-is-the-pahalgam-union-cab-included", edits: [["shortAnswer", "Pahalgam's three valleys — Betaab, Aru and Chandanwari —", "Pahalgam's Aru and Betaab valleys"]] },
  { table: "faq", key: "premium-tour-is-the-pahalgam-union-cab-included", edits: [["shortAnswer", "within Betaab, Aru and Chandanwari valleys", "within Aru and Betaab valleys"]] },
  {
    table: "banner",
    key: "cmujmc1we000goo5wgcub763i",
    edits: [
      ["body", "Aru, Betaab Valley and Chandanwari in Pahalgam", "Aru and Betaab valleys in Pahalgam"],
      ["features", "Aru, Betaab & Chandanwari", "Aru & Betaab"],
    ],
  },
];

type Row = Record<string, unknown> & { id: string };

function find(table: Table, key: string): Promise<Row | null> {
  switch (table) {
    case "blog":
      return prisma.blog.findUnique({ where: { slug: key } });
    case "destination":
      return prisma.destination.findUnique({ where: { slug: key } });
    case "activity":
      return prisma.activity.findUnique({ where: { slug: key } });
    case "faq":
      return prisma.faq.findUnique({ where: { slug: key } });
    case "banner":
      return prisma.banner.findUnique({ where: { id: key } });
  }
}

function update(table: Table, id: string, data: Record<string, string>) {
  switch (table) {
    case "blog":
      // A real content edit, so the post's "Updated" date moves too.
      return prisma.blog.update({ where: { id }, data: { ...data, contentUpdatedAt: new Date() } });
    case "destination":
      return prisma.destination.update({ where: { id }, data });
    case "activity":
      return prisma.activity.update({ where: { id }, data });
    case "faq":
      return prisma.faq.update({ where: { id }, data });
    case "banner":
      return prisma.banner.update({ where: { id }, data });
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
      if (typeof current !== "string" || !current.includes(from) || (!from && current.startsWith(to))) {
        problems.push(`${table} ${key}.${field}: no match for "${from.slice(0, 60)}"`);
        continue;
      }
      old[field] ??= current;
      next[field] = from ? current.replaceAll(from, to) : to + current;
      if (/^[[{]/.test(current)) JSON.parse(next[field]); // still valid JSON
    }
    changes.push({ table, key, id: row.id, old, next });
    console.log(`${table} ${key}: ${Object.keys(next).join(", ")}`);
    const left = Object.entries(next).filter(([, v]) => /doodh ?pathri|chandanwari|yo?us ?marg/i.test(v)).map(([f]) => f);
    if (left.length) console.log(`   still names a place (expected only in notices/guides): ${left.join(", ")}`);
  }
  const links = await prisma.activityDestination.findMany({
    where: { activity: { slug: "atv-ride-gulmarg-doodhpathri" }, destination: { slug: "doodhpathri" } },
  });
  console.log(`${changes.length} records, ${links.length} activity link, ${problems.length} problems`);
  if (problems.length) throw new Error(`Nothing written:\n${problems.join("\n")}`);
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(BACKUP, JSON.stringify({ records: changes.map(({ table, key, id, old }) => ({ table, key, id, old })), activityLinks: links }, null, 2));
  await prisma.$transaction([
    ...changes.map((c) => update(c.table, c.id, c.next)),
    prisma.activityDestination.deleteMany({
      where: { activity: { slug: "atv-ride-gulmarg-doodhpathri" }, destination: { slug: "doodhpathri" } },
    }),
  ]);
  console.log(`Applied. Old text saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
