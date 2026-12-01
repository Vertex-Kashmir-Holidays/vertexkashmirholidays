"use client";

// Dedicated editor for B2B itineraries — deliberately NOT the shared
// ItineraryEditor.tsx used by normal customer itineraries. That component's
// visual language (photo-hero cover, per-day/hotel image pickers, Trust
// strip, Activities, arbitrary "detail"/Highlights meta rows) maps to the
// normal ItineraryPdf.tsx, not B2bItineraryPdf.tsx — editing those fields for
// a B2B itinerary silently has zero effect on the exported PDF, which is
// exactly the ambiguity this component exists to remove. Every field below
// corresponds 1:1 to something B2bItineraryPdf.tsx actually renders
// (including Included Activities, as compact text cards without photos).
import { HotelChoicesInput } from "@/components/admin/proposal/HotelChoicesInput";
import { useCallback, useState } from "react";
import { resyncTripDates } from "@/lib/itinerary/travelDates";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Download, Plus, Trash2, Sparkles, BookmarkPlus } from "lucide-react";
import { DayPlanPicker } from "../day-plans/DayPlanPicker";
import { DayPlanFormDialog, EMPTY_DAY_PLAN } from "../day-plans/DayPlanFormDialog";
import { guessRoute } from "@/lib/dayPlans/schema";
import { downloadB2bItineraryPdf } from "@/lib/itinerary/export-pdf";
import {
  genId,
  DEFAULT_HOTEL_IMAGES,
  type ItineraryData,
  type ItineraryStatus,
  type ItineraryDay,
  type HotelRow,
} from "@/types/itinerary";
import { applyDayOrder } from "@/lib/itinerary/dayReorder";
import { buildDocumentTitle } from "@/lib/itinerary/documentTitle";
import type { B2bAgentInfo } from "./B2bItineraryPdf";
import { PdfIcon } from "./ItineraryPdf";
import { ReorderableList } from "./ReorderableList";
import { addDaysToStayDate, stayDateInputValue } from "@/lib/itinerary/stayDate";
import { B2B_DEFAULT_COVER, b2bCoverImage } from "@/lib/b2b/coverImage";
import { ImagePicker } from "./ImagePicker";
import { PublishBar, publishTo, type PublishState } from "./PublishBar";
import { VEHICLE_LIST_ID, VehicleSuggestions } from "@/components/admin/VehicleSuggestions";

// Same look as the proposal editor (ProposalEditor's rowInput / pageCard /
// greenHead / fieldLabel) so both documents feel alike while editing; the
// PDF is unchanged.
const inputCls =
  "w-full rounded-md border border-[hsl(40_14%_87%)]/80 bg-transparent px-2 py-1.5 text-sm outline-none transition-all focus:bg-muted/30 focus:ring-1 focus:ring-primary/30 dark:border-white/10 max-md:text-[16px]";
// inputCls carries w-full, which beat the w-16 on the count box and squeezed
// the Vehicle input next to it to zero width (it was invisible).
const countInputCls = inputCls.replace("w-full ", "") + " w-16 shrink-0 text-center";
const card =
  "rounded-xl border border-[hsl(40_14%_87%)] bg-white p-5 shadow-page dark:border-mute/20 dark:bg-card sm:p-8 md:p-10";
const sectionTitle = "font-serif text-2xl font-bold text-[hsl(156_40%_21%)] dark:text-primary";
const fieldLabel =
  "block text-[11px] font-semibold uppercase tracking-wide text-mute dark:text-muted-foreground mb-1";

function metaValue(day: ItineraryDay, label: string): string {
  return day.meta.find((m) => m.label.trim().toLowerCase() === label)?.value ?? "";
}

function withMetaValue(day: ItineraryDay, label: string, titleLabel: string, value: string): ItineraryDay {
  const idx = day.meta.findIndex((m) => m.label.trim().toLowerCase() === label);
  if (idx === -1) {
    return { ...day, meta: [...day.meta, { id: genId("m"), label: titleLabel, value }] };
  }
  const meta = [...day.meta];
  meta[idx] = { ...meta[idx], value };
  return { ...day, meta };
}

