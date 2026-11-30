// Written package content that goes with the B2B rate card — day-wise
// itineraries, inclusions / exclusions, good-to-know points and the 5 Star
// "on request" note. Same wording as the Winter B2B rate-card artifacts, so
// the PDF, the Package Rates page and any shared page say the same thing.
// No server-only imports (client components use it too).

export interface ItineraryDay {
  title: string;
  body: string;
  highlights: string[];
  /** Where the night is spent — matches a rate-card stay location; null = tour ends. */
  overnight: string | null;
}

const ARRIVAL: ItineraryDay = {
  title: "Arrival in Srinagar · Local Sightseeing",
  body: "Pickup from Srinagar Airport, Srinagar Railway Station (Nowgam) or Srinagar Bus Stand (Pantha Chowk) and transfer to the hotel. Check in and rest. Afternoon visit to the Mughal Gardens — Nishat Bagh & Shalimar Bagh — and Hazratbal Shrine, then the Dal Lake boulevard at sunset.",
  highlights: ["Mughal Gardens", "Hazratbal", "Dal Lake boulevard"],
  overnight: "Srinagar",
};
const GULMARG_DAY: ItineraryDay = {
  title: "Srinagar → Gulmarg → Srinagar",
  body: "Day excursion to Gulmarg (52 km, 1.5 hr). Drung waterfall and the Tangmarg → Gulmarg chained SUV (weather-dependent, esp. Jan – Feb) on request. Gulmarg Gondola Phase 1 & 2 with the Activities option (Phase 2 weather permitting). Return to Srinagar.",
  highlights: ["Drung waterfall", "Gulmarg snow slopes", "Gondola Phase 1 & 2"],
  overnight: "Srinagar",
};
const SONAMARG_DAY: ItineraryDay = {
  title: "Srinagar → Sonamarg → Srinagar",
  body: "Day excursion to Sonamarg (80 km, 2.5 hr) along the Sindh river. Thajiwas Glacier / Zero Point by Sonamarg union vehicle on request, subject to road opening. Return to Srinagar in the evening.",
  highlights: ["Sindh valley", "Thajiwas Glacier", "Zero Point"],
  overnight: "Srinagar",
};
const PAHALGAM_STAY: ItineraryDay = {
  title: "Srinagar → Pahalgam · Sightseeing",
  body: "Check out and drive to Pahalgam (95 km, 3 hr) via the Pampore saffron fields. Afternoon visit to Aru Valley, Betaab Valley and Chandanwari by Pahalgam ABC union cab with the Union Cab option (only union vehicles run these routes). Evening by the Lidder river.",
  highlights: ["Saffron fields", "Aru & Betaab Valley", "Chandanwari"],
  overnight: "Pahalgam",
};
const DEPARTURE: ItineraryDay = {
  title: "Departure",
  body: "Check out from the houseboat after breakfast and drop at Srinagar Airport, Srinagar Railway Station (Nowgam) or Srinagar Bus Stand (Pantha Chowk) for the onward journey.",
  highlights: [],
  overnight: null,
};
const SHIKARA_HOUSEBOAT = "Check in to the Dal Lake houseboat. Evening Shikara ride past the floating gardens with the Activities option.";

/** 3N Srinagar · 1N Pahalgam · 1N houseboat — Gulmarg & Sonamarg as day trips. */
const ROUTE_SR3_PH1: ItineraryDay[] = [
  ARRIVAL,
  GULMARG_DAY,
  SONAMARG_DAY,
  { ...PAHALGAM_STAY, body: PAHALGAM_STAY.body.replace(" via the Pampore saffron fields", "") , highlights: ["Aru Valley", "Betaab Valley", "Chandanwari"] },
  {
    title: "Pahalgam → Srinagar Houseboat",
    body: `Check out and drive back to Srinagar, stopping at the Pampore saffron fields and Awantipora ruins. ${SHIKARA_HOUSEBOAT}`,
    highlights: ["Saffron fields", "Awantipora ruins", "Shikara at sunset"],
    overnight: "Dal Lake",
  },
  DEPARTURE,
];

