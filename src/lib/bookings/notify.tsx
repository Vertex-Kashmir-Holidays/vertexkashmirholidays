// Centralised booking notifications: booking-summary email (on service lock) and
// payment-receipt email (on every recorded payment). Both attach a branded PDF.
// All functions are best-effort and never throw — a failed email/PDF must never
// break the underlying business action (locking services, recording a payment).

import { prisma } from "@/lib/prisma";
import { getSiteSettings } from "@/lib/siteSettings";
import { computeBookingFinance, PAYMENT_STATUS_LABELS } from "@/lib/bookings/finance";
import { linkBookingCustomer } from "@/lib/bookings/customer";
import { driversSelect } from "@/lib/bookings/driver";
import { notifyNewBooking } from "@/lib/notifications";
import {
  sendMail,
  customerCredentialsHtml,
  customerCredentialsText,
  bookingConfirmationHtml,
  bookingConfirmationText,
  bookingInvoiceHtml,
  bookingInvoiceText,
  paymentInvoiceHtml,
  paymentInvoiceText,
  driverDetailsHtml,
  driverDetailsText,
  reviewRequestHtml,
  reviewRequestText,
  siteUrl,
  type InvoiceService,
  ADMIN_COPY,
} from "@/lib/mail";
import {
  renderBookingSummaryPdf,
  renderPaymentReceiptPdf,
  bookingRef,
} from "@/lib/bookings/invoice-pdf";
import { enqueueForBooking } from "@/lib/offlineConversion/service";
import { toDisplayService } from "@/lib/bookings/serviceDisplay";

function parseInclusions(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  TOKEN: "Token / Advance",
  PARTIAL: "Partial Payment",
  FINAL: "Final Payment",
  REFUND: "Refund",
};

async function whatsappNumber(): Promise<string | null> {
  const settings = await getSiteSettings();
  return settings?.whatsapp ?? settings?.sitePhone ?? null;
}

// Silent internal copy of invoice/confirmation-carrying customer emails (booking
// summary, payment receipt, booking confirmation, driver details) — lets staff
// confirm delivery without the customer ever seeing the internal address.
// Also applied to the customer account-credentials email; never to OTP/reset.
const internalBcc = ADMIN_COPY;

/**
 * Booking summary email + branded PDF attachment. Sent when services are locked.
 * Rich service detail, but no per-service prices (only the overall price summary).
 */
export async function sendBookingSummaryEmail(bookingId: string): Promise<{ delivered: boolean }> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        services: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        payments: { select: { amount: true, type: true } },
        user: { select: { name: true, email: true } },
        // Lead-converted bookings: the assigned salesperson gets a copy.
        leads: { take: 1, select: { assignedTo: { select: { email: true } } } },
      },
    });
    if (!booking) return { delivered: false };

    const to = booking.guestEmail ?? booking.user?.email ?? null;
    if (!to) return { delivered: false };

    // Silent copies: the admin inbox plus, for a converted lead, its assigned
    // salesperson — BCC so the customer never sees internal addresses.
    // Direct/website and B2B bookings have no assignee, so admin only.
    const salesEmail = booking.leads[0]?.assignedTo?.email ?? null;
    const bcc =
      [...new Set([internalBcc, salesEmail].filter((e): e is string => !!e))].join(", ") ||
      undefined;

    const finance = computeBookingFinance({
      amount: booking.amount,
      discountType: booking.discountType,
      discountValue: booking.discountValue,
      payments: booking.payments,
      services: booking.services,
    });

    const services = booking.services.map(toDisplayService);
    const inclusions = parseInclusions(booking.inclusions);
    const ref = bookingRef(booking.id);
    const guestName = booking.guestName || booking.user?.name || "Guest";
    const statusLabel = PAYMENT_STATUS_LABELS[finance.paymentStatus];
    const travelDate = fmtDate(booking.travelDate);

    const rendered = await renderBookingSummaryPdf(booking.id);
    if (!rendered) return { delivered: false };
    const pdf = rendered.buffer;

    const wa = await whatsappNumber();
    const payload = {
      guestName,
      bookingRef: ref,
      travelDate,
      travellers: booking.travellers,
      services: services as InvoiceService[],
      inclusions,
      totalAmount: finance.effectivePayable,
      bookingAmount: finance.bookingAmount,
      discountAmount: finance.discountAmount,
      paidAmount: finance.paidAmount,
      remainingBalance: finance.balance,
      status: statusLabel,
      whatsappNumber: wa,
      bookingId: booking.id,
    };

    const res = await sendMail({
      to,
      bcc,
      subject: "Your Booking Summary — Vertex Kashmir Holidays",
      html: bookingInvoiceHtml(payload),
      text: bookingInvoiceText(payload),
      attachments: [
        {
          filename: `Vertex-Booking-Summary-${ref}.pdf`,
          content: pdf,
          contentType: "application/pdf",
        },
      ],
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] booking summary email failed", err);
    return { delivered: false };
  }
}

