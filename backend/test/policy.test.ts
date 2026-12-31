import { loadSession } from "@/modules/auth/session";
import { beforeEach, describe, expect, it } from "vitest";
import { USER_TRANSITIONS } from "@/lib/machines/user";
import { UserStatus } from "@/generated/prisma/client";
import { setUserRole, setUserStatus } from "@/modules/users/commands";
import {
  Actor, allowedActions, ALL_PERMISSIONS, assertAnotherActiveAdmin, can, Grant, lockAdminSet,
  Permission, permissionCatalog, Resource, RoleKey, UserActor,
} from "@/policy";
import { admin, app, makeUser, prisma, resetDb, signedIn } from "./helpers";

const grant = (extra: Partial<Grant>): Grant => ({
  roleKey: null, permission: null, scopeType: "GLOBAL", scopeId: null,
  effect: "ALLOW", expiresAt: null, revokedAt: null, ...extra,
});
const user = (extra: Partial<UserActor> = {}): UserActor => ({
  type: "user", id: 7, role: "VIEWER", status: "ACTIVE", grants: [], mfaPending: false, ...extra,
});
const holding = (roleKey: RoleKey) => user({ grants: [grant({ roleKey })] });

const mine: Resource = { ownerId: 7, assigneeIds: [7], state: "DRAFT" };
const theirs: Resource = { ownerId: 8, assigneeIds: [8], state: "DRAFT" };

// [principal, actor, a permitted case, a denied case]
const PRESETS: [string, Actor, [Permission, Resource?], [Permission, Resource?]][] = [
  ["public", { type: "anonymous" }, ["content.read"], ["preference.manage.own", mine]],
  ["viewer", user(), ["preference.manage.own", mine], ["draft.create", mine]],
  ["contributor", holding("contributor"), ["draft.edit", mine], ["draft.edit", { ...mine, state: "PUBLISHED" }]],
  ["reviewer", holding("reviewer"), ["revision.annotate", mine], ["draft.edit", mine]],
  ["desk_editor", holding("desk_editor"), ["article.verify", mine], ["publication.publish", mine]],
  ["events_editor", holding("events_editor"), ["event.manage"], ["publication.publish"]],
  ["site_editor", holding("site_editor"), ["site.manage"], ["publication.publish"]],
  ["intake_editor", holding("intake_editor"), ["submission.manage"], ["lead.manage"]],
  ["production_operator", holding("production_operator"), ["proof.work", mine], ["publication.publish", mine]],
  ["publisher", holding("publisher"), ["publication.publish"], ["user.manage"]],
  ["sales", holding("sales"), ["lead.manage", mine], ["revision.view", mine]],
  ["analyst", holding("analyst"), ["analytics.aggregate.read"], ["sales.report.read", mine]],
  ["admin", user({ role: "ADMIN" }), ["role.manage"], ["not.a.permission" as Permission]],
  ["website_job", { type: "job", permissions: ["ocr.run", "publication.publish"] }, ["ocr.run"], ["publication.publish"]],
];

describe("presets", () => {
  it.each(PRESETS)("%s", (_name, actor, yes, no) => {
    expect(can(actor, ...yes).allowed, `permitted ${yes[0]}`).toBe(true);
    const denied = can(actor, ...no);
    expect(denied.allowed, `denied ${no[0]}`).toBe(false);
    expect(denied.reason).toBeTruthy();
    expect(denied.reasonHi).toMatch(/[\u0900-\u097F]/);
  });

  it("assigned and own rights do not reach other people's work", () => {
    expect(can(holding("contributor"), "draft.edit", theirs).allowed).toBe(false);
    expect(can(holding("desk_editor"), "draft.edit", theirs).allowed).toBe(false);
    expect(can(holding("reviewer"), "revision.view", theirs).allowed).toBe(false);
  });

  it("lets site editors upload media and keeps users and private submissions out of scope", () => {
    const actor = holding("site_editor");
    expect(can(actor, "media.upload").allowed).toBe(true);
    for (const permission of ["user.manage", "role.manage", "submission.manage", "lead.manage"] as const) {
      expect(can(actor, permission).allowed).toBe(false);
    }
  });

  it("covers every principal in the brief and every permission for admin", () => {
    expect(permissionCatalog().roles.map((r) => r.key).sort()).toEqual(
      [...PRESETS.map((p) => p[0])].sort(),
    );
    const actions = allowedActions(user({ role: "ADMIN" }));
    expect(actions.map((a) => a.action)).toEqual(ALL_PERMISSIONS);
    expect(actions.every((a) => a.allowed && a.reason)).toBe(true);
  });
});

