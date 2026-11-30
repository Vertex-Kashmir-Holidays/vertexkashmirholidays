import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { getB2bRateCardById } from "@/lib/rateCards/b2b";
import { b2bRatesPdfResponse } from "@/lib/rateCards/pdf";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Staff: the B2B rates PDF of any card (share it with an agent directly) —
 *  B2B prices and hotels only, whether or not agents can see the card yet. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await requirePermission("rateCards", "view");
  if (guard instanceof NextResponse) return guard;
  const { id } = await params;
  const card = await getB2bRateCardById(id);
  if (!card) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return b2bRatesPdfResponse(card, req.nextUrl.searchParams.get("inline") === "1");
}
