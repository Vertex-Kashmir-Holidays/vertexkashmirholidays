import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const schema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month."),
  bookings: z.coerce.number().int().min(0).max(10_000).nullable(),
  netProfit: z.coerce.number().min(-100_000_000).max(100_000_000).nullable(),
});

/** Set (or clear, both null) the monthly target shown on Business Health. */
export async function PUT(req: NextRequest) {
  const guard = await requirePermission("finance", "edit");
  if (guard instanceof NextResponse) return guard;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid target" }, { status: 422 });
  }
  const { month, bookings, netProfit } = parsed.data;
  if (bookings === null && netProfit === null) {
    await prisma.financeTarget.deleteMany({ where: { month } });
    return NextResponse.json({ ok: true, cleared: true });
  }
  const updatedByName = (guard.user.name ?? guard.user.email) as string;
  const target = await prisma.financeTarget.upsert({
    where: { month },
    create: { month, bookings, netProfit, updatedByName },
    update: { bookings, netProfit, updatedByName },
  });
  return NextResponse.json(target);
}