describe("grants", () => {
  it("ignores revoked and expired grants", () => {
    for (const gone of [{ revokedAt: new Date() }, { expiresAt: new Date(0) }]) {
      const actor = user({ grants: [grant({ roleKey: "publisher", ...gone })] });
      expect(can(actor, "publication.publish").allowed).toBe(false);
    }
  });

  it("keeps each scope with its own grant", () => {
    const actor = user({
      grants: [
        grant({ roleKey: "publisher", scopeType: "CHANNEL", scopeId: "web" }),
        grant({ roleKey: "analyst" }),
      ],
    });
    expect(can(actor, "publication.publish", { channelId: "web" }).allowed).toBe(true);
    expect(can(actor, "publication.publish", { channelId: "print" }).allowed).toBe(false);
    expect(can(actor, "publication.publish").allowed).toBe(false);
  });

  it("explicit deny wins for delegated roles but not for admin", () => {
    const grants = [
      grant({ roleKey: "publisher" }),
      grant({ permission: "publication.withdraw", effect: "DENY" }),
    ];
    expect(can(user({ grants }), "publication.withdraw").allowed).toBe(false);
    expect(can(user({ grants }), "publication.publish").allowed).toBe(true);
    expect(can(user({ grants, role: "ADMIN" }), "publication.withdraw").allowed).toBe(true);
  });

  it("a suspended user or a pending second factor gets reader rights only", () => {
    for (const extra of [{ status: "SUSPENDED" as const }, { mfaPending: true }]) {
      const actor = user({ role: "ADMIN", ...extra });
      expect(can(actor, "content.read").allowed).toBe(true);
      expect(can(actor, "publication.publish").allowed).toBe(false);
    }
  });

  it("cannot mint admin or job rights from a grant row", () => {
    expect(can(holding("admin"), "role.manage").allowed).toBe(false);
    expect(can(holding("website_job"), "ocr.run").allowed).toBe(false);
  });
});

describe("through the API", () => {
  beforeEach(resetDb);

  it("a revoked grant disappears from allowed actions on the next request", async () => {
    const staff = await signedIn();
    const row = await prisma.roleGrant.create({ data: { userId: staff.user.id, roleKey: "analyst" } });
    const allowed = async () =>
      (await app().get("/api/auth/permissions").set(staff.bearer)).body.data.allowedActions.find(
        (a: any) => a.action === "analytics.aggregate.read",
      ).allowed;
    expect(await allowed()).toBe(true);
    await prisma.roleGrant.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    expect(await allowed()).toBe(false);
  });

  it("a delegated user manager cannot touch admins or mint them", async () => {
    const boss = await admin();
    const manager = await signedIn();
    const reader = await makeUser();
    await prisma.roleGrant.createMany({
      data: ["user.manage", "role.manage"].map((permission) => ({ userId: manager.user.id, permission })),
    });
    const actor = (await loadSession(manager.token))!;
    const ctx = { correlationId: "t" };
    await expect(setUserRole(actor, { email: reader.email, role: "ADMIN" }, ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setUserStatus(actor, { email: boss.user.email, status: "SUSPENDED" }, ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("user lifecycle", () => {
  beforeEach(resetDb);
  const statuses = Object.keys(UserStatus) as UserStatus[];
  const edges = statuses.flatMap((from) => statuses.map((to) => [from, to] as const));
  const illegal = edges.filter(([from, to]) => !USER_TRANSITIONS[from].includes(to));

  const setStatus = (auth: { Authorization: string }, email: string, status: string) =>
    app().put("/api/users/status").set(auth).send({ email, status });

  it.each(illegal)("rejects %s -> %s", async (from, to) => {
    const boss = await admin();
    const target = await makeUser({ status: from });
    const res = await setStatus(boss.bearer, target.email, to);
    expect(res.body.error.code).toBe("ILLEGAL_TRANSITION");
  });

  it("suspension revokes sessions and restoring needs a fresh login", async () => {
    const boss = await admin();
    const target = await signedIn();
    expect((await setStatus(boss.bearer, target.user.email, "SUSPENDED")).status).toBe(200);
    expect((await setStatus(boss.bearer, target.user.email, "ACTIVE")).status).toBe(200);
    expect((await app().get("/api/auth/me").set(target.bearer)).status).toBe(401);
    expect(await prisma.auditEvent.count({ where: { action: "user.status.set", actorId: boss.user.id } })).toBe(2);
  });

  it("changes a role, but not your own admin access", async () => {
    const boss = await admin();
    const reader = await makeUser();
    const setRole = (email: string, role: string) => app().put("/api/users/role").set(boss.bearer).send({ email, role });
    expect((await setRole(reader.email, "ADMIN")).body.data.role).toBe("ADMIN");
    expect((await setRole(boss.user.email, "VIEWER")).body.error.code).toBe("BLOCKED");
    expect((await setStatus(boss.bearer, boss.user.email, "DEACTIVATED")).body.error.code).toBe("BLOCKED");
    expect((await setRole("nobody@example.invalid", "ADMIN")).status).toBe(404);
  });
});

describe("last active admin under concurrency", () => {
  beforeEach(resetDb);
  const activeAdmins = () => prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });

  it("two admins removing each other leave one", async () => {
    for (let round = 0; round < 5; round++) {
      await resetDb();
      const [a, b] = [await admin(), await admin()];
      const actorA = (await loadSession(a.token))!;
      const actorB = (await loadSession(b.token))!;
      const ctx = { correlationId: "race" };
      const results = await Promise.allSettled([
        setUserRole(actorA, { email: b.user.email, role: "VIEWER" }, ctx),
        setUserStatus(actorB, { email: a.user.email, status: "SUSPENDED" }, ctx),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await activeAdmins()).toBe(1);
    }
  });

  // The guard itself, without the actor re-check that also protects the above.
  it("the lock and count block the second removal", async () => {
    const [a, b] = [await admin(), await admin()];
    const demote = (id: number) =>
      prisma.$transaction(async (tx) => {
        await lockAdminSet(tx);
        await assertAnotherActiveAdmin(tx, id);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await tx.user.update({ where: { id }, data: { role: "VIEWER" } });
      });
    const results = await Promise.allSettled([demote(a.user.id), demote(b.user.id)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.code).toBe("BLOCKED");
    expect(await activeAdmins()).toBe(1);
  });
});
