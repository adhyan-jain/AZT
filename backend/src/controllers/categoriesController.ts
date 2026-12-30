import { Request, Response } from "express";
import { ApiError } from "@/lib/errors";
import prisma from "@/utils/prisma";
import { uniqueSlug, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

export async function listCategories(req: Request, res: Response) {
  const items = await prisma.category.findMany({ orderBy: { name: "asc" } });
  res.json({ data: items });
}

export async function createCategory(req: Request, res: Response) {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      throw new ApiError("VALIDATION", "Name is required");
    }
    // The same name again is a duplicate (409), not a second slug.
    const slug =
      req.body.slug?.trim() ||
      (await uniqueSlug(name, "category", async (s) => {
        const other = await prisma.category.findUnique({ where: { slug: s } });
        return !!other && other.name !== name;
      }));
    const item = await prisma.category.create({ data: { name: name.trim(), slug } });
    res.status(201).json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A category with that name already exists");
    }
    throw err;
  }
}

export async function updateCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      throw new ApiError("VALIDATION", "Name is required");
    }
    // Renaming never moves an existing slug; only an explicit one does.
    const slug = req.body.slug?.trim() || undefined;
    const item = await prisma.category.update({
      where: { id: Number(id) },
      data: { name: name.trim(), slug },
    });
    res.json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      throw new ApiError("CONFLICT", "A category with that name already exists");
    }
    throw err;
  }
}

export async function deleteCategory(req: Request, res: Response) {
  const { id } = req.params;
  await prisma.category.delete({ where: { id: Number(id) } });
  res.json({ ok: true });
}
