// One-off (2026-12-02): we do buy Gondola tickets for customers (confirmed by the
// owner). Corrects the published FAQs that said or implied otherwise. Every edit
// must match the stored text, or nothing is written. --apply first saves the old
// values to docs/backups/gondola-ticket-faqs-2026-12-02.json.
//
// Run: DATABASE_URL=<target> npx tsx scripts/gondola-ticket-faqs.ts [--apply]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const BACKUP = "docs/backups/gondola-ticket-faqs-2026-12-02.json";

type Field = "shortAnswer" | "answer";
type Edit = [field: Field, from: string, to: string];
/** The package FAQs store the same text in both fields. */
const both = (from: string, to: string): Edit[] => [
  ["shortAnswer", from, to],
  ["answer", from, to],
];
const ADD = "They are not in the package price, but we can book them for you at extra cost, subject to availability.";

const EDITS: Record<string, Edit[]> = {
  "budget-tour-are-gulmarg-gondola-tickets-included": both(
    "No. Gondola Phase 1 and Phase 2 tickets are sold by the J&K Cable Car Corporation and must be booked online in advance — we cannot buy them on your behalf. Book as early as you can,",
    `No. ${ADD} Phase 1 and Phase 2 tickets are sold online by the J&K Cable Car Corporation, so tell us as early as you can,`,
  ),
  "family-tour-are-gondola-tickets-included": both(
    "No. Phase 1 and Phase 2 tickets must be booked online through the official J&K Cable Car site, and we cannot buy them for you. There is no ticket counter for Phase 2 at Gulmarg. In peak snow season, book two to three weeks ahead",
    `No. ${ADD} Phase 1 and Phase 2 tickets are sold on the official J&K Cable Car site. There is no ticket counter for Phase 2 at Gulmarg. In peak snow season, tell us two to three weeks ahead`,
  ),
  "group-tour-are-gondola-tickets-included": both(
    "No. Phase 1 and Phase 2 are booked online with the J&K Cable Car Corporation, and daily quotas are strict. For a group of seven or more, book at least three weeks ahead",
    `No. ${ADD} Phase 1 and Phase 2 are booked online with the J&K Cable Car Corporation, and daily quotas are strict. For a group of seven or more, tell us at least three weeks ahead`,
  ),
  "honeymoon-tour-are-gondola-tickets-included": both(
    "No. Phase 1 and Phase 2 must be booked online through the J&K Cable Car Corporation. Daily quotas are limited and winter weeks sell out — book two to three weeks ahead.",
    "Yes, if you choose a package option with the Gondola: it includes Phase 1 and Phase 2 tickets for 2, and we book them for you, subject to availability. The basic package does not include them. Daily quotas are limited and winter weeks sell out — confirm your trip two to three weeks ahead.",
  ),
  "premium-tour-are-gondola-tickets-included": both(
    "No. Phase 1 and Phase 2 are sold online by the J&K Cable Car Corporation with strict daily quotas. Book two to three weeks ahead",
    `No. ${ADD} Phase 1 and Phase 2 are sold online by the J&K Cable Car Corporation with strict daily quotas. Tell us two to three weeks ahead`,
  ),
  "vaishno-devi-tour-are-gondola-tickets-included": both(
    "No. Gulmarg Gondola Phase 1 and Phase 2 are booked online with the J&K Cable Car Corporation. Day 5 is your Gulmarg day, so book that date specifically and well in advance.",
    `No. ${ADD} Gulmarg Gondola Phase 1 and Phase 2 are booked online with the J&K Cable Car Corporation. Day 5 is your Gulmarg day, so tell us well in advance if you want tickets for that date.`,
  ),
  "how-do-we-secure-gulmarg-gondola-tickets-and-can-we-book-on-site": [
    [
      "shortAnswer",
      "through the official J&K Cable Car Corporation portal well in advance.",
      "through the official J&K Cable Car Corporation portal well in advance. If you travel with us, we can book them for you, subject to availability.",
    ],
    [
      "answer",
      "Book directly on the official portal the moment your travel dates are locked.",
      "Book directly on the official portal the moment your travel dates are locked, or, if you travel with us, ask us to book them for you (subject to availability).",
    ],
  ],
};

async function main() {
  const problems: string[] = [];
  const changes: { slug: string; id: string; old: Partial<Record<Field, string>>; next: Partial<Record<Field, string>> }[] = [];
  for (const [slug, edits] of Object.entries(EDITS)) {
    const faq = await prisma.faq.findUnique({ where: { slug }, select: { id: true, shortAnswer: true, answer: true } });
    if (!faq) {
      problems.push(`${slug}: not found`);
      continue;
    }
    const old: Partial<Record<Field, string>> = {};
    const next: Partial<Record<Field, string>> = {};
    for (const [field, from, to] of edits) {
      if (!faq[field].includes(from)) {
        problems.push(`${slug}.${field}: no match`);
        continue;
      }
      old[field] = faq[field];
      next[field] = faq[field].replace(from, to);
    }
    changes.push({ slug, id: faq.id, old, next });
    console.log(`${slug}\n   ${next.shortAnswer}`);
  }
  console.log(`${changes.length} FAQs, ${problems.length} problems`);
  if (problems.length) throw new Error(`Nothing written:\n${problems.join("\n")}`);
  if (!APPLY) return console.log("Dry run — pass --apply to write.");
  if (existsSync(BACKUP)) throw new Error(`${BACKUP} exists — not overwriting it`);

  mkdirSync("docs/backups", { recursive: true });
  writeFileSync(BACKUP, JSON.stringify(changes.map(({ slug, id, old }) => ({ slug, id, old })), null, 2));
  await prisma.$transaction(changes.map((c) => prisma.faq.update({ where: { id: c.id }, data: c.next })));
  console.log(`Applied. Old text saved in ${BACKUP}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
