import { randomBytes } from "node:crypto";

/**
 * Keeps letters, vowel marks and digits of any script, so a Hindi title stays
 * readable. Romanising was rejected: libraries mangle Devanagari vowels and
 * the legacy data already holds Hindi slugs.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");
}

const MAX_SLUG = 80;

// Cuts long slugs at a word boundary so no vowel mark is split from its letter.
function shorten(slug: string) {
  const chars = Array.from(slug);
  if (chars.length <= MAX_SLUG) return slug;
  const cut = chars.slice(0, MAX_SLUG + 1).join("");
  return cut.slice(0, cut.lastIndexOf("-") > 0 ? cut.lastIndexOf("-") : MAX_SLUG);
}

/** A free slug for any title: `title`, `title-2`, ... `fallback` covers titles with no letters or digits. */
export async function uniqueSlug(title: string, fallback: string, taken: (slug: string) => Promise<boolean>) {
  const base = shorten(slugify(title)) || fallback;
  for (let n = 1; n <= 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await taken(slug))) return slug;
  }
  return `${base}-${randomBytes(4).toString("hex")}`;
}

// Prisma's unique-constraint violation code. Used to turn a raw DB error
// into a message an admin form can actually show a user.
export const UNIQUE_CONSTRAINT_CODE = "P2002";
