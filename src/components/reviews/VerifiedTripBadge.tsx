import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";

// "Verified trip · Mumbai · Jan 2027" — shown only on reviews written for a
// finished booking (label built by verifiedTripLabel in src/lib/reviews.ts).
// Shared by every public review/testimonial card.
export function VerifiedTripBadge({
  label,
  className,
}: {
  label: string | null;
  className?: string;
}) {
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-400",
        className,
      )}
    >
      <BadgeCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
      {label}
    </span>
  );
}
