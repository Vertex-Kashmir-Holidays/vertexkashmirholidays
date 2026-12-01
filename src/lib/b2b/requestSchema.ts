// B2B request (Lead with b2bAgentId set) validation — shared by the agent
// self-service creation route (src/app/api/account/b2b/requests) and the CRM
// create-on-behalf route (src/app/api/admin/b2b-requests). See .ai B2B
// architecture report, Phase 2: b2bAgentId != null is the sole discriminator,
// no separate B2B lead table/type field.
import { z } from "zod";
import { nameField, phoneField } from "@/lib/leads/schema";

// Guest/traveller details + the approved B2B request fields (days, rooms,
// budget). Lead.name/phone are NOT NULL columns shared with normal leads, so
// a guest name + guest contact number are required here too, exactly as any
// other lead-creation path already requires — not a B2B-specific field.
export const MAX_PREFERRED_HOTELS = 10;

// Minimum expected budget: ₹25,000 for 2 travellers, i.e. ₹12,500 per adult
// (Pax), never below the 2-person minimum. Children aren't counted.
export const B2B_MIN_BUDGET_PER_PERSON = 12500;
export function minB2bBudget(pax: number | string | null | undefined): number {
  const n = Math.floor(Number(pax));
  return B2B_MIN_BUDGET_PER_PERSON * Math.max(2, Number.isFinite(n) ? n : 2);
}

const b2bRequestBaseSchema = z.object({
  guestName: nameField,
  guestPhone: phoneField,
  days: z.coerce.number().int().positive().max(60).optional(),
  pax: z.coerce.number().int().positive().max(50).optional(),
  children: z.coerce.number().int().min(0).max(20).optional(),
  rooms: z.coerce.number().int().positive().max(20).optional(),
  // Expected budget is mandatory on agent requests; optional in the CRM (see
  // b2bRequestCrmFieldsSchema).
  budget: z.coerce.number({ error: "Please enter the expected budget." }),
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(2000).optional(),
  // Hotels the agent suggests (ids from /account/hotels). Omitted = unchanged
  // on edit; filtered to showOnWebsite hotels server-side.
  preferredHotelIds: z.array(z.string().trim().min(1).max(40)).max(MAX_PREFERRED_HOTELS).optional(),
});

// Budget floor depends on pax, so it's checked across fields.
function checkMinBudget(v: { pax?: number; budget: number }, ctx: z.RefinementCtx) {
  const min = minB2bBudget(v.pax);
  if (v.budget < min) {
    ctx.addIssue({
      code: "custom",
      path: ["budget"],
      message: `Minimum budget is ₹${min.toLocaleString("en-IN")} for ${Math.max(2, v.pax ?? 2)} travellers.`,
    });
  }
}

export const b2bRequestFieldsSchema = b2bRequestBaseSchema.superRefine(checkMinBudget);

export type B2bRequestFields = z.infer<typeof b2bRequestFieldsSchema>;

// Agent self-service creation — no agentId (the authenticated session IS the
// agent) and no createdById (null = agent self-submitted, per the Lead.createdById
// convention).
export const b2bRequestCreateSchema = b2bRequestFieldsSchema;

// CRM create/edit — budget optional and no minimum: staff also log requests
// that aren't packages (e.g. hotel-only).
export const b2bRequestCrmFieldsSchema = b2bRequestBaseSchema.extend({
  budget: z.coerce.number().positive().max(100_000_000).optional(),
});

// CRM create-on-behalf — additionally requires the target agent's User id.
export const b2bRequestAdminCreateSchema = b2bRequestCrmFieldsSchema.extend({
  agentId: z.string().min(1, "Select a B2B agent."),
});
