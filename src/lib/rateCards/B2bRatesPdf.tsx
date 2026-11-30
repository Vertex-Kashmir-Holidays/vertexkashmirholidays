/* eslint-disable jsx-a11y/alt-text */
// B2B package rates PDF (react-pdf) in the Vertex B2B rate-card format — cream
// paper, navy title banner, Playfair Display + Inter, day cards on a rail.
// Built from the live rate card every time (src/lib/rateCards/b2b.ts →
// B2bRateCard) plus the written content in packageContent.ts, so a download
// always matches the Package Rates page. B2B totals and hotel names only.
// Amounts print as "Rs." (the embedded Latin fonts have no ₹ glyph).
import path from "path";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { PDF_CONTACT, inr } from "@/lib/pdf/contact";
import type { B2bRateCard, B2bRateTier } from "./b2b";
import {
  ADD_ON_INCLUSIONS,
  EXCLUSIONS,
  FIVE_STAR,
  GOOD_TO_KNOW,
  HOTELS_NOTE,
  INCLUSIONS,
  RECOMMENDED_NOTE,
  VEHICLE_LINE,
  itineraryFor,
  mealsFor,
  stayLabel,
} from "./packageContent";

const FONTS = path.join(process.cwd(), "src/lib/pdf/fonts");
Font.register({
  family: "Inter",
  fonts: [
    { src: path.join(FONTS, "Inter-Regular.woff"), fontWeight: 400 },
    { src: path.join(FONTS, "Inter-SemiBold.woff"), fontWeight: 600 },
    { src: path.join(FONTS, "Inter-Bold.woff"), fontWeight: 700 },
  ],
});
Font.register({ family: "Playfair", src: path.join(FONTS, "PlayfairDisplay-Bold.woff"), fontWeight: 700 });
Font.registerHyphenationCallback((word) => [word]);

const C = {
  paper: "#F8F1DD",
  card: "#FEFBF2",
  zebra: "#FBF6E9",
  line: "#E7DABB",
  navy: "#0B1F3A",
  blue: "#0A4DA2",
  green: "#0BA45B",
  gold: "#D9BE7A",
  goldInk: "#B8923E",
  ink: "#3D4F45",
  muted: "#6B7C73",
  slate: "#5B6B82",
  thInk: "#E7D8B0",
};

