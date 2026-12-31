import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";
import { csrfToken } from "@/modules/auth/session";
import { GRANTABLE_ROLES, HUMAN_PERMISSIONS } from "@/policy";
import { admin, app, makeUser, PASSWORD, prisma, resetDb, signedIn, totpCode } from "./helpers";

const NOW = clock.now;
const reason = "समाचार कक्ष";
const grant = { roleKey: "analyst", scopeType: "GLOBAL", effect: "ALLOW", reason };
const invitation = { email: "invitee@example.invalid", roleKey: "analyst", scopeType: "GLOBAL", reason };
const missingId = 2_147_483_647;
type SignedIn = Awaited<ReturnType<typeof signedIn>>;

const me = (who: SignedIn) => app().get("/api/auth/me").set(who.bearer);
const roles = (who: SignedIn) => app().get("/api/users/roles").set(who.bearer);
const invite = (who: SignedIn, body: object = invitation) => app().post("/api/users/invitations").set(who.bearer).send(body);
const accept = (token: string, password = PASSWORD) => app().post("/api/auth/invitations/accept").send({ token, password });
const addGrant = (who: SignedIn, id: number, body: object = grant) =>
  app().post(`/api/users/${id}/grants`).set(who.bearer).send(body);
const directGrants = (who: SignedIn, ...permissions: string[]) => prisma.roleGrant.createMany({
  data: permissions.map((permission) => ({ userId: who.user.id, permission })),
});
const getInvite = (token: string) => app().get(`/api/auth/invitations/${token}`);

beforeEach(resetDb);
afterEach(() => { clock.now = NOW; });

