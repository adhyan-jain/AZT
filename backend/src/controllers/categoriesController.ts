import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { slugify, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

export async function listCategories(req: Request, res: Response) {
  const items = await prisma.category.findMany({ orderBy: { name: "asc" } });
  res.json({ data: items });
}

export async function createCategory(req: Request, res: Response) {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const item = await prisma.category.create({ data: { name: name.trim(), slug } });
    res.status(201).json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A category with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function updateCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const item = await prisma.category.update({
      where: { id: Number(id) },
      data: { name: name.trim(), slug },
    });
    res.json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A category with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function deleteCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await prisma.category.delete({ where: { id: Number(id) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