/** 2N Srinagar · 1N Pahalgam · 1N Gulmarg · 1N houseboat. */
const ROUTE_SR2_PH1_GM1: ItineraryDay[] = [
  ARRIVAL,
  SONAMARG_DAY,
  PAHALGAM_STAY,
  {
    title: "Pahalgam → Gulmarg",
    body: "Check out and drive to Gulmarg via Srinagar (145 km, 4.5 hr). Drung waterfall and the Tangmarg → Gulmarg chained SUV (weather-dependent, esp. Jan – Feb) on request. Check in and evening in the snow meadows.",
    highlights: ["Drung waterfall", "Gulmarg snow meadows"],
    overnight: "Gulmarg",
  },
  {
    title: "Gulmarg Gondola → Srinagar Houseboat",
    body: `Morning Gulmarg Gondola Phase 1 (Kongdoori) and Phase 2 (Apharwat, weather permitting) with the Activities option. Drive back to Srinagar (52 km, 1.5 hr). ${SHIKARA_HOUSEBOAT}`,
    highlights: ["Gondola Phase 1 & 2", "Shikara at sunset"],
    overnight: "Dal Lake",
  },
  DEPARTURE,
];

/** 3N Srinagar · 1N Gulmarg · 1N houseboat — Sonamarg & Pahalgam as day trips. */
const ROUTE_SR3_GM1: ItineraryDay[] = [
  ARRIVAL,
  SONAMARG_DAY,
  {
    title: "Srinagar → Pahalgam → Srinagar",
    body: "Day excursion to Pahalgam (95 km, 3 hr) via the Pampore saffron fields. Aru Valley, Betaab Valley and Chandanwari by Pahalgam ABC union cab with the Union Cab option (only union vehicles run these routes). Return to Srinagar in the evening.",
    highlights: ["Saffron fields", "Aru & Betaab Valley", "Chandanwari"],
    overnight: "Srinagar",
  },
  {
    title: "Srinagar → Gulmarg",
    body: "Drive to Gulmarg (52 km, 1.5 hr) via the Drung waterfall. Tangmarg → Gulmarg chained SUV (weather-dependent, esp. Jan – Feb) on request. Check in and evening in the snow meadows.",
    highlights: ["Drung waterfall", "Gulmarg snow meadows"],
    overnight: "Gulmarg",
  },
  {
    title: "Gulmarg Gondola → Srinagar Houseboat",
    body: `Morning Gulmarg Gondola Phase 1 (Kongdoori) and Phase 2 (Apharwat, weather permitting) with the Activities option. Drive back to Srinagar (52 km, 1.5 hr). ${SHIKARA_HOUSEBOAT}`,
    highlights: ["Gondola Phase 1 & 2", "Shikara at sunset"],
    overnight: "Dal Lake",
  },
  DEPARTURE,
];

const key = (stay: { location: string; nights: number }[]) =>
  stay
    .filter((s) => s.nights > 0)
    .map((s) => `${s.location.trim().toLowerCase()}${s.nights}`)
    .sort()
    .join("|");

const ROUTES: Record<string, { summary: string; days: ItineraryDay[] }> = {
  [key([{ location: "Srinagar", nights: 3 }, { location: "Pahalgam", nights: 1 }, { location: "Dal Lake", nights: 1 }])]: {
    summary: "Gulmarg & Sonamarg as day excursions. Comfortable pace, private vehicle.",
    days: ROUTE_SR3_PH1,
  },
  [key([
    { location: "Srinagar", nights: 2 },
    { location: "Pahalgam", nights: 1 },
    { location: "Gulmarg", nights: 1 },
    { location: "Dal Lake", nights: 1 },
  ])]: { summary: "Gulmarg night included, Sonamarg as a day excursion. Comfortable pace, private vehicle.", days: ROUTE_SR2_PH1_GM1 },
  [key([{ location: "Srinagar", nights: 3 }, { location: "Gulmarg", nights: 1 }, { location: "Dal Lake", nights: 1 }])]: {
    summary: "Gulmarg night included, Sonamarg & Pahalgam as day excursions. Comfortable pace, private vehicle.",
    days: ROUTE_SR3_GM1,
  },
};

