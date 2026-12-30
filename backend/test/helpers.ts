import bcrypt from "bcrypt";
import * as OTPAuth from "otpauth";
import request from "supertest";
import { createApp } from "@/app";
import prisma from "@/utils/prisma";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { createSession } from "@/modules/auth/session";
import { encrypt } from "@/lib/crypto";

export const PASSWORD = "invented-password-1";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

export const app = () => request(createApp());

export { prisma };

// Everything except AuditEvent, which refuses TRUNCATE by design. Ids are not
// restarted, so old audit rows never match new records.
export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE "User", "Article", "Edition", "Region", "Community", "Category",
    "DirectoryRelease", "Invitation", "OutboxEvent", "Job", "IdempotencyKey" CASCADE`);
}

let counter = 0;

export async function makeUser(
  options: { role?: Role; status?: UserStatus; email?: string; mfa?: boolean } = {},
) {
  const user = await prisma.user.create({
    data: {
      email: options.email ?? `user${++counter}@example.invalid`,
      passwordHash,
      role: options.role ?? "VIEWER",
      status: options.status ?? "ACTIVE",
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
  await prisma.session.update({ where: { id: session.id }, data: { mfaVerifiedAt: new Date() } });
  return { user, token, sessionId: session.id, bearer: { Authorization: `Bearer ${token}` } };
}

export const admin = () => signedIn({ role: "ADMIN" });

export const totpCode = (secret: string, at = Date.now()) =>
  new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: at });
