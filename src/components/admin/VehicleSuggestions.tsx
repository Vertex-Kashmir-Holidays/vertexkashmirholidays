// Common Kashmir trip vehicles, offered as type-ahead on every vehicle field
// (B2B itinerary, customer itinerary, proposal). Free text still allowed —
// this only saves typing and keeps names consistent. Render <VehicleSuggestions />
// once per editor and give each vehicle input list={VEHICLE_LIST_ID}.
export const VEHICLE_LIST_ID = "vehicle-suggestions";

export const VEHICLE_SUGGESTIONS = [
  "Sedan (Dzire / Etios / Similar)",
  "Ertiga",
  "Innova",
  "Innova Crysta",
  "Tempo Traveller 12 Seater",
  "Tempo Traveller 17 Seater",
  "Tempo Traveller 26 Seater",
  "Urbania",
  "Mini Bus",
  "Coach",
];

export function VehicleSuggestions() {
  return (
    <datalist id={VEHICLE_LIST_ID}>
      {VEHICLE_SUGGESTIONS.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
