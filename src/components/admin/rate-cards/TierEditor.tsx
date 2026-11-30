"use client";

import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PACKAGE_COLUMNS,
  costFromBuildUp,
  extraNight,
  formatInr,
  gstIn,
  profitOf,
  stayRate,
  tierRowPrices,
  type PackageSet,
  type RateCardData,
  type RateCardTier,
} from "@/lib/rateCards/schema";
import { AmountInput, RowActions, cellCls, moveItem, replaceAt } from "./fields";
import { partnersForLocation, type PartnerHotelOption } from "@/lib/rateCards/partnerRates";

/** Rendered once by RateCardEditor so every tier's location input shares it. */
export const LOCATIONS_LIST_ID = "rate-card-locations";

/** Hotel Partners records a rate-card hotel can be linked to / added from. */
export type SupplierOption = PartnerHotelOption;

interface Props {
  tier: RateCardTier;
  index: number;
  count: number;
  minProfit: RateCardData["minProfit"];
  gstPercent: number;
  /** The whole card — for the cost build-up (basis, cab, activities, union cab). */
  card: RateCardData;
  suppliers: SupplierOption[];
  warningCount: number;
  open: boolean;
  onToggle: () => void;
  onChange: (tier: RateCardTier) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}

export function TierEditor({
  tier,
  index,
  count,
  minProfit,
  gstPercent,
  card,
  suppliers,
  warningCount,
  open,
  onToggle,
  onChange,
  onMove,
  onDelete,
}: Props) {
  const setCost = (key: keyof PackageSet, value: number) =>
    onChange({ ...tier, cost: { ...tier.cost, [key]: value } });
  // With a night split the cost is calculated (hotels + cab + activities +
  // union cab); otherwise it is typed by hand.
  const built = costFromBuildUp(tier, card);
  const cost = built ? built.cost : tier.cost;
  const splitNights = tier.stay.reduce((n, s) => n + s.nights, 0);
  const tierLocations = [...new Set(tier.hotels.map((h) => h.location.trim()).filter(Boolean))];
  const setStay = (stay: RateCardTier["stay"]) => onChange({ ...tier, stay });
  const night = extraNight(tier, card);

  return (
    <div className="rounded-2xl border border-border">
      <div className="flex items-center gap-2 p-3">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition", open ? "" : "-rotate-90")} />
          <span className="truncate text-sm font-bold text-foreground">{tier.label || "Untitled tier"}</span>
          <span className="shrink-0 text-[12px] text-muted-foreground">{tier.hotels.length} hotels</span>
          {warningCount > 0 ? (
            <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              {warningCount} warning{warningCount === 1 ? "" : "s"}
            </span>
          ) : null}
        </button>
        <RowActions index={index} count={count} label="tier" onMove={onMove} onDelete={onDelete} />
      </div>

      {open ? (
        <div className="space-y-5 border-t border-border p-3 sm:p-4">
          <div className="max-w-xs">
            <label className="block text-[12px] font-semibold text-muted-foreground mb-1">Tier name</label>
            <input
              value={tier.label}
              onChange={(e) => onChange({ ...tier, label: e.target.value })}
              className={cellCls}
            />
          </div>

          {/* Night split → cost build-up */}
          <div className="rounded-xl border border-dashed border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-foreground">
                Night split{" "}
                <span className="font-medium text-muted-foreground">
                  ({card.basis.nights}N/{card.basis.days}D — each night at the lowest listed hotel rate)
                </span>
              </p>
              {tier.stay.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setStay(tierLocations.map((location) => ({ location, nights: 0 })))}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Calculate cost from nights
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStay([])}
                  className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Enter cost by hand instead
                </button>
              )}
            </div>
            {tier.stay.length > 0 && (
              <>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {tier.stay.map((st, i) => {
                    const rate = stayRate(tier, st.location);
                    return (
                      <div key={i} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1.5">
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{st.location}</span>
                        <input
                          type="number"
                          min={0}
                          value={st.nights}
                          onChange={(e) =>
                            setStay(replaceAt(tier.stay, i, { ...st, nights: Math.max(0, parseInt(e.target.value, 10) || 0) }))
                          }
                          className="w-14 rounded-md border border-border bg-background px-1.5 py-1 text-right text-xs"
                          aria-label={`${st.location} nights`}
                        />
                        <span className="text-[11px] text-muted-foreground">
                          N × {rate == null ? "no rate" : formatInr(rate)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {built && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Hotels {formatInr(built.hotels)} + {card.costBuild.vehicle} {formatInr(built.cab)} = Base{" "}
                    {formatInr(built.cost.base)} · + activities {formatInr(built.activities)} · + union cab{" "}
                    {formatInr(built.unionCab)}
                  </p>
                )}
                {splitNights !== card.basis.nights && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Night split adds up to {splitNights}N, the basis is {card.basis.nights}N.
                  </p>
                )}
                {built && built.missing.length > 0 && (
                  <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                    No hotel rate listed for: {built.missing.join(", ")}.
                  </p>
                )}
              </>
            )}
          </div>

          {/* Package prices — staff enter the internal cost; B2B and customer
              prices are calculated: cost + profit, then GST on top. */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-[12px] text-muted-foreground">
                  <th className="py-1.5 pr-2 text-left font-semibold">Package price</th>
                  {PACKAGE_COLUMNS.map((c) => (
                    <th key={c.key} className="px-1 py-1.5 text-right font-semibold">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-1 pr-2 text-foreground">
                    <span className="font-semibold">Cost</span>
                    <span className="ml-1.5 text-[11px] text-muted-foreground">internal</span>
                  </td>
                  {PACKAGE_COLUMNS.map((c) => (
                    <td key={c.key} className="px-1 py-1">
                      {built ? (
                        <p className="px-2 py-1.5 text-right text-sm font-bold tabular-nums text-foreground" title="Calculated from the night split">
                          {formatInr(cost[c.key])}
                        </p>
                      ) : (
                        <AmountInput
                          ariaLabel={`cost ${c.label}`}
                          value={tier.cost[c.key] || null}
                          nullable
                          onChange={(v) => setCost(c.key, v ?? 0)}
                        />
                      )}
                    </td>
                  ))}
                </tr>
                {(["b2b", "customer"] as const).map((row) => {
                  const rowLabel = row === "b2b" ? "B2B" : "Customer";
                  const fixed = tier.basePrice[row];
                  const prices = tierRowPrices(tier, cost, row, { minProfit, gstPercent });
                  const cell = (key: keyof PackageSet, value: (price: number, cost: number) => number) =>
                    cost[key] > 0 ? formatInr(value(prices[key], cost[key])) : "—";
                  return (
                    <Fragment key={row}>
                      {/* Thick rule between the B2B and Customer blocks; dashed under Cost. */}
                      <tr
                        className={cn(
                          "border-border text-[12px]",
                          row === "customer" ? "border-t-2" : "border-t border-dashed",
                        )}
                      >
                        <td className="pt-2 pb-1 pr-2 text-muted-foreground">
                          {rowLabel} profit{" "}
                          <span className="ml-1">{fixed != null ? "(fixed price)" : `(+${formatInr(minProfit[row])})`}</span>
                        </td>
                        {PACKAGE_COLUMNS.map((c) => (
                          <td key={c.key} className="px-3 pt-2 pb-1 text-right tabular-nums text-foreground/80">
                            {cell(c.key, (price, colCost) => profitOf(price, colCost, gstPercent))}
                          </td>
                        ))}
                      </tr>
                      <tr className="text-[12px]">
                        <td className="py-1 pr-2 text-muted-foreground">
                          {rowLabel} GST ({gstPercent}%, included)
                        </td>
                        {PACKAGE_COLUMNS.map((c) => (
                          <td key={c.key} className="px-3 py-1 text-right tabular-nums text-muted-foreground">
                            {cell(c.key, (price) => gstIn(price, gstPercent))}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-2 font-semibold text-foreground">{rowLabel} price</td>
                        {PACKAGE_COLUMNS.map((c) => {
                          const colCost = cost[c.key];
                          const stored = tier.packages[row][c.key];
                          return (
                            <td
                              key={c.key}
                              className="px-3 py-1.5 text-right font-bold tabular-nums text-foreground"
                              title={colCost > 0 ? undefined : "Enter the cost to calculate this price"}
                            >
                              {colCost > 0 ? (
                                formatInr(prices[c.key])
                              ) : (
                                <span className="font-normal text-muted-foreground">
                                  {stored > 0 ? `${formatInr(stored)} · set cost` : "—"}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Extra / fewer night — calculated, same for B2B and customer */}
          <p className="text-[12px] text-muted-foreground">
            <span className="font-semibold text-foreground">Extra night:</span>{" "}
            {night ? (
              <>
                +{formatInr(night.price)} per night for {card.basis.pax}, B2B &amp; customer ({night.location} hotel +{" "}
                {card.costBuild.vehicle} day {formatInr(night.cost)} + {gstPercent}% GST, rounded up) · one night less −
                {formatInr(night.price)}
              </>
            ) : (
              "set the night split and hotel rates to calculate it."
            )}
          </p>

          {/* Fixed base price — e.g. a price already advertised */}
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-border p-3">
            <p className="w-full text-xs font-bold text-foreground">
              Fixed Base price{" "}
              <span className="font-medium text-muted-foreground">
                (optional, incl. GST — e.g. a price used in an ad; leave blank to use cost + profit)
              </span>
            </p>
            {(["b2b", "customer"] as const).map((row) => (
              <div key={row} className="w-40">
                <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">
                  {row === "b2b" ? "B2B" : "Customer"}
                </label>
                <AmountInput
                  ariaLabel={`fixed ${row} base price`}
                  value={tier.basePrice[row]}
                  nullable
                  onChange={(v) => onChange({ ...tier, basePrice: { ...tier.basePrice, [row]: v } })}
                />
              </div>
            ))}
          </div>

          {/* Hotels */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-foreground">Hotels</p>
            {tier.hotels.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-[12px] text-muted-foreground">
                No hotels yet — add them from Hotel Partners below.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="text-[12px] text-muted-foreground">
                      <th className="py-1.5 pr-1 text-left font-semibold">Location</th>
                      <th className="px-1 py-1.5 text-left font-semibold">Hotel (from Hotel Partners)</th>
                      <th className="px-1 py-1.5 text-right font-semibold">Per night</th>
                      <th className="px-1 py-1.5 text-right font-semibold">Extra bed</th>
                      <th className="px-1 py-1.5 text-right font-semibold" title="Child 6–12 years, no extra bed">
                        CNB (6–12 yrs)
                      </th>
                      <th className="px-1 py-1.5 text-right font-semibold">Family room</th>
                      <th className="w-24" />
                    </tr>
                  </thead>
                  <tbody>
                    {tier.hotels.map((hotel, i) => {
                      const setHotel = (patch: Partial<typeof hotel>) =>
                        onChange({ ...tier, hotels: replaceAt(tier.hotels, i, { ...hotel, ...patch }) });
                      return (
                        <tr
                          key={i}
                          className={cn(
                            // Thick rule where a new place starts, thin between its hotels.
                            i > 0 &&
                              (hotel.location.trim().toLowerCase() !== tier.hotels[i - 1].location.trim().toLowerCase()
                                ? "border-t-2 border-border"
                                : "border-t border-border/60"),
                          )}
                        >
                          <td className="w-36 py-1 pr-1">
                            <input
                              list={LOCATIONS_LIST_ID}
                              value={hotel.location}
                              onChange={(e) => setHotel({ location: e.target.value })}
                              className={cellCls}
                              aria-label="Location"
                            />
                          </td>
                          <td className="px-1 py-1">
                            <HotelSelect
                              hotel={hotel}
                              suppliers={suppliers}
                              onPick={(p) =>
                                setHotel({
                                  supplierId: p.id,
                                  name: p.hotelName,
                                  perNight: p.perNight ?? hotel.perNight,
                                  extraBed: p.extraBed ?? hotel.extraBed,
                                  childNoBed: p.childNoBed ?? hotel.childNoBed,
                                  familyRoom: p.familyRoom ?? hotel.familyRoom,
                                })
                              }
                            />
                          </td>
                          <td className="w-28 px-1 py-1">
                            <AmountInput
                              ariaLabel="Per night"
                              value={hotel.perNight}
                              onChange={(v) => setHotel({ perNight: v ?? 0 })}
                            />
                          </td>
                          <td className="w-28 px-1 py-1">
                            <AmountInput
                              ariaLabel="Extra bed"
                              nullable
                              value={hotel.extraBed}
                              onChange={(v) => setHotel({ extraBed: v })}
                            />
                          </td>
                          <td className="w-28 px-1 py-1">
                            <AmountInput
                              ariaLabel="CNB (6–12 yrs)"
                              nullable
                              value={hotel.childNoBed}
                              onChange={(v) => setHotel({ childNoBed: v })}
                            />
                          </td>
                          <td className="w-28 px-1 py-1">
                            <AmountInput
                              ariaLabel="Family room"
                              nullable
                              value={hotel.familyRoom}
                              onChange={(v) => setHotel({ familyRoom: v })}
                            />
                          </td>
                          <td className="py-1 pl-1">
                            <RowActions
                              index={i}
                              count={tier.hotels.length}
                              label="hotel"
                              onMove={(d) => onChange({ ...tier, hotels: moveItem(tier.hotels, i, d) })}
                              onDelete={() => onChange({ ...tier, hotels: tier.hotels.filter((_, j) => j !== i) })}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <AddPartnerHotel
              tier={tier}
              suppliers={suppliers}
              onAdd={(row) => onChange({ ...tier, hotels: [...tier.hotels, row] })}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Pick a place, then one of its Hotel Partners hotels — added with its
 *  current Deluxe / extra-bed / CNB / family MAP rates and linked for agents. */
function AddPartnerHotel({
  tier,
  suppliers,
  onAdd,
}: {
  tier: RateCardTier;
  suppliers: SupplierOption[];
  onAdd: (row: RateCardTier["hotels"][number]) => void;
}) {
  const places = [...new Set([...tier.stay.map((s) => s.location), ...tier.hotels.map((h) => h.location)].filter(Boolean))];
  const [place, setPlace] = useState(places[0] ?? "Srinagar");
  const [pick, setPick] = useState("");
  const taken = new Set(tier.hotels.map((h) => h.supplierId).filter(Boolean));
  const options = partnersForLocation(suppliers, place).filter((o) => !taken.has(o.id));
  const chosen = options.find((o) => o.id === pick);
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-border p-3">
      <div className="w-40">
        <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">Place</label>
        <input
          list={LOCATIONS_LIST_ID}
          value={place}
          onChange={(e) => {
            setPlace(e.target.value);
            setPick("");
          }}
          className={cellCls}
          aria-label="Place"
        />
      </div>
      <div className="min-w-0 flex-1 basis-60">
        <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">
          Hotel Partners hotel ({options.length} available)
        </label>
        <select value={pick} onChange={(e) => setPick(e.target.value)} className={cellCls} aria-label="Hotel Partners hotel">
          <option value="">Choose a hotel…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.hotelName}
              {o.perNight != null ? ` — ${formatInr(o.perNight)} MAP` : " — no rate yet"}
              {o.extraBed != null ? ` · EB ${formatInr(o.extraBed)}` : ""}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        disabled={!chosen}
        onClick={() => {
          if (!chosen) return;
          onAdd({
            location: place.trim(),
            name: chosen.hotelName,
            perNight: chosen.perNight ?? 0,
            extraBed: chosen.extraBed,
            childNoBed: chosen.childNoBed,
            familyRoom: chosen.familyRoom,
            supplierId: chosen.id,
          });
          setPick("");
        }}
        className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
      >
        Add from Hotel Partners
      </button>
    </div>
  );
}

/** The row's hotel, picked from Hotel Partners in the row's place — the pick
 *  sets the name, the link (photo + Google link for agents) and its rates. A
 *  row saved before linking keeps its name until a partner hotel is picked. */
function HotelSelect({
  hotel,
  suppliers,
  onPick,
}: {
  hotel: RateCardTier["hotels"][number];
  suppliers: SupplierOption[];
  onPick: (p: SupplierOption) => void;
}) {
  const here = partnersForLocation(suppliers, hotel.location);
  const linked = hotel.supplierId ? suppliers.find((o) => o.id === hotel.supplierId) : undefined;
  const options = linked && !here.some((o) => o.id === linked.id) ? [linked, ...here] : here;
  return (
    <select
      value={hotel.supplierId ?? ""}
      onChange={(e) => {
        const p = suppliers.find((o) => o.id === e.target.value);
        if (p) onPick(p);
      }}
      className={cn(cellCls, !hotel.supplierId && "text-amber-700 dark:text-amber-300")}
      aria-label="Hotel"
      title={hotel.supplierId ? undefined : "Not linked to Hotel Partners — agents see no photo or Google link"}
    >
      {!hotel.supplierId && (
        <option value="">{hotel.name ? `${hotel.name} — not in Hotel Partners` : "Choose a hotel…"}</option>
      )}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.hotelName}
          {o.perNight != null ? ` — ${formatInr(o.perNight)} MAP` : ""}
        </option>
      ))}
    </select>
  );
}