describe("access and recent authentication", () => {
  it("computes permissions for readers, scoped staff, revoked grants and MFA pending", async () => {
    const boss = await admin();
    const member = await signedIn();
    const reader = (await me(member)).body.access;
    expect(reader).toEqual({ staff: false, permissions: ["content.read", "form.submit", "receipt.read.own", "preference.manage.own"] });
    expect((await me(boss)).body.access).toEqual({ staff: true, permissions: HUMAN_PERMISSIONS });

    const scoped = await prisma.roleGrant.create({
      data: { userId: member.user.id, scopeType: "REGION", scopeId: "1", roleKey: "publisher" },
    });
    expect((await me(member)).body.access.permissions).toContain("publication.publish");
    await prisma.roleGrant.createMany({ data: [
      { userId: member.user.id, permission: "publication.publish", effect: "DENY" },
      { userId: member.user.id, permission: "revision.view", effect: "DENY", scopeType: "REGION", scopeId: "1" },
      { userId: member.user.id, roleKey: "publisher", scopeType: "REGION", scopeId: "2", expiresAt: new Date(0) },
    ] });
    const access = (await me(member)).body.access;
    expect(access.staff).toBe(true);
    expect(access.permissions).toContain("approval.grant");
    expect(access.permissions).not.toContain("publication.publish");
    expect(access.permissions).not.toContain("revision.view");

    await prisma.session.update({ where: { id: member.sessionId }, data: { mfaVerifiedAt: null } });
    expect((await me(member)).body.access).toEqual({ staff: true, permissions: [] });
    await prisma.roleGrant.update({ where: { id: scoped.id }, data: { revokedAt: clock.now() } });
    await prisma.session.update({ where: { id: member.sessionId }, data: { mfaVerifiedAt: clock.now() } });
    expect((await me(member)).body.access).toEqual(reader);
  });

  it("requires recent authentication for sensitive writes and accepts either factor", async () => {
    const boss = await admin();
    const target = await signedIn();
    const stale = () => prisma.session.update({
      where: { id: boss.sessionId }, data: { recentAuthAt: new Date(clock.now().getTime() - 15 * 60_000) },
    });
    const reauth = (body: object) => app().post("/api/auth/reauth").set(boss.bearer).send(body);
    const first = await addGrant(boss, target.user.id);
    const firstInvite = await invite(boss);
    expect(first.status).toBe(201);
    expect(firstInvite.status).toBe(201);
    await stale();

    const mutations = [
      () => app().put("/api/users/role").set(boss.bearer).send({ email: target.user.email, role: "ADMIN" }),
      () => app().put("/api/users/status").set(boss.bearer).send({ email: target.user.email, status: "SUSPENDED" }),
      () => addGrant(boss, target.user.id),
      () => app().delete(`/api/users/grants/${first.body.data.id}`).set(boss.bearer).send({ reason }),
      () => invite(boss),
      () => app().delete(`/api/users/invitations/${firstInvite.body.data.id}`).set(boss.bearer),
      () => app().post(`/api/users/${target.user.id}/reset-mfa`).set(boss.bearer).send({ reason }),
      () => app().post(`/api/users/${target.user.id}/revoke-sessions`).set(boss.bearer).send({ reason }),
    ];
    for (const mutate of mutations) {
      const res = await mutate();
      expect(res.status).toBe(403);
      expect(res.body.error.details).toEqual({ requires: "reauth", methods: ["password", "code"] });
    }
    expect((await reauth({ password: "wrong" })).status).toBe(401);
    expect((await reauth({ password: PASSWORD })).body).toEqual({ ok: true });
    expect((await addGrant(boss, target.user.id)).status).toBe(201);
    await stale();
    const code = totpCode(boss.user.secret, clock.now().getTime());
    expect((await reauth({ code })).body).toEqual({ ok: true });
    expect((await reauth({ code })).status).toBe(401);
    const audit = await prisma.auditEvent.findMany({
      where: { actorId: boss.user.id, action: "auth.reauth" },
      orderBy: { id: "asc" },
    });
    expect(audit.map((row) => row.diff)).toEqual([{ method: "password" }, { method: "code" }]);
  });

  it("requires MFA after password reauthentication and preserves TOTP replay protection", async () => {
    const boss = await admin();
    await prisma.session.update({ where: { id: boss.sessionId }, data: { mfaVerifiedAt: null } });
    const send = (path: string, data: object) => app().post(`/api/auth/${path}`).set(boss.bearer).send(data);
    expect((await send("reauth", { password: PASSWORD })).status).toBe(200);
    expect((await roles(boss)).body.error.details).toEqual({ mfa: "verify" });
    const code = totpCode(boss.user.secret);
    expect((await send("mfa/verify", { code })).status).toBe(200);
    expect((await send("reauth", { code })).status).toBe(401);
    expect((await roles(boss)).status).toBe(200);
    await prisma.user.update({ where: { id: boss.user.id }, data: { passwordHash: null } });
    await prisma.session.update({ where: { id: boss.sessionId }, data: { recentAuthAt: new Date(0) } });
    expect((await invite(boss)).body.error.details.methods).toEqual(["code"]);
  });
});

