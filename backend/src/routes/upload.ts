import { Router } from "express";
import { upload } from "@/middleware/upload";
import { uploadPdf, uploadImage } from "@/controllers/uploadController";

const router = Router();

router.post("/pdf", upload.single("file"), uploadPdf);
router.post("/image", upload.single("file"), uploadImage);

export default router;
