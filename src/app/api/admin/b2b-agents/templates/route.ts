import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { buildRatesUpdateTemplate } from "@/lib/rateCards/b2b";
import type { B2bMessageTemplate } from "@/lib/b2b/communication";

export const dynamic = "force-dynamic";

/** Compose-dialog templates built from live data — today the "Updated package
 *  rates" email from the active rate card (reused for every price update). */
export async function GET() {
  const guard = await requirePermission("b2bAgents", "edit");
  if (guard instanceof NextResponse) return guard;
  const rates = await buildRatesUpdateTemplate();
  const templates: B2bMessageTemplate[] = rates ? [rates] : [];
  return NextResponse.json({ templates });
}
