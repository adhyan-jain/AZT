import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "@/app";
import { inventory } from "@/lib/route-inventory";
import { admin, prisma, resetDb, signedIn } from "./helpers";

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

it("classifies distribution readers and token management separately", () => {
  const routes = inventory.filter(({ path }) => /^\/api\/(v1\/|admin\/feed-tokens)/.test(path));
  expect(routes).toEqual([
    { method: "get", path: "/api/v1/feed", access: "feed-token", permissions: ["feed.read"] },
    { method: "get", path: "/api/v1/changes", access: "feed-token", permissions: ["feed.read"] },
    { method: "get", path: "/api/admin/feed-tokens", access: "staff", permissions: ["feed.manage"] },
    { method: "post", path: "/api/admin/feed-tokens", access: "staff", permissions: ["feed.manage"] },
    { method: "delete", path: "/api/admin/feed-tokens/:id", access: "staff", permissions: ["feed.manage"] },
  ]);
});
