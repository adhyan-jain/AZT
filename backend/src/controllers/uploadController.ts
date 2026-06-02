import { Request, Response } from "express";
import path from "path";

export function uploadPdf(req: Request, res: Response) {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const url = `${req.protocol}://${req.get("host")}/uploads/pdfs/${req.file.filename}`;
  res.status(201).json({ url });
}

export function uploadImage(req: Request, res: Response) {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const url = `${req.protocol}://${req.get("host")}/uploads/images/${req.file.filename}`;
  res.status(201).json({ url });
}
