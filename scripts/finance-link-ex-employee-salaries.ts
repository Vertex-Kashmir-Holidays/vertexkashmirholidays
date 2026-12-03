// One-off (2026-12-01): the three ex-employee salaries in the imported Expense
// Tracker were paid outside Payroll, as per attendance. Record each as a PAID
// SalaryRecord (month, salary, paid/absent days, absence deduction → net = what
// was paid) and link the tracker expense to it (employeeId + salaryRecordId).
// Finance then counts the cost once via the SalaryRecord, the expense keeps the
// partner who paid it (their investment), and the salary shows in HR history.
// Run after scripts/finance-import-expense-tracker.ts. Safe to re-run.
//
// Run: DATABASE_URL=<target> npx tsx scripts/finance-link-ex-employee-salaries.ts [--apply]
import { PrismaClient } from "@prisma/client";
import { computeNetSalary } from "@/lib/salary/compute";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const REFERENCE = "Expense Tracker import";
const FAROOQ = "cmqp7ekfo00014o1o8bqqtp3m";
const SHAFI = "cmqt9z6nv0000le04dub8tdme";

const SALARIES = [
  {
    employeeId: "cmsr3siaf000cjg04mcusuydo", // Asiya Xehra — joined 4 Aug, left 13 Sep
    expense: { date: "2026-09-15", description: "Asiya Akhter - Magam Madam Salary", amount: 5000 },
    salaryMonth: "2026-08",
    monthlySalary: 5000,
    paidDays: 31,
    absentDays: 0,
    deductions: 0,
    paidBy: FAROOQ,
    note: "Paid outside payroll as per attendance — covers 4 Aug to 13 Sep 2026 (left 13 Sep)",
  },
  {
    employeeId: "cmtnzbf590000l704uxko7pmy", // Sana — joined 1 Sep, left 3 Oct
    expense: { date: "2026-10-03", description: "Sana Salary - September", amount: 5000 },
    salaryMonth: "2026-09",
    monthlySalary: 7000,
    paidDays: 21.5,
    absentDays: 8.5,
    deductions: 2000,
    paidBy: FAROOQ,
    note: "Paid outside payroll as per attendance — ₹2,000 deducted for absent days",
  },
  {
    employeeId: "cmtnzg4fq0000jr046k4rvv5p", // Shazia Fayaz — left 14 Oct (Aug paid in payroll)
    expense: { date: "2026-12-01", description: "Shazia Salary", amount: 3000 },
    salaryMonth: "2026-09",
    monthlySalary: 4000,
    paidDays: 22.5,
    absentDays: 7.5,
    deductions: 1000,
    paidBy: SHAFI,
    note: "Paid outside payroll as per attendance — ₹1,000 deducted for absent days",
  },
];

async function main() {
  const partners = await prisma.user.findMany({ where: { id: { in: [FAROOQ, SHAFI] } }, select: { id: true, name: true } });
  const partnerName = new Map(partners.map((p) => [p.id, p.name ?? ""]));

  for (const s of SALARIES) {
    const employee = await prisma.user.findUnique({ where: { id: s.employeeId }, select: { id: true, name: true, email: true } });
    if (!employee) {
      console.log(`skip  ${s.expense.description}: employee not in this database`);
      continue;
    }
    const date = new Date(`${s.expense.date}T00:00:00.000Z`);
    const expense = await prisma.expense.findFirst({
      where: { reference: REFERENCE, description: s.expense.description, amount: s.expense.amount, date, deletedAt: null },
      select: { id: true, salaryRecordId: true, paidById: true },
    });
    if (!expense) {
      console.log(`skip  ${employee.name}: tracker expense not found (run the tracker import first)`);
      continue;
    }
    if (expense.salaryRecordId) {
      console.log(`ok    ${employee.name} ${s.salaryMonth}: already linked`);
      continue;
    }
    const clash = await prisma.salaryRecord.findUnique({
      where: { employeeId_salaryMonth: { employeeId: s.employeeId, salaryMonth: s.salaryMonth } },
      select: { id: true, status: true, netSalary: true },
    });
    if (clash) {
      console.log(`STOP  ${employee.name} ${s.salaryMonth}: payroll already has this month (${clash.status} ₹${clash.netSalary}) — not touched`);
      continue;
    }
    const netSalary = computeNetSalary({
      monthlySalary: s.monthlySalary,
      commission: 0,
      commissionAdjustment: 0,
      deductions: s.deductions,
    });
    if (netSalary !== s.expense.amount) throw new Error(`${employee.name}: net ₹${netSalary} ≠ paid ₹${s.expense.amount}`);

    console.log(
      `${APPLY ? "write" : "would"} ${employee.name} ${s.salaryMonth}: ₹${s.monthlySalary} − ₹${s.deductions} (absent ${s.absentDays}d) = ₹${netSalary}, paid ${s.expense.date} by ${partnerName.get(s.paidBy)}`,
    );
    if (!APPLY) continue;

    await prisma.$transaction(async (tx) => {
      const record = await tx.salaryRecord.create({
        data: {
          employeeId: s.employeeId,
          salaryMonth: s.salaryMonth,
          monthlySalary: s.monthlySalary,
          paidDays: s.paidDays,
          absentDays: s.absentDays,
          deductions: s.deductions,
          netSalary,
          status: "PAID",
          paidAt: date,
          paidById: s.paidBy,
          paymentReference: s.note,
        },
      });
      await tx.expense.update({
        where: { id: expense.id },
        data: { employeeId: s.employeeId, salaryRecordId: record.id, paidById: expense.paidById ?? s.paidBy },
      });
      await tx.auditLog.create({
        data: {
          action: "SALARY_PAID",
          targetUserId: employee.id,
          targetUserName: employee.name,
          targetUserEmail: employee.email,
          performedById: s.paidBy,
          performedByName: partnerName.get(s.paidBy) ?? "Partner",
          metadata: { salaryRecordId: record.id, salaryMonth: s.salaryMonth, paymentReference: s.note, source: "Expense Tracker import" },
        },
      });
    });
  }
  if (!APPLY) console.log("Dry run — pass --apply to write.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
