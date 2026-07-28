import { Request, Response } from "express";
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
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const region = await prisma.region.create({ data: { name: name.trim(), slug } });
    res.status(201).json({ data: region });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A region with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function updateRegion(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const region = await prisma.region.update({
      where: { id: Number(id) },
      data: { name: name.trim(), slug },
    });
    res.json({ data: region });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A region with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function deleteRegion(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await prisma.region.delete({ where: { id: Number(id) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
