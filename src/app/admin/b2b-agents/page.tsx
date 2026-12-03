import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { B2bAgentsClient } from "@/components/admin/b2b/B2bAgentsClient";

export const metadata: Metadata = { title: "B2B Agents — Admin" };
export const dynamic = "force-dynamic";

export default async function AdminB2bAgentsPage() {
  const agents = await prisma.user.findMany({
    where: { agencyStatus: { not: null }, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      agencyStatus: true,
      agencyName: true,
      agencyLogoUrl: true,
      agencyWebsite: true,
      agencyRegistrationNumber: true,
      agencyGstin: true,
      agencyState: true,
      createdAt: true,
      _count: {
        select: {
          b2bRequests: true,
          bookings: { where: { deletedAt: null } },
        },
      },
    },
  });

  // Open requests (Pending / In Progress) per agent — the list column.
  const open = await prisma.lead.groupBy({
    by: ["b2bAgentId"],
    where: { b2bAgentId: { in: agents.map((a) => a.id) }, status: { in: ["NEW", "IN_PROGRESS"] } },
    _count: { _all: true },
  });
  const openBy = new Map(open.map((r) => [r.b2bAgentId, r._count._all]));
  const rows = agents.map((a) => ({ ...a, activeRequests: openBy.get(a.id) ?? 0 }));

  // Agents with bookings first, then those with open requests; newest first
  // within each (the query order). Sorted here because the counts are filtered.
  rows.sort((a, b) => b._count.bookings - a._count.bookings || b.activeRequests - a.activeRequests);

  return <B2bAgentsClient initialAgents={rows} />;
}
