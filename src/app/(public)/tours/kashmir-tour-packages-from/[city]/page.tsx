// src/app/(public)/tours/kashmir-tour-packages-from/[city]/page.tsx
import { lowestVisiblePriceForTwo, tourCardPricing } from "@/lib/tours/cards";
//
// SEO discovery layer for origin-city searches ("Kashmir tour packages from
// Mumbai" etc.) — see .ai docs / conversation history for the product
// decision. One scalable dynamic route (not one file per city) driven by the
// static ORIGIN_CITIES config in @/lib/originCities, launched with the 5
// commercially important cities. There is no schema field tying a Tour to an
// outbound origin city (Tour.startCity is the LOCAL Kashmir pickup point), so
// every page shows the same real, published tour catalog — differentiated by
// genuinely distinct per-city travel-route copy and FAQs (not a template with
// the city name swapped), to avoid thin/doorway content.
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatINR } from "@/lib/accents";
import { KASHMIR_SITE_REGIONS } from "@/lib/tours/regions";
import { compareToursForCards } from "@/lib/tours/ordering";
import { buildMetadata, SITE_URL } from "@/lib/seo";
import {
  JsonLd,
  buildBreadcrumbList,
  buildCollectionPage,
  buildItemList,
  buildFAQPage,
} from "@/components/seo/JsonLd";
import { ORIGIN_CITIES, getOriginCityBySlug } from "@/lib/originCities";
import { getCityTransportRoutes, buildTransportFaqs } from "@/lib/transport/data";
import { CityOriginHero } from "@/components/tours/CityOriginHero";
import { TourCard } from "@/components/ui/organisms/TourCard";
import { TransportAssistanceBanner } from "@/components/tours/TransportAssistanceBanner";
import { TrustSection } from "@/components/common/TrustSection";
import { CheckCircle2, Plane, TrainFront } from "lucide-react";

// 24h safety net — every Tour mutation busts all city pages directly, since
// they all show the same sitewide top-6 (src/lib/cache.ts).
export const revalidate = 86400;

const BADGE_COLORS = ["orange", "blue", "green"] as const;

type PageProps = { params: Promise<{ city: string }> };

export async function generateStaticParams() {
  return ORIGIN_CITIES.map((c) => ({ city: c.slug }));
}

// The 6 tours every city page shows — shared by generateMetadata() and the page.
// Tours with a visible price come first, so the price in the Google title is
// always on the page; then the same order as /tours (src/lib/tours/ordering.ts).
const getCityPageTours = cache(async () =>
  (
    await prisma.tour.findMany({
      where: { published: true, region: { in: KASHMIR_SITE_REGIONS } },
      include: { destinations: { include: { destination: { select: { name: true } } } } },
    })
  )
    .sort((a, b) => Number(a.hidePrice) - Number(b.hidePrice) || compareToursForCards(a, b))
    .slice(0, 6),
);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { city: slug } = await params;
  const city = getOriginCityBySlug(slug);
  if (!city) return buildMetadata({ title: "Not Found", description: "", noindex: true });

  // "+ flights" because packages never include them — a bare price next to
  // "from Mumbai" would read as if they did.
  const price = lowestVisiblePriceForTwo(await getCityPageTours());
  return buildMetadata({
    title: price ? `${city.metaTitle}: ${formatINR(price)} for 2 + flights` : city.metaTitle,
    description: city.metaDescription,
    canonical: `${SITE_URL}/tours/kashmir-tour-packages-from/${city.slug}`,
  });
}