/**
 * Welcome + login-credentials email for a freshly auto-created customer account.
 * Reused by the Lead→Booking conversion and direct-booking flows. Best-effort.
 */
export async function sendCustomerCredentialsEmail(
  email: string,
  name: string,
  tempPassword: string,
): Promise<{ delivered: boolean }> {
  try {
    const res = await sendMail({
      to: email,
      subject: "Your Vertex Kashmir Holidays account",
      bcc: internalBcc,
      html: customerCredentialsHtml({ name, email, tempPassword }),
      text: customerCredentialsText({ name, email, tempPassword }),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] customer credentials email failed", err);
    return { delivered: false };
  }
}

/**
 * Post-payment finalisation shared by the verify-payment route and the webhook
 * (called once — only when the payment was recorded fresh, so no double-runs):
 *   1. Link the booking to a customer account (create a new one for a new email,
 *      reusing the exact Lead→Booking logic) and email credentials if created.
 *   2. Send the booking confirmation + payment receipt emails.
 * `paidAmount` is what was charged now (advance or full); `ledgerPaymentId` is the
 * BookingPayment row id (for the receipt PDF); `gatewayPaymentId` is the Razorpay id.
 * Best-effort throughout — never throws.
 */
export async function finalizeOnlinePayment(
  bookingId: string,
  paidAmount: number,
  gatewayPaymentId: string,
  ledgerPaymentId: string,
): Promise<void> {
  try {
    const customer = await linkBookingCustomer(bookingId);
    if (customer.created && customer.tempPassword) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        select: {
          guestName: true,
          guestEmail: true,
          user: { select: { name: true, email: true } },
        },
      });
      const email = booking?.guestEmail ?? booking?.user?.email ?? null;
      const name = booking?.guestName || booking?.user?.name || "Guest";
      if (email) await sendCustomerCredentialsEmail(email, name, customer.tempPassword);
    }
  } catch (err) {
    console.error("[notify] customer link/credentials failed", err);
  }

  await notifyNewBooking(bookingId);
  await sendBookingConfirmationEmail(bookingId, paidAmount, gatewayPaymentId);
  await sendPaymentInvoiceEmail(bookingId, ledgerPaymentId);

  // Direct-booking journey (no Lead involved) — queue offline-conversion
  // uploads for any platform this booking has a click ID for.
  try {
    await enqueueForBooking(bookingId);
  } catch (err) {
    console.error("[notify] offline conversion enqueue failed (payment recorded):", bookingId, err);
  }
}

/**
 * Booking confirmation email sent once a payment is verified (by the client
 * verify-payment route OR the webhook, whichever records the payment first).
 * `paidAmount` is what was actually charged now (advance or full) — not always
 * the booking total. Best-effort; never throws.
 */
export async function sendBookingConfirmationEmail(
  bookingId: string,
  paidAmount: number,
  paymentId: string,
): Promise<{ delivered: boolean }> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        tour: { select: { title: true } },
        user: { select: { name: true, email: true } },
      },
    });
    if (!booking) return { delivered: false };

    const to = booking.guestEmail ?? booking.user?.email ?? null;
    if (!to) return { delivered: false };

    const tourTitle = booking.tour?.title ?? "Your Tour";
    const wa = await whatsappNumber();
    const payload = {
      guestName: booking.guestName || booking.user?.name || "Guest",
      tourTitle,
      amount: paidAmount,
      travelDate: fmtDate(booking.travelDate),
      travellers: booking.travellers,
      razorpayPayId: paymentId,
      whatsappNumber: wa,
      bookingId: booking.id,
    };

    const res = await sendMail({
      to,
      bcc: internalBcc,
      subject: `Booking Confirmed — ${tourTitle} | Vertex Kashmir Holidays`,
      html: bookingConfirmationHtml(payload),
      text: bookingConfirmationText(payload),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] booking confirmation email failed", err);
    return { delivered: false };
  }
}

/**
 * Payment receipt email + branded PDF for a single recorded payment. Payment-
 * specific financials only — never the booking's service line items. Used by both
 * the staff "add payment" route and the online payment verification route.
 */
