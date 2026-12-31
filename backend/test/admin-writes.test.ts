import sharp from "sharp";
import { beforeEach, expect, it } from "vitest";
import { app, prisma, resetDb, signedIn } from "./helpers";

beforeEach(resetDb);

it.each(["regions", "communities", "categories", "directory"] as const)(
  "audits settings writes to %s with their outbox entries",
  async (resource) => {
    const editor = await signedIn();
    await prisma.roleGrant.create({ data: { userId: editor.user.id, permission: "settings.manage" } });
    const url = `/api/${resource}`;
    const body = resource === "directory" ? { title: "निर्देशिका", pdfUrl: "https://example.invalid/file.pdf" } : { name: "नाम" };
    const create = await app().post(url).set(editor.bearer).send(body);
    expect(create.status).toBe(201);
    const item = create.body.data;
    const updated = await app().put(`${url}/${item.id}`).set(editor.bearer)
      .send(resource === "directory" ? { title: "नया नाम" } : { name: "नया नाम" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.slug).toBe(item.slug);
    expect((await app().delete(`${url}/${item.id}`).set(editor.bearer)).body).toEqual({ ok: true });
    const kind = { regions: "region", communities: "community", categories: "category", directory: "directory" }[resource];
    const actions = ["create", "update", "delete"].map((action) => `${kind}.${action}`);
    expect((await prisma.auditEvent.findMany({
      where: { actorId: editor.user.id, resourceId: String(item.id) }, orderBy: { id: "asc" },
    })).map((event) => event.action)).toEqual(actions);
    expect(await prisma.outboxEvent.count({ where: { type: { in: actions }, aggregateId: String(item.id) } })).toBe(3);
  },
);

it("grants image and directory upload independently and writes audit and outbox entries", async () => {
  const [editor, uploader] = await Promise.all([signedIn(), signedIn()]);
  await prisma.roleGrant.createMany({ data: [
    { userId: editor.user.id, permission: "settings.manage" },
    { userId: uploader.user.id, permission: "media.upload" },
  ] });
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#000" } }).png().toBuffer();
  const image = (bearer: Record<string, string>) => app().post("/api/upload/image").set(bearer).attach("file", png, "image.png");
  const pdf = (bearer: Record<string, string>) => app().post("/api/upload/pdf?folder=directory").set(bearer)
    .attach("file", Buffer.from("%PDF-1.4\n"), "directory.pdf");
  expect((await image(editor.bearer)).status).toBe(403);
  expect((await pdf(uploader.bearer)).status).toBe(403);
  const picture = await image(uploader.bearer);
  expect(picture.status).toBe(201);
  expect(picture.body).toEqual({ url: expect.stringMatching(/^\/api\/media\//), data: { url: picture.body.url } });
  const directory = await pdf(editor.bearer);
  expect(directory.status).toBe(201);
  expect(directory.body).toEqual({ url: expect.stringContaining("/Directory/") });
  for (const [actorId, action] of [[editor.user.id, "directory.pdf.upload"], [uploader.user.id, "media.upload"]] as const) {
    const event = await prisma.auditEvent.findFirstOrThrow({ where: { actorId, action } });
    expect(await prisma.outboxEvent.count({ where: { type: action, aggregateId: event.resourceId! } })).toBe(1);
  }
});