type ListKey = "pay";

interface Props {
  id: string;
  initialData: ItineraryData;
  initialTitle: string;
  initialStatus: ItineraryStatus;
  canSave: boolean;
  apiBasePath: string;
  agent?: B2bAgentInfo | null;
  /** False until the agency has earned full white-label — see WHITE_LABEL_MIN_BOOKINGS. */
  whiteLabel: boolean;
  /** When the agent-visible copy was last published (ISO), or null — see src/lib/itinerary/publish.ts. */
  initialPublishedAt: string | null;
  /** Last server save (ISO). */
  initialUpdatedAt: string;
  /** Destinations Library: pick a ready-written day / save a day to it. */
  dayPlans?: { canPick: boolean; canSave: boolean };
}

export function B2bItineraryEditor({
  id,
  initialData,
  initialTitle,
  initialStatus,
  canSave,
  apiBasePath,
  agent,
  whiteLabel,
  initialPublishedAt,
  initialUpdatedAt,
  dayPlans = { canPick: false, canSave: false },
}: Props) {
  const router = useRouter();
  const [pickForDay, setPickForDay] = useState<string | null>(null);
  const [saveDay, setSaveDay] = useState<ItineraryDay | null>(null);
  const [data, setRawData] = useState<ItineraryData>(initialData);
  // Every edit goes through resyncTripDates: day dates and hotel check-in/out follow the
  // travel start date, nights and hotel order (manual tweaks stay otherwise).
  const setData = useCallback(
    (update: ItineraryData | ((prev: ItineraryData) => ItineraryData)) =>
      setRawData((prev) =>
        resyncTripDates(prev, typeof update === "function" ? update(prev) : update),
      ),
    [],
  );
  // Standard name (customer name - duration - phone); the server assigns the
  // saved one, which may carry a " (2)" suffix — shown until the next edit.
  const title = data === initialData ? initialTitle : buildDocumentTitle(data);
  const [status, setStatus] = useState<ItineraryStatus>(initialStatus);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Agent visibility: agents only see the published snapshot (publish.ts).
  const [savedData, setSavedData] = useState<ItineraryData>(initialData);
  const [savedAt, setSavedAt] = useState<string>(initialUpdatedAt);
  const [publishedAt, setPublishedAt] = useState<string | null>(initialPublishedAt);
  const publishState: PublishState = !publishedAt
    ? "never"
    : new Date(savedAt) > new Date(publishedAt)
      ? "stale"
      : "current";
  const publishUrl = `${apiBasePath}/${id}/publish`;

  /** After a save/download: nudge staff that the agent can't see this yet. */
  function promptPublish(message: string) {
    if (!canSave) return;
    toast.info(message, {
      duration: 10000,
      action: {
        label: "Publish to agent",
        onClick: async () => {
          const at = await publishTo(publishUrl);
          if (!at) return;
          setPublishedAt(at);
          setSavedAt(at);
          toast.success("Published — the agent now sees this version.");
          router.refresh();
        },
      },
    });
  }

  function update<K extends keyof ItineraryData>(field: K, value: ItineraryData[K]) {
    setData((p) => ({ ...p, [field]: value }));
  }

  /* ---------- days ---------- */
  function updateDay(dayId: string, updates: Partial<Pick<ItineraryDay, "title" | "body">>) {
    setData((p) => ({ ...p, days: p.days.map((d) => (d.id === dayId ? { ...d, ...updates } : d)) }));
  }
  // Setting a day's date also fills the days after it that have no date yet,
  // one day apart — pick Day 1 and the rest follow; any of them can be changed.
  function updateDayDate(dayId: string, value: string) {
    setData((p) => {
      const from = p.days.findIndex((d) => d.id === dayId);
      return {
        ...p,
        days: p.days.map((d, i) => {
          if (i === from) return { ...d, dateLabel: value };
          if (value && i > from && !d.dateLabel) {
            return { ...d, dateLabel: addDaysToStayDate(value, i - from) };
          }
          return d;
        }),
      };
    });
  }
  function updateDayMeta(dayId: string, key: "stay" | "meals", titleLabel: string, value: string) {
    setData((p) => ({
      ...p,
      days: p.days.map((d) => (d.id === dayId ? withMetaValue(d, key, titleLabel, value) : d)),
    }));
  }
  function addDay() {
    setData((p) => ({
      ...p,
      days: [
        ...p.days,
        {
          id: genId("day"),
          title: "New Day",
          body: "",
          image: "",
          dateLabel: "",
          meta: [
            { id: genId("m"), label: "Stay", value: "" },
            { id: genId("m"), label: "Meals", value: "Breakfast" },
          ],
        },
      ],
    }));
  }
  function removeDay(dayId: string) {
    setData((p) => ({ ...p, days: p.days.filter((d) => d.id !== dayId) }));
  }
  function reorderDays(next: ItineraryDay[]) {
    setData((p) => applyDayOrder(p, next));
  }

  /* ---------- hotels ---------- */
  function updateHotel(
    hid: string,
    field:
      | "destination"
      | "nights"
      | "hotelDetails"
      | "roomType"
      | "rooms"
      | "checkIn"
      | "checkOut",
    value: string,
  ) {
    setData((p) => ({ ...p, hotels: p.hotels.map((h) => (h.id === hid ? { ...h, [field]: value } : h)) }));
  }
  function addHotel() {
    setData((p) => ({
      ...p,
      hotels: [
        ...p.hotels,
        {
          id: genId("hotel"),
          destination: "",
          hotelDetails: "",
          nights: "1",
          roomType: "",
          rooms: "1",
          mealType: "MAP",
          image: DEFAULT_HOTEL_IMAGES[0],
          extraBed: "0",
          childWithoutBed: "0",
          hotelAlt: "",
          checkIn: "",
          checkOut: "",
        },
      ],
    }));
  }
  function removeHotel(hid: string) {
    setData((p) => ({ ...p, hotels: p.hotels.filter((h) => h.id !== hid) }));
  }
  function reorderHotels(next: HotelRow[]) {
    setData((p) => ({ ...p, hotels: next }));
  }

  /* ---------- included activities (text cards in the PDF — no photo) ---------- */
  function addActivity() {
    setData((p) => ({
      ...p,
      activities: [
        ...p.activities,
        { id: genId("act"), name: "", place: "", time: "", image: "", day: "" },
      ],
    }));
  }
  function updateActivity(aid: string, field: "name" | "place" | "time" | "day", value: string) {
    setData((p) => ({
      ...p,
      activities: p.activities.map((a) => (a.id === aid ? { ...a, [field]: value } : a)),
    }));
  }
  function removeActivity(aid: string) {
    setData((p) => ({ ...p, activities: p.activities.filter((a) => a.id !== aid) }));
  }

  /* ---------- payment tags (still a plain string[]) ---------- */
  function addListItem(key: ListKey) {
    setData((p) => ({ ...p, [key]: [...p[key], ""] }));
  }
  function updateListItem(key: ListKey, idx: number, value: string) {
    setData((p) => ({ ...p, [key]: p[key].map((v, i) => (i === idx ? value : v)) }));
  }
  function removeListItem(key: ListKey, idx: number) {
    setData((p) => ({ ...p, [key]: p[key].filter((_, i) => i !== idx) }));
  }

  /* ---------- inclusions/exclusions (ListItem rows — B2B only edits `text`,
     `category` stays blank here, same simple one-line-per-row UI as before) ---------- */
  function addListItemRow(key: "inc" | "exc") {
    setData((p) => ({ ...p, [key]: [...p[key], { id: genId("li"), category: "", text: "" }] }));
  }
  function updateListItemText(key: "inc" | "exc", idx: number, value: string) {
    setData((p) => ({
      ...p,
      [key]: p[key].map((v, i) => (i === idx ? { ...v, text: value } : v)),
    }));
  }
  function removeListItemRow(key: "inc" | "exc", idx: number) {
    setData((p) => ({ ...p, [key]: p[key].filter((_, i) => i !== idx) }));
  }

  /* ---------- cancellation tiers (B2B only edits `label`, `charge` stays
     blank — same simple one-line-per-row UI as before) ---------- */
  function addCancelTier() {
    setData((p) => ({ ...p, cancel: [...p.cancel, { id: genId("ct"), label: "", charge: "" }] }));
  }
  function updateCancelLabel(idx: number, value: string) {
    setData((p) => ({
      ...p,
      cancel: p.cancel.map((v, i) => (i === idx ? { ...v, label: value } : v)),
    }));
  }
  function removeCancelTier(idx: number) {
    setData((p) => ({ ...p, cancel: p.cancel.filter((_, i) => i !== idx) }));
  }

  /* ---------- why choose (icon fixed, title/subtitle editable) ---------- */
  function updateWhyChoose(wid: string, field: "title" | "subtitle", value: string) {
    setData((p) => ({
      ...p,
      whyChoose: p.whyChoose.map((w) => (w.id === wid ? { ...w, [field]: value } : w)),
    }));
  }

  async function handleSave(opts: { promptPublish?: boolean } = { promptPublish: true }): Promise<boolean> {
    setSaving(true);
    try {
      const res = await fetch(`${apiBasePath}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, data }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      setSavedData(data);
      setSavedAt(json.updatedAt ?? new Date().toISOString());
      if (opts.promptPublish) {
        promptPublish(
          publishedAt
            ? "Saved. The agent still sees the previously published version."
            : "Saved. The agent can't see this quotation until you publish it.",
        );
      } else {
        toast.success("Quotation saved.");
      }
      router.refresh();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const { bytes } = await downloadB2bItineraryPdf(data, status, id, agent, whiteLabel);
      toast.success(`PDF downloaded (${Math.round(bytes / 1024)} KB).`);
      // Downloading no longer shares it automatically — the agent's account
      // only shows what's explicitly published. Nudge when theirs is behind.
      if (data !== savedData) {
        toast.info("This PDF includes unsaved changes — save and publish to update the agent's account.");
      } else if (publishState !== "current") {
        promptPublish(
          publishedAt
            ? "The agent's account still shows the older published version."
            : "The agent can't see this quotation in their account until you publish it.",
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "PDF export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      {/* Toolbar — sticky, like the proposal editor's */}
      <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <p
          title="Named automatically from the customer name, duration and phone"
          className="min-w-0 flex-1 basis-[200px] truncate px-2 py-1 text-sm font-bold text-foreground"
        >
          {title}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span
            title={
              whiteLabel
                ? "This agency has earned full white-label — the PDF carries no Vertex mention."
                : "Below the white-label threshold — the PDF stays agent-branded with a small \"Powered by Vertex Kashmir Holidays\" footer credit."
            }
            className={
              "rounded-full px-2.5 py-1 text-[11px] font-bold " +
              (whiteLabel
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300")
            }
          >
            {whiteLabel ? "White-label" : "Co-branded"}
          </span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ItineraryStatus)}
            className="rounded-lg border border-border bg-card px-2 py-1.5 text-[12px] font-semibold text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
          >
            <option value="DRAFT">DRAFT</option>
            <option value="SENT">SENT</option>
            <option value="CONFIRMED">CONFIRMED</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-bold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            PDF
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !canSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-bold text-primary-foreground transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save
          </button>
        </div>
      </div>

      <div className="px-3 py-7 sm:px-5">
      <div className="mx-auto max-w-[920px] space-y-8">
      <PublishBar
        publishUrl={publishUrl}
        audience="agent"
        state={publishState}
        publishedAt={publishedAt}
        dirty={data !== savedData}
        onSave={() => handleSave({ promptPublish: false })}
        canPublish={canSave}
        onPublished={(at) => {
          setPublishedAt(at);
          setSavedAt(at);
        }}
      />

      {/* Trip details — maps to B2bItineraryPdf's title + info bar + destinations */}
      <div className={card}>
        <h2 className={sectionTitle}>Trip Details</h2>
        {/* Cover photo — fills the PDF's first page behind the title. Starts
            on the B2B default; change it from the gallery or upload one. */}
        <div className="mt-4 flex items-start gap-4">
          <div className="relative h-40 w-28 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={b2bCoverImage(data.coverImage)}
              alt="Cover"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <ImagePicker
              value={b2bCoverImage(data.coverImage)}
              onChange={(src) => update("coverImage", src)}
              className="absolute right-1.5 top-1.5 z-10"
              label="Change"
            />
          </div>
          <div>
            <p className={fieldLabel}>Cover Image</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
              Shown full-page on the PDF cover. A portrait photo works best.
            </p>
            {b2bCoverImage(data.coverImage) !== B2B_DEFAULT_COVER && (
              <button
                type="button"
                onClick={() => update("coverImage", B2B_DEFAULT_COVER)}
                className="mt-2 text-xs font-bold text-primary hover:underline"
              >
                Use default cover
              </button>
            )}
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={fieldLabel}>Package Title</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.coverTitle}
              onChange={(e) => update("coverTitle", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={fieldLabel}>Subtitle (cover)</label>
            <input
              className={inputCls + " mt-1.5"}
              placeholder="e.g. Autumn Escape"
              value={data.subtitle}
              onChange={(e) => update("subtitle", e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel}>Prepared For</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.preparedFor}
              onChange={(e) => update("preparedFor", e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel}>Customer Phone</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.customerPhone}
              onChange={(e) => update("customerPhone", e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label className={fieldLabel}>Travel Dates</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.travelDates}
              onChange={(e) => update("travelDates", e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel}>Travellers</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.travelers}
              onChange={(e) => update("travelers", e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel}>Duration</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.duration}
              onChange={(e) => update("duration", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={fieldLabel}>Destinations</label>
            <input
              className={inputCls + " mt-1.5"}
              value={data.destinations}
              onChange={(e) => update("destinations", e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Day Plan — maps to the Day Plan at a Glance table (title, body, Stay, Meals only) */}
      <div className={card}>
        <div className="flex items-center justify-between">
          <h2 className={sectionTitle}>Day Plan</h2>
          <button
            type="button"
            onClick={addDay}
            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> Add Day
          </button>
        </div>
        <ReorderableList
          items={data.days}
          onReorder={reorderDays}
          noun="day"
          className="mt-4 space-y-4 pl-7"
        >
          {(day, i) => (
            <div className="rounded-xl border border-border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-xs font-bold text-primary">
                    DAY {String(i + 1).padStart(2, "0")}
                  </p>
                  {/* Date only (no time), optional — shown under the day number in the PDF. */}
                  <input
                    type="date"
                    aria-label={`Date for day ${i + 1}`}
                    className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                    value={stayDateInputValue(day.dateLabel)}
                    onChange={(e) => updateDayDate(day.id, e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeDay(day.id)}
                  aria-label={`Remove day ${i + 1}`}
                  className="text-muted-foreground hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                className={inputCls + " mt-2"}
                placeholder="Day title"
                value={day.title}
                onChange={(e) => updateDay(day.id, { title: e.target.value })}
              />
              <textarea
                className={inputCls + " mt-2"}
                rows={2}
                placeholder="Plan for the day"
                value={day.body}
                onChange={(e) => updateDay(day.id, { body: e.target.value })}
              />
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <label className={fieldLabel}>Night Stay</label>
                  <input
                    className={inputCls + " mt-1"}
                    value={metaValue(day, "stay")}
                    onChange={(e) => updateDayMeta(day.id, "stay", "Stay", e.target.value)}
                  />
                </div>
                <div>
                  <label className={fieldLabel}>Meals</label>
                  <input
                    className={inputCls + " mt-1"}
                    value={metaValue(day, "meals")}
                    onChange={(e) => updateDayMeta(day.id, "meals", "Meals", e.target.value)}
                  />
                </div>
              </div>
              {/* Destinations Library — same as the proposal / customer itinerary. */}
              {(dayPlans.canPick || dayPlans.canSave) && (
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
                  {dayPlans.canPick ? (
                    <button
                      type="button"
                      onClick={() => setPickForDay(day.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1 text-[12px] font-bold text-primary-foreground hover:brightness-110"
                    >
                      <Sparkles className="h-3 w-3" /> Pick from library
                    </button>
                  ) : (
                    <span />
                  )}
                  {dayPlans.canSave && (
                    <button
                      type="button"
                      onClick={() => setSaveDay(day)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 px-2.5 py-1 text-[12px] font-bold text-primary hover:bg-primary/10"
                    >
                      <BookmarkPlus className="h-3 w-3" /> Save to library
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </ReorderableList>
        {pickForDay && (
          <DayPlanPicker
            open
            onOpenChange={(o) => !o && setPickForDay(null)}
            dayNumber={data.days.findIndex((d) => d.id === pickForDay) + 1}
            onPick={(plan) => updateDay(pickForDay, { title: plan.title, body: plan.body })}
          />
        )}
        {saveDay && (
          <DayPlanFormDialog
            open
            onOpenChange={(o) => !o && setSaveDay(null)}
            title="Save this day to the library"
            initial={{ ...EMPTY_DAY_PLAN, ...guessRoute(saveDay.title), title: saveDay.title, body: saveDay.body }}
            onSaved={() => {}}
          />
        )}
      </div>

      {/* Stay Plan — maps to the Stay Plan table (no images). Tighter left
          padding on phones: the reorder handle already takes a 28px gutter. */}
      <div className={`${card} max-sm:pl-1.5 max-sm:pr-3`}>
        <div className="flex items-center justify-between">
          <h2 className={sectionTitle}>Stay Plan</h2>
          <button
            type="button"
            onClick={addHotel}
            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> Add Hotel
          </button>
        </div>
        <ReorderableList
          items={data.hotels}
          onReorder={reorderHotels}
          noun="hotel"
          className="mt-4 space-y-3 pl-7"
        >
          {(h) => (
            <div
              className="grid grid-cols-2 items-end gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1.6fr_0.7fr_1.2fr_0.8fr_auto] sm:p-4"
            >
              <div>
                <label className={fieldLabel}>Destination</label>
                <input
                  className={inputCls + " mt-1"}
                  value={h.destination}
                  onChange={(e) => updateHotel(h.id, "destination", e.target.value)}
                />
              </div>
              <div>
                <label className={fieldLabel}>Nights</label>
                <input
                  className={inputCls + " mt-1"}
                  value={h.nights}
                  onChange={(e) => updateHotel(h.id, "nights", e.target.value)}
                />
              </div>
              <div>
                <label className={fieldLabel}>Room Type</label>
                <input
                  className={inputCls + " mt-1"}
                  value={h.roomType}
                  onChange={(e) => updateHotel(h.id, "roomType", e.target.value)}
                />
              </div>
              <div>
                <label className={fieldLabel}>No. of Rooms</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className={inputCls + " mt-1"}
                  value={h.rooms}
                  onChange={(e) => updateHotel(h.id, "rooms", e.target.value)}
                  onBlur={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (!e.target.value.trim() || Number.isNaN(n) || n < 1) {
                      updateHotel(h.id, "rooms", "1");
                    }
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => removeHotel(h.id)}
                aria-label="Remove hotel"
                className="mb-0.5 shrink-0 text-muted-foreground hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              {/* Hotel choices, as in the proposal: Hotel 1 | Hotel 2 | Hotel 3 |
                  Similar — the confirmed one is picked when converting. */}
              <div className="col-span-full">
                <label className={fieldLabel}>Hotel options</label>
                <HotelChoicesInput
                  inline
                  className={inputCls}
                  value={h.hotelDetails}
                  onValueChange={(v) => updateHotel(h.id, "hotelDetails", v)}
                  destination={h.destination}
                />
              </div>
              {/* Dates only (no time), both optional — a second row of the
                  same card. The PDF's Stay Plan shows Check-in / Check-out
                  columns once any hotel has one. */}
              <div className="col-span-full grid grid-cols-2 gap-3 sm:max-w-md">
                <div>
                  <label className={fieldLabel}>Check-in Date</label>
                  <input
                    type="date"
                    className={inputCls + " mt-1"}
                    value={stayDateInputValue(h.checkIn)}
                    onChange={(e) => updateHotel(h.id, "checkIn", e.target.value)}
                  />
                </div>
                <div>
                  <label className={fieldLabel}>Check-out Date</label>
                  <input
                    type="date"
                    className={inputCls + " mt-1"}
                    min={stayDateInputValue(h.checkIn) || undefined}
                    value={stayDateInputValue(h.checkOut)}
                    onChange={(e) => updateHotel(h.id, "checkOut", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </ReorderableList>
      </div>

      {/* Transportation + Price */}
      <div className={card}>
        <h2 className={sectionTitle}>Transportation &amp; Price</h2>
        <VehicleSuggestions />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className={fieldLabel}>No. of vehicles × Vehicle</label>
            <div className="mt-1.5 flex gap-2">
              <input
                className={countInputCls}
                inputMode="numeric"
                placeholder="1"
                aria-label="No. of vehicles"
                value={data.transportCount}
                onChange={(e) =>
                  update("transportCount", e.target.value.replace(/\D/g, "").slice(0, 2))
                }
              />
              <input
                className={inputCls + " min-w-0 flex-1"}
                aria-label="Vehicle"
                list={VEHICLE_LIST_ID}
                placeholder="e.g. Sedan, Innova, Tempo Traveller"
                value={data.transportType}
                onChange={(e) => update("transportType", e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className={fieldLabel}>Details</label>
            <input
              className={inputCls + " mt-1.5"}
              placeholder="e.g. 17 Seater, AC, for the entire trip"
              value={data.transportDesc}
              onChange={(e) => update("transportDesc", e.target.value)}
            />
          </div>
          <div>
            <label className={fieldLabel}>Total Package Cost</label>
            <input
              className={inputCls + " mt-1.5"}
              placeholder="e.g. Rs. 45,000"
              value={data.totalCost}
              onChange={(e) => update("totalCost", e.target.value)}
            />
          </div>
        </div>
        {/* More vehicles in a different combo (Sedan + SUV). */}
        {data.extraVehicles.map((v) => (
          <div key={v.id} className="mt-3 flex items-center gap-2 sm:max-w-md">
            <span className="text-sm font-bold text-muted-foreground">+</span>
            <input
              className={countInputCls}
              inputMode="numeric"
              placeholder="1"
              aria-label="No. of vehicles"
              value={v.count}
              onChange={(e) =>
                update(
                  "extraVehicles",
                  data.extraVehicles.map((x) =>
                    x.id === v.id ? { ...x, count: e.target.value.replace(/\D/g, "").slice(0, 2) } : x,
                  ),
                )
              }
            />
            <input
              className={inputCls + " min-w-0 flex-1"}
              placeholder="e.g. Innova Crysta"
              list={VEHICLE_LIST_ID}
              aria-label="Vehicle"
              value={v.type}
              onChange={(e) =>
                update(
                  "extraVehicles",
                  data.extraVehicles.map((x) => (x.id === v.id ? { ...x, type: e.target.value } : x)),
                )
              }
            />
            <button
              type="button"
              onClick={() =>
                update(
                  "extraVehicles",
                  data.extraVehicles.filter((x) => x.id !== v.id),
                )
              }
              aria-label={`Remove vehicle ${v.type}`}
              className="shrink-0 p-1 text-rose-500 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            update("extraVehicles", [
              ...data.extraVehicles,
              { id: genId("veh"), type: "", count: "1", seats: "", days: "", usedFor: "", image: "" },
            ])
          }
          className="mt-3 flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80"
        >
          <Plus className="h-3.5 w-3.5" /> Add another vehicle
        </button>
      </div>

      {/* Included Activities */}
      <div className={card}>
        <div className="flex items-center justify-between">
          <h2 className={sectionTitle}>Included Activities</h2>
          {canSave && (
            <button
              type="button"
              onClick={addActivity}
              className="flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary/80"
            >
              <Plus className="h-3.5 w-3.5" /> Add activity
            </button>
          )}
        </div>
        {data.activities.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            No activities — the section is left out of the PDF.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {data.activities.map((a) => (
              <div
                key={a.id}
                className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-muted/40 p-3 sm:grid-cols-[1.3fr_1.3fr_0.8fr_0.7fr_auto] sm:items-center"
              >
                <input
                  className={inputCls}
                  placeholder="Activity — e.g. Shikara Ride"
                  value={a.name}
                  onChange={(e) => updateActivity(a.id, "name", e.target.value)}
                />
                <input
                  className={inputCls}
                  placeholder="Place — e.g. Dal Lake, Srinagar"
                  value={a.place}
                  onChange={(e) => updateActivity(a.id, "place", e.target.value)}
                />
                <input
                  className={inputCls}
                  placeholder="Duration — 1 Hour"
                  value={a.time}
                  onChange={(e) => updateActivity(a.id, "time", e.target.value)}
                />
                <input
                  className={inputCls}
                  placeholder="Day 02"
                  value={a.day}
                  onChange={(e) => updateActivity(a.id, "day", e.target.value)}
                />
                {canSave && (
                  <button
                    type="button"
                    onClick={() => removeActivity(a.id)}
                    aria-label={`Remove activity ${a.name || ""}`}
                    className="grid h-9 w-9 place-items-center justify-self-end rounded-lg text-muted-foreground transition hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inclusions / Exclusions */}
      <div className={card}>
        <h2 className={sectionTitle}>What&apos;s Included, What&apos;s Not</h2>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <ListEditor
            label="Included"
            items={data.inc.map((i) => i.text)}
            onUpdate={(i, v) => updateListItemText("inc", i, v)}
            onRemove={(i) => removeListItemRow("inc", i)}
            onAdd={() => addListItemRow("inc")}
          />
          <ListEditor
            label="Not Included"
            items={data.exc.map((i) => i.text)}
            onUpdate={(i, v) => updateListItemText("exc", i, v)}
            onRemove={(i) => removeListItemRow("exc", i)}
            onAdd={() => addListItemRow("exc")}
          />
        </div>
      </div>

      {/* Payment / Cancellation */}
      <div className={card}>
        <h2 className={sectionTitle}>Terms &amp; Cancellation Policies</h2>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <ListEditor
            label="Payment Policy"
            items={data.pay}
            onUpdate={(i, v) => updateListItem("pay", i, v)}
            onRemove={(i) => removeListItem("pay", i)}
            onAdd={() => addListItem("pay")}
          />
          <ListEditor
            label="Cancellation Policy"
            items={data.cancel.map((c) => c.label)}
            onUpdate={(i, v) => updateCancelLabel(i, v)}
            onRemove={(i) => removeCancelTier(i)}
            onAdd={() => addCancelTier()}
          />
        </div>
      </div>

      {/* Why Travel With Us — icon fixed (same rule as the normal editor's Why Choose Vertex: not user-pickable), title/subtitle editable */}
      {data.whyChoose.length > 0 && (
        <div className={card}>
          <h2 className={sectionTitle}>Why Travel With Us</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {data.whyChoose.map((w) => (
              <div key={w.id} className="flex gap-3 rounded-xl border border-border p-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <PdfIcon icon={w.icon} size={15} solid />
                </div>
                <div className="min-w-0 flex-1">
                  <input
                    className={inputCls}
                    value={w.title}
                    onChange={(e) => updateWhyChoose(w.id, "title", e.target.value)}
                  />
                  <textarea
                    className={inputCls + " mt-1.5"}
                    rows={2}
                    value={w.subtitle}
                    onChange={(e) => updateWhyChoose(w.id, "subtitle", e.target.value)}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
      </div>
    </div>
  );
}

function ListEditor({
  label,
  items,
  onUpdate,
  onRemove,
  onAdd,
}: {
  label: string;
  items: string[];
  onUpdate: (i: number, v: string) => void;
  onRemove: (i: number) => void;
  onAdd: () => void;
}) {
  return (
    <div>
      <p className={fieldLabel}>{label}</p>
      <div className="mt-2 space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className={inputCls} value={item} onChange={(e) => onUpdate(i, e.target.value)} />
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove ${label} item ${i + 1}`}
              className="shrink-0 text-muted-foreground hover:text-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
      >
        <Plus className="h-3.5 w-3.5" /> Add
      </button>
    </div>
  );
}