export default async function KashmirFromCityPage({ params }: PageProps) {
  const { city: slug } = await params;
  const city = getOriginCityBySlug(slug);
  if (!city) notFound();

  const tours = await getCityPageTours();
  if (tours.length === 0) notFound();

  // Factual flight/train data comes from the single central source — never
  // hardcode a duration/route fact directly in this page.
  const transportRoutes = getCityTransportRoutes(city.slug);
  // Two route FAQs generated from the transport data, then the city's own.
  const cityFaqs = [...buildTransportFaqs(city.name, transportRoutes), ...city.faqs];

  const pageUrl = `${SITE_URL}/tours/kashmir-tour-packages-from/${city.slug}`;

  const tourCards = tours.map((t) => ({
    badge: t.badge ?? "Popular",
    bc: (BADGE_COLORS as readonly string[]).includes(t.badgeColor ?? "")
      ? (t.badgeColor as (typeof BADGE_COLORS)[number])
      : ("green" as const),
    category: t.category,
    image: t.coverImage ?? undefined,
    detailHref: `/tours/${t.slug}`,
    bookHref: `/booking?tour=${t.slug}`,
    t: t.title,
    d: `${Math.max(t.duration - 1, 0)}N / ${t.duration}D`,
    places: t.destinations.map((d) => d.destination.name).join(", "),
    r: t.rating.toFixed(1),
    n: String(t.reviewCount),
    ...tourCardPricing(t),
  }));

  const breadcrumbJsonLd = buildBreadcrumbList([
    { name: "Home", url: SITE_URL },
    { name: "Tours", url: `${SITE_URL}/tours` },
    { name: `Kashmir Tour Packages from ${city.name}`, url: pageUrl },
  ]);
  const collectionJsonLd = buildCollectionPage({
    name: `Kashmir Tour Packages from ${city.name}`,
    description: city.metaDescription,
    url: pageUrl,
  });
  const itemListJsonLd = buildItemList(
    tours.map((t) => ({ name: t.title, url: `${SITE_URL}/tours/${t.slug}` })),
    `Kashmir Tour Packages from ${city.name}`,
  );
  const faqJsonLd = buildFAQPage(cityFaqs.map((f) => ({ question: f.question, answer: f.answer })));

  const otherCities = ORIGIN_CITIES.filter((c) => c.slug !== city.slug);

  return (
    <div className="bg-background text-foreground">
      <JsonLd data={breadcrumbJsonLd} />
      <JsonLd data={collectionJsonLd} />
      <JsonLd data={itemListJsonLd} />
      <JsonLd data={faqJsonLd} />

      <CityOriginHero
        cityName={city.akaName ? `${city.name} (${city.akaName})` : city.name}
        originCity={city.name}
        subtitle={city.heroSubtitle}
      />

      <main className="mx-auto max-w-[1300px] px-4 py-10 sm:px-6 sm:py-14">
        {/* Intro — genuinely city-specific, not a templated blurb. */}
        <section>
          <h2 className="text-[22px] font-bold text-foreground sm:text-[26px]">
            Travelling to Kashmir from {city.name}
            {city.akaName ? ` (${city.akaName})` : ""}
          </h2>
          {city.introParagraph && (
            <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
              {city.introParagraph}
            </p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="flex gap-3 rounded-2xl border border-border bg-card p-5 shadow-soft">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Plane className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[14px] font-bold text-foreground">By Air</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {transportRoutes.air?.notes ??
                    "We check current flight options for this route when you request a quote."}
                </p>
              </div>
            </div>
            <div className="flex gap-3 rounded-2xl border border-border bg-card p-5 shadow-soft">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <TrainFront className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[14px] font-bold text-foreground">By Train</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {transportRoutes.rail?.notes ??
                    "We check current train options for this route when you request a quote."}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Flight/Train quote — same component + lead pipeline as the tour
           detail pages, prefilled with this page's origin city. */}
        <TransportAssistanceBanner placement="city-page" defaultFromCity={city.name} />

        {/* Real, published tours — never fabricated per-city content. */}
        <section className="mt-10">
          <h2 className="text-[22px] font-bold text-foreground sm:text-[26px]">
            Popular Kashmir Packages
          </h2>
          <p className="mt-1.5 text-[14px] text-muted-foreground">
            Package prices below cover your Kashmir stay and ground experience only — flights or
            train tickets from {city.name} are arranged separately, on request.
          </p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {tourCards.map((tour, i) => (
              <TourCard key={tour.detailHref} tour={tour} index={i} variant="tours" />
            ))}
          </div>
          <div className="mt-6 text-center">
            <Link
              href="/tours"
              className="inline-flex items-center gap-1.5 text-[14px] font-bold text-primary hover:underline"
            >
              See all Kashmir tour packages →
            </Link>
          </div>
        </section>

        {(city.whyFromThisCity.length > 0 || city.bestTimeNote) && (
          <section className="mt-10 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
            <h2 className="text-[18px] font-bold">Planning Kashmir from {city.name}</h2>
            {city.whyFromThisCity.length > 0 && (
              <ul className="mt-4 space-y-2.5">
                {city.whyFromThisCity.map((point) => (
                  <li
                    key={point}
                    className="flex gap-2.5 text-[14px] leading-relaxed text-muted-foreground"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      strokeWidth={2}
                    />
                    {point}
                  </li>
                ))}
              </ul>
            )}
            {city.bestTimeNote && (
              <p className="mt-4 text-[14px] leading-relaxed text-muted-foreground">
                <span className="font-bold text-foreground">Best time to go: </span>
                {city.bestTimeNote}
              </p>
            )}
          </section>
        )}

        {/* Local operator + transparent booking system. Every claim maps to
           something real: the Tangmarg office, our drivers, and what a customer
           actually sees in /account (credentials email, published itinerary,
           service tables, driver details, payments + receipts). Facts confirmed
           by the owners 2026-12-04 — don't add claims that aren't in the system. */}
        <section className="mt-10">
          <h2 className="text-[22px] font-bold text-foreground sm:text-[26px]">
            A Kashmir-based operator, with every detail in writing
          </h2>
          <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
            Booking from {city.name}, you deal directly with the team that runs your trip in Kashmir
            — and you can see every part of it, from confirmation to departure, in your own account.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {[
              {
                title: "On the ground in Kashmir",
                points: [
                  "Locally owned and run. Our office is at Reram, Tangmarg, on the Gulmarg road, and our entire team is from the valley.",
                  "Experienced local drivers who know these roads in every season, with our own vehicles on the road.",
                  "Snow, road and weather conditions are checked every morning, and your day is adjusted before it affects your plans.",
                  "Registered with J&K Tourism and GST registered, operating officially since 2023.",
                ],
              },
              {
                title: "Complete transparency, in your account",
                points: [
                  "Your own login from the moment you book, with credentials sent to you by email.",
                  "Your confirmed day-by-day itinerary, available to view and download at any time.",
                  "Every booked service: hotels with room type and check-in/check-out dates, cabs and activities.",
                  "Your driver's name, phone number and vehicle number as soon as they are assigned.",
                  "A clear price summary, every payment you make, and a downloadable receipt for each.",
                ],
              },
            ].map((col) => (
              <div
                key={col.title}
                className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6"
              >
                <h3 className="text-[16px] font-bold text-foreground">{col.title}</h3>
                <ul className="mt-3.5 space-y-2.5">
                  {col.points.map((point) => (
                    <li
                      key={point}
                      className="flex gap-2.5 text-[14px] leading-relaxed text-muted-foreground"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                        strokeWidth={2}
                      />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Honest comparison — "often" rather than "always", no operator named. */}
          <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
            <h3 className="px-5 pt-5 text-[16px] font-bold text-foreground sm:px-6">
              How we differ from other Kashmir operators
            </h3>
            <p className="px-5 pt-1.5 text-[14px] text-muted-foreground sm:px-6">
              Most local operators know the valley well. The difference is how much of your trip you
              can see and check before, during and after it.
            </p>
            <div className="mt-4 hidden grid-cols-[1fr_1.3fr_1.3fr] gap-4 border-y border-border bg-muted/40 px-6 py-2.5 text-[12px] font-bold uppercase tracking-wide text-muted-foreground md:grid">
              <span />
              <span>What you often get</span>
              <span className="text-primary">With Vertex</span>
            </div>
            <dl className="divide-y divide-border">
              {[
                [
                  "Price",
                  "A low “starting from” figure, with extras added later on WhatsApp.",
                  "The package price published openly, with inclusions, exclusions and a budget for on-ground costs listed on every tour page.",
                ],
                [
                  "Itinerary",
                  "A PDF on WhatsApp, with changes agreed over messages.",
                  "Your confirmed day-by-day itinerary in your own account, always the latest version.",
                ],
                [
                  "Hotels",
                  "Hotel names shared informally, sometimes only on arrival.",
                  "Hotel, room type and check-in/check-out dates listed in your account once confirmed.",
                ],
                [
                  "Driver & cab",
                  "A driver's number sent on the day you land.",
                  "Driver name, phone number and vehicle number in your account as soon as they are assigned.",
                ],
                [
                  "Payments",
                  "Bank transfers, with a receipt if you ask for one.",
                  "Every payment recorded against your booking, with a downloadable receipt for each.",
                ],
                [
                  `Travel from ${city.name}`,
                  "Flights folded into one package figure, so you cannot see what they cost.",
                  "Flights or trains quoted separately at actual fare, so you can see exactly what each part costs.",
                ],
              ].map(([label, typical, ours]) => (
                <div
                  key={label}
                  className="grid gap-1.5 px-5 py-3.5 text-[14px] leading-relaxed sm:px-6 md:grid-cols-[1fr_1.3fr_1.3fr] md:gap-4"
                >
                  <dt className="font-bold text-foreground">{label}</dt>
                  <dd className="text-muted-foreground">
                    <span className="font-semibold md:hidden">Often: </span>
                    {typical}
                  </dd>
                  <dd className="text-foreground">
                    <span className="font-semibold text-primary md:hidden">Vertex: </span>
                    {ours}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* City-specific FAQs. */}
        <section className="mt-10 rounded-2xl border border-border bg-card p-3 sm:p-6 shadow-soft">
          <h2 className="text-[18px] font-bold">FAQs — Kashmir Trips from {city.name}</h2>
          <dl className="mt-4 space-y-5">
            {cityFaqs.map((faq) => (
              <div key={faq.question}>
                <dt className="text-[14px] font-bold text-foreground">{faq.question}</dt>
                <dd className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {faq.answer}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Cross-link the rest of the city cluster — spreads internal link
           equity and gives crawlers/users a path between all origin pages. */}
        <section className="mt-10">
          <p className="text-[13px] font-semibold text-muted-foreground">
            Also planning from another city?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {otherCities.map((c) => (
              <Link
                key={c.slug}
                href={`/tours/kashmir-tour-packages-from/${c.slug}`}
                className="rounded-full border border-border bg-card px-4 py-2 text-[13px] font-semibold text-foreground transition hover:border-primary hover:text-primary"
              >
                Kashmir Packages from {c.name}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <TrustSection type="origin-city" name={city.name} />
    </div>
  );
}
