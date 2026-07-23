import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listCategories(req: Request, res: Response) {
  const items = await prisma.category.findMany({ orderBy: { name: "asc" } });
  res.json({ data: items });
}

export async function createCategory(req: Request, res: Response) {
  try {
    const { name, slug } = req.body;
    const item = await prisma.category.create({ data: { name, slug } });
    res.status(201).json({ data: item });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export async function updateCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name, slug } = req.body;
    const item = await prisma.category.update({
      where: { id: Number(id) },
      data: { name, slug },
    });
    res.json({ data: item });
  } catch (err: any) {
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
