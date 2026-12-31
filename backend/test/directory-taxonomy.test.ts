import { PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { LISTING_TRANSITIONS } from "@/lib/machines/directory";
import { s3Bucket, s3Client } from "@/lib/s3";
import { admin, app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

const staffList = "/api/admin/listings";
const listingSlug = "नई-दुकान";
const staffListing = `${staffList}/${encodeURIComponent(listingSlug)}`;
const publicList = "/api/directory/listings";
const publicListing = `${publicList}/${encodeURIComponent(listingSlug)}`;
const subjects = "/api/admin/subjects";

const listingInput = (now: Date, assetName?: string) => ({
  expectedVersion: 0, slug: listingSlug, kind: "BUSINESS",
  fields: [
    { field: "NAME", value: "नई दुकान", approved: true },
    { field: "COMMUNITY", value: "गुप्त समाज", approved: false },
    { field: "LOCALITY", value: "जनकपुरी", approved: true },
    ...(assetName ? [{ field: "PHOTO", value: "दुकान की तस्वीर", approved: true, assetName }] : []),
  ],
  consent: {
    purpose: "सहमति वाला नाम दिखाना", evidence: "निजी रजिस्टर का पन्ना 7", at: new Date(+now - 60000).toISOString(),
    expiresAt: new Date(+now + 60000).toISOString(),
  },
});

async function noListing(q = "नई दुकान") {
  expect((await app().get(publicList)).body.data).toEqual([]);
  expect((await app().get(publicListing)).status).toBe(404);
  expect((await app().get(`${publicListing}/photo`)).status).toBe(404);
  expect((await app().head(`${publicListing}/photo`).set("Range", "bytes=0-1")).status).toBe(404);
  expect((await app().get("/api/search").query({ q, type: "directory" })).body.data).toEqual([]);
}

it("publishes only consented fields and checks expiry, withdrawal and photo rights on every public path", async () => {
  const time = clock.now();
  const boss = await admin();
  const assetName = "00000000-0000-4000-8000-000000000008.webp";
  await s3Client.send(new PutObjectCommand({ Bucket: s3Bucket, Key: `media/${assetName}`, Body: Buffer.from("test fixture") }));
  await prisma.mediaAsset.create({ data: { name: assetName, objectName: assetName } });
  const state = (value: string, version: number, reason?: string) =>
    app().post(`${staffListing}/state/${value}`).set(boss.bearer).send({ expectedVersion: version, reason });

  expect((await app().put(staffListing).set(boss.bearer).send(listingInput(time, assetName))).status).toBe(200);
  await noListing();
  expect((await state("REVIEW", 1)).status).toBe(200);
  await noListing();
  expect((await state("LIVE", 2)).status).toBe(200);

  const publicView = await app().get(publicListing);
  expect(publicView.status).toBe(200);
  expect(publicView.headers["cache-control"]).toBe("private, no-store");
  expect(publicView.body.data).toEqual({
    slug: listingSlug, kind: "BUSINESS", fields: { NAME: "नई दुकान", LOCALITY: "जनकपुरी" },
    photo: { url: `${publicListing}/photo`, alt: "दुकान की तस्वीर" },
  });
  const rows = await app().get(publicList);
  expect(rows.body.data).toEqual([publicView.body.data]);
  expect(JSON.stringify(rows.body)).not.toContain("निजी रजिस्टर");
  expect((await app().get(publicList).query({ q: "गुप्त" })).body.data).toEqual([]);
  expect((await app().get("/api/search").query({ q: "गुप्त" })).body.data).toEqual([]);
  expect((await app().get("/api/search").query({ q: "जनकपुरी", type: "directory" })).body.data).toHaveLength(1);
  const file = await app().get(`${publicListing}/photo`);
  expect(file.status).toBe(200);
  expect(file.headers["cache-control"]).toBe("private, no-store");
  expect((await app().get(`/api/media/${assetName}`)).status).toBe(404);

  await prisma.mediaAsset.update({ where: { name: assetName }, data: { revokedAt: time } });
  expect((await app().get(publicListing)).body.data.photo).toBeNull();
  expect((await app().get(`${publicListing}/photo`)).status).toBe(404);
  await prisma.mediaAsset.update({ where: { name: assetName }, data: { revokedAt: null } });

  const tick = vi.spyOn(clock, "now").mockReturnValue(new Date(+time + 60000));
  await noListing();
  expect((await app().get(staffList).set(boss.bearer)).body.data[0].state).toBe("EXPIRED");
  tick.mockReturnValue(time);
  expect((await state("WITHDRAWN", 3, "सहमति वापस ली")).status).toBe(200);
  await noListing();
  expect((await state("DRAFT", 4)).status).toBe(200);
  const renewed = (await app().get(staffList).set(boss.bearer)).body.data[0];
  expect(renewed.consentEvidence).toBeNull();
  expect(renewed.fields.every((field: { approved: boolean }) => !field.approved)).toBe(true);
  expect(await prisma.auditEvent.count({ where: { action: "listing.withdrawn", resourceId: String(renewed.id), reason: "सहमति वापस ली" } })).toBe(1);
});

it.each(Object.entries(LISTING_TRANSITIONS))("rejects every unavailable listing transition from %s", async (current, allowed) => {
  const boss = await admin();
  const now = clock.now();
  const input = listingInput(now);
  const record = await prisma.directoryListing.create({
    data: {
      slug: listingSlug, kind: "BUSINESS",
      state: current === "EXPIRED" ? "LIVE" : current as keyof typeof LISTING_TRANSITIONS,
      consentAt: new Date(input.consent.at), consentPurpose: "उद्देश्य", consentEvidence: "रिकॉर्ड",
      expiresAt: current === "EXPIRED" ? now : new Date(input.consent.expiresAt),
      fields: { create: { field: "NAME", value: "नाम", approved: true } },
    },
  });
  for (const target of ["DRAFT", "REVIEW", "LIVE", "WITHDRAWN"] as const) {
    if (allowed.includes(target)) continue;
    const res = await app().post(`${staffListing}/state/${target}`).set(boss.bearer).send({ expectedVersion: 1, reason: "जाँच" });
    expect(res.body.error?.code).toBe("ILLEGAL_TRANSITION");
  }
  expect((await prisma.directoryListing.findUniqueOrThrow({ where: { id: record.id } })).version).toBe(1);
});

const draftSubject = (kind: string, name: string, slug: string, aliases: string[] = []) => ({
  name, kind, slug, aliases, description: "", placeKind: kind === "PLACE" ? "LOCALITY" : null,
  expectedVersion: 0, parentId: null, order: 0, hidden: false,
});

it("ranks exact headings before aliases, keeps new subjects in the draft until release, and previews, redirects and undoes merges", async () => {
  const boss = await admin();
  const create = async (data: ReturnType<typeof draftSubject>) => {
    const res = await app().post(subjects).set(boss.bearer).send(data);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data as { id: number; version: number };
  };
  const source = await create(draftSubject("PERSON", "मीरा वर्मा", "meera-verma", ["Meera Verma", "मीरा वर्म्मा"]));
  const target = await create(draftSubject("PERSON", "मीरा वी", "meera-v"));
  const org = await create(draftSubject("ORGANISATION", "किताब घर", "kitab-ghar", ["Kitab Ghar"]));
  const region = await create(draftSubject("PLACE", "जनकपुरी", "janakpuri", ["Janak Puri"]));
  const made = await app().post("/api/articles").set(boss.bearer).send({
    title: "पुस्तकालय खुला", content: "<p>दीप जला</p>", subjectIds: [source.id, target.id, org.id, region.id],
  });
  expect(made.status).toBe(201);
  const story = made.body.data;
  const landing = "/api/subjects/PERSON/meera-verma";
  expect((await app().get(landing)).status).toBe(404);
  expect((await app().post(`/api/articles/${story.id}/publish-now`).set(boss.bearer).send({})).status).toBe(200);
  await prisma.article.create({ data: { title: "Meera Verma", slug: "exact", isPublished: true } });

  const find = (query: Record<string, string>) => app().get("/api/search").query(query);
  const results = (await find({ q: "Meera Verma" })).body;
  expect(results.data[0].url).toBe("/articles/exact");
  expect(results.data.map((row: { url: string }) => row.url)).toContain("/subjects/people/meera-verma");
  expect((await find({ q: "Meera Verma दीप" })).body.data.map((row: { url: string }) => row.url)).toEqual([`/articles/${encodeURIComponent(story.slug)}`]);
  expect((await find({ organisation: "kitab-ghar", place: "janakpuri", person: "meera-verma" })).body.data).toHaveLength(1);
  expect((await app().get(landing)).body.data.stories.map((row: { id: number }) => row.id)).toEqual([story.id]);

  const base = `${subjects}/${source.id}/merge`;
  const preview = await app().get(`${base}/${target.id}`).set(boss.bearer);
  expect(preview.body.data).toMatchObject({ stories: 1, shared: 1, children: 0, previousMerges: 0 });
  const merge = await app().post(base).set(boss.bearer).send({ targetId: target.id, expectedVersion: source.version, targetVersion: target.version });
  expect(merge.status).toBe(200);
  expect((await app().get(landing)).status).toBe(308);
  expect((await app().get(landing)).headers.location).toBe("/subjects/people/meera-v");
  expect((await find({ type: "person", q: "Meera Verma" })).body.data[0].url).toBe("/subjects/people/meera-v");
  const undone = await app().post(`${subjects}/merges/${merge.body.data.id}/undo`).set(boss.bearer).send({ expectedVersion: 2 });
  expect(undone.status).toBe(200);
  expect((await app().get(landing)).status).toBe(200);

  const renamed = await app().put(`${subjects}/${source.id}`).set(boss.bearer).send({
    ...draftSubject("PERSON", "मीरा वर्मा", "meera", ["Meera Verma"]), expectedVersion: 3,
  });
  expect(renamed.status).toBe(200);
  expect((await app().get(landing)).headers.location).toBe("/subjects/people/meera");
  const snapshot = (await app().get(`/api/admin/articles/${story.id}`).set(boss.bearer)).body.data;
  expect((await app().put(`/api/articles/${story.id}/draft`).set(boss.bearer).send({
    subjectIds: [org.id], expectedVersion: snapshot.version,
  })).status).toBe(200);
  expect((await app().get("/api/subjects/PERSON/meera")).status).toBe(200);
  expect((await app().post(`/api/articles/${story.id}/withdraw`).set(boss.bearer).send({ reason: "खबर वापस ली" })).status).toBe(200);
  expect((await app().get("/api/subjects/PERSON/meera")).status).toBe(404);
});

it("keeps listing requests in the inbox and enforces settings, submission and story permissions", async () => {
  const [settings, unrelated, boss] = await Promise.all([signedIn(), signedIn(), admin()]);
  await prisma.roleGrant.createMany({ data: [
    { userId: settings.user.id, permission: "settings.manage" },
    { userId: unrelated.user.id, permission: "draft.create" },
  ] });
  const misses = [
    app().get(staffList), app().put(staffListing).send(listingInput(clock.now())),
    app().post(`${staffListing}/state/REVIEW`).send({ expectedVersion: 1 }),
    app().get(`${staffListing}/requests`), app().get(subjects), app().post(subjects).send(draftSubject("PERSON", "नाम", "naam")),
    app().put(`${subjects}/1`), app().get(`${subjects}/1/merge/2`),
    app().post(`${subjects}/1/merge`), app().post(`${subjects}/merges/1/undo`),
  ];
  for (const call of misses) expect((await call.set(unrelated.bearer)).status).toBe(403);
  expect((await app().get(`${subjects}/options`).set(unrelated.bearer)).status).toBe(200);
  expect((await app().get(`${subjects}/options`).set((await signedIn()).bearer)).status).toBe(403);
  expect((await app().put(staffListing).set(settings.bearer).send(listingInput(clock.now()))).status).toBe(200);
  expect((await app().get(`${staffListing}/requests`).set(settings.bearer)).status).toBe(403);
  const request = await app().post("/api/submissions").field({
    kind: "LISTING", name: "नमूना नाम", phone: "9000000000", listingReference: listingSlug,
    title: "निर्देशिका में बदलाव", body: "मोहल्ले का नाम ठीक करें।", consent: "true", contactPermission: "true",
    startedAt: String(+clock.now() - 8000),
  });
  expect(request.status, JSON.stringify(request.body)).toBe(201);
  const requests = await app().get(`${staffListing}/requests`).set(boss.bearer);
  expect(requests.body.data).toHaveLength(1);
  expect(JSON.stringify(requests.body)).not.toContain("9000000000");
  expect(JSON.stringify(requests.body)).not.toContain("मोहल्ले का नाम ठीक करें");
});

it("preserves hand-entered affiliations, blocks parent cycles and keeps evidence out of public views and exports", async () => {
  const boss = await admin();
  const analyst = await signedIn();
  await prisma.roleGrant.create({ data: { userId: analyst.user.id, permission: "analytics.aggregate.read" } });
  const organisation = await prisma.subject.create({ data: { kind: "ORGANISATION", name: "किताब केंद्र", slug: "book-centre" } });
  const parentInput = draftSubject("PERSON", "माया", "maya");
  const parent = (await app().post(subjects).set(boss.bearer).send(parentInput)).body.data;
  const child = (await app().post(subjects).set(boss.bearer).send({
    ...draftSubject("PERSON", "रिया", "riya", ["Reeya"]), parentId: parent.id, nameEn: "Riya",
    descriptionEn: "Library volunteer",
    affiliations: [{ organisationId: organisation.id, role: "स्वयंसेवक", startsOn: "2025-10-01", endsOn: null, evidence: "निजी पत्र की प्रति" }],
  })).body.data;
  expect(child.id).toBeTypeOf("number");
  const cycle = await app().put(`${subjects}/${parent.id}`).set(boss.bearer).send({
    ...parentInput, expectedVersion: parent.version, parentId: child.id,
  });
  expect(cycle.body.error?.code).toBe("VALIDATION");
  expect(await prisma.subjectAffiliation.count({ where: { personId: child.id } })).toBe(1);
  await prisma.article.create({
    data: { slug: "library", title: "नई किताबें", isPublished: true, subjects: { connect: { id: child.id } } },
  });
  const publicView = await app().get("/api/subjects/PERSON/riya");
  expect(publicView.body.data).toMatchObject({ name: "रिया", nameEn: "Riya", descriptionEn: "Library volunteer" });
  expect(JSON.stringify(publicView.body)).not.toContain("निजी पत्र");
  expect((await app().get("/api/search").query({ q: "Reeya", type: "person" })).body.data[0].url).toBe("/subjects/people/riya");

  const adminList = await app().get(subjects).query({ kind: "PERSON", q: "रिया" }).set(boss.bearer);
  expect(adminList.body.data[0].affiliations[0].evidence).toBe("निजी पत्र की प्रति");
  const exported = await app().get(`${subjects}/export`).query({ kind: "PERSON" }).set(analyst.bearer);
  expect(exported.status).toBe(200);
  expect(exported.text).toContain('"रिया"');
  expect(exported.text).not.toContain("माया");
  expect(exported.text).not.toContain("निजी पत्र");
});
