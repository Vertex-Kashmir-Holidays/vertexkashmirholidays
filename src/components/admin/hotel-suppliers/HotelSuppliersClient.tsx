"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Mail,
  Download,
  Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/atoms/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/organisms/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/organisms/select";
import { PriceRangeSlider } from "@/components/ui/molecules/PriceRangeSlider";
import {
  HOTEL_DESTINATIONS,
  HOTEL_CATEGORIES,
  HOTEL_CATEGORY_LABELS,
  CATEGORY_SORT_ORDER,
  MEAL_PLAN_LEGEND,
  ROOM_CATEGORIES,
  hotelRoomCategories,
  type RoomCategoryValue,
  getMinMapRate,
  getDeluxeMapRate,
  parseRatingValue,
  formatHotelRating,
  rateNeedsRefresh,
  type HotelCategoryValue,
  type HotelData,
} from "@/lib/hotelSuppliers/schema";
import { buildHotelExportWorkbook } from "@/lib/hotelSuppliers/export";
import { AdminSearchInput } from "@/components/ui/molecules/admin-search-input";
import {
  LIST_FILTER_TRIGGER,
  LIST_SEARCH_CLASS,
  ListFilterToggle,
  ListRefreshButton,
  ListResultsCount,
} from "@/components/admin/ui/ListFilterBar";
import { RequestRatesDialog } from "./RequestRatesDialog";
import { HotelPhotos } from "./HotelPhotos";

export interface HotelSupplierRecord {
  id: string;
  hotelName: string;
  destination: string;
  category: HotelCategoryValue;
  isActive: boolean;
  recommended: boolean;
  hasFamilyRoom: boolean;
  /** Auto-derived from booking stays linked to this hotel and marked Confirmed. */
  confirmedStays: number;
  roomNights: number;
  /** "YYYY-MM-DD" of the latest confirmed check-in, or null. */
  lastStay: string | null;
  lastRateRequestSentAt: string | null;
  data: HotelData;
  createdAt: string;
  updatedAt: string;
  // Plan Your Kashmir Trip public hotel carousel — see this field's own doc
  // comment in prisma/schema.prisma. showOnWebsite is the only one of these
  // that's a genuine publish gate; the others are inert until it's true.
  coverImageUrl: string | null;
  roomImageUrl: string | null;
  roomImage2Url: string | null;
  showOnWebsite: boolean;
  // System-derived (POST /api/hotel-suppliers/[id]/like) — read-only here.
  publicLikeCount: number;
}

interface Props {
  initialHotels: HotelSupplierRecord[];
  canCreate: boolean;
  canEdit: boolean;
}

type TriState = "ALL" | "YES" | "NO";

/** Bookings given to the hotel = booking stays linked to it and marked Confirmed. */
const totalBookings = (h: HotelSupplierRecord) => h.confirmedStays;
type SortMode = "category" | "price-asc" | "rating-desc";
type PageSize = 20 | 50 | 100 | 200 | "ALL";

const PAGE_SIZE_OPTIONS: { value: PageSize; label: string }[] = [
  { value: 20, label: "20 / page" },
  { value: 50, label: "50 / page" },
  { value: 100, label: "100 / page" },
  { value: 200, label: "200 / page" },
  { value: "ALL", label: "All" },
];

const CATEGORY_OPTIONS = HOTEL_CATEGORIES.map((c) => ({
  value: c,
  label: HOTEL_CATEGORY_LABELS[c],
}));
// Columns before Actions: Select, Name, Photo, Email, Category, Family Room,
// Rating, MAP (Deluxe), Valid Till, Bookings — kept as one
// constant so the expand-row colSpan can't silently drift from the header
// count. Location and the full per-room rate table live in the expanded row only.
const HOTEL_COL_COUNT = 11;

// Snaps the price slider's handles to clean values, same convention as the
// Tours listing filter (see ToursPageClient's PRICE_STEP).
const HOTEL_PRICE_STEP = 500;

