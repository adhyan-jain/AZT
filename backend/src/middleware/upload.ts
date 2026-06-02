import multer from "multer";
import path from "path";
import fs from "fs";

const uploadsRoot = path.join(process.cwd(), "uploads");
const pdfs = path.join(uploadsRoot, "pdfs");
const images = path.join(uploadsRoot, "images");

[uploadsRoot, pdfs, images].forEach((p) => {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const isPdf = file.mimetype === "application/pdf";
    cb(null, isPdf ? pdfs : images);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-z0-9-_\.]/gi, "-");
    const name = `${Date.now()}-${base}${ext}`;
    cb(null, name);
  },
});

export const upload = multer({ storage });
