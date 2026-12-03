// Saves docs/blogs/gulmarg-in-january.html as an UNPUBLISHED blog
// draft. Never touches an existing post with this slug (edit it in admin).
//
// Run: DATABASE_URL=<target> npx tsx scripts/blog-gulmarg-january.ts
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const SLUG = "gulmarg-in-january";
const COVER =
  "https://res.cloudinary.com/dgvyci9jk/image/upload/v1787429946/vertex-kashmir/prod/gulmarg/1787429946827-z3e0yx.webp";

const RELATED_TOURS = [
  {
    slug: "premium-kashmir-tour-package-5n-6d",
    ctaSentence: "One night in Gulmarg, plus premium hotels in Srinagar and Pahalgam and a Dal Lake houseboat.",
  },
  {
    slug: "luxury-kashmir-honeymoon-package-5n-6d",
    ctaSentence: "A honeymoon with a night in Gulmarg, room decoration, a cake and a candlelight dinner.",
  },
  {
    slug: "deluxe-kashmir-tour-package-5n-6d",
    ctaSentence: "Our lowest-priced package for two, with Gulmarg as a day trip from Srinagar.",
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
  const body = readFileSync("docs/blogs/gulmarg-in-january.html", "utf8");
  const words = body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const post = await prisma.blog.create({
    data: {
      slug: SLUG,
      title: "Gulmarg in January: Snow, Gondola and Where to Stay",
      excerpt:
        "How likely snow is, how the Tangmarg road and the Gondola work in winter, where to stay, and a simple 2-night plan from a team based in Tangmarg.",
      quickAnswer:
        "<p><strong>January is one of the best months for snow in Gulmarg, though no date is guaranteed.</strong> Expect about 0.5°C by day and −7.7°C at night on average. Stay at least one night, book a morning Gondola slot on the official site, and ask how your vehicle will get up from Tangmarg if it snows.</p>",
      body,
      coverImage: COVER,
      author: "Vertex Kashmir Holidays",
      authorRole: "Local Travel Experts, Srinagar",
      category: "Travel Tips",
      readTime: Math.max(1, Math.round(words / 200)),
      metaTitle: "Gulmarg in January: Snow, Gondola & Where to Stay",
      metaDesc:
        "Gulmarg in January: snow chances, temperatures, Gondola timings and tickets, the Tangmarg road, where to stay and a 2-night plan from a local team.",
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
