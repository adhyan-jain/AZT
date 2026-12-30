/**
 * Create (or reset) a dummy ADMIN account for local testing.
 * Not for production use — remove or rotate the password before shipping.
 *
 * Usage:
 *   npm run seed-dummy-admin
 *   npm run seed-dummy-admin -- someone@example.com somePassword123
 */
import bcrypt from "bcrypt";
import prisma from "../src/utils/prisma";
import { assertLocalEnv } from "../src/lib/envGuard";

const SALT_ROUNDS = 10;

async function main() {
  assertLocalEnv(); // refuses production and non-local hosts

  const email = process.argv[2] || "admin@test.com";
  const password = process.argv[3] || "admin123";

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, role: "ADMIN", emailVerifiedAt: new Date() },
    create: { email, name: "Test Admin", passwordHash, role: "ADMIN", emailVerifiedAt: new Date() },
  });

  console.log(`Dummy admin ready: ${user.email} / ${password}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
