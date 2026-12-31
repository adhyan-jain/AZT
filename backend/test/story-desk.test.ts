import { beforeEach, expect, it } from "vitest";
import { clock } from "@/lib/clock";
import type { StoryAssignmentRole } from "@/generated/prisma/client";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);

type Staff = Awaited<ReturnType<typeof signedIn>>;
const get = (who: Staff, path: string) => app().get(`/api${path}`).set(who.bearer);
const post = (who: Staff, path: string, body: object = {}) => app().post(`/api${path}`).set(who.bearer).send(body);
const articlePath = (id: number) => `/articles/${id}`;
const save = (who: Staff, id: number, expectedVersion: number, changes: object) =>
  app().put(`/api${articlePath(id)}/draft`).set(who.bearer).send({ expectedVersion, ...changes });

async function staff(roleKey: string, scopeId?: number) {
  const who = await signedIn();
  if (roleKey !== "viewer") {
    await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey,
      ...(scopeId ? { scopeType: "EDITION", scopeId: String(scopeId) } : {}) } });
  }
  return who;
}

async function story(who: Staff, fields: object = {}) {
  const res = await post(who, "/articles", { title: "पुराना शीर्षक", content: "<p>खबर का पाठ।</p>", ...fields });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: number; version: number; revisionId: number; slug: string };
}

const issue = (slug: string) => prisma.edition.create({ data: { title: "नमूना अंक", slug } });
const version = async (id: number) => (await prisma.article.findUniqueOrThrow({ where: { id } })).version;

function assign(boss: Staff, id: number, who: Staff, role: StoryAssignmentRole, expectedVersion: number) {
  return post(boss, `${articlePath(id)}/assignments`, { userId: who.user.id, role, expectedVersion });
}

it.each([
  ["contributor", "AUTHOR", 200, 404, 404, 404],
  ["reviewer", "REVIEWER", 200, 404, 404, 404],
  ["desk_editor", "EDITOR", 200, 404, 404, 404],
  ["production_operator", "EDITOR", 404, 404, 200, 404],
  ["publisher", "EDITOR", 200, 404, 200, 404],
  ["sales", "EDITOR", 404, 404, 404, 404],
  ["analyst", "EDITOR", 404, 404, 404, 404],
  ["viewer", "EDITOR", 403, 403, 403, 403],
] as const)("enforces story and issue assignments for %s", async (role, assignmentRole, assignedStory, otherStory, assignedIssue, otherIssue) => {
  const boss = await admin();
  const first = await issue("assigned");
  const second = await issue("unassigned");
  const who = await staff(role, role === "publisher" ? first.id : undefined);
  const one = await story(boss, { editionId: first.id });
  const two = await story(boss, { editionId: second.id, title: "दूसरी खबर" });
  // Rows alone must not grant staff permissions.
  await prisma.storyAssignment.create({ data: { articleId: one.id, userId: who.user.id, role: assignmentRole, assignedById: boss.user.id } });
  await prisma.editionAssignment.create({ data: { editionId: first.id, userId: who.user.id, assignedById: boss.user.id } });

  expect((await get(who, `/admin/articles/${one.id}`)).status).toBe(assignedStory);
  expect((await get(who, `/admin/articles/${two.id}`)).status).toBe(otherStory);
  expect((await get(who, `/admin/articles/${one.id}/revisions`)).status).toBe(assignedStory);
  const scoped = await get(who, `/admin/editions/${first.id}`);
  expect(scoped.status).toBe(assignedIssue);
  expect((await get(who, `/admin/editions/${second.id}`)).status).toBe(otherIssue);

  if (role !== "viewer") {
    const list = await get(who, "/admin/articles?state=DRAFT");
    expect(list.body.data.map((r: { id: number }) => r.id)).toEqual(assignedStory === 200 ? [one.id] : []);
    const editions = await get(who, "/admin/editions");
    expect(editions.body.data.map((r: { id: number }) => r.id)).toEqual(assignedIssue === 200 ? [first.id] : []);
  }

  const body = { expectedVersion: one.version, title: "बदला हुआ शीर्षक" };
  expect((await save(who, one.id, one.version, body)).status)
    .toBe(role === "contributor" || role === "desk_editor" ? 200 : assignedStory === 200 ? 403 : assignedStory);
  if (role === "production_operator") {
    expect(scoped.body.data.allowedActions).toEqual(expect.arrayContaining(["extraction.run", "proof.work", "draft.prepare"]));
    expect(scoped.body.data.deniedActions["publication.publish"]).toBeTruthy();
    const file = await prisma.editionFile.create({ data: { editionId: first.id, name: "sample.pdf", size: 100, pageCount: 1, state: "READY" } });
    expect((await post(who, `/edition-files/${file.id}/imports`)).status).toBe(201);
    expect((await post(who, `/editions/${first.id}/release`)).status).toBe(403);
    const otherFile = await prisma.editionFile.create({ data: { editionId: second.id, name: "sample.pdf", size: 100, pageCount: 1, state: "READY" } });
    expect((await post(who, `/edition-files/${otherFile.id}/imports`)).status).toBe(404);
  }
  if (role === "publisher") {
    const sameEdition = await story(boss, { editionId: first.id });
    expect((await get(who, `/admin/articles/${sameEdition.id}`)).status).toBe(200);
    await post(boss, `${articlePath(one.id)}/submit`);
    expect((await post(who, `${articlePath(one.id)}/approve`)).status).toBe(200);
    expect((await post(who, `${articlePath(two.id)}/approve`)).status).toBe(404);
  }
  const publicStory = await story(boss, { title: "सार्वजनिक खबर" });
  expect((await post(boss, `${articlePath(publicStory.id)}/publish-now`)).status).toBe(200);
  expect((await get(who, `/articles/${encodeURIComponent(publicStory.slug)}`)).status).toBe(200);
});

