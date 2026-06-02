import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function listCommunities(req: Request, res: Response) {
  const items = await prisma.community.findMany({ orderBy: { name: "asc" } });
  res.json({ data: items });
}

export async function createCommunity(req: Request, res: Response) {
  try {
    const { name, slug } = req.body;
    const item = await prisma.community.create({ data: { name, slug } });
    res.status(201).json({ data: item });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
