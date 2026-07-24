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

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>,
) {
  return (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);
}

router.post(
  "/pdf",
  authenticate,
  requireAdmin,
  (req, res, next) => upload.single("file")(req, res, (err) => handleUploadErrors(err, req, res, next)),
  asyncHandler(uploadPdf),
);
router.post(
  "/image",
  authenticate,
  requireAdmin,
  (req, res, next) => upload.single("file")(req, res, (err) => handleUploadErrors(err, req, res, next)),
  asyncHandler(uploadImage),
);

export default router;
