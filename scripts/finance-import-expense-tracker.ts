// One-off (2026-12-01): move the partners' separate Expense Tracker into
// Finance → Expenses (68 rows, Jun–Dec 2026, ₹1,22,018), with who paid each row,
// and set the two partners' 50/50 share. Creates the expense categories it
// needs (running vs one-time). Safe to re-run: skips when the import is there.
// Left out on purpose: Shop Rent ₹25,800 (18 Jul) paid by Javed, who is not a
// partner — it is added as a business expense once he is paid back.
//
// Run: DATABASE_URL=<target> npx tsx scripts/finance-import-expense-tracker.ts [--apply]
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const REFERENCE = "Expense Tracker import";

const FAROOQ = "cmqp7ekfo00014o1o8bqqtp3m"; // Farooq Sheikh
const SHAFI = "cmqt9z6nv0000le04dub8tdme"; // Bhatt Shafi (Mohammad Shafi)
const PARTNERS = [
  { id: FAROOQ, pct: 50 },
  { id: SHAFI, pct: 50 },
];

const CATEGORIES: Record<string, "RECURRING" | "ONE_TIME"> = {
  "Marketing & Ads": "RECURRING",
  "Software & Subscriptions": "RECURRING",
  "Website Hosting & Database": "RECURRING",
  Salary: "RECURRING",
  "Office Rent": "RECURRING", // used once Javed's rent is added
  "Internet & Phone": "RECURRING",
  "Office Supplies": "RECURRING",
  Other: "RECURRING",
  "Office Setup & Furniture": "ONE_TIME",
  Equipment: "ONE_TIME",
  "Registration & Legal": "ONE_TIME",
};

type Payer = "F" | "S";
// [date, description, paid by, amount, category]
const ROWS: [string, string, Payer, number, keyof typeof CATEGORIES][] = [
  ["2026-12-01", "Shazia Salary", "S", 3000, "Salary"],
  ["2026-12-01", "Auto office shift", "S", 300, "Office Setup & Furniture"],
  ["2026-12-01", "Wifi Office", "S", 200, "Internet & Phone"],
  ["2026-12-01", "Office Lock", "S", 100, "Office Setup & Furniture"],
  ["2026-12-01", "Gas fill, glass & plate", "S", 500, "Office Supplies"],
  ["2026-12-01", "Chappal", "S", 150, "Office Supplies"],
  ["2026-12-01", "Mouse", "S", 150, "Equipment"],
  ["2026-12-01", "Recharge Sana", "S", 200, "Internet & Phone"],
  ["2026-12-01", "Jadu (broom)", "S", 100, "Office Supplies"],
  ["2026-12-01", "Sim 2", "S", 500, "Internet & Phone"],
  ["2026-12-01", "Gas Refill", "S", 200, "Office Supplies"],
  ["2026-12-01", "Recharge Shazia", "S", 350, "Internet & Phone"],
  ["2026-12-01", "Gas Refill", "S", 250, "Office Supplies"],
  ["2026-12-01", "Wifi Recharge 2 times", "S", 1200, "Internet & Phone"],
  ["2026-12-01", "Laptop Windows", "S", 300, "Equipment"],
  ["2026-11-28", "Meta Ads", "S", 2000, "Marketing & Ads"],
  ["2026-11-28", "Database Charges", "F", 230, "Website Hosting & Database"],
  ["2026-11-18", "Google Ads", "F", 2000, "Marketing & Ads"],
  ["2026-11-15", "Meta Ads", "F", 3000, "Marketing & Ads"],
  ["2026-11-12", "Google Ads", "F", 2000, "Marketing & Ads"],
  ["2026-11-08", "Recharge", "F", 345, "Internet & Phone"],
  ["2026-11-06", "Website AI Subscription", "F", 2283, "Software & Subscriptions"],
  ["2026-11-04", "Mobile phones", "F", 10000, "Equipment"],
  ["2026-11-04", "Website Server Charges", "F", 2000, "Website Hosting & Database"],
  ["2026-11-01", "Meta Ads", "F", 3000, "Marketing & Ads"],
  ["2026-10-06", "Website AI Subscription", "F", 2283, "Software & Subscriptions"],
  ["2026-10-04", "Heaven Cloud", "F", 250, "Website Hosting & Database"],
  ["2026-10-03", "Sana Salary - September", "F", 5000, "Salary"],
  ["2026-10-02", "Neon Database", "F", 1000, "Website Hosting & Database"],
  ["2026-10-02", "Meta Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-29", "Google Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-26", "Meta Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-22", "Google Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-21", "Riya Tour for Railways", "F", 3000, "Other"],
  ["2026-09-18", "Google Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-17", "Meta Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-15", "Asiya Akhter - Magam Madam Salary", "F", 5000, "Salary"],
  ["2026-09-07", "Meta Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-05", "Meta Ads", "F", 2000, "Marketing & Ads"],
  ["2026-09-04", "Heaven Cloud Server", "F", 250, "Website Hosting & Database"],
  ["2026-08-25", "Meta Ads", "F", 1500, "Marketing & Ads"],
  ["2026-08-21", "Meta Ads", "F", 1000, "Marketing & Ads"],
  ["2026-08-17", "Meta Ads", "F", 1000, "Marketing & Ads"],
  ["2026-08-09", "Meta Ads", "F", 1400, "Marketing & Ads"],
  ["2026-08-06", "AI Subscription for Website", "F", 2247, "Software & Subscriptions"],
  ["2026-07-31", "Neon Database Monthly Charges", "F", 871, "Website Hosting & Database"],
  ["2026-07-28", "YouTube Ad", "F", 500, "Marketing & Ads"],
  ["2026-07-26", "Video Editor Subscription", "F", 700, "Software & Subscriptions"],
  ["2026-07-25", "Meta Ads - Job", "F", 300, "Marketing & Ads"],
  ["2026-07-25", "AI subscription for website", "F", 2124, "Software & Subscriptions"],
  ["2026-07-13", "GST", "F", 2000, "Registration & Legal"],
  ["2026-07-09", "Deed", "S", 1000, "Registration & Legal"],
  ["2026-07-06", "Stamp", "S", 400, "Registration & Legal"],
  ["2026-07-06", "Shop Establishment", "S", 150, "Registration & Legal"],
  ["2026-07-02", "Office Matting", "F", 3250, "Office Setup & Furniture"],
  ["2026-06-25", "Google & Meta Ads", "F", 580, "Marketing & Ads"],
  ["2026-06-20", "Wifi", "F", 2356, "Internet & Phone"],
  ["2026-06-20", "Laptop Display", "S", 3000, "Equipment"],
  ["2026-06-10", "Sim Card", "S", 300, "Internet & Phone"],
  ["2026-06-06", "Claude AI Subscription for Code & Content", "F", 2199, "Software & Subscriptions"],
  ["2026-06-05", "Internet Setting 2 times", "S", 500, "Internet & Phone"],
  ["2026-06-03", "Laptop", "F", 10000, "Equipment"],
  ["2026-06-03", "Laptop", "S", 8000, "Equipment"],
  ["2026-06-02", "Tables & Fare", "S", 6200, "Office Setup & Furniture"],
  ["2026-06-01", "Chair", "F", 1800, "Office Setup & Furniture"],
  ["2026-06-01", "Parde (curtains)", "S", 650, "Office Setup & Furniture"],
  ["2026-06-01", "Board", "S", 600, "Office Setup & Furniture"],
  ["2026-06-01", "Extension", "S", 250, "Office Setup & Furniture"],
];

