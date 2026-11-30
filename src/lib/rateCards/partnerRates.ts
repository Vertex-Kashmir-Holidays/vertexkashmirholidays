// Rate-card hotel rows taken from Hotel Partners (HotelSupplier). The rate card
// stays a self-contained season snapshot — these figures are copied in when a
// hotel is added (or "Update rates from Hotel Partners" is pressed), never
// read live. No server-only imports (the editor uses it).
import { effectiveRate, getDeluxeMapRate, getMinMapRate, hotelDataSchema } from "@/lib/hotelSuppliers/schema";

/** What a rate-card hotel row needs from a Hotel Partners record. */
export interface PartnerHotelOption {
  id: string;
  hotelName: string;
  destination: string; // HotelSupplier.destination, e.g. "Gulmarg / Tangmarg"
  /** Deluxe room MAP (GST applied), else the cheapest room's MAP — null if no rate. */
  perNight: number | null;
  extraBed: number | null;
  childNoBed: number | null;
  familyRoom: number | null;
}

/** Rate-card location → Hotel Partners destination ("Dal Lake" stays are houseboats). */
const DESTINATION_ALIASES: Record<string, string> = {
  "dal lake": "houseboats",
  houseboat: "houseboats",
  gulmarg: "gulmarg / tangmarg",
  tangmarg: "gulmarg / tangmarg",
};

export function partnerDestinationFor(location: string): string {
  const l = location.trim().toLowerCase();
  return DESTINATION_ALIASES[l] ?? l;
}

/** Hotels whose Hotel Partners destination matches a rate-card location. */
export function partnersForLocation(options: PartnerHotelOption[], location: string): PartnerHotelOption[] {
  const dest = partnerDestinationFor(location);
  return options.filter((o) => o.destination.trim().toLowerCase() === dest);
}

/** A HotelSupplier row → the figures a rate-card hotel row takes (GST applied). */
export function toPartnerOption(row: { id: string; hotelName: string; destination: string; data: unknown }): PartnerHotelOption {
  const parsed = hotelDataSchema.safeParse(row.data);
  const rate = parsed.success ? effectiveRate(parsed.data.rate) : null;
  const mapOf = (re: RegExp) => rate?.rooms.find((r) => re.test(r.roomType))?.map ?? null;
  return {
    id: row.id,
    hotelName: row.hotelName.trim(),
    destination: row.destination,
    perNight: getDeluxeMapRate(rate) ?? getMinMapRate(rate),
    extraBed: mapOf(/extra/i),
    childNoBed: mapOf(/\bcnb\b|child/i),
    familyRoom: mapOf(/family/i),
  };
}
