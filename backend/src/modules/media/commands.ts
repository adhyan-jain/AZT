import { createHash } from "node:crypto";
import { authorizeStaff } from "@/lib/authorise";
import { CommandContext, runCommand } from "@/lib/command";
import type { SessionInfo } from "@/modules/auth/session";
import { deleteImage, imageUrl, newImageName, putImage, toWebp } from "./store";
import { imageInput } from "./schemas";

export async function storeImage(session: SessionInfo, body: unknown, ctx: CommandContext) {
  const webp = await toWebp(imageInput.parse(body));
  const hash = createHash("sha256").update(webp).digest("hex");
  const action = "media.upload";
  let name: string | undefined;
  try {
    return await runCommand({
      name: action, actorId: session.user.id, input: { hash }, ctx, timeout: 120_000,
      authorize: (tx) => authorizeStaff(tx, session, "media.upload"),
    }, async () => {
      name = newImageName();
      await putImage(name, webp);
      const url = imageUrl(name);
      return { result: { url, data: { url } }, audit: { action, resourceType: "Media", resourceId: name } };
    });
  } catch (error) {
    if (name) await deleteImage(name).catch(() => undefined);
    throw error;
  }
}
