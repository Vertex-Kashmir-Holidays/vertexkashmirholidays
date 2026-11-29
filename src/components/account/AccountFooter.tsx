import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { FacebookIcon, InstagramIcon, WhatsAppIcon, YoutubeIcon } from "@/components/icons/brand";
import type { FooterSettings } from "@/components/layout/Footer";
import { formatBusinessAddress, REGISTERED_OFFICE_FORMATTED } from "@/lib/businessAddress";

// Compact footer for signed-in accounts (customers + B2B agents): who we are,
// how to reach support, and the policy pages a traveller or partner needs.
// Content comes from Site Settings, same as the public footer.

const CUSTOMER_LINKS = [
  { href: "/tours", label: "Tour Packages" },
  { href: "/destinations", label: "Destinations" },
  { href: "/reviews", label: "Customer Reviews" },
  { href: "/faq", label: "FAQs" },
];

const B2B_LINKS = [
  { href: "/account/requests", label: "My Requests" },
  { href: "/account/hotels", label: "Hotel Partners" },
  { href: "/b2b-travel-partner-program", label: "Partner Program" },
  { href: "/tours", label: "Tour Packages" },
];

const POLICY_LINKS = [
  { href: "/refund-and-cancellation", label: "Refund & Cancellation" },
  { href: "/terms-and-conditions", label: "Terms & Conditions" },
  { href: "/privacy-policy", label: "Privacy Policy" },
  { href: "/contact", label: "Contact Us" },
];

const heading = "text-xs font-bold uppercase tracking-wide text-foreground";
const linkCls = "transition hover:text-primary";
const socialCls =
  "grid h-8 w-8 place-items-center rounded-full border border-border text-foreground/70 transition hover:border-primary hover:text-primary";

export function AccountFooter({
  settings,
  isB2bAgent,
}: {
  settings: FooterSettings | null;
  isB2bAgent: boolean;
}) {
  const siteName = settings?.siteName ?? "Vertex Kashmir Holidays";
  const phone = settings?.sitePhone;
  const email = settings?.siteEmail;
  const address = formatBusinessAddress(settings) ?? settings?.siteAddress ?? REGISTERED_OFFICE_FORMATTED;
  const waDigits = (settings?.whatsapp || settings?.sitePhone || "").replace(/[^0-9]/g, "");
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        isB2bAgent ? `Hi ${siteName}! I'm a B2B partner and need help with ` : `Hi ${siteName}! I need help with my booking.`,
      )}`
    : null;
  const quickLinks = isB2bAgent ? B2B_LINKS : CUSTOMER_LINKS;

  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-[1600px] gap-8 px-4 py-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo href="/" className="h-8" />
          <ul className="mt-3 space-y-1 text-xs leading-relaxed text-muted-foreground">
            {settings?.legalName && <li className="font-semibold text-foreground/80">{settings.legalName}</li>}
            {settings?.tourismRegNumber && <li>Reg.: {settings.tourismRegNumber}</li>}
            {settings?.gstNumber && <li>GSTIN: {settings.gstNumber}</li>}
            <li className="flex gap-1.5 pt-1">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{address}</span>
            </li>
          </ul>
        </div>

        <div>
          <p className={heading}>{isB2bAgent ? "Partner Support" : "Need Help?"}</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {phone && (
              <li>
                <a href={`tel:${phone.replace(/\s/g, "")}`} className={`inline-flex items-center gap-2 ${linkCls}`}>
                  <Phone className="h-4 w-4" />
                  {phone}
                </a>
              </li>
            )}
            {email && (
              <li>
                <a href={`mailto:${email}`} className={`inline-flex items-center gap-2 break-all ${linkCls}`}>
                  <Mail className="h-4 w-4 shrink-0" />
                  {email}
                </a>
              </li>
            )}
            {waHref && (
              <li>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 ${linkCls}`}
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Chat on WhatsApp
                </a>
              </li>
            )}
          </ul>
        </div>

        <div>
          <p className={heading}>Quick Links</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {quickLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkCls}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className={heading}>Policies</p>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {POLICY_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkCls}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex max-w-[1600px] flex-col-reverse items-center justify-between gap-3 px-4 py-4 sm:flex-row">
          <p className="text-center text-xs text-muted-foreground">
            © {new Date().getFullYear()} {settings?.legalName || siteName}. All rights reserved.
          </p>
          <div className="flex gap-2">
            {settings?.instagram && (
              <a href={settings.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className={socialCls}>
                <InstagramIcon className="h-4 w-4" />
              </a>
            )}
            {settings?.facebook && (
              <a href={settings.facebook} target="_blank" rel="noopener noreferrer" aria-label="Facebook" className={socialCls}>
                <FacebookIcon className="h-4 w-4" />
              </a>
            )}
            {settings?.youtube && (
              <a href={settings.youtube} target="_blank" rel="noopener noreferrer" aria-label="YouTube" className={socialCls}>
                <YoutubeIcon className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
