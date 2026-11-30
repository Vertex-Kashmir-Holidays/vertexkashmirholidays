"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PackageRateTierItem {
  key: string;
  label: string;
  /** "3N Srinagar · 1N Pahalgam · 1N Dal Lake" */
  route: string;
  /** "₹26,500" — shown on the closed row so agents can compare at a glance. */
  basePrice: string;
  body: ReactNode;
}

/** Package Rates categories as an accordion — one open at a time (the first
 *  to begin with), so the page stays short and the open category gets the focus. */
export function PackageRateTiers({ items }: { items: PackageRateTierItem[] }) {
  const [open, setOpen] = useState<string | null>(items[0]?.key ?? null);
  return (
    <div className="space-y-3">
      {items.map((t) => {
        const isOpen = open === t.key;
        return (
          <section key={t.key} className="overflow-hidden rounded-2xl border border-border bg-card">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : t.key)}
              aria-expanded={isOpen}
              className={cn(
                "flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left transition hover:bg-muted/50",
                isOpen && "border-b border-border",
              )}
            >
              <span className="font-display text-lg font-bold text-foreground">{t.label}</span>
              {t.route && <span className="text-[12px] text-muted-foreground">{t.route}</span>}
              <span className="ml-auto flex items-center gap-2">
                <span className="text-[12px] text-muted-foreground">from</span>
                <span className="font-display text-base font-bold tabular-nums text-foreground">{t.basePrice}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", isOpen ? "rotate-180" : "")} />
              </span>
            </button>
            {isOpen && t.body}
          </section>
        );
      })}
    </div>
  );
}
