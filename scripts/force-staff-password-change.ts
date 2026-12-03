// One-time: every active staff member must set a new password at their next sign-in.
// Customers and B2B agents are not touched. Passwords themselves are not changed.
// Run just BEFORE deploying the auth hardening: the deploy signs everyone out, and the
// flag is read at sign-in.
//
//   DATABASE_URL=... npx tsx scripts/force-staff-password-change.ts           (preview)
//   DATABASE_URL=... npx tsx scripts/force-staff-password-change.ts --apply

import { PrismaClient } from "@prisma/client";
import { STAFF_ROLES } from "../src/lib/rbac";

const prisma = new PrismaClient();

async function main() {
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database()::text AS db`;
  const where = { role: { in: [...STAFF_ROLES] }, deletedAt: null };
  const staff = await prisma.user.findMany({
    where,
    select: { email: true, role: true, mustChangePassword: true },
    orderBy: { role: "asc" },
  });
  console.log(`Database: ${db}`);
  console.table(staff);

  if (!process.argv.includes("--apply")) {
    console.log("Preview only. Add --apply to mark these accounts.");
    return;
  }
  const { count } = await prisma.user.updateMany({ where, data: { mustChangePassword: true } });
  console.log(`Marked ${count} staff accounts.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