const s = StyleSheet.create({
  page: { backgroundColor: C.paper, fontFamily: "Inter", fontSize: 8.5, color: C.ink, paddingBottom: 46 },
  strip: { flexDirection: "row", height: 4.5 },
  body: { paddingHorizontal: 33, paddingTop: 18 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { width: 118, height: 38 },
  kicker: { fontSize: 8, fontWeight: 700, letterSpacing: 1.5, color: C.slate },
  banner: { marginTop: 8, backgroundColor: C.navy, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 16 },
  pill: {
    alignSelf: "flex-start",
    borderWidth: 0.75,
    borderColor: "#8C7A4F",
    backgroundColor: "#1F2E40",
    borderRadius: 10,
    paddingVertical: 2.5,
    paddingHorizontal: 8,
    fontSize: 7,
    fontWeight: 700,
    letterSpacing: 0.9,
    color: C.gold,
    textTransform: "uppercase",
  },
  title: { marginTop: 5, fontFamily: "Playfair", fontSize: 22, color: "#FFFFFF" },
  subtitle: { marginTop: 3, fontSize: 8.5, color: "#C9D2DF", lineHeight: 1.4 },
  secLabel: { flexDirection: "row", alignItems: "center", marginTop: 14, marginBottom: 7 },
  secDot: { width: 14, height: 14, borderRadius: 4, marginRight: 6 },
  secTitle: { fontSize: 10, fontWeight: 700, letterSpacing: 0.9, color: C.navy, textTransform: "uppercase" },
  card: { borderWidth: 0.75, borderColor: C.line, borderRadius: 9, backgroundColor: C.card, overflow: "hidden" },
  th: { flexDirection: "row", backgroundColor: C.navy },
  thCell: { paddingVertical: 4.5, paddingHorizontal: 7, fontSize: 6.5, fontWeight: 700, letterSpacing: 0.5, color: C.thInk, textTransform: "uppercase" },
  tr: { flexDirection: "row", borderTopWidth: 0.5, borderTopColor: C.line },
  td: { paddingVertical: 5, paddingHorizontal: 7, fontSize: 8, color: C.ink, lineHeight: 1.3 },
  num: { textAlign: "right" },
  strong: { fontWeight: 700, color: C.navy },
  priceRow: { flexDirection: "row", marginTop: 4 },
  pcard: { flex: 1, borderWidth: 0.75, borderColor: C.line, backgroundColor: C.card, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 },
  pLabel: { fontSize: 6.8, fontWeight: 700, color: C.muted, letterSpacing: 0.5, textTransform: "uppercase" },
  pValue: { marginTop: 3, fontFamily: "Playfair", fontSize: 16, color: C.navy },
  pNote: { marginTop: 2, fontSize: 6.8, color: C.goldInk },
  point: { flexDirection: "row", borderWidth: 0.75, borderColor: C.line, backgroundColor: C.card, borderRadius: 7, paddingVertical: 6, paddingHorizontal: 9, marginBottom: 5 },
  tick: { width: 11, height: 11, borderRadius: 6, marginRight: 7, marginTop: 0.5, alignItems: "center", justifyContent: "center" },
  tickTxt: { fontSize: 6.5, fontWeight: 700, color: "#FFFFFF" },
  pointText: { flex: 1, fontSize: 8, lineHeight: 1.4, color: C.ink },
  note: { marginTop: 10, borderLeftWidth: 2.5, borderLeftColor: C.green, backgroundColor: "#E9F4EC", borderRadius: 6, paddingVertical: 7, paddingHorizontal: 10 },
  noteTitle: { fontSize: 8.5, fontWeight: 700, color: C.navy, marginBottom: 2 },
  noteText: { fontSize: 8, lineHeight: 1.4, color: C.ink },
  dayRow: { flexDirection: "row" },
  rail: { width: 16, alignItems: "center", marginRight: 7 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.green, marginTop: 6 },
  railLine: { flex: 1, width: 1.5, backgroundColor: C.line, marginVertical: 2 },
  dayCard: { flex: 1, borderWidth: 0.75, borderColor: C.line, backgroundColor: C.card, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 11, marginBottom: 6 },
  dayHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  dayTitle: { fontSize: 9.5, fontWeight: 700, color: C.navy },
  dayNight: { fontSize: 6.8, fontWeight: 700, color: C.green, letterSpacing: 0.5, textTransform: "uppercase" },
  dayBody: { marginTop: 3, fontSize: 8, lineHeight: 1.45, color: C.ink },
  dayMeta: { marginTop: 3, fontSize: 7, lineHeight: 1.4, color: C.ink },
  hl: { fontWeight: 700, color: C.green },
  veh: { fontWeight: 700, color: C.blue },
  dayStay: { marginTop: 4, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: C.line, borderStyle: "dashed", fontSize: 7.3, color: C.muted },
  link: { color: C.blue, textDecoration: "none" },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 33,
    right: 33,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: C.line,
    paddingTop: 5,
    fontSize: 6.8,
    color: C.muted,
  },
  twoCol: { flexDirection: "row" },
});

const COLUMNS = [
  { key: "base", label: "Base package" },
  { key: "withActivities", label: "+ Activities" },
  { key: "withUnionCab", label: "+ Activities & Union Cab" },
] as const;

/** The embedded Latin fonts have no arrow glyph — "Srinagar → Gulmarg" prints as "Srinagar – Gulmarg". */
const t = (text: string) => text.replace(/\s*→\s*/g, " – ");

const fmtDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00.000Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const routeLine = (t: B2bRateTier) => t.stay.map((st) => `${st.nights}N ${stayLabel(st.location)}`).join(" · ");

/** "Star of Kashmir / JF Greens / Barzam" — the tier's hotel options for a place. */
const hotelNames = (t: B2bRateTier, location: string) =>
  t.hotels.filter((h) => h.location.toLowerCase() === location.toLowerCase()).map((h) => h.name);

function Strip() {
  return (
    <View style={s.strip} fixed>
      <View style={{ flex: 1, backgroundColor: C.navy }} />
      <View style={{ flex: 1, backgroundColor: C.blue }} />
      <View style={{ flex: 1, backgroundColor: C.green }} />
    </View>
  );
}

function Top({ logo }: { logo: string | null }) {
  return (
    <View style={s.top}>
      {logo ? <Image src={logo} style={s.logo} /> : <Text style={s.strong}>{PDF_CONTACT.brand}</Text>}
      <Text style={s.kicker}>B2B RATE CARD</Text>
    </View>
  );
}

function Banner({ pill, title, subtitle }: { pill: string; title: string; subtitle: string }) {
  return (
    <View style={s.banner}>
      <Text style={s.pill}>{pill}</Text>
      <Text style={s.title}>{title}</Text>
      <Text style={s.subtitle}>{subtitle}</Text>
    </View>
  );
}

