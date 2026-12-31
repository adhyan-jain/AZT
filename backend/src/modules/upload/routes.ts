import { Router } from "express";
import { assertCan } from "@/lib/authorise";
import { asyncHandler } from "@/lib/http";
import { commandContext } from "@/lib/command";
import { ApiError } from "@/lib/errors";
import { upload } from "@/middleware/upload";
import { uploadImage } from "@/modules/media/routes";
import { authenticate, requireStaff } from "@/middleware/auth";
import { uploadDirectoryPdf } from "./commands";

const router = Router();
const single = upload.single("file");

router.post(
  "/pdf",
  authenticate,
  requireStaff,
  (req, res, next) => {
    assertCan(req.auth!.actor, "settings.manage");
    single(req, res, (error) => next(error ? new ApiError("VALIDATION", "Choose a PDF file", "PDF फ़ाइल चुनिए") : undefined));
  },
  asyncHandler(async (req, res) => {
    const result = await uploadDirectoryPdf(req.auth!, { folder: req.query.folder, bytes: req.file?.buffer }, commandContext(req));
    res.status(201).json(result);
  }),
);
router.post("/image", uploadImage);

export default router;
