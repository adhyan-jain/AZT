import { Request, Response } from "express";
import { ApiError } from "@/lib/errors";
import prisma from "@/utils/prisma";
import { uniqueSlug, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

export async function listReleases(req: Request, res: Response) {
  const releases = await prisma.directoryRelease.findMany({
    orderBy: { releaseDate: "desc" },
  });
  res.json({ data: releases });
}

export async function createRelease(req: Request, res: Response) {
  try {
    const { title, description, releaseDate, pdfUrl } = req.body;
    if (!title || !title.trim()) {
      throw new ApiError("VALIDATION", "Title is required");
    }
    if (!pdfUrl) {
      throw new ApiError("VALIDATION", "PDF is required");
    }
    const slug =
      req.body.slug?.trim() ||
      (await uniqueSlug(title, "directory", async (s) => !!(await prisma.directoryRelease.findUnique({ where: { slug: s } }))));
    const release = await prisma.directoryRelease.create({
      data: {
        title: title.trim(),
        slug,
        description: description || null,
        releaseDate: releaseDate ? new Date(releaseDate) : null,
        pdfUrl,
      },
    });
    res.status(201).json({ data: release });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A release with that title already exists");
    }
    throw err;
  }
}

export async function updateRelease(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { title, description, releaseDate, pdfUrl } = req.body;
    const release = await prisma.directoryRelease.update({
      where: { id: Number(id) },
      data: {
        title: title?.trim(),
        // A new title never moves an existing slug.
        slug: req.body.slug?.trim() || undefined,
        description: description ?? undefined,
        releaseDate: releaseDate ? new Date(releaseDate) : undefined,
        pdfUrl: pdfUrl ?? undefined,
      },
    });
    res.json({ data: release });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A release with that title already exists");
    }
    throw err;
  }
}

export async function deleteRelease(req: Request, res: Response) {
  const { id } = req.params;
  await prisma.directoryRelease.delete({ where: { id: Number(id) } });
  res.json({ ok: true });
}
