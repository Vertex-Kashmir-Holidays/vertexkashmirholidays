// One-off (2026-12-02): Chandanwari and Doodhpathri are closed to tourists
// (confirmed by the owner) — remove them from published tours and FAQs. Text and
// tour↔Doodhpathri links only; prices are never touched. --apply first saves the
// old values to docs/backups/closed-places-2026-12-02.json, for when they reopen.
//
// Run: DATABASE_URL=<target> npx tsx scripts/closed-places-tour-text.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/closed-places-2026-12-02.json";
const CLOSED = /doodh ?pathri|chandanwari/i;

const ACCESS_NOTE =
  "Pahalgam Valley Access: Chandanwari is currently closed to tourists. Aru and Betaab can also close at short notice, especially after snow. Your driver will tell you what is open that day.";

// Ordered: whole sentences first, generic valley lists last.
const REPLACEMENTS: [string | RegExp, string][] = [
  [/^Pahalgam Valley Access: Which of the three valleys[\s\S]*$/, ACCESS_NOTE],
  [/^Pahalgam union cab: Aru, Betaab & Chandanwari$/, "Pahalgam union cab: Aru & Betaab valleys (subject to access on the day)"],
  ["Private local sightseeing cab to Betaab Valley, Aru Valley, and Chandanwari is pre-paid and included.", "Private local sightseeing cab to Aru and Betaab valleys is pre-paid and included (subject to access on the day)."],
  ["visit Aru, Betaab and Chandanwari by local union cab in the morning.", "visit Aru and Betaab valleys by local union cab in the morning, if open that day."],
  ["visit Aru, Betaab and Chandanwari by local union cab.", "visit Aru and Betaab valleys by local union cab, if open that day."],
  ["Aru Valley, scenic Betaab Valley, and the snow-fed streams of Chandanwari.", "Aru Valley and scenic Betaab Valley, if open that day."],
  ["Aru Valley, scenic Betaab Valley, and Chandanwari.", "Aru Valley and scenic Betaab Valley, if open that day."],
  ["will suggest Doodhpathri or a Srinagar day instead", "will suggest a Srinagar sightseeing day instead"],
  // Budget, day 3
  ["Day Trip to Sonamarg or Doodhpathri", "Day Trip to Sonamarg"],
  [", or opt to visit the untouched, pine-rimmed meadows of Doodhpathri.", "."],
  // Family
  ["Gulmarg to Doodhpathri Excursion & Srinagar Stay", "Gulmarg Morning & Srinagar Stay"],
  [/^Check out in the morning to drive from Gulmarg to the untouched[\s\S]*$/, "Enjoy an unhurried morning in Gulmarg, then drive to Srinagar and check into your Deluxe / Family-Friendly Hotel.\nSpend the evening exploring local woollen and craft markets before dinner."],
  [/^Doodhpathri is perfect for quiet[\s\S]*$/, "Gulmarg is quietest in the morning, before the day-trippers arrive. Keep a warm jacket handy."],
  ["Gulmarg, Pahalgam or Doodhpathri", "Gulmarg or Pahalgam"],
  ["Srinagar, Doodhpathri, Pahalgam, and Gulmarg", "Srinagar, Gulmarg and Pahalgam"],
  ["Srinagar, Doodhpathri, Pahalgam and Gulmarg", "Srinagar, Gulmarg and Pahalgam"],
  [" a scenic day excursion to Doodhpathri,", ""],
  ["Enjoy uncrowded mornings in the alpine meadows, and relaxed", "Enjoy uncrowded mornings in the alpine meadows and relaxed"],
  ["a pony ride across the Doodhpathri meadows to the Shaliganga stream, Pahalgam pony rides,", "Pahalgam pony rides"],
  // Network tips
  ["areas like Doodhpathri and Chandanwari", "areas like Pahalgam"],
  ["areas like Pahalgam and Chandanwari", "areas like Pahalgam"],
  ["Pahalgam, Chandanwari, and the Trikuta Hills", "Pahalgam and the Trikuta Hills"],
  // FAQs
  ["Swap Sonamarg for Doodhpathri, add a night", "Add a night"],
  [" or the quiet pastures of Doodhpathri, and", ", and"],
  ["driving to Aru, Betaab, and Chandanwari valleys in Pahalgam", "driving to Aru and Betaab valleys in Pahalgam"],
  ["Pahalgam's three valleys — Betaab, Aru and Chandanwari —", "Pahalgam's Aru and Betaab valleys"],
  // Valley lists
  ["Betaab Valley, Aru Valley and Chandanwari", "Aru and Betaab valleys"],
  ["(Betaab, Aru, Chandanwari)", "(Aru and Betaab)"],
  ["Aru, Betaab & Chandanwari", "Aru & Betaab"],
  ["Aru, Betaab and Chandanwari", "Aru and Betaab"],
  ["Betaab, Aru and Chandanwari", "Aru and Betaab"],
];

