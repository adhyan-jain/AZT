import assert from "node:assert/strict";
import { test } from "node:test";
import { adminMenu, canOpenAdmin, decide, firstAdminSection } from "./admin-access.ts";
import { sessionAccess } from "./auth-access.ts";

const staff = (...permissions: string[]) => ({ staff: true, permissions });
const session = (role: "ADMIN" | "VIEWER" = "VIEWER") => ({
  data: { id: 1, email: "staff@example.com", name: null, role },
  mfa: { required: true, enrolled: true, verified: true },
});

test("opens a section with any listed permission and guards creation routes", () => {
  for (const permission of ["revision.view", "draft.edit", "draft.create"]) {
    assert.ok(canOpenAdmin("/admin/articles/123?mode=edit", "VIEWER", staff(permission)));
  }
  for (const permission of ["edition.manage", "extraction.run", "proof.work"]) {
    assert.ok(canOpenAdmin("/admin/editions", "VIEWER", staff(permission)));
    assert.ok(canOpenAdmin("/admin/imports/123", "VIEWER", staff(permission)));
  }
  assert.equal(canOpenAdmin("/admin/articles/new", "VIEWER", staff("draft.edit")), false);
  assert.equal(canOpenAdmin("/admin/articles-old", "VIEWER", staff("draft.create")), false);
  assert.ok(canOpenAdmin("/admin/directory", "VIEWER", staff("settings.manage")));
  assert.equal(canOpenAdmin("/admin/directory", "VIEWER", staff("draft.edit")), false);
  assert.ok(canOpenAdmin("/admin/directory", "ADMIN", sessionAccess("ADMIN")));
  assert.equal(firstAdminSection("VIEWER", staff("user.manage")), "/admin/users");
  assert.equal(firstAdminSection("VIEWER", staff("content.read")), undefined);
});

test("redirects missing sessions and pending MFA with the original path and query", () => {
  const path = "/admin/users?role=VIEWER";
  const signedIn = session();
  assert.deepEqual(decide(401, null, path), { kind: "redirect", location: "/login?next=%2Fadmin%2Fusers%3Frole%3DVIEWER" });
  assert.deepEqual(decide(200, { ...signedIn, mfa: { ...signedIn.mfa, verified: false }, access: staff() }, path),
    { kind: "redirect", location: "/login/mfa?next=%2Fadmin%2Fusers%3Frole%3DVIEWER" });
  assert.deepEqual(decide(200, { ...signedIn, mfa: { required: false, enrolled: false, verified: false } }, path), { kind: "missing" });
});

test("opens the inbox and its detail pages to submissions and lead staff", () => {
  for (const permission of ["submission.manage", "lead.manage"]) {
    const access = staff(permission);
    assert.ok(canOpenAdmin("/admin/inbox", "VIEWER", access));
    assert.deepEqual(decide(200, { ...session(), access }, "/admin/inbox/123"), { kind: "allow" });
    assert.equal(firstAdminSection("VIEWER", access), "/admin/inbox");
  }
  const unrelated = staff("draft.edit");
  assert.equal(canOpenAdmin("/admin/inbox", "VIEWER", unrelated), false);
  assert.deepEqual(decide(200, { ...session(), access: unrelated }, "/admin/inbox/123"), { kind: "forbidden" });
  assert.ok(canOpenAdmin("/admin/inbox", "ADMIN", sessionAccess("ADMIN")));
});

test("conceals admin pages from readers and chooses staff landing pages", () => {
  assert.deepEqual(decide(200, session(), "/admin"), { kind: "missing" });
  assert.deepEqual(decide(200, { ...session("ADMIN"), access: { staff: false, permissions: [] } }, "/admin"), { kind: "missing" });
  assert.deepEqual(decide(200, session("ADMIN"), "/admin"), { kind: "allow" });
  const manager = { ...session(), access: staff("user.manage") };
  assert.deepEqual(decide(200, manager, "/admin"), { kind: "allow" });
  assert.deepEqual(decide(200, manager, "/admin/users"), { kind: "allow" });
  assert.deepEqual(decide(200, manager, "/admin/editions"), { kind: "forbidden" });
  assert.deepEqual(decide(200, manager, "/admin/unknown"), { kind: "missing" });
  assert.deepEqual(decide(200, { ...manager, access: staff("analytics.aggregate.read") }, "/admin"), { kind: "allow" });
});

test("fails closed on backend errors and malformed session answers", () => {
  for (const status of [0, 201, 302, 403, 404, 500]) {
    assert.deepEqual(decide(status, session("ADMIN"), "/admin/users"), { kind: "unavailable" });
  }
  for (const body of [null, {}, { ...session("ADMIN"), mfa: {} }, { ...session("ADMIN"), access: null }]) {
    assert.deepEqual(decide(200, body, "/admin/users"), { kind: "unavailable" });
  }
});

