import { z } from "zod";
import { ApiError } from "@/lib/errors";
import { sanitiseBody } from "@/modules/stories/model";

export const kinds = ["home", "menus", "footer", "notice", "social", "seo", "publication"] as const;
export const kind = z.enum(kinds);
export type Kind = z.infer<typeof kind>;

const text = (max = 300) => z.string().trim().max(max).normalize();
const required = (max = 300) => text(max).pipe(z.string().min(1));
export const id = z.number().int().positive().max(2147483647);
export const ids = z.array(id).max(200).transform((values) => [...new Set(values)]);
export const slug = text(180).regex(/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u);
export const dateTime = z.iso.datetime({ offset: true });
export const assetName = z.string().regex(/^[0-9a-f-]{36}\.(webp|mp4|vtt|pdf)$/);
const image = assetName.refine((name) => name.endsWith(".webp"));
const optionalImage = image.nullable().default(null);
const internal = required(1000).refine((href) => {
  if (!/^\/(?!\/)[^\\\s<>]*$/.test(href) || /%(?:2f|5c|0[0-9a-f])/i.test(href)) return false;
  try {
    const path = decodeURIComponent(new URL(href, "https://internal.invalid").pathname);
    return !/^\/(?:api|admin)(?:\/|$)/i.test(path);
  } catch {
    return false;
  }
});
const https = z.url({ protocol: /^https$/, normalize: true }).refine((href) => {
  const url = new URL(href);
  return !url.username && !url.password;
});
const link = z.strictObject({ label: required(), href: internal });
const distinct = (values: string[]) => new Set(values).size === values.length;
const groups = z.array(z.strictObject({ label: required(), fullOnly: z.boolean().optional(), items: z.array(link).max(50).refine((items) => distinct(items.map((i) => i.href)))}))
  .max(24).refine((items) => distinct(items.map((i) => i.label)));
export const seo = z.strictObject({ title: text().default(""), description: text(500).default(""), shareText: text(500).default(""), picture: optionalImage });
const body = text(200_000).transform((value) => sanitiseBody(value) ?? "");
const date = z.union([z.iso.date(), z.string().regex(/^\d{4}$/)]);

export const homeBlock = z.strictObject({
  type: z.enum(["lead", "latest", "picks", "topic", "issue", "archive", "events", "videos", "gallery", "introduction", "achievements", "submit"]),
  title: required(),
  hidden: z.boolean().default(false),
  pinnedIds: ids.default([]),
  expiresAt: dateTime.nullable().default(null),
  limit: z.number().int().min(1).max(30).default(5),
  fallback: z.enum(["latest", "hide"]).default("latest"),
  collectionSlug: slug.nullable().default(null),
  feed: z.enum(["communities", "regions"]).nullable().default(null),
}).refine((block) => block.type !== "topic" || !!(block.collectionSlug || block.feed));

const storyCircle = z.strictObject({
  label: required(40),
  hidden: z.boolean().default(false),
  storyIds: z.array(id).max(15).transform((values) => [...new Set(values)]).default([]),
  cover: optionalImage,
});

const storyCircles = z.array(storyCircle).max(20).superRefine((circles, ctx) => {
  const labels = new Set<string>();
  circles.forEach(({ label }, index) => {
    if (labels.has(label)) ctx.addIssue({ code: "custom", path: [index, "label"], message: "हर Story circle का नाम अलग रखें।" });
    labels.add(label);
  });
});

export const siteSchemas = {
  home: z.strictObject({ blocks: z.array(homeBlock).max(30), stories: storyCircles.default([]) }),
  menus: z.strictObject({ groups }),
  footer: z.strictObject({ description: text(500), groups }),
  notice: z.strictObject({ text: text(500), start: dateTime.nullable(), end: dateTime.nullable() })
    .refine(({ start, end }) => !start || !end || Date.parse(start) < Date.parse(end), { path: ["end"] }),
  social: z.strictObject({ links: z.array(z.strictObject({ label: required(), href: https })).max(16).refine((links) => distinct(links.map((i) => i.href))) }),
  seo,
  publication: z.strictObject({ title: required(), tagline: text().optional(), description: text(500), details: body }),
};
export const pagePayload = z.strictObject({ title: required(), body, seo });
export const draftInput = z.strictObject({ expectedVersion: z.number().int().nonnegative(), payload: z.unknown() });
export const activationInput = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  revisionId: id,
  activateAt: dateTime.nullable().optional(),
  deactivateAt: dateTime.nullable().optional(),
});
export const previewInput = z.strictObject({ payload: z.unknown() });

export const collectionInput = z.strictObject({
  expectedVersion: z.number().int().nonnegative(), label: required(), type: z.enum(["TOPIC", "KRANTIKARI", "GALLERY"]),
  intro: text(4000), order: z.number().int(), hidden: z.boolean(), emptyText: text(500),
  categoryIds: ids, communityIds: ids, regionIds: ids, tagIds: ids,
});
export const tagInput = z.strictObject({ name: required() });
const version = { expectedVersion: z.number().int().nonnegative() };
const state = z.enum(["DRAFT", "PUBLISHED", "HIDDEN"]);
export const galleryInput = z.strictObject({
  ...version, title: required(), collectionSlug: slug.nullable(), coverName: optionalImage, state,
  items: z.array(z.strictObject({ assetName: image, caption: text(1000) })).max(100)
    .refine((items) => distinct(items.map((item) => item.assetName))),
});

export function youtubeId(link: string) {
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" || url.port || url.username || url.password) throw new Error();
    const host = url.hostname;
    const parts = url.pathname.split("/");
    const id = host === "youtu.be" && parts.length === 2 ? parts[1]
      : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host) && url.pathname === "/watch" ? url.searchParams.get("v")
        : ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com"].includes(host) &&
          parts.length === 3 && ["embed", "shorts"].includes(parts[1]) ? parts[2] : null;
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch {
    // Use the same field error for malformed and unapproved addresses.
  }
  throw new ApiError("VALIDATION", "Invalid YouTube address", "सही YouTube लिंक दें", [{ path: "youtube", message: "सही YouTube लिंक दें" }]);
}

export const videoInput = z.strictObject({
  ...version, title: required(), youtube: text(1000).nullable(), state,
  fileName: assetName.refine((name) => name.endsWith(".mp4")).nullable(),
  posterName: optionalImage,
  subtitlesName: assetName.refine((name) => name.endsWith(".vtt")).nullable(),
}).refine((v) => v.youtube ? !v.fileName && !v.subtitlesName : !!v.fileName && !!v.posterName, { path: ["fileName"] });

export const timelineInput = z.strictObject({
  ...version, date, title: required(), text: required(6000), pictureName: optionalImage,
  evidenceText: text(3000), evidenceName: assetName.nullable(), confirmed: z.boolean(),
}).refine((entry) => !entry.confirmed || !!entry.evidenceText, { path: ["evidenceText"], message: "पुष्टि के लिए प्रमाण लिखें" });
export const teamInput = z.strictObject({
  ...version, name: required(), role: required(), from: date.nullable(), to: date.nullable(),
  photoName: optionalImage, bio: text(6000), order: z.number().int(), confirmed: z.boolean(),
}).refine(({ from, to }) => !from || !to || from.slice(0, Math.min(from.length, to.length)) <= to.slice(0, Math.min(from.length, to.length)), { path: ["to"] });
