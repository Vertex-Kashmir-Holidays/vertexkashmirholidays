// B2B agent lifecycle notifications. Kept separate from
// src/lib/bookings/notify.tsx (scoped to booking notifications specifically)
// — this is an account-lifecycle email, not a booking one.
import { prisma } from "@/lib/prisma";
import {
  sendMail,
  b2bAgentActivationHtml,
  b2bAgentActivationText,
  b2bAnnouncementHtml,
  b2bAnnouncementText,
  b2bDocumentUpdateHtml,
  b2bDocumentUpdateSubject,
  b2bDocumentUpdateText,
  ADMIN_COPY,
  siteUrl,
  type MailAttachment,
} from "@/lib/mail";

/**
 * Sent exactly once per activation event — whenever a B2B agent's
 * agencyStatus transitions to ACTIVE (see PATCH /api/admin/b2b-agents/[id]).
 * Best-effort: never throws, matching every other transactional-email helper
 * in this codebase (a mail failure must never fail the underlying action).
 */
export async function sendB2bAgentActivationEmail(
  email: string,
  contactName: string,
  agencyName: string,
  tempPassword: string,
): Promise<{ delivered: boolean }> {
  try {
    const res = await sendMail({
      to: email,
      subject: "Your Vertex Kashmir Holidays B2B Partner account is active",
      bcc: ADMIN_COPY,
      html: b2bAgentActivationHtml({ contactName, agencyName, email, tempPassword }),
      text: b2bAgentActivationText({ contactName, agencyName, email, tempPassword }),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[b2b/notify] agent activation email failed", err);
    return { delivered: false };
  }
}

// ── Partner updates (documents + staff announcements) ───────────────────────

export interface B2bRecipient {
  id?: string;
  email: string;
  name: string | null;
  agencyName: string | null;
}

/** Agents whose account is ACTIVE — the audience for "all agents" sends. */
export async function activeB2bRecipients(): Promise<B2bRecipient[]> {
  return prisma.user.findMany({
    where: { agencyStatus: "ACTIVE" },
    select: { id: true, email: true, name: true, agencyName: true },
    orderBy: { createdAt: "asc" },
  });
}

const contactNameOf = (r: B2bRecipient) => r.name?.trim() || r.agencyName?.trim() || "Partner";

// One email per agent (never a shared To/CC — agents must not see each other),
// a few at a time. Best-effort per recipient: one bad address doesn't stop the
// rest, and nothing here throws. Admin is BCC'd on the first email only — one
// office copy per send, not one per agent on a bulk announcement.
async function sendToEach(
  recipients: B2bRecipient[],
  build: (r: B2bRecipient) => {
    subject: string;
    html: string;
    text: string;
    attachments?: MailAttachment[];
  },
): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const BATCH = 5;
  for (let i = 0; i < recipients.length; i += BATCH) {
    const results = await Promise.all(
      recipients.slice(i, i + BATCH).map(async (r, j) => {
        try {
          const res = await sendMail({ to: r.email, ...(i + j === 0 ? { bcc: ADMIN_COPY } : {}), ...build(r) });
          return res.delivered;
        } catch (err) {
          console.error("[b2b/notify] partner update email failed", r.email, err);
          return false;
        }
      }),
    );
    for (const ok of results) {
      if (ok) sent++;
      else failed++;
    }
  }
  return { sent, failed };
}

/** Tells every ACTIVE agent that a new document is in their partner documents
 *  area — called when staff upload a file under the "B2B" docs category. */
export async function notifyB2bAgentsOfDocument(doc: {
  title: string;
  description: string;
}): Promise<{ sent: number; failed: number }> {
  const recipients = await activeB2bRecipients();
  return sendToEach(recipients, (r) => {
    const data = {
      contactName: contactNameOf(r),
      agencyName: r.agencyName ?? "",
      docTitle: doc.title,
      docDescription: doc.description,
    };
    return {
      subject: b2bDocumentUpdateSubject(doc.title),
      html: b2bDocumentUpdateHtml(data),
      text: b2bDocumentUpdateText(data),
    };
  });
}

/** A document shared with one agent only (Admin → B2B Agents → Documents). */
export async function notifyB2bAgentOfDocument(
  agent: B2bRecipient,
  doc: { title: string; description: string },
): Promise<boolean> {
  const { sent } = await sendToEach([agent], (r) => {
    const data = {
      contactName: contactNameOf(r),
      agencyName: r.agencyName ?? "",
      docTitle: doc.title,
      docDescription: doc.description,
      personal: true,
    };
    return {
      subject: b2bDocumentUpdateSubject(doc.title, true),
      html: b2bDocumentUpdateHtml(data),
      text: b2bDocumentUpdateText(data),
    };
  });
  return sent > 0;
}

/** A message staff write themselves (Admin → B2B Agents → Email agents). */
export async function sendB2bAnnouncement(
  recipients: B2bRecipient[],
  subject: string,
  message: string,
  attachments?: MailAttachment[],
): Promise<{ sent: number; failed: number }> {
  return sendToEach(recipients, (r) => {
    const data = { contactName: contactNameOf(r), subject, message };
    return {
      subject,
      html: b2bAnnouncementHtml(data),
      text: b2bAnnouncementText(data),
      ...(attachments?.length ? { attachments } : {}),
    };
  });
}

// ── Request closed by staff ─────────────────────────────────────────────────

/** Tells the agent a request was closed, why, and how many closures their
 *  account now has. On the closure that reaches the limit the same email
 *  says the partnership is deactivated. Admin gets a copy. */
export async function sendB2bRequestClosedEmail(
  agent: B2bRecipient,
  request: { guestName: string; days: number | null; pax: number },
  reason: string,
  closedCount: number,
  limit: number,
  deactivated: boolean,
): Promise<{ delivered: boolean }> {
  const trip = [request.days ? `${request.days} days` : null, `${request.pax} pax`]
    .filter(Boolean)
    .join(", ");
  const subject = deactivated
    ? "Your Vertex Kashmir Holidays B2B partnership has been deactivated"
    : `B2B request closed — ${request.guestName}`;
  const message = [
    `We have closed your B2B request for ${request.guestName} (${trip}).`,
    `Reason: ${reason}`,
    "To help us quote quickly and accurately, please send only genuine, confirmed requests with complete details — guest name and contact number, travel dates, number of travellers and rooms, preferred hotel category and a realistic budget. Incomplete, duplicate or speculative requests take our team's time away from the bookings we are working on for you.",
    deactivated
      ? `With this, ${closedCount} of your requests have been closed. As per our partnership terms, your B2B partner account has now been deactivated and you will no longer be able to send new requests. Bookings already confirmed are not affected and our team will continue to service them.\n\nIf you would like to discuss reactivating your partnership, simply reply to this email.`
      : `Please note: as per our partnership terms, a partner account is deactivated after ${limit} closed requests. Your account now has ${closedCount} of ${limit}.\n\nIf you believe this request was closed by mistake, simply reply to this email.`,
  ].join("\n\n");
  const data = { contactName: contactNameOf(agent), subject, message };
  try {
    const res = await sendMail({
      to: agent.email,
      subject,
      bcc: ADMIN_COPY,
      html: b2bAnnouncementHtml(data),
      text: b2bAnnouncementText(data),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[b2b/notify] request closed email failed", err);
    return { delivered: false };
  }
}

// ── Itinerary ready ─────────────────────────────────────────────────────────

/** Tells the agent their request's itinerary is ready to download — sent on
 *  the FIRST publish / first PDF upload only (republishes are push-only, so
 *  agents aren't emailed on every small edit). Admin gets a copy. Never throws. */
export async function sendB2bItineraryReadyEmail(
  agentId: string,
  request: { id: string; guestName: string },
): Promise<void> {
  try {
    const agent = await prisma.user.findUnique({
      where: { id: agentId },
      select: { email: true, name: true, agencyName: true },
    });
    if (!agent?.email) return;
    const subject = `Itinerary ready — ${request.guestName}`;
    const message = [
      `The itinerary for your B2B request for ${request.guestName} is ready.`,
      `You can view and download it from your partner account:\n${siteUrl()}/account/requests/${request.id}`,
      "If you would like any changes, simply reply to this email or message our team.",
    ].join("\n\n");
    const data = { contactName: contactNameOf(agent), subject, message };
    await sendMail({
      to: agent.email,
      subject,
      bcc: ADMIN_COPY,
      html: b2bAnnouncementHtml(data),
      text: b2bAnnouncementText(data),
    });
  } catch (err) {
    console.error("[b2b/notify] itinerary ready email failed", err);
  }
}

// ── Partner activity terms (src/lib/b2b/activity.ts) ────────────────────────

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** Sent by the daily activity sweep — `deactivated` false = 14-day warning
 *  before a checkpoint the agent is short of, true = the account was just made
 *  inactive. Admin gets a copy. Never throws. */
export async function sendB2bActivityEmail(
  agent: B2bRecipient,
  bookings: number,
  minBookings: number,
  checkpointAt: Date,
  deactivated: boolean,
): Promise<void> {
  const subject = deactivated
    ? "Your Vertex Kashmir Holidays B2B partner account is now inactive"
    : "Your B2B partner account — booking review in 2 weeks";
  const counted = `${bookings} booking${bookings === 1 ? "" : "s"}`;
  const message = deactivated
    ? [
        `As per our partnership terms, a partner account needs at least ${minBookings} booking${minBookings === 1 ? "" : "s"} by its review date. On ${fmtDate(checkpointAt)} your account had ${counted}, so it has now been made inactive and you will no longer be able to send new requests.`,
        "Bookings already confirmed are not affected and our team will continue to service them.",
        "If you would like to discuss reactivating your partnership, simply reply to this email.",
      ].join("\n\n")
    : [
        `As per our partnership terms, your account will be reviewed on ${fmtDate(checkpointAt)} and needs at least ${minBookings} booking${minBookings === 1 ? "" : "s"} by then. So far it has ${counted}.`,
        `If the target isn't reached, the account will be made inactive. Send your requests from your partner account:\n${siteUrl()}/account/requests`,
        "Our team is happy to help with rates, itineraries or anything else that helps you close trips — just reply to this email.",
      ].join("\n\n");
  const data = { contactName: contactNameOf(agent), subject, message };
  try {
    await sendMail({
      to: agent.email,
      subject,
      bcc: ADMIN_COPY,
      html: b2bAnnouncementHtml(data),
      text: b2bAnnouncementText(data),
    });
  } catch (err) {
    console.error("[b2b/notify] activity email failed", err);
  }
}