test("opens events for editors and guards the new event page", () => {
  const editor = staff("event.manage");
  const uploader = staff("media.upload");
  for (const path of ["/admin/events", "/admin/events/123", "/admin/events/new"]) {
    assert.ok(canOpenAdmin(path, "VIEWER", editor));
    assert.equal(canOpenAdmin(path, "VIEWER", uploader), false);
    assert.deepEqual(decide(200, { ...session(), access: editor }, path), { kind: "allow" });
    assert.deepEqual(decide(200, { ...session(), access: uploader }, path), { kind: "forbidden" });
    assert.deepEqual(decide(200, session(), path), { kind: "missing" });
  }
  assert.equal(firstAdminSection("VIEWER", editor), "/admin/events");
});

test("requires story rights for the bin and revision history", () => {
  assert.ok(canOpenAdmin("/admin/articles/bin?page=2", "VIEWER", staff("draft.edit")));
  assert.ok(canOpenAdmin("/admin/articles/bin", "VIEWER", staff("article.purge")));
  assert.equal(canOpenAdmin("/admin/articles/bin", "VIEWER", staff("revision.view")), false);
  assert.ok(canOpenAdmin("/admin/articles/12/revisions", "VIEWER", staff("revision.view")));
  assert.equal(canOpenAdmin("/admin/articles/12/revisions", "VIEWER", staff("draft.create")), false);
  assert.ok(canOpenAdmin("/admin/editions/8", "VIEWER", staff("edition.assign")));
});

test("site desks require site.manage even for staff who can upload story pictures", () => {
  for (const path of ["site", "pages", "collections", "galleries", "media", "timeline"]) {
    const url = `/admin/${path}`;
    assert.deepEqual(decide(200, { ...session(), access: staff("site.manage") }, url), { kind: "allow" });
    assert.deepEqual(decide(200, { ...session(), access: staff("media.upload") }, url), { kind: "forbidden" });
    assert.deepEqual(decide(200, session(), url), { kind: "missing" });
    assert.ok(canOpenAdmin(url, "ADMIN", sessionAccess("ADMIN")));
  }
});

test("groups the menu and keeps each link scoped while leaving the bin in the story list", () => {
  const full = adminMenu("ADMIN", sessionAccess("ADMIN"));
  assert.deepEqual(full.map(({ heading }) => heading), ["My work", "Stories", "Issues", "Website", "People", "System"]);
  assert.ok(full.every(({ links }) => !links.some((href) => href.startsWith("/admin/articles/bin"))));
  assert.deepEqual(adminMenu("VIEWER", staff("draft.edit", "edition.assign", "user.manage")), [
    { heading: "My work", links: ["/admin"] },
    { heading: "Stories", links: ["/admin/articles", "/admin/restore"] },
    { heading: "Issues", links: ["/admin/editions"] },
    { heading: "People", links: ["/admin/users"] },
  ]);
  assert.deepEqual(adminMenu("VIEWER", staff("site.manage")), [
    { heading: "My work", links: ["/admin"] },
    { heading: "Stories", links: ["/admin/restore"] },
    { heading: "Issues", links: ["/admin/checks"] },
    { heading: "Website", links: ["/admin/site", "/admin/pages", "/admin/collections", "/admin/media", "/admin/galleries", "/admin/timeline"] },
  ]);
});

test("guards the operations, analytics, audit, checks and restore desks", () => {
  const paths = {
    changes: "audit.read", checks: "revision.view", restore: "event.manage", analytics: "analytics.aggregate.read",
  };
  for (const [section, permission] of Object.entries(paths)) {
    assert.ok(canOpenAdmin(`/admin/${section}`, "VIEWER", staff(permission)));
    assert.equal(canOpenAdmin(`/admin/${section}`, "VIEWER", staff("user.manage")), false);
  }
  assert.ok(canOpenAdmin("/admin", "VIEWER", staff("analytics.aggregate.read")));
  assert.ok(canOpenAdmin("/admin/operations", "ADMIN", sessionAccess("ADMIN")));
  assert.equal(canOpenAdmin("/admin/operations", "VIEWER", staff("ops.manage")), false);
});

test("opens listing and subject desks only to settings staff", () => {
  for (const path of ["/admin/listings", "/admin/subjects"]) {
    assert.deepEqual(decide(200, { ...session(), access: staff("settings.manage") }, path), { kind: "allow" });
    assert.deepEqual(decide(200, { ...session(), access: staff("draft.edit") }, path), { kind: "forbidden" });
    assert.deepEqual(decide(200, session(), path), { kind: "missing" });
    assert.ok(canOpenAdmin(path, "ADMIN", sessionAccess("ADMIN")));
  }
});

test("opens feed token management only to admins", () => {
  const path = "/admin/feed-tokens";
  assert.deepEqual(decide(200, session("ADMIN"), path), { kind: "allow" });
  assert.deepEqual(decide(200, { ...session(), access: staff("feed.manage") }, path), { kind: "forbidden" });
  assert.deepEqual(decide(200, session(), path), { kind: "missing" });
  assert.ok(adminMenu("ADMIN", sessionAccess("ADMIN")).some(({ links }) => links.some((link) => link === path)));
});
