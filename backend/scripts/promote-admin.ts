/**
 * Promote a user to ADMIN by email.
 *
 * Usage:
 *   npm run promote-admin -- someone@example.com
 *
 * An account whose email was never proven is refused unless the operator has
 * checked who holds it and adds --accept-unverified-email.
 */
import prisma from "../src/utils/prisma";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npm run promote-admin -- <email>");
    process.exit(1);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`No user found with email ${email}`);
    process.exit(1);
  }

  const accepted = process.argv.includes("--accept-unverified-email");
  if (!user.emailVerifiedAt && !accepted) {
    console.error(`${email} was never verified: anyone could have registered it. Check with the owner, then add --accept-unverified-email.`);
    process.exit(1);
  }
  if (!user.emailVerifiedAt) {
    await prisma.auditEvent.create({
      data: {
        actorType: "system",
        action: "user.role.set",
        resourceType: "User",
        resourceId: String(user.id),
        reason: "promote-admin --accept-unverified-email",
      },
    });
  }

  const updated = await prisma.user.update({
    where: { email },
    data: { role: "ADMIN" },
  });

  console.log(`Promoted ${updated.email} to ADMIN.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