/** The day-wise itinerary for a tier's night split, or null when no written route fits it. */
export function itineraryFor(stay: { location: string; nights: number }[]): { summary: string; days: ItineraryDay[] } | null {
  return ROUTES[key(stay)] ?? null;
}

/** "Dal Lake" stays are the houseboat night. */
export const stayLabel = (location: string) => (location.trim().toLowerCase() === "dal lake" ? "Dal Lake Houseboat" : location);

export function mealsFor(dayIndex: number, dayCount: number): string {
  if (dayIndex === 0) return "Dinner";
  if (dayIndex === dayCount - 1) return "Breakfast";
  return "Breakfast, Dinner";
}

export const VEHICLE_LINE = "Sedan for 2 persons (Ertiga / Innova for bigger groups)";

export const RECOMMENDED_NOTE =
  "This is our recommended and most popular itinerary. Days and nights can be increased or decreased as per your client's plan, and we will share the package cost accordingly.";

export const INCLUSIONS = [
  "Hotel and houseboat stay on MAP (breakfast + dinner) as per the night split.",
  "Private vehicle for all days — Sedan for 2 persons, larger vehicle for bigger groups.",
  "Pickup & drop at Srinagar Airport, Srinagar Railway Station (Nowgam) or Srinagar Bus Stand (Pantha Chowk), and all sightseeing as per the day-wise itinerary.",
  "Extra bed with MAP where a third person shares a room (quoted with the group size).",
  "5% GST — all package prices are GST inclusive.",
];

export const ADD_ON_INCLUSIONS = [
  { label: "Base + Activities", text: "1-hour Shikara ride on Dal Lake and Gulmarg Gondola Phase 1 & 2 tickets." },
  { label: "Base + Activities + Union Cab", text: "Pahalgam ABC union cab (Aru Valley, Betaab Valley & Chandanwari)." },
];

export const EXCLUSIONS = [
  "Airfare / train tickets.",
  "Lunch, and meals not listed under MAP.",
  "Pony rides, sledge, skiing, ATV and snow-gear hire.",
  "Entry / camera fees and any activity not listed under inclusions.",
  "Personal expenses, tips, and room heaters if charged by the hotel.",
  "Activities in the Base Package (choose Base + Activities to include them).",
  "Sonamarg union cab and Tangmarg → Gulmarg chained SUV (incl. Drung) — available on customer request; Pahalgam ABC union cab not in Base / Base + Activities.",
];

export const GOOD_TO_KNOW = [
  "Hotels are subject to availability; a hotel of the same category is given if one is full.",
  "Gondola Phase 2 and the Sonamarg road depend on weather and snow.",
  "Tangmarg → Gulmarg chained vehicle depends on the weather on the day, especially in January – February; arranged on customer request.",
  "Family room available on request for groups with children.",
  "Pickup & drop from Jammu (Katra / Tawi) to Jammu (Katra / Tawi) also available on request.",
];

export const FIVE_STAR = {
  title: "5 Star — quoted on request",
  body: "5 Star hotels don't share fixed B2B rates in advance, and their prices change often with dates and demand. Send us a request with the travel dates, group size and preferred hotels, and we'll quote the live price within 24 hours.",
  points: [
    "Same day-wise itinerary, private vehicle and inclusions as the other categories.",
    "Activities and union cabs can be added in the same way.",
    "Hotel options and the final price are shared with the quote, subject to availability on your dates.",
  ],
};

/** Shown under every hotel list. */
export const HOTELS_NOTE =
  "These are our current partner hotels in each category. More hotels are in the approval phase, so the list will keep growing — ask us if you have a preferred hotel.";
