import multer from "multer";
import path from "path";
import fs from "fs";

const uploadsRoot = path.join(process.cwd(), "uploads");
const pdfs = path.join(uploadsRoot, "pdfs");
const images = path.join(uploadsRoot, "images");

[uploadsRoot, pdfs, images].forEach((p) => {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});

const ALLOWED_PDF_EXT = [".pdf"];
const ALLOWED_IMAGE_EXT = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
const ALLOWED_PDF_MIME = ["application/pdf"];
const ALLOWED_IMAGE_MIME = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const isPdf = file.mimetype === "application/pdf";
    cb(null, isPdf ? pdfs : images);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-z0-9-_\.]/gi, "-");
    const name = `${Date.now()}-${base}${ext}`;
    cb(null, name);
  },
});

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

export const upload = multer({ storage, fileFilter });
