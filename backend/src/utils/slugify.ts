export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

// Prisma's unique-constraint violation code. Used to turn a raw DB error
// into a message an admin form can actually show a user.
export const UNIQUE_CONSTRAINT_CODE = "P2002";
