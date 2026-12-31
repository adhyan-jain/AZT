import { z } from "zod";
import { MAX_IMAGE_BYTES } from "./store";

export const imageInput = z.instanceof(Buffer, { error: "तस्वीर चुनें" })
  .refine((bytes) => bytes.length <= MAX_IMAGE_BYTES, "तस्वीर 15 MB से छोटी होनी चाहिए");
