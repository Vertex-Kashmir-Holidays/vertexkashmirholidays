"use client";

// Shown inside the CRM shell (sidebar + header stay) when an admin page calls
// notFound() — e.g. a lead, booking or B2B request that was deleted. Without
// this, Next.js falls back to the public site's 404, which looks like the CRM
// itself broke.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, FileQuestion, LayoutDashboard } from "lucide-react";

// First path segment after /admin → what the record is + where its list lives.
const SECTIONS: Record<string, { item: string; list: string }> = {
  leads: { item: "lead", list: "Leads" },
  "b2b-requests": { item: "B2B request", list: "B2B Requests" },
  "b2b-bookings": { item: "B2B booking", list: "B2B Bookings" },
  "b2b-agents": { item: "B2B agent", list: "B2B Agents" },
  "b2b-itineraries": { item: "B2B itinerary", list: "B2B Requests" },
  bookings: { item: "booking", list: "Bookings" },
  itinerary: { item: "itinerary", list: "Itineraries" },
  proposals: { item: "proposal", list: "Proposals" },
  packages: { item: "package", list: "Packages" },
  "rate-cards": { item: "rate card", list: "Rate Cards" },
  "hotel-suppliers": { item: "hotel", list: "Hotel Rates" },
  employees: { item: "employee", list: "Employees" },
  users: { item: "user", list: "Users" },
  blogs: { item: "blog post", list: "Blogs" },
  destinations: { item: "destination", list: "Destinations" },
  activities: { item: "activity", list: "Activities" },
  adventures: { item: "adventure", list: "Adventures" },
  offers: { item: "offer", list: "Occasion Offers" },
  careers: { item: "job opening", list: "Careers" },
  banners: { item: "banner", list: "Banners" },
  faqs: { item: "FAQ", list: "FAQs" },
  "offline-conversions": { item: "conversion", list: "Offline Conversions" },
};

export default function AdminNotFound() {
  const segment = (usePathname() ?? "").split("/")[2] ?? "";
  const section = SECTIONS[segment];
  // B2B itineraries live under their request; everything else has its own list.
  const listHref = segment === "b2b-itineraries" ? "/admin/b2b-requests" : segment ? `/admin/${segment}` : "/admin/dashboard";
  const item = section?.item ?? "page";

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <FileQuestion className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-bold text-foreground">This {item} doesn’t exist</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          It may have been deleted{segment === "b2b-requests" ? " by the agent" : ""}, or the link is wrong. Nothing else is
          affected.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {section && (
            <Link
              href={listHref}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:brightness-110"
            >
              <ArrowLeft className="h-4 w-4" /> Back to {section.list}
            </Link>
          )}
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
