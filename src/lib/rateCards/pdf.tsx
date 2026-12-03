// Server-only: renders the B2B package rates PDF from an agent-safe card.
import { readFile } from "fs/promises";
import path from "path";
import { renderToBuffer } from "@react-pdf/renderer";
import { B2bRatesPdf } from "./B2bRatesPdf";
import { B2B_PICKUP_NOTE, type B2bRateCard } from "./b2b";

let logoCache: string | null | undefined;
async function logo(): Promise<string | null> {
  if (logoCache !== undefined) return logoCache;
  try {
    const buf = await readFile(path.join(process.cwd(), "public/brand/png/horizontal/vertex-horizontal-light-1600w.png"));
    logoCache = `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    logoCache = null;
  }
  return logoCache;
}

/** "Vertex-B2B-Package-Rates-Winter-2026-27.pdf" */
export function b2bRatesFilename(cardName: string): string {
  const slug = cardName.trim().replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `Vertex-B2B-Package-Rates-${slug || "Current"}.pdf`;
}

export async function renderB2bRatesPdf(card: B2bRateCard): Promise<Buffer> {
  return renderToBuffer(<B2bRatesPdf card={card} logo={await logo()} pickupNote={B2B_PICKUP_NOTE} />);
}

/** The download response both routes send (?inline=1 opens in the browser). */
export async function b2bRatesPdfResponse(card: B2bRateCard, inline: boolean): Promise<Response> {
  const pdf = await renderB2bRatesPdf(card);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${b2bRatesFilename(card.name)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
