import { createHash, randomBytes } from "node:crypto";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { CommandContext, runCommand } from "@/lib/command";
import { s3Bucket as Bucket, s3Client, uploadBufferToS3 } from "@/lib/s3";
import type { SessionInfo } from "@/modules/auth/session";
import { directoryUpload } from "./schemas";

export async function uploadDirectoryPdf(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const { bytes } = directoryUpload.parse(body);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const action = "directory.pdf.upload";
  let key: string | undefined;
  try {
    return await runCommand({
      name: action, actorId: session.user.id, input: { hash }, ctx, timeout: 120_000,
      authorize: (tx) => authorizeStaff(tx, session, "settings.manage"),
    }, async () => {
      key = `Directory/${clock.now().getTime()}-${randomBytes(4).toString("hex")}.pdf`;
      const url = await uploadBufferToS3(bytes, key, "application/pdf");
      return { result: { url }, audit: { action, resourceType: "DirectoryPdf", resourceId: key } };
    });
  } catch (error) {
    if (key) await s3Client.send(new DeleteObjectCommand({ Bucket, Key: key })).catch(() => undefined);
    throw error;
  }
}
