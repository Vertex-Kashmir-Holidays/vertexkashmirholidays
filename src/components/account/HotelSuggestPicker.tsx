"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { MAX_PREFERRED_HOTELS } from "@/lib/b2b/requestSchema";

interface PickerHotel {
  id: string;
  hotelName: string;
  location: string;
}

const inputClass =
  "w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

/**
 * Agent picks hotels to suggest on a request — the same showOnWebsite list as
 * /account/hotels (fetched from the public, robots-blocked hotels API; only
 * name and location are used here).
 */
export function HotelSuggestPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [hotels, setHotels] = useState<PickerHotel[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/hotel-suppliers/public")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: PickerHotel[]) =>
        setHotels(rows.map(({ id, hotelName, location }) => ({ id, hotelName, location }))),
      )
      .catch(() => {});
  }, []);

  const byId = useMemo(() => new Map(hotels.map((h) => [h.id, h])), [hotels]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return hotels
      .filter(
        (h) =>
          !value.includes(h.id) &&
          (h.hotelName.toLowerCase().includes(q) || h.location.toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [hotels, query, value]);

  const full = value.length >= MAX_PREFERRED_HOTELS;

  return (
    <div className="mt-1.5 space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => {
            const h = byId.get(id);
            return (
              <span
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 py-1 pl-3 pr-1 text-xs font-semibold text-foreground"
              >
                <span className="truncate">
                  {h ? `${h.hotelName} · ${h.location}` : "Loading…"}
                </span>
                <button
                  type="button"
                  aria-label="Remove hotel"
                  onClick={() => onChange(value.filter((x) => x !== id))}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full hover:bg-primary/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          disabled={full}
          placeholder={full ? `Up to ${MAX_PREFERRED_HOTELS} hotels` : "Search hotel or location"}
          className={inputClass + " pl-9 disabled:opacity-60"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg">
            {matches.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...value, h.id]);
                    setQuery("");
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <span className="truncate font-semibold text-foreground">{h.hotelName}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" />
                    {h.location}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