// List view remembered across hotel-page visits (see the restore effect).
const VIEW_STORAGE_KEY = "hotel-rates:view";
const SCROLL_STORAGE_KEY = "hotel-rates:scroll";
interface SavedView {
  activeTab: string;
  search: string;
  categoryFilter: "ALL" | HotelCategoryValue;
  recommendedFilter: TriState;
  roomCategoryFilter: "ALL" | RoomCategoryValue;
  sentFilter: TriState;
  emailFilter: TriState;
  bookedFilter: TriState;
  sortMode: SortMode;
  pageSize: PageSize;
}
function pickView(v: SavedView): SavedView {
  return {
    activeTab: v.activeTab,
    search: v.search,
    categoryFilter: v.categoryFilter,
    recommendedFilter: v.recommendedFilter,
    roomCategoryFilter: v.roomCategoryFilter,
    sentFilter: v.sentFilter,
    emailFilter: v.emailFilter,
    bookedFilter: v.bookedFilter,
    sortMode: v.sortMode,
    pageSize: v.pageSize,
  };
}

function fmtMoney(n: number | null): string {
  return n == null ? "—" : `₹${n.toLocaleString("en-IN")}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function HotelSuppliersClient({
  initialHotels,
  canCreate,
  canEdit,
}: Props) {
  const [activeTab, setActiveTab] = useState<string>(HOTEL_DESTINATIONS[0]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | HotelCategoryValue>("ALL");
  const [recommendedFilter, setRecommendedFilter] = useState<TriState>("ALL");
  const [roomCategoryFilter, setRoomCategoryFilter] = useState<"ALL" | RoomCategoryValue>("ALL");
  const [sentFilter, setSentFilter] = useState<TriState>("ALL");
  const [emailFilter, setEmailFilter] = useState<TriState>("ALL");
  const [bookedFilter, setBookedFilter] = useState<TriState>("ALL");
  const [priceRange, setPriceRange] = useState<[number, number] | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("price-asc");
  // Phones only: the dropdowns + price slider stay folded behind the filter
  // icon. From md up they're always shown and this flag is ignored.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  // Phones: locations are one swipeable row — keep the chosen one in view.
  const locationTabsRef = useRef<HTMLDivElement>(null);
  const tabsMounted = useRef(false);
  useEffect(() => {
    if (!tabsMounted.current) {
      tabsMounted.current = true;
      return;
    }
    locationTabsRef.current
      ?.querySelector<HTMLElement>('[data-state="active"]')
      ?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [activeTab]);
  const [pageSize, setPageSize] = useState<PageSize>(20);
  const [page, setPage] = useState(1);
  const [requestRatesFor, setRequestRatesFor] = useState<HotelSupplierRecord | null>(null);
  // Selection persists across tab/filter/page changes so a user can build up
  // a cross-tab export set, same convention as OfflineConversionsClient's bulk-retry selection.
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllOnPage() {
    const pageIds = pagedRows.map((h) => h.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  }

  async function exportSelected() {
    const chosen = initialHotels.filter((h) => selected.has(h.id));
    const wb = buildHotelExportWorkbook(
      chosen.map((h) => ({
        hotelName: h.hotelName,
        destination: h.destination,
        phone: h.data.property.phone,
        email: h.data.property.email,
        mapUrl: h.data.property.mapUrl,
        rate: h.data.rate,
      })),
    );
    const buffer = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(
      new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `hotel-rates-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${chosen.length} hotel${chosen.length === 1 ? "" : "s"} to Excel.`);
  }

  // Price bounds for the slider come from the active destination tab only
  // (not the other filters) — same convention as Tours' priceBounds, so the
  // slider's range doesn't shrink out from under the user as they filter.
  const priceBounds = useMemo(() => {
    const prices = initialHotels
      .filter((h) => h.destination === activeTab)
      .map((h) => getMinMapRate(h.data.rate))
      .filter((p): p is number => p != null);
    if (prices.length === 0) return { min: 0, max: 0 };
    return {
      min: Math.floor(Math.min(...prices) / HOTEL_PRICE_STEP) * HOTEL_PRICE_STEP,
      max: Math.ceil(Math.max(...prices) / HOTEL_PRICE_STEP) * HOTEL_PRICE_STEP,
    };
  }, [initialHotels, activeTab]);

  // A different destination tab has different price bounds — a stale
  // manual selection from the previous tab wouldn't make sense here.
  useEffect(() => {
    setPriceRange(null);
  }, [activeTab]);

  const [priceLo, priceHi] = priceRange ?? [priceBounds.min, priceBounds.max];
  const effectivePriceRange: [number, number] = [priceLo, priceHi];

  // Badge on the mobile filter icon — sort and page size aren't filters.
  const activeFilterCount =
    [categoryFilter, recommendedFilter, roomCategoryFilter, sentFilter, emailFilter, bookedFilter].filter(
      (f) => f !== "ALL",
    ).length + (priceLo > priceBounds.min || priceHi < priceBounds.max ? 1 : 0);

  const rows = useMemo(() => {
    const filtered = initialHotels.filter((h) => {
      if (h.destination !== activeTab) return false;
      if (categoryFilter !== "ALL" && h.category !== categoryFilter) return false;
      if (recommendedFilter !== "ALL" && h.recommended !== (recommendedFilter === "YES"))
        return false;
      if (
        roomCategoryFilter !== "ALL" &&
        !hotelRoomCategories(h.data.rate, h.hasFamilyRoom).has(roomCategoryFilter)
      )
        return false;
      if (sentFilter !== "ALL" && !!h.lastRateRequestSentAt !== (sentFilter === "YES"))
        return false;
      if (emailFilter !== "ALL" && !!h.data.property.email !== (emailFilter === "YES"))
        return false;
      if (bookedFilter !== "ALL" && totalBookings(h) > 0 !== (bookedFilter === "YES")) return false;
      if (search && !h.hotelName.toLowerCase().includes(search.toLowerCase())) return false;
      const minMap = getMinMapRate(h.data.rate);
      // Once the user has manually narrowed the range, a hotel with no rate
      // on file can't be said to fall inside it — exclude it. Left alone
      // (priceRange still null, full bounds), keep showing everything so
      // hotels awaiting a rate aren't hidden by default.
      if (priceRange && minMap == null) return false;
      if (minMap != null && (minMap < priceLo || minMap > priceHi)) return false;
      return true;
    });

    let sorted: HotelSupplierRecord[];
    if (sortMode === "price-asc") {
      sorted = filtered.sort((a, b) => {
        const pa = getMinMapRate(a.data.rate);
        const pb = getMinMapRate(b.data.rate);
        if (pa == null && pb == null) return a.hotelName.localeCompare(b.hotelName);
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pa - pb;
      });
    } else if (sortMode === "rating-desc") {
      sorted = filtered.sort((a, b) => {
        const ra = parseRatingValue(a.data.rating);
        const rb = parseRatingValue(b.data.rating);
        if (ra == null && rb == null) return a.hotelName.localeCompare(b.hotelName);
        if (ra == null) return 1;
        if (rb == null) return -1;
        return rb - ra;
      });
    } else {
      sorted = filtered.sort((a, b) => {
        const catDiff = CATEGORY_SORT_ORDER[a.category] - CATEGORY_SORT_ORDER[b.category];
        return catDiff !== 0 ? catDiff : a.hotelName.localeCompare(b.hotelName);
      });
    }

    // Price and rating sorts are exactly what they say (no-price / no-rating
    // hotels already last) — floating booked/recommended hotels on top broke
    // the Low → High order.
    if (sortMode !== "category") return sorted;

    // Category view: hotels we have given bookings to float to the top (most
    // booked first), then recommended ones — Array.prototype.sort is stable, so
    // ties keep the ordering already established above. Hotels with no price
    // (no MAP rate) always go last, whatever their category, bookings or
    // recommendation.
    const hasPrice = (h: HotelSupplierRecord) => getMinMapRate(h.data.rate) != null;
    return sorted
      .sort((a, b) => (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0))
      .sort((a, b) => totalBookings(b) - totalBookings(a))
      .sort((a, b) => Number(hasPrice(b)) - Number(hasPrice(a)));
  }, [
    initialHotels,
    activeTab,
    categoryFilter,
    recommendedFilter,
    roomCategoryFilter,
    sentFilter,
    emailFilter,
    bookedFilter,
    sortMode,
    search,
    priceLo,
    priceHi,
  ]);

  const totalPages = pageSize === "ALL" ? 1 : Math.max(1, Math.ceil(rows.length / pageSize));

  // Filters/sort/page-size changes reshuffle `rows`, so the current page can
  // land past the new last page (or just be stale) — snap back to page 1.
  // Keyed on the filter values (not `rows`) so restoring a saved view below
  // can keep its page.
  const view: SavedView = {
    activeTab,
    search,
    categoryFilter,
    recommendedFilter,
    roomCategoryFilter,
    sentFilter,
    emailFilter,
    bookedFilter,
    sortMode,
    pageSize,
  };
  const viewKey = JSON.stringify(view);
  const lastViewKey = useRef<string | null>(null);
  useEffect(() => {
    if (lastViewKey.current !== null && lastViewKey.current !== viewKey) setPage(1);
    lastViewKey.current = viewKey;
  }, [viewKey]);

  // Back from a hotel's page lands where the user was: same tab, filters,
  // page and scroll position (this browser tab only, via sessionStorage).
  const [restoreScrollTo, setRestoreScrollTo] = useState<number | null>(null);
  const restored = useRef(false);
  useEffect(() => {
    const raw = sessionStorage.getItem(VIEW_STORAGE_KEY);
    restored.current = true;
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as SavedView & { page: number };
      if (!(HOTEL_DESTINATIONS as readonly string[]).includes(saved.activeTab)) return;
      lastViewKey.current = JSON.stringify({ ...view, ...pickView(saved) });
      setActiveTab(saved.activeTab);
      setSearch(saved.search);
      setCategoryFilter(saved.categoryFilter);
      setRecommendedFilter(saved.recommendedFilter);
      setRoomCategoryFilter(saved.roomCategoryFilter);
      setSentFilter(saved.sentFilter);
      setEmailFilter(saved.emailFilter);
      setBookedFilter(saved.bookedFilter);
      setSortMode(saved.sortMode);
      setPageSize(saved.pageSize);
      setPage(saved.page);
      setRestoreScrollTo(Number(sessionStorage.getItem(SCROLL_STORAGE_KEY)) || 0);
    } catch {
      // Unreadable saved view — start fresh.
    }
    // Mount only: restores the saved view once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (restoreScrollTo === null) return;
    const main = document.querySelector("main");
    requestAnimationFrame(() => main?.scrollTo({ top: restoreScrollTo }));
    setRestoreScrollTo(null);
  }, [restoreScrollTo]);
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    const onScroll = () => sessionStorage.setItem(SCROLL_STORAGE_KEY, String(main.scrollTop));
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    sessionStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ ...view, page }));
  });

  const pageStart = pageSize === "ALL" ? 0 : (page - 1) * pageSize;
  const pagedRows = pageSize === "ALL" ? rows : rows.slice(pageStart, pageStart + pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-foreground text-xl">Hotel Rates</h2>
          <p className="text-muted-foreground text-xs mt-0.5">
            Curated hotel options and exact supplier EP/CP/MAP net rates for itinerary and quotation
            prep.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={exportSelected}
            disabled={selected.size === 0}
            className="flex items-center gap-1.5 border border-border text-xs font-bold px-3.5 py-2 rounded-xl transition-colors hover:bg-muted disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Export Selected ({selected.size})
          </button>
          {canCreate && (
            <Link
              href={`/admin/hotel-suppliers/new?destination=${encodeURIComponent(activeTab)}`}
              className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-white text-sm font-bold px-4 py-2.5 rounded-xl transition-colors shadow-sm shadow-primary/25"
            >
              <Plus className="w-4 h-4" />
              Add Hotel
            </Link>
          )}
        </div>
      </div>

      {/* Meal plan legend */}
      <div className="bg-card rounded-2xl border border-border shadow-sm px-4 py-3">
        <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
          Meal Plan Codes
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {MEAL_PLAN_LEGEND.map((l) => (
            <p key={l.code} className="text-xs text-muted-foreground">
              <strong className="text-foreground font-bold">{l.code}</strong>{" "}
              <span className="text-muted-foreground/70">→</span> {l.meaning}
            </p>
          ))}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        {/* One swipeable row on phones (10 locations would otherwise wrap into
            4–5 rows above the list); wraps as before from md up. */}
        <TabsList
          ref={locationTabsRef}
          className="snap-x snap-mandatory flex-nowrap gap-2 border-none px-0 pb-1 md:snap-none md:flex-wrap md:pb-0"
        >
          {HOTEL_DESTINATIONS.map((d) => {
            const count = initialHotels.filter((h) => h.destination === d).length;
            return (
              <TabsTrigger
                key={d}
                value={d}
                className={cn(
                  "shrink-0 snap-start rounded-xl border px-3 py-1.5 text-[12px] font-bold whitespace-nowrap transition-colors md:px-4 md:py-2 md:text-[13px]",
                  "border-border text-muted-foreground hover:text-foreground hover:border-primary/40",
                  "data-[state=active]:bg-primary data-[state=active]:text-white data-[state=active]:border-primary data-[state=active]:shadow-sm data-[state=active]:shadow-primary/25",
                )}
              >
                {d}
                <span className="ml-1.5 font-normal opacity-80">({count})</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="bg-card rounded-2xl border border-border shadow-sm">
        {/* Filter bar — shared with Leads/Proposals/Bookings (ListFilterBar). */}
        <div className="flex flex-wrap gap-3 p-4">
          <AdminSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search hotel..."
            className={LIST_SEARCH_CLASS}
          />

          <ListFilterToggle
            open={filtersOpen}
            onToggle={() => setFiltersOpen((o) => !o)}
            activeCount={activeFilterCount}
          />

          {/* display:contents keeps the dropdowns in the bar's wrap on md+. */}
          <div className={cn("contents", !filtersOpen && "max-md:hidden")}>
          <Select
            value={categoryFilter}
            onValueChange={(v) => setCategoryFilter(v as typeof categoryFilter)}
          >
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All categories</SelectItem>
              {CATEGORY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={recommendedFilter}
            onValueChange={(v) => setRecommendedFilter(v as TriState)}
          >
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Recommended" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All hotels</SelectItem>
              <SelectItem value="YES">Recommended</SelectItem>
              <SelectItem value="NO">Not recommended</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={roomCategoryFilter}
            onValueChange={(v) => setRoomCategoryFilter(v as "ALL" | RoomCategoryValue)}
          >
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Room category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All room categories</SelectItem>
              {ROOM_CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sentFilter} onValueChange={(v) => setSentFilter(v as TriState)}>
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Rate request" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Sent or not</SelectItem>
              <SelectItem value="YES">Request sent</SelectItem>
              <SelectItem value="NO">Never sent</SelectItem>
            </SelectContent>
          </Select>

          <Select value={emailFilter} onValueChange={(v) => setEmailFilter(v as TriState)}>
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Email" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Email or not</SelectItem>
              <SelectItem value="YES">Has email</SelectItem>
              <SelectItem value="NO">No email</SelectItem>
            </SelectContent>
          </Select>

          <Select value={bookedFilter} onValueChange={(v) => setBookedFilter(v as TriState)}>
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Bookings" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Booked or not</SelectItem>
              <SelectItem value="YES">Has bookings</SelectItem>
              <SelectItem value="NO">No bookings</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortMode} onValueChange={(v) => setSortMode(v as SortMode)}>
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="category">Sort: Category</SelectItem>
              <SelectItem value="price-asc">Sort: Price (Low → High)</SelectItem>
              <SelectItem value="rating-desc">Sort: Rating (High → Low)</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={String(pageSize)}
            onValueChange={(v) => setPageSize(v === "ALL" ? "ALL" : (Number(v) as PageSize))}
          >
            <SelectTrigger className={LIST_FILTER_TRIGGER}>
              <SelectValue placeholder="Page size" />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={String(o.value)}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          </div>

          <ListResultsCount>
            {rows.length} hotel{rows.length === 1 ? "" : "s"} in {activeTab}
          </ListResultsCount>

          <ListRefreshButton
            onClick={() => startRefresh(() => router.refresh())}
            refreshing={refreshing}
          />
        </div>

        {priceBounds.max > priceBounds.min && (
          <div
            className={cn("border-t border-border px-4 py-3.5", !filtersOpen && "hidden md:block")}
          >
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
              Price Range{" "}
              <span className="font-normal normal-case">(cheapest room&apos;s MAP)</span>
            </p>
            <div className="max-w-sm">
              <PriceRangeSlider
                min={priceBounds.min}
                max={priceBounds.max}
                step={HOTEL_PRICE_STEP}
                value={effectivePriceRange}
                onChange={setPriceRange}
              />
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="table-cards table-cards-compact table-cards-dashed w-full text-sm">
            <thead>
              <tr className="bg-muted border-t border-b border-border">
                <th className="px-3 py-3 w-8">
                  <input
                    type="checkbox"
                    className="cbx"
                    checked={pagedRows.length > 0 && pagedRows.every((h) => selected.has(h.id))}
                    onChange={toggleSelectAllOnPage}
                    aria-label="Select all hotels on this page"
                  />
                </th>
                {[
                  "Name",
                  "Photo",
                  "Email",
                  "Category",
                  "Family Room",
                  "Rating",
                  "MAP (Deluxe)",
                  "Valid Till",
                  "Bookings",
                  "Actions",
                ].map((h, i) => (
                  <th
                    key={h}
                    className={cn(
                      "text-left px-3 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wide whitespace-nowrap",
                      i === 0 && "sticky left-0 bg-muted z-10",
                    )}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={HOTEL_COL_COUNT}
                    className="px-4 py-12 text-center text-muted-foreground text-sm"
                  >
                    No hotels match the current filters for {activeTab}.
                  </td>
                </tr>
              ) : (
                pagedRows.map((hotel) => (
                  <HotelRow
                    key={hotel.id}
                    hotel={hotel}
                    canEdit={canEdit}
                    selected={selected.has(hotel.id)}
                    onToggleSelect={() => toggleSelected(hotel.id)}
                    onRequestRatesClick={() => setRequestRatesFor(hotel)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {pageSize !== "ALL" && rows.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Showing {pageStart + 1}–{Math.min(pageStart + pageSize, rows.length)} of {rows.length}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="text-xs font-bold text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-lg border border-border transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                Previous
              </button>
              <span className="text-xs text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="text-xs font-bold text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-lg border border-border transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {requestRatesFor && (
        <RequestRatesDialog
          hotelId={requestRatesFor.id}
          hotelName={requestRatesFor.hotelName}
          defaultEmail={requestRatesFor.data.property.email ?? ""}
          open={!!requestRatesFor}
          onOpenChange={(open) => {
            if (!open) setRequestRatesFor(null);
          }}
        />
      )}

    </div>
  );
}

interface HotelRowProps {
  hotel: HotelSupplierRecord;
  canEdit: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onRequestRatesClick: () => void;
}

// Read-only summary row — everything is edited on the hotel's own page
// (/admin/hotel-suppliers/[id]), which the row (and the View action) opens.
function HotelRow({ hotel, canEdit, selected, onToggleSelect, onRequestRatesClick }: HotelRowProps) {
  const router = useRouter();
  const href = `/admin/hotel-suppliers/${hotel.id}`;
  const needsRateRequest = rateNeedsRefresh(hotel.data.rate);
  const hasEmail = !!hotel.data.property.email;

  return (
    <tr
      // Recommended hotels are tinted green (the row colour replaces a column).
      data-highlight={hotel.recommended || undefined}
      onClick={() => router.push(href)}
      className={cn(
        "cursor-pointer hover:bg-muted/50 transition-colors",
        hotel.recommended && "bg-emerald-500/[0.06] hover:bg-emerald-500/10",
      )}
    >
      <td data-mobile-hidden className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          className="cbx"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select ${hotel.hotelName}`}
        />
      </td>
      <td
        data-span="full"
        className={cn(
          "sticky left-0 bg-card px-3 py-2.5 font-semibold text-foreground max-md:static max-md:bg-transparent",
          hotel.recommended && "bg-emerald-50 dark:bg-emerald-950/40",
        )}
      >
        <Link href={href} onClick={(e) => e.stopPropagation()} className="hover:text-primary">
          {hotel.hotelName}
        </Link>
      </td>
      <td data-media className="px-3 py-1.5">
        <HotelPhotos
          variant="thumb"
          hotelName={hotel.hotelName}
          coverImageUrl={hotel.coverImageUrl}
          roomImageUrl={hotel.roomImageUrl}
          roomImage2Url={hotel.roomImage2Url}
        />
      </td>
      <td data-wide className="px-3 py-2.5 text-muted-foreground max-md:text-foreground">
        {/* Phones: the select box sits beside the email (its own column is hidden). */}
        <div className="flex items-center gap-2.5">
          <input
            type="checkbox"
            className="cbx md:hidden"
            checked={selected}
            onChange={onToggleSelect}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Select ${hotel.hotelName}`}
          />
          <span className="min-w-0 max-md:break-all">{hotel.data.property.email || "—"}</span>
        </div>
      </td>
      <td data-label="Category" className="px-3 py-2.5" title="Auto-set from the cheapest room's MAP rate">
        <Badge className="max-md:bg-transparent max-md:p-0 max-md:text-foreground">{HOTEL_CATEGORY_LABELS[hotel.category]}</Badge>
      </td>
      <td data-label="Family Room" className="px-3 py-2.5">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap max-md:p-0 max-md:text-[12px]",
            "max-md:bg-transparent",
            hotel.hasFamilyRoom
              ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
              : "bg-muted text-muted-foreground max-md:text-foreground",
          )}
        >
          {hotel.hasFamilyRoom ? "Yes" : "No"}
        </span>
      </td>
      <td data-label="Rating" className="px-3 py-2.5 whitespace-nowrap">{formatHotelRating(hotel.data.rating) || "—"}</td>
      <td
        data-label="MAP (Deluxe)"
        className="px-3 py-2.5 text-right whitespace-nowrap max-md:text-left"
        title="MAP rate for the Deluxe room type"
      >
        {fmtMoney(getDeluxeMapRate(hotel.data.rate))}
      </td>
      <td data-label="Valid Till" className="px-3 py-2.5 whitespace-nowrap text-muted-foreground max-md:text-foreground">
        {fmtDate(hotel.data.rate?.validTo ?? null)}
      </td>
      <td data-label="Bookings" className="px-3 py-2.5 whitespace-nowrap">
        {totalBookings(hotel) > 0 ? (
          <span
            className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400"
            title={`${hotel.roomNights} room nights · last stay ${fmtDate(hotel.lastStay)}`}
          >
            {totalBookings(hotel)}
          </span>
        ) : (
          <span className="text-[12px] text-muted-foreground/50">—</span>
        )}
      </td>
      <td data-actions className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={onRequestRatesClick}
              disabled={!needsRateRequest || !hasEmail}
              title={
                !hasEmail
                  ? "No email on file for this hotel"
                  : needsRateRequest
                    ? "Send a B2B rate request email"
                    : "MAP rate is current — no request needed"
              }
              className="w-7 h-7 rounded-lg flex items-center justify-center text-primary hover:bg-primary/10 transition-colors disabled:opacity-30 disabled:pointer-events-none disabled:text-muted-foreground"
            >
              <Mail className="w-3.5 h-3.5" />
            </button>
          )}
          <Link
            href={href}
            title="View, edit or delete this hotel"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
          </Link>
        </div>
      </td>
    </tr>
  );
}
