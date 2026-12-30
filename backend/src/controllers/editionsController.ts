import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { canSeeUnpublished } from "@/middleware/auth";

export async function listEditions(req: Request, res: Response) {
  const editions = await prisma.edition.findMany({
    orderBy: { startDate: "desc" },
  });
  res.json({ data: editions });
}

export async function getEdition(req: Request, res: Response) {
  const slug = req.params.slug as string;
  const edition = await prisma.edition.findUnique({
    where: { slug },
    include: {
      // Unpublished articles are for the editorial view only.
      articles:
        canSeeUnpublished(req) && req.query.includeUnpublished === "true"
          ? true
          : { where: { isPublished: true } },
    },
  });
  if (!edition) throw new ApiError("NOT_FOUND", "Edition not found", "अंक नहीं मिला");
  res.json({ data: edition });
}

export async function createEdition(req: Request, res: Response) {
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
}

export async function updateEdition(req: Request, res: Response) {
  const { id } = req.params;
  const { title, slug, startDate, endDate, pdfUrl, coverImage, description } =
    req.body;
  const edition = await prisma.edition.update({
    where: { id: Number(id) },
    data: {
      title,
      slug,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
      pdfUrl,
      coverImage,
      description,
    },
  });
  res.json({ data: edition });
}

export async function deleteEdition(req: Request, res: Response) {
  const { id } = req.params;
  await prisma.edition.delete({ where: { id: Number(id) } });
  res.json({ ok: true });
}