async function main() {
  // Sanity: must match the tracker exactly before anything is written.
  const total = ROWS.reduce((s, r) => s + r[3], 0);
  const by = (p: Payer) => ROWS.filter((r) => r[2] === p).reduce((s, r) => s + r[3], 0);
  console.log(`${ROWS.length} rows, total ₹${total} — Farooq ₹${by("F")}, Shafi ₹${by("S")}`);
  if (ROWS.length !== 68 || total !== 122018 || by("F") !== 91468 || by("S") !== 30550) {
    throw new Error("Rows don't match the Expense Tracker report — nothing written.");
  }

  const users = await prisma.user.findMany({ where: { id: { in: [FAROOQ, SHAFI] } }, select: { id: true, name: true } });
  if (users.length !== 2) throw new Error("Partner users not found in this database.");

  const existing = await prisma.expense.count({ where: { reference: REFERENCE } });
  if (existing) {
    console.log(`Already imported (${existing} rows) — skipping expenses.`);
  }
  if (!APPLY) {
    console.log("Dry run — pass --apply to write.");
    return;
  }

  for (const p of PARTNERS) {
    await prisma.user.update({ where: { id: p.id }, data: { partnerSharePct: p.pct } });
  }
  const catId = new Map<string, string>();
  for (const [name, kind] of Object.entries(CATEGORIES)) {
    const c = await prisma.expenseCategory.upsert({ where: { name }, create: { name, kind }, update: { kind } });
    catId.set(name, c.id);
  }
  if (existing) return;

  await prisma.expense.createMany({
    data: ROWS.map(([date, description, payer, amount, category]) => ({
      date: new Date(`${date}T00:00:00.000Z`),
      description,
      amount,
      categoryId: catId.get(category)!,
      paidById: payer === "F" ? FAROOQ : SHAFI,
      reference: REFERENCE,
      createdById: FAROOQ,
    })),
  });
  const after = await prisma.expense.aggregate({ where: { reference: REFERENCE }, _sum: { amount: true }, _count: true });
  console.log(`Imported ${after._count} expenses, ₹${after._sum.amount}. Partners set to 50/50.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
