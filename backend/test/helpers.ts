import bcrypt from "bcrypt";
import * as OTPAuth from "otpauth";
import request from "supertest";
import { createApp } from "@/app";
import prisma from "@/utils/prisma";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { createSession } from "@/modules/auth/session";
import { clock } from "@/lib/clock";
import { encrypt } from "@/lib/crypto";

export const PASSWORD = "invented-password-1";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

export const app = () => request(createApp());

export { prisma };

// Every table except AuditEvent (append-only by design) and seeded reference
// data. Ids are not restarted, so old audit rows never match new records.
// DELETE, not TRUNCATE: on these tiny tables TRUNCATE took 500 ms a time.
export async function resetDb() {
  await prisma.$executeRawUnsafe(`DO $$ DECLARE t text; BEGIN
    SET LOCAL session_replication_role = replica;
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
      AND tablename NOT IN ('AuditEvent', '_prisma_migrations', 'SearchAlias')
    LOOP EXECUTE format('DELETE FROM %I', t); END LOOP;
  END $$`);
}

let counter = 0;

export async function makeUser(
  options: { role?: Role; status?: UserStatus; email?: string; mfa?: boolean; unverified?: boolean } = {},
) {
  const user = await prisma.user.create({
    data: {
      email: options.email ?? `user${++counter}@example.invalid`,
      passwordHash,
      role: options.role ?? "VIEWER",
      status: options.status ?? "ACTIVE",
      emailVerifiedAt: options.unverified ? null : new Date(),
    },
  });
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  if (options.mfa) {
    await prisma.totpCredential.create({
      data: { userId: user.id, secretEnc: encrypt(secret), confirmedAt: new Date() },
    });
  }
  return { ...user, secret };
}

/** A session that has already passed the second factor. */
export async function signedIn(options: Parameters<typeof makeUser>[0] = {}) {
  const user = await makeUser({ mfa: true, ...options });
  const { token, session } = await createSession(prisma, user.id);
  await prisma.session.update({ where: { id: session.id }, data: { mfaVerifiedAt: clock.now(), recentAuthAt: clock.now() } });
  return { user, token, sessionId: session.id, bearer: { Authorization: `Bearer ${token}` } };
}

export const admin = () => signedIn({ role: "ADMIN" });

export const totpCode = (secret: string, at = Date.now()) =>
  new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: at });
