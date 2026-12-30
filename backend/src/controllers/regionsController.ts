import { Request, Response } from "express";
import { ApiError } from "@/lib/errors";
import prisma from "@/utils/prisma";
import { slugify, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

export async function listRegions(req: Request, res: Response) {
  const regions = await prisma.region.findMany({ orderBy: { name: "asc" } });
  res.json({ data: regions });
}

export async function createRegion(req: Request, res: Response) {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      throw new ApiError("VALIDATION", "Name is required");
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const region = await prisma.region.create({ data: { name: name.trim(), slug } });
    res.status(201).json({ data: region });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A region with that name already exists");
    }
    throw err;
  }
}

export async function updateRegion(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      throw new ApiError("VALIDATION", "Name is required");
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const region = await prisma.region.update({
      where: { id: Number(id) },
      data: { name: name.trim(), slug },
    });
    res.json({ data: region });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A region with that name already exists");
    }
    throw err;
  }
}

export async function deleteRegion(req: Request, res: Response) {
  const { id } = req.params;
  await prisma.region.delete({ where: { id: Number(id) } });
  res.json({ ok: true });
}
