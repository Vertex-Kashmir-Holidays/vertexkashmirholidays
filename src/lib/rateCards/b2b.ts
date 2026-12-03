// Rate card as B2B agents see it (/account/package-rates) and the reusable
// "updated rates" email built from it. Agents get B2B package totals and hotel
// names (+ photo / rating / Google link from the linked Hotel Partners record)
// only — never cost, customer prices, profit, GST split or per-night / extra
// bed / vehicle / activity rates.
import { prisma } from "@/lib/prisma";
import { hotelDataSchema } from "@/lib/hotelSuppliers/schema";
import { PACKAGE_COLUMNS, extraNight, formatInr, toDateInput, type PackageSet, type RateCardData } from "./schema";
import { parseRateCardData } from "./server";
import { siteUrl } from "@/lib/mail";
import { FIVE_STAR, HOTELS_NOTE } from "./packageContent";

/** Shared default pickup line for every package (rates email + agent page). */
export const B2B_PICKUP_NOTE =
  "Pickup & drop: Srinagar Airport, Srinagar Railway Station (Nowgam) or Srinagar Bus Stand (Pantha Chowk). Jammu (Tawi / Katra) to Jammu (Tawi / Katra) is also available on request.";

/** Today's date in India as "YYYY-MM-DD" — card dates are whole days. */
export function todayIst(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** The card agents may see now: ACTIVE, switched on for B2B, inside its dates. */
function visibleWhere(now = new Date()) {
  const today = new Date(`${todayIst(now)}T00:00:00.000Z`);
  return { status: "ACTIVE" as const, b2bVisible: true, startDate: { lte: today }, endDate: { gte: today } };
}

/** For the account nav — is there anything to show? */
export async function hasB2bRateCard(): Promise<boolean> {
  return (await prisma.rateCard.count({ where: visibleWhere() })) > 0;
}

export interface B2bRateHotel {
  location: string;
  name: string;
  imageUrl: string | null;
  rating: string | null;
  googleUrl: string | null;
}

export interface B2bRateTier {
  key: string;
  label: string;
  stay: { location: string; nights: number }[];
  prices: PackageSet;
  /** Add (or take off) per night, for the whole party — null if not priced. */
  extraNight: { location: string; price: number } | null;
  hotels: B2bRateHotel[];
}

export interface B2bRateCard {
  name: string;
  seasonLabel: string;
  endDate: string; // YYYY-MM-DD
  basis: RateCardData["basis"];
  vehicle: string;
  activitiesIncluded: string[];
  unionCabIncluded: string[];
  tiers: B2bRateTier[];
}

const CARD_SELECT = { id: true, name: true, seasonLabel: true, endDate: true, data: true } as const;

/** The visible card, reduced to what agents may see. Null = nothing to show. */
export async function getB2bRateCard(): Promise<B2bRateCard | null> {
  const card = await prisma.rateCard.findFirst({
    where: visibleWhere(),
    orderBy: { startDate: "desc" },
    select: CARD_SELECT,
  });
  return card ? toB2bRateCard(card) : null;
}

/** Any card in the agent-safe shape — for the staff "B2B PDF" download. */
export async function getB2bRateCardById(id: string): Promise<B2bRateCard | null> {
  const card = await prisma.rateCard.findUnique({ where: { id }, select: CARD_SELECT });
  return card ? toB2bRateCard(card) : null;
}

async function toB2bRateCard(card: {
  name: string;
  seasonLabel: string;
  endDate: Date;
  data: unknown;
}): Promise<B2bRateCard | null> {
  const data = parseRateCardData(card.data);
  if (!data) return null;

  const ids = [...new Set(data.tiers.flatMap((t) => t.hotels.map((h) => h.supplierId)).filter((id): id is string => !!id))];
  const suppliers = await prisma.hotelSupplier.findMany({
    where: { id: { in: ids } },
    select: { id: true, coverImageUrl: true, data: true },
  });
  const byId = new Map(
    suppliers.map((s) => {
      const parsed = hotelDataSchema.safeParse(s.data);
      return [
        s.id,
        {
          imageUrl: s.coverImageUrl,
          rating: parsed.success ? parsed.data.rating : null,
          googleUrl: parsed.success ? parsed.data.property.mapUrl : null,
        },
      ] as const;
    }),
  );

  return {
    name: card.name,
    seasonLabel: card.seasonLabel,
    endDate: toDateInput(card.endDate),
    basis: data.basis,
    vehicle: data.costBuild.vehicle,
    activitiesIncluded: data.activitiesIncluded,
    unionCabIncluded: data.unionCabIncluded,
    tiers: [...data.tiers]
      .sort((a, b) => a.order - b.order)
      .filter((t) => t.packages.b2b.base > 0)
      .map((t) => ({
        key: t.key,
        label: t.label,
        stay: t.stay.filter((s) => s.nights > 0),
        prices: t.packages.b2b,
        extraNight: (() => {
          const n = extraNight(t, data);
          return n ? { location: n.location, price: n.price } : null;
        })(),
        hotels: t.hotels.map((h) => {
          const s = h.supplierId ? byId.get(h.supplierId) : undefined;
          return {
            location: h.location,
            name: h.name,
            imageUrl: s?.imageUrl ?? null,
            rating: s?.rating ?? null,
            googleUrl: s?.googleUrl ?? null,
          };
        }),
      })),
  };
}

const fmtLongDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00.000Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * "Updated package rates" email template for B2B Communication, built from
 * the ACTIVE card (whether or not it is switched on for agents yet — the email
 * goes out first). Null when there is no active card. Staff can edit the text
 * in the compose dialog before sending (e.g. to add a one-off line).
 */
export async function buildRatesUpdateTemplate(): Promise<{
  key: string;
  label: string;
  subject: string;
  message: string;
} | null> {
  const card = await prisma.rateCard.findFirst({
    where: { status: "ACTIVE" },
    select: { name: true, endDate: true, data: true },
  });
  const data = card && parseRateCardData(card.data);
  if (!card || !data) return null;

  const validTill = fmtLongDate(toDateInput(card.endDate));
  const { nights, days, pax } = data.basis;
  const tiers = [...data.tiers].sort((a, b) => a.order - b.order).filter((t) => t.packages.b2b.base > 0);
  const priceLines = tiers
    .map((t) => `• ${t.label}: ${PACKAGE_COLUMNS.map((c) => formatInr(t.packages.b2b[c.key])).join(" / ")}`)
    .join("\n");
  const nightLines = tiers
    .map((t) => {
      const n = extraNight(t, data);
      return n ? `• ${t.label}: ${formatInr(n.price)} per night (${n.location})` : null;
    })
    .filter(Boolean)
    .join("\n");
  const addOns = [
    data.activitiesIncluded.length ? `• + Activities: ${data.activitiesIncluded.join(", ")}` : null,
    data.unionCabIncluded.length ? `• + Union Cab: ${data.unionCabIncluded.join(", ")}` : null,
  ].filter(Boolean);

  const site = siteUrl();
  const message = [
    `We have updated our B2B package rates for the ${card.name} season. The new rates apply to all new requests from today and are valid until ${validTill}. Quotations already shared with you stay valid as quoted.`,
    `Package basis: ${nights} Nights / ${days} Days for ${pax} adults sharing one room — breakfast & dinner (MAP), private ${data.costBuild.vehicle} for ${days} days. ${data.gstPercent}% GST included; each price is for the whole package, not per person.`,
    `B2B package prices for ${pax} persons (Base / + Activities / + Activities & Union Cab):\n${priceLines}\n• 5 Star: quoted on request — ${FIVE_STAR.body}`,
    addOns.length ? `Add-ons (not part of the base package):\n${addOns.join("\n")}` : null,
    nightLines
      ? `More or fewer nights — add the per-night rate for every extra night, or take it off for every night less (hotel + cab, for ${pax} persons):\n${nightLines}`
      : null,
    B2B_PICKUP_NOTE,
    [
      `What you can now do in your partner account — sign in at ${site}/account`,
      `• Package Rates (${site}/account/package-rates): the current B2B price for every category, its night split, per-night rate and hotel options with photos and Google links. Download the full rate card as a PDF, with day-wise itineraries, inclusions and exclusions.`,
      `• Hotel Partners (${site}/account/hotels): our verified partner hotels with photos, ratings and Google links. ${HOTELS_NOTE}`,
      "• Suggest hotels on a request: pick the hotels your guest prefers when you send a new request, and we'll quote around them.",
      `• My Requests (${site}/account/requests): send new requests and track each one — Pending, In Progress, Converted or Closed. When an itinerary is ready you get an email and a notification, and can download it from the request.`,
      "• My Bookings and Payments: your confirmed bookings, amounts paid and balances in one place.",
      "• Documents: our payment policy, company profile and any files shared with you, ready to download.",
      '• Notifications: tap "Get notifications on this device" on My Requests to get instant updates on your phone or computer.',
    ].join("\n"),
    "For larger groups, extra beds, a bigger vehicle, more nights or a custom route, send a request from your partner account and we'll quote within 24 hours. Rates are subject to hotel availability at the time of booking.",
    "If you have any questions, simply reply to this email or message our team.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    key: "package-rates",
    label: `Updated package rates — ${card.name} (from the active rate card)`,
    subject: `Updated B2B package rates for ${card.name} + new tools in your partner account`,
    message,
  };
}

/**
 * Daily: an ACTIVE, B2B-visible card whose end date has passed has already
 * disappeared from agents (visibleWhere) — tell admins once so they review
 * and publish the next season's rates. Returns how many cards were reported.
 */
export async function notifyExpiredB2bRateCards(
  notify: (card: { id: string; name: string; endDate: string }) => Promise<void>,
): Promise<number> {
  const today = new Date(`${todayIst()}T00:00:00.000Z`);
  const expired = await prisma.rateCard.findMany({
    where: { status: "ACTIVE", b2bVisible: true, endDate: { lt: today }, b2bExpiryNotifiedAt: null },
    select: { id: true, name: true, endDate: true },
  });
  for (const card of expired) {
    await notify({ id: card.id, name: card.name, endDate: toDateInput(card.endDate) });
    await prisma.rateCard.update({ where: { id: card.id }, data: { b2bExpiryNotifiedAt: new Date() } });
  }
  return expired.length;
}
