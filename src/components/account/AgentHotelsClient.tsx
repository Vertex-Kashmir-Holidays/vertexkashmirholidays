"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { BadgeCheck, Check, MapPin, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_PREFERRED_HOTELS } from "@/lib/b2b/requestSchema";
import { formatHotelRating } from "@/lib/hotelSuppliers/schema";
import { NewB2bRequestButton } from "./NewB2bRequestButton";

export interface AgentHotel {
  id: string;
  hotelName: string;
  location: string;
  images: string[];
  rating: string | null;
  /** Hotel's Google Maps / Business listing — card and name open it. */
  googleUrl: string | null;
}

const inputClass =
  "w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

export function AgentHotelsClient({ hotels, canRequest }: { hotels: AgentHotel[]; canRequest: boolean }) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const locations = useMemo(
    () => [...new Set(hotels.map((h) => h.location))].sort((a, b) => a.localeCompare(b)),
    [hotels],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hotels.filter(
      (h) =>
        (!location || h.location === location) &&
        (!q || h.hotelName.toLowerCase().includes(q) || h.location.toLowerCase().includes(q)),
    );
  }, [hotels, query, location]);

  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length >= MAX_PREFERRED_HOTELS ? s : [...s, id],
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-[1_1_14rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            placeholder="Search hotels"
            className={cn(inputClass, "pl-9")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Location"
          className={cn(inputClass, "w-auto flex-[0_1_12rem]")}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        >
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        {filtered.length} of {hotels.length} hotels
        {canRequest && " · tap Suggest to add hotels to a new request"}
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card px-5 py-12 text-center text-sm text-muted-foreground">
          No hotels match your filters.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((h) => (
            <HotelCard
              key={h.id}
              hotel={h}
              canRequest={canRequest}
              selected={selected.includes(h.id)}
              onToggle={() => toggle(h.id)}
            />
          ))}
        </div>
      )}

      {canRequest && selected.length > 0 && (
        <div className="sticky bottom-20 z-30 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 shadow-lg lg:bottom-4">
          <span className="text-sm font-semibold text-foreground">
            {selected.length} hotel{selected.length > 1 ? "s" : ""} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected([])}
              className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-foreground transition hover:bg-muted"
            >
              Clear
            </button>
            <NewB2bRequestButton
              label="New Request"
              initialHotelIds={selected}
              onCreated={() => setSelected([])}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function HotelCard({
  hotel,
  canRequest,
  selected,
  onToggle,
}: {
  hotel: AgentHotel;
  canRequest: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const [active, setActive] = useState(0);
  const openGoogle = () => {
    if (hotel.googleUrl) window.open(hotel.googleUrl, "_blank", "noopener,noreferrer");
  };
  return (
    <article
      onClick={openGoogle}
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm transition",
        hotel.googleUrl && "cursor-pointer hover:border-primary/40",
        selected ? "border-primary ring-2 ring-primary/25" : "border-border",
      )}
    >
      {/* Discourage saving photos: no right-click / long-press menu, no drag,
          and a transparent layer over the photo so a long-press never hits
          the <img> itself. (Can't fully stop screenshots or dev tools.) */}
      <div
        className="relative h-48 select-none overflow-hidden bg-muted [-webkit-touch-callout:none]"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        <Image
          src={hotel.images[active] ?? hotel.images[0]}
          alt="Hotel photo"
          fill
          draggable={false}
          sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="pointer-events-none object-cover"
        />
        <div className="absolute inset-0" aria-hidden />
        <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
          <BadgeCheck className="h-2.5 w-2.5" />
          Verified
        </span>
        {hotel.images.length > 1 && (
          // Stacked down the right edge from the top, clear of the Vertex
          // watermark in the bottom-right corner.
          <div className="absolute right-2 top-2 flex flex-col gap-1.5">
            {hotel.images.map((src, i) => (
              <button
                key={src}
                type="button"
                aria-label={`Photo ${i + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setActive(i);
                }}
                className={cn(
                  "relative h-10 w-10 overflow-hidden rounded-lg border-2 shadow",
                  i === active ? "border-white" : "border-white/40 opacity-80",
                )}
              >
                <Image
                  src={src}
                  alt=""
                  fill
                  draggable={false}
                  sizes="40px"
                  className="pointer-events-none object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="p-4">
        {hotel.googleUrl ? (
          <a
            href={hotel.googleUrl}
            target="_blank"
            rel="nofollow noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="block text-[15px] font-bold leading-snug text-foreground hover:text-primary hover:underline"
          >
            {hotel.hotelName}
          </a>
        ) : (
          <p className="text-[15px] font-bold leading-snug text-foreground">{hotel.hotelName}</p>
        )}
        {/* Location (+ rating) on the left, Suggest on the same line at the right. */}
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{hotel.location}</span>
            </p>
            {hotel.rating && (
              <p className="mt-1 text-xs font-semibold text-gold">{formatHotelRating(hotel.rating)}</p>
            )}
          </div>
          {canRequest && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              aria-pressed={selected}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition",
                selected
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-foreground hover:bg-muted",
              )}
            >
              {selected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {selected ? "Suggested" : "Suggest"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
