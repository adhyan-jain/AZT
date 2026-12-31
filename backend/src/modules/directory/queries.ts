import type { ListingState, Prisma } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { ApiError } from "@/lib/errors";
import { LISTING_TRANSITIONS } from "@/lib/machines/directory";
import { CLOSED_SUBMISSIONS } from "@/lib/machines/submission";
import { publicAsset, publicObjectUrl } from "@/modules/media/queries";
import { mayView, submissionKindScope } from "@/modules/submissions/queries";
import type { UserActor } from "@/policy";
import { listingPage } from "./schemas";
import prisma from "@/utils/prisma";

export async function listReleases() {
  return (await prisma.directoryRelease.findMany({ orderBy: { releaseDate: "desc" } }))
    .filter(({ pdfUrl }) => !!publicObjectUrl(pdfUrl));
}

export const listingWhere = (now: Date): Prisma.DirectoryListingWhereInput => ({
  state: "LIVE", revokedAt: null, consentAt: { lte: now }, expiresAt: { gt: now },
  consentPurpose: { not: "" }, consentEvidence: { not: "" },
  fields: { some: { field: "NAME", approved: true, value: { not: "" } } },
});

const publicFields = {
  where: { approved: true },
  select: { field: true, value: true, asset: true },
} satisfies Prisma.DirectoryListing$fieldsArgs;

export function listingState(listing: { state: ListingState; expiresAt: Date | null }, now = clock.now()): ListingState {
  return listing.state === "LIVE" && listing.expiresAt && listing.expiresAt <= now ? "EXPIRED" : listing.state;
}

export async function publicListings(input: unknown, slug?: string) {
  const { q, page } = listingPage.parse(input);
  const now = clock.now();
  const rows = await prisma.directoryListing.findMany({
    where: { ...listingWhere(now), slug, AND: q ? [{ fields: { some: {
      approved: true, field: { in: ["NAME", "DESCRIPTION", "COMMUNITY", "LOCALITY"] },
      value: { contains: q, mode: "insensitive" },
    } } }] : [] },
    select: { slug: true, kind: true, fields: publicFields },
    orderBy: [{ publishedAt: "desc" }, { slug: "asc" }],
    take: slug ? 1 : 31, skip: slug ? 0 : (page - 1) * 30,
  });
  return {
    data: rows.slice(0, 30).map((row) => ({
      slug: row.slug, kind: row.kind,
      fields: Object.fromEntries(row.fields.filter(({ field }) => field !== "PHOTO").map(({ field, value }) => [field, value])),
      photo: row.fields.flatMap(({ field, asset, value }) =>
        field === "PHOTO" && asset?.kind === "IMAGE" && publicAsset(asset, now) ? [{ url: `/api/directory/listings/${encodeURIComponent(row.slug)}/photo`, alt: value }] : [],
      )[0] ?? null,
    })),
    hasMore: rows.length > 30,
  };
}

export async function listingPhoto(slug: string) {
  const now = clock.now();
  const photo = await prisma.directoryField.findFirst({
    where: { field: "PHOTO", approved: true, listing: { ...listingWhere(now), slug } },
    include: { asset: true },
  });
  return photo?.asset?.kind === "IMAGE" && publicAsset(photo.asset, now) ? photo.asset : null;
}

export async function staffListings(input: unknown) {
  const { q, page } = listingPage.parse(input);
  const rows = await prisma.directoryListing.findMany({
    where: q ? { OR: [{ slug: { contains: q } }, { fields: { some: { field: "NAME", value: { contains: q, mode: "insensitive" } } } }] } : {},
    orderBy: { id: "desc" }, take: 31, skip: (page - 1) * 30, include: { fields: true },
  });
  const now = clock.now();
  return { data: rows.slice(0, 30).map((row) => ({
    ...row, state: listingState(row, now), actions: LISTING_TRANSITIONS[listingState(row, now)],
  })), hasMore: rows.length > 30 };
}

export async function listingRequests(slug: string, actor: UserActor) {
  const scope = submissionKindScope(actor, "LISTING");
  if (!scope) throw new ApiError("FORBIDDEN");
  if (!(await prisma.directoryListing.count({ where: { slug } }))) throw new ApiError("NOT_FOUND");
  const requests = await prisma.submission.findMany({
    where: { ...scope, listingReference: { equals: slug, mode: "insensitive" }, redactedAt: null, state: { notIn: [...CLOSED_SUBMISSIONS] } },
    orderBy: { id: "desc" }, take: 30,
    select: { id: true, reference: true, title: true, state: true, kind: true, assignedToId: true },
  });
  return requests.filter((item) => mayView(actor, item)).map(({ id, reference, title }) => ({ id, reference, title }));
}