it("keeps scoped grants and explicit denies paired in the queue and the commands", async () => {
  const boss = await admin();
  const allowed = await issue("allowed");
  const outside = await issue("outside");
  const reviewer = await staff("reviewer", allowed.id);
  const a = await story(boss, { editionId: allowed.id });
  const b = await story(boss, { editionId: outside.id });
  expect((await assign(boss, b.id, reviewer, "REVIEWER", b.version)).status).toBe(409);
  expect((await assign(boss, a.id, reviewer, "REVIEWER", a.version)).status).toBe(200);
  expect((await get(reviewer, "/admin/articles?mine=true")).body.data).toMatchObject([{ id: a.id }]);
  const url = `/api${articlePath(a.id)}/annotations`;
  const note = { expectedVersion: await version(a.id), field: "title", kind: "COMMENT", revisionId: a.revisionId, text: "शीर्षक ठीक है।" };
  const send = () => app().post(url).set(reviewer.bearer).set("Idempotency-Key", "review-note").send(note);
  expect((await send()).status).toBe(200);
  await prisma.roleGrant.create({ data: { userId: reviewer.user.id, permission: "revision.annotate", effect: "DENY" } });
  expect((await send()).status).toBe(403);
  await prisma.roleGrant.create({ data: { userId: reviewer.user.id, permission: "revision.view", effect: "DENY", scopeType: "EDITION", scopeId: String(allowed.id) } });
  expect((await get(reviewer, "/admin/articles")).body.total).toBe(0);
  expect((await get(reviewer, `/admin/articles/${a.id}`)).status).toBe(404);
});

