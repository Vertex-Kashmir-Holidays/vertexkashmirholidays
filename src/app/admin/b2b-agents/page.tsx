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

  // Agents with bookings first, then those with requests; newest first within
  // each (the query order). Sorted here because the booking count is filtered.
  agents.sort((a, b) => b._count.bookings - a._count.bookings || b._count.b2bRequests - a._count.b2bRequests);

  return <B2bAgentsClient initialAgents={agents} />;
}
