"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { Check, MapPin, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_PREFERRED_HOTELS } from "@/lib/b2b/requestSchema";
import { NewB2bRequestButton } from "./NewB2bRequestButton";

export interface AgentHotel {
  id: string;
  hotelName: string;
  location: string;
  images: string[];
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
  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm transition",
        selected ? "border-primary ring-2 ring-primary/25" : "border-border",
      )}
    >
      <div className="relative h-48 overflow-hidden bg-muted">
        <Image
          src={hotel.images[active] ?? hotel.images[0]}
          alt="Hotel photo"
          fill
          sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover"
        />
        {hotel.images.length > 1 && (
          <div className="absolute bottom-2 right-2 flex gap-1.5">
            {hotel.images.map((src, i) => (
              <button
                key={src}
                type="button"
                aria-label={`Photo ${i + 1}`}
                onClick={() => setActive(i)}
                className={cn(
                  "relative h-11 w-11 overflow-hidden rounded-lg border-2 shadow",
                  i === active ? "border-white" : "border-white/40 opacity-80",
                )}
              >
                <Image src={src} alt="" fill sizes="44px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-[15px] font-bold leading-snug text-foreground">{hotel.hotelName}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            {hotel.location}
          </p>
        </div>
        {canRequest && (
          <button
            type="button"
            onClick={onToggle}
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
    </article>
  );
}
