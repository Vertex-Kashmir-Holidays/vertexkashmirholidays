import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getB2bRateCard } from "@/lib/rateCards/b2b";
import { b2bRatesPdfResponse } from "@/lib/rateCards/pdf";

export const dynamic = "force-dynamic";

/** Agents: the Package Rates page as a PDF — same visibility rules as the page. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.agencyStatus !== "ACTIVE") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const card = await getB2bRateCard();
  if (!card) return NextResponse.json({ error: "Package rates are being updated." }, { status: 404 });
  return b2bRatesPdfResponse(card, req.nextUrl.searchParams.get("inline") === "1");
}
