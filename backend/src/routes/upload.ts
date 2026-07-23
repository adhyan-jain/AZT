import { Router, Request, Response, NextFunction } from "express";
import { upload } from "@/middleware/upload";
import { uploadPdf, uploadImage } from "@/controllers/uploadController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

function handleUploadErrors(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (err) {
    return res.status(400).json({ error: err.message || "Upload failed" });
  }
  next();
}

router.post(
  "/pdf",
  authenticate,
  requireAdmin,
  (req, res, next) => upload.single("file")(req, res, (err) => handleUploadErrors(err, req, res, next)),
  uploadPdf,
);
router.post(
  "/image",
  authenticate,
  requireAdmin,
  (req, res, next) => upload.single("file")(req, res, (err) => handleUploadErrors(err, req, res, next)),
  uploadImage,
);

export default router;