describe("account management", () => {
  it("splits user, role and settings rights and hides sensitive fields", async () => {
    const [boss, userManager, roleManager, settings, reader] = await Promise.all([
      admin(), signedIn(), signedIn(), signedIn(), signedIn(),
    ]);
    await directGrants(userManager, "user.manage");
    await directGrants(roleManager, "role.manage", "analytics.aggregate.read");
    await directGrants(settings, "settings.manage");
    for (const [actor, usersStatus, rolesStatus, categoriesStatus] of [
      [boss, 200, 200, 201], [userManager, 200, 403, 403], [roleManager, 403, 200, 403],
      [settings, 403, 403, 201], [reader, 403, 403, 403],
    ] as const) {
      const users = await app().get("/api/users").set(actor.bearer);
      expect(users.status).toBe(usersStatus);
      if (usersStatus === 200) expect(users.body.data.find((row: { id: number }) => row.id === boss.user.id)).toEqual({
        id: boss.user.id, email: boss.user.email, name: null, role: "ADMIN", status: "ACTIVE",
        createdAt: boss.user.createdAt.toISOString(), emailVerified: true, mfaEnrolled: true, grants: [],
      });
      const res = await roles(actor);
      expect(res.status).toBe(rolesStatus);
      if (rolesStatus === 200) {
        expect(res.body.data.roles.map((row: { key: string }) => row.key).sort()).toEqual([...GRANTABLE_ROLES].sort());
      }
      expect((await app().post("/api/categories").set(actor.bearer).send({ name: `वर्ग ${actor.user.id}` })).status)
        .toBe(categoriesStatus);
    }
    expect((await addGrant(userManager, reader.user.id)).status).toBe(403);
    expect((await addGrant(roleManager, reader.user.id)).status).toBe(201);
    expect((await invite(roleManager)).status).toBe(403);
  });

  it("restricts delegated grants to held permissions and scope, including explicit denies", async () => {
    const [boss, manager, target] = await Promise.all([admin(), signedIn(), signedIn()]);
    await directGrants(manager, "user.manage", "role.manage");
    await prisma.roleGrant.create({
      data: { userId: manager.user.id, permission: "analytics.aggregate.read", scopeType: "REGION", scopeId: "1" },
    });
    expect((await addGrant(manager, target.user.id)).status).toBe(403);
    expect((await addGrant(manager, target.user.id, { ...grant, scopeType: "REGION", scopeId: "2" })).status).toBe(403);
    const scoped = { ...grant, scopeType: "REGION", scopeId: "1" };
    const created = await addGrant(manager, target.user.id, scoped);
    expect(created.status).toBe(201);
    expect((await addGrant(manager, manager.user.id, scoped)).status).toBe(403);
    expect((await invite(manager, { ...invitation, email: manager.user.email, scopeType: "REGION", scopeId: "1" })).status).toBe(403);
    expect((await addGrant(manager, boss.user.id, scoped)).status).toBe(403);
    expect((await addGrant(manager, target.user.id, { ...scoped, roleKey: "admin" })).status).toBe(400);
    expect((await invite(manager, { ...invitation, roleKey: "publisher" })).status).toBe(403);

    const deny = await addGrant(boss, manager.user.id, { ...scoped, effect: "DENY" });
    const remove = (id: number) => app().delete(`/api/users/grants/${id}`).set(manager.bearer).send({ reason });
    expect((await remove(deny.body.data.id)).status).toBe(403);
    expect((await addGrant(manager, target.user.id, scoped)).status).toBe(403);
    expect((await remove(created.body.data.id)).body).toEqual({ ok: true });
    expect((await remove(created.body.data.id)).status).toBe(404);
    const users = await app().get("/api/users").set(boss.bearer);
    expect(users.body.data.find((row: { id: number }) => row.id === target.user.id).grants).toEqual([]);
  });

  it("returns 404 for guessed records, revokes sessions and resets a different user's MFA", async () => {
    const [boss, target] = await Promise.all([admin(), signedIn()]);
    await prisma.recoveryCode.create({ data: { userId: target.user.id, codeHash: "invented-hash" } });
    expect((await addGrant(boss, missingId)).status).toBe(404);
    expect((await app().delete(`/api/users/grants/${missingId}`).set(boss.bearer).send({ reason })).status).toBe(404);
    expect((await app().delete(`/api/users/invitations/${missingId}`).set(boss.bearer)).status).toBe(404);
    expect((await app().get(`/api/users/${missingId}/access-history`).set(boss.bearer)).status).toBe(404);

    const reset = (id: number) => app().post(`/api/users/${id}/reset-mfa`).set(boss.bearer).send({ reason });
    expect((await reset(boss.user.id)).status).toBe(403);
    expect((await reset(target.user.id)).body).toEqual({ ok: true });
    expect((await me(target)).status).toBe(401);
    expect(await prisma.totpCredential.count({ where: { userId: target.user.id } })).toBe(0);
    expect(await prisma.recoveryCode.count({ where: { userId: target.user.id } })).toBe(0);

    const login = await app().post("/api/auth/login").send({ email: target.user.email, password: PASSWORD });
    const revoke = await app().post(`/api/users/${target.user.id}/revoke-sessions`).set(boss.bearer).send({ reason });
    expect(revoke.body).toEqual({ ok: true });
    expect((await app().get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`)).status).toBe(401);
    const history = await app().get(`/api/users/${target.user.id}/access-history`).set(boss.bearer);
    expect(history.body).toEqual({
      data: ["user.sessions.revoke", "user.mfa.reset"].map((action) => ({
        id: expect.any(Number), occurredAt: expect.any(String), actorEmail: boss.user.email, action, reason,
        diff: { sessionsRevoked: 1 },
      })),
      nextCursor: null,
    });
  });

  it("paginates access history newest first, keeping the cursor scoped to the user", async () => {
    const boss = await admin();
    const [target, other] = await Promise.all([makeUser(), makeUser()]);
    const occurredAt = clock.now();
    await prisma.auditEvent.createMany({ data: Array.from({ length: 51 }, (_, n) => ({
      actorType: "user", actorId: boss.user.id, resourceType: "User", resourceId: String(target.id),
      occurredAt, action: "user.grant.add", diff: { n },
    })) });
    const history = (id: number, cursor?: string) => app().get(`/api/users/${id}/access-history`).set(boss.bearer)
      .query(cursor ? { cursor } : {});
    const first = (await history(target.id)).body;
    expect(first.data).toHaveLength(50);
    expect(first.data[0].diff.n).toBe(50);
    const next = (await history(target.id, first.nextCursor)).body;
    expect(next.data).toHaveLength(1);
    expect(next.data[0].diff.n).toBe(0);
    expect(next.nextCursor).toBeNull();
    expect((await history(other.id, first.nextCursor)).status).toBe(404);
  });

  it("keeps one active admin when two admins try to remove one another", async () => {
    const [a, b] = await Promise.all([admin(), admin()]);
    const result = await Promise.all([
      app().put("/api/users/role").set(a.bearer).send({ email: b.user.email, role: "VIEWER" }),
      app().put("/api/users/status").set(b.bearer).send({ email: a.user.email, status: "SUSPENDED" }),
    ]);
    expect(result.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })).toBe(1);
  });
});

describe("invitations", () => {
  it("returns the token once, revokes the previous link and grants a new unverified account", async () => {
    const boss = await admin();
    const old = (await invite(boss)).body.data;
    const create = () => invite(boss, { ...invitation, email: invitation.email.toUpperCase() }).set("Idempotency-Key", "invite-once");
    const res = await create();
    expect(res.status).toBe(201);
    const { id, token, expiresAt } = res.body.data;
    expect((await getInvite(old.token)).status).toBe(404);
    expect((await getInvite("unknown")).status).toBe(404);
    expect((await getInvite(token)).body).toEqual({ data: {
      email: invitation.email, roleLabelHi: "विश्लेषक", expiresAt, hasAccount: false,
    } });
    expect((await create()).status).toBe(409);
    const saved = await prisma.invitation.findUniqueOrThrow({ where: { id } });
    expect(saved.tokenHash).toBe(sha256(token));
    expect(saved.expiresAt.getTime() - saved.createdAt.getTime()).toBe(7 * 24 * 60 * 60_000);
    const audit = await prisma.auditEvent.findMany({ where: { actorId: boss.user.id } });
    const keys = await prisma.idempotencyKey.findMany({ where: { actorId: boss.user.id } });
    expect(JSON.stringify([audit, keys])).not.toContain(token);
    expect((await accept(token, "too-short")).status).toBe(400);

    const accepted = await accept(token);
    expect(accepted.status).toBe(200);
    expect(accepted.body.user).toMatchObject({ email: invitation.email, role: "VIEWER" });
    expect(accepted.body.mfa).toEqual({ enrolled: false, required: true, verified: false });
    expect(accepted.headers["set-cookie"][0]).toContain("azt_session=");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: invitation.email }, include: { grants: true } });
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.status).toBe("ACTIVE");
    expect(user.grants).toMatchObject([{ roleKey: "analyst", reason, grantedById: boss.user.id }]);
    expect((await accept(token)).status).toBe(404);
    expect((await getInvite(token)).status).toBe(404);
    const listed = await app().get("/api/users/invitations").set(boss.bearer);
    expect(listed.body.data.map((row: { id: number; status: string }) => [row.id, row.status]))
      .toEqual([[id, "ACCEPTED"], [old.id, "REVOKED"]]);
    expect(JSON.stringify(listed.body)).not.toContain(token);
  });

  it("rejects expired and explicitly revoked links and rechecks inviter authority", async () => {
    const [boss, manager] = await Promise.all([admin(), signedIn()]);
    await directGrants(manager, "user.manage", "role.manage", "analytics.aggregate.read");
    const expired = (await invite(boss)).body.data;
    const revoked = (await invite(boss, { ...invitation, email: "revoked@example.invalid" })).body.data;
    const delegated = (await invite(manager, { ...invitation, email: "delegated@example.invalid" })).body.data;
    await prisma.invitation.update({ where: { id: expired.id }, data: { expiresAt: clock.now() } });
    expect((await app().delete(`/api/users/invitations/${revoked.id}`).set(boss.bearer)).body).toEqual({ ok: true });
    await prisma.roleGrant.updateMany({
      where: { userId: manager.user.id, permission: "role.manage" }, data: { revokedAt: clock.now() },
    });
    for (const link of [expired, revoked]) {
      expect((await getInvite(link.token)).status).toBe(404);
      expect((await accept(link.token)).status).toBe(404);
    }
    expect((await accept(delegated.token)).status).toBe(404);
    expect(await prisma.roleGrant.count({ where: { roleKey: "analyst" } })).toBe(0);
  });

  it("does not treat _ or % in an invited email as a wildcard", async () => {
    const [boss, other] = await Promise.all([admin(), makeUser({ email: "axb@example.invalid" })]);
    const { token } = (await invite(boss, { ...invitation, email: "a_b@example.invalid" })).body.data;
    expect((await getInvite(token)).body.data.hasAccount).toBe(false);
    const accepted = await accept(token);
    expect(accepted.body.user.email).toBe("a_b@example.invalid");
    expect(await prisma.roleGrant.count({ where: { userId: other.id } })).toBe(0);
  });

  it("checks an existing password, refuses suspended or deactivated accounts and handles a Google-only session", async () => {
    const [boss, target, google, stranger] = await Promise.all([admin(), signedIn(), signedIn(), signedIn()]);
    const targetInvite = (await invite(boss, { ...invitation, email: target.user.email })).body.data;
    expect((await getInvite(targetInvite.token)).body.data.hasAccount).toBe(true);
    const wrong = await accept(targetInvite.token, "wrong");
    const login = await app().post("/api/auth/login").send({ email: target.user.email, password: "wrong" });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(login.body);
    for (const status of ["SUSPENDED", "DEACTIVATED"] as const) {
      await prisma.user.update({ where: { id: target.user.id }, data: { status } });
      expect((await accept(targetInvite.token)).status).toBe(403);
    }
    await prisma.user.update({ where: { id: target.user.id }, data: { status: "ACTIVE" } });
    const accepted = await accept(targetInvite.token);
    expect(accepted.status).toBe(200);
    expect(accepted.body.token).not.toBe(target.token);
    await prisma.user.update({ where: { id: google.user.id }, data: { googleId: "invented-google-sub", passwordHash: null } });
    const { token } = (await invite(boss, { ...invitation, email: google.user.email })).body.data;
    const googleAccept = () => app().post("/api/auth/invitations/accept").send({ token });
    expect((await googleAccept()).status).toBe(401);
    expect((await googleAccept().set(stranger.bearer)).status).toBe(401);
    expect((await googleAccept().set("Cookie", `azt_session=${google.token}`)).status).toBe(403);
    const success = await googleAccept().set("Cookie", `azt_session=${google.token}`).set("X-CSRF-Token", csrfToken(google.token));
    expect(success.status).toBe(200);
    expect(success.body.user.id).toBe(google.user.id);
    expect(success.body.token).not.toBe(google.token);
  });

  it("creates one account, grant and session when two requests accept the same link", async () => {
    const boss = await admin();
    const { token } = (await invite(boss)).body.data;
    const attempts = await Promise.all([accept(token), accept(token)]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 404]);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: invitation.email } });
    expect(await prisma.roleGrant.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });
});