export async function sendPaymentInvoiceEmail(
  bookingId: string,
  paymentId: string,
): Promise<{ delivered: boolean }> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payments: true,
        user: { select: { name: true, email: true } },
      },
    });
    if (!booking) return { delivered: false };

    const payment = booking.payments.find((p) => p.id === paymentId);
    if (!payment) return { delivered: false };

    const to = booking.guestEmail ?? booking.user?.email ?? null;
    if (!to) return { delivered: false };

    const finance = computeBookingFinance({
      amount: booking.amount,
      discountType: booking.discountType,
      discountValue: booking.discountValue,
      payments: booking.payments,
      services: [],
    });

    const ref = bookingRef(booking.id);
    const invoiceRef = payment.id.slice(-8).toUpperCase();
    const customerName = booking.guestName || booking.user?.name || "Guest";
    const typeLabel = PAYMENT_TYPE_LABELS[payment.type] ?? payment.type;
    const paymentDate = fmtDate(payment.createdAt);
    const statusLabel = PAYMENT_STATUS_LABELS[finance.paymentStatus];

    const rendered = await renderPaymentReceiptPdf(booking.id, payment.id);
    if (!rendered) return { delivered: false };
    const pdf = rendered.buffer;

    const wa = await whatsappNumber();
    const payload = {
      customerName,
      bookingRef: ref,
      invoiceRef,
      amount: payment.amount,
      type: typeLabel,
      method: payment.method,
      paymentDate,
      totalPaid: finance.paidAmount,
      remainingBalance: finance.balance,
      status: statusLabel,
      gstPercent: payment.gstPercent,
      gstAmount: payment.gstAmount,
      whatsappNumber: wa,
      bookingId: booking.id,
    };

    const res = await sendMail({
      to,
      bcc: internalBcc,
      subject: `Payment Receipt — ${ref} | Vertex Kashmir Holidays`,
      html: paymentInvoiceHtml(payload),
      text: paymentInvoiceText(payload),
      attachments: [
        {
          filename: `Vertex-Payment-Receipt-${invoiceRef}.pdf`,
          content: pdf,
          contentType: "application/pdf",
        },
      ],
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] payment invoice email failed", err);
    return { delivered: false };
  }
}

/**
 * Driver & vehicle details email to the customer. Sent when staff assign or
 * update the drivers for a booking and choose to notify the customer. Best-effort.
 */
export async function sendDriverDetailsEmail(
  bookingId: string,
  opts: { updated?: boolean } = {},
): Promise<{ delivered: boolean }> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        tour: { select: { title: true } },
        user: { select: { name: true, email: true } },
        drivers: driversSelect,
      },
    });
    if (!booking || booking.drivers.length === 0) return { delivered: false };

    const to = booking.guestEmail ?? booking.user?.email ?? null;
    if (!to) return { delivered: false };

    const wa = await whatsappNumber();
    const payload = {
      guestName: booking.guestName || booking.user?.name || "Guest",
      drivers: booking.drivers,
      tourTitle: booking.tour?.title ?? null,
      travelDate: fmtDate(booking.travelDate),
      updated: opts.updated ?? false,
      whatsappNumber: wa,
    };

    const res = await sendMail({
      to,
      bcc: internalBcc,
      subject: `Driver & Vehicle Details — ${bookingRef(booking.id)} | Vertex Kashmir Holidays`,
      html: driverDetailsHtml(payload),
      text: driverDetailsText(payload),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] driver details email failed", err);
    return { delivered: false };
  }
}

/**
 * "How was Kashmir?" review request to the customer, the day after the trip
 * ends (src/app/api/cron/review-requests). Links straight to the review form
 * for this booking. Best-effort; the cron decides eligibility.
 */
export async function sendReviewRequestEmail(bookingId: string): Promise<{ delivered: boolean }> {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        tour: { select: { title: true } },
        user: { select: { name: true, email: true } },
      },
    });
    if (!booking) return { delivered: false };

    const to = booking.guestEmail ?? booking.user?.email ?? null;
    if (!to) return { delivered: false };

    const payload = {
      guestName: booking.guestName || booking.user?.name || "Guest",
      tourTitle: booking.tour?.title ?? null,
      travelDate: fmtDate(booking.travelDate),
      reviewUrl: `${siteUrl()}/account/reviews?booking=${booking.id}`,
      whatsappNumber: await whatsappNumber(),
    };

    const res = await sendMail({
      to,
      bcc: internalBcc,
      subject: "How was Kashmir? | Vertex Kashmir Holidays",
      html: reviewRequestHtml(payload),
      text: reviewRequestText(payload),
    });
    return { delivered: res.delivered };
  } catch (err) {
    console.error("[notify] review request email failed", err);
    return { delivered: false };
  }
}
