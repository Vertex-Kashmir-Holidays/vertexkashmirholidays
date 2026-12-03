// Saves docs/blogs/kashmir-in-december-and-january.html as an UNPUBLISHED blog
// draft. Never touches an existing post with this slug (edit it in admin).
//
// Run: DATABASE_URL=<target> npx tsx scripts/blog-kashmir-december-january.ts
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const SLUG = "kashmir-in-december-and-january";
const COVER =
  "https://res.cloudinary.com/dgvyci9jk/image/upload/v1783244442/vertex-kashmir/prod/general/1783244442780-wrj3e3.webp";

const RELATED_TOURS = [
  {
    slug: "premium-kashmir-tour-package-5n-6d",
    ctaSentence: "Sleep in Gulmarg, not just visit it: premium hotels in Srinagar, Gulmarg and Pahalgam plus a Dal Lake houseboat.",
  },
  {
    slug: "luxury-kashmir-honeymoon-package-5n-6d",
    ctaSentence: "A winter honeymoon with a night in Gulmarg, room decoration, a cake and a candlelight dinner.",
  },
  {
    slug: "deluxe-kashmir-tour-package-5n-6d",
    ctaSentence: "Our lowest-priced package for two, with day trips to Gulmarg and Sonamarg.",
  },
];

async function main() {
  if (await prisma.blog.findUnique({ where: { slug: SLUG }, select: { id: true } })) {
    console.log("Post already exists — not touched.");
    return;
  }
  const tours = await prisma.tour.findMany({
    where: { slug: { in: RELATED_TOURS.map((t) => t.slug) }, published: true },
    select: { id: true, slug: true },
  });
  const relatedTours = RELATED_TOURS.flatMap(({ slug, ctaSentence }) => {
    const tour = tours.find((t) => t.slug === slug);
    return tour ? [{ tourId: tour.id, ctaSentence }] : [];
  });
  const body = readFileSync("docs/blogs/kashmir-in-december-and-january.html", "utf8");
  const words = body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const post = await prisma.blog.create({
    data: {
      slug: SLUG,
      title: "Kashmir in December and January: Snow, Weather and What's Closed",
      excerpt:
        "Where to find snow, how cold it gets, which places are closed this winter, and how to plan around roads, flights and the Gulmarg Gondola.",
      quickAnswer:
        "<p><strong>Yes, visit Kashmir in December or January if you want snow and can handle sub-zero nights.</strong> Gulmarg is the best bet. January has better snow odds; early December is quieter. Keep one flexible day, and check closures: Doodhpathri, Yusmarg, Baisaran and Chandanwari were closed or reported closed on 2 December 2026.</p>",
      body,
      coverImage: COVER,
      author: "Vertex Kashmir Holidays",
      authorRole: "Local Travel Experts, Srinagar",
      category: "Travel Tips",
      readTime: Math.max(1, Math.round(words / 200)),
      metaTitle: "Kashmir in December & January: Snow, Weather & Closures",
      metaDesc:
        "Kashmir in December and January: official temperatures, where to find snow, places closed this winter, Gondola timings, packing list and a 5-night plan.",
      relatedTours: JSON.stringify(relatedTours),
      published: false,
    },
    select: { id: true, readTime: true },
  });
  console.log(`Draft created: /admin/blogs/${post.id} — ${words} words, ${post.readTime} min, ${relatedTours.length} related tours`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
