import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "@/app";
import type { Permission } from "@/policy";
import { admin, prisma, resetDb, signedIn } from "./helpers";

type Method = "get" | "post" | "put" | "patch" | "delete";
type Route = { method: Method; path: string } & (
  { access: "public" | "signed-in" } | { access: "staff"; permissions: readonly Permission[] }
);
const publicRoute = (method: Method, path: string): Route => ({ method, path, access: "public" });
const signedInRoute = (method: Method, path: string): Route => ({ method, path, access: "signed-in" });
const staff = (method: Method, path: string, ...permissions: Permission[]): Route =>
  ({ method, path, access: "staff", permissions });

const inventory: Route[] = [
  publicRoute("get", "/health"),
  publicRoute("post", "/api/auth/register"),
  publicRoute("post", "/api/auth/login"),
  publicRoute("post", "/api/auth/google"),
  publicRoute("post", "/api/auth/recovery"),
  publicRoute("get", "/api/auth/invitations/:token"),
  publicRoute("post", "/api/auth/invitations/accept"),
  signedInRoute("get", "/api/auth/me"),
  signedInRoute("post", "/api/auth/reauth"),
  signedInRoute("post", "/api/auth/logout"),
  signedInRoute("post", "/api/auth/mfa/enrol"),
  signedInRoute("post", "/api/auth/mfa/confirm"),
  signedInRoute("post", "/api/auth/mfa/verify"),
  signedInRoute("get", "/api/auth/sessions"),
  signedInRoute("delete", "/api/auth/sessions/:id"),
  signedInRoute("get", "/api/auth/permissions"),
  staff("get", "/api/users", "user.manage"),
  staff("get", "/api/users/roles", "role.manage"),
  staff("get", "/api/users/invitations", "user.manage"),
  staff("get", "/api/users/:id/access-history", "user.manage"),
  staff("get", "/api/users/:id/work-transfer", "user.manage", "article.assign", "edition.assign"),
  staff("post", "/api/users/:id/work-transfer", "user.manage", "article.assign", "edition.assign"),
  staff("put", "/api/users/role", "role.manage"),
  staff("put", "/api/users/status", "user.manage"),
  staff("post", "/api/users/:id/grants", "role.manage"),
  staff("delete", "/api/users/grants/:grantId", "role.manage"),
  staff("post", "/api/users/invitations", "user.manage"),
  staff("delete", "/api/users/invitations/:id", "user.manage"),
  staff("post", "/api/users/:id/reset-mfa", "user.manage"),
  staff("post", "/api/users/:id/recovery", "user.manage"),
  staff("post", "/api/users/:id/revoke-sessions", "user.manage"),

  publicRoute("get", "/api/editions"),
  publicRoute("get", "/api/editions/current"),
  publicRoute("get", "/api/editions/:slug"),
  publicRoute("get", "/api/editions/:slug/pdf"),
  publicRoute("get", "/api/editions/:slug/cover"),
  publicRoute("get", "/api/editions/:slug/pages/:n/preview"),
  publicRoute("get", "/api/editions/:slug/pages/:n/thumb"),
  staff("post", "/api/editions", "edition.manage"),
  staff("patch", "/api/editions/:id", "edition.manage"),
  staff("delete", "/api/editions/:id", "edition.manage"),
  staff("post", "/api/editions/:id/assignments", "edition.assign"),
  staff("delete", "/api/editions/:id/assignments/:assignmentId", "edition.assign"),
  staff("post", "/api/editions/:id/cover", "file.manage"),
  staff("post", "/api/editions/:id/approve", "approval.grant"),
  staff("post", "/api/editions/:id/release", "publication.publish", "publication.correct"),
  staff("post", "/api/editions/:id/withdraw", "publication.withdraw"),
  staff("post", "/api/editions/:id/files", "file.manage"),
  staff("get", "/api/edition-files/:id", "file.manage"),
  staff("get", "/api/edition-files/:id/imports", "proof.work", "extraction.run"),
  staff("post", "/api/edition-files/:id/imports", "extraction.run"),
  staff("get", "/api/edition-files/:id/pdf", "revision.view", "edition.manage", "file.manage"),
  staff("post", "/api/edition-files/:id/preview-link", "revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"),
  staff("get", "/api/edition-files/:id/preview-link", "revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"),
  staff("get", "/api/edition-files/:id/pages/:n/preview", "revision.view", "edition.manage", "file.manage"),
  staff("get", "/api/edition-files/:id/pages/:n/thumb", "revision.view", "edition.manage", "file.manage"),
  staff("put", "/api/edition-files/:id/parts/:n", "file.manage"),
  staff("post", "/api/edition-files/:id/complete", "file.manage"),
  staff("post", "/api/edition-files/:id/cancel", "file.manage"),
  staff("post", "/api/edition-files/:id/interrupt", "file.manage"),
  staff("post", "/api/edition-files/:id/retry", "file.manage"),
  staff("patch", "/api/edition-files/:id/page-labels", "file.manage"),
  staff("post", "/api/imports/:id/pause", "extraction.run"),
  staff("post", "/api/imports/:id/resume", "extraction.run"),
  staff("post", "/api/imports/:id/manual", "extraction.run"),
  staff("post", "/api/imports/:id/stories", "proof.work"),
  staff("post", "/api/candidates/:id/link", "proof.work", "article.classify", "publication.correct"),

  staff("get", "/api/imports/:id", "proof.work"),
  staff("get", "/api/imports/:id/pages/:n", "proof.work"),
  staff("post", "/api/imports/:id/cancel", "extraction.run"),
  staff("post", "/api/imports/:id/retry", "extraction.run"),
  staff("post", "/api/imports/:id/drafts", "draft.prepare"),
  staff("get", "/api/candidates/:id/proof", "proof.work"),
  staff("post", "/api/candidates/:id/proof", "proof.work", "extraction.run"),
  staff("post", "/api/candidates/:id/reconcile", "proof.work", "draft.edit", "article.classify", "publication.correct"),
  staff("post", "/api/candidates/merge", "proof.work"),
  staff("patch", "/api/candidates/:id", "proof.work"),
  staff("post", "/api/candidates/:id/split", "proof.work"),
  staff("post", "/api/candidates/:id/exclude", "proof.work"),
  staff("post", "/api/candidates/:id/verify", "proof.work"),
  staff("post", "/api/candidates/:id/reopen", "proof.work"),

  staff("get", "/api/admin/editions", "revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"),
  staff("get", "/api/admin/editions/:id", "revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"),
  publicRoute("post", "/api/analytics"),
  staff("get", "/api/admin/dashboard"),
  staff("get", "/api/admin/changes", "audit.read"),
  staff("get", "/api/admin/changes/export.csv", "audit.read"),
  staff("get", "/api/admin/changes/:id", "audit.read"),
  staff("get", "/api/admin/checks", "revision.view", "site.manage", "event.manage"),
  staff("get", "/api/admin/restore", "revision.view", "draft.edit", "article.purge", "publication.publish", "publication.correct", "event.manage", "site.manage"),
  staff("get", "/api/admin/operations", "ops.manage"),
  staff("get", "/api/admin/operations/jobs", "ops.manage"),
  staff("get", "/api/admin/operations/retention", "ops.manage"),
  staff("post", "/api/admin/operations/jobs/:id/:action", "ops.manage"),
  staff("put", "/api/admin/operations/settings", "ops.manage"),
  staff("post", "/api/admin/operations/cache/prune", "ops.manage"),
  staff("get", "/api/admin/operations/orphans", "ops.manage"),
  staff("post", "/api/admin/operations/orphans/:name/purge", "ops.manage"),
  staff("get", "/api/admin/analytics", "analytics.aggregate.read"),
  staff("get", "/api/admin/analytics/export.csv", "analytics.aggregate.read"),
  staff("get", "/api/admin/notifications"),
  staff("patch", "/api/admin/notifications/:id"),
  staff("put", "/api/admin/notifications/preferences/:kind"),
  staff("get", "/api/admin/articles", "revision.view"),
  staff("get", "/api/admin/editions/:id/assignment-options", "edition.assign"),
  staff("get", "/api/admin/articles/edition-options", "revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"),
  staff("get", "/api/admin/articles/assignment-options", "revision.view", "article.assign"),
  staff("get", "/api/admin/articles/saved-filters", "revision.view"),
  staff("post", "/api/admin/articles/saved-filters", "revision.view"),
  staff("delete", "/api/admin/articles/saved-filters/:id", "revision.view"),
  staff("get", "/api/admin/articles/:id/impact", "revision.view"),
  staff("get", "/api/admin/articles/:id", "revision.view"),
  staff("get", "/api/admin/articles/:id/revisions", "revision.view"),
  publicRoute("get", "/api/articles"),
  publicRoute("get", "/api/articles/:slug"),
  staff("post", "/api/articles", "draft.create"),
  staff("post", "/api/articles/bulk", "revision.view", "article.assign", "article.classify", "draft.edit", "draft.submit", "approval.request"),
  staff("post", "/api/articles/:id/assignments", "article.assign"),
  staff("delete", "/api/articles/:id/assignments/:assignmentId", "article.assign"),
  staff("post", "/api/articles/:id/annotations", "revision.annotate"),
  staff("post", "/api/articles/:id/annotations/:annotationId/decision", "suggestion.resolve", "draft.edit"),
  staff("post", "/api/articles/:id/duplicate", "draft.edit"),
  staff("post", "/api/articles/:id/restore", "draft.edit"),
  staff("post", "/api/articles/:id/purge", "article.purge"),
  staff("post", "/api/articles/:id/slug", "publication.correct"),
  staff("put", "/api/articles/:id", "draft.edit", "publication.publish", "publication.correct"),
  staff("put", "/api/articles/:id/draft", "draft.edit"),
  staff("put", "/api/articles/:id/pages", "article.classify", "publication.correct"),
  staff("delete", "/api/articles/:id", "draft.edit"),
  staff("post", "/api/articles/:id/restore-revision", "draft.edit"),
  staff("post", "/api/articles/:id/submit", "draft.submit", "approval.request"),
  staff("post", "/api/articles/:id/request-changes", "approval.grant"),
  staff("post", "/api/articles/:id/reject", "approval.grant"),
  staff("post", "/api/articles/:id/approve", "approval.grant"),
  staff("post", "/api/articles/:id/schedule", "publication.schedule", "publication.correct"),
  staff("post", "/api/articles/:id/unschedule", "publication.schedule"),
  staff("post", "/api/articles/:id/release", "publication.publish", "publication.correct"),
  staff("post", "/api/articles/:id/publish-now", "approval.grant", "publication.publish", "publication.correct"),
  staff("post", "/api/articles/:id/withdraw", "publication.withdraw"),
  publicRoute("get", "/api/site"),
  publicRoute("get", "/api/site/pages/:key"),
  publicRoute("get", "/api/site/collections"),
  publicRoute("get", "/api/site/collections/:key"),
  publicRoute("get", "/api/site/galleries"),
  publicRoute("get", "/api/site/galleries/:key"),
  publicRoute("get", "/api/site/videos"),
  publicRoute("get", "/api/site/timeline"),
  publicRoute("get", "/api/site/team"),
  staff("get", "/api/admin/story-tags", "draft.create", "draft.edit", "site.manage"),
  staff("get", "/api/admin/site/pages", "site.manage"),
  staff("get", "/api/admin/site/options", "site.manage"),
  ...(["documents", "pages"] as const).flatMap((section) => {
    const path = `/api/admin/site/${section}/:key`;
    return [
      staff("get", path, "site.manage"),
      staff("put", path, "site.manage"),
      staff("post", `${path}/preview`, "site.manage"),
      staff("post", `${path}/activate`, "site.manage"),
      staff("post", `${path}/rollback`, "site.manage"),
    ];
  }),
  ...["collections", "galleries", "videos", "timeline", "team", "tags"].flatMap((section) => [
    staff("get", `/api/admin/site/${section}`, "site.manage"),
    staff("put", `/api/admin/site/${section}/:key`, "site.manage"),
  ]),
  staff("get", "/api/admin/site/links", "site.manage"),
  staff("post", "/api/admin/site/links", "site.manage"),
  staff("get", "/api/admin/media", "site.manage"),
  staff("get", "/api/admin/media/:name/usage", "site.manage"),
  staff("patch", "/api/admin/media/:name", "site.manage"),
  staff("post", "/api/admin/media/:name/archive", "site.manage"),
  staff("post", "/api/admin/media/:name/restore", "site.manage"),
  staff("post", "/api/admin/media/:name/revoke", "site.manage"),
  staff("post", "/api/admin/media", "site.manage", "media.upload"),
  staff("post", "/api/admin/media/:name/replace", "site.manage", "media.upload"),
  publicRoute("get", "/api/media/:name"),
  publicRoute("get", "/api/search"),
  publicRoute("get", "/api/subjects"),
  publicRoute("get", "/api/subjects/:kind/:slug"),
  staff("get", "/api/admin/subjects/options", "draft.create", "draft.edit", "article.classify", "settings.manage"),
  staff("get", "/api/admin/subjects", "settings.manage"),
  staff("get", "/api/admin/subjects/export", "settings.manage", "analytics.aggregate.read"),
  staff("post", "/api/admin/subjects", "settings.manage"),
  staff("put", "/api/admin/subjects/:id", "settings.manage"),
  staff("get", "/api/admin/subjects/:id/merge/:targetId", "settings.manage"),
  staff("post", "/api/admin/subjects/:id/merge", "settings.manage"),
  staff("post", "/api/admin/subjects/merges/:id/undo", "settings.manage"),
  publicRoute("get", "/api/issue-text/:slug/:page"),
  staff("get", "/api/admin/issue-text/:id/:fileId/:page", "approval.grant"),
  staff("put", "/api/admin/issue-text/:id/:fileId/:page", "approval.grant"),
  publicRoute("get", "/api/directory/listings"),
  publicRoute("get", "/api/directory/listings/:slug"),
  publicRoute("get", "/api/directory/listings/:slug/photo"),
  staff("get", "/api/admin/listings", "settings.manage"),
  staff("get", "/api/admin/listings/:slug/requests", "settings.manage", "submission.manage"),
  staff("put", "/api/admin/listings/:slug", "settings.manage"),
  staff("post", "/api/admin/listings/:slug/state/:state", "settings.manage"),
  publicRoute("post", "/api/submissions"),
  publicRoute("post", "/api/submissions/lookup"),
  publicRoute("post", "/api/submissions/reply"),
  publicRoute("post", "/api/submissions/withdraw"),
  staff("get", "/api/admin/submissions", "submission.manage", "lead.manage"),
  staff("get", "/api/admin/submissions/:id", "submission.manage", "lead.manage"),
  staff("get", "/api/admin/submissions/:id/attachments/:attachmentId", "submission.manage", "lead.manage"),
  ...["assign", "transition", "request-details", "note", "duplicate", "reopen", "redact"].map((action) =>
    staff("post", `/api/admin/submissions/:id/${action}`, "submission.manage", "lead.manage")),
  staff("post", "/api/admin/submissions/:id/convert", "submission.manage", "draft.create", "media.upload"),
  publicRoute("get", "/api/events"),
  publicRoute("get", "/api/events/:slug"),
  publicRoute("get", "/api/events/:slug/calendar.ics"),
  publicRoute("get", "/api/events/:slug/media/:assetId"),
  publicRoute("post", "/api/events/:slug/entries"),
  ...["lookup", "withdraw", "consent"].map((action) => publicRoute("post", `/api/entries/${action}`)),
  staff("get", "/api/admin/events", "event.manage"),
  staff("get", "/api/admin/events/:id", "event.manage"),
  staff("post", "/api/admin/events", "event.manage"),
  staff("patch", "/api/admin/events/:id", "event.manage"),
  staff("post", "/api/admin/events/:id/actions/:action", "event.manage"),
  staff("post", "/api/admin/events/:id/entries/bulk", "event.manage"),
  staff("post", "/api/admin/events/:id/entries/:entryId/:action", "event.manage"),
  staff("get", "/api/admin/events/:id/attendance.csv", "event.manage"),
  staff("post", "/api/admin/events/:id/media/:kind", "event.manage", "media.upload"),
  staff("get", "/api/admin/events/:id/media/:assetId", "event.manage"),
  staff("post", "/api/admin/events/:id/photos", "event.manage"),
  staff("patch", "/api/admin/events/:id/photos/:photoId", "event.manage"),
  staff("delete", "/api/admin/events/:id/photos/:photoId", "event.manage"),
  staff("post", "/api/upload/image", "media.upload"),
  staff("post", "/api/upload/pdf", "settings.manage"),
  ...["regions", "communities", "categories", "directory"].flatMap((kind) => [
    publicRoute("get", `/api/${kind}`),
    staff("post", `/api/${kind}`, "settings.manage"),
    staff("put", `/api/${kind}/:id`, "settings.manage"),
    staff("delete", `/api/${kind}/:id`, "settings.manage"),
  ]),
];

