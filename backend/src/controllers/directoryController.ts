import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { slugify, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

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
      return res.status(400).json({ error: "Title is required" });
    }
    if (!pdfUrl) {
      return res.status(400).json({ error: "PDF is required" });
    }
    const slug = req.body.slug?.trim() || slugify(title);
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
      return res.status(409).json({ error: "A release with that title already exists" });
    }
    res.status(400).json({ error: err.message });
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
        slug: title ? (req.body.slug?.trim() || slugify(title)) : undefined,
        description: description ?? undefined,
        releaseDate: releaseDate ? new Date(releaseDate) : undefined,
        pdfUrl: pdfUrl ?? undefined,
      },
    });
    res.json({ data: release });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A release with that title already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function deleteRelease(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await prisma.directoryRelease.delete({ where: { id: Number(id) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
