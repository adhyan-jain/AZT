import { z } from "zod";

export const directoryUpload = z.object({
  folder: z.literal("directory", { error: "यहाँ केवल निर्देशिका की PDF अपलोड होती है" }),
  bytes: z.instanceof(Buffer, { error: "PDF फ़ाइल चुनिए" })
    .refine((bytes) => bytes.subarray(0, 5).toString("latin1") === "%PDF-", "PDF फ़ाइल चुनिए"),
});
