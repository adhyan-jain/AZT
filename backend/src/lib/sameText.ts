/** Prisma compares case-insensitively with ILIKE, so `_` and `%` in the value would match other text. */
export const sameText = (value: string) => ({ equals: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
