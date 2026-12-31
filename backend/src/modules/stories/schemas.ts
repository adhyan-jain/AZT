import { z } from "zod";

const id = z.coerce.number().int().positive();
const ids = z.array(id).max(200);
const blankToNull = (value: unknown) => (value === "" ? null : value);
const optionalId = z.preprocess(blankToNull, id.nullable()).optional();

const nfc = (max: number) => z.string().max(max).transform((s) => s.normalize("NFC"));
const optionalText = (max: number) => z.preprocess(blankToNull, nfc(max).nullable()).optional();
const imageUrl = z
  .preprocess(blankToNull, z.string().max(1000).regex(/^(https?:\/\/|\/(?!\/))/, "Not an image address").nullable())
  .optional();

const content = {
  title: nfc(300).transform((s) => s.trim()).optional(),
  excerpt: optionalText(1000),
  content: optionalText(200_000),
  author: optionalText(200),
  featuredImage: imageUrl,
  imageAlt: optionalText(500),
  imageCredit: optionalText(200),
  imageCaption: optionalText(500),
  regionIds: ids.optional(),
  communityIds: ids.optional(),
  categoryIds: ids.optional(),
  tagIds: ids.optional(),
  subjectIds: ids.optional(),
};

/** Placement fields that are not part of a revision. */
const placement = {
  editionId: optionalId,
  pdfPageNumber: optionalId,
  standalone: z.boolean().optional(),
  isHighlighted: z.boolean().optional(),
  score: z.number().int().optional(),
};

const expectedVersion = z.number().int().positive();
const note = z.string().trim().min(1).max(1000);
const version = { expectedVersion: expectedVersion.optional() };

export const createStoryInput = z.strictObject({
  ...content,
  ...placement,
  title: nfc(300).transform((s) => s.trim()).pipe(z.string().min(1, "A headline is required")),
});
export const draftInput = z.strictObject({ ...content, expectedVersion });
export const placementInput = z.strictObject({ ...placement, ...version });
export const versionInput = z.strictObject(version);
export const reasonInput = z.strictObject({ reason: note, ...version });
export const scheduleInput = z.strictObject({
  publishAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
  correctionNote: note.optional(),
  ...version,
});
export const releaseInput = z.strictObject({
  revisionId: id,
  contentHash: z.string(),
  correctionNote: note.optional(),
  ...version,
});
export const republishInput = z.strictObject({ restore: z.literal(true), expectedVersion });
export const publishNowInput = z.strictObject({ correctionNote: note.optional(), ...version });
export const restoreInput = z.strictObject({ revisionId: id, ...version });

const fraction = z.number().min(0).max(1);
export const pagesInput = z.strictObject({
  links: z
    .array(
      z.strictObject({
        editionFileId: id,
        pageNumber: id,
        regions: z.array(z.strictObject({ x: fraction, y: fraction, w: fraction, h: fraction })).max(50).optional(),
      }),
    )
    .max(100),
  ...version,
});

const date = z.iso.datetime({ offset: true });
export const queueQuery = z.object({
  state: z
    .enum(["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "SCHEDULED", "RELEASED", "SUPERSEDED"])
    .optional(),
  editionId: id.optional(),
  q: z.string().trim().max(200).optional(),
  mine: z.enum(["true", "false"]).optional(),
  cursor: id.optional(),
  page: id.max(100_000).optional(),
  assignee: id.optional(),
  regionId: id.optional(),
  communityId: id.optional(),
  categoryId: id.optional(),
  createdFrom: date.optional(),
  createdTo: date.optional(),
  updatedFrom: date.optional(),
  updatedTo: date.optional(),
  sort: z.enum(["updated", "created", "oldest", "title"]).optional(),
  bin: z.enum(["true", "false"]).optional(),
});

export const assignmentFields = { userId: id, dueAt: date.optional(), note: note.optional(), expectedVersion };
export const storyAssignment = z.strictObject({ ...assignmentFields, role: z.enum(["AUTHOR", "EDITOR", "REVIEWER"]) });
export const editionAssignment = z.strictObject(assignmentFields);
export const versionRequired = z.strictObject({ expectedVersion });
export const transferInput = z.strictObject({ toUserId: id });
export const filterInput = z.strictObject({ name: z.string().trim().min(1).max(80), query: queueQuery.omit({ cursor: true, page: true, bin: true }) });
export const purgeInput = z.strictObject({ expectedVersion, confirmation: z.string().max(500) });
export const slugInput = z.strictObject({ expectedVersion, slug: z.string().min(1).max(200).regex(/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u).transform((s) => s.normalize("NFC").toLowerCase()) });

const annotationFields = z.enum(["title", "excerpt", "content", "author", "imageAlt", "imageCredit", "imageCaption"]);
export const annotationInput = z.strictObject({
  expectedVersion, revisionId: id, field: annotationFields, quote: nfc(5000).pipe(z.string().min(1)).optional(),
  kind: z.enum(["COMMENT", "SUGGESTION"]), text: note, replacement: nfc(5000).optional(), blocking: z.boolean().optional(),
}).refine((v) => v.kind === "SUGGESTION" ? v.replacement !== undefined : v.replacement === undefined && !v.blocking);
export const decisionInput = z.strictObject({ expectedVersion, state: z.enum(["ACCEPTED", "REJECTED", "RESOLVED", "OBSOLETE"]) });

export const bulkInput = z.strictObject({
  items: z.array(z.strictObject({ id, expectedVersion })).min(1).max(30),
  action: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("assign"), ...storyAssignment.omit({ expectedVersion: true }).shape }),
    z.strictObject({ kind: z.literal("tag"), regionIds: ids.optional(), communityIds: ids.optional(), categoryIds: ids.optional() }),
    z.strictObject({ kind: z.literal("submit") }),
  ]),
}).refine(({items}) => new Set(items.map((a) => a.id)).size === items.length);
