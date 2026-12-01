-- Finance: who paid each expense (partner investment), recurring vs one-time
-- categories, partner shares and monthly targets.
ALTER TABLE "User" ADD COLUMN "partnerSharePct" DOUBLE PRECISION;

ALTER TABLE "ExpenseCategory" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'RECURRING';

ALTER TABLE "Expense" ADD COLUMN "paidById" TEXT;
ALTER TABLE "Expense" ADD COLUMN "paidByName" TEXT;
CREATE INDEX "Expense_paidById_idx" ON "Expense"("paidById");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "FinanceTarget" (
    "month" TEXT NOT NULL,
    "bookings" INTEGER,
    "netProfit" DOUBLE PRECISION,
    "updatedByName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceTarget_pkey" PRIMARY KEY ("month")
);
