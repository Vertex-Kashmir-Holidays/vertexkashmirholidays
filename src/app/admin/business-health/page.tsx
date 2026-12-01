import type { Metadata } from "next";
import { requireModuleView } from "@/lib/admin/moduleGuard";
import { can } from "@/lib/permissions";
import { getBusinessHealth } from "@/lib/finance/businessHealth";
import { BusinessHealthClient } from "@/components/admin/finance/BusinessHealthClient";

export const metadata: Metadata = { title: "Business Health — Admin" };
export const dynamic = "force-dynamic";

/** Investment vs profit vs loss, break-even and monthly targets (Finance). */
export default async function AdminBusinessHealthPage() {
  const guard = await requireModuleView("finance");
  if (!guard.ok) return guard.page;
  const [health, canEdit] = await Promise.all([getBusinessHealth(), can(guard.role, "finance", "edit")]);
  return <BusinessHealthClient health={health} canEdit={canEdit} />;
}
