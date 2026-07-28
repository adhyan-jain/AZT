import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { slugify, UNIQUE_CONSTRAINT_CODE } from "@/utils/slugify";

export async function listCommunities(req: Request, res: Response) {
  const items = await prisma.community.findMany({ orderBy: { name: "asc" } });
  res.json({ data: items });
}

export async function createCommunity(req: Request, res: Response) {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const item = await prisma.community.create({ data: { name: name.trim(), slug } });
    res.status(201).json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A community with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function updateCommunity(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    const slug = req.body.slug?.trim() || slugify(name);
    const item = await prisma.community.update({
      where: { id: Number(id) },
      data: { name: name.trim(), slug },
    });
    res.json({ data: item });
  } catch (err: any) {
    if (err.code === UNIQUE_CONSTRAINT_CODE) {
      return res.status(409).json({ error: "A community with that name already exists" });
    }
    res.status(400).json({ error: err.message });
  }
}

export async function deleteCommunity(req: Request, res: Response) {
  try {
    const { id } = req.params;
    await prisma.community.delete({ where: { id: Number(id) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
