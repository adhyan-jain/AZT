/**
 * Seed the Category taxonomy (content sections + special article types).
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/seed-categories.ts
 */
import prisma from "../src/utils/prisma";
import { assertLocalEnv } from "../src/lib/envGuard";

const categories = [
  { name: "Religious & Patriotic", slug: "religious-and-patriotic" },
  { name: "Festivals", slug: "festivals" },
  { name: "Political", slug: "political" },
  { name: "Jain Mandir", slug: "jain-mandir" },
  { name: "Jain Krantikari", slug: "jain-krantikari" },
  { name: "Sanatan Krantikari", slug: "sanatan-krantikari" },
  { name: "Yoga", slug: "yog" },
  { name: "Janmashtami", slug: "janmashtami" },
  { name: "Tourist Places", slug: "tourist-places" },
  { name: "Bharat Mandapam Programs", slug: "bharat-mandapam-programs" },
];

async function main() {
  assertLocalEnv(); // refuses production and non-local hosts

  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name },
      create: category,
    });
    console.log(`Seeded category: ${category.name} (${category.slug})`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