const fixText = (s: string) => REPLACEMENTS.reduce((t, [from, to]) => (typeof from === "string" ? t.replaceAll(from, to) : t.replace(from, to)), s);

// List entries that are only about a closed place are dropped, not reworded.
const isDropped = (v: unknown) =>
  (typeof v === "string" && v.startsWith("Make an Early Start for Doodhpathri")) ||
  (typeof v === "object" && v !== null && "alt" in v && CLOSED.test(String(v.alt)));

function fixValue(v: unknown): unknown {
  if (typeof v === "string") return CLOSED.test(v) ? fixText(v) : v;
  if (Array.isArray(v)) return v.filter((x) => !isDropped(x)).map(fixValue);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixValue(x)]));
  return v;
}

function fixColumn(raw: string): string {
  if (/^[[{]/.test(raw)) {
    try {
      return JSON.stringify(fixValue(JSON.parse(raw)));
    } catch {
      /* plain text */
    }
  }
  return fixText(raw);
}

/** Changed string columns of a row, as { old, next }. */
function changes(row: Record<string, unknown>) {
  const old: Record<string, string> = {};
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value !== "string" || !CLOSED.test(value)) continue;
    old[key] = value;
    next[key] = fixColumn(value);
  }
  return { old, next };
}

async function main() {
  const tours = (await prisma.tour.findMany({ where: { published: true } }))
    .map((t) => ({ id: t.id, slug: t.slug, ...changes(t) }))
    .filter((t) => Object.keys(t.old).length);
  const faqs = (await prisma.faq.findMany({ where: { status: "PUBLISHED" }, select: { id: true, question: true, answer: true } }))
    .map((f) => ({ id: f.id, ...changes(f) }))
    .filter((f) => Object.keys(f.old).length);
  const links = await prisma.tourDestination.findMany({
    where: { tour: { published: true }, destination: { slug: "doodhpathri" } },
    select: { id: true, tourId: true, destinationId: true },
  });

  let leftovers = 0;
  for (const row of [...tours, ...faqs]) {
    for (const [key, value] of Object.entries(row.next)) {
      const rest = value.replaceAll("Chandanwari is currently closed to tourists", "");
      const hit = rest.match(/.{0,60}(?:doodh ?pathri|chandanwari).{0,40}/i);
      if (hit) {
        leftovers++;
        console.log(`LEFT ${"slug" in row ? row.slug : row.id}.${key}: ${hit[0]}`);
      }
    }
  }
  for (const t of tours) console.log(`tour ${t.slug}: ${Object.keys(t.next).join(", ")}`);
  for (const f of faqs) console.log(`faq  ${f.id}: ${f.next.answer}\n`);
  console.log(`${tours.length} tours, ${faqs.length} FAQs, ${links.length} Doodhpathri links, ${leftovers} leftovers`);
  if (leftovers) throw new Error("Leftover mentions — nothing written");
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (!tours.length && !faqs.length && !links.length) return console.log("Nothing to change.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(
    BACKUP,
    JSON.stringify({ tours: tours.map(({ id, slug, old }) => ({ id, slug, old })), faqs: faqs.map(({ id, old }) => ({ id, old })), links }, null, 2),
  );
  await prisma.$transaction([
    ...tours.map((t) => prisma.tour.update({ where: { id: t.id }, data: t.next })),
    ...faqs.map((f) => prisma.faq.update({ where: { id: f.id }, data: f.next })),
    prisma.tourDestination.deleteMany({ where: { id: { in: links.map((l) => l.id) } } }),
  ]);
  console.log(`Applied. Old text saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
