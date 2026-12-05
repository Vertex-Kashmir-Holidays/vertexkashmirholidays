// Centralised in-app notifications (+ matching emails and push) for staff. Best-effort:
// every function swallows its own errors so a failed notification/email can never
// break the business action that triggered it (lead assignment, etc.).

import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push";
import {
  sendMail,
  siteUrl,
  leadAssignedHtml,
  leadAssignedText,
  leadUnassignedHtml,
  leadUnassignedText,
  expenseAddedHtml,
  expenseAddedText,
  type LeadAssignmentData,
} from "@/lib/mail";

const fmtDate = (d: Date | null | undefined): string | null =>
  d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

/** Persist a single in-app notification. Never throws. */
export async function createNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link ?? null,
      },
    });
    // Same alert as a push to the user's devices (if they turned it on).
    await sendPushToUsers([input.userId], input);
  } catch (err) {
    console.error("[notifications] create failed", err);
  }
}

export interface LeadForNotify {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  tourTitle?: string | null;
  startDate?: Date | null;
}

async function assigneeContact(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, deletedAt: true },
  });
}

function assignmentEmailData(
  assigneeName: string,
  lead: LeadForNotify,
  actorName: string,
): LeadAssignmentData {
  return {
    assigneeName,
    leadName: lead.name,
    leadPhone: lead.phone,
    leadEmail: lead.email ?? null,
    tourTitle: lead.tourTitle ?? null,
    travelDate: fmtDate(lead.startDate),
    actorName,
    leadUrl: `${siteUrl()}/admin/leads/${lead.id}`,
  };
}

/** Notify a staff member that a lead has been assigned to them (in-app + email). */
export async function notifyLeadAssigned(
  assigneeId: string,
  lead: LeadForNotify,
  actorName: string,
): Promise<void> {
  const user = await assigneeContact(assigneeId).catch(() => null);
  if (!user || user.deletedAt) return;
  const assigneeName = user.name ?? user.email;

  await createNotification({
    userId: assigneeId,
    type: "LEAD_ASSIGNED",
    title: "New lead assigned to you",
    body: `${lead.name} · ${lead.phone}${lead.tourTitle ? ` · ${lead.tourTitle}` : ""}`,
    link: `/admin/leads/${lead.id}`,
  });

  try {
    await sendMail({
      to: user.email,
      subject: "A new lead has been assigned to you — Vertex Kashmir Holidays",
      html: leadAssignedHtml(assignmentEmailData(assigneeName, lead, actorName)),
      text: leadAssignedText(assignmentEmailData(assigneeName, lead, actorName)),
    });
  } catch (err) {
    console.error("[notifications] lead-assigned email failed", err);
  }
}

/**
 * Notify all SUPERADMIN, ADMIN, and SALES staff of a new direct website booking.
 * Called once per booking from finalizeOnlinePayment (idempotency guaranteed by caller).
 * Never throws.
 */
export async function notifyNewBooking(bookingId: string): Promise<void> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        guestName: true,
        guestPhone: true,
        amount: true,
        travelDate: true,
        tour: { select: { title: true } },
      },
    });
    if (!booking) return;

    const staffUsers = await prisma.user.findMany({
      where: {
        role: { in: ["SUPERADMIN", "ADMIN", "SALES"] },
        deletedAt: null,
      },
      select: { id: true },
    });
    if (staffUsers.length === 0) return;

    const tourTitle = booking.tour?.title ?? "Direct Booking";
    const travelDate = booking.travelDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const amount = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(booking.amount);

    const title = "New booking received";
    const body = `${booking.guestName} · ${tourTitle} · ${amount} · Travel: ${travelDate}`;
    const link = `/admin/bookings/${bookingId}`;
    await prisma.notification.createMany({
      data: staffUsers.map((u) => ({ userId: u.id, type: "BOOKING_NEW", title, body, link })),
    });
    await sendPushToUsers(staffUsers.map((u) => u.id), { title, body, link });
  } catch (err) {
    console.error("[notifications] notifyNewBooking failed", err);
  }
}

/**
 * Bell notification for every SUPERADMIN and ADMIN when a lead arrives on its
 * own (website form, WhatsApp popup) — those leads come in
 * unassigned, and admins are the ones who assign them. Staff-created leads
 * don't call this (the creator already knows). Never throws.
 */
export async function notifyNewLead(lead: {
  id: string;
  name: string;
  phone: string;
  /** Where it came from, e.g. "Website form", "WhatsApp popup". */
  via: string;
  tourTitle?: string | null;
}): Promise<void> {
  await notifyAdmins({
    type: "LEAD_NEW",
    title: "New lead received",
    body: [lead.name, lead.phone, lead.tourTitle, lead.via].filter(Boolean).join(" · "),
    link: `/admin/leads/${lead.id}`,
  });
}

/** Bell notification for every SUPERADMIN and ADMIN. Never throws. */
async function notifyAdmins(n: { type: string; title: string; body: string; link: string }) {
  try {
    const admins = await prisma.user.findMany({
      where: { role: { in: ["SUPERADMIN", "ADMIN"] }, deletedAt: null },
      select: { id: true },
    });
    if (admins.length === 0) return;
    await prisma.notification.createMany({
      data: admins.map((u) => ({ userId: u.id, ...n })),
    });
    await sendPushToUsers(admins.map((u) => u.id), n);
  } catch (err) {
    console.error(`[notifications] ${n.type} failed`, err);
  }
}