function Section({ title, color = C.green }: { title: string; color?: string }) {
  return (
    <View style={s.secLabel}>
      <View style={[s.secDot, { backgroundColor: color }]} />
      <Text style={s.secTitle}>{title}</Text>
    </View>
  );
}

function Point({
  children,
  color = C.green,
  mark = "",
  compact = false,
}: {
  children: React.ReactNode;
  color?: string;
  mark?: string;
  compact?: boolean;
}) {
  return (
    <View style={compact ? [s.point, { paddingVertical: 4, marginBottom: 3.5 }] : s.point} wrap={false}>
      <View style={[s.tick, { backgroundColor: color }]}>
        <Text style={s.tickTxt}>{mark}</Text>
      </View>
      <Text style={compact ? [s.pointText, { fontSize: 7.6 }] : s.pointText}>{typeof children === "string" ? t(children) : children}</Text>
    </View>
  );
}

function Footer({ label }: { label: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>
        vertexkashmirholidays.com · {PDF_CONTACT.phone} · {PDF_CONTACT.email}
      </Text>
      <Text render={({ pageNumber, totalPages }) => `${label} · Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function Recommended() {
  return (
    <View style={s.note} wrap={false}>
      <Text style={s.noteTitle}>Recommended Package</Text>
      <Text style={s.noteText}>{RECOMMENDED_NOTE}</Text>
    </View>
  );
}

/** Page 1 — every category at a glance. */
function OverviewPage({ card, logo, pickupNote }: { card: B2bRateCard; logo: string | null; pickupNote: string }) {
  const { nights, days, pax } = card.basis;
  const widths = ["21%", "29%", "12.5%", "12.5%", "13%", "12%"];
  return (
    <Page size="A4" style={s.page}>
      <Strip />
      <View style={s.body}>
        <Top logo={logo} />
        <Banner
          pill={`${card.name} · valid till ${fmtDate(card.endDate)}`}
          title="B2B Package Rates"
          subtitle={`${nights} Nights / ${days} Days for ${pax} adults sharing one room · breakfast & dinner (MAP) · private ${card.vehicle} for ${days} days · 5% GST included · price for the whole package, not per person.`}
        />

        <Section title="Packages at a glance" />
        <View style={s.card}>
          <View style={s.th}>
            {["Category", "Night split", "Base", "+ Activities", "+ Union Cab", "Extra night"].map((h, i) => (
              <Text key={h} style={[s.thCell, { width: widths[i] }, i > 1 ? s.num : {}]}>
                {h}
              </Text>
            ))}
          </View>
          {card.tiers.map((t, r) => (
            <View key={t.key} style={[s.tr, r % 2 ? { backgroundColor: C.zebra } : {}]} wrap={false}>
              <Text style={[s.td, s.strong, { width: widths[0] }]}>{t.label}</Text>
              <Text style={[s.td, { width: widths[1], fontSize: 7.3 }]}>{routeLine(t)}</Text>
              <Text style={[s.td, s.num, s.strong, { width: widths[2] }]}>{inr(t.prices.base)}</Text>
              <Text style={[s.td, s.num, { width: widths[3] }]}>{inr(t.prices.withActivities)}</Text>
              <Text style={[s.td, s.num, { width: widths[4] }]}>{inr(t.prices.withUnionCab)}</Text>
              <Text style={[s.td, s.num, { width: widths[5] }]}>{t.extraNight ? inr(t.extraNight.price) : "—"}</Text>
            </View>
          ))}
          <View style={[s.tr, { backgroundColor: "#EFE6CC" }]} wrap={false}>
            <Text style={[s.td, s.strong, { width: widths[0] }]}>5 Star</Text>
            <Text style={[s.td, { width: "79%", fontSize: 7.3 }]}>Quoted on request — 5 Star hotels don&apos;t share fixed rates in advance.</Text>
          </View>
        </View>

        <View style={[s.twoCol, { marginTop: 2 }]}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Section title="Add-ons" color={C.blue} />
            {ADD_ON_INCLUSIONS.map((a) => (
              <Point key={a.label} color={C.blue} mark="+">
                <Text style={s.strong}>{a.label}: </Text>
                {a.text}
              </Point>
            ))}
            <Point color={C.blue} mark="+">
              <Text style={s.strong}>More or fewer nights: </Text>
              add the category&apos;s extra-night rate for every extra night, or take it off for every night less (hotel + cab, for {pax}).
            </Point>
          </View>
          <View style={{ flex: 1 }}>
            <Section title={FIVE_STAR.title} color={C.goldInk} />
            <View style={[s.card, { padding: 9 }]} wrap={false}>
              <Text style={[s.noteText, { marginBottom: 4 }]}>{FIVE_STAR.body}</Text>
              {FIVE_STAR.points.map((p) => (
                <Text key={p} style={[s.noteText, { marginTop: 2 }]}>
                  •  {p}
                </Text>
              ))}
            </View>
          </View>
        </View>

        <Section title="Pickup & drop" color={C.navy} />
        <Point color={C.navy} mark="•">
          {pickupNote.replace(/^Pickup & drop: /, "")}
        </Point>
        <Recommended />
      </View>
      <Footer label="Overview" />
    </Page>
  );
}

/** Per category — prices, stays and hotel options. */
function TierRatePage({ card, tier, logo }: { card: B2bRateCard; tier: B2bRateTier; logo: string | null }) {
  const { nights, days, pax } = card.basis;
  return (
    <Page size="A4" style={s.page}>
      <Strip />
      <View style={s.body}>
        <Top logo={logo} />
        <Banner
          pill={tier.label}
          title={`${tier.label} — ${nights}N / ${days}D`}
          subtitle={`${routeLine(tier)} · ${pax} adults, one room · MAP · private ${card.vehicle} · GST included · valid till ${fmtDate(card.endDate)}`}
        />

        <Section title="Package price (B2B, for 2 persons)" />
        <View style={s.priceRow}>
          {COLUMNS.map((c, i) => (
            <View key={c.key} style={[s.pcard, i < 2 ? { marginRight: 7 } : {}]}>
              <Text style={s.pLabel}>{c.label}</Text>
              <Text style={s.pValue}>{inr(tier.prices[c.key])}</Text>
              <Text style={s.pNote}>
                {i === 0 ? "Stay + cab + sightseeing" : i === 1 ? "Shikara + Gondola Ph 1 & 2" : "+ Pahalgam ABC union cab"}
              </Text>
            </View>
          ))}
        </View>
        {tier.extraNight && (
          <View style={[s.point, { marginTop: 7 }]}>
            <View style={[s.tick, { backgroundColor: C.blue }]}>
              <Text style={s.tickTxt}>+</Text>
            </View>
            <Text style={s.pointText}>
              <Text style={s.strong}>More or fewer nights: {inr(tier.extraNight.price)} per night</Text> for {pax} (
              {tier.extraNight.location} hotel + cab day) — add it for each extra night, take it off for each night less.
            </Text>
          </View>
        )}

        <Section title="Stays & hotel options" color={C.navy} />
        <View style={s.card}>
          <View style={s.th}>
            {["Place", "Hotel options (any one, or similar)", "Nights"].map((h, i) => (
              <Text key={h} style={[s.thCell, { width: i === 0 ? "24%" : i === 1 ? "62%" : "14%" }, i === 2 ? s.num : {}]}>
                {h}
              </Text>
            ))}
          </View>
          {tier.stay.map((st, r) => {
            const hotels = tier.hotels.filter((h) => h.location.toLowerCase() === st.location.toLowerCase());
            return (
              <View
                key={st.location}
                // Thick rule between places, like the rate card pages in the CRM.
                style={[s.tr, { borderTopWidth: r > 0 ? 1.5 : 0.5 }, r % 2 ? { backgroundColor: C.zebra } : {}]}
                wrap={false}
              >
                <Text style={[s.td, s.strong, { width: "24%" }]}>{stayLabel(st.location)}</Text>
                <Text style={[s.td, { width: "62%" }]}>
                  {hotels.length
                    ? hotels.map((h, i) => (
                        <Text key={`${h.name}-${i}`}>
                          {h.googleUrl ? (
                            <Link src={h.googleUrl} style={s.link}>
                              {h.name}
                            </Link>
                          ) : (
                            h.name
                          )}
                          {i < hotels.length - 1 ? "  /  " : ""}
                        </Text>
                      ))
                    : "On request"}
                </Text>
                <Text style={[s.td, s.num, s.strong, { width: "14%" }]}>{st.nights}</Text>
              </View>
            );
          })}
        </View>
        <Text style={[s.noteText, { marginTop: 5, fontSize: 7.3, color: C.muted }]}>
          {HOTELS_NOTE} Hotel names link to Google for photos and reviews.
        </Text>

        <Section title="What's included" />
        <Point>
          {nights} nights on MAP (breakfast + dinner): {routeLine(tier)}.
        </Point>
        {INCLUSIONS.slice(1).map((i) => (
          <Point key={i}>{i}</Point>
        ))}
        <Recommended />
      </View>
      <Footer label={tier.label} />
    </Page>
  );
}

/** Per category — the day-wise itinerary on a rail. */
function TierItineraryPage({ card, tier, logo }: { card: B2bRateCard; tier: B2bRateTier; logo: string | null }) {
  const route = itineraryFor(tier.stay);
  if (!route) return null;
  const { nights, days } = card.basis;
  let night = 0;
  return (
    <Page size="A4" style={s.page}>
      <Strip />
      <View style={s.body}>
        <Top logo={logo} />
        <Banner
          pill={tier.label}
          title={`Day-wise itinerary — ${nights} Nights / ${days} Days`}
          subtitle={`${routeLine(tier)} — ${route.summary}`}
        />
        <View style={{ marginTop: 11 }}>
          {route.days.map((d, i) => {
            const last = i === route.days.length - 1;
            if (d.overnight) night++;
            const names = d.overnight ? hotelNames(tier, d.overnight) : [];
            return (
              <View key={d.title} style={s.dayRow} wrap={false}>
                <View style={s.rail}>
                  <View style={[s.dot, last ? { backgroundColor: C.navy } : {}]} />
                  {!last && <View style={s.railLine} />}
                </View>
                <View style={s.dayCard}>
                  <View style={s.dayHead}>
                    <Text style={s.dayTitle}>
                      Day {i + 1} — {t(d.title)}
                    </Text>
                    {d.overnight && <Text style={s.dayNight}>Night {night}</Text>}
                  </View>
                  <Text style={s.dayBody}>{t(d.body)}</Text>
                  <Text style={s.dayMeta}>
                    {d.highlights.length > 0 && (
                      <>
                        <Text style={s.hl}>Highlights: </Text>
                        {d.highlights.join(" · ")}
                        {"   "}
                      </>
                    )}
                    <Text style={s.hl}>Meals: </Text>
                    {mealsFor(i, route.days.length)}
                    {"   "}
                    <Text style={s.veh}>Vehicle: </Text>
                    {VEHICLE_LINE}
                  </Text>
                  <Text style={s.dayStay}>
                    {d.overnight
                      ? `Overnight: ${stayLabel(d.overnight)}${names.length ? ` — ${names.join(" / ")} or similar` : ""} · MAP`
                      : "Tour ends — drop at Srinagar Airport / Railway Station (Nowgam) / Bus Stand (Pantha Chowk)"}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
      <Footer label={`${tier.label} itinerary`} />
    </Page>
  );
}

/** Last page — inclusions, exclusions, good to know. */
function TermsPage({ logo }: { logo: string | null }) {
  return (
    <Page size="A4" style={s.page}>
      <Strip />
      <View style={s.body}>
        <Top logo={logo} />
        <Banner
          pill="All categories"
          title="Inclusions & Exclusions"
          subtitle="What's covered in each package option, and what's available on request."
        />
        <Section title="Inclusions" />
        {INCLUSIONS.map((i) => (
          <Point key={i} compact>{i}</Point>
        ))}
        {ADD_ON_INCLUSIONS.map((a) => (
          <Point key={a.label} color={C.blue} mark="+" compact>
            <Text style={s.strong}>{a.label}: </Text>
            {a.text}
          </Point>
        ))}
        <Section title="Exclusions" color="#B4452C" />
        {EXCLUSIONS.map((e) => (
          <Point key={e} color="#B4452C" mark="–" compact>
            {e}
          </Point>
        ))}
        <Section title="Good to know" color={C.navy} />
        {GOOD_TO_KNOW.map((g) => (
          <Point key={g} color={C.navy} mark="i" compact>
            {g}
          </Point>
        ))}
        <Text style={[s.noteText, { marginTop: 8, fontSize: 7.3, color: C.muted }]}>
          Confidential B2B rates for registered Vertex partners — not for public display. Larger groups, extra beds, a
          bigger vehicle or a custom route are quoted on request from your partner account.
        </Text>
      </View>
      <Footer label="Inclusions & Exclusions" />
    </Page>
  );
}

export function B2bRatesPdf({ card, logo, pickupNote }: { card: B2bRateCard; logo: string | null; pickupNote: string }) {
  return (
    <Document title={`B2B Package Rates — ${card.name}`} author={PDF_CONTACT.brand}>
      <OverviewPage card={card} logo={logo} pickupNote={pickupNote} />
      {card.tiers.flatMap((tier) => [
        <TierRatePage key={`${tier.key}-rate`} card={card} tier={tier} logo={logo} />,
        <TierItineraryPage key={`${tier.key}-itin`} card={card} tier={tier} logo={logo} />,
      ])}
      <TermsPage logo={logo} />
    </Document>
  );
}
