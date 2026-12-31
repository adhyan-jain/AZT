/** Prisma compares case-insensitively with ILIKE, so `_` and `%` in the value would match other text. */
export const likeText = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export const sameText = (value: string) => ({ equals: likeText(value), mode: "insensitive" as const });