type Layer = {
  regexp: RegExp;
  route?: { path: string | string[]; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
};

function walk(stack: Layer[], prefix = ""): string[] {
  return stack.flatMap(({ route, regexp, handle }) => {
    if (route) {
      return [route.path].flat().flatMap((path) => Object.keys(route.methods)
        .map((method) => `${method} ${prefix + (path === "/" && prefix ? "" : path)}`));
    }
    if (!handle.stack) return [];
    // Express 4 has no mount path property on nested routers.
    const mount = regexp.source.match(/^\^((?:\\\/[-\w]+)*)\\\/\?\(\?=\\\/\|\$\)$/);
    if (!mount) throw new Error(`Unrecognised router mount: ${regexp.source}`);
    return walk(handle.stack, prefix + mount[1].replace(/\\\//g, "/"));
  });
}

it("classifies each explicitly registered method and path", () => {
  const { _router } = createApp() as ReturnType<typeof createApp> & { _router: { stack: Layer[] } };
  expect(walk(_router.stack).sort()).toEqual(inventory.map(({ method, path }) => `${method} ${path}`).sort());
});

it("protects every staff route with a live session, staff access, MFA and CSRF", async () => {
  await resetDb();
  const reader = await signedIn();
  const suspended = await signedIn({ role: "ADMIN", status: "SUSPENDED" });
  const pending = await admin();
  const boss = await admin();
  await prisma.session.update({ where: { id: pending.sessionId }, data: { mfaVerifiedAt: null } });
  const server = request(createApp());
  for (const route of inventory) {
    if (route.access !== "staff") continue;
    await prisma.rateLimitCounter.deleteMany();
    const url = route.path.replace(/:\w+/g, "1");
    const send = (headers: Record<string, string> = {}) => server[route.method](url).set(headers);
    const label = `${route.method} ${route.path} (${route.permissions.join(", ")})`;
    expect((await send()).status, label).toBe(401);
    expect([403, 404], label).toContain((await send(reader.bearer)).status);
    expect((await send(suspended.bearer)).status, label).toBe(401);
    const mfa = await send(pending.bearer);
    expect(mfa.status, label).toBe(403);
    expect(mfa.body.error.details, label).toEqual({ mfa: "verify" });
    if (route.method !== "get") {
      const csrf = await send({ Cookie: `azt_session=${boss.token}` });
      expect(csrf.status, label).toBe(403);
      expect(csrf.body.error.messageHi, label).toBe("सुरक्षा टोकन गायब या गलत है");
    }
  }
}, 60_000);
