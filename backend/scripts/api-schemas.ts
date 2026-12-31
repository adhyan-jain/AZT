import { z } from "zod";
import * as auth from "@/modules/auth/schemas";
import * as users from "@/modules/users/schemas";
import * as issues from "@/modules/issues/schemas";
import * as stories from "@/modules/stories/schemas";
import * as imports from "@/modules/extraction/schemas";
import * as feed from "@/modules/distribution/schemas";
import * as media from "@/modules/media/schemas";
import * as site from "@/modules/site/schemas";
import * as events from "@/modules/events/schemas";
import * as submissions from "@/modules/submissions/schemas";
import * as directory from "@/modules/directory/schemas";
import * as ops from "@/modules/operations/schemas";
import { pageClearance, searchQuery } from "@/modules/search/schemas";
import { taxonomyInput } from "@/modules/taxonomy/schemas";

export type Contract = {
  body?: z.ZodType;
  query?: z.ZodType;
  response?: z.ZodType;
  status?: number;
  requestMedia?: string;
  responseMedia?: string;
};
const contracts: Record<string, Contract> = {};
const add = (route: string, fields: Contract) => {
  contracts[route] = { ...contracts[route], ...fields };
};
const bodies = (prefix: string, routes: Record<string, z.ZodType>) => {
  for (const [route, body] of Object.entries(routes)) {
    const [method, path = ""] = route.split(" ", 2);
    add(`${method} /api/${prefix}${path}`, { body });
  }
};
const json = (response: z.ZodType, status = 200): Contract => ({ response, status });
const data = <T extends z.ZodType>(shape: T) => z.object({ data: shape });
const int = z.int();
const date = z.iso.datetime();
const publication = z.enum(["UNRELEASED", "LIVE", "WITHDRAWN"]);
const revisionState = z.enum(["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "SCHEDULED", "RELEASED", "SUPERSEDED"]);
const storyResult = data(z.object({
  id: int, slug: z.string(), version: int, revisionId: int.nullable(), state: revisionState.nullable(),
  contentHash: z.string().nullable(), publication,
}));
const editionResult = data(z.looseObject({
  id: int, slug: z.string(), title: z.string(), description: z.string().nullable(),
  startDate: date.nullable(), endDate: date.nullable(), version: int, publication, releasedAt: date.nullable(),
}));

add("get /api/v1/feed", { query: feed.feedQuery, ...json(feed.feedResponse) });
add("get /api/v1/changes", { query: feed.changesQuery, ...json(feed.changesResponse) });
add("get /api/admin/feed-tokens", json(feed.tokensResponse));
add("post /api/admin/feed-tokens", { body: feed.createTokenInput, ...json(feed.createTokenResponse, 201) });
add("delete /api/admin/feed-tokens/:id", json(feed.revokeTokenResponse));

bodies("auth", {
  "post /register": auth.registerInput, "post /login": auth.loginInput, "post /google": auth.googleInput,
  "post /reauth": auth.reauthInput, "post /invitations/accept": auth.acceptInput,
  "post /mfa/confirm": auth.codeInput, "post /mfa/verify": auth.verifyInput,
});
bodies("users", {
  "put /role": users.roleInput, "put /status": users.statusInput,
  "post /:id/grants": users.grantInput, "delete /grants/:grantId": users.reasonInput,
  "post /invitations": users.invitationInput, "post /:id/reset-mfa": users.reasonInput,
  "post /:id/revoke-sessions": users.reasonInput, "post /:id/work-transfer": stories.transferInput,
});
bodies("editions", {
  post: issues.createIssueInput, "patch /:id": issues.patchIssueInput, "post /:id/files": issues.createFileInput,
  "post /:id/approve": issues.approveInput, "post /:id/release": issues.releaseInput, "post /:id/cover": issues.coverInput,
  "post /:id/withdraw": issues.withdrawInput, "post /:id/assignments": stories.editionAssignment,
  "delete /:id/assignments/:assignmentId": stories.versionRequired,
});
for (const route of ["post /api/editions", "patch /api/editions/:id", ...["approve", "release", "cover", "withdraw"].map((action) =>
  `post /api/editions/:id/${action}`)]) add(route, json(editionResult, route === "post /api/editions" ? 201 : 200));
add("post /api/editions/:id/files", json(data(z.object({
  fileId: int, partSize: int, uploadedParts: z.array(int), state: z.string(),
})), 201));
add("get /api/admin/editions/:id", json(data(z.looseObject({
  id: int, slug: z.string(), title: z.string(), version: int, publication, liveFileId: int.nullable(),
}))));
add("patch /api/edition-files/:id/page-labels", { body: issues.pageLabelsInput, ...json(data(z.object({ version: int }))) });
add("put /api/edition-files/:id/parts/:n", { requestMedia: "application/octet-stream", status: 200 });
for (const path of ["pdf", "pages/:n/preview", "pages/:n/thumb"]) {
  add(`get /api/edition-files/:id/${path}`, { responseMedia: path === "pdf" ? "application/pdf" : "image/jpeg", status: 200 });
}
bodies("imports", { "post /:id/drafts": imports.draftsInput, "post /:id/manual": imports.manualInput, "post /:id/stories": imports.manualStoryInput });
add("get /api/imports/:id", json(data(z.looseObject({
  id: int, editionId: int, editionFileId: int, state: z.string(), engineVersion: z.string().nullable(),
  allowedActions: z.array(z.string()), pages: z.array(z.looseObject({ pageNumber: int, state: z.string() })),
}))));
add("post /api/imports/:id/retry", json(data(z.object({ id: int, state: z.enum(["QUEUED", "RUNNING"]), pages: z.array(int) }))));
bodies("candidates", {
  "post /merge": imports.mergeInput, "patch /:id": imports.patchInput, "post /:id/link": imports.attachStoryInput,
  "post /:id/split": imports.splitInput, "post /:id/exclude": imports.reasonInput,
  "post /:id/verify": imports.verifyInput, "post /:id/reopen": imports.reasonInput,
});

const storyWrites = {
  post: stories.createStoryInput, "put /:id": stories.placementInput, "put /:id/draft": stories.draftInput,
  "put /:id/pages": stories.pagesInput, "delete /:id": stories.versionInput, "post /:id/restore": stories.versionInput,
  "post /:id/restore-revision": stories.restoreInput, "post /:id/submit": stories.versionInput,
  "post /:id/request-changes": stories.reasonInput, "post /:id/reject": stories.reasonInput,
  "post /:id/approve": stories.versionInput, "post /:id/schedule": stories.scheduleInput,
  "post /:id/unschedule": stories.versionInput, "post /:id/release": z.union([stories.releaseInput, stories.republishInput]),
  "post /:id/publish-now": stories.publishNowInput, "post /:id/withdraw": stories.reasonInput,
  "post /:id/annotations": stories.annotationInput, "post /:id/annotations/:annotationId/decision": stories.decisionInput,
  "post /:id/slug": stories.slugInput,
};
bodies("articles", storyWrites);
for (const route of Object.keys(storyWrites)) {
  const [method, suffix = ""] = route.split(" ", 2);
  add(`${method} /api/articles${suffix}`, json(storyResult, route === "post" ? 201 : 200));
}
bodies("articles", {
  "post /bulk": stories.bulkInput, "post /:id/assignments": stories.storyAssignment,
  "delete /:id/assignments/:assignmentId": stories.versionRequired,
  "post /:id/purge": stories.purgeInput, "post /:id/duplicate": stories.versionRequired,
});
bodies("admin/articles", { "post /saved-filters": stories.filterInput });
add("get /api/admin/articles", { query: stories.queueQuery });
add("get /api/admin/articles/:id/revisions", json(data(z.array(z.looseObject({
  id: int, articleId: int, number: int, state: revisionState, title: z.string(), contentHash: z.string(),
})))));

for (const part of ["pages", "documents"]) {
  bodies(`admin/site/${part}`, {
    "put /:key": site.draftInput, "post /:key/preview": site.previewInput,
    "post /:key/activate": site.activationInput, "post /:key/rollback": site.activationInput,
  });
}
for (const [name, body] of Object.entries({
  collections: site.collectionInput, galleries: site.galleryInput, videos: site.videoInput,
  timeline: site.timelineInput, team: site.teamInput, tags: site.tagInput,
})) bodies(`admin/site/${name}`, { "put /:key": body });
bodies("admin/media", {
  "patch /:name": media.mediaEditInput, "post /:name/archive": media.mediaActionInput,
  "post /:name/restore": media.mediaActionInput, "post /:name/revoke": media.mediaActionInput,
});
add("get /api/admin/changes", { query: ops.auditFilter });
add("get /api/admin/changes/export.csv", { query: ops.auditFilter, responseMedia: "text/csv", status: 200 });
add("get /api/admin/operations/jobs", { query: ops.jobFilter });
bodies("admin/operations", {
  "post /jobs/:id/:action": ops.confirmation, "put /settings": ops.extractionSettings,
  "post /cache/prune": ops.pruneInput, "post /orphans/:name/purge": ops.confirmation,
});
add("get /api/search", { query: searchQuery });
bodies("admin/issue-text", { "put /:id/:fileId/:page": pageClearance });
add("get /api/admin/listings", { query: directory.listingPage });
bodies("admin/listings", { "put /:slug": directory.listingInput, "post /:slug/state/:state": directory.listingAction });
bodies("submissions", {
  post: submissions.createInput, "post /lookup": submissions.receiptInput, "post /withdraw": submissions.receiptInput,
  "post /reply": submissions.receiptInput.extend({ text: submissions.senderText }),
});
bodies("admin/submissions", Object.fromEntries(Object.entries(submissions.staffInputs).map(([action, schema]) =>
  [`post /:id/${action}`, schema])));
add("get /api/admin/submissions", { query: submissions.listInput });
add("get /api/events", { query: events.eventList });
add("get /api/admin/events", { query: events.adminList });
bodies("events", { "post /:slug/entries": events.register });
bodies("entries", { "post /lookup": events.credentials, "post /withdraw": events.credentials, "post /consent": events.consent });
bodies("admin/events", {
  post: events.create, "patch /:id": events.update,
  "post /:id/actions/:action": z.union([events.reschedule, events.reason, events.versioned]),
  "post /:id/entries/bulk": events.bulk, "post /:id/entries/:entryId/:action": z.union([events.markDuplicate, events.setResult, events.entryChange]),
  "post /:id/photos": events.photo, "patch /:id/photos/:photoId": events.photo, "delete /:id/photos/:photoId": events.versioned,
});
for (const kind of ["regions", "communities", "categories"]) {
  bodies(kind, { post: taxonomyInput, "put /:id": taxonomyInput });
}
bodies("directory", { post: directory.directoryInput, "put /:id": directory.directoryUpdate });

export { contracts };