it("transfers open work together and shows work left by an inactive staff member", async () => {
  const boss = await admin();
  const from = await staff("contributor");
  const to = await staff("contributor");
  const ineligible = await staff("reviewer");
  for (const who of [from, to]) {
    await prisma.roleGrant.create({ data: { userId: who.user.id, roleKey: "production_operator" } });
  }
  const s = await story(boss);
  const e = await issue("transfer");
  expect((await get(boss, `/admin/articles/assignment-options?ids=${s.id}`)).body.data.AUTHOR)
    .toEqual(expect.arrayContaining([{ id: to.user.id, name: null }]));
  const dueAt = "2027-02-01T10:00:00+05:30";
  expect((await post(boss, `${articlePath(s.id)}/assignments`, {
    expectedVersion: s.version, userId: from.user.id, role: "AUTHOR", dueAt, note: "पाठ जाँचें",
  })).status).toBe(200);
  expect((await post(boss, `/editions/${e.id}/assignments`, { expectedVersion: e.version, userId: from.user.id })).status).toBe(200);
  expect((await get(from, `/admin/editions/${e.id}`)).status).toBe(200);
  await prisma.user.update({ where: { id: from.user.id }, data: { status: "DEACTIVATED" } });
  expect((await get(boss, `/admin/articles/${s.id}`)).body.data.needsOwner).toBe(true);
  expect((await get(boss, `/admin/editions/${e.id}`)).body.data.needsOwner).toBe(true);

  const path = `/users/${from.user.id}/work-transfer`;
  const options = await get(boss, path);
  expect(options.body.data).toMatchObject({ stories: 1, editions: 1 });
  expect(options.body.data.people.map((u: { id: number }) => u.id)).toContain(to.user.id);
  expect(options.body.data.people.map((u: { id: number }) => u.id)).not.toContain(ineligible.user.id);
  expect((await post(boss, path, { toUserId: ineligible.user.id })).status).toBe(409);
  expect(await prisma.storyAssignment.count({ where: { userId: from.user.id, endedAt: null } })).toBe(1);
  expect((await post(boss, path, { toUserId: to.user.id })).body.data).toEqual({ stories: 1, editions: 1 });
  expect(await prisma.storyAssignment.findFirst({
    where: { userId: to.user.id, articleId: s.id, endedAt: null },
  })).toMatchObject({ role: "AUTHOR", dueAt: new Date(dueAt), note: "पाठ जाँचें" });
  expect((await get(to, `/admin/articles/${s.id}`)).status).toBe(200);
  const assigned = (await get(to, `/admin/editions/${e.id}`)).body.data;
  expect(assigned.needsOwner).toBe(false);
  expect((await app().delete(`/api/editions/${e.id}/assignments/${assigned.assignments[0].id}`).set(boss.bearer)
    .send({ expectedVersion: assigned.version })).status).toBe(200);
  expect((await get(to, `/admin/editions/${e.id}`)).status).toBe(404);
  const storyAssignment = await prisma.storyAssignment.findFirstOrThrow({ where: { userId: to.user.id, articleId: s.id } });
  expect((await app().delete(`/api${articlePath(s.id)}/assignments/${storyAssignment.id}`).set(boss.bearer)
    .send({ expectedVersion: await version(s.id) })).status).toBe(200);
  expect((await get(to, `/admin/articles/${s.id}`)).status).toBe(404);
});

