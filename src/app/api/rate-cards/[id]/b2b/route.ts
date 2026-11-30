import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { parseJsonBody } from "@/lib/api/route-helpers";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({ visible: z.boolean() });

/**
 * Show / hide this card to B2B agents (/account/package-rates). Agents only
 * ever see it while it is also ACTIVE and inside its dates. Switching it on
 * again re-arms the one-time expiry alert to admins.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await requirePermission("rateCards", "edit");
  if (guard instanceof NextResponse) return guard;
  const { id } = await params;

  const body = await parseJsonBody(req);
  if (!body.ok) return body.response;
  const parsed = bodySchema.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 422 });

  const card = await prisma.rateCard.findUnique({ where: { id }, select: { id: true } });
  if (!card) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.rateCard.update({
    where: { id },
    data: { b2bVisible: parsed.data.visible, ...(parsed.data.visible ? { b2bExpiryNotifiedAt: null } : {}) },
  });
  return NextResponse.json({ visible: parsed.data.visible });
}
