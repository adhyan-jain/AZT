import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listEditions(req: Request, res: Response) {
  const editions = await prisma.edition.findMany({
    orderBy: { startDate: "desc" },
  });
  res.json({ data: editions });
}

export async function getEdition(req: Request, res: Response) {
  const { slug } = req.params;
  const edition = await prisma.edition.findUnique({
    where: { slug },
    include: { articles: true },
  });
  if (!edition) return res.status(404).json({ error: "Edition not found" });
  res.json({ data: edition });
}

export async function createEdition(req: Request, res: Response) {
  try {
    const { title, slug, startDate, endDate, pdfUrl, coverImage, description } =
      req.body;
    const edition = await prisma.edition.create({
      data: {
        title,
        slug,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        pdfUrl,
        coverImage,
        description,
      },
    });
    res.status(201).json({ data: edition });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
