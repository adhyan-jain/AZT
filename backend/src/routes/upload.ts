import { Router, Request, Response, NextFunction } from "express";
import { asyncHandler } from "@/lib/http";
import { ApiError } from "@/lib/errors";
import { upload } from "@/middleware/upload";
import { uploadDirectoryPdf } from "@/controllers/uploadController";
import { uploadImage } from "@/modules/media/routes";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

function handleUploadErrors(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (err) {
    return next(new ApiError("VALIDATION", err.message || "Upload failed"));
  }
  next();
}

router.post(
  "/pdf",
  authenticate,
  requireAdmin,
  (req, res, next) => upload.single("file")(req, res, (err) => handleUploadErrors(err, req, res, next)),
  asyncHandler(uploadDirectoryPdf),
);
router.post("/image", uploadImage);

export default router;
