import { z } from "zod";
import { MAX_IMAGE_BYTES } from "./store";

export const imageInput = z.instanceof(Buffer, { error: "तस्वीर चुनें" })
  .refine((bytes) => bytes.length <= MAX_IMAGE_BYTES, "तस्वीर 15 MB से छोटी होनी चाहिए");

export const mediaEditInput = z.strictObject({
  expectedVersion: z.number().int().positive(),
  alt: z.string().trim().max(500), caption: z.string().trim().max(1000), credit: z.string().trim().max(300),
  rights: z.string().trim().max(2000), rightsExpiresAt: z.iso.datetime({ offset: true }).nullable(),
  focalX: z.number().min(0).max(1), focalY: z.number().min(0).max(1),
  tagIds: z.array(z.number().int().positive()).max(100),
});
export const mediaActionInput = z.strictObject({ expectedVersion: z.number().int().positive() });