/** Admins only: a B2B agent sent a new request. */
export async function notifyNewB2bRequest(request: {
  id: string;
  guestName: string;
  agencyName: string;
}): Promise<void> {
  await notifyAdmins({
    type: "B2B_REQUEST_NEW",
    title: "New B2B request",
    body: `${request.guestName} · from ${request.agencyName}`,
    link: `/admin/b2b-requests/${request.id}`,
  });
}

/** Admins only: a travel agency registered for a B2B account (awaits approval). */
export async function notifyNewB2bAgent(agent: {
  id: string;
  agencyName: string;
  name: string;
  agencyState?: string | null;
}): Promise<void> {
  await notifyAdmins({
    type: "B2B_AGENT_NEW",
    title: "New B2B partner registration",
    body: [agent.agencyName, agent.name, agent.agencyState, "awaiting approval"].filter(Boolean).join(" · "),
    link: "/admin/b2b-agents",
  });
}

/** Notify a staff member that a lead has been reassigned away from them. */
export async function notifyLeadUnassigned(
  assigneeId: string,
  lead: LeadForNotify,
  actorName: string,
): Promise<void> {
  const user = await assigneeContact(assigneeId).catch(() => null);
  if (!user || user.deletedAt) return;
  const assigneeName = user.name ?? user.email;

  await createNotification({
    userId: assigneeId,
    type: "LEAD_UNASSIGNED",
    title: "A lead was reassigned from you",
    body: `${lead.name} · ${lead.phone} is no longer assigned to you`,
    link: `/admin/leads/${lead.id}`,
  });

  try {
    await sendMail({
      to: user.email,
      subject: "A lead has been reassigned — Vertex Kashmir Holidays",
      html: leadUnassignedHtml(assignmentEmailData(assigneeName, lead, actorName)),
      text: leadUnassignedText(assignmentEmailData(assigneeName, lead, actorName)),
    });
  } catch (err) {
    console.error("[notifications] lead-unassigned email failed", err);
  }
}

/** Admins only: the rate card B2B agents could see has passed its end date and
 *  is no longer shown to them — review and publish the next rates. */
export async function notifyRateCardExpired(card: { id: string; name: string; endDate: string }): Promise<void> {
  const ended = new Date(`${card.endDate}T00:00:00.000Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  await notifyAdmins({
    type: "RATE_CARD_EXPIRED",
    title: "B2B package rates expired",
    body: `${card.name} ended on ${ended} — agents no longer see package rates. Review and publish the next rates.`,
    link: `/admin/rate-cards/${card.id}`,
  });
}

/**
 * Both business partners (Users with partnerSharePct) get a bell notification,
 * push and email whenever a new expense is added on the Expenses page — so
 * each partner sees what the other spent. Never throws.
 */
export async function notifyExpenseAdded(expenseId: string): Promise<void> {
  try {
    const [expense, partners] = await Promise.all([
      prisma.expense.findUnique({
        where: { id: expenseId },
        select: {
          date: true,
          amount: true,
          description: true,
          paymentMethod: true,
          category: { select: { name: true } },
          paidBy: { select: { name: true, email: true } },
          createdBy: { select: { name: true, email: true } },
        },
      }),
      prisma.user.findMany({
        where: { partnerSharePct: { not: null }, deletedAt: null },
        select: { id: true, name: true, email: true },
      }),
    ]);
    if (!expense || partners.length === 0) return;

    const amount = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(expense.amount);
    const date = expense.date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
    const addedBy = expense.createdBy.name ?? expense.createdBy.email;
    const paidBy = expense.paidBy ? (expense.paidBy.name ?? expense.paidBy.email) : "Business account";

    const title = "New expense added";
    const body = [amount, expense.category.name, expense.description, `Paid by ${paidBy}`, `Added by ${addedBy}`]
      .filter(Boolean)
      .join(" · ");
    const link = "/admin/expenses";
    await prisma.notification.createMany({
      data: partners.map((p) => ({ userId: p.id, type: "EXPENSE_NEW", title, body, link })),
    });
    await sendPushToUsers(partners.map((p) => p.id), { title, body, link });

    await Promise.allSettled(
      partners.map((p) => {
        const data = {
          partnerName: p.name ?? p.email,
          addedBy,
          amount,
          category: expense.category.name,
          date,
          description: expense.description,
          paidBy,
          paymentMethod: expense.paymentMethod,
          expensesUrl: `${siteUrl()}${link}`,
        };
        return sendMail({
          to: p.email,
          subject: `New expense: ${amount} · ${expense.category.name} — Vertex Kashmir Holidays`,
          html: expenseAddedHtml(data),
          text: expenseAddedText(data),
        }).catch((err) => console.error("[notifications] expense email failed", err));
      }),
    );
  } catch (err) {
    console.error("[notifications] notifyExpenseAdded failed", err);
  }
}