it("applies suggestions through versioned draft saves and explains approval blockers", async () => {
  const boss = await admin();
  const reviewer = await staff("reviewer");
  const desk = await staff("desk_editor");
  const s = await story(boss);
  expect((await assign(boss, s.id, reviewer, "REVIEWER", s.version)).status).toBe(200);
  expect((await assign(boss, s.id, desk, "EDITOR", await version(s.id))).status).toBe(200);
  const path = articlePath(s.id);
  const suggest = async (quote: string, revisionId = s.revisionId) => {
    const res = await post(reviewer, `${path}/annotations`, { revisionId, field: "title", kind: "SUGGESTION",
      quote, text: "शीर्षक सुधारें।", replacement: "सही", blocking: true, expectedVersion: await version(s.id) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (await prisma.revisionAnnotation.findFirstOrThrow({ where: { revisionId }, orderBy: { id: "desc" } })).id;
  };
  const old = await suggest("पुराना");
  const start = await version(s.id);
  const parallel = await Promise.all([
    save(desk, s.id, start, { title: "पहला शीर्षक" }),
    save(desk, s.id, start, { title: "दूसरा शीर्षक" }),
  ]);
  expect(parallel.map((r) => r.status).sort()).toEqual([200, 409]);
  const decide = async (id: number, state: string, who = desk) =>
    post(who, `${path}/annotations/${id}/decision`, { state, expectedVersion: await version(s.id) });
  expect((await decide(old, "ACCEPTED", reviewer)).status).toBe(403);
  expect((await decide(old, "ACCEPTED")).body.error).toMatchObject({ code: "CONFLICT", messageHi: expect.stringContaining("पाठ बदल गया") });
  expect((await post(desk, `${path}/submit`)).status).toBe(200);
  expect((await post(boss, `${path}/approve`)).body.error.details)
    .toEqual(expect.arrayContaining([expect.objectContaining({ code: "OPEN_SUGGESTIONS", count: 1 })]));
  expect((await decide(old, "REJECTED")).status).toBe(200);
  const current = await prisma.articleRevision.findUniqueOrThrow({ where: { id: s.revisionId } });
  const fresh = await suggest(current.title.split(" ")[0]);
  expect((await decide(fresh, "ACCEPTED")).body.data).toMatchObject({ state: "DRAFT", version: start + 5 });
  const details = (await get(desk, `/admin/articles/${s.id}`)).body.data;
  expect(details.working).toMatchObject({ title: "सही शीर्षक", number: 2 });
  expect(details.annotations).toEqual(expect.arrayContaining([expect.objectContaining({ id: fresh, state: "ACCEPTED" })]));
  expect((await post(desk, `${path}/submit`)).status).toBe(200);
  expect((await post(boss, `${path}/approve`)).status).toBe(200);
});

it("keeps duplicate and restored revisions private and checks bin, retention, reauthentication and confirmation before purge", async () => {
  const boss = await admin();
  const s = await story(boss, { imageCaption: "मूल कैप्शन" });
  const path = articlePath(s.id);
  expect((await post(boss, `${path}/submit`)).status).toBe(200);
  expect((await save(boss, s.id, await version(s.id), { imageCaption: "नई पंक्ति" })).status).toBe(200);
  const restored = await post(boss, `${path}/restore-revision`, { revisionId: s.revisionId, expectedVersion: await version(s.id) });
  expect(restored.body.data.state).toBe("DRAFT");
  const history = await get(boss, `/admin/articles/${s.id}/revisions`);
  expect(history.body.data.map((r: { imageCaption: string }) => r.imageCaption)).toEqual(["मूल कैप्शन", "नई पंक्ति", "मूल कैप्शन"]);

  const duplicate = (await post(boss, `${path}/duplicate`, { expectedVersion: await version(s.id) })).body.data;
  expect(duplicate).toMatchObject({ state: "DRAFT", publication: "UNRELEASED" });
  expect(duplicate.id).not.toBe(s.id);
  expect(duplicate.slug).not.toBe(s.slug);
  const duplicatePath = articlePath(duplicate.id);
  const purge = (expectedVersion: number, confirmation: string) => post(boss, `${duplicatePath}/purge`, { expectedVersion, confirmation });
  expect((await purge(duplicate.version, duplicate.slug)).body.error.code).toBe("BLOCKED");
  const bin = () => app().delete(`/api${duplicatePath}`).set(boss.bearer);
  expect((await bin()).status).toBe(200);
  expect((await get(boss, "/admin/articles?bin=true")).body.data).toMatchObject([{ id: duplicate.id }]);
  expect((await get(boss, `/admin/articles/${duplicate.id}/impact`)).body.data).toMatchObject({ revisions: 1, released: false });
  expect((await post(boss, `${duplicatePath}/restore`, { expectedVersion: await version(duplicate.id) })).status).toBe(200);
  expect((await get(boss, "/admin/articles?bin=true")).body.total).toBe(0);
  expect((await bin()).status).toBe(200);
  const current = await version(duplicate.id);
  expect((await purge(current, duplicate.slug)).body.error.messageHi).toContain("30 दिन");
  await prisma.article.update({ where: { id: duplicate.id }, data: { deletedAt: new Date(clock.now().getTime() - 31 * 86_400_000) } });
  await prisma.session.update({ where: { id: boss.sessionId }, data: { recentAuthAt: new Date(0) } });
  expect((await purge(current, duplicate.slug)).body.error.details.requires).toBe("reauth");
  await prisma.session.update({ where: { id: boss.sessionId }, data: { recentAuthAt: clock.now() } });
  expect((await purge(current, "गलत")).status).toBe(400);

  const e = await issue("purge-dependency");
  const file = await prisma.editionFile.create({ data: { editionId: e.id, name: "sample.pdf", size: 100 } });
  const run = await prisma.importRun.create({ data: { editionFileId: file.id } });
  const candidate = await prisma.candidate.create({ data: { runId: run.id, articleId: duplicate.id } });
  expect((await purge(current, duplicate.slug)).body.error).toMatchObject({ code: "BLOCKED", details: { candidates: 1 } });
  await prisma.candidate.delete({ where: { id: candidate.id } });

  expect((await purge(current, duplicate.slug)).status).toBe(200);
  expect(await prisma.article.findUnique({ where: { id: duplicate.id } })).toBeNull();
  expect(await prisma.auditEvent.count({ where: { action: "article.purge", resourceId: String(duplicate.id) } })).toBe(1);
  expect((await post(boss, `${path}/publish-now`)).status).toBe(200);
  expect((await post(boss, `${path}/purge`, { expectedVersion: await version(s.id), confirmation: s.slug })).body.error.code).toBe("BLOCKED");
});

it("publishes captions with the approved revision, redirects old slugs and returns 410 after withdrawal", async () => {
  const boss = await admin();
  const s = await story(boss, { featuredImage: "/main.webp", imageAlt: "तस्वीर", imageCaption: "पहला कैप्शन" });
  const path = articlePath(s.id);
  expect((await post(boss, `${path}/publish-now`)).status).toBe(200);
  const old = `/api/articles/${encodeURIComponent(s.slug)}`;
  const saved = await save(boss, s.id, await version(s.id), { imageCaption: "सही कैप्शन" });
  expect(saved.status).toBe(200);
  expect((await app().get(old)).body.data.imageCaption).toBe("पहला कैप्शन");
  expect((await post(boss, `${path}/publish-now`, { correctionNote: "कैप्शन सुधारा" })).status).toBe(200);
  expect((await app().get(old)).body.data.imageCaption).toBe("सही कैप्शन");
  expect((await post(boss, `${path}/slug`, { expectedVersion: await version(s.id), slug: "new-slug" })).status).toBe(200);
  expect((await app().get(old)).status).toBe(308);
  expect((await app().head(old)).headers.location).toBe("/api/articles/new-slug");
  expect((await post(boss, `${path}/withdraw`, { reason: "तथ्य की जाँच" })).status).toBe(200);
  const gone = await app().get(old).redirects(2);
  expect(gone.status).toBe(410);
  expect(gone.body.error.messageHi).toBe("यह खबर हटा ली गई है");
  expect(gone.text).not.toContain("सही कैप्शन");
  expect((await app().head("/api/articles/new-slug")).status).toBe(410);
});

it("filters the queue on the server and saves filters per user", async () => {
  const boss = await admin();
  const desk = await staff("desk_editor");
  const other = await staff("desk_editor");
  const selectedIssue = await issue("queue");
  const region = await prisma.region.create({ data: { name: "इलाका", slug: "area" } });
  const community = await prisma.community.create({ data: { name: "समाज", slug: "society" } });
  const category = await prisma.category.create({ data: { name: "खेल", slug: "sport" } });
  const tags = { regionIds: [region.id], communityIds: [community.id], categoryIds: [category.id] };
  const match = await story(boss, { title: "स्थानीय प्रतियोगिता", author: "संवाददाता", editionId: selectedIssue.id, ...tags });
  const hidden = await story(boss, { title: "दूसरी प्रतियोगिता", author: "संवाददाता", editionId: selectedIssue.id, ...tags });
  const outside = await story(boss, { title: "तीसरी प्रतियोगिता", author: "संवाददाता", editionId: selectedIssue.id });
  for (const row of [match, outside]) expect((await assign(boss, row.id, desk, "EDITOR", row.version)).status).toBe(200);

  const query = { q: "संवाददाता", editionId: String(selectedIssue.id), state: "DRAFT",
    assignee: String(desk.user.id), mine: "true", sort: "title",
    regionId: String(region.id), communityId: String(community.id), categoryId: String(category.id),
    createdFrom: "2000-01-01T00:00:00Z", updatedTo: "2099-01-01T00:00:00Z" };
  const filter = new URLSearchParams(query);
  const first = await get(desk, `/admin/articles?${filter}`);
  expect(first.body).toMatchObject({ data: [{ id: match.id }], total: 1, page: 1, limit: 30, counts: { DRAFT: 1 } });
  filter.set("page", "2");
  expect((await get(desk, `/admin/articles?${filter}`)).body).toMatchObject({ data: [], total: 1, page: 2 });
  expect((await get(desk, `/admin/articles/${hidden.id}`)).status).toBe(404);

  const base = "/admin/articles/saved-filters";
  const saved = await post(desk, base, { name: "मेरी प्रतियोगिता", query });
  expect(saved.status).toBe(200);
  expect((await get(desk, base)).body.data).toMatchObject([{
    name: "मेरी प्रतियोगिता",
    query: { ...query, editionId: selectedIssue.id, assignee: desk.user.id,
      regionId: region.id, communityId: community.id, categoryId: category.id },
  }]);
  expect((await get(other, base)).body.data).toEqual([]);
  expect((await app().delete(`/api${base}/${saved.body.data.id}`).set(other.bearer)).status).toBe(404);
  expect((await app().delete(`/api${base}/${saved.body.data.id}`).set(desk.bearer)).status).toBe(200);
});

it("returns a result for each bulk action and never edits an inaccessible or stale story", async () => {
  const boss = await admin();
  const desk = await staff("desk_editor");
  const reviewer = await staff("reviewer");
  const first = await story(boss);
  const hidden = await story(boss);
  const category = await prisma.category.create({ data: { name: "खेल", slug: "sport" } });
  expect((await assign(boss, first.id, desk, "EDITOR", first.version)).status).toBe(200);
  const bulk = async (action: object, expectedVersion: number) => {
    const result = await post(desk, "/articles/bulk", { action, items: [
      { id: first.id, expectedVersion }, { id: hidden.id, expectedVersion: hidden.version },
    ] });
    expect(result.status).toBe(200);
    return result.body.data;
  };
  const current = await version(first.id);
  expect(await bulk({ kind: "assign", role: "REVIEWER", userId: reviewer.user.id }, current)).toMatchObject([
    { id: first.id, ok: true }, { id: hidden.id, ok: false, error: { code: "NOT_FOUND" } },
  ]);
  const tag = { kind: "tag", categoryIds: [category.id] };
  expect((await bulk(tag, current))[0]).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  expect((await bulk(tag, await version(first.id)))[0]).toMatchObject({ ok: true });
  expect((await bulk({ kind: "submit" }, await version(first.id)))[0]).toMatchObject({ ok: true });
  expect((await get(reviewer, `/admin/articles/${first.id}`)).body.data.working)
    .toMatchObject({ state: "IN_REVIEW", categoryIds: [category.id] });
  expect((await get(boss, `/admin/articles/${hidden.id}`)).body.data.working)
    .toMatchObject({ state: "DRAFT", categoryIds: [] });
});
