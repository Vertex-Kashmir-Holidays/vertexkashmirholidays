// "Paid by" on an expense: one of the partners (their investment) or, when
// empty, the business account. Only the partners invest in the business.
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const paidByFields = {
  /** A partner's User id; "" / null = the business account. */
  paidById: z.string().max(40).optional().nullable(),
};

export async function resolvePaidBy(v: {
  paidById?: string | null;
}): Promise<{ paidById: string | null } | { error: string }> {
  if (v.paidById) {
    const partner = await prisma.user.findFirst({
      where: { id: v.paidById, partnerSharePct: { not: null } },
      select: { id: true },
    });
    if (!partner) return { error: "Paid by must be one of the business partners." };
    return { paidById: partner.id };
  }
  return { paidById: null };
}

/** Partners for pickers/labels: users with a partner share. */
export function getPartners() {
  return prisma.user.findMany({
    where: { partnerSharePct: { not: null } },
    select: { id: true, name: true, email: true, partnerSharePct: true },
    orderBy: { name: "asc" },
  });
}
