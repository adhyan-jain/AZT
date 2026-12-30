/** URL slug from a title. A title with no Latin letters (Hindi, or only dates) gets `fallback`. */
export function slugFrom(title: string, fallback: string) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");
  return /[a-z]/.test(slug) ? slug : fallback;
}
