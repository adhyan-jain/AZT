import multer from "multer";
import path from "path";

const ALLOWED_PDF_EXT = [".pdf"];
const ALLOWED_IMAGE_EXT = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
const ALLOWED_PDF_MIME = ["application/pdf"];
const ALLOWED_IMAGE_MIME = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

function fileFilter(
  req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
) {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype;

  const isValidPdf = ALLOWED_PDF_EXT.includes(ext) && ALLOWED_PDF_MIME.includes(mime);
  const isValidImage =
    ALLOWED_IMAGE_EXT.includes(ext) && ALLOWED_IMAGE_MIME.includes(mime);

  if (isValidPdf || isValidImage) {
    return cb(null, true);
  }

  cb(
    new Error(
      "Invalid file type. Only PDF (.pdf) and image (.jpg, .jpeg, .png, .gif, .webp) files are allowed, and the extension must match the file's actual type.",
    ),
  );
}

// Files are buffered in memory, then streamed to S3 by the controller —
// nothing is ever written to local disk.
export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 250 * 1024 * 1024 },
});
