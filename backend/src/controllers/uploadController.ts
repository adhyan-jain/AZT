import { Request, Response } from "express";
import { ApiError } from "@/lib/errors";
import crypto from "crypto";
import { uploadBufferToS3 } from "@/lib/s3";

/**
 * Directory PDFs only, and they are public objects. Issue PDFs go to private
 * storage through POST /editions/:id/files.
 */
export async function uploadDirectoryPdf(req: Request, res: Response) {
  if (req.query.folder !== "directory") {
    throw new ApiError("VALIDATION", "Only directory PDFs can be uploaded here", "यहाँ केवल निर्देशिका की PDF अपलोड होती है");
  }
  if (req.file?.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new ApiError("VALIDATION", "Choose a PDF file", "PDF फ़ाइल चुनिए");
  }
  // The client's filename stays out of the key, which is logged and public.
  const key = `Directory/${Date.now()}-${crypto.randomBytes(4).toString("hex")}.pdf`;
  const url = await uploadBufferToS3(req.file.buffer, key, "application/pdf");
  res.status(201).json({ url });
}
